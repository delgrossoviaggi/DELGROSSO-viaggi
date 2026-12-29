/* DELGROSSO Viaggi — sito pubblico 2026.
   Legge solo dati pubblici: partenze dal gestionale tramite il bridge (js/gestionale.js),
   foto, flotta e news dal progetto Supabase del sito. Nessun segreto in questo file. */
(()=>{'use strict';
const SITE='https://bhsanrbadsqcpbtxupmr.supabase.co';
const SITE_KEY='sb_publishable_jcc3RIJmNnXZdhcmFuIKFg_EpxO_rBp'; // chiave pubblicabile (sola lettura pubblica)
const WA='https://wa.me/393208815899';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const page=document.body.dataset.page||'';
const MESI=['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre'];
const GIORNI=['domenica','lunedì','martedì','mercoledì','giovedì','venerdì','sabato'];
const dparts=iso=>{const d=new Date(String(iso).slice(0,10)+'T12:00:00');return {d:d.getDate(),m:MESI[d.getMonth()],w:GIORNI[d.getDay()],y:d.getFullYear(),mi:d.getMonth()}};
const dLong=iso=>{const p=dparts(iso);return `${p.w} ${p.d} ${p.m} ${p.y}`};
const hhmm=t=>t?String(t).slice(0,5):'';
const eur=v=>{const n=Number(v)||0;return '€ '+(Number.isInteger(n)?n:n.toFixed(2).replace('.',','))};
const small=s=>String(s||'').replace(/\s+/g,' ').trim();
/* Nomi scritti in maiuscolo nel gestionale -> lettura più gradevole */
const nice=s=>{s=small(s).replace(/\s*\(\s*[A-Za-z]{2}\s*\)\s*$/,'').replace(/\s*[-–—]?\s*\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\s*$/,'').replace(/\s*[—–]\s*BIS.*$/i,'');
  if(!/[a-zà-ù]/.test(s.replace(/\bG\.co\b/gi,'')))s=s.toLowerCase().replace(/(^|[\s'(&/-])([a-zà-ù])/g,(m,a,b)=>a+b.toUpperCase()).replace(/\b(E|Di|De|Del|Della|In|A|Al|Alla|Da|Con|Per)\b/g,(w,_,i)=>i===0?w:w.toLowerCase()).replace(/\bG\.co\b/i,'G.co').replace(/\b(?!(?:Di|Da|De|Al|In|Lo|La|Le|Il)\b)([A-Z][a-z])\b/g,m=>m.toUpperCase());
  return s};
const stopsOf=t=>[...new Set(String(t.luogo_partenza||'').split(/\s*(?:\||;|,|\n|\/|•|\s-\s|\s-|-\s)\s*/).map(x=>nice(x)).filter(Boolean))];
const tripName=t=>nice(t.titolo||t.destinazione||'Gita');
const poster=t=>{const u=String(t.locandina||t.immagine||'');return /^https:\/\//.test(u)?locLeggera(u):''};

/* ---------- menu e anno ---------- */
const hdr=$('.site-header'),mb=$('.menu-btn');
if(mb)mb.addEventListener('click',()=>{const o=hdr.classList.toggle('open');mb.setAttribute('aria-expanded',String(o));mb.setAttribute('aria-label',o?'Chiudi il menu':'Apri il menu')});
if(page==='home'&&hdr){const f=()=>hdr.classList.toggle('scrolled',scrollY>40);addEventListener('scroll',f,{passive:true});f()}
document.querySelectorAll('[data-year]').forEach(x=>x.textContent=new Date().getFullYear());

/* ---------- dati del sito (foto, flotta, news) ---------- */
async function rows(table,query){
  const ctl=new AbortController(),tm=setTimeout(()=>ctl.abort(),9000);
  try{const r=await fetch(`${SITE}/rest/v1/${table}?${query}`,{headers:{apikey:SITE_KEY,Accept:'application/json'},signal:ctl.signal});if(!r.ok)throw new Error(r.status);const d=await r.json();return Array.isArray(d)?d:[]}
  finally{clearTimeout(tm)}
}
const okUrl=u=>/^https:\/\/bhsanrbadsqcpbtxupmr\.supabase\.co\/storage\/v1\/object\/public\/site-media\//.test(String(u||''));
const urlsOf=x=>{const g=(Array.isArray(x&&x.gallery_urls)?x.gallery_urls:[]).filter(okUrl);return g.length?g:(okUrl(x&&x.cover_url)?[x.cover_url]:[])};

/* FOTO LEGGERE: copie ridotte in assets/foto (s = miniatura, l = grande). Gli originali restano nell'archivio.
   Una foto nuova, non ancora in elenco, si vede con l'originale. */
const FOTO={"carousel-viaggi/8fc05b22-ee54-4df5-82dc-373f7d51f8fc.JPEG":"5080cb30","carousel-viaggi/IMG_4065.jpg":"1016cdf2","carousel-viaggi/IMG_4066.jpg":"bb06670c","carousel-viaggi/IMG_4069.jpg":"9a9930b9","carousel-viaggi/IMG_4320.jpeg":"0778d4ab","carousel/1789053737474-1f0d0ed3-5738-486a-bb2b-d107a9b32360.jpeg":"51834825","carousel/1789053738979-904088f7-c955-4619-89ea-f3a7a5522d41.jpeg":"1a458b8b","carousel/1789053740300-ab6b67fb-dee3-4199-8863-8ea118227a89.jpg":"bb06670c","carousel/1789053746399-e6cc8d56-5893-449e-8b94-698918464fd6.jpg":"9a9930b9","carousel/1789053751378-da8130e9-fcbe-4315-a767-70e37006c532.jpeg":"a8c250e6","carousel/1789053759578-2286b569-1499-4c5f-9ce6-e39593a93d5f.jpeg":"0778d4ab","carousel/1789053763361-35050ce4-6095-4034-bf3f-587273dba008.jpeg":"65977767","carousel/1789053763949-6dbb1d84-3199-4eda-8f52-36cfc9f00185.jpeg":"9b6e4c04","carousel/1789053764630-46506892-0273-4edf-9a41-5e3f3d4407a2.jpeg":"25e46da2","carousel/1789053765552-37bddb54-18bb-427f-85a7-b2a68bb8c500.jpeg":"5080cb30","carousel/1789053766290-26fdf123-33b6-4f2c-b0b4-90811435b0af.jpg":"609d65e3","carousel/1789053766892-2ae19f6a-412f-41bc-9f57-f620e5b35b37.jpg":"9b3488b7","carousel/1789053767531-bedec702-e912-4ccd-b9f9-c89f0d6ba1c1.jpeg":"b2ad8c77","carousel/1789053768224-9abee05b-d939-434c-b551-3d7dbff96db2.jpeg":"7b15f407","carousel/1789053770236-f935fa09-8e99-420f-b86b-afe369d3ac93.jpg":"eb6b7ace","carousel/1789053770798-021a0953-cd57-4d4c-99f2-a525254918a9.jpeg":"c051d3ca","carousel/1789053771377-8ba02b89-544d-49e5-af48-c2de29461eda.jpg":"2e896276","carousel/1789053771985-6fbedff4-f0ed-4b74-baa2-906c88f5539e.jpg":"e339b523","carousel/1789053772587-48c508e7-7222-4ac8-837a-fe74b19d1860.jpeg":"2ba07f0e","carousel/1789053773692-5828476e-60d3-4e0d-acdb-7e8d308fc8f0.png":"094665bb","carousel/1789053776097-9c5b4fbb-9f60-469c-9844-6dd1b9205ef9.jpg":"ea4d9277","carousel/1789053776785-f11de405-3886-476f-aa70-cb58c8f9a31b.jpeg":"609d65e3","carousel/1789053777355-24843810-314b-4031-a0e4-a996ce89676d.jpeg":"27e2d2c2","carousel/1789053778301-ad1552a7-9cdd-424a-ab72-c60cd74e7665.jpeg":"fa065514","carousel/1789053779579-7959bbad-1e2f-4668-9cee-d3c470011dea.jpeg":"ddceb06c","carousel/1789392757975-970eccef-9c68-424e-a95f-80254c9f8024.jpeg":"4f61037d","carousel/1789392853785-c2bc3972-2fd3-4b0c-b5df-31948294d135.jpeg":"f9102d12","carousel/1789392857981-3450d3f6-5efe-4ddb-ac31-037e0c19a4a5.jpeg":"7e79ceae","carousel/1789392858644-e86e6414-24b8-40bc-a04d-c7bdc0ffc2d1.jpeg":"a6422cc6","carousel/1789392859189-1512f1e2-802c-4e1e-82c1-11111cc250a1.jpeg":"27e2d2c2","carousel/1789392859953-59f3a61d-aaa7-4b36-9fc0-abbdc7df3ea7.jpeg":"cf534a95","carousel/1789392861091-ebc52fd2-a9c9-449d-8826-45a469366fd6.jpeg":"cbd5b7fb","carousel/1789392931386-9f40ccdc-77ba-4476-8301-7f2474484268.jpeg":"6be78aef","carousel/1789392931949-51d70667-8006-40a5-8f55-947c1f169c87.jpeg":"2cbb2471","carousel/1789392932288-3057ba5e-e8c1-4fd3-8fc6-53bfa4647356.jpeg":"f3c5c3a3","carousel/1789392933095-dd4502e1-6d9e-4313-8682-d30a4ec391eb.jpeg":"9ebcf9cd","carousel/1789392933904-4c488187-f0de-4b8e-b837-cd01eb24b419.jpeg":"212299c9","carousel/1795729349651-ca04aee3-6a1f-43ac-964e-9c42d41db8f7.png":"59498292","carousel/1795729352292-396d0647-bcc5-4198-8bd9-d06fb42c5afe.jpeg":"ecff71e3","carousel/1795729354867-048de50f-368e-4a53-9ec1-7f744bee45cb.jpeg":"ec5f9dfd","flotta/0b7c6757-7505-4ebb-bf23-0ffca9a64b34.JPEG":"65977767","flotta/1772043756480-34940dfbcd74f.jpeg":"7e79ceae","flotta/1968908b-4581-4416-a876-41a4d11b3dc4-1-.JPEG":"b2ad8c77","flotta/21B0357C-1C72-4F2C-AEC5-5CC9C1955E92.JPG":"1ed94840","flotta/6df26bb6-7786-4a96-9334-122fe97bd9cc.JPEG":"25e46da2","flotta/703285E5-6EF8-4231-BEC6-A8B8C6660275.jpg":"9b3488b7","flotta/72831195-8671-4b2e-9e61-482c5dcb206e-1.JPEG":"a1482323","flotta/72831195-8671-4b2e-9e61-482c5dcb206e.JPEG":"7b15f407","flotta/74ef90e9-306e-4fa4-9514-50e7fc11177a.jpg":"609d65e3","flotta/8fc05b22-ee54-4df5-82dc-373f7d51f8fc.JPEG":"5080cb30","flotta/9556aaf8-f017-4b1b-8379-05a754462120.jpeg":"cc8df286","flotta/FB6F1017-7065-4DC1-9C64-63595E20F92B-2.png":"094665bb","flotta/IMG_0259.JPEG":"ad92e25f","flotta/IMG_0262.JPEG":"656abbf8","flotta/IMG_0797.jpeg":"6be78aef","flotta/IMG_0932.JPEG":"ed9fdab8","flotta/IMG_0939.JPEG":"2a235047","flotta/IMG_0956.JPEG":"2be4eb73","flotta/IMG_0958.JPEG":"84780ccd","flotta/IMG_1239.JPEG":"ddceb06c","flotta/IMG_1582.JPEG":"586227af","flotta/IMG_3227.JPEG":"fa184ce6","flotta/IMG_3658.JPEG":"51834825","flotta/IMG_3664.JPEG":"1a458b8b","flotta/IMG_4065.jpg":"1016cdf2","flotta/IMG_4069.jpg":"9a9930b9","flotta/IMG_4320.jpeg":"0778d4ab","flotta/a86d5b87-fdda-45bc-a588-8b6c1d30ac94.JPEG":"c051d3ca","flotta/bd480af6-edc7-40ac-9a40-f3a719e4d400.jpeg":"c3f3f40b","flotta/ea5082b6-a292-42fa-a979-5c0c00cfa267.jpeg":"f3c5c3a3","flotta/ea5082b6-a292-42fa-a979-5c0c00cfa267.jpg":"2e896276","flotta/gt.JPEG":"609d65e3","flotta/v26044gc0000d9eapmnog65qe6dtrq60_still.jpeg":"fd27c4f6","posts/5F0FFFF7-E1EB-4447-B1A1-075F04B7A391.png":"bd257c58"};
const leggera=(u,t='s')=>{const k=String(u||'').split('/site-media/')[1],h=k&&FOTO[k];return h?`assets/foto/${h}-${t}.webp`:u};
const locLeggera=u=>{const x=/\/assets\/locandine\/(campitello-neve-gennaio-2027-21|epifania-roma-2027-51)\.jpg$/.exec(String(u||''));return x?`assets/locandine/${x[1]}-leggera.webp`:u};

/* ---------- foto (gite, pullman, limousine) ---------- */
let PHOTOS=null;
const shuffle=a=>{a=a.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}return a};
async function photos(){
  if(PHOTOS)return PHOTOS;
  const [car,cv,fl,pa]=await Promise.all([
    rows('carousel_home','select=foto_urls&pubblicato=eq.true&order=sort_order.asc,created_at.desc').catch(()=>[]),
    rows('site_carousel_viaggi','select=image_url&published=eq.true&order=sort_order.asc').catch(()=>[]),
    rows('site_fleet','select=title,cover_url,gallery_urls&published=eq.true&order=sort_order.asc,created_at.asc').catch(()=>[]),
    rows('site_party_events','select=cover_url,gallery_urls&published=eq.true').catch(()=>[])]);
  const uniq=a=>[...new Map(a.filter(okUrl).map(u=>[leggera(u),u])).values()]; // la stessa foto caricata due volte si vede una volta sola
  const gite=uniq(car.flatMap(r=>r.foto_urls||[]).concat(cv.map(r=>r.image_url)));
  const pullman=uniq(fl.filter(x=>!/limo/i.test(x.title)).flatMap(urlsOf));
  const limo=uniq(fl.filter(x=>/limo/i.test(x.title)).flatMap(urlsOf).concat(pa.flatMap(urlsOf)));
  return PHOTOS={gite,pullman,limo,tutte:uniq(gite.concat(pullman,limo))};
}
const FALLBACK=['assets/bus-extra-1400.jpg','assets/bus-bianco-reale-1400.jpg'];
function mosaic(box,urls){
  box.innerHTML=urls.map((u,i)=>`<button type="button" data-g="${i}" aria-label="Ingrandisci la foto ${i+1}"><img src="${esc(leggera(u))}" alt="" loading="lazy" decoding="async"></button>`).join('');
  box.onclick=e=>{const b=e.target.closest('[data-g]');if(b)lightbox(urls,Number(b.dataset.g))};
}
function windowShow(box,urls){
  if(!box||!urls.length)return;
  const list=urls.slice(0,8).map(u=>leggera(u,'l'));let i=0;
  box.innerHTML=`<img src="${esc(list[0])}" alt="" fetchpriority="high"><img class="out" alt="" decoding="async"><div class="dots">${list.map((_,k)=>`<i class="${k?'':'on'}"></i>`).join('')}</div>`;
  if(list.length<2||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  const [a,b]=box.querySelectorAll('img'),dots=box.querySelectorAll('.dots i');let front=a,back=b;
  setInterval(()=>{if(document.hidden)return;i=(i+1)%list.length;back.onload=()=>{back.classList.remove('out');front.classList.add('out');[front,back]=[back,front];dots.forEach((d,k)=>d.classList.toggle('on',k===i))};back.src=list[i]},5000);
}
async function pageTopPhoto(){
  const top=document.querySelector('.page-top[data-photo]');if(!top)return;
  const kind=top.dataset.photo;
  let p;try{p=await photos()}catch{return}
  const pool=(kind==='fleet'?p.pullman:kind==='limo'?(p.limo.length?p.limo:p.pullman):p.gite);
  const u=pool.length?shuffle(pool)[0]:null;if(!u)return;
  const img=new Image();img.className='pt-photo';img.alt='';img.decoding='async';img.src=leggera(u,'l');top.prepend(img);
}
async function galleria(){
  const grid=$('#photoGrid'),more=$('#moreFoto'),f=$('#photoFilters');
  let p;try{p=await photos()}catch{grid.innerHTML='<div class="empty">Non riesco a caricare le foto in questo momento.</div>';return}
  let cat='tutte',n=24;
  const draw=()=>{const all=p[cat]||[];if(!all.length){grid.innerHTML='<div class="empty" style="grid-column:1/-1">Nessuna foto in questa sezione per ora.</div>';more.hidden=true;return}mosaic(grid,all.slice(0,n));more.hidden=all.length<=n};
  f.addEventListener('click',e=>{const b=e.target.closest('[data-f]');if(!b)return;cat=b.dataset.f;n=24;f.querySelectorAll('[data-f]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw()});
  more.addEventListener('click',()=>{n+=24;draw()});
  draw();
}

/* ---------- partenze ---------- */
function avail(t){
  const a=typeof gestTripAvailability==='function'?gestTripAvailability(t):{soldOut:false,known:false,free:0};
  return {sold:a.soldOut,known:a.known,free:a.free};
}
function statusPill(t){
  const a=avail(t);
  if(a.sold)return '<span class="pill sold">Sold out</span>';
  if(!a.known)return '<span class="pill info">Posti da verificare</span>';
  if(a.free<=5)return `<span class="pill poco">${a.free===1?'Ultimo posto':'Ultimi '+a.free+' posti'}</span>`;
  return `<span class="pill ok">${a.free} posti liberi</span>`;
}
/* linea del percorso: le prime fermate collegate, poi quante ne restano */
function route(st){
  if(!st.length)return '';
  const show=st.slice(0,1),rest=st.length-show.length;
  return `<span class="route" aria-label="Partenza da ${esc(st.join(', '))}">${show.map((s,i)=>`${i?'<span class="ln"></span>':''}<span class="st">${esc(s)}</span>`).join('')}${rest>0?`<span class="ln"></span><span class="more">+${rest} ${rest===1?'altra fermata':'altre fermate'}</span>`:''}</span>`;
}
function ticket(t){
  const p=dparts(t.data_partenza),a=avail(t),img=poster(t),st=stopsOf(t);
  const href=`viaggio.html?id=${encodeURIComponent(t.id)}`;
  return `<a class="ticket${a.sold?' sold':''}" href="${href}">
   <div class="stub"><span class="d">${p.d}</span><span class="m">${p.m.slice(0,3)}</span><span class="w">${p.w.slice(0,3)}</span>${hhmm(t.ora_partenza)&&hhmm(t.ora_partenza)!=='00:00'?`<span class="h">ore ${hhmm(t.ora_partenza)}</span>`:''}</div>
   <div class="tb"><div class="tt"><div><span class="dest">${esc(tripName(t))}</span>${route(st)}</div>${img?`<img class="thumb" src="${esc(img)}" alt="" loading="lazy">`:''}</div>
    ${statusPill(t)}
    <div class="row"><span class="price" data-prezzo="${esc(t.id)}">${eur(t.prezzo)} <small>a persona</small></span><span class="go">${a.sold?'Al completo':'Prenota'}</span></div></div>
   ${img?`<img class="poster" src="${esc(img)}" alt="" loading="lazy">`:''}
  </a>`;
}
/* scheda della gita con foto (locandina, oppure una foto dei nostri viaggi) */
function card(t,photo){
  const p=dparts(t.data_partenza),a=avail(t),img=poster(t)||leggera(photo)||FALLBACK[0],st=stopsOf(t);
  return `<a class="tcard${a.sold?' sold':''}" href="viaggio.html?id=${encodeURIComponent(t.id)}">
   <div class="ph"><img src="${esc(img)}" alt="" loading="lazy" decoding="async"><span class="dt"><b>${p.d}</b>${p.m.slice(0,3)}</span>${statusPill(t)}</div>
   <div class="in"><h3>${esc(tripName(t))}</h3><span class="meta">${esc(p.w.charAt(0).toUpperCase()+p.w.slice(1))}${hhmm(t.ora_partenza)&&hhmm(t.ora_partenza)!=='00:00'?' · ore '+hhmm(t.ora_partenza):''}${st.length?' · da '+esc(st[0])+(st.length>1?' +'+(st.length-1):''):''}</span>
   <div class="bot"><span class="price" data-prezzo="${esc(t.id)}">${eur(t.prezzo)} <small>a persona</small></span><span class="go">${a.sold?'Completo':'Prenota'}</span></div></div></a>`;
}
const photoFor=(p,i)=>p&&p.gite.length?p.gite[i%p.gite.length]:FALLBACK[i%FALLBACK.length];
let TRIPS=null;
async function trips(){
  if(TRIPS)return TRIPS;
  if(typeof getGestionaleTrips!=='function')return TRIPS=[];
  const all=await getGestionaleTrips();
  TRIPS=all.slice().sort((a,b)=>String(a.data_partenza).localeCompare(String(b.data_partenza))||String(a.ora_partenza||'').localeCompare(String(b.ora_partenza||'')));
  return TRIPS;
}
const prezziDa=(list,box)=>{if(typeof dgSegnaPrezzi==='function')dgSegnaPrezzi(list,box)};
const tripsError=`<div class="empty">Non riesco a caricare le partenze in questo momento. Riprova tra poco oppure <a href="${WA}" target="_blank" rel="noopener">scrivici su WhatsApp</a>.</div>`;

async function home(){
  const box=$('#homeTrips');
  try{
    const list=await trips();
    // prima le gite con posti, poi le altre; massimo 4
    const open=list.filter(t=>!avail(t).sold),sold=list.filter(t=>avail(t).sold);
    const show=open.concat(sold).slice(0,6).sort((a,b)=>String(a.data_partenza).localeCompare(String(b.data_partenza)));
    const ph=await photos().catch(()=>null);
    const next=open.find(t=>avail(t).known&&avail(t).free>0);
    if(next){const c=$('#liveChip');c.querySelector('span').textContent=`${avail(next).free} ${avail(next).free===1?'posto libero':'posti liberi'} · ${tripName(next)}`;c.href=`viaggio.html?id=${encodeURIComponent(next.id)}`;c.hidden=false}
    box.innerHTML=show.length?show.map((t,i)=>card(t,photoFor(ph,i))).join(''):`<div class="empty">Nuove partenze in arrivo. <a href="${WA}" target="_blank" rel="noopener">Scrivici</a> per sapere le prossime date.</div>`;
    prezziDa(show,box);
  }catch(e){console.warn(e);box.innerHTML=tripsError}
  // foto della Home (stesse del gestionale) e foto dei mezzi per i servizi
  photos().then(p=>{
    if(p.gite.length)windowShow($('#heroWindow'),p.gite);
    const mix=p.gite.slice(0,6).concat(p.pullman.slice(0,2),p.limo.slice(0,2),p.gite.slice(6,8)).slice(0,10);
    if(mix.length)mosaic($('#homeMosaic'),mix);else mosaic($('#homeMosaic'),FALLBACK);
  }).catch(()=>mosaic($('#homeMosaic'),FALLBACK));
  rows('site_fleet','select=title,cover_url,gallery_urls&published=eq.true&order=sort_order.asc,created_at.asc').then(r=>{
    const limo=r.find(x=>/limo/i.test(x.title)),gt=r.find(x=>!/limo/i.test(x.title));
    const set=(k,x)=>{const u=x&&urlsOf(x)[0],img=document.querySelector(`[data-fleet-img="${k}"]`);if(u&&img)img.src=leggera(u)};
    set('gt',gt);set('limo',limo);
  }).catch(()=>{});
  rows('site_posts','select=id,title,excerpt,cover_url,category,published_at&published=eq.true&order=published_at.desc&limit=3').then(r=>{
    if(!r.length)return;$('#homeNewsWrap').hidden=false;$('#homeNews').innerHTML=r.map(newsCard).join('');
  }).catch(()=>{});
}

async function catalog(){
  const box=$('#allTrips'),fbox=$('#monthFilters'),only=$('#onlyFree');
  let list,PH=null;try{[list,PH]=await Promise.all([trips(),photos().catch(()=>null)])}catch(e){console.warn(e);box.innerHTML=tripsError;return}
  const months=[...new Map(list.map(t=>{const p=dparts(t.data_partenza);return [p.y+'-'+p.mi,p.m+(p.y!==new Date().getFullYear()?' '+p.y:'')]})).entries()];
  let month='tutti';
  const q=new URLSearchParams(location.search).get('cerca');
  fbox.innerHTML=`<button class="chip" type="button" data-m="tutti" aria-pressed="true">Tutti i mesi</button>`+months.map(([k,l])=>`<button class="chip" type="button" data-m="${k}" aria-pressed="false" style="text-transform:capitalize">${esc(l)}</button>`).join('');
  const draw=()=>{
    let l=list.filter(t=>{const p=dparts(t.data_partenza);return month==='tutti'||month===p.y+'-'+p.mi});
    if(only.checked)l=l.filter(t=>!avail(t).sold);
    if(q)l=l.filter(t=>(t.titolo+' '+t.destinazione).toLowerCase().includes(q.toLowerCase()));
    if(!l.length){box.innerHTML=`<div class="empty">Nessuna gita con questi filtri. <a href="${WA}" target="_blank" rel="noopener">Chiedici le prossime date</a>.</div>`;return}
    const groups=new Map();l.forEach(t=>{const p=dparts(t.data_partenza),k=p.m+' '+p.y;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(t)});
    let n=0;box.innerHTML=[...groups].map(([k,g])=>`<h2 class="month-label">${esc(k)}</h2><div class="cards-grid">${g.map(t=>card(t,photoFor(PH,n++))).join('')}</div>`).join('');
    prezziDa(l,box);
  };
  fbox.addEventListener('click',e=>{const b=e.target.closest('[data-m]');if(!b)return;month=b.dataset.m;fbox.querySelectorAll('[data-m]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));draw()});
  only.addEventListener('change',draw);
  draw();
}

/* testo del programma: solo grassetto, titoli e paragrafi, tutto il resto è testo semplice */
function prog(txt){
  const blocks=String(txt||'').replace(/\r/g,'').split(/\n{2,}/).map(b=>b.trim()).filter(Boolean);
  const inline=s=>esc(s).replace(/\*\*(.+?)\*\*/g,'<b>$1</b>').replace(/\n/g,'<br>');
  return blocks.map(b=>/^#{1,3}\s/.test(b)?`<h3>${inline(b.replace(/^#{1,3}\s*/,''))}</h3>`:`<p>${inline(b)}</p>`).join('');
}
/* gita al completo: lista d'attesa dal sito (finisce nella lista d'attesa del gestionale) */
const WAIT_FN='https://chkuayhbmitdmzmmvona.supabase.co/functions/v1/dg107-attesa-sito',WAIT_KEY='sb_publishable_H29K1BV5ZE1rT8xo0PIzVA_wF6zC7je';
function waitForm(t,st,msg){
  return `<form class="form wait-form" id="attesa" novalidate>
    <div><span class="pill sold">Al completo</span><h3 style="margin-top:10px">Mettiti in lista d’attesa</h3><p class="muted" style="margin-top:4px">Se si libera un posto ti scriviamo su WhatsApp, in ordine di richiesta.</p></div>
    <label class="field">Nome e cognome<input name="nome" required autocomplete="name"></label>
    <label class="field">Cellulare <small>per avvisarti su WhatsApp</small><input name="telefono" type="tel" inputmode="tel" required autocomplete="tel"></label>
    <div class="two"><label class="field">Persone<select name="posti">${[1,2,3,4,5,6,7,8].map(n=>`<option>${n}</option>`).join('')}</select></label>
    ${st.length?`<label class="field">Da dove sali?<select name="fermata">${st.map(x=>`<option>${esc(x)}</option>`).join('')}</select></label>`:'<input type="hidden" name="fermata" value="">'}</div>
    <input name="sito" tabindex="-1" autocomplete="off" aria-hidden="true" style="position:absolute;left:-9999px;width:1px;height:1px;opacity:0">
    <label class="check"><input type="checkbox" name="ok" required><span>Accetto che DELGROSSO Viaggi usi questi dati solo per avvisarmi di questa gita (<a href="privacy.html">privacy</a>).</span></label>
    <p class="wait-err" role="alert" hidden style="color:#FF9A8F;font-weight:600;margin:0"></p>
    <button class="btn btn-oro btn-largo" type="submit">Avvisami se si libera un posto</button>
    <a class="link-freccia" href="${WA}?text=${msg}" target="_blank" rel="noopener">Oppure scrivici su WhatsApp</a>
  </form>`;
}
function wireWait(t){
  const f=$('#attesa');if(!f)return;
  f.addEventListener('submit',async e=>{
    e.preventDefault();
    const d=new FormData(f),err=f.querySelector('.wait-err'),btn=f.querySelector('button[type=submit]');
    const bad=m=>{err.textContent=m;err.hidden=false};
    err.hidden=true;
    if(String(d.get('nome')||'').trim().split(/\s+/).length<2)return bad('Scrivi nome e cognome.');
    if(String(d.get('telefono')||'').replace(/\D/g,'').length<9)return bad('Scrivi il tuo numero di cellulare.');
    if(!d.get('ok'))return bad('Spunta il consenso per farti ricontattare.');
    btn.disabled=true;btn.textContent='Invio…';
    try{
      const r=await fetch(WAIT_FN,{method:'POST',headers:{'Content-Type':'application/json',apikey:WAIT_KEY},body:JSON.stringify({tripId:t.id,nome:d.get('nome'),telefono:d.get('telefono'),posti:Number(d.get('posti')||1),fermata:d.get('fermata')||'',sito:d.get('sito')||'',consenso:true})});
      const j=await r.json().catch(()=>({}));
      if(!r.ok||!j.success)throw new Error(j.error||'Non è stato possibile salvare la richiesta.');
      f.outerHTML=`<div class="wait-ok" id="attesa" role="status"><span class="pill ok">Fatto</span><h3 style="margin-top:10px">Sei in lista d’attesa</h3><p class="muted" style="margin-top:4px">${j.gia?'Eri già in lista per questa gita: ':''}Se si libera un posto per ${esc(tripName(t))} ti scriviamo su WhatsApp. Non serve fare altro.</p></div>`;
    }catch(x){btn.disabled=false;btn.textContent='Avvisami se si libera un posto';bad(x.message+' Puoi anche scriverci su WhatsApp.')}
  });
}
/* nota sul pagamento nella pagina della gita: solo online quando la regola è attiva nel gestionale */
function tripPayNote(t){
  window.__dgTrip=t;
  if(window.DGManutenzione&&DGManutenzione.attiva())return '<b>Pagamenti online in manutenzione.</b> Per prenotare scrivici su WhatsApp: <a href="https://wa.me/393208815899" target="_blank" rel="noopener">320 881 5899</a>.';
  const r=window.__dgPay;
  if(r&&r.obbligatorio)return `<b>Si paga solo online, non in contanti.</b> Quando prenoti paghi subito l’intero importo con carta (anche prepagata), Apple Pay, Google Pay o PayPal. Il posto è confermato solo a pagamento avvenuto: se non paghi entro ${r.minuti%60?r.minuti+' minuti':r.minuti===60?'1 ora':r.minuti/60+' ore'}, la prenotazione si annulla. ${typeof dgTestoMinimo==='function'?dgTestoMinimo():''}`;
  return typeof dgPagamentoIntero==='function'&&dgPagamentoIntero(t)?'<b>Il posto si blocca solo con il pagamento.</b> Si paga subito l’intero importo in contanti, senza acconto: nella conferma trovi il numero WhatsApp a cui scrivere. Finché non paghi, il posto non è garantito e può essere dato ad altri.':'Per bloccare i posti serve un acconto entro 2 giorni dalla prenotazione: nella conferma trovi il numero WhatsApp a cui scrivere. Trascorsi 2 giorni senza acconto, i posti vengono svincolati.';
}
if(typeof dgRegolePagamento==='function')dgRegolePagamento().then(r=>{
  window.__dgPay=r;
  const n=document.getElementById('tripPayNote');if(n&&window.__dgTrip)n.innerHTML=tripPayNote(window.__dgTrip);
  const h=document.getElementById('payStep');if(h&&window.DGManutenzione&&DGManutenzione.attiva())h.textContent='Pagamenti online in manutenzione: per prenotare scrivici su WhatsApp al 320 881 5899.';
  else if(h&&r&&!r.obbligatorio)h.textContent='Ricevi il PDF con il numero WhatsApp a cui scrivere: il posto si blocca quando paghi, in contanti.';
}).catch(()=>{});
/* Per Google: indirizzo proprio di ogni gita e dati leggibili (nome, data, prezzo, fermate). Non si vedono nella pagina. */
function perGoogle(tag,attr,testo){const e=document.createElement(tag);Object.entries(attr).forEach(([k,v])=>e.setAttribute(k,v));if(testo)e.textContent=testo;document.head.appendChild(e)}
function datiGoogle(t,name,st,a){
  const url=`https://www.delgrossoviaggi.it/viaggio.html?id=${encodeURIComponent(t.id)}`,img=String(t.locandina||t.immagine||''),prezzo=Number(t.prezzo);
  perGoogle('link',{rel:'canonical',href:url});
  const testo=`${name}, ${dLong(t.data_partenza)}: viaggio in pullman Gran Turismo${st.length?' da '+st.join(', '):''}. Scegli il posto e prenota online.`;
  const m=$('meta[name="description"]');if(m)m.content=testo;
  const d={'@context':'https://schema.org','@type':'TouristTrip',name:`${name} · ${dLong(t.data_partenza)}`,description:testo,url,departureTime:String(t.data_partenza).slice(0,10),provider:{'@type':'Organization','@id':'https://www.delgrossoviaggi.it/#azienda',name:'DELGROSSO Viaggi & Limousine Bus',url:'https://www.delgrossoviaggi.it/'}};
  if(/^https:\/\//.test(img))d.image=img;
  if(prezzo>0){d.offers={'@type':'Offer',price:prezzo.toFixed(2),priceCurrency:'EUR',url};if(a.sold)d.offers.availability='https://schema.org/SoldOut';else if(a.known)d.offers.availability='https://schema.org/InStock'}
  perGoogle('script',{type:'application/ld+json'},JSON.stringify(d));
}
async function detail(){
  const host=$('#tripDetail'),id=new URLSearchParams(location.search).get('id');
  let list;try{list=await trips()}catch(e){host.innerHTML=tripsError;$('#tripTitle').textContent='Gita';return}
  const t=list.find(x=>String(x.id)===String(id));
  if(!t){if(!window.__dgOfflineCatalog)perGoogle('meta',{name:'robots',content:'noindex'});$('#tripTitle').textContent='Gita non disponibile';host.innerHTML=`<div class="empty">Questa gita non è più in programma o è già partita. <a href="viaggi.html">Guarda le prossime partenze</a>.</div>`;return}
  const a=avail(t),img=poster(t),st=stopsOf(t),name=tripName(t);
  document.title=`${name} · ${dLong(t.data_partenza)} | DELGROSSO Viaggi`;
  datiGoogle(t,name,st,a);
  $('#tripTitle').textContent=name;$('#tripLead').textContent=dLong(t.data_partenza).replace(/^./,c=>c.toUpperCase())+(hhmm(t.ora_partenza)&&hhmm(t.ora_partenza)!=='00:00'?' · prima partenza ore '+hhmm(t.ora_partenza):'');
  const msg=encodeURIComponent(`Buongiorno, vorrei informazioni sulla gita ${name} del ${dLong(t.data_partenza)}.`);
  const cta=a.sold
    ?waitForm(t,st,msg)
    :`<a class="btn btn-oro btn-largo" href="prenota.html?viaggio=${encodeURIComponent(t.id)}">Scegli i posti e prenota</a>`;
  host.innerHTML=`<div class="trip-layout">
   <div>${img?`<img class="poster-big" src="${esc(img)}" alt="Locandina della gita ${esc(name)}">`:`<div class="poster-fallback">${esc(name)}</div>`}</div>
   <div class="stack">
    <div class="card stack">
     <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap"><span class="sum-total">${eur(t.prezzo)} <small class="muted" style="font:500 .95rem var(--f-ui)">a persona</small></span>${statusPill(t)}</div>
     <div class="facts">
      <div class="fact"><span>Data</span><b>${esc(dLong(t.data_partenza).replace(/^./,c=>c.toUpperCase()))}</b></div>
      <div class="fact"><span>Prima partenza</span><b>${hhmm(t.ora_partenza)&&hhmm(t.ora_partenza)!=='00:00'?'ore '+hhmm(t.ora_partenza):'Orario da confermare'}</b></div>
     </div>
     ${st.length?`<div><h3 style="margin-bottom:8px">Fermate di partenza</h3><ul class="stops" id="tripStops">${st.map(s=>`<li>${esc(s)}</li>`).join('')}</ul></div>`:''}
     ${cta}
    </div>
    ${t.descrizione&&small(t.descrizione).length>3?`<div class="card desc">${prog(t.descrizione)}</div>`:''}
    <div class="note-box" id="tripPayNote">${tripPayNote(t)}</div>
   </div></div>`;
  // su telefono il pulsante resta sempre visibile in basso
  const b=document.createElement('div');b.className='bar';b.innerHTML=`<div class="info"><b>${eur(t.prezzo)} a persona</b><span>${a.sold?'Al completo':a.known?a.free+(a.free===1?' posto libero':' posti liberi'):'Posti da verificare'}</span></div>${a.sold?`<a class="btn btn-oro" href="#attesa">Lista d’attesa</a>`:`<a class="btn btn-oro" href="prenota.html?viaggio=${encodeURIComponent(t.id)}">Prenota</a>`}`;
  document.body.appendChild(b);document.body.classList.add('has-bar');
  if(a.sold)wireWait(t);
  // prezzo per fermata: se da qualche fermata si paga diverso, il prezzo diventa «da € X» (accanto ai paesi non si scrive)
  if(typeof getTripStops==='function')getTripStops(String(t.active_viaggio_id||t.id)).then(rows=>{
    const base=Number(t.prezzo)||0,list=(Array.isArray(rows)?rows:[]).filter(r=>r&&r.nome);
    // orario, ritrovo e prezzo di ogni fermata, come sono scritti nel gestionale
    const ul=host.querySelector('#tripStops');
    if(ul&&list.length)ul.innerHTML=list.map(r=>{const o=hhmm(r.orario),p=r.prezzo!=null&&r.prezzo!==''&&Number.isFinite(Number(r.prezzo))?Number(r.prezzo):base;
      return `<li class="con-ora"><span class="so${o?'':' vuoto'}">${o||'da definire'}</span><span class="sn">${esc(nice(r.nome))}${small(r.punto_incontro)?`<small>${esc(small(r.punto_incontro))}</small>`:''}</span><span class="sp">${eur(p)}</span></li>`}).join('');
    const pOf=r=>r.prezzo!=null&&r.prezzo!==''&&Number.isFinite(Number(r.prezzo))?Number(r.prezzo):base;
    if(!list.some(r=>pOf(r)!==base))return;
    const min=Math.min(base,...list.map(pOf)),da=`<small class="muted" style="font:500 .95rem var(--f-ui)">da</small> `;
    const tot=host.querySelector('.sum-total');if(tot)tot.innerHTML=`${da}${eur(min)} <small class="muted" style="font:500 .95rem var(--f-ui)">a persona</small>`;
    const bi=b.querySelector('.info b');if(bi)bi.textContent=`da ${eur(min)} a persona`;
  }).catch(()=>{});
  photos().then(p=>{const u=shuffle(p.gite).slice(0,8);if(!u.length)return;const st=$('#tripPhotos');st.innerHTML=u.map((x,i)=>`<button type="button" data-g="${i}" style="border:0;padding:0;background:none;cursor:zoom-in" aria-label="Ingrandisci la foto ${i+1}"><img src="${esc(leggera(x))}" alt="" loading="lazy" decoding="async"></button>`).join('');st.onclick=e=>{const k=e.target.closest('[data-g]');if(k)lightbox(u,Number(k.dataset.g))};$('#tripPhotosWrap').hidden=false}).catch(()=>{});
}

/* ---------- flotta, limousine, party, news ---------- */
let LB=null;
function lightbox(urls,start){
  if(!LB){LB=document.createElement('div');LB.className='lightbox';LB.hidden=true;LB.setAttribute('role','dialog');LB.setAttribute('aria-label','Foto ingrandita');
    LB.innerHTML='<img alt=""><button class="x" type="button" aria-label="Chiudi">×</button><button class="prev" type="button" aria-label="Foto precedente">‹</button><button class="next" type="button" aria-label="Foto successiva">›</button>';document.body.appendChild(LB);
    LB.addEventListener('click',e=>{if(e.target===LB||e.target.classList.contains('x'))LB.hidden=true});
    document.addEventListener('keydown',e=>{if(LB.hidden)return;if(e.key==='Escape')LB.hidden=true;if(e.key==='ArrowRight')LB.querySelector('.next').click();if(e.key==='ArrowLeft')LB.querySelector('.prev').click()})}
  let i=start;const show=()=>{LB.querySelector('img').src=leggera(urls[i],'l')};
  LB.querySelector('.prev').onclick=()=>{i=(i-1+urls.length)%urls.length;show()};LB.querySelector('.next').onclick=()=>{i=(i+1)%urls.length;show()};
  LB.querySelector('.prev').hidden=LB.querySelector('.next').hidden=urls.length<2;show();LB.hidden=false;LB.querySelector('.x').focus();
}
const galleryHtml=(urls,name)=>`<div class="gallery">${urls.map((u,i)=>`<button type="button" data-g="${i}" aria-label="Ingrandisci la foto ${i+1} di ${esc(name)}"><img src="${esc(leggera(u))}" alt="" loading="lazy"></button>`).join('')}</div>`;
function bindGallery(root,urls){root.addEventListener('click',e=>{const b=e.target.closest('[data-g]');if(b)lightbox(urls,Number(b.dataset.g))})}
async function fleet(){
  const box=$('#fleetList');
  try{
    const r=await rows('site_fleet','select=id,title,description,seats,cover_url,gallery_urls&published=eq.true&order=sort_order.asc,created_at.asc');
    if(!r.length){box.innerHTML='<div class="empty">Le foto dei mezzi arrivano a breve.</div>';return}
    box.innerHTML='';
    r.forEach(x=>{const u=urlsOf(x),el=document.createElement('article');el.className='card';
      el.innerHTML=`${u[0]?`<button type="button" data-g="0" style="border:0;padding:0;width:100%;border-radius:12px;overflow:hidden;cursor:zoom-in"><img src="${esc(leggera(u[0]))}" alt="${esc(nice(x.title))}" style="width:100%;aspect-ratio:4/3;object-fit:cover" loading="lazy"></button>`:''}
       <h2 style="margin-top:14px;font-size:1.4rem">${esc(nice(x.title))}</h2>${x.seats?`<span class="pill info" style="margin-top:8px">${x.seats} posti</span>`:''}${x.description?`<p class="muted" style="margin-top:10px">${esc(x.description)}</p>`:''}${u.length>1?galleryHtml(u.slice(1),nice(x.title)).replace(/data-g="(\d+)"/g,(m,n)=>`data-g="${Number(n)+1}"`):''}`;
      bindGallery(el,u);box.appendChild(el)});
  }catch(e){box.innerHTML='<div class="empty">Non riesco a caricare la flotta in questo momento.</div>'}
}
async function limo(){
  const box=$('#limoGallery');
  try{const r=await rows('site_fleet','select=title,cover_url,gallery_urls&published=eq.true');const x=r.find(y=>/limo/i.test(y.title));const u=x?urlsOf(x):[];
    if(!u.length){box.outerHTML='<p class="muted">Le foto arrivano a breve.</p>';return}box.outerHTML=galleryHtml(u,'Limousine Bus').replace('class="gallery"','class="gallery" id="limoGallery"');bindGallery($('#limoGallery'),u)}catch{}
}
async function party(){
  const box=$('#partyList');
  try{const r=await rows('site_party_events','select=id,title,event_date,description,cover_url,gallery_urls&published=eq.true&order=sort_order.asc,created_at.desc');
    if(!r.length){box.innerHTML='<div class="empty">Le foto delle prossime serate arriveranno presto.</div>';return}
    box.innerHTML='';r.forEach(x=>{const u=urlsOf(x),el=document.createElement('article');el.className='card';
      el.innerHTML=`<h2 style="font-size:1.35rem">${esc(x.title)}</h2>${x.event_date?`<p class="muted small" style="margin-top:4px">${esc(dLong(x.event_date))}</p>`:''}${x.description?`<p style="margin-top:8px">${esc(x.description)}</p>`:''}${u.length?galleryHtml(u,x.title):''}`;bindGallery(el,u);box.appendChild(el)});
  }catch{box.innerHTML='<div class="empty">Non riesco a caricare gli eventi in questo momento.</div>'}
}
function newsCard(x){const d=x.published_at?dparts(x.published_at):null;return `<a class="card news-card" href="news.html?id=${encodeURIComponent(x.id)}" style="text-decoration:none;color:inherit;display:flex;flex-direction:column;gap:6px">${okUrl(x.cover_url)?`<img src="${esc(leggera(x.cover_url))}" alt="" loading="lazy">`:''}<span class="small muted">${d?`${d.d} ${d.m} ${d.y}`:''}${x.category?' · '+esc(x.category):''}</span><h3>${esc(x.title)}</h3>${x.excerpt?`<p class="muted">${esc(x.excerpt)}</p>`:''}</a>`}
async function news(){
  const list=$('#newsList'),det=$('#newsDetail'),id=new URLSearchParams(location.search).get('id');
  try{const r=await rows('site_posts','select=id,title,excerpt,body,category,cover_url,published_at&published=eq.true&order=published_at.desc&limit=30');
    const x=id&&r.find(y=>String(y.id)===id);
    if(x){document.title=x.title+' | DELGROSSO Viaggi';det.innerHTML=`<article class="card prose" style="margin-bottom:26px;max-width:none">${okUrl(x.cover_url)?`<img src="${esc(leggera(x.cover_url,'l'))}" alt="" style="width:100%;max-height:460px;object-fit:cover;border-radius:12px;margin-bottom:16px">`:''}<h2 style="margin-top:0">${esc(x.title)}</h2>${x.body?prog(x.body):x.excerpt?`<p>${esc(x.excerpt)}</p>`:''}<p><a class="link-freccia" href="news.html">Tutte le news</a></p></article>`}
    const rest=r.filter(y=>!x||y.id!==x.id);list.innerHTML=rest.length?rest.map(newsCard).join(''):(x?'':'<div class="empty">Nessuna news al momento.</div>');
  }catch{list.innerHTML='<div class="empty">Non riesco a caricare le news in questo momento.</div>'}
}

/* ---------- moduli ---------- */
function contact(){
  const f=$('#contactForm');if(!f)return;
  f.addEventListener('submit',e=>{e.preventDefault();if(!f.reportValidity())return;const d=new FormData(f),x=k=>String(d.get(k)||'').trim();
    const sub='Richiesta dal sito - '+x('name');const body=['Nome: '+x('name'),'E-mail: '+x('email'),'Telefono: '+x('phone'),'Argomento: '+x('service'),'','Messaggio:',x('message')].join('\n');
    $('#contactStatus').textContent='Si apre la tua app di posta con il messaggio pronto: premi «Invia» per spedirlo.';
    location.href=`mailto:info@delgrossoviaggi.it?subject=${encodeURIComponent(sub)}&body=${encodeURIComponent(body)}`});
}
function quote(){
  const f=$('#quoteForm');if(!f)return;
  const q=new URLSearchParams(location.search).get('servizio'),sel=$('#quoteService');if(q&&[...sel.options].some(o=>o.value===q||o.text===q))sel.value=q;
  let sending=false;
  f.addEventListener('submit',async e=>{e.preventDefault();if(sending||!f.reportValidity())return;
    const d=new FormData(f),v=k=>String(d.get(k)||'').trim(),btn=$('#quoteSubmit'),st=$('#quoteStatus');
    const pay={nome:v('nome'),cognome:v('cognome'),telefono:v('telefono'),email:v('email'),servizio:v('servizio'),passeggeri:Number(v('passeggeri')),destinazione:v('destinazione'),partenza:v('partenza'),dataPartenza:v('dataPartenza'),note:v('note')};
    sending=true;btn.disabled=true;btn.textContent='Invio in corso…';st.textContent='';
    try{const r=await gestBridgePublic('quote',pay);if(r&&r.success===false)throw new Error(r.error||'');
      if(r&&r.id&&r.codice)fetch('https://chkuayhbmitdmzmmvona.supabase.co/functions/v1/dg108-avvisi',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'preventivo',id:String(r.id),codice:String(r.codice)}),keepalive:true}).catch(()=>{});
      f.innerHTML=`<div class="ok-box"><b>Richiesta inviata.</b> Ti ricontattiamo al numero ${esc(pay.telefono)} il prima possibile. Grazie!</div>`;
    }catch(err){console.error(err);st.innerHTML=`Non siamo sicuri che la richiesta sia arrivata. Prima di riprovare <a href="${WA}" target="_blank" rel="noopener">scrivici su WhatsApp</a>, così evitiamo doppioni.`;btn.textContent='Esito da verificare'}
  });
}
async function gestBridgePublic(action,payload){
  if(typeof gestBridge==='function')return gestBridge(action,payload);
  const r=await fetch(`${SITE}/functions/v1/gestionale-bridge`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload})});
  const d=await r.json().catch(()=>null);if(!r.ok||(d&&d.error))throw new Error((d&&d.error)||'Servizio non disponibile');return d;
}

({home,viaggi:catalog,viaggio:detail,flotta:fleet,limousine:limo,party,news,contatti:contact,preventivo:quote,galleria}[page]||(()=>{}))();
pageTopPhoto();
})();
