/* LIMBO visual editor — in-page bridge.
   Loaded by site.js only when the page runs inside /admin/visual/ (same origin, ?edit=1).
   Makes every [data-c] / [data-c-title] / [data-c-html] element editable in place and
   reports each change to the editor, which keeps the drafts and publishes them. */
(() => {
  'use strict';
  if (window.__limboBridge) return;
  window.__limboBridge = true;

  const info = window.__limboContent || {};
  const sources = info.sources || {};
  const ORIGIN = location.origin;
  const send = (msg) => window.parent.postMessage({ limbo: true, ...msg }, ORIGIN);

  /* key "page.hero.intro" → { file, path: "hero.intro" } */
  const resolve = (key) => {
    const dot = key.indexOf('.');
    const scope = key.slice(0, dot);
    const file = sources[scope];
    return file ? { file, path: key.slice(dot + 1) } : null;
  };

  const KINDS = [
    ['data-c', 'text'],
    ['data-c-title', 'title'],
    ['data-c-html', 'html'],
  ];
  const kindOf = (el) => {
    for (const [attr, kind] of KINDS) if (el.hasAttribute(attr)) return { attr, kind, key: el.getAttribute(attr) };
    return null;
  };
  const SELECTOR = KINDS.map(([a]) => '[' + a + ']').join(',');

  /* ---------- styles ---------- */
  const style = document.createElement('style');
  style.textContent = `
    html.limbo-editing [data-c],html.limbo-editing [data-c-title],html.limbo-editing [data-c-html]{cursor:text;transition:outline-color .15s}
    html.limbo-editing [data-c]:hover,html.limbo-editing [data-c-title]:hover,html.limbo-editing [data-c-html]:hover{outline:1px dashed rgba(20,20,20,.55);outline-offset:3px}
    html.limbo-editing .limbo-active{outline:2px solid #171717!important;outline-offset:3px;background:rgba(255,255,255,.18)}
    html.limbo-editing .limbo-changed:not(.limbo-active){box-shadow:inset 0 -2px 0 #d4fa36}
    html.limbo-editing img[data-c-src]{cursor:pointer}
    html.limbo-editing img[data-c-src]:hover{outline:2px dashed rgba(20,20,20,.7);outline-offset:-6px}
    html.limbo-editing img.limbo-img-active{outline:3px solid #d4fa36!important;outline-offset:-6px}
    .limbo-toolbar{position:fixed;z-index:2147483000;display:none;gap:2px;padding:4px;background:#171717;border-radius:6px;box-shadow:0 6px 24px rgba(0,0,0,.25)}
    .limbo-toolbar button{all:unset;cursor:pointer;color:#fff;font:600 12px/1 Arial,sans-serif;padding:7px 9px;border-radius:4px}
    .limbo-toolbar button:hover{background:#3a3a3a}
  `;
  document.head.append(style);
  document.documentElement.classList.add('limbo-editing');

  /* The editor controls language and navigation */
  document.querySelectorAll('.language-option').forEach((b) => { b.disabled = true; b.style.pointerEvents = 'none'; });

  /* ---------- rich text toolbar ---------- */
  const toolbar = document.createElement('div');
  toolbar.className = 'limbo-toolbar';
  toolbar.innerHTML = '<button data-cmd="bold" title="Grassetto"><b>B</b></button><button data-cmd="italic" title="Corsivo"><i>I</i></button><button data-cmd="link" title="Link">Link</button><button data-cmd="unlink" title="Rimuovi link">×Link</button><button data-cmd="removeFormat" title="Rimuovi formattazione">Tx</button>';
  document.body.append(toolbar);
  toolbar.addEventListener('mousedown', (e) => e.preventDefault()); // keep the selection
  toolbar.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (!btn || !active) return;
    const cmd = btn.dataset.cmd;
    if (cmd === 'link') {
      const url = prompt('Indirizzo del link (https://… oppure mailto:…)');
      if (url && /^(https?:|mailto:|tel:|\/)/i.test(url.trim())) document.execCommand('createLink', false, url.trim());
    } else if (cmd === 'unlink') {
      document.execCommand('unlink', false, null);
    } else if (cmd === 'bold') {
      toggleWrap('strong');
    } else if (cmd === 'italic') {
      toggleWrap('em');
    } else if (cmd === 'removeFormat') {
      clearFormat();
    }
    report(active);
  });

  /* The site sets every text to bold already, so the browser's own "bold" command
     would remove weight. Wrap the selection in <strong>/<em> explicitly instead. */
  const selectionRange = () => {
    const sel = document.getSelection();
    if (!sel || !sel.rangeCount || sel.isCollapsed) return null;
    const range = sel.getRangeAt(0);
    return active && active.contains(range.commonAncestorContainer) ? range : null;
  };
  const unwrap = (el) => { const parent = el.parentNode; while (el.firstChild) parent.insertBefore(el.firstChild, el); parent.removeChild(el); parent.normalize(); };
  const closestIn = (node, tag) => {
    for (let n = node.nodeType === 1 ? node : node.parentNode; n && n !== active; n = n.parentNode) if (n.nodeName.toLowerCase() === tag) return n;
    return null;
  };
  function toggleWrap(tag) {
    const range = selectionRange();
    if (!range) return;
    const existing = closestIn(range.startContainer, tag);
    if (existing && existing === closestIn(range.endContainer, tag)) { unwrap(existing); return; }
    const wrapper = document.createElement(tag);
    wrapper.append(range.extractContents());
    wrapper.querySelectorAll(tag).forEach(unwrap);
    range.insertNode(wrapper);
    document.getSelection().selectAllChildren(wrapper);
  }
  function clearFormat() {
    const range = selectionRange();
    const scope = range ? range.commonAncestorContainer : active;
    const root = scope.nodeType === 1 ? scope : scope.parentNode;
    [...root.querySelectorAll('strong,b,em,i,span')].filter((el) => !range || range.intersectsNode(el)).forEach(unwrap);
    const own = closestIn(root, 'strong') || closestIn(root, 'em');
    if (own) unwrap(own);
  }
  const placeToolbar = (el) => {
    const r = el.getBoundingClientRect();
    toolbar.style.display = 'flex';
    toolbar.style.left = Math.max(8, r.left) + 'px';
    toolbar.style.top = Math.max(8, r.top - 44) + 'px';
  };

  /* ---------- editing ---------- */
  let active = null;

  const valueOf = (el, kind) => {
    if (kind === 'html') return el.innerHTML;
    let text = el.innerText.replace(/ /g, ' ');
    if (kind === 'text') text = text.replace(/\s*\n\s*/g, ' ');
    return text.replace(/\n{2,}/g, '\n').trim();
  };

  const report = (el) => {
    const k = kindOf(el);
    const target = k && resolve(k.key);
    if (!target) return;
    el.classList.add('limbo-changed');
    send({ type: 'edit', file: target.file, path: target.path, kind: k.kind, value: valueOf(el, k.kind) });
  };

  const activate = (el) => {
    if (active === el) return;
    deactivate();
    const k = kindOf(el);
    const target = k && resolve(k.key);
    if (!target) return;
    active = el;
    el.classList.add('limbo-active');
    if (k.kind === 'html') {
      el.contentEditable = 'true';
      placeToolbar(el);
    } else {
      try { el.contentEditable = 'plaintext-only'; } catch { el.contentEditable = 'true'; }
      if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
    }
    el.focus();
    send({ type: 'select', file: target.file, path: target.path, kind: k.kind, label: el.closest('section,main,header,footer')?.className || '' });
  };

  /* ---------- images ---------- */
  const IMG_SELECTOR = 'img[data-c-src]';
  let activeImg = null;
  const clearImage = () => { if (activeImg) activeImg.classList.remove('limbo-img-active'); activeImg = null; };
  const selectImage = (img) => {
    const src = resolve(img.getAttribute('data-c-src'));
    if (!src) return;
    deactivate();
    clearImage();
    activeImg = img;
    img.classList.add('limbo-img-active');
    const altKey = img.getAttribute('data-c-alt');
    const alt = altKey ? resolve(altKey) : null;
    send({
      type: 'select', kind: 'image', file: src.file, path: src.path, key: img.getAttribute('data-c-src'),
      altFile: alt?.file || null, altPath: alt?.path || null,
      label: img.closest('section,main')?.className || '',
    });
  };
  /* Images sit inside links / zoom wrappers: a click anywhere on the wrapper picks its image */
  const imageAt = (target) => target.closest(IMG_SELECTOR)
    || target.closest('.home-image-link,.custom-feature-image')?.querySelector(IMG_SELECTOR) || null;

  const deactivate = () => {
    if (!active) return;
    active.classList.remove('limbo-active');
    active.removeAttribute('contenteditable');
    active = null;
    toolbar.style.display = 'none';
    send({ type: 'select', file: null });
  };

  document.addEventListener('click', (e) => {
    if (toolbar.contains(e.target)) return;
    const el = e.target.closest(SELECTOR);
    const link = e.target.closest('a');
    if (link) e.preventDefault(); // no navigation while editing: use the editor's page menu
    if (el) { e.preventDefault(); clearImage(); activate(el); return; }
    const img = imageAt(e.target);
    if (img) { e.preventDefault(); selectImage(img); return; }
    if (activeImg) { clearImage(); send({ type: 'select', file: null }); }
    deactivate();
  }, true);

  document.addEventListener('input', (e) => {
    const el = e.target.closest?.(SELECTOR);
    if (el && el === active) report(el);
  });

  document.addEventListener('keydown', (e) => {
    if (!active) return;
    const k = kindOf(active);
    if (e.key === 'Escape') { e.preventDefault(); deactivate(); return; }
    if (e.key === 'Enter' && k.kind === 'text') { e.preventDefault(); deactivate(); }
  });

  /* Paste as plain text everywhere, so no foreign styles end up in the content */
  document.addEventListener('paste', (e) => {
    if (!active) return;
    e.preventDefault();
    const text = (e.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, text);
  });

  window.addEventListener('scroll', () => { if (active && kindOf(active)?.kind === 'html') placeToolbar(active); }, { passive: true });

  /* Messages from the editor */
  window.addEventListener('message', (e) => {
    if (e.origin !== ORIGIN || e.source !== window.parent || !e.data || e.data.limbo !== 'command') return;
    const d = e.data;
    if (d.command === 'deselect') { deactivate(); clearImage(); }
    /* After a structural change the page reloads: go back to where the user was */
    if (d.command === 'scroll' && typeof d.y === 'number') {
      const go = () => { window.scrollTo(0, d.y); window.__limboLenis?.scrollTo?.(d.y, { immediate: true }); };
      go(); setTimeout(go, 120); setTimeout(go, 500);
    }
    /* Show an image chosen in the editor (uploads not yet published come as blob: URLs) */
    if (d.command === 'set-src' && typeof d.key === 'string' && typeof d.url === 'string') {
      document.querySelectorAll(IMG_SELECTOR).forEach((img) => {
        if (img.getAttribute('data-c-src') !== d.key) return;
        img.removeAttribute('srcset');
        img.src = d.url;
        img.classList.add('limbo-changed');
      });
    }
    /* Map of unpublished uploads: "/uploads/x.webp" → blob: URL */
    if (d.command === 'uploads' && d.map && typeof d.map === 'object') {
      document.querySelectorAll('img').forEach((img) => {
        const url = d.map[img.getAttribute('src')];
        if (typeof url === 'string') img.src = url;
      });
    }
  });

  /* Tell the editor this page is ready, with the list of editable fields found */
  const fields = [...document.querySelectorAll(SELECTOR + ',' + IMG_SELECTOR)].map((el) => {
    const k = kindOf(el) || { kind: 'image', key: el.getAttribute('data-c-src') };
    const t = resolve(k.key);
    return t ? { file: t.file, path: t.path, kind: k.kind } : null;
  }).filter(Boolean);
  send({ type: 'ready', page: info.page, lang: info.lang, sources, fields: fields.length });
})();
