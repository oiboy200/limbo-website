/* LIMBO — editorial trial. Texts come from /content/{it,en}/ like the rest of the site. */
(async()=>{
  const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
  const q=new URLSearchParams(location.search).get('lang');
  let stored;try{stored=localStorage.getItem('limbo-language');}catch(e){}
  const lang=['it','en'].find(l=>l===q)||['it','en'].find(l=>l===stored)||'it';
  document.documentElement.lang=lang;
  $$('[data-lang]').forEach(b=>{
    b.setAttribute('aria-pressed',b.dataset.lang===lang);
    b.onclick=()=>{try{localStorage.setItem('limbo-language',b.dataset.lang);}catch(e){}location.href=location.pathname;};
  });
  const get=f=>fetch('/content/'+lang+'/'+f,{cache:'no-cache'}).then(r=>r.ok?r.json():{}).catch(()=>({}));
  const [site,home,about,contact,gallery,projects]=await Promise.all(['site.json','pages/home.json','pages/about.json','pages/contact.json','custom-gallery.json','projects.json'].map(get));
  const set=(s,v)=>{if(v)$(s).textContent=v;};
  $$('[data-t]').forEach(n=>{const v=n.dataset.t.split('.').reduce((o,k)=>o?.[k],site);if(v)n.textContent=v;});
  set('#intro',home.hero?.intro);$('#columns').innerHTML=about.body||'';set('#lead',about.lead);
  set('#end-title',contact.title);set('#end-lead',contact.lead);set('#place',site.footer?.location);set('#copy',site.footer?.copyright);
  if(home.seo?.title)document.title=home.seo.title;

  /* "CASA ROSA" → "Casa Rosa" */
  const soft=s=>String(s||'').toLocaleLowerCase(lang).replace(/(^|[\s/])(\p{L})/gu,(m,a,b)=>a+b.toLocaleUpperCase(lang)).replace(/ (Di|Of|The|And|E) /g,m=>m.toLowerCase());
  const list=gallery.collections||[],at=d=>list.findIndex(c=>[c.hero,...(c.images||[])].some(x=>String(x).includes('/'+d+'/')));
  $$('[data-dir]').forEach(a=>{
    const i=at(a.dataset.dir);if(i<0)return;
    const name=soft(list[i].title);a.href='custom.html#collection-'+(i+1);
    const t=a.matches('[data-name]')?a:a.querySelector('[data-name]');if(t)t.textContent=name;else a.setAttribute('aria-label',name);
  });

  /* Navigation is white on the dark pictures, black everywhere else */
  const header=$('header'),lights=$$('[data-light]');let toneTick=0;
  const tone=()=>{toneTick=0;const y=header.getBoundingClientRect().top+26;header.classList.toggle('light',lights.some(n=>{const r=n.getBoundingClientRect();return r.top<=y&&r.bottom>y;}));};
  ['scroll','resize'].forEach(e=>addEventListener(e,()=>{if(!toneTick)toneTick=requestAnimationFrame(tone);},{passive:true}));new ResizeObserver(tone).observe(document.body);tone();

  /* Index: pointing at a name (or scrolling to it, on a phone) changes the picture behind */
  const names=$('.names'),grounds=$('.grounds div');
  const entries=[...(projects.projects||[]).map(p=>({name:p.title,src:p.cover,href:'project-japan.html?project='+encodeURIComponent(p.slug)})),
    ...list.map((c,i)=>({name:soft(c.title),src:c.images?.[c.images.length>2?1:0]||c.hero,href:'custom.html#collection-'+(i+1)}))];
  const links=entries.map((e,i)=>{
    const a=document.createElement('a'),im=new Image();a.href=e.href;a.textContent=e.name;im.alt='';im.loading='lazy';im.src=e.src;grounds.append(im);
    names.append(a,i<entries.length-1?', ':'.');
    a.onpointerenter=a.onfocus=()=>show(i);return a;
  });
  const show=i=>{links.forEach((a,k)=>{a.toggleAttribute('aria-current',k===i);grounds.children[k].classList.toggle('on',k===i);});};
  if(links.length)show(0);
  if(matchMedia('(hover:none)').matches){
    let tick=0;addEventListener('scroll',()=>{if(tick)return;tick=requestAnimationFrame(()=>{tick=0;
      const r=names.getBoundingClientRect();if(r.bottom<0||r.top>innerHeight)return;
      show(Math.max(0,Math.min(links.length-1,Math.floor((innerHeight*.5-r.top)/r.height*links.length))));
    });},{passive:true});
  }
})();
