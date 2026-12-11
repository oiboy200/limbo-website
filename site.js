
/* Smooth, inertial desktop wheel scrolling */
(function initInertialScroll(){
  if(window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const start=()=>{
    if(typeof window.Lenis!=='function'||window.__limboLenis)return;
    const lenis=new window.Lenis({
      lerp:0.085,
      wheelMultiplier:0.9,
      smoothWheel:true,
      syncTouch:false,
      touchMultiplier:1
    });
    window.__limboLenis=lenis;
    const raf=(time)=>{lenis.raf(time);requestAnimationFrame(raf);};
    requestAnimationFrame(raf);
  };
  if(typeof window.Lenis==='function'){start();return;}
  const script=document.createElement('script');
  script.src='https://unpkg.com/@studio-freight/lenis@1.0.42/dist/lenis.min.js';
  script.onload=start;
  document.head.appendChild(script);
})();

document.addEventListener('DOMContentLoaded',()=>{
  const source=document.querySelector('.big-logo');
  const target=document.querySelector('.mini-logo');
  const hero=document.querySelector('.hero');
  const reduce=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(!source||!target||!hero||reduce)return;
  const flight=document.createElement('img');
  flight.className='logo-flight';
  flight.src=source.currentSrc||source.src;
  flight.alt='';
  document.body.appendChild(flight);
  source.style.visibility='hidden';
  target.style.visibility='hidden';
  let start=null,end=null,travel=0;
  const phone=window.matchMedia('(max-width:760px)');
  const measure=()=>{
    const a=source.getBoundingClientRect(),b=target.getBoundingClientRect();
    /* Positions at scroll 0, even when measured mid-scroll (mobile toolbars fire resize while scrolling) */
    start={left:a.left,top:a.top+window.scrollY,width:a.width};
    end={left:b.left,top:b.top,width:b.width};
    /* The text above the wordmark scrolls 1:1; with the smoothstep curve the logo would catch up
       with it unless the travel is at least ~1.125x the vertical distance, so it never overlaps the copy */
    travel=Math.max(300,window.innerHeight*.58,(start.top-end.top)*1.15);
    /* The flight sits at its starting box and moves with transform only (smooth, GPU) */
    flight.style.left=start.left+'px';flight.style.top=start.top+'px';flight.style.width=start.width+'px';
    render();
  };
  const place=(x,y,w)=>{flight.style.transform='translate3d('+(x-start.left)+'px,'+(y-start.top)+'px,0) scale('+(w/start.width)+')';};
  const render=()=>{
    if(!start||!end)return;
    const y=window.scrollY;
    if(phone.matches){
      /* Phones: the wordmark rises exactly with the page (so it never touches the copy above
         or the image below) while it shrinks, then docks in the header */
      const distance=Math.max(1,start.top-end.top);
      const p=Math.max(0,Math.min(1,y/distance));
      const eased=p*p*(3-2*p);
      place(start.left+(end.left-start.left)*eased,Math.max(end.top,start.top-y),start.width+(end.width-start.width)*eased);
      return;
    }
    const p=Math.max(0,Math.min(1,y/travel));
    const eased=p*p*(3-2*p);
    const lerp=(a,b)=>a+(b-a)*eased;
    place(lerp(start.left,end.left),lerp(start.top,end.top),lerp(start.width,end.width));
  };
  if(source.complete)measure();else source.addEventListener('load',measure,{once:true});
  window.addEventListener('scroll',render,{passive:true});
  window.addEventListener('resize',measure);
});

function initWorkshopImageMotion(){
  const firstWorkshop=document.querySelector('.home-image-section .home-image-link');
  if(!firstWorkshop)return;
  const section=firstWorkshop.closest('.home-image-section');
  let ticking=false;
  const update=()=>{
    const rect=section.getBoundingClientRect();
    const vh=window.innerHeight;
    const progress=Math.max(0,Math.min(1,(vh*.82-rect.top)/(vh*.62)));
    const scale=1.42-(.42*progress);
    firstWorkshop.style.setProperty('--workshop-frame-scale',scale.toFixed(3));
    ticking=false;
  };
  const onScroll=()=>{if(!ticking){ticking=true;requestAnimationFrame(update);}};
  window.addEventListener('scroll',onScroll,{passive:true});
  window.addEventListener('resize',onScroll);
  update();
}
document.addEventListener('DOMContentLoaded',initWorkshopImageMotion);

/* Mobile menu */
document.addEventListener('DOMContentLoaded',()=>{
  const button=document.querySelector('.menu-toggle'),nav=document.querySelector('.site-header nav');
  if(!button||!nav)return;
  const set=open=>{
    nav.classList.toggle('open',open);document.documentElement.classList.toggle('menu-open',open);button.setAttribute('aria-expanded',String(open));
    const lenis=window.__limboLenis;if(lenis)open?lenis.stop():lenis.start();
  };
  button.addEventListener('click',()=>set(!nav.classList.contains('open')));
  nav.querySelectorAll('a').forEach(a=>a.addEventListener('click',()=>set(false)));
  document.addEventListener('keydown',e=>{if(e.key==='Escape')set(false);});
});

/* ------------------------------------------------------------------
   CONTENT LAYER
   Every editable text/image lives in /content/{it,en}/… (managed by the CMS).
   HTML elements declare where their content comes from:
     data-c="site.nav.projects"      → text
     data-c-title="page.title"       → text, "\n" = line break, "®" = superscript span
     data-c-html="page.body"         → rich text (HTML)
     data-c-src / data-c-alt / data-c-href / data-c-aria → attributes
   "site." = content/{lang}/site.json, "page." = the current page file.
   The text already in the HTML is only a fallback.
------------------------------------------------------------------- */
(async function limboContent(){
  const LANGS=['it','en'],DEFAULT_LANG='it';
  const params=new URLSearchParams(location.search);
  /* Visual editor: the page runs inside /admin/visual/ (same origin) with ?edit=1.
     Content is then requested from the editor, which holds unpublished drafts. */
  let EDIT=false;
  if(params.get('edit')==='1'&&window.parent!==window){try{EDIT=window.parent.location.origin===location.origin;}catch(e){EDIT=false;}}
  let stored=null;try{stored=localStorage.getItem('limbo-language');}catch(e){}
  const requested=params.get('lang');
  const lang=LANGS.includes(requested)?requested:LANGS.includes(stored)?stored:DEFAULT_LANG;
  document.documentElement.lang=lang;
  /* Mobile: the header shows only the hamburger; a copy of the language switch lives inside the menu */
  const headerSwitch=document.querySelector('.site-header > .language-switch'),headerNav=document.querySelector('.site-header nav');
  if(headerSwitch&&headerNav&&!headerNav.querySelector('.menu-language')){const copy=headerSwitch.cloneNode(true);copy.classList.add('menu-language');headerNav.append(copy);}
  document.querySelectorAll('.language-option').forEach(b=>{
    const active=b.dataset.lang===lang;
    b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));
    b.addEventListener('click',()=>{if(b.dataset.lang!==lang){try{localStorage.setItem('limbo-language',b.dataset.lang);}catch(e){}location.reload();}});
  });

  const pageId=document.body?.dataset.page||'home';
  const fetchJSON=async path=>{try{const r=await fetch(path,{cache:'no-cache'});return r.ok?await r.json():null;}catch(e){return null;}};
  let askEditor=null;
  if(EDIT){
    const pending=new Map();let seq=0;
    window.addEventListener('message',e=>{
      if(e.origin!==location.origin||e.source!==window.parent||!e.data||e.data.limbo!=='content')return;
      const done=pending.get(e.data.id);if(done){pending.delete(e.data.id);done(e.data.data??null);}
    });
    askEditor=path=>new Promise(resolve=>{const id=++seq;pending.set(id,resolve);window.parent.postMessage({limbo:'get',id,path:path.replace(/^\//,'')},location.origin);setTimeout(()=>{if(pending.has(id)){pending.delete(id);resolve(null);}},15000);});
  }
  const get=path=>askEditor?askEditor(path):fetchJSON(path);
  const base='/content/'+lang+'/';
  const pageFiles={home:'pages/home.json',projects:'pages/projects.json',about:'pages/about.json',custom:'pages/custom.json',contact:'pages/contact.json'};
  const [media,site,page,projectData,galleryData]=await Promise.all([
    get('/content/shared-media.json'),
    get(base+'site.json'),
    pageFiles[pageId]?get(base+pageFiles[pageId]):null,
    ['home','projects','project'].includes(pageId)?get(base+'projects.json'):null,
    ['home','custom'].includes(pageId)?get(base+'custom-gallery.json'):null
  ]);
  const projects=Array.isArray(projectData?.projects)?projectData.projects:[];
  const data={site:site||{},page:page||{}};
  const S=(path,fallback='')=>{const v=path.split('.').reduce((o,k)=>o==null?undefined:o[k],data);return v===undefined||v===null||v===''?fallback:v;};
  const has=v=>v!==undefined&&v!==null&&v!=='';
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const titleHTML=s=>esc(s).replace(/\r?\n/g,'<br>').replace(/®/g,'<span>®</span>');
  const el=(tag,cls,text)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;};

  /* Generic bindings */
  const bind=(root=document)=>{
    const each=(attr,fn)=>root.querySelectorAll('['+attr+']').forEach(n=>{const v=S(n.getAttribute(attr),null);if(has(v))fn(n,v);});
    each('data-c',(n,v)=>{n.textContent=v;});
    each('data-c-title',(n,v)=>{n.innerHTML=titleHTML(v);});
    each('data-c-html',(n,v)=>{n.innerHTML=v;});
    each('data-c-src',(n,v)=>{n.src=v;});
    each('data-c-alt',(n,v)=>{n.alt=v;});
    each('data-c-href',(n,v)=>{n.href=v;});
    each('data-c-aria',(n,v)=>{n.setAttribute('aria-label',v);});
  };
  bind();

  if(media?.logo)document.querySelectorAll('.mini-logo img,.footer-logo img,.big-logo,.logo-flight').forEach(img=>{if(img.getAttribute('src')!==media.logo)img.src=media.logo;});

  const setSEO=(title,description)=>{
    if(has(title))document.title=title;
    if(has(description)){let m=document.querySelector('meta[name="description"]');if(!m){m=el('meta');m.name='description';document.head.append(m);}m.content=description;}
  };
  setSEO(S('page.seo.title'),S('page.seo.description'));
  /* Tag list-rendered elements with their content key, so the visual editor can edit them */
  const tag=(node,attr,key)=>{node.setAttribute(attr,key);return node;};
  const projectURL=p=>'project-japan.html?project='+encodeURIComponent(p.slug||'');

  /* Homepage: section order/visibility + featured projects (free tiles are filled with
     the custom collections that have a "home" position, up to 4 tiles) */
  if(pageId==='home'){
    const main=document.querySelector('.limbo-home');
    const sections={};document.querySelectorAll('[data-section]').forEach(s=>{sections[s.dataset.section]=s;});
    const visibility=page?.section_visibility||{};
    Object.entries(sections).forEach(([key,s])=>{const hidden=visibility[key]===false;s.hidden=hidden;s.style.display=hidden?'none':'';});
    const order=Array.isArray(page?.section_order)?page.section_order:['workshop','custom','featured','about','contact'];
    if(main)order.forEach(key=>{if(sections[key])main.appendChild(sections[key]);});
    const grid=document.querySelector('.home-projects');
    const featured=projects.filter(p=>p.featured);
    const tiles=featured.map(p=>({href:projectURL(p),src:p.cover,title:p.title,detail:[String(p.location||'').split(',')[0].trim(),p.year].filter(has).join(' — '),srcKey:'projects.projects.'+projects.indexOf(p)+'.cover',titleKey:'projects.projects.'+projects.indexOf(p)+'.title'}));
    (Array.isArray(galleryData?.collections)?galleryData.collections:[]).map((c,i)=>({c,i})).filter(x=>x.c.home>0).sort((a,b)=>a.c.home-b.c.home).slice(0,Math.max(0,4-tiles.length)).forEach(({c,i})=>{
      const k='gallery.collections.'+i+'.';
      tiles.push({href:'custom.html#collection-'+(i+1),src:c.hero||c.images?.[0],title:c.title,detail:S('site.nav.custom'),srcKey:c.hero?k+'hero':k+'images.0',titleKey:k+'title'});
    });
    if(grid&&tiles.length){
      grid.innerHTML='';
      tiles.forEach((t,i)=>{
        const a=el('a','home-project '+(i%2===0?'home-project-a':'home-project-b'));a.href=t.href;
        const im=tag(el('img'),'data-c-src',t.srcKey);im.src=t.src||'';im.alt=t.title||'';im.loading='lazy';
        const meta=el('div');meta.append(tag(el('b','',t.title||''),'data-c',t.titleKey),el('span','',t.detail||''));
        a.append(im,meta);grid.append(a);
      });
    }
  }

  /* Projects index */
  if(pageId==='projects'){
    const grid=document.querySelector('.project-list');
    if(grid&&projects.length){
      grid.innerHTML='';
      projects.forEach((p,pi)=>{
        const a=el('a','project-card');a.href=projectURL(p);
        const im=tag(el('img'),'data-c-src','projects.projects.'+pi+'.cover');im.src=p.cover||'';im.alt=p.title||'';
        const meta=el('p','project-meta');meta.append(el('span','',String(p.title||'').toUpperCase()),el('span','',(p.category||'')+' ↗'));
        a.append(im,meta);grid.append(a);
      });
    }
  }

  /* Custom archive */
  if(pageId==='custom'){
    const gallery=document.querySelector('#custom-gallery');
    const collections=Array.isArray(galleryData?.collections)?galleryData.collections:[];
    if(gallery&&collections.length){
      gallery.classList.add('custom-projects');gallery.innerHTML='';
      collections.forEach((item,index)=>{
        const label=item.title||'';
        const section=el('section','custom-project');section.id='collection-'+(index+1);
        const k='gallery.collections.'+index+'.';
        const heading=el('div','custom-project-heading');heading.append(tag(el('h2','',label),'data-c',k+'title'),el('span','',String(index+1).padStart(2,'0')));section.append(heading);
        const heroSrc=item.hero||item.images?.[0]||'';
        const heroKey=item.hero?k+'hero':k+'images.0';
        const hero=el('figure','custom-project-hero');const heroImg=tag(el('img','custom-project-hero-image'),'data-c-src',heroKey);heroImg.src=heroSrc;heroImg.alt=label;hero.append(heroImg);section.append(hero);
        const details=el('div','custom-project-details');
        (item.images||[]).forEach((src,j)=>{if(!src||src===heroSrc)return;const f=el('figure','custom-project-detail');const im=tag(el('img'),'data-c-src',k+'images.'+j);im.src=src;im.alt=label;im.loading='lazy';f.append(im);details.append(f);});
        if(details.children.length)section.append(details);
        gallery.append(section);
      });
      const target=/^#collection-\d+$/.test(location.hash)&&gallery.querySelector(location.hash);
      if(target)requestAnimationFrame(()=>target.scrollIntoView());
    }
  }

  /* Contact email */
  if(pageId==='contact'){
    const box=document.querySelector('.contact-email');
    if(box){
      const email=S('page.email');
      if(has(email)){box.textContent='';const a=el('a','',email);a.href='mailto:'+email;box.append(a);}
      else box.textContent=S('page.email_fallback',box.textContent);
    }
  }

  /* Project detail (project-japan.html?project=slug) */
  if(pageId==='project'){
    const slug=new URLSearchParams(location.search).get('project');
    const p=projects.find(x=>x.slug===slug)||projects[0];
    const main=document.querySelector('.page-main');
    if(p&&main){
      const k='projects.projects.'+projects.indexOf(p)+'.';
      const L=k=>S('site.project.'+k);
      const title=p.title||'',year=String(p.year||'');
      setSEO(title+' — LIMBO',p.description);
      main.classList.add('case-study');main.innerHTML='';
      const top=el('div','case-topline');top.append(el('p','eyebrow',L('eyebrow')+(year?' / '+year:'')),el('span','',L('index')));main.append(top);
      main.append(tag(el('h1','case-title',title),'data-c',k+'title'));
      const deck=el('div','case-deck');const facts=el('div','case-facts');
      [[L('scope'),p.category],[L('year'),year],[L('location'),p.location||S('site.footer.location')]].forEach(([k,v])=>{if(!has(v))return;const item=el('div');item.append(el('span','',k),el('b','',v));facts.append(item);});
      deck.append(tag(el('p','',p.description||''),'data-c',k+'description'),facts);main.append(deck);
      const wrap=el('div','case-gallery');
      const useGallery=Array.isArray(p.gallery)&&p.gallery.length;
      const images=useGallery?p.gallery:[p.cover].filter(Boolean);
      images.forEach((src,i)=>{
        const f=el('figure','case-image case-image-'+(i+1));
        const im=tag(el('img'),'data-c-src',k+(useGallery?'gallery.'+i:'cover'));im.src=src;im.alt=title+' — '+(i+1);im.loading=i>1?'lazy':'eager';
        const cap=el('figcaption');cap.append(el('span','',String(i+1).padStart(2,'0')),el('span','',title.toUpperCase()));
        f.append(im,cap);wrap.append(f);
      });
      main.append(wrap);
      const end=el('div','case-end');
      const back=el('a','',L('back'));back.href='projects.html';
      const contact=el('a','',L('contact'));contact.href='contact.html';
      end.append(back,contact);main.append(end);
    }
  }

  /* Which file each "site." / "page." key lives in (used by the visual editor) */
  window.__limboContent={lang,page:pageId,sources:{site:'content/'+lang+'/site.json',page:pageFiles[pageId]?'content/'+lang+'/'+pageFiles[pageId]:null,projects:projectData?'content/'+lang+'/projects.json':null,gallery:galleryData?'content/'+lang+'/custom-gallery.json':null}};
  document.documentElement.classList.add('limbo-content-ready');
  document.dispatchEvent(new CustomEvent('limbo:content-ready',{detail:{lang,page:pageId}}));
  if(EDIT){const b=document.createElement('script');b.src='/admin/visual/bridge.js?v=4';document.head.append(b);}
})();
