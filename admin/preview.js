/* LIMBO — Sveltia CMS preview templates (simplified layout of the real pages).
   data-key-path lets the CMS highlight the field being edited. */
(() => {
  const CMS = window.CMS;
  const React = CMS && CMS.React;
  if (!React) return;
  const h = React.createElement;

  const toJS = (entry) => {
    const value = entry && entry.getIn ? entry.getIn(['data']) : null;
    return value && value.toJS ? value.toJS() : {};
  };
  const url = (getAsset, path) => {
    if (!path) return '';
    const asset = getAsset && getAsset(path);
    return (asset && asset.url) || (asset && asset.toString && asset.toString()) || path;
  };
  const img = (src, alt, key) => src
    ? h('img', { src, alt: alt || '', loading: 'lazy', 'data-key-path': key })
    : h('div', { className: 'limbo-preview-placeholder', 'data-key-path': key }, 'Immagine non impostata');
  const lines = (text, key, tag = 'h2', className) => h(tag, { className, 'data-key-path': key },
    String(text || '').split('\n').flatMap((line, i) => i ? [h('br', { key: i }), line] : [line]));
  const rich = (html, key) => h('div', { className: 'lp-body', 'data-key-path': key, dangerouslySetInnerHTML: { __html: html || '' } });
  const top = (label) => h('div', { className: 'lp-top' }, h('span', null, 'LIMBO / STUDIO'), h('span', null, label));
  const label = (text, key) => h('p', { className: 'lp-kicker', 'data-key-path': key }, text || '');

  function HomePreview({ entry, getAsset }) {
    const d = toJS(entry);
    const hero = d.hero || {}, w = d.workshop || {}, c = d.custom || {}, f = d.featured || {}, a = d.about || {}, k = d.contact || {};
    const vis = d.section_visibility || {};
    const order = Array.isArray(d.section_order) ? d.section_order : ['workshop', 'custom', 'featured', 'about', 'contact'];
    const sections = {
      workshop: h('section', { key: 'workshop', className: 'lp-split' },
        h('div', null, label(w.caption_left, 'workshop.caption_left'), label(w.caption_right, 'workshop.caption_right')),
        img(url(getAsset, w.image), w.image_alt, 'workshop.image')),
      custom: h('section', { key: 'custom', className: 'lp-split lp-reverse' },
        img(url(getAsset, c.image), c.image_alt, 'custom.image'),
        h('div', null, label(c.label, 'custom.label'), lines(c.title, 'custom.title'), label(c.link_text, 'custom.link_text'))),
      featured: h('section', { key: 'featured', className: 'lp-manifesto' },
        label(f.label, 'featured.label'), h('h2', null, 'Progetti con “Mostra in homepage”'), label(f.link_text, 'featured.link_text')),
      about: h('section', { key: 'about', className: 'lp-split' },
        h('div', null, label(a.label, 'about.label'), lines(a.title, 'about.title'), rich(a.body, 'about.body'), label(a.cta, 'about.cta')),
        img(url(getAsset, a.image), a.image_alt, 'about.image')),
      contact: h('section', { key: 'contact', className: 'lp-contact' },
        lines(k.title, 'contact.title'), h('span', { 'data-key-path': 'contact.label' }, k.label || ''))
    };
    return h('main', { className: 'limbo-live-preview' }, top('HOMEPAGE'),
      h('section', { className: 'lp-hero' },
        h('h1', { 'data-key-path': 'hero.intro' }, hero.intro || ''),
        label(hero.index, 'hero.index')),
      order.filter((key) => vis[key] !== false && sections[key]).map((key) => sections[key]));
  }

  function PagePreview({ entry, getAsset }) {
    const d = toJS(entry);
    return h('main', { className: 'limbo-live-preview' }, top(d.eyebrow || 'PAGINA'),
      h('section', { className: 'lp-page-hero' },
        label(d.eyebrow, 'eyebrow'), lines(d.title, 'title', 'h1'),
        h('p', { className: 'lp-lead', 'data-key-path': 'lead' }, d.lead || '')),
      d.image !== undefined ? h('div', { className: 'lp-page-image' }, img(url(getAsset, d.image), d.image_alt, 'image')) : null,
      d.intro_text !== undefined ? h('section', { className: 'lp-split' }, label(d.intro_label, 'intro_label'), h('p', { 'data-key-path': 'intro_text' }, d.intro_text)) : null,
      d.email !== undefined ? h('p', { className: 'lp-lead', 'data-key-path': 'email' }, d.email || d.email_fallback || '') : null,
      d.body !== undefined ? rich(d.body, 'body') : null,
      d.end_label !== undefined ? h('section', { className: 'lp-contact' }, h('span', { 'data-key-path': 'end_label' }, d.end_label), h('span', { 'data-key-path': 'end_link_text' }, d.end_link_text)) : null);
  }

  function ProjectsPreview({ entry, getAsset }) {
    const projects = toJS(entry).projects || [];
    return h('main', { className: 'limbo-live-preview' }, top('PROGETTI'),
      h('div', { className: 'lp-grid' }, projects.map((p, i) => h('article', { className: 'lp-project', key: p.slug || i },
        img(url(getAsset, p.cover), p.title, 'projects.' + i + '.cover'),
        h('h2', { 'data-key-path': 'projects.' + i + '.title' }, p.title || ''),
        h('p', { 'data-key-path': 'projects.' + i + '.category' }, [p.category, p.year, p.featured ? '★ homepage' : ''].filter(Boolean).join(' — ')),
        h('div', { 'data-key-path': 'projects.' + i + '.description' }, p.description || '')))));
  }

  function GalleryPreview({ entry, getAsset }) {
    const collections = toJS(entry).collections || [];
    return h('main', { className: 'limbo-live-preview' }, top('ARCHIVIO SU MISURA'),
      collections.map((item, i) => h('section', { className: 'lp-gallery-section', key: i },
        h('h2', { 'data-key-path': 'collections.' + i + '.title' }, item.title || ''),
        h('div', { className: 'lp-gallery-hero' }, img(url(getAsset, item.hero), item.title, 'collections.' + i + '.hero')),
        h('div', { className: 'lp-grid' }, (item.images || []).map((path, j) => h('div', { key: j }, img(url(getAsset, path), item.title, 'collections.' + i + '.images')))))));
  }

  CMS.registerPreviewStyle('/admin/preview.css');
  CMS.registerPreviewTemplate('home', HomePreview);
  ['projects_page', 'about', 'custom', 'contact'].forEach((name) => CMS.registerPreviewTemplate(name, PagePreview));
  CMS.registerPreviewTemplate('projects', ProjectsPreview);
  CMS.registerPreviewTemplate('custom_gallery', GalleryPreview);
})();
