/* DELGROSSO Viaggi — addobbi automatici per feste e ricorrenze.
   Guarda la data di oggi (ora italiana) e, se c'è una festa in calendario,
   aggiunge da solo gli auguri e qualche addobbo. Finita la festa, sparisce da solo.

   SICUREZZA: gli addobbi non possono mai bloccare il sito.
   - partono solo DOPO che la pagina è caricata e il telefono è libero;
   - ogni parte è protetta: se qualcosa va storto, gli addobbi spariscono e il sito resta com'è;
   - non bloccano mai tocchi e clic (sono "trasparenti" per il dito);
   - si fermano quando la pagina non è in primo piano e per chi ha chiesto meno animazioni;
   - non leggono e non scrivono dati: non toccano gestionale né prenotazioni.

   Anteprima di una festa: aggiungi ?festa=natale (o carnevale, pasqua, capodanno…) all'indirizzo. */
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
  if(tra(1231,1231)||tra(101,102)) return 'capodanno';
  if(tra(1224,1226)) return 'natale';
  if(tra(1208,1223)) return 'avvento';
  if(tra(1227,1230)||tra(103,105)) return 'feste';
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
  natale:     {titolo:'Buon Natale', testo:'da tutta la famiglia DELGROSSO Viaggi', natale:true, saluto:'Buon Natale!'},
  feste:      {titolo:'Buone Feste', testo:'da DELGROSSO Viaggi', link:'viaggi.html', azione:'Prossime gite', natale:true},
  capodanno:  {titolo:'Buon Anno '+(oggi.m===12?oggi.y+1:oggi.y), testo:'tanti nuovi viaggi insieme', link:'viaggi.html', azione:'Prossime gite', natale:true, saluto:'Buon Anno!'},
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
const aggiunti=[];          /* tutto ciò che aggiungiamo, per poterlo togliere in un colpo */
let timerSlitta=0;

/* se qualcosa va storto: via gli addobbi, il sito resta intatto */
function togliTutto(){
  try{clearTimeout(timerSlitta);clearTimeout(timerAmici);aggiunti.forEach(n=>n&&n.remove());html.classList.remove('festa','festa-'+chiave,'festa-natalizia','festa-tricolore','festa-pausa')}catch(e){}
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
  const b=document.createElement('strong');b.textContent=F.titolo;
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
    img.alt='';img.decoding='async';img.src='assets/slitta.svg?v=20261211d';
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

/* ---------- avvio, solo quando la pagina è pronta ---------- */
const avvia=protetto(()=>{
  html.classList.add('festa','festa-'+chiave);
  if(F.natale)html.classList.add('festa-natalizia');
  if(F.tricolore)html.classList.add('festa-tricolore');
  striscia();
  if(F.natale){lucine();caduta('neve',telefono?20:34,0);slitta();personaggi()}
  if(F.coriandoli)caduta('coriandoli',telefono?24:40,12000);
  /* pagina in secondo piano: animazioni ferme, niente batteria sprecata */
  document.addEventListener('visibilitychange',protetto(()=>html.classList.toggle('festa-pausa',document.hidden)));
});
const quandoLibero=()=>{ if('requestIdleCallback' in window)requestIdleCallback(avvia,{timeout:2500});else setTimeout(avvia,400) };
if(document.readyState==='complete')quandoLibero();else addEventListener('load',quandoLibero,{once:true});

}catch(e){/* qualunque problema: nessun addobbo, il sito funziona normalmente */}
})();
