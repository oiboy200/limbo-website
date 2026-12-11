/* LIMBO — experimental home. Texts come from /content/{it,en}/ like the rest of the site. */
(async()=>{
  const $=s=>document.querySelector(s),root=document.documentElement;
  const q=new URLSearchParams(location.search).get('lang');
  let stored;try{stored=localStorage.getItem('limbo-language');}catch(e){}
  const lang=['it','en'].find(l=>l===q)||['it','en'].find(l=>l===stored)||'it';
  root.lang=lang;
  document.querySelectorAll('[data-lang]').forEach(b=>{
    b.setAttribute('aria-pressed',b.dataset.lang===lang);
    b.onclick=()=>{try{localStorage.setItem('limbo-language',b.dataset.lang);}catch(e){}location.href=location.pathname;};
  });
  const get=f=>fetch('/content/'+lang+'/'+f,{cache:'no-cache'}).then(r=>r.ok?r.json():{}).catch(()=>({}));
  const [site,home,about,contact,gallery,projects]=await Promise.all(['site.json','pages/home.json','pages/about.json','pages/contact.json','custom-gallery.json','projects.json'].map(get));

  document.querySelectorAll('[data-t]').forEach(n=>{const v=n.dataset.t.split('.').reduce((o,k)=>o?.[k],site);if(v)n.textContent=v;});
  $('#intro').textContent=home.hero?.intro||'';$('#index').textContent=home.hero?.index||'';
  $('#lead').textContent=about.lead||'';$('#columns').innerHTML=about.body||'';
  $('#end-title').textContent=contact.title||'';$('#end-lead').textContent=contact.lead||'';
  if(home.seo?.title)document.title=home.seo.title;

  /* The works: the window takes the colour of the real frame in the picture.
     one image = full window, two = side by side (object + detail) */
  const A='/limbo_web_assets/';
  const WORKS=[
    {dir:'caffe-nazionale',img:['02','04'],c:'#d8473d',on:'#fff',ink:'#ffc900',project:true},
    {dir:'green',img:['05','02'],c:'#1f6b45',on:'#fff',ink:'#ffc900'},
    {dir:'bicycle',img:['02'],c:'#2347d9',on:'#fff',ink:'#ffc900'},
    {dir:'pink-house',img:['02','04'],c:'#e79aa6',on:'#050505',ink:'#fff'},
    {dir:'blue-orange',img:['04'],c:'#14507f',on:'#fff',ink:'#ffe3ea'},
    {dir:'japan-prints',img:['08','04'],c:'#c9924f',on:'#050505',ink:'#fff'},
    {dir:'red',img:['05'],c:'#5d3a26',on:'#fff',ink:'#fff'},
    {dir:'turquoise-archive',img:['02','01'],c:'#0f7396',on:'#fff',ink:'#050505',inkM:'#fff'}
  ];
  const works=$('#works');works.style.display='contents';
  WORKS.forEach(w=>{
    const i=(gallery.collections||[]).findIndex(c=>[c.hero,...(c.images||[])].some(x=>String(x).includes('/'+w.dir+'/')));
    const p=w.project&&(projects.projects||[]).find(x=>x.slug===w.dir);
    if(!p&&i<0)return;
    const s=document.createElement('section'),a=document.createElement('a');
    s.className='scene work '+(w.img.length>1?'pair':'full');s.dataset.c=w.c;s.dataset.on=w.on;s.style.setProperty('--ink',w.ink);if(w.inkM)s.style.setProperty('--ink-m',w.inkM);
    a.href=p?'project-japan.html?project='+encodeURIComponent(p.slug):'custom.html#collection-'+(i+1);
    const title=p?p.title:gallery.collections[i].title;
    w.img.forEach((n,k)=>{const im=new Image();im.loading='lazy';im.src=A+w.dir+'/'+n+'.webp';im.alt=k?'':title;a.append(im);});
    s.dataset.detail=p?[String(p.location||'').split(',')[0],p.year].filter(Boolean).join(' — '):site.nav?.custom||'';
    const h=document.createElement('h2');h.className='name';h.textContent=title;
    a.append(h);s.append(a);works.append(s);
  });

  /* Sticky scenes have no stable offset: measure the layout position from the heights */
  const scenes=[...document.querySelectorAll('.scene')],samples=$('.samples'),logo=$('.logo'),theme=$('meta[name=theme-color]');
  const label=document.createElement('b');
  let tops=[],F=0,W=0,H=0,now=-1;
  const reduced=matchMedia('(prefers-reduced-motion:reduce)').matches;
  const chips=scenes.map((s,i)=>{
    const a=document.createElement('a'),c=document.createElement('i');a.href='#';a.style.setProperty('--s',s.dataset.c);
    a.setAttribute('aria-label',s.querySelector('.name')?.textContent||(i?contact.title:'LIMBO')||'');a.append(c);
    a.onclick=e=>{e.preventDefault();scrollTo({top:tops[i],behavior:reduced?'auto':'smooth'});};
    samples.append(a);return a;
  });
  samples.append(label);

  const measure=()=>{
    F=$('.moulding').clientTop;W=root.clientWidth;H=$('.end').offsetHeight;
    let y=0;tops=scenes.map(s=>{const t=y;y+=s.offsetHeight;return t;});
    const pad=parseFloat(getComputedStyle($('.first')).paddingLeft)-F;
    document.querySelectorAll('.name').forEach(n=>{
      n.style.fontSize='100px';const r=100*(W-2*F-2*pad)/n.offsetWidth;
      n.style.fontSize=Math.min(r,H*.3)+'px';
    });
    logo.style.width=(W-2*F-2*pad)+'px';
    update();
  };
  const update=()=>{
    const y=scrollY;
    /* wordmark: big in the middle of the picture → small on the frame */
    const big=parseFloat(logo.style.width),small=Math.max(84,F*1.9),t=Math.min(1,Math.max(0,y/(H*.62))),e=t*t*(3-2*t);
    const w=big+(small-big)*e,h=w/4,top0=(H-big/4)/2,top1=(F-small/4)/2;
    logo.style.transform='translate('+(W-w)/2+'px,'+(top0+(top1-top0)*e)+'px) scale('+w/big+')';
    root.style.setProperty('--logo',top0+(top1-top0)*e+h/2<F?'var(--on)':'#ffc900');
    /* frame colour: the scene that covers most of the window */
    let i=0;tops.forEach((s,k)=>{if(y+H*.5>=s)i=k;});
    if(i!==now){
      now=i;const s=scenes[i];root.style.setProperty('--c',s.dataset.c);root.style.setProperty('--on',s.dataset.on);theme.content=s.dataset.c;
      chips.forEach((c,k)=>c.setAttribute('aria-current',k===i));label.textContent=[s.querySelector('.name')?.textContent,s.dataset.detail].filter(Boolean).join(' / ');
    }
  };
  let tick=0;addEventListener('scroll',()=>{if(!tick)tick=requestAnimationFrame(()=>{tick=0;update();});},{passive:true});
  let width=0;addEventListener('resize',()=>{if(root.clientWidth!==width||Math.abs(innerHeight-H)>120){width=root.clientWidth;measure();}});
  document.fonts?.ready.then(measure);measure();
})();
