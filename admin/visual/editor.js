/* LIMBO visual editor.
   Shows the real site in an iframe (?edit=1), lets the user edit text in place
   (see bridge.js) and publishes every change as ONE commit on the branch set in
   /admin/config.yml, using the same GitHub App login as the CMS.
   On localhost it runs in "local" mode: content is read from the local files and
   Publish only shows what would be committed. */
(() => {
  'use strict';

  const $ = (s) => document.querySelector(s);
  const ORIGIN = location.origin;
  const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
  const API = 'https://api.github.com';

  const PAGES = [
    { id: 'home', label: 'Homepage', url: '/index.html' },
    { id: 'projects', label: 'Progetti', url: '/projects.html' },
    { id: 'project', label: 'Scheda progetto', url: '/project-japan.html?project=caffe-nazionale' },
    { id: 'about', label: 'Studio / About', url: '/about.html' },
    { id: 'custom', label: 'Su misura', url: '/custom.html' },
    { id: 'contact', label: 'Contatti', url: '/contact.html' },
  ];
  const FILE_LABELS = {
    'site.json': 'Menu, footer ed etichette',
    'pages/home.json': 'Homepage',
    'pages/projects.json': 'Pagina Progetti',
    'pages/about.json': 'Studio / About',
    'pages/custom.json': 'Su misura',
    'pages/contact.json': 'Contatti',
    'projects.json': 'Progetti',
    'custom-gallery.json': 'Archivio Su misura',
  };
  const fileLabel = (path) => {
    const m = path.match(/^content\/(it|en)\/(.+)$/);
    return m ? (FILE_LABELS[m[2]] || m[2]) + ' · ' + m[1].toUpperCase() : path;
  };

  const state = {
    cfg: null,
    token: null,
    refreshToken: null,
    baseCommit: null,
    files: new Map(),   // path → { sha, text, data }
    drafts: new Map(),  // path → data (edited copy)
    uploads: new Map(), // "/uploads/x.webp" → { path, blob, url, published } (new images, committed with the drafts)
    library: null,      // repository image paths, loaded on demand
    page: 'home',
    lang: 'it',
    device: 'desktop',
    sources: {},
    selection: null,
  };

  /* ---------------- UI helpers ---------------- */
  const status = (text, kind = '') => { const s = $('#status'); s.textContent = text; s.className = 'status ' + kind; };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const dialog = (title, bodyHTML, actions = [['ok', 'OK', 'lime']]) => new Promise((resolve) => {
    const d = $('#dialog');
    $('#dialog-title').textContent = title;
    $('#dialog-body').innerHTML = bodyHTML;
    $('#dialog-actions').innerHTML = actions.map(([v, l, c]) => '<button class="btn ' + (c || 'ghost') + '" value="' + v + '">' + esc(l) + '</button>').join('');
    d.returnValue = '';
    d.onclose = () => resolve(d.returnValue);
    d.showModal();
  });

  /* ---------------- config ---------------- */
  async function loadConfig() {
    const text = await (await fetch('/admin/config.yml', { cache: 'no-cache' })).text();
    const block = (text.match(/^backend:\n((?:[ \t]+.*\n|[ \t]*#.*\n|\n)+)/m) || [])[1] || '';
    const val = (k) => ((block.match(new RegExp('^\\s+' + k + ':\\s*["\']?([^"\'\\s#]+)', 'm')) || [])[1] || '');
    const cfg = { repo: val('repo'), branch: val('branch'), baseUrl: val('base_url').replace(/\/$/, ''), authEndpoint: val('auth_endpoint') || 'auth' };
    if (!cfg.repo || !cfg.branch || !cfg.baseUrl) throw new Error('Configurazione backend non valida in /admin/config.yml');
    return cfg;
  }

  /* ---------------- auth (same popup protocol as Sveltia / Decap) ---------------- */
  const AUTH_KEY = 'limbo-visual-auth';
  const saveAuth = () => sessionStorage.setItem(AUTH_KEY, JSON.stringify({ token: state.token, refreshToken: state.refreshToken }));
  const loadAuth = () => { try { const a = JSON.parse(sessionStorage.getItem(AUTH_KEY) || 'null'); if (a?.token) { state.token = a.token; state.refreshToken = a.refreshToken || null; } } catch {} };

  function login() {
    return new Promise((resolve, reject) => {
      const authOrigin = new URL(state.cfg.baseUrl).origin;
      const url = state.cfg.baseUrl + '/' + state.cfg.authEndpoint + '?provider=github&site_id=' + encodeURIComponent(location.hostname);
      const popup = window.open(url, 'limbo-auth', 'width=620,height=760');
      if (!popup) { reject(new Error('Il browser ha bloccato la finestra di accesso: consenti i popup per questo sito.')); return; }
      const onMessage = (e) => {
        if (e.origin !== authOrigin || typeof e.data !== 'string') return;
        // Reply to the window that actually sent the handshake (more reliable than the
        // window.open() handle, which some embedded browsers wrap)
        if (e.data === 'authorizing:github') { (e.source || popup).postMessage('authorizing:github', e.origin); return; }
        const m = e.data.match(/^authorization:github:(success|error):(.*)$/s);
        if (!m) return;
        window.removeEventListener('message', onMessage);
        let payload = {};
        try { payload = JSON.parse(m[2]); } catch {}
        if (m[1] === 'success' && payload.token) {
          state.token = payload.token; state.refreshToken = payload.refreshToken || null; saveAuth(); resolve();
        } else reject(new Error(payload.error || 'Accesso non riuscito.'));
      };
      window.addEventListener('message', onMessage);
      // No "popup closed" polling: embedded browsers may report a wrapped popup as closed
      // while it is still open. The button stays clickable to retry.
    });
  }

  async function refresh() {
    if (!state.refreshToken) return false;
    const r = await fetch(state.cfg.baseUrl + '/' + state.cfg.authEndpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ grant_type: 'refresh_token', refresh_token: state.refreshToken }),
    });
    const j = await r.json().catch(() => ({}));
    if (!j.access_token) return false;
    state.token = j.access_token; state.refreshToken = j.refresh_token || state.refreshToken; saveAuth();
    return true;
  }

  async function gh(method, path, body, retry = true) {
    const r = await fetch(API + path, {
      method,
      headers: { Authorization: 'Bearer ' + state.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    if (r.status === 401 && retry && await refresh()) return gh(method, path, body, false);
    if (!r.ok) { const e = new Error('GitHub ' + r.status + ' ' + (await r.text().catch(() => ''))); e.status = r.status; throw e; }
    return r.status === 204 ? null : r.json();
  }

  /* ---------------- content files ---------------- */
  const b64decode = (b64) => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\n/g, '')), (c) => c.charCodeAt(0)));
  const serialize = (data) => JSON.stringify(data, null, 2) + '\n';
  const clone = (o) => JSON.parse(JSON.stringify(o));

  async function loadFile(path) {
    if (state.files.has(path)) return state.files.get(path);
    let entry = null;
    try {
      if (LOCAL) {
        const r = await fetch('/' + path, { cache: 'no-cache' });
        if (r.ok) { const text = await r.text(); entry = { sha: null, text, data: JSON.parse(text) }; }
      } else {
        const j = await gh('GET', '/repos/' + state.cfg.repo + '/contents/' + path + '?ref=' + encodeURIComponent(state.cfg.branch));
        const text = b64decode(j.content);
        entry = { sha: j.sha, text, data: JSON.parse(text) };
      }
    } catch (err) {
      if (err.status !== 404) status('Errore nel leggere ' + path, 'err');
    }
    if (entry) state.files.set(path, entry);
    return entry;
  }

  const current = (path) => state.drafts.get(path) ?? state.files.get(path)?.data ?? null;

  function setAt(obj, dotted, value) {
    const keys = dotted.split('.');
    const last = keys.pop();
    let o = obj;
    for (const k of keys) { if (o[k] == null || typeof o[k] !== 'object') o[k] = {}; o = o[k]; }
    o[last] = value;
  }
  const getAt = (obj, dotted) => dotted.split('.').reduce((o, k) => (o == null ? undefined : o[k]), obj);

  const otherLang = (path) => path.replace(/^content\/(it|en)\//, (m, l) => 'content/' + (l === 'it' ? 'en' : 'it') + '/');

  function applyEdit(path, field, value) {
    const base = state.files.get(path);
    if (!base) return;
    const draft = state.drafts.get(path) ?? clone(base.data);
    setAt(draft, field, value);
    if (serialize(draft) === serialize(base.data)) state.drafts.delete(path); else state.drafts.set(path, draft);
    saveDrafts();
    renderChanges();
  }

  /* Rich text: keep only paragraphs, line breaks, bold, italic, lists and safe links */
  function sanitizeHTML(html) {
    const doc = new DOMParser().parseFromString('<body>' + html + '</body>', 'text/html');
    const ALLOWED = { P: 'p', BR: 'br', STRONG: 'strong', B: 'strong', EM: 'em', I: 'em', A: 'a', UL: 'ul', OL: 'ol', LI: 'li' };
    const walk = (node, out) => {
      for (const child of [...node.childNodes]) {
        if (child.nodeType === 3) { out.append(child.textContent); continue; }
        if (child.nodeType !== 1) continue;
        const tag = ALLOWED[child.tagName];
        if (child.tagName === 'DIV') { const p = document.createElement('p'); walk(child, p); if (p.textContent.trim()) out.append(p); continue; }
        if (!tag) { walk(child, out); continue; }
        const el = document.createElement(tag);
        if (tag === 'a') {
          const href = (child.getAttribute('href') || '').trim();
          if (!/^(https?:|mailto:|tel:|\/)/i.test(href)) { walk(child, out); continue; }
          el.setAttribute('href', href);
          if (/^https?:/i.test(href)) { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener'); }
        }
        walk(child, el);
        if (tag === 'br' || el.textContent.trim() || el.querySelector('br')) out.append(el);
      }
    };
    const out = document.createElement('div');
    walk(doc.body, out);
    // wrap stray inline content in a paragraph
    if ([...out.childNodes].some((n) => n.nodeType === 3 ? n.textContent.trim() : !['P', 'UL', 'OL'].includes(n.tagName))) {
      const p = document.createElement('p'); while (out.firstChild) p.append(out.firstChild); out.append(p);
    }
    return out.innerHTML;
  }

  /* ---------------- images ---------------- */
  /* Unpublished uploads are kept in IndexedDB (too big for localStorage), next to the text drafts */
  const idb = (() => {
    let opening = null;
    const open = () => opening || (opening = new Promise((resolve, reject) => {
      const r = indexedDB.open('limbo-visual', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('uploads');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    }));
    const run = async (mode, fn) => {
      const db = await open();
      return new Promise((resolve, reject) => {
        const t = db.transaction('uploads', mode);
        const req = fn(t.objectStore('uploads'));
        t.oncomplete = () => resolve(req?.result);
        t.onerror = () => reject(t.error);
      });
    };
    return {
      put: (key, value) => run('readwrite', (s) => s.put(value, key)).catch(() => {}),
      all: () => run('readonly', (s) => s.getAll()).catch(() => []),
      clear: () => run('readwrite', (s) => s.clear()).catch(() => {}),
    };
  })();
  const uploadKey = (publicPath) => draftKey() + '|' + publicPath;
  const displayURL = (value) => state.uploads.get(value)?.url || value;
  const pendingUploads = () => {
    const text = [...state.drafts.values()].map(serialize).join('\n');
    return [...state.uploads.entries()].filter(([pub, u]) => !u.published && text.includes(JSON.stringify(pub).slice(1, -1))).map(([pub, u]) => ({ publicPath: pub, ...u }));
  };
  const frameCmd = (msg) => frame.contentWindow?.postMessage({ limbo: 'command', ...msg }, ORIGIN);
  const sendUploadsMap = () => {
    const map = {};
    state.uploads.forEach((u, pub) => { map[pub] = u.url; });
    if (Object.keys(map).length) frameCmd({ command: 'uploads', map });
  };

  const IMAGE_RE = /^(uploads|limbo_web_assets)\/.+\.(jpe?g|png|webp|gif|avif)$/i;
  async function apiGet(path) {
    if (state.token) return gh('GET', path);
    const r = await fetch(API + path, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
    if (!r.ok) throw new Error('GitHub ' + r.status);
    return r.json();
  }
  async function loadLibrary() {
    if (state.library) return state.library;
    const repo = '/repos/' + state.cfg.repo;
    const branch = await apiGet(repo + '/branches/' + encodeURIComponent(state.cfg.branch));
    const tree = await apiGet(repo + '/git/trees/' + branch.commit.commit.tree.sha + '?recursive=1');
    state.library = tree.tree.filter((t) => t.type === 'blob' && IMAGE_RE.test(t.path)).map((t) => '/' + t.path);
    return state.library;
  }

  const slugify = (name) => name.replace(/\.[^.]+$/, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'immagine';
  async function convertImage(file) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { bmp = await createImageBitmap(file); }
    const MAX = 2400;
    const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
    const w = Math.round(bmp.width * k), h = Math.round(bmp.height * k);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
    const encode = (type, q) => new Promise((resolve) => canvas.toBlob(resolve, type, q));
    let blob = await encode('image/webp', 0.86), ext = 'webp';
    if (!blob || blob.type !== 'image/webp') { blob = await encode('image/jpeg', 0.88); ext = 'jpg'; }
    return { blob, ext, w, h };
  }
  async function addUpload(file) {
    if (!/^image\//.test(file.type)) throw new Error('Il file scelto non è un’immagine.');
    const { blob, ext, w, h } = await convertImage(file);
    const taken = new Set([...(state.library || []), ...state.uploads.keys()]);
    const base = slugify(file.name);
    let pub = '/uploads/' + base + '.' + ext;
    for (let i = 2; taken.has(pub); i++) pub = '/uploads/' + base + '-' + i + '.' + ext;
    const entry = { path: pub.slice(1), blob, url: URL.createObjectURL(blob), published: false };
    state.uploads.set(pub, entry);
    idb.put(uploadKey(pub), { publicPath: pub, path: entry.path, blob, draft: draftKey() });
    return { pub, w, h, size: blob.size };
  }
  const blobToBase64 = (blob) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

  /* Set the image (same file in IT and EN) and refresh the preview */
  async function setImage(sel, value) {
    const other = otherLang(sel.file);
    await loadFile(other);
    applyEdit(sel.file, sel.path, value);
    if (state.files.has(other)) applyEdit(other, sel.path, value);
    frameCmd({ command: 'set-src', key: sel.key, url: displayURL(value) });
    renderSelection();
  }

  async function chooseFromLibrary(sel) {
    status('Carico la libreria immagini…');
    let list = [];
    try { list = await loadLibrary(); status(''); }
    catch (err) { status('Libreria non disponibile', 'err'); await dialog('Libreria non disponibile', '<p>Non riesco a leggere l’elenco delle immagini da GitHub. Riprova tra poco.</p>'); return; }
    const fresh = [...state.uploads.keys()].filter((p) => !list.includes(p));
    const all = [...fresh, ...list.filter((p) => p.startsWith('/uploads/')), ...list.filter((p) => !p.startsWith('/uploads/'))];
    const groups = {};
    all.forEach((p) => { const g = fresh.includes(p) ? 'Caricate ora' : p.startsWith('/uploads/') ? 'Caricate dal CMS' : 'Progetti · ' + p.split('/')[2]; (groups[g] = groups[g] || []).push(p); });
    const body = Object.entries(groups).map(([g, items]) => '<h3 class="lib-h">' + esc(g) + '</h3><div class="lib-grid">' + items.map((p) =>
      '<button class="lib-item" value="pick:' + esc(p) + '" title="' + esc(p) + '"><img loading="lazy" src="' + esc(displayURL(p)) + '" alt=""><span>' + esc(p.split('/').pop()) + '</span></button>').join('') + '</div>').join('');
    $('#dialog').classList.add('wide');
    const choice = await dialog('Scegli un’immagine', body, [['cancel', 'Annulla']]);
    $('#dialog').classList.remove('wide');
    if (choice && choice.startsWith('pick:')) await setImage(sel, choice.slice(5));
  }

  async function uploadFor(sel, file) {
    status('Preparo l’immagine…');
    try {
      await loadLibrary().catch(() => []);
      const { pub, w, h, size } = await addUpload(file);
      await setImage(sel, pub);
      status('Immagine pronta: ' + w + '×' + h + ' px, ' + Math.round(size / 1024) + ' KB', 'ok');
    } catch (err) {
      console.error(err);
      status('Immagine non caricata', 'err');
      await dialog('Immagine non caricata', '<p>' + esc(err.message || 'Formato non supportato.') + '</p><p class="muted small">Usa JPG, PNG, WebP o HEIC (da iPhone).</p>');
    }
  }

  /* ---------------- drafts autosave ---------------- */
  const draftKey = () => 'limbo-visual-drafts:' + state.cfg.repo + ':' + state.cfg.branch;
  function saveDrafts() {
    const obj = {};
    state.drafts.forEach((data, path) => { obj[path] = { data, sha: state.files.get(path)?.sha || null }; });
    if (Object.keys(obj).length) localStorage.setItem(draftKey(), JSON.stringify(obj)); else localStorage.removeItem(draftKey());
  }
  async function offerDraftRestore() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(draftKey()) || 'null'); } catch {}
    if (!saved || !Object.keys(saved).length) { idb.clear(); return; }
    const list = Object.keys(saved).map((p) => '<li>' + esc(fileLabel(p)) + '</li>').join('');
    const choice = await dialog('Bozza non pubblicata', '<p>Hai modifiche salvate in questo browser ma non ancora pubblicate:</p><ul>' + list + '</ul>', [['discard', 'Scarta'], ['restore', 'Ripristina', 'lime']]);
    if (choice !== 'restore') { localStorage.removeItem(draftKey()); idb.clear(); return; }
    for (const u of await idb.all()) {
      if (u?.draft !== draftKey() || !(u.blob instanceof Blob)) continue;
      state.uploads.set(u.publicPath, { path: u.path, blob: u.blob, url: URL.createObjectURL(u.blob), published: false });
    }
    const stale = [];
    for (const [path, { data, sha }] of Object.entries(saved)) {
      const f = await loadFile(path);
      if (!f) continue;
      if (sha && f.sha && sha !== f.sha) stale.push(fileLabel(path));
      state.drafts.set(path, data);
    }
    if (stale.length) await dialog('Attenzione', '<p>Questi contenuti sono stati modificati su GitHub dopo la bozza: pubblicando, la bozza li sostituirà.</p><ul>' + stale.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ul>');
    renderChanges();
  }

  /* ---------------- publish ---------------- */
  function commitMessage() {
    const names = [...new Set([...state.drafts.keys()].map(fileLabel))];
    const imgs = pendingUploads().length;
    return 'Editor visuale: aggiorna ' + names.join(', ') + (imgs ? ' (+' + imgs + (imgs === 1 ? ' nuova immagine)' : ' nuove immagini)') : '');
  }

  async function publish() {
    if (!state.drafts.size) return;
    const changes = [...state.drafts.entries()].map(([path, data]) => ({ path, text: serialize(data) }));
    const images = pendingUploads();
    if (LOCAL) {
      await dialog('Modalità locale', '<p>In locale non viene pubblicato nulla. Questo è il commit che verrebbe creato:</p><p><b>' + esc(commitMessage()) + '</b></p><pre>' + esc([...changes.map((c) => c.path), ...images.map((u) => u.path + '  (' + Math.round(u.blob.size / 1024) + ' KB)')].join('\n')) + '</pre>');
      return;
    }
    const ok = await dialog('Pubblicare le modifiche?', '<p>Verrà creato un commit sul branch <b>' + esc(state.cfg.branch) + '</b>:</p><ul>' + [...new Set(changes.map((c) => fileLabel(c.path)))].map((n) => '<li>' + esc(n) + '</li>').join('') + images.map((u) => '<li>Nuova immagine: ' + esc(u.path.split('/').pop()) + '</li>').join('') + '</ul><p class="muted small">Il sito di anteprima si aggiorna in circa un minuto.</p>', [['cancel', 'Annulla'], ['ok', 'Pubblica', 'lime']]);
    if (ok !== 'ok') return;
    $('#publish').disabled = true;
    status('Pubblicazione in corso…');
    try {
      const repo = '/repos/' + state.cfg.repo;
      const ref = await gh('GET', repo + '/git/ref/heads/' + encodeURIComponent(state.cfg.branch));
      const head = ref.object.sha;
      // Conflict check: refuse if a file we edit changed on GitHub since we loaded it
      const conflicts = [];
      for (const c of changes) {
        const remote = await gh('GET', repo + '/contents/' + c.path + '?ref=' + head).catch((e) => (e.status === 404 ? null : Promise.reject(e)));
        if (remote && remote.sha !== state.files.get(c.path)?.sha) conflicts.push(fileLabel(c.path));
      }
      if (conflicts.length) {
        status('Pubblicazione annullata', 'err');
        await dialog('Contenuti modificati altrove', '<p>Nel frattempo qualcuno ha modificato (dal CMS o da un altro editor):</p><ul>' + conflicts.map((s) => '<li>' + esc(s) + '</li>').join('') + '</ul><p>Per non sovrascrivere il suo lavoro la pubblicazione è stata annullata. La tua bozza resta salvata: ricarica la pagina e scegli "Ripristina" per riapplicarla sui contenuti aggiornati.</p>');
        renderChanges();
        return;
      }
      const commit = await gh('GET', repo + '/git/commits/' + head);
      const tree = [];
      for (const c of changes) {
        const blob = await gh('POST', repo + '/git/blobs', { content: c.text, encoding: 'utf-8' });
        tree.push({ path: c.path, mode: '100644', type: 'blob', sha: blob.sha });
      }
      const textEntries = tree.length;
      for (const u of images) {
        status('Carico ' + u.path.split('/').pop() + '…');
        const blob = await gh('POST', repo + '/git/blobs', { content: await blobToBase64(u.blob), encoding: 'base64' });
        tree.push({ path: u.path, mode: '100644', type: 'blob', sha: blob.sha });
      }
      const newTree = await gh('POST', repo + '/git/trees', { base_tree: commit.tree.sha, tree });
      const newCommit = await gh('POST', repo + '/git/commits', { message: commitMessage(), tree: newTree.sha, parents: [head] });
      await gh('PATCH', repo + '/git/refs/heads/' + encodeURIComponent(state.cfg.branch), { sha: newCommit.sha, force: false });
      tree.slice(0, textEntries).forEach((t, i) => { const c = changes[i]; state.files.set(c.path, { sha: t.sha, text: c.text, data: JSON.parse(c.text) }); });
      images.forEach((u) => { const e = state.uploads.get(u.publicPath); if (e) e.published = true; if (state.library && !state.library.includes(u.publicPath)) state.library.unshift(u.publicPath); });
      idb.clear();
      state.baseCommit = newCommit.sha;
      state.drafts.clear();
      saveDrafts();
      renderChanges();
      status('Pubblicato ✓ — l’anteprima si aggiorna in circa un minuto', 'ok');
    } catch (err) {
      console.error(err);
      status('Errore durante la pubblicazione', 'err');
      await dialog('Pubblicazione non riuscita', '<p>Nessuna modifica è andata persa: la bozza è ancora qui.</p><pre>' + esc(err.message).slice(0, 600) + '</pre>');
      renderChanges();
    }
  }

  /* ---------------- iframe + messages ---------------- */
  const frame = $('#frame');
  const pageById = (id) => PAGES.find((p) => p.id === id) || PAGES[0];

  function loadFrame() {
    const p = pageById(state.page);
    const sep = p.url.includes('?') ? '&' : '?';
    state.selection = null;
    renderSelection();
    $('#seo-box').hidden = true;
    frame.src = p.url + sep + 'edit=1&lang=' + state.lang;
  }

  window.addEventListener('message', async (e) => {
    if (e.origin !== ORIGIN || e.source !== frame.contentWindow || !e.data) return;
    const d = e.data;
    if (d.limbo === 'get') {
      const path = String(d.path || '').replace(/^\/+/, '').split('?')[0];
      let data = null;
      if (/^content\/[\w\-/]+\.json$/.test(path)) { await loadFile(path); data = current(path); }
      frame.contentWindow.postMessage({ limbo: 'content', id: d.id, data }, ORIGIN);
      return;
    }
    if (d.limbo !== true) return;
    if (d.type === 'ready') { state.sources = d.sources || {}; renderSEO(); sendUploadsMap(); }
    if (d.type === 'select') { state.selection = d.file ? d : null; renderSelection(); }
    if (d.type === 'edit' && typeof d.file === 'string' && typeof d.path === 'string') {
      if (!state.files.has(d.file)) return;
      const value = d.kind === 'html' ? sanitizeHTML(String(d.value)) : String(d.value);
      applyEdit(d.file, d.path, value);
    }
  });

  /* ---------------- panel ---------------- */
  const KIND_HINT = { text: 'Testo su una riga.', title: 'Titolo: Invio = nuova riga, ® resta in esponente.', html: 'Testo formattato: usa la barra nera per grassetto, corsivo e link.' };
  function renderSelection() {
    const box = $('#selection');
    const s = state.selection;
    if (!s) { box.innerHTML = '<span class="muted">Clicca un testo o una foto nella pagina per modificarli.</span>'; return; }
    if (s.kind === 'image') { renderImagePanel(box, s); return; }
    box.innerHTML = '<div><span class="badge">' + state.lang.toUpperCase() + '</span>' + esc(fileLabel(s.file)) + '</div><div class="sel-path" style="margin-top:8px">' + esc(s.path) + '</div><div class="sel-hint">' + esc(KIND_HINT[s.kind] || '') + '</div>';
  }

  async function renderImagePanel(box, s) {
    await loadFile(s.file);
    if (s.altFile) { await loadFile(s.altFile); await loadFile(otherLang(s.altFile)); }
    if (state.selection !== s) return;
    const value = getAt(current(s.file) || {}, s.path) || '';
    const altOf = (lang) => { const f = s.altFile && (lang === state.lang ? s.altFile : otherLang(s.altFile)); return f ? (getAt(current(f) || {}, s.altPath) || '') : ''; };
    const langs = state.lang === 'it' ? ['it', 'en'] : ['en', 'it'];
    box.innerHTML = '<div><span class="badge">Foto</span>' + esc(fileLabel(s.file).replace(/ · (IT|EN)$/, '')) + '</div>'
      + '<div class="img-preview"><img src="' + esc(displayURL(value)) + '" alt=""></div>'
      + '<div class="sel-path">' + esc(String(value).split('/').pop() || '—') + (state.uploads.has(value) && !state.uploads.get(value).published ? ' <b>· nuova</b>' : '') + '</div>'
      + '<div class="img-actions"><button type="button" class="btn" id="img-upload">Carica dal computer</button><button type="button" class="btn ghost" id="img-library">Libreria</button></div>'
      + '<input type="file" id="img-file" accept="image/*" hidden>'
      + (s.altFile ? langs.map((l) => '<label>Descrizione della foto · ' + l.toUpperCase() + '<input type="text" data-alt-lang="' + l + '" value="' + esc(altOf(l)) + '" placeholder="Cosa si vede nella foto"></label>').join('') : '')
      + '<div class="sel-hint">La foto è la stessa in italiano e in inglese. Le foto caricate vengono ridotte a max 2400 px e convertite in WebP.</div>';
    $('#img-upload').onclick = () => $('#img-file').click();
    $('#img-file').onchange = (e) => { const f = e.target.files?.[0]; if (f) uploadFor(s, f); };
    $('#img-library').onclick = () => chooseFromLibrary(s);
    box.querySelectorAll('[data-alt-lang]').forEach((input) => input.addEventListener('input', () => {
      const f = input.dataset.altLang === state.lang ? s.altFile : otherLang(s.altFile);
      if (state.files.has(f)) applyEdit(f, s.altPath, input.value);
    }));
  }

  function renderSEO() {
    const file = state.sources.page;
    const data = file && current(file);
    const box = $('#seo-box');
    if (!data || !data.seo) { box.hidden = true; return; }
    box.hidden = false;
    $('#seo-lang').textContent = '· ' + state.lang.toUpperCase();
    $('#seo-title').value = data.seo.title || '';
    $('#seo-description').value = data.seo.description || '';
  }
  ['title', 'description'].forEach((k) => {
    $('#seo-' + k).addEventListener('input', (e) => { const file = state.sources.page; if (file) applyEdit(file, 'seo.' + k, e.target.value); });
  });

  function renderChanges() {
    const n = state.drafts.size;
    $('#changes').innerHTML = n ? [...state.drafts.keys()].map((p) => '<li>' + esc(fileLabel(p)) + '</li>').join('') + pendingUploads().map((u) => '<li>Nuova immagine: ' + esc(u.path.split('/').pop()) + '</li>').join('') : '<li class="muted">Nessuna modifica.</li>';
    $('#publish').disabled = !n || (!state.token && !LOCAL);
    $('#publish').textContent = n ? 'Pubblica (' + n + ')' : 'Pubblica';
    $('#discard').disabled = !n;
    if (n) status(n === 1 ? '1 contenuto in bozza' : n + ' contenuti in bozza');
  }

  /* ---------------- controls ---------------- */
  $('#page').innerHTML = PAGES.map((p) => '<option value="' + p.id + '">' + esc(p.label) + '</option>').join('');
  $('#page').addEventListener('change', (e) => { state.page = e.target.value; loadFrame(); });
  document.querySelectorAll('#lang button').forEach((b) => b.addEventListener('click', () => {
    if (b.dataset.lang === state.lang) return;
    state.lang = b.dataset.lang;
    document.querySelectorAll('#lang button').forEach((x) => x.classList.toggle('on', x === b));
    loadFrame();
  }));
  document.querySelectorAll('#device button').forEach((b) => b.addEventListener('click', () => {
    state.device = b.dataset.device;
    document.querySelectorAll('#device button').forEach((x) => x.classList.toggle('on', x === b));
    $('#frame-wrap').classList.toggle('mobile', state.device === 'mobile');
  }));
  $('#publish').addEventListener('click', publish);
  $('#discard').addEventListener('click', async () => {
    const ok = await dialog('Scartare le modifiche?', '<p>Tutte le modifiche non pubblicate andranno perse.</p>', [['cancel', 'Annulla'], ['ok', 'Scarta', 'lime']]);
    if (ok !== 'ok') return;
    state.drafts.clear(); saveDrafts(); idb.clear();
    state.uploads.forEach((u, pub) => { if (!u.published) { URL.revokeObjectURL(u.url); state.uploads.delete(pub); } });
    renderChanges(); status(''); loadFrame();
  });
  window.addEventListener('beforeunload', (e) => { if (state.drafts.size) { e.preventDefault(); e.returnValue = ''; } });

  /* ---------------- start ---------------- */
  async function start() {
    try {
      state.cfg = await loadConfig();
    } catch (err) { status(err.message, 'err'); return; }
    if (LOCAL) {
      $('#user').textContent = 'Modalità locale';
    } else {
      loadAuth();
      if (!state.token) {
        $('#login').hidden = false;
        await new Promise((resolve) => {
          $('#login-btn').onclick = async () => {
            $('#login-msg').textContent = 'Completa l’accesso nella finestra di GitHub. Se non si è aperta, consenti i popup e clicca di nuovo.';
            try { await login(); $('#login').hidden = true; resolve(); }
            catch (err) { $('#login-msg').textContent = err.message; }
          };
        });
      }
      try {
        const [user, repo] = await Promise.all([gh('GET', '/user'), gh('GET', '/repos/' + state.cfg.repo)]);
        if (!repo.permissions?.push) { status('Il tuo account non ha accesso in scrittura al repository', 'err'); }
        $('#user').textContent = user.login + ' · ' + state.cfg.branch;
      } catch (err) {
        sessionStorage.removeItem(AUTH_KEY);
        status('Sessione scaduta: ricarica la pagina per accedere di nuovo', 'err');
        return;
      }
    }
    await offerDraftRestore();
    renderChanges();
    loadFrame();
  }
  start();
})();
