/* DELGROSSO Viaggi — addobbi automatici per feste e ricorrenze.
   Guarda la data di oggi (ora italiana) e, se c'è una festa in calendario,
   aggiunge da solo gli auguri e qualche addobbo. Finita la festa, sparisce da solo.

   SICUREZZA: gli addobbi non possono mai bloccare il sito.
   - partono solo DOPO che la pagina è caricata e il telefono è libero;
   - ogni parte è protetta: se qualcosa va storto, gli addobbi spariscono e il sito resta com'è;
   - non bloccano mai tocchi e clic (sono "trasparenti" per il dito);
   - si fermano quando la pagina non è in primo piano e per chi ha chiesto meno animazioni;
   - non leggono e non scrivono dati: non toccano gestionale né prenotazioni.

   Anteprima di una festa: aggiungi ?festa=natale (o vigilia, fineanno, annonuovo, carnevale, pasqua…) all'indirizzo.
   Anteprima del conto alla rovescia: ?festa=fineanno&ora=23:59:45 */
(()=>{'use strict';
try{

/* ---------- che giorno è in Italia ---------- */
function oggiItalia(){
  try{
    const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Rome',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
    const g=t=>Number(p.find(x=>x.type===t).value);
    return {y:g('year'),m:g('month'),d:g('day')};
  }catch(e){const n=new Date();return {y:n.getFullYear(),m:n.getMonth()+1,d:n.getDate()}}
}
/* Domenica di Pasqua (calendario gregoriano) */
function pasqua(y){
  const a=y%19,b=Math.floor(y/100),c=y%100,d=Math.floor(b/4),e=b%4,f=Math.floor((b+8)/25),
        g=Math.floor((b-f+1)/3),h=(19*a+b-d-g+15)%30,i=Math.floor(c/4),k=c%4,
        l=(32+2*e+2*i-h-k)%7,m=Math.floor((a+11*h+22*l)/451),
        mese=Math.floor((h+l-7*m+114)/31),giorno=((h+l-7*m+114)%31)+1;
  return Date.UTC(y,mese-1,giorno);
}
const GIORNO=86400000;
const num=(y,m,d)=>Date.UTC(y,m-1,d);

/* ---------- calendario delle feste (dal / al compresi) ---------- */
function festaDi(o){
  const t=num(o.y,o.m,o.d), md=o.m*100+o.d, P=pasqua(o.y);
  const tra=(a,b)=>md>=a&&md<=b;
  if(md===106) return 'befana';
  if(md===1231) return 'fineanno';
  if(md===101) return 'annonuovo';
  if(md===1224) return 'vigilia';
  if(md===1225) return 'natale';
  if(tra(1208,1223)) return 'avvento';
  if(tra(1226,1230)||tra(102,105)) return 'feste';
  if(t>=P-52*GIORNO&&t<=P-47*GIORNO) return 'carnevale';   /* giovedì grasso → martedì grasso */
  if(t>=P-7*GIORNO&&t<=P+1*GIORNO) return 'pasqua';        /* Palme → Pasquetta */
  if(md===214) return 'valentino';
  if(md===308) return 'donna';
  if(md===425) return 'liberazione';
  if(md===501) return 'lavoro';
  if(md===602) return 'repubblica';
  if(tra(813,816)) return 'ferragosto';
  if(tra(1029,1031)) return 'halloween';
  return '';
}

const oggi=oggiItalia();
const FESTE={
  avvento:    {titolo:'Aria di Natale', testo:'Scopri le gite di dicembre', link:'viaggi.html', azione:'Vedi le partenze', natale:true},
  vigilia:    {titolo:'Buona Vigilia di Natale', testo:'da DELGROSSO Viaggi & Limousine Bus', natale:true, saluto:'Buona Vigilia!'},
  natale:     {titolo:'Buon Natale', testo:'da DELGROSSO Viaggi & Limousine Bus', natale:true, saluto:'Buon Natale!'},
  feste:      {titolo:'Buone Feste', testo:'da DELGROSSO Viaggi & Limousine Bus', link:'viaggi.html', azione:'Prossime gite', natale:true},
  fineanno:   {titolo:'Buon Fine Anno '+oggi.y, testo:'da DELGROSSO Viaggi & Limousine Bus', natale:true, capo:true, saluto:'Buon Fine Anno!'},
  annonuovo:  {titolo:'BUON ANNO '+oggi.y, testo:'da DELGROSSO Viaggi & Limousine Bus', natale:true, capo:true, saluto:'Buon Anno '+oggi.y+'!'},
  befana:     {titolo:'Buona Befana', testo:'da DELGROSSO Viaggi', link:'viaggi.html', azione:'Prossime gite', natale:true, saluto:'Buona Befana!'},
  carnevale:  {titolo:'Buon Carnevale', testo:'da DELGROSSO Viaggi', link:'viaggi.html', azione:'Vedi le partenze', coriandoli:true},
  pasqua:     {titolo:'Buona Pasqua', testo:'da DELGROSSO Viaggi', link:'viaggi.html', azione:'Gite di primavera'},
  valentino:  {titolo:'Buon San Valentino', testo:'regalate un viaggio a chi amate', link:'viaggi.html', azione:'Vedi le partenze'},
  donna:      {titolo:'8 marzo', testo:'auguri a tutte le donne'},
  liberazione:{titolo:'25 Aprile', testo:'Festa della Liberazione', tricolore:true},
  lavoro:     {titolo:'Primo Maggio', testo:'Festa dei Lavoratori'},
  repubblica: {titolo:'2 Giugno', testo:'Festa della Repubblica', tricolore:true},
  ferragosto: {titolo:'Buon Ferragosto', testo:'da DELGROSSO Viaggi', link:'viaggi.html', azione:'Gite d’estate'},
  halloween:  {titolo:'Buon Halloween', testo:'da DELGROSSO Viaggi'}
};

let chiave='';
try{const q=new URLSearchParams(location.search).get('festa');if(q&&FESTE[q])chiave=q}catch(e){}
if(!chiave)chiave=festaDi(oggi);
if(!chiave)return;
const F=FESTE[chiave];
const html=document.documentElement;
const fermo=!!(window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches);
const telefono=window.innerWidth<700;
/* dispositivi poco potenti: meno addobbi fin dall'inizio */
const debole=((navigator.deviceMemory||8)<=2)||((navigator.hardwareConcurrency||8)<=2);
const medio=!debole&&(((navigator.deviceMemory||8)<=4)||((navigator.hardwareConcurrency||8)<=4));
const aggiunti=[];          /* tutto ciò che aggiungiamo, per poterlo togliere in un colpo */
let timerSlitta=0;

/* se qualcosa va storto: via gli addobbi, il sito resta intatto */
function togliTutto(){
  try{clearTimeout(timerSlitta);clearTimeout(timerAmici);clearInterval(timerConto);clearTimeout(timerFuochi);aggiunti.forEach(n=>n&&n.remove());html.classList.remove('festa','festa-'+chiave,'festa-natalizia','festa-tricolore','festa-capodanno','festa-pausa')}catch(e){}
}
const protetto=fn=>function(){try{return fn.apply(this,arguments)}catch(e){togliTutto()}};

/* ---------- striscia degli auguri ---------- */
function striscia(){
  let chiusa=false;
  try{chiusa=sessionStorage.getItem('dg-festa-chiusa')===chiave+oggi.y}catch(e){}
  if(chiusa)return;
  const hdr=document.querySelector('.site-header');
  if(!hdr)return;
  const s=document.createElement('div');
  s.className='festa-striscia';
  s.setAttribute('role','note');
  const t=document.createElement('p');
  t.className='festa-testo';
  const b=document.createElement('strong');b.className='festa-titolo';b.textContent=F.titolo;
  t.appendChild(b);
  const sotto=document.createElement('span');sotto.className='festa-sotto';sotto.textContent=F.testo;
  t.appendChild(sotto);
  if(F.link){
    t.classList.add('con-link');
    const a=document.createElement('a');
    a.href=F.link;a.className='festa-link';a.textContent=F.azione+' →';
    t.appendChild(a);
  }
  s.appendChild(t);
  const x=document.createElement('button');
  x.type='button';x.className='festa-chiudi';x.setAttribute('aria-label','Chiudi gli auguri');x.textContent='×';
  x.addEventListener('click',protetto(()=>{s.remove();try{sessionStorage.setItem('dg-festa-chiusa',chiave+oggi.y)}catch(e){}}));
  s.appendChild(x);
  hdr.insertBefore(s,hdr.firstChild);
  aggiunti.push(s);
}

/* ---------- lucine colorate sotto il menu ---------- */
function lucine(){
  const hdr=document.querySelector('.site-header');
  if(!hdr)return;
  const l=document.createElement('div');
  l.className='festa-lucine';
  l.setAttribute('aria-hidden','true');
  hdr.appendChild(l);
  aggiunti.push(l);
}

/* ---------- neve o coriandoli ---------- */
function caduta(tipo,quanti,durataMs){
  if(fermo)return;
  const box=document.createElement('div');
  box.className='festa-cielo festa-'+tipo;
  box.setAttribute('aria-hidden','true');
  const colori=['#FFB547','#FF6B7D','#3BF0A0','#7A6CFF','#4FC3F7','#FFFFFF'];
  for(let i=0;i<quanti;i++){
    const p=document.createElement('i');
    const fiocco=tipo==='neve'&&i%5===0;            /* ogni tanto un fiocco a stella */
    const dim=tipo==='neve'?(fiocco?10+Math.random()*8:2.5+Math.random()*4.5):(6+Math.random()*5);
    if(fiocco)p.className='fiocco';
    p.style.left=(Math.random()*100)+'%';
    p.style.width=dim+'px';p.style.height=(tipo==='neve'?dim:dim*0.45)+'px';
    p.style.animationDuration=(tipo==='neve'?(10+Math.random()*10):(4+Math.random()*4))+'s';
    p.style.animationDelay=(-Math.random()*16)+'s';
    p.style.opacity=tipo==='neve'?(fiocco?0.75:(0.35+Math.random()*0.5)).toFixed(2):'0.9';
    if(tipo!=='neve')p.style.background=colori[i%colori.length];
    box.appendChild(p);
  }
  document.body.appendChild(box);
  aggiunti.push(box);
  if(durataMs)setTimeout(protetto(()=>{box.classList.add('festa-svanisci');setTimeout(()=>box.remove(),1300)}),durataMs);
}

/* ---------- Babbo Natale con la slitta: entra da destra e atterra accanto al logo ---------- */
function slitta(){
  if(fermo||!Element.prototype.animate)return;
  const prossimo=()=>{timerSlitta=setTimeout(giro,(telefono?50:40)*1000+Math.random()*35000)};
  const giro=protetto(()=>{
    if(html.classList.contains('festa-leggera'))return;
    if(document.hidden){timerSlitta=setTimeout(giro,8000);return}
    const logo=document.querySelector('.site-header .brand img');
    const r=logo&&logo.getBoundingClientRect();
    if(!r||!r.width||r.bottom<0){prossimo();return}
    const W=telefono?220:340, H=W*132/440, sc=telefono?0.42:0.5;
    const v=document.createElement('div');
    v.className='festa-slitta';
    v.setAttribute('aria-hidden','true');
    v.style.width=W+'px';
    const gira=document.createElement('span');gira.className='festa-slitta-giro';
    const scia=document.createElement('span');scia.className='festa-scia';
    const img=new Image();
    img.alt='';img.decoding='async';img.src='assets/slitta.svg?v=20261212';
    img.onerror=()=>v.remove();
    gira.appendChild(scia);gira.appendChild(img);v.appendChild(gira);
    document.body.appendChild(v);
    aggiunti.push(v);
    const vw=window.innerWidth, vh=window.innerHeight;
    const x0=vw+30, y0=vh*(telefono?0.34:0.3);
    const x1=vw*0.5-W*0.4, y1=vh*(telefono?0.2:0.16);
    const xf=Math.round(r.right+6), yf=Math.round(r.top+r.height/2-H*sc/2-2);
    const T=(x,y,k)=>`translate(${x}px,${y}px) scale(${k})`;
    const a=v.animate([
      {transform:T(x0,y0,1),opacity:0},
      {transform:T(x0-60,y0-8,1),opacity:1,offset:.05},
      {transform:T(x1,y1,.8),offset:.5},
      {transform:T(xf,yf,sc),opacity:1,offset:.82},
      {transform:T(xf,yf,sc),opacity:1,offset:.95},
      {transform:T(xf,yf,sc),opacity:0}
    ],{duration:telefono?10000:12000,easing:'ease-in-out',fill:'forwards'});
    a.onfinish=()=>v.remove();
    setTimeout(()=>v.remove(),16000);             /* sicurezza: sparisce comunque */
    prossimo();
  });
  timerSlitta=setTimeout(giro,5000+Math.random()*3000);   /* prima apparizione dopo pochi secondi */
}

/* ---------- personaggi di Natale che spuntano dall'angolo e salutano ---------- */
let timerAmici=0;
function personaggi(){
  if(fermo)return;
  const nomi=['pupazzo','omino','pinguino'];
  let n=Math.floor(Math.random()*nomi.length);
  const giro=protetto(()=>{
    if(html.classList.contains('festa-leggera'))return;
    if(document.hidden){timerAmici=setTimeout(giro,8000);return}
    const p=document.createElement('div');
    p.className='festa-amico';
    p.setAttribute('aria-hidden','true');
    const img=new Image();
    img.alt='';img.decoding='async';img.src='assets/'+nomi[n%nomi.length]+'.svg?v=20261211d';
    img.onerror=()=>p.remove();
    const f=document.createElement('span');f.className='festa-fumetto';f.textContent=F.saluto||'Buone Feste!';
    p.appendChild(f);p.appendChild(img);
    document.body.appendChild(p);
    aggiunti.push(p);
    p.addEventListener('animationend',e=>{if(e.target===p)p.remove()});
    setTimeout(()=>p.remove(),10000);
    n++;
    timerAmici=setTimeout(giro,26000+Math.random()*20000);
  });
  timerAmici=setTimeout(giro,14000+Math.random()*6000);
}

/* ---------- Capodanno: conto alla rovescia e fuochi d'artificio ---------- */
let timerConto=0, timerFuochi=0;

/* secondi che mancano alla mezzanotte (ora italiana); per l'anteprima si può simulare l'ora */
let scarto=0;
function secondiAllaMezzanotte(){
  let h,mi,se;
  try{
    const p=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Rome',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date());
    const g=t=>Number(p.find(x=>x.type===t).value);
    h=g('hour');mi=g('minute');se=g('second');
  }catch(e){const n=new Date();h=n.getHours();mi=n.getMinutes();se=n.getSeconds()}
  return 86400-(h*3600+mi*60+se)+scarto;
}
try{
  const q=new URLSearchParams(location.search).get('ora');
  if(q&&/^\d{1,2}:\d{2}(:\d{2})?$/.test(q)){
    const [H,M,S]=q.split(':').map(Number);
    const voluti=86400-(H*3600+M*60+(S||0));
    scarto=voluti-(secondiAllaMezzanotte());
  }
}catch(e){}

const due=n=>String(n).padStart(2,'0');
function contoAllaRovescia(){
  const nuovoAnno=oggi.y+1;
  let grande=null, armato=false;
  const tick=protetto(()=>{
    const left=secondiAllaMezzanotte();
    const strip=document.querySelector('.festa-striscia');
    if(left<=3600&&left>0){                       /* dalle 23:00 */
      armato=true;
      if(strip){
        let c=strip.querySelector('.festa-conto');
        if(!c){c=document.createElement('span');c.className='festa-conto';strip.querySelector('.festa-testo').appendChild(c)}
        const h=Math.floor(left/3600),m=Math.floor(left%3600/60),sec=left%60;
        c.textContent='Mancano '+(h?due(h)+':':'')+due(m)+':'+due(sec)+' al '+nuovoAnno;
      }
      if(left<=10){                              /* gli ultimi 10 secondi, grandi al centro */
        if(!grande){grande=document.createElement('div');grande.className='festa-conto-grande';grande.setAttribute('aria-hidden','true');document.body.appendChild(grande);aggiunti.push(grande)}
        const n=document.createElement('span');n.textContent=String(left);
        grande.replaceChildren(n);
      }
    }
    if(armato&&(left<=0||left>86000)){           /* mezzanotte! */
      clearInterval(timerConto);
      if(grande){grande.replaceChildren();const n=document.createElement('span');n.className='festa-auguri-grandi';n.textContent='BUON '+nuovoAnno+'!';grande.appendChild(n);setTimeout(()=>grande&&grande.remove(),7000)}
      if(strip){
        const t=strip.querySelector('.festa-titolo');if(t)t.textContent='BUON ANNO '+nuovoAnno;
        const c=strip.querySelector('.festa-conto');if(c)c.remove();
      }
      html.classList.add('festa-annonuovo');
      fuochi(telefono?60000:90000);
      timerFuochi=setTimeout(capodannoFuochi,95000);
    }
  });
  tick();
  timerConto=setInterval(tick,1000);
}

/* il primo dell'anno: fuochi all'apertura e poi ogni tanto */
function capodannoFuochi(){
  const giro=protetto(()=>{
    if(!document.hidden)fuochi(telefono?7000:9000);
    timerFuochi=setTimeout(giro,50000+Math.random()*30000);
  });
  timerFuochi=setTimeout(giro,2500);
}

/* fuochi d'artificio leggeri su una tela trasparente */
function fuochi(durata){
  if(fermo||debole||html.classList.contains('festa-leggera')||document.querySelector('.festa-fuochi'))return;
  const c=document.createElement('canvas');
  c.className='festa-fuochi';c.setAttribute('aria-hidden','true');
  const ctx=c.getContext&&c.getContext('2d');
  if(!ctx)return;
  document.body.appendChild(c);aggiunti.push(c);
  const dpr=1;
  let W=0,H=0;
  const misura=()=>{W=innerWidth;H=innerHeight;c.width=W*dpr;c.height=H*dpr;ctx.setTransform(dpr,0,0,dpr,0,0)};
  misura();addEventListener('resize',misura);
  const colori=['#FFD36B','#FF4D5E','#3BF0A0','#4FC3F7','#C59BFF','#FFFFFF','#FF9F43','#FFE9A8'];
  const razzi=[],scintille=[],MAX=telefono||medio?260:480;
  const fine=performance.now()+durata;
  let prossimoLancio=0;
  const scoppia=(x,y,col)=>{
    const n=telefono||medio?34:52, col2=Math.random()<0.35?colori[Math.floor(Math.random()*colori.length)]:col;
    for(let i=0;i<n&&scintille.length<MAX;i++){
      const a=Math.PI*2*i/n+Math.random()*0.2, v=2.2+Math.random()*3.2;
      scintille.push({x,y,px:x,py:y,vx:Math.cos(a)*v,vy:Math.sin(a)*v,vita:1,cal:0.008+Math.random()*0.01,col:i%2?col:col2});
    }
  };
  const fotogramma=protetto(t=>{
    if(!c.isConnected)return;
    ctx.clearRect(0,0,W,H);
    ctx.globalCompositeOperation='lighter';
    if(t<fine&&t>prossimoLancio){
      razzi.push({x:W*(0.12+Math.random()*0.76),y:H+10,vy:-(H*0.012+3+Math.random()*2.5),ty:H*(0.12+Math.random()*0.33),col:colori[Math.floor(Math.random()*colori.length)]});
      prossimoLancio=t+(telefono?380:260)+Math.random()*520;
    }
    for(let i=razzi.length-1;i>=0;i--){
      const r=razzi[i];r.y+=r.vy;r.vy*=0.985;
      ctx.fillStyle='#FFE9A8';ctx.beginPath();ctx.arc(r.x,r.y,2,0,6.283);ctx.fill();
      ctx.fillStyle='rgba(255,200,120,.35)';ctx.fillRect(r.x-1,r.y,2,14);
      if(r.y<=r.ty||r.vy>-1){scoppia(r.x,r.y,r.col);razzi.splice(i,1)}
    }
    ctx.lineCap='round';
    for(let i=scintille.length-1;i>=0;i--){
      const p=scintille[i];
      p.px=p.x;p.py=p.y;p.vx*=0.982;p.vy=p.vy*0.982+0.045;p.x+=p.vx;p.y+=p.vy;p.vita-=p.cal;
      if(p.vita<=0){scintille.splice(i,1);continue}
      ctx.globalAlpha=Math.max(0,p.vita);
      ctx.strokeStyle=p.col;ctx.lineWidth=telefono?2.2:2.8;
      ctx.beginPath();ctx.moveTo(p.px,p.py);ctx.lineTo(p.x,p.y);ctx.stroke();
    }
    ctx.globalAlpha=1;ctx.globalCompositeOperation='source-over';
    if(t>=fine&&!razzi.length&&!scintille.length){removeEventListener('resize',misura);c.remove();return}
    requestAnimationFrame(fotogramma);
  });
  requestAnimationFrame(fotogramma);
  setTimeout(()=>{if(c.isConnected){removeEventListener('resize',misura);c.remove()}},durata+8000);  /* sicurezza */
}

/* ---------- sorvegliante: se la pagina rallenta, gli addobbi pesanti si spengono da soli ---------- */
function leggera(){
  try{
    html.classList.add('festa-leggera');
    clearTimeout(timerSlitta);clearTimeout(timerAmici);clearTimeout(timerFuochi);
    document.querySelectorAll('.festa-cielo,.festa-slitta,.festa-amico,.festa-fuochi').forEach(n=>n.remove());
    try{sessionStorage.setItem('dg-festa-leggera','1')}catch(e){}
  }catch(e){togliTutto()}
}
function sorveglia(){
  if(fermo)return;
  try{if(sessionStorage.getItem('dg-festa-leggera')==='1'){leggera();return}}catch(e){}
  let lenti=0,prove=0;
  const misura=protetto(()=>{
    if(html.classList.contains('festa-leggera'))return;
    if(document.hidden){setTimeout(misura,5000);return}
    let fot=0,lungo=0,prima=performance.now(),ult=prima;
    const passo=t=>{
      fot++; if(t-ult>120)lungo++; ult=t;
      if(t-prima<2000){requestAnimationFrame(passo);return}
      const fps=fot*1000/(t-prima);
      if(fps<28||lungo>=3)lenti++;else lenti=0;
      prove++;
      if(lenti>=2){leggera();return}          /* due controlli lenti di fila: alleggerisce */
      setTimeout(misura,prove<4?3000:15000);
    };
    requestAnimationFrame(passo);
  });
  setTimeout(misura,1500);
}

/* ---------- avvio, solo quando la pagina è pronta ---------- */
const avvia=protetto(()=>{
  html.classList.add('festa','festa-'+chiave);
  if(F.natale)html.classList.add('festa-natalizia');
  if(F.tricolore)html.classList.add('festa-tricolore');
  if(F.capo)html.classList.add('festa-capodanno');
  striscia();
  if(F.natale){
    lucine();
    if(!debole){caduta('neve',telefono||medio?12:22,0);if(!F.capo)slitta();personaggi()}
  }
  if(chiave==='fineanno')contoAllaRovescia();
  if(chiave==='annonuovo')capodannoFuochi();
  if(F.coriandoli&&!debole)caduta('coriandoli',telefono||medio?18:30,12000);
  sorveglia();
  /* pagina in secondo piano: animazioni ferme, niente batteria sprecata */
  document.addEventListener('visibilitychange',protetto(()=>html.classList.toggle('festa-pausa',document.hidden)));
});
const quandoLibero=()=>{ if('requestIdleCallback' in window)requestIdleCallback(avvia,{timeout:2500});else setTimeout(avvia,400) };
if(document.readyState==='complete')quandoLibero();else addEventListener('load',quandoLibero,{once:true});

}catch(e){/* qualunque problema: nessun addobbo, il sito funziona normalmente */}
})();
