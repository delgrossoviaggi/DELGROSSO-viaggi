/* DELGROSSO Viaggi — addobbi automatici per feste e ricorrenze.
   Guarda la data di oggi (ora italiana) e, se c'è una festa in calendario,
   aggiunge da solo: una striscia con gli auguri, piccoli addobbi e, a Natale,
   la neve e il cappellino sul logo. Finita la festa, sparisce da solo.
   Non legge e non scrive dati: non tocca né il gestionale né le prenotazioni.
   Per provare una festa in anteprima: aggiungi ?festa=natale (o carnevale, pasqua…) all'indirizzo. */
(()=>{'use strict';

/* Data di oggi in Italia (anche se il telefono del cliente è in un altro fuso) */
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

/* Calendario delle feste: dal / al compresi */
function festaDi(o){
  const t=num(o.y,o.m,o.d), md=o.m*100+o.d, P=pasqua(o.y);
  const tra=(a,b)=>md>=a&&md<=b;
  /* Natale: dall'Immacolata all'Epifania */
  if(md===106) return 'befana';
  if(tra(1231,1231)||tra(101,102)) return 'capodanno';
  if(tra(1224,1226)) return 'natale';
  if(tra(1208,1223)) return 'avvento';
  if(tra(1227,1230)||tra(103,105)) return 'feste';
  /* Carnevale: da giovedì grasso a martedì grasso */
  if(t>=P-52*GIORNO&&t<=P-47*GIORNO) return 'carnevale';
  /* Pasqua: dalla domenica delle Palme a Pasquetta */
  if(t>=P-7*GIORNO&&t<=P+1*GIORNO) return 'pasqua';
  if(md===214) return 'valentino';
  if(md===308) return 'donna';
  if(md===425) return 'liberazione';
  if(md===501) return 'lavoro';
  if(md===602) return 'repubblica';
  if(tra(813,816)) return 'ferragosto';
  if(tra(1029,1031)) return 'halloween';
  return '';
}

/* Testi e colori di ogni festa */
const anno=oggiItalia().y;
const FESTE={
  avvento:   {testo:'Aria di Natale! Scopri le gite di dicembre.', link:'viaggi.html', azione:'Vedi le partenze', natale:true},
  natale:    {testo:'Buon Natale da tutta la famiglia DELGROSSO Viaggi!', natale:true},
  feste:     {testo:'Buone Feste da DELGROSSO Viaggi! Ci vediamo in viaggio.', link:'viaggi.html', azione:'Prossime gite', natale:true},
  capodanno: {testo:'Buon Anno da DELGROSSO Viaggi! Tanti nuovi viaggi insieme.', link:'viaggi.html', azione:'Prossime gite', natale:true},
  befana:    {testo:'Buona Befana da DELGROSSO Viaggi!', link:'viaggi.html', azione:'Prossime gite', natale:true},
  carnevale: {testo:'Buon Carnevale da DELGROSSO Viaggi!', link:'viaggi.html', azione:'Vedi le partenze', coriandoli:true},
  pasqua:    {testo:'Buona Pasqua da DELGROSSO Viaggi!', link:'viaggi.html', azione:'Gite di primavera'},
  valentino: {testo:'Buon San Valentino! Regalate un viaggio a chi amate.', link:'viaggi.html', azione:'Vedi le partenze'},
  donna:     {testo:'Auguri a tutte le donne per l’ 8 marzo!'},
  liberazione:{testo:'Buon 25 Aprile, Festa della Liberazione.', tricolore:true},
  lavoro:    {testo:'Buon Primo Maggio, Festa dei Lavoratori!'},
  repubblica:{testo:'Buona Festa della Repubblica!', tricolore:true},
  ferragosto:{testo:'Buon Ferragosto da DELGROSSO Viaggi!', link:'viaggi.html', azione:'Gite d’estate'},
  halloween: {testo:'Buon Halloween da DELGROSSO Viaggi!'}
};

/* Festa di oggi (oppure quella chiesta per l'anteprima con ?festa=…) */
let chiave='';
try{const q=new URLSearchParams(location.search).get('festa');if(q&&FESTE[q])chiave=q}catch(e){}
if(!chiave)chiave=festaDi(oggiItalia());
if(!chiave)return;
const F=FESTE[chiave];
const html=document.documentElement;
html.classList.add('festa','festa-'+chiave);
if(F.natale)html.classList.add('festa-natalizia');
if(F.tricolore)html.classList.add('festa-tricolore');

const fermo=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;

function striscia(){
  let chiusa=false;
  try{chiusa=sessionStorage.getItem('dg-festa-chiusa')===chiave+anno}catch(e){}
  if(chiusa)return;
  const hdr=document.querySelector('.site-header');
  if(!hdr)return;
  const s=document.createElement('div');
  s.className='festa-striscia';
  s.setAttribute('role','note');
  const t=document.createElement('span');
  t.className='festa-testo';
  t.textContent=F.testo;
  s.appendChild(t);
  if(F.link){
    const a=document.createElement('a');
    a.href=F.link;a.className='festa-link';a.textContent=F.azione+' →';
    s.appendChild(a);
  }
  const x=document.createElement('button');
  x.type='button';x.className='festa-chiudi';x.setAttribute('aria-label','Chiudi gli auguri');x.textContent='×';
  x.addEventListener('click',()=>{s.remove();try{sessionStorage.setItem('dg-festa-chiusa',chiave+anno)}catch(e){}});
  s.appendChild(x);
  hdr.insertBefore(s,hdr.firstChild); /* dentro l'intestazione: resta visibile anche dove l'intestazione è fissa */
}

function caduta(tipo,quanti,durataMs){
  if(fermo)return;
  const box=document.createElement('div');
  box.className='festa-cielo festa-'+tipo;
  box.setAttribute('aria-hidden','true');
  const colori=['#FFB547','#FF6B7D','#3BF0A0','#7A6CFF','#4FC3F7','#FFFFFF'];
  for(let i=0;i<quanti;i++){
    const p=document.createElement('i');
    const dim=tipo==='neve'?(3+Math.random()*5):(6+Math.random()*5);
    p.style.left=(Math.random()*100)+'%';
    p.style.width=dim+'px';p.style.height=(tipo==='neve'?dim:dim*0.45)+'px';
    p.style.animationDuration=(tipo==='neve'?(9+Math.random()*9):(4+Math.random()*4))+'s';
    p.style.animationDelay=(-Math.random()*12)+'s';
    p.style.opacity=tipo==='neve'?(0.35+Math.random()*0.5).toFixed(2):'0.9';
    if(tipo!=='neve')p.style.background=colori[i%colori.length];
    box.appendChild(p);
  }
  document.body.appendChild(box);
  if(durataMs)setTimeout(()=>{box.classList.add('festa-svanisci');setTimeout(()=>box.remove(),1200)},durataMs);
}

function avvia(){
  striscia();
  if(F.natale)caduta('neve',window.innerWidth<700?22:38,0);
  if(F.coriandoli)caduta('coriandoli',40,12000);
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',avvia);else avvia();
})();
