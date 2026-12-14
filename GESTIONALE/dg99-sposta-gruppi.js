/* DELGROSSO DG99 — Sposta gruppi nello stesso bus (14/12/2026)
 * Pagina della versione web: si sceglie la gita e il bus, sulla piantina si tocca il gruppo da
 * spostare e poi i nuovi posti. Se i posti sono di un altro gruppo, i due gruppi si scambiano di
 * posto (sempre gruppi interi). Col mouse, passando sopra a un posto, compare il nome del gruppo.
 * Nessuna scrittura diretta: lo spostamento lo fa il server in un colpo solo con
 * dg_reseat_bookings_multibus_v2 (bus di arrivo = stesso bus). Pagamenti e ricevute non cambiano.
 */
(function(){
'use strict';
const route='sposta-gruppi', $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Number(v)||0, bySeat=(a,b)=>num(a)-num(b);
const fmt=d=>String(d||'').replace(/^(\d{4})-(\d{2})-(\d{2})$/,(_,a,b,c)=>c+'/'+b+'/'+a);
const today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Rome'});
const active=b=>!/annull|cancel|eliminat/i.test(String(b?.stato||''));
const title=s=>String(s||'').trim().replace(/\s+/g,' ').toLowerCase().replace(/(^|\s|')\S/g,m=>m.toUpperCase());
const nameOf=b=>title(b?.cliente_nome||b?.cliente||'Cliente');
const plural=(n,a,b)=>n+' '+(n===1?a:b);
const q=o=>new URLSearchParams(o).toString();
const T={trips:[],tripId:'',bookings:[],seats:[],layout:null,loading:false,busy:false};
const PK={id:'',sel:new Set(),own:[]};
let msg={err:'',ok:''};

/* ---------- dati ---------- */
async function get(table,params){const r=await window.api(table,q(params),{noCache:true,timeout:20000});if(!Array.isArray(r))throw Error('Dati non disponibili: '+table);return r}
async function loadTrips(){
  const rows=await get('viaggi',{select:'id,titolo,destinazione,data_partenza,stato,posti_totali,autobus_id,bis_numero,bis_parent_id',data_partenza:'gte.'+today(),archiviato_at:'is.null',order:'data_partenza.asc,titolo.asc',limit:'300'});
  T.trips=rows.filter(t=>!/annull/i.test(String(t.stato||'')))
    .sort((a,b)=>String(a.data_partenza).localeCompare(String(b.data_partenza))||String(a.bis_parent_id||a.id).localeCompare(String(b.bis_parent_id||b.id))||num(a.bis_numero)-num(b.bis_numero));
}
async function loadTrip(){
  const t=trip();if(!t){T.bookings=[];T.seats=[];T.layout=null;return}
  const [bk,st,tl,bl,ex]=await Promise.all([
    get('prenotazioni',{select:'id,viaggio_id,cliente,cliente_nome,posti,posti_selezionati,stato,fermata_partenza,riserva_aziendale,telefono',viaggio_id:'eq.'+t.id,limit:'1000'}),
    get('prenotazione_posti',{select:'prenotazione_id,viaggio_id,posto',viaggio_id:'eq.'+t.id,limit:'2000'}),
    get('dg28_trip_layouts',{select:'viaggio_id,autobus_id,configurazione',viaggio_id:'eq.'+t.id}).catch(()=>[]),
    t.autobus_id?get('dg28_bus_layouts',{select:'autobus_id,configurazione',autobus_id:'eq.'+t.autobus_id}).catch(()=>[]):Promise.resolve([]),
    get('dg3_autobus_esterni_viaggio',{select:'viaggio_id,configurazione,attivo',viaggio_id:'eq.'+t.id,attivo:'eq.true'}).catch(()=>[])
  ]);
  T.bookings=bk.filter(active);T.seats=st;
  const rowsOf=x=>x&&x.configurazione&&Array.isArray(x.configurazione.rows)&&x.configurazione.rows.length?x.configurazione.rows:null;
  const trl=tl.find(x=>!t.autobus_id||!x.autobus_id||x.autobus_id===t.autobus_id);
  T.layout=rowsOf(trl)||(!t.autobus_id&&rowsOf(ex[0]))||(t.autobus_id&&rowsOf(bl[0]))||numeric(num(t.posti_totali));
}
function numeric(n){const out=[];for(let i=1;i<=n;i+=4){const c=[];for(let k=0;k<4;k++){if(k===2)c.push({type:'aisle'});const v=i+k;c.push(v<=n?{type:'seat',id:String(v)}:{type:'empty'})}out.push({cells:c})}return out}
const trip=()=>T.trips.find(t=>t.id===T.tripId);
const seatKey=c=>String(c.id??c.label??'');
const seatsOf=b=>{const s=T.seats.filter(x=>x.prenotazione_id===b.id).map(x=>String(x.posto));return (s.length?s:String(b.posti_selezionati||'').split(',').map(x=>x.trim()).filter(Boolean)).sort(bySeat)};
function owner(s){
  for(const x of T.seats)if(String(x.posto)===s){const b=T.bookings.find(y=>y.id===x.prenotazione_id);if(b)return b}
  return T.bookings.find(b=>seatsOf(b).includes(s))||null;
}
const tipOf=b=>`${nameOf(b)}, ${plural(num(b.posti),'persona','persone')}${b.fermata_partenza&&!b.riserva_aziendale?', '+title(b.fermata_partenza):''}. Posti ${seatsOf(b).join(' ')}`;
const tripLabel=t=>fmt(t.data_partenza)+' · '+String(t.titolo||t.destinazione||'Gita').replace(/\s*[—-]\s*BIS\s*·\s*BUS\s*\d+\s*$/i,'')+(num(t.bis_numero)>1||T.trips.some(x=>x.bis_parent_id===t.id)?' · BUS '+(num(t.bis_numero)||1):'');

/* ---------- scambio: stesso calcolo del server ---------- */
function plan(b){
  const ids=[];for(const s of [...PK.sel].sort(bySeat)){const o=owner(s);if(o&&o.id!==b.id&&!ids.includes(o.id))ids.push(o.id)}
  ids.sort();const freed=PK.own.filter(s=>!PK.sel.has(s)).sort(bySeat);let p=0;
  return ids.map(id=>{const o=T.bookings.find(x=>x.id===id),n=num(o&&o.posti),to=freed.slice(p,p+n);p+=n;return {o,to}}).filter(x=>x.o);
}
function pick(b){PK.id=b?b.id:'';PK.own=b?seatsOf(b):[];PK.sel=new Set(PK.own)}

/* ---------- disegno ---------- */
function html(){
  const t=trip();
  const opts='<option value="">Scegli la gita e il bus</option>'+T.trips.map(x=>`<option value="${esc(x.id)}"${x.id===T.tripId?' selected':''}>${esc(tripLabel(x))}</option>`).join('');
  let body='';
  if(T.loading)body='<p class="dg99-muted">Carico la piantina…</p>';
  else if(t&&T.layout){
    const b=PK.id?T.bookings.find(x=>x.id===PK.id):null,need=b?num(b.posti):0,pl=b?plan(b):[],goes={};
    pl.forEach(x=>x.to.forEach(s=>{goes[s]=x.o}));
    const cols=Math.max(...T.layout.map(r=>(r.cells||[]).length),1);
    const nm=(s,l)=>`<b>${esc(s)}</b><small>${esc(l)}</small>`;
    const cell=c=>{
      if(c.type!=='seat')return `<span class="dg99-cell ${c.type==='door'?'door':'gap'}">${c.type==='door'?'porta':''}</span>`;
      const s=seatKey(c),lab=String(c.label||c.id||s),o=owner(s),usable=!c.status||c.status==='available';
      if(o&&o.riserva_aziendale&&(!b||o.id!==b.id))return `<span class="dg99-cell seat res">${nm(lab,'DELGROSSO')}</span>`;
      if(!b){
        if(o)return `<button type="button" class="dg99-cell seat busy" data-dg99="group" data-o="${o.id}" data-v="${esc(s)}" data-tip="${esc(tipOf(o))}" aria-label="Posto ${esc(lab)}: ${esc(tipOf(o))}">${nm(lab,nameOf(o))}</button>`;
        return `<span class="dg99-cell seat ${usable?'free':'off'}">${esc(lab)}</span>`;
      }
      if(o&&o.id!==b.id){const on=PK.sel.has(s);return `<button type="button" class="dg99-cell seat ${on?'sel':'busy'}" data-dg99="swap" data-o="${o.id}" data-v="${esc(s)}" data-tip="${esc(on?'Qui va '+nameOf(b)+'. '+tipOf(o):tipOf(o))}" aria-pressed="${on}">${nm(lab,on?nameOf(b):nameOf(o))}</button>`}
      if(!usable&&!PK.sel.has(s))return `<span class="dg99-cell seat off">${esc(lab)}</span>`;
      const on=PK.sel.has(s),g=!on&&goes[s];
      if(g)return `<button type="button" class="dg99-cell seat to" data-dg99="seat" data-v="${esc(s)}" data-tip="${esc('Qui va '+nameOf(g)+' (scambio)')}">${nm(lab,nameOf(g))}</button>`;
      return `<button type="button" class="dg99-cell seat ${on?'sel':'free'}" data-dg99="seat" data-v="${esc(s)}" aria-pressed="${on}">${on?nm(lab,nameOf(b)):esc(lab)}</button>`;
    };
    body=`${b
      ?`<div class="dg99-legend"><span><i class="sel"></i>${esc(nameOf(b))}</span><span><i class="free"></i>Libero</span><span><i class="busy"></i>Altro gruppo: si scambia</span>${pl.length?'<span><i class="to"></i>Dove va l’altro gruppo</span>':''}</div>`
      :`<p class="dg99-step"><b>Tocca il gruppo da spostare.</b> Col mouse, passando sopra a un posto vedi di chi è.</p>`}
      <div class="dg99-mapwrap"><div class="dg99-map" style="--cols:${cols}"><div class="dg99-front">Autista</div>${T.layout.map(r=>`<div class="dg99-row">${(r.cells||[]).map(cell).join('')}</div>`).join('')}</div></div>
      ${b?`<div class="dg99-bar"><div class="dg99-status"><span>Sposta <b>${esc(nameOf(b))}</b>, ${plural(need,'persona','persone')}: tocca ${need>1?'i nuovi posti':'il nuovo posto'}</span><b class="dg99-count">${PK.sel.size} di ${need}</b></div>
        ${pl.length?`<p class="dg99-plan">⇄ Scambio: ${pl.map(x=>`<b>${esc(nameOf(x.o))}</b> va ${x.to.length>1?'ai posti':'al posto'} ${esc(x.to.join(', '))}`).join('; ')}</p>`:''}
        <div class="dg99-btns"><button type="button" class="dg99-primary" data-dg99="save" ${PK.sel.size===need&&!T.busy?'':'disabled'}>${T.busy?'Salvo…':pl.length?'Salva e scambia i posti':'Salva i nuovi posti'}</button><button type="button" class="dg99-ghost" data-dg99="back">Cambia gruppo</button></div></div>`:''}`;
  } else if(T.tripId) body='<p class="dg99-muted">Questo bus non ha la piantina.</p>';
  else body='<p class="dg99-muted">Scegli la gita e il bus: compare la piantina con i nomi dei gruppi.</p>';
  return `<header class="dg99-title"><div><h2>Sposta gruppi nello stesso bus</h2><p>Scegli la gita, tocca il gruppo e poi i nuovi posti. Se sono di un altro gruppo, i due gruppi si scambiano di posto. Pagamenti e ricevute restano uguali.</p></div><button type="button" class="dg99-ghost" data-dg99="refresh">↻ Aggiorna</button></header>
    <label class="dg99-select"><span>Gita e bus</span><select id="dg99-trip">${opts}</select></label>
    ${msg.err?`<div class="dg99-error" role="alert">${esc(msg.err)}</div>`:''}${msg.ok?`<div class="dg99-ok" role="status">${msg.ok}</div>`:''}
    <section class="dg99-panel">${body}</section>`;
}
function draw(){const host=$('page-'+route);if(!host)return;hideTip();const f=document.activeElement&&host.contains(document.activeElement)?document.activeElement.dataset.v:'';host.innerHTML=html();if(f){const e=host.querySelector(`[data-v="${CSS.escape(f)}"]`);if(e)e.focus({preventScroll:true})}}

/* ---------- azioni ---------- */
async function refresh(keep){
  if(T.loading)return;
  T.loading=true;if(!keep)msg={err:'',ok:''};draw();
  try{await loadTrips();if(T.tripId&&!trip())T.tripId='';await loadTrip()}catch(e){msg.err='Impossibile caricare i dati: '+(e.message||e)}
  T.loading=false;pick(null);draw();
}
async function chooseTrip(id){T.tripId=id;msg={err:'',ok:''};pick(null);T.loading=true;draw();try{await loadTrip()}catch(e){msg.err='Impossibile caricare la piantina: '+(e.message||e)}T.loading=false;draw()}
function toast(t){msg.err=t;draw();msg.err=''}
function tapGroup(el){const o=T.bookings.find(x=>x.id===el.dataset.o);if(!o)return;if(seatsOf(o).length!==num(o.posti))return toast(`I posti di ${nameOf(o)} non tornano: sistemali prima dalla sua prenotazione.`);msg={err:'',ok:''};pick(o);draw()}
function tapSeat(el){
  const b=T.bookings.find(x=>x.id===PK.id);if(!b)return;const s=el.dataset.v,need=num(b.posti);
  if(PK.sel.has(s))PK.sel.delete(s);
  else if(PK.sel.size>=need){if(need===1){PK.sel.clear();PK.sel.add(s)}else return toast(`Hai già scelto ${need} posti: togline uno prima.`)}
  else PK.sel.add(s);
  msg.err='';draw();
}
function tapSwap(el){
  const b=T.bookings.find(x=>x.id===PK.id),o=T.bookings.find(x=>x.id===el.dataset.o);if(!b||!o)return;
  const need=num(b.posti),os=seatsOf(o);
  if(os.length!==num(o.posti))return toast(`I posti di ${nameOf(o)} non tornano: sistemali prima dalla sua prenotazione.`);
  if(os.every(s=>PK.sel.has(s))){os.forEach(s=>PK.sel.delete(s));return draw()}
  if(os.length>need)return toast(`${nameOf(o)} sono ${plural(os.length,'persona','persone')}: non entrano al posto di ${plural(need,'persona','persone')}.`);
  const add=os.filter(s=>!PK.sel.has(s));
  if(PK.sel.size+add.length>need&&(os.length===need||(PK.own.every(s=>PK.sel.has(s))&&PK.sel.size===PK.own.length)))PK.sel.clear();
  if(PK.sel.size+add.length>need)return toast(`Per prendere i posti di ${nameOf(o)} ne servono ${os.length}: togline prima ${PK.sel.size+add.length-need} tra quelli scelti.`);
  add.forEach(s=>PK.sel.add(s));msg.err='';draw();
}
const FRIENDLY={SCAMBIO_NON_POSSIBILE:'Lo scambio non è possibile: l’altro gruppo è più grande dei posti che si liberano.',PRENOTAZIONE_TARGET_PARZIALE:'Per scambiare con un altro gruppo devi prendere tutti i suoi posti.',VIAGGIO_CHIUSO:'Il viaggio è chiuso: i posti non si cambiano più.',POSTO_NON_PRENOTABILE_O_BLOCCATO:'Uno dei posti scelti è bloccato: scegline un altro.',OPERATORE_NON_AUTORIZZATO:'Il tuo accesso non può spostare i posti.',POSTI_ORIGINE_INCOERENTI_NEL_GRUPPO:'I posti di questo gruppo non tornano: aggiorna e riprova.'};
const friendly=e=>{const s=String(e&&e.message||e||'');for(const k in FRIENDLY)if(s.includes(k))return FRIENDLY[k];return s.slice(0,240)};
async function save(){
  if(T.busy)return;const b=T.bookings.find(x=>x.id===PK.id),t=trip();if(!b||!t)return;
  const seats=[...PK.sel].sort(bySeat);if(seats.length!==num(b.posti))return;
  if(seats.join()===[...PK.own].sort(bySeat).join()){pick(null);return draw()}
  const pl=plan(b);
  const text='CONFERMI?\n'+nameOf(b)+' ('+plural(num(b.posti),'persona','persone')+') va ai posti '+seats.join(', ')+(pl.length?'\n'+pl.map(x=>nameOf(x.o)+' va ai posti '+x.to.join(', ')).join('\n'):'')+'\n\nPagamenti e ricevute restano uguali.';
  if(!confirm(text))return;
  T.busy=true;draw();
  try{
    const r=await window.api('rpc/dg_reseat_bookings_multibus_v2','',{method:'POST',body:{p_booking_ids:[b.id],p_target_trip_id:t.id,p_target_seats:seats.map(String)},noCache:true,timeout:30000});
    if(r&&r.success===false)throw Error(r.error||'Spostamento non confermato.');
    const moved=(r&&r.displaced||[]).map(d=>`<b>${esc(d.client||'Cliente')}</b>: posti ${esc((d.new_seats||[]).join(', '))}`);
    msg={err:'',ok:`✓ Fatto. <b>${esc(nameOf(b))}</b>: posti ${esc(seats.join(', '))}${moved.length?'. '+moved.join('. '):''}. Pagamenti e ricevute non sono cambiati.`};
    T.busy=false;await refresh(true);
    if(typeof window.loadAll==='function')Promise.resolve(window.loadAll(true)).catch(()=>{});
  }catch(e){T.busy=false;msg={err:'Spostamento NON fatto: '+friendly(e),ok:''};draw()}
}

/* ---------- nome del gruppo al passaggio del mouse ---------- */
let TIP=null;
function hideTip(){if(TIP)TIP.hidden=true;document.querySelectorAll('.dg99-cell.hl').forEach(x=>x.classList.remove('hl'))}
function showTip(el){
  if(!TIP){TIP=document.createElement('div');TIP.className='dg99-tip';TIP.setAttribute('role','tooltip');document.body.appendChild(TIP)}
  hideTip();TIP.textContent=el.dataset.tip;TIP.hidden=false;
  const map=el.closest('.dg99-map');if(map&&el.dataset.o)map.querySelectorAll(`[data-o="${CSS.escape(el.dataset.o)}"]`).forEach(x=>x.classList.add('hl'));
  const r=el.getBoundingClientRect(),w=TIP.offsetWidth,h=TIP.offsetHeight;
  TIP.style.left=Math.max(8,Math.min(innerWidth-w-8,r.left+r.width/2-w/2))+'px';TIP.style.top=(r.top-h-8>=8?r.top-h-8:r.bottom+8)+'px';
}

function init(){
  const content=document.querySelector('main.main > .content')||document.querySelector('main .content');
  if(!content)return;
  if(!$('page-'+route)){const sec=document.createElement('section');sec.className='page dg99-page';sec.id='page-'+route;content.appendChild(sec)}
  if(typeof PAGE_META!=='undefined')PAGE_META[route]=['Sposta gruppi nello stesso bus','Sulla piantina: tocca il gruppo e i nuovi posti, anche con scambio'];
  const previousGo=window.go;
  if(typeof previousGo==='function')window.go=function(p){const out=previousGo.apply(this,arguments);if(p===route)refresh();return out};
  window.dg99OpenSpostaGruppi=function(tripId){if(tripId)T.tripId=tripId;if(typeof window.dg44Go==='function')window.dg44Go(route);else if(typeof window.go==='function')window.go(route)};
  document.addEventListener('change',e=>{if(e.target.id==='dg99-trip')chooseTrip(e.target.value)});
  document.addEventListener('click',e=>{
    const a=e.target.closest('[data-dg99]');if(!a||!a.closest('#page-'+route))return;
    e.preventDefault();const k=a.dataset.dg99;
    if(k==='refresh')refresh();else if(k==='group')tapGroup(a);else if(k==='seat')tapSeat(a);else if(k==='swap')tapSwap(a);else if(k==='save')save();else if(k==='back'){pick(null);draw()}
  });
  document.addEventListener('pointerover',e=>{if(e.pointerType!=='mouse')return;const el=e.target.closest&&e.target.closest('.dg99-page [data-tip]');if(el)showTip(el)});
  document.addEventListener('pointerout',e=>{const el=e.target.closest&&e.target.closest('.dg99-page [data-tip]');if(el&&!el.contains(e.relatedTarget))hideTip()});
  document.addEventListener('pointerdown',()=>hideTip(),true);
  document.addEventListener('scroll',()=>hideTip(),true);
  if(location.hash==='#'+route)refresh();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();
