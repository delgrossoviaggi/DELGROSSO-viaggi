/* SCHEDA GITA, in cinque schede:
   Riepilogo (numeri, cosa c'è da sistemare su questa gita, tutte le azioni, fermate e dati),
   Passeggeri (fermata per fermata, incassi), Posti (piantina e spostamenti),
   Partenza (prima: promemoria e solleciti; andata: imbarco; rientro: appello; link per l'autista e liste),
   Conti (spese, quote da passare, chiusura).
   Un viaggio con più bus si guarda bus per bus, con il riepilogo di tutti in alto.
   I vecchi indirizzi (?tab=info, piantina, imbarco, messaggi) portano alla scheda giusta. */
import { fleetOf, S, tripById, busGroup, groupStats, tripStats, tripName, stopsOf, ownPrice, isOnline, isSoldOut, isClosed, hasBus, busName, busNo,
  bookingsOf, nameOf, seatsOf, payState, residuo, accontoScaduto, layoutFor, seatId, seatUsable, seatOwner } from '../data.js';
import { esc, eur, num, fold, dateLong, hhmm, plural, waNumber, telHref, whenIt, phoneDigits } from '../util.js';
import { ic, empty, sheet } from '../ui.js';
import { swoosh, routeLine, firstTime, stateOf, busTabs, scene, photoUrl, photoTag } from '../components.js';
import { reminderText, waHref, needsReminder, promemoriaText, arrivoText, logSent, sentFor } from '../messaggi.js';
import { stopIndex, onBoard, backOf, myName, isRefund, signed, extraOf, doublesOf, doubleOk, openArchived } from '../data.js';
import { titleCase, dateShort, today } from '../util.js';
import { patch, post, del, get, auth, fn } from '../api.js';
import { openReceipt, openConfirmation } from '../pdf.js';
import { attestazione } from '../attestazione.js';
import { fillSheet, fillActions } from '../riempi.js';
import { waitBanner, waitSheet, addWait, askRemove, removeWait, markContacted, waitFor } from '../attesa.js';
import { needsBus, paceWords, onlineOf, onlinePaid, ppOrdersOf } from '../data.js';
import { payLinkSheet, payLinkActions } from '../pagalink.js';
import { contiTab, loadConti, spesaSheet, pickCat, pickMet, saveSpesa, quoteSheet, quoteDo, finePdf, chiusuraSheet, chiusuraOk } from '../gita.js';
import { listaBusPdf, contiBusPdf } from '../buspdf.js';
import { posterSheet, posterShare, posterDown } from '../locandina.js';
import { newBooking, sharedActions } from '../prenota.js';
import { manageButtons, manageActions } from '../gestione.js';
import { manageCard, tripActions, tripForm } from '../gestviaggio.js';
import { routeUrl } from '../percorso.js';
import { messageSheet } from '../messaggio.js';
import { sharePdf } from '../pdf.js';
import { rpc } from '../api.js';
import { dayWords } from '../util.js';
import { firstName } from '../messaggi.js';
import { toast, closeSheet } from '../ui.js';
import { noteInfo, alertText, foglioPdf, fuoriText, splitOf, boardingOf, mainStop } from '../foglio.js';
import { seatPickSheet, pkActions, tipOf } from '../spostagruppi.js';

const V = { id: '', q: '', f: 'tutti', tab: 'riepilogo', min: 10, leg: 'andata', names: true };
const TAB_OF = { info: 'riepilogo', gita: 'riepilogo', piantina: 'posti', imbarco: 'partenza', messaggi: 'partenza' };
const tabOf = k => TAB_OF[k] || k;
const FILTERS = [['tutti', 'Tutti'], ['dapagare', 'Devono pagare'], ['acconto', 'Con acconto'], ['pagati', 'Pagati'], ['scaduti', 'Acconto scaduto'], ['doppie', 'Stesso numero']];
let DUP = new Set();   /* prenotazioni con lo stesso numero di un'altra sulla stessa gita */

function header(t, group) {
  const gs = groupStats(group), time = firstTime(t), s = stateOf([t]);
  return `<header class="trip-hero">
    ${swoosh()}
    <div class="trip-hero-in">
      <a class="back" href="#/viaggi">${ic('back')} Gite</a>
      <div class="trip-hero-top">
        <div>
          <p class="trip-when">${esc(dateLong(t.data_partenza))}</p>
          <h1>${esc(tripName(t))}</h1>
        </div>
        <div class="trip-hero-time">${time ? `<small>partenza</small><b>${esc(time)}</b>` : ''}</div>
      </div>
      <div class="trip-chips"><span class="pill ${s.k}">${esc(s.t)}</span>${hasBus(t) ? `<span class="pill ghost">${ic('bus')} ${esc(busName(t))}</span>` : '<span class="pill warn">Bus da assegnare</span>'}${t.prezzo ? `<span class="pill ghost">${eur(t.prezzo)} a persona</span>` : ''}</div>
      ${routeLine(t)}
    </div>
  </header>
  ${V.tab === 'riepilogo' ? `<section class="trip-scene">
    ${scene({ dest: t.destinazione || tripName(t), time, pax: tripStats(t).pax, cap: tripStats(t).cap, cls: 'big' })}
    ${busCard(t)}
  </section>` : ''}
  ${busTabs(group, t, V.tab)}
  <div class="facts">
    <div><small>Passeggeri${group.length > 1 ? ' (tutti i bus)' : ''}</small><b>${gs.pax}<i>/${gs.cap}</i></b></div>
    <div><small>Incassato</small><b>${eur(gs.paid)}</b></div>
    <div><small>Da incassare</small><b class="${gs.res > 0 ? 'due' : ''}">${eur(gs.res)}</b></div>
  </div>`;
}

function busCard(t) {
  const f = fleetOf(t), url = photoUrl(f, 720, 450), st = tripStats(t);
  return `<div class="buscard">
    ${url ? photoTag(url, busName(t), 'big') : `<span class="busphoto big none">${ic('bus')}<small>${hasBus(t) ? 'Bus esterno' : 'Nessun bus'}</small></span>`}
    <div class="buscard-txt"><small>${group1(t)}</small><b>${esc(busName(t) || 'Bus da assegnare')}</b>
      <span>${f && f.targa ? `Targa ${esc(f.targa)}` : ''}</span><span>${st.pax} passeggeri su ${st.cap} posti</span></div>
  </div>`;
}
const group1 = t => busGroup(t).length > 1 ? 'Bus ' + busNo(t) + ' di questa gita' : 'Il bus di questa gita';

function matches(b) {
  if (V.f === 'dapagare' && !(residuo(b) > 0 && !b.riserva_aziendale)) return false;
  if (V.f === 'acconto' && payState(b).k !== 'part') return false;
  if (V.f === 'pagati' && payState(b).k !== 'ok') return false;
  if (V.f === 'scaduti' && !accontoScaduto(b)) return false;
  if (V.f === 'doppie' && !DUP.has(b.id)) return false;
  const q = fold(V.q).trim();
  if (!q) return true;
  const d = q.replace(/\D/g, '');
  if (!/[a-z]/.test(q) && d) return d.length >= 4 ? phoneDigits(b.telefono).includes(d) : seatsOf(b).includes(d);
  return fold(nameOf(b) + ' ' + (b.fermata_partenza || '')).includes(q);
}

function passengers(t) {
  const dups = doublesOf(busGroup(t));
  DUP = new Set(dups.flatMap(d => d.list.map(b => b.id)));
  const all = bookingsOf(t.id);
  const list = all.filter(matches);
  /* fermata per fermata: quella scritta nella prenotazione e quella che dice la nota
     («2 prendono il pullman a San Severo», «la fermata la prendiamo al Penny») */
  const stops = stopsOf(t).map(s => s.nome);
  const groups = new Map();
  for (const b of list.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'it'))) {
    const ps = boardingOf(b, t);
    for (const p of ps) {
      const label = p.i >= 0 ? stops[p.i] : titleOr(b.fermata_partenza);
      if (!groups.has(label)) groups.set(label, { k: p.i >= 0 ? p.i : 999, n: 0, rows: [] });
      const g = groups.get(label); g.n += p.n || 0; g.rows.push({ b, p, ps });
    }
  }
  const sorted = [...groups].sort((a, b) => a[1].k - b[1].k || a[0].localeCompare(b[0], 'it'));
  const where = ({ b, p, ps }) => p.tutti ? `<small class="pax-stop">${ic('pin')} Tutti qui (nota). Prenotato a ${esc(b.fermata_partenza || '?')}</small>`
    : p.nota ? `<small class="pax-stop">${ic('pin')} ${p.n ? p.n + ' qui' : 'Una parte qui'} (nota)</small>`
    : ps.length > 1 ? `<small class="pax-stop">${ic('pin')} Qui ${p.n}, ${esc(ps.filter(y => y.nota).map(y => (y.n || 'altri') + ' a ' + (stops[y.i] || '?')).join(', '))}</small>` : '';
  const row = (r, b = r.b) => { const ps = payState(b), seats = seatsOf(b), late = accontoScaduto(b);
    const wa = needsReminder(b) ? waHref(b.telefono, reminderText(b)) : '';
    return `<div class="pax-line${wa ? ' has-wa' : ''}"><button class="pax" data-act="booking" data-id="${b.id}">
      <span class="pax-seats" aria-label="Posti ${esc(seats.join(', '))}">${seats.length ? esc(seats.slice(0, 4).join(' ')) + (seats.length > 4 ? ` <i>+${seats.length - 4}</i>` : '') : num(b.posti)}</span>
      <span class="pax-who"><b>${esc(nameOf(b))}</b><small>${plural(num(b.posti), 'persona', 'persone')}</small>${where(r)}${(() => { const o = onlineOf(b); return o ? `<small class="ol-tag ${o.k}">${ic('globe')} ${esc(o.t)}</small>` : ''; })()}${b.note ? `<small class="pax-note">${esc(String(b.note).slice(0, 70))}</small>` : ''}${DUP.has(b.id) ? '<small class="dup-chip">Stesso numero di un’altra prenotazione</small>' : ''}</span>
      <span class="pax-pay"><span class="chip ${ps.k}">${esc(late ? 'Acconto scaduto' : ps.t)}</span>${residuo(b) > 0 && !b.riserva_aziendale ? `<small>${eur(residuo(b))}</small>` : ''}</span>
    </button>${wa ? `<a class="pax-wa" href="${esc(wa)}" target="_blank" rel="noopener" data-log="sollecito" data-id="${b.id}" aria-label="Scrivi a ${esc(nameOf(b))} su WhatsApp per ${num(b.pagato) > 0 ? 'il saldo' : 'l’acconto'}">${ic('chat')}<span>${num(b.pagato) > 0 ? 'Saldo' : 'Acconto'}</span></a>` : ''}</div>`; };
  const counts = Object.fromEntries(FILTERS.map(([k]) => { const f = V.f; V.f = k; const q = V.q; V.q = ''; const n = all.filter(matches).length; V.f = f; V.q = q; return [k, n]; }));
  const mine = dups.filter(d => d.list.some(b => b.viaggio_id === t.id));
  const dupBanner = !mine.length ? '' : V.f === 'doppie'
    ? `<div class="dup-box"><p><b>Stesso numero, stessa gita.</b> Se è un doppione apri la prenotazione in più e annullala; se il cliente ha solo aggiunto persone tocca «Va bene».</p>${mine.map(d => `<div class="dup-row"><span><b>${esc(nameOf(d.list[0]))}</b> ${plural(d.list.length, 'prenotazione', 'prenotazioni')}: ${esc(d.list.map(b => plural(num(b.posti), 'posto', 'posti') + (b.viaggio_id !== t.id ? ' (bus ' + busNo(tripById(b.viaggio_id)) + ')' : '')).join(' + '))}</span><button class="btn ghost small" data-act="dupOk" data-k="${esc(d.key)}">${ic('check')} Va bene</button></div>`).join('')}</div>`
    : `<button class="wait-banner hot" data-act="filter" data-v="doppie">${ic('people')}<span><b>${mine.length === 1 ? 'Una prenotazione doppia?' : mine.length + ' prenotazioni doppie?'}</b><small>Stesso numero di telefono su questa gita: controlla che non sia un doppione</small></span>${ic('next', 'go')}</button>`;
  return `${waitBanner(t)}${dupBanner}<div class="toolbar">
      <label class="search">${ic('search')}<input type="search" data-input="q" value="${esc(V.q)}" placeholder="Nome, telefono o numero di posto" aria-label="Cerca passeggero"></label>
      ${!isClosed(t) && tripStats(t).free > 0 ? `<button class="btn ghost new-bk" data-act="daMsg" aria-label="Prenota da un messaggio WhatsApp">${ic('chat')}<span>Da un messaggio</span></button><button class="btn primary new-bk" data-act="nuova">${ic('plus')}<span>Nuova prenotazione</span></button>` : ''}
    </div>
    <div class="filters" role="group" aria-label="Filtra passeggeri">${FILTERS.map(([k, l]) => counts[k] || k === 'tutti' ? `<button class="${V.f === k ? 'on' : ''}" aria-pressed="${V.f === k}" data-act="filter" data-v="${k}">${l} <small>${counts[k]}</small></button>` : '').join('')}</div>
    ${list.length ? sorted.map(([stop, g]) => `<section class="stop-group"><h3>${ic('pin')} ${esc(stop)} <small>${plural(g.n, 'persona', 'persone')}</small></h3>${g.rows.map(r => row(r)).join('')}</section>`).join('')
      : empty(all.length ? 'Nessun passeggero con questo filtro.' : 'Ancora nessuna prenotazione su questo bus.')}`;
}
const titleOr = s => String(s || 'Fermata non indicata').trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase());

function seatMap(t) {
  const rows = layoutFor(t), cols = Math.max(...rows.map(r => (r.cells || []).length), 1);
  return `${!isClosed(t) && tripStats(t).free > 0 ? `<button class="btn primary new-bk map-new" data-act="nuova">${ic('plus')}<span>Prenota posti liberi</span></button>` : ''}<div class="map-tools"><button class="btn ghost small" data-act="nomi" aria-pressed="${V.names}">${V.names ? 'Nascondi i nomi' : 'Mostra i nomi sui posti'}</button><button class="btn ghost small" data-act="foglio">${ic('doc')} Piantina con i nomi e fermate (PDF)</button>${!isClosed(t) ? `<button class="btn ghost small" data-act="gruppiBus">${ic('swap')} Sposta i gruppi in questo bus</button>` : ''}</div><div class="map-legend"><span><i class="lg free"></i>Libero</span><span><i class="lg busy"></i>Occupato</span><span><i class="lg res"></i>Posti DELGROSSO</span></div>
  <div class="seatmap${V.names ? ' with-names' : ''}" style="--cols:${cols}"><div class="front"><span class="wheel" aria-hidden="true"></span><span>Autista</span></div>${rows.map(r => `<div class="seatrow">${(r.cells || []).map(c => {
    if (c.type !== 'seat') return `<span class="cell ${c.type === 'door' ? 'door' : 'gap'}">${c.type === 'door' ? 'porta' : ''}</span>`;
    const id = seatId(c), o = seatOwner(t, id);
    if (o) return `<button class="cell seat busy${o.riserva_aziendale ? ' res' : ''}${V.names ? ' named' : ''}" data-act="booking" data-id="${o.id}" data-o="${o.id}" data-tip="${esc(o.riserva_aziendale ? 'Posti DELGROSSO' : tipOf(o, t))}" aria-label="Posto ${esc(id)}: ${esc(nameOf(o))}">${V.names ? `<b>${esc(id)}</b><small>${esc(o.riserva_aziendale ? 'DELGROSSO' : nameOf(o))}</small>` : esc(id)}</button>`;
    return `<span class="cell seat ${seatUsable(c) ? 'free' : 'off'}" aria-label="Posto ${esc(id)} ${seatUsable(c) ? 'libero' : 'non disponibile'}">${esc(id)}</span>`;
  }).join('')}</div>`).join('')}</div>`;
}

/* ---------- RIEPILOGO: i numeri, cosa c'è da sistemare su questa gita e tutte le azioni ---------- */
/* i problemi di questa gita (tutti i bus), ognuno con il pulsante che porta dove si sistema */
function problems(t, group) {
  const t0 = today(), out = [], bs = group.flatMap(x => bookingsOf(x.id)).filter(b => !b.riserva_aziendale);
  const late = bs.filter(b => accontoScaduto(b));
  if (late.length) out.push({ k: 'warn', ic: 'clock', t: plural(late.length, 'prenotazione non pagata', 'prenotazioni non pagate') + ' oltre il termine', s: 'Chiama il cliente o libera i posti.', act: 'goTab', v: 'passeggeri', f: 'scaduti', l: 'Vedi chi' });
  const dups = doublesOf(group);
  if (dups.length) out.push({ k: 'warn', ic: 'people', t: dups.length === 1 ? 'Una prenotazione doppia?' : dups.length + ' prenotazioni doppie?', s: 'Stesso numero di telefono su questa gita.', act: 'goTab', v: 'passeggeri', f: 'doppie', l: 'Controlla' });
  if (!hasBus(t)) out.push({ k: 'warn', ic: 'bus', t: 'Bus da assegnare', s: 'Senza bus la piantina non è quella giusta.', act: 'gvEdit', l: 'Assegna il bus' });
  const hot = needsBus(group);
  if (hot && !isClosed(t)) out.push({ k: 'hot', ic: 'bus', t: 'Conviene aprire il bus ' + hot.next, s: paceWords(hot).charAt(0).toUpperCase() + paceWords(hot).slice(1) + '.', act: 'gvBis', l: 'Apri il bus ' + hot.next });
  const gs = groupStats(group), min = num(t.minimo_partecipanti);
  if (min > 0 && gs.pax < min && t.data_partenza >= t0) out.push({ k: 'warn', ic: 'people', t: gs.pax + ' iscritti su un minimo di ' + min, s: 'Mancano ' + plural(min - gs.pax, 'persona', 'persone') + ': sotto il minimo la gita si annulla e si rimborsa tutto.', act: 'riempi', id: t.id, l: 'Riempi i posti' });
  const w = waitFor(group);
  if (w.length && gs.free > 0) out.push({ k: 'warn', ic: 'alert', t: plural(w.length, 'persona in lista d’attesa', 'persone in lista d’attesa'), s: 'Ci sono ' + plural(gs.free, 'posto libero', 'posti liberi') + ': il messaggio per il primo in lista è pronto.', act: 'goTab', v: 'passeggeri', l: 'Lista d’attesa' });
  if (t.data_partenza === addDaysISO(t0, 1)) { const left = bs.filter(b => !sentFor('promemoria', b.id)).length; if (left) out.push({ k: 'now', ic: 'chat', t: 'Domani si parte: ' + plural(left, 'promemoria da mandare', 'promemoria da mandare'), s: 'Fermata, orario e posti già scritti per ognuno.', act: 'goTab', v: 'partenza', leg: 'prima', l: 'Manda i promemoria' }); }
  const debt = bs.filter(b => residuo(b) > 0).length;
  if (debt && t.data_partenza >= t0 && t.data_partenza <= addDaysISO(t0, 7)) out.push({ k: '', ic: 'money', t: eur(gs.res) + ' ancora da incassare', s: plural(debt, 'cliente deve', 'clienti devono') + ' ancora pagare: si parte entro una settimana.', act: 'goTab', v: 'passeggeri', f: 'dapagare', l: 'Vedi chi' });
  return out;
}
const addDaysISO = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
function riepilogo(t, group) {
  const stops = stopsOf(t), gs = groupStats(group), st = tripStats(t), ps = problems(t, group), min = num(t.minimo_partecipanti);
  const fill = gs.cap ? Math.round(gs.pax / gs.cap * 100) : 0;
  const pr = ps.length ? `<section class="card rp-probs"><h3>Da sistemare su questa gita <span class="sec-n">${ps.length}</span></h3><ul class="rp-list">${ps.map(x => `<li class="rp ${x.k}"><span class="rp-ic">${ic(x.ic)}</span><span class="rp-t"><b>${esc(x.t)}</b><small>${esc(x.s)}</small></span><button class="btn ${x.k ? 'primary' : 'ghost'} small" data-act="${x.act}" ${x.v ? `data-v="${x.v}"` : ''} ${x.f ? `data-f="${x.f}"` : ''} ${x.leg ? `data-leg="${x.leg}"` : ''} ${x.id ? `data-id="${x.id}"` : ''}>${esc(x.l)}</button></li>`).join('')}</ul></section>`
    : `<div class="all-ok">${ic('check')}<div><b>Tutto in ordine su questa gita</b><span>Nessun pagamento scaduto, nessun doppione, bus assegnato.</span></div></div>`;
  const nums = `<section class="card rp-nums"><div class="rp-grid">
      <div><small>Venduti</small><b>${gs.pax}<i>/${gs.cap}</i></b><span class="meter"><i style="--w:${fill}%"></i></span></div>
      <div><small>Liberi</small><b>${gs.free}</b>${min ? `<span>minimo ${min}${gs.pax >= min ? ', raggiunto' : ''}</span>` : ''}</div>
      <div><small>Incassato</small><b>${eur(gs.paid)}</b>${onlinePaid(group) > 0 ? `<span>di cui online ${eur(onlinePaid(group))}</span>` : ''}</div>
      <div><small>Da incassare</small><b class="${gs.res > 0 ? 'due' : ''}">${eur(gs.res)}</b></div>
    </div>${group.length > 1 ? `<p class="muted small">Numeri di tutti i ${group.length} bus. Questo bus: ${st.pax}/${st.cap} posti.</p>` : ''}</section>`;
  const quick = !isClosed(t) ? `<div class="rp-quick">${st.free > 0 ? `<button class="btn primary" data-act="nuova">${ic('plus')} Nuova prenotazione</button><button class="btn ghost" data-act="daMsg">${ic('chat')} Da un messaggio</button>` : ''}<button class="btn ghost" data-act="poster">${ic('globe')} Locandina per WhatsApp</button></div>` : '';
  return `${pr}${nums}${quick}${manageCard(t)}
  <section class="card"><h3>Fermate e orari</h3>${stops.length ? routeLine(t).replace('class="route"', 'class="route vertical"') : '<p class="muted">Nessuna fermata inserita: aggiungile in «Modifica viaggio e fermate».</p>'}</section>
  <section class="card"><h3>Dati del viaggio</h3><dl class="kv">
    <dt>Prezzo</dt><dd>${t.prezzo ? eur(t.prezzo) + ' a persona' : '—'}${stops.filter(x => ownPrice(t, x) != null).map(x => `<br><small>da ${esc(x.nome)}: ${eur(x.prezzo)}</small>`).join('')}</dd>
    <dt>Posti</dt><dd>${num(t.posti_totali)}</dd>
    <dt>Autobus</dt><dd>${hasBus(t) ? esc(busName(t)) : 'da assegnare'}</dd>
    <dt>Sul sito</dt><dd>${isOnline(t) ? 'sì' : 'no'}${isSoldOut(t) ? ', sold out' : ''}</dd>
    ${min ? `<dt>Minimo partecipanti</dt><dd>${min}</dd>` : ''}
  </dl></section>
  ${t.descrizione ? `<details class="card desc-card"><summary><h3>Descrizione sul sito</h3>${ic('next', 'mchev')}</summary><div class="desc">${esc(t.descrizione).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')}</div></details>` : ''}`;
}

let CTX = null;
const TRIED = new Set();
export function render(params, ctx) {
  CTX = ctx;
  const t = tripById(params.id);
  /* gita non tra quelle in programma: la cerco in archivio e la carico (conti, PDF, assenti restano possibili) */
  if (!t && params.id && S.loadedAt && !TRIED.has(params.id)) {
    TRIED.add(params.id);
    openArchived(params.id).then(ok => ok ? ctx.refresh() : ctx.render());
    return `<div class="page"><div class="boot inline"><p>Cerco la gita in archivio</p></div></div>`;
  }
  if (!t) return `<div class="page">${empty('Viaggio non trovato', 'Forse è stato eliminato o annullato.')}<p><a class="btn ghost" href="#/viaggi">${ic('back')} Torna ai viaggi</a></p></div>`;
  if (V.id !== t.id) { V.id = t.id; V.q = ''; V.f = 'tutti'; V.leg = defaultLeg(t); }
  /* i parametri dell'indirizzo (es. dal tabellone) valgono solo quando l'indirizzo cambia */
  if (V.hash !== location.hash) { V.hash = location.hash; if (params.tab) { V.tab = tabOf(params.tab); if (params.tab === 'messaggi') V.leg = 'prima'; if (params.tab === 'imbarco' && V.leg === 'prima') V.leg = 'andata'; } if (params.f) V.f = params.f; if (params.b) { V.tab = 'passeggeri'; setTimeout(() => bookingSheet(params.b), 0); } if (params.riempi) setTimeout(() => fillSheet(t.id), 0); }
  const group = busGroup(t), st = tripStats(t);
  const onb = st.bs.filter(onBoard).reduce((a, b) => a + num(b.posti), 0), prom = st.bs.filter(b => !b.riserva_aziendale), promOk = prom.filter(b => sentFor('promemoria', b.id)).length;
  const probs = problems(t, group).length;
  const tabs = [['riepilogo', 'Riepilogo', probs ? '!' + probs : ''], ['passeggeri', 'Passeggeri', st.bs.length], ['posti', 'Posti', st.free ? (st.free === 1 ? '1 libero' : st.free + ' liberi') : 'pieno'], ['partenza', 'Partenza', V.leg === 'rientro' && S.backReady ? pp(st.bs.filter(backOf)) + '/' + st.pax : V.leg === 'prima' ? promOk + '/' + prom.length : onb + '/' + st.pax], ['conti', 'Conti', '']];
  return `<div class="page viaggio">
    ${header(t, group)}
    ${t.archiviato_at ? `<p class="note arch-note">${ic('alert')} Gita archiviata: puoi ancora vedere conti e PDF, segnare assenti e sistemare le prenotazioni.</p>` : ''}
    <nav class="tabs tabs5" role="tablist">${tabs.map(([k, l, n]) => `<button role="tab" aria-selected="${V.tab === k}" class="${V.tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}${n !== '' ? ` <small class="${String(n).startsWith('!') ? 'tab-warn' : ''}">${String(n).replace(/^!/, '')}</small>` : ''}</button>`).join('')}</nav>
    <div class="tab-body">${V.tab === 'posti' ? seatMap(t) : V.tab === 'riepilogo' ? riepilogo(t, group) : V.tab === 'partenza' ? partenza(t) : V.tab === 'conti' ? contiTab(t, CTX) : passengers(t)}</div>
  </div>`;
}
export const title = 'Gita';

/* ---------- IMBARCO: fermata per fermata, spunta chi sale, «siamo in arrivo» ---------- */
const MINUTI = [5, 10, 15, 20];
function sentLine(tipo, b) {
  const s = sentFor(tipo, b.id); if (!s) return '';
  const who = s.inviato_da && auth.me && s.inviato_da !== auth.me.user_id ? ' da ' + ((auth.operators.find(o => o.user_id === s.inviato_da) || {}).nome || 'l’altro operatore') : '';
  return `<small class="sent">✓ mandato ${esc(whenIt(s.inviato_il))}${esc(who)}</small>`;
}
/* sul pullman al ritorno si fa l'appello: dal pomeriggio del giorno della gita si apre già sul rientro */
function defaultLeg(t) {
  const d = t.data_partenza, t0 = today(), h = Number(new Date().toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit' }));
  return d < t0 || (d === t0 && h >= 13) ? 'rientro' : d === t0 ? 'andata' : 'prima';
}
/* PARTENZA: tre momenti della gita in una scheda. Prima (promemoria, solleciti, gruppo WhatsApp), Andata (imbarco), Rientro (appello) */
function partenza(t) {
  const all = bookingsOf(t.id).filter(b => !b.riserva_aziendale), tot = pp(all), on = pp(all.filter(onBoard)), back = S.backReady ? pp(all.filter(backOf)) : null;
  const prom = all.filter(b => sentFor('promemoria', b.id)).length;
  const seg = `<div class="seg leg leg3" role="group" aria-label="Momento della gita">
    <button class="${V.leg === 'prima' ? 'on' : ''}" aria-pressed="${V.leg === 'prima'}" data-act="leg" data-v="prima">Prima <small>${prom}/${all.length}</small></button>
    <button class="${V.leg === 'andata' ? 'on' : ''}" aria-pressed="${V.leg === 'andata'}" data-act="leg" data-v="andata">Andata <small>${on}/${tot}</small></button>
    <button class="${V.leg === 'rientro' ? 'on' : ''}" aria-pressed="${V.leg === 'rientro'}" data-act="leg" data-v="rientro">Rientro <small>${back === null ? '' : back + '/' + tot}</small></button></div>`;
  const docs = `<details class="pt-docs"><summary>${ic('doc')} <span><b>Liste, PDF e link per l'autista</b><small>Lista per fermata, piantina con i nomi, conti del bus, CSV, percorso</small></span>${ic('next', 'mchev')}</summary>
    <div class="driver-acts"><button class="btn primary" data-act="autista">${ic('phone')} Link per l'autista</button><button class="btn ghost" data-act="listaSemplice">${ic('doc')} Lista per fermata (semplice)</button><button class="btn ghost" data-act="listaPdf">${ic('doc')} Lista in PDF</button><button class="btn ghost" data-act="foglio">${ic('seat')} Piantina e fermate PDF</button><button class="btn ghost" data-act="contiBus" data-id="${t.id}">${ic('doc')} Conti del bus in PDF</button><button class="btn ghost" data-act="imbCsv">${ic('down')} CSV per fermata</button><a class="btn ghost" href="${esc(routeUrl(busGroup(t)[0] || t))}" target="_blank" rel="noopener">${ic('pin')} Percorso in Google Maps</a></div></details>`;
  return `${seg}${docs}${V.leg === 'prima' ? messaggi(t) : V.leg === 'rientro' ? rientro(t, all) : imbarco(t)}`;
}
const pp = list => list.reduce((a, b) => a + num(b.posti), 0);
function rientro(t, all) {
  const tot = pp(all), back = pp(all.filter(backOf));
  if (!S.backReady) return empty('Appello al rientro quasi pronto', 'Si attiva appena confermi l’aggiornamento del database.');
  const seat1 = b => num(seatsOf(b)[0]) || 999, bySeat = (a, b) => seat1(a) - seat1(b) || nameOf(a).localeCompare(nameOf(b), 'it');
  const missing = all.filter(b => !backOf(b)).sort(bySeat), done = all.filter(backOf).sort(bySeat);
  const row = b => { const x = backOf(b), seats = seatsOf(b);
    return `<div class="board-line"><button class="board-row${x ? ' on' : ''}" data-act="rientro" data-id="${b.id}" aria-pressed="${!!x}">
      <span class="tick" aria-hidden="true">${x ? ic('check') : ''}</span>
      <span class="br-who"><b>${esc(nameOf(b))}</b><small>${seats.length ? 'posti ' + esc(seats.join(' ')) : plural(num(b.posti), 'persona', 'persone')}</small>${x ? `<small class="ok">risalito alle ${esc(whenIt(x.risalito_at).replace(/^oggi alle /, ''))}</small>` : ''}</span>
    </button>${!x && b.telefono ? `<a class="call" href="${esc(telHref(b.telefono))}" aria-label="Chiama ${esc(nameOf(b))}">${ic('phone')}</a>` : ''}</div>`; };
  return `<div class="board-sum${back >= tot && tot ? ' all' : ''}"><div><b>${back}</b><span>/${tot} risaliti</span></div><span class="meter"><i style="--w:${tot ? Math.round(back / tot * 100) : 0}%"></i></span></div>
    ${missing.length ? `<section class="board-stop"><header><span class="stop-no miss">${ic('alert')}</span><div><h3>Mancano ${plural(pp(missing), 'persona', 'persone')}</h3><small>In ordine di posto: tocca il nome quando risale</small></div></header>${missing.map(row).join('')}</section>`
      : tot ? `<div class="all-back">${ic('check')}<div><b>Ci sono tutti</b><span>Si può ripartire.</span></div></div>` : ''}
    ${done.length ? `<section class="board-stop done"><header><span class="stop-no ok-no">${ic('check')}</span><div><h3>Risaliti</h3><small>${plural(pp(done), 'persona', 'persone')}</small></div></header>${done.map(row).join('')}</section>` : ''}`;
}
/* le note dei passeggeri che parlano di fermate, per la Lista in PDF: il server le stampa sotto il nome e in un riquadro «da controllare» */
function noteFlags(t) {
  const st = stopsOf(t);
  return bookingsOf(t.id).filter(b => !b.riserva_aziendale).map(b => { const x = noteInfo(b, t); if (!x) return null; const sp = splitOf(b, t, x);
    return { id: b.id, level: x.level, title: x.level === 'alert' ? alertText(b, t, x) : '', note: String(x.note).slice(0, 400), qui: sp.away.length ? sp.qui : null, tutti: !!sp.tutti, split: sp.away.filter(y => st[y.i]).map(y => ({ stop: st[y.i].nome, n: y.n })) }; }).filter(Boolean).slice(0, 300);
}
/* CSV dei passeggeri fermata per fermata, nell'ordine del percorso (come l'esportazione della versione web) */
function imbarcoCsv(t) {
  const all = bookingsOf(t.id).filter(b => !b.riserva_aziendale), stops = stopsOf(t);
  const lines = all.flatMap(b => boardingOf(b, t).map(p => ({ b, p })));
  const order = y => y.p.i < 0 ? 999 : y.p.i;
  const rows = lines.sort((a, b) => order(a) - order(b) || nameOf(a.b).localeCompare(nameOf(b.b), 'it')).map(({ b, p }) => { const s = p.i >= 0 ? stops[p.i] : null, x = noteInfo(b, t);
    return [s ? s.nome : (b.fermata_partenza || 'Fermata non indicata'), s ? hhmm(s.orario) : '', nameOf(b), b.telefono || '', p.n == null ? 'una parte' : p.n, seatsOf(b).join(' '), residuo(b) > 0 ? residuo(b).toFixed(2) : '0', onBoard(b) ? 'si' : '', x ? (x.level === 'alert' ? 'DA CONTROLLARE: ' : '') + x.note : ''];
  });
  import('../legacy.js').then(m => m.csv([['Fermata', 'Orario', 'Nome', 'Telefono', 'Persone', 'Posti', 'Da incassare EUR', 'Salito', 'Nota sulla fermata'], ...rows], 'Imbarco_' + tripName(t).replace(/[^A-Za-z0-9]+/g, '_') + '_' + t.data_partenza + (busGroup(t).length > 1 ? '_bus' + busNo(t) : '')));
}
function imbarco(t) {
  if (V.leg === 'rientro') return rientro(t, bookingsOf(t.id).filter(b => !b.riserva_aziendale));
  const all = bookingsOf(t.id).filter(b => !b.riserva_aziendale), stops = stopsOf(t);
  /* chi si divide tra più fermate («2 salgono a San Severo»): il nome compare a ogni fermata, con quante persone salgono lì */
  const SP = new Map(all.map(b => [b.id, splitOf(b, t)]));
  const MS = new Map(all.map(b => [b.id, mainStop(b, t, SP.get(b.id))]));
  const fromNotes = i => all.filter(b => !SP.get(b.id).tutti && SP.get(b.id).away.some(y => y.i === i));
  const groups = stops.map((s, i) => ({ s, i, bs: all.filter(b => MS.get(b.id) === i) })).filter(g => g.bs.length || fromNotes(g.i).length);
  const other = all.filter(b => MS.get(b.id) < 0);
  if (other.length) groups.push({ s: { nome: 'Altre fermate', orario: null, luogo: '' }, i: -1, bs: other });
  const tot = all.reduce((a, b) => a + num(b.posti), 0), on = all.filter(onBoard).reduce((a, b) => a + num(b.posti), 0);
  const qui = b => SP.get(b.id).away.length && !SP.get(b.id).tutti ? SP.get(b.id).qui : num(b.posti);
  const row = b => { const ok = onBoard(b), seats = seatsOf(b), sp = SP.get(b.id);
    return `<button class="board-row${ok ? ' on' : ''}" data-act="checkin" data-id="${b.id}" aria-pressed="${ok}">
      <span class="tick" aria-hidden="true">${ok ? ic('check') : ''}</span>
      <span class="br-who"><b>${esc(nameOf(b))}</b><small>${plural(num(b.posti), 'persona', 'persone')}${seats.length ? ', posti ' + esc(seats.join(' ')) : ''}${sp.tutti ? `: salgono tutti qui (dalla nota), prenotato a ${esc(b.fermata_partenza || '?')}` : sp.away.length ? `: qui ne salgono ${sp.qui}, ${esc(sp.away.map(y => (y.n || 'altri') + ' a ' + (stops[y.i] ? stops[y.i].nome : '?')).join(', '))}` : ''}</small>${ok && b.checked_in_at ? `<small class="ok">salito ${esc(whenIt(b.checked_in_at))}</small>` : ''}${(() => { const x = noteInfo(b, t); return x ? `<small class="br-note ${x.level}">${ic(x.level === 'alert' ? 'alert' : 'pin')} ${esc(x.note.length > 140 ? x.note.slice(0, 140) + '…' : x.note)}</small>` : ''; })()}</span>
      ${residuo(b) > 0 ? `<span class="chip none">deve ${eur(residuo(b))}</span>` : ''}
    </button>`; };
  return `${(() => { const al = all.map(b => ({ b, x: noteInfo(b, t) })).filter(y => y.x && y.x.level === 'alert'); return al.length ? `<section class="banner warn-b note-alerts">${ic('alert')}<div><b>${al.length === 1 ? 'Una nota parla di fermate' : al.length + ' note parlano di fermate'}: controlla</b><ul>${al.map(y => `<li><b>${esc(alertText(y.b, t, y.x))}</b><span>«${esc(y.x.note.length > 160 ? y.x.note.slice(0, 160) + '…' : y.x.note)}»</span>${y.x.fuori && waNumber(y.b.telefono) ? `<a class="btn wa small" href="${esc(waHref(y.b.telefono, fuoriText(y.b, t)))}" target="_blank" rel="noopener">${ic('chat')} Scrivigli: sale alla fermata prevista</a>` : ''}</li>`).join('')}</ul></div></section>` : ''; })()}<div class="board-sum"><div><b>${on}</b><span>/${tot} saliti</span></div><span class="meter"><i style="--w:${tot ? Math.round(on / tot * 100) : 0}%"></i></span></div>
    ${groups.map(g => { const fn = g.i >= 0 ? fromNotes(g.i) : [], nOf = b => (SP.get(b.id).away.find(y => y.i === g.i) || {}).n || 0;
      const n = g.bs.reduce((a, b) => a + qui(b), 0) + fn.reduce((a, b) => a + nOf(b), 0), k = g.bs.filter(onBoard).reduce((a, b) => a + qui(b), 0) + fn.filter(onBoard).reduce((a, b) => a + nOf(b), 0);
      return `<section class="board-stop">
        <header><span class="stop-no">${g.i >= 0 ? g.i + 1 : '?'}</span><div><h3>${esc(g.s.nome)}</h3><small>${hhmm(g.s.orario) ? 'ore ' + esc(hhmm(g.s.orario)) : ''}${g.s.luogo ? (hhmm(g.s.orario) ? ', ' : '') + esc(g.s.luogo) : ''}</small></div><span class="stop-count ${k >= n ? 'ok' : ''}">${k}/${n}</span></header>
        ${g.i >= 0 ? `<button class="btn arrivo" data-act="arrivo" data-v="${g.i}">${ic('chat')} Siamo in arrivo a ${esc(g.s.nome)}</button>` : ''}
        ${g.bs.sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'it')).map(row).join('')}
        ${fn.map(b => { const m = nOf(b); return `<button class="board-row from-note" data-act="booking" data-id="${b.id}"><span class="tick" aria-hidden="true">${ic('alert')}</span><span class="br-who"><b>${esc(nameOf(b))}</b><small>${m ? plural(m, 'persona sale', 'persone salgono') + ' qui' : 'una parte del gruppo sale qui'} (dalla nota), prenotato a ${esc(b.fermata_partenza || '?')}, ${plural(num(b.posti), 'persona', 'persone')} in tutto</small></span></button>`; }).join('')}
      </section>`; }).join('') || empty('Ancora nessun passeggero.')}`;
}
/* LINK PER L'AUTISTA: la lista di questo bus su una pagina senza password, valida il giorno della gita e quello dopo */
/* BIGLIETTO: lo vedi solo tu, qui nel gestionale. Gita, fermata con orario e punto preciso, posti, bus e pagamento */
function bigliettoSheet(b) {
  const t = tripById(b.viaggio_id); if (!t) return;
  const st = stopsOf(t), i = stopIndex(b, t), s = i >= 0 ? st[i] : null, f = fleetOf(t), seats = seatsOf(b);
  const ora = s && hhmm(s.orario) ? hhmm(s.orario) : i === 0 ? hhmm(t.ora_partenza) : '';
  const punto = s ? (s.luogo || extraOf(b.fermata_partenza, s.nome, st.map(x => x.nome))) : '';
  const nice = x => x === x.toUpperCase() ? titleCase(x) : x;
  const res = residuo(b);
  sheet(`<article class="tk">
      <div class="tk-head"><small>${esc(nameOf(b))}</small><h3>${esc(tripName(t))}</h3><p>${esc(dateLong(t.data_partenza))}</p></div>
      <div class="tk-cut" aria-hidden="true"><i></i><i></i></div>
      <div class="tk-grid">
        <div class="tk-f wide"><small>Sale a</small><b>${esc(s ? s.nome : (b.fermata_partenza || 'Fermata non indicata'))}</b>${punto ? `<span>${esc(nice(punto))}</span>` : ''}</div>
        <div class="tk-f"><small>Orario</small>${ora ? `<b class="tk-big">${esc(ora)}</b>` : `<b>Da decidere</b><span>${hhmm(t.ora_partenza) ? 'partenza da ' + esc(st[0] ? st[0].nome : 'la prima fermata') + ' alle ' + esc(hhmm(t.ora_partenza)) : ''}</span>`}</div>
        <div class="tk-f"><small>${num(b.posti) === 1 ? 'Posto' : 'Posti'}</small>${seats.length ? `<b class="tk-seats">${esc(seats.join(' · '))}</b>` : '<b>Da assegnare</b>'}<span>${plural(num(b.posti), 'persona', 'persone')}</span></div>
        <div class="tk-f wide"><small>Bus</small><b>${busGroup(t).length > 1 ? 'Bus ' + busNo(t) + ', ' : ''}${esc(f ? titleCase(f.titolo || [f.marca, f.modello].filter(Boolean).join(' ')) : busName(t) || 'da assegnare')}</b>${f && f.targa ? `<span>Targa ${esc(f.targa)}</span>` : ''}</div>
      </div>
      <div class="tk-pay ${res > 0 ? 'due' : 'ok'}"><div><small>${res > 0 ? 'Resta da pagare' : 'Pagamento'}</small><b>${res > 0 ? eur(res) : 'Tutto pagato'}</b></div><div><small>totale ${eur(b.totale)}</small><small>pagati ${eur(b.pagato)}</small></div></div>
    </article>
    <p class="muted small tk-note">Lo vedi solo tu, qui nel gestionale: non c'è nessun link per il cliente.</p>`, { title: 'Biglietto' });
}
async function autistaSheet(t, el) {
  if (!t) return;
  const label = el.innerHTML; el.disabled = true; el.textContent = 'Preparo il link…';
  try {
    const r = await fn('dg105-autista', { action: 'link', tripId: t.id });
    if (!r || !r.success || !r.token) throw new Error((r && r.error) || 'Link non pronto: riprova.');
    const link = new URL('../autista/', location.href).href + '#' + r.token, bus = busGroup(t).length > 1 ? ' (bus ' + busNo(t) + ')' : '';
    const text = `Ciao! Ecco il foglio di viaggio per la gita «${tripName(t)}» di ${dayWords(t.data_partenza)}${bus}: percorso con fermate e orari, chi sale a ogni fermata e le note dei clienti.\nIl giorno della gita tocca il nome di chi sale: in ufficio lo vediamo subito. Al rientro c'è la lista per l'appello.\n${link}`;
    const open = today() >= (r.preview_from || r.valid_from);
    const noTimes = !stopsOf(t).some(s => hhmm(s.orario)) && !/\d{1,2}[:.]\d{2}/.test(String(t.descrizione || ''));
    sheet(`<p>L'autista apre il <b>foglio di viaggio</b> di questo bus senza password, al posto del cartaceo: il percorso con fermate, orari e punti d'incontro (con la mappa), chi sale a ogni fermata, i telefoni e le indicazioni che i clienti hanno scritto nelle note sulle fermate. Tocca chi sale e chi risale al rientro, e qui nell'Imbarco lo vedi subito. Non vede soldi né note d'ufficio e non può cambiare le prenotazioni.</p>
      <p class="note">Si apre da ${esc(dayWords(r.preview_from || r.valid_from))} per guardare percorso e fermate; le spunte si fanno ${esc(dayWords(r.valid_from))} e il giorno dopo. Mandalo solo all'autista di questo bus.</p>
      ${noTimes ? `<p class="note warn-n">Le fermate di questa gita non hanno gli orari: aggiungili in «Modifica viaggio e fermate» e l'autista li vede subito.</p>` : ''}
      <label class="field">Link<input id="autLink" readonly value="${esc(link)}" onfocus="this.select()"></label>
      <div class="row2"><a class="btn wa" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${ic('chat')} WhatsApp</a><button class="btn ghost" data-act="autCopy">Copia il link</button></div>
      ${open ? `<a class="btn ghost" href="${esc(link)}" target="_blank" rel="noopener">Apri la pagina dell'autista</a>` : `<p class="muted small">Prima di ${esc(dayWords(r.preview_from || r.valid_from))} la pagina dice «Non ancora»: è normale.</p>`}`, { title: "Link per l'autista" + bus });
  } catch (e) { toast(e.message, true); }
  el.disabled = false; el.innerHTML = label;
}
function arrivoSheet(t, i) {
  const s = stopsOf(t)[i], bs = bookingsOf(t.id).filter(b => !b.riserva_aziendale && stopIndex(b, t) === i).sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'it'));
  const draw = () => sheet(`<p class="muted">Tocca «Invia»: si apre WhatsApp con il messaggio pronto per ogni passeggero di questa fermata.</p>
    <div class="seg mins" role="group" aria-label="Tra quanti minuti">${MINUTI.map(m => `<button class="${V.min === m ? 'on' : ''}" data-act="minuti" data-v="${m}" data-stop="${i}" aria-pressed="${V.min === m}">${m} min</button>`).join('')}</div>
    <div class="msg-list">${bs.map(b => msgRow(b, 'arrivo', arrivoText(b, V.min))).join('')}</div>`, { title: 'In arrivo a ' + s.nome });
  draw();
}
function msgRow(b, tipo, text) {
  const href = waHref(b.telefono, text), done = sentFor(tipo, b.id);
  return `<div class="msg-row${done ? ' done' : ''}"><div class="mr-who"><b>${esc(nameOf(b))}</b><small>${esc(titleCase(b.fermata_partenza || ''))}</small>${sentLine(tipo, b)}</div>
    ${href ? `<a class="btn wa small" href="${esc(href)}" target="_blank" rel="noopener" data-log="${tipo}" data-id="${b.id}">${ic('chat')} ${done ? 'Di nuovo' : 'Invia'}</a>` : '<span class="chip">senza numero</span>'}</div>`;
}

/* ---------- MESSAGGI: promemoria del giorno prima e solleciti ---------- */
function messaggi(t) {
  const all = bookingsOf(t.id).filter(b => !b.riserva_aziendale);
  const debt = all.filter(needsReminder);
  const doneP = all.filter(b => sentFor('promemoria', b.id)).length, doneS = debt.filter(b => sentFor('sollecito', b.id)).length;
  const sorted = list => list.slice().sort((a, b) => (!!sentFor('promemoria', a.id) - !!sentFor('promemoria', b.id)) || stopIndex(a, t) - stopIndex(b, t) || nameOf(a).localeCompare(nameOf(b), 'it'));
  return `<section class="card msg-card">
      <header class="msg-head"><div><h3>Promemoria del giorno prima</h3><p class="muted">Fermata, orario, punto di ritrovo, posti ed eventuale saldo di ogni passeggero.</p></div><span class="stop-count ${doneP >= all.length && all.length ? 'ok' : ''}">${doneP}/${all.length}</span></header>
      <details class="wa-preview"><summary>Vedi un esempio di messaggio</summary><p>${all[0] ? esc(promemoriaText(all[0])).replace(/\n/g, '<br>') : ''}</p></details>
      <div class="msg-list">${sorted(all).map(b => msgRow(b, 'promemoria', promemoriaText(b))).join('') || empty('Ancora nessun passeggero.')}</div>
    </section>
    <section class="card msg-card">
      <header class="msg-head"><div><h3>Chi deve ancora pagare</h3><p class="muted">Acconto o saldo, con l'importo giusto per ognuno.</p></div><span class="stop-count ${doneS >= debt.length ? 'ok' : ''}">${doneS}/${debt.length}</span></header>
      <div class="msg-list">${debt.map(b => msgRow(b, 'sollecito', reminderText(b))).join('') || empty('Tutti in regola', 'Nessuno deve acconti o saldi su questo bus.')}</div>
    </section>
    <section class="card msg-card">
      <header class="msg-head"><div><h3>Gruppo WhatsApp ${busGroup(t).length > 1 ? 'del bus ' + busNo(t) : 'della gita'}</h3><p class="muted">Crei il gruppo su WhatsApp, incolli il link d'invito e a ogni passeggero mandi l'invito già scritto. Nessun numero da salvare in rubrica.</p></div></header>
      <a class="btn wa grp" href="#/whatsapp?trip=${esc(busGroup(t)[0].id)}&bus=${esc(t.id)}">${ic('chat')} Invita nel gruppo WhatsApp</a>
    </section>`;
}

async function toggleCheckin(id, ctx) {
  const b = S.bookings.find(x => x.id === id); if (!b) return;
  const on = !onBoard(b), prev = { checkin_effettuato: b.checkin_effettuato, checked_in_at: b.checked_in_at, checkin_stato: b.checkin_stato };
  const at = on ? new Date().toISOString() : null;
  Object.assign(b, { checkin_effettuato: on, checked_in_at: at, checkin_stato: on ? 'PRESENTE' : 'NON_PRESENTE' }); ctx.render();
  try {
    const r = await patch('prenotazioni', { id: 'eq.' + id }, { checkin_effettuato: on, checked_in_at: at, checkin_stato: on ? 'PRESENTE' : 'NON_PRESENTE', checkin_operatore: on ? ((auth.me && (auth.me.nome || auth.me.username)) || null) : null, checkin_fermata: on ? (b.fermata_partenza || null) : null });
    if (!Array.isArray(r) || !r.length) throw new Error('Salita non salvata: aggiorna e riprova.');
  } catch (e) { Object.assign(b, prev); ctx.render(); toast(e.message, true); }
}

function bookingSheet(id) {
  const b = S.bookings.find(x => x.id === id); if (!b) return;
  const t = tripById(b.viaggio_id), ps = payState(b), wa = waNumber(b.telefono), late = accontoScaduto(b);
  sheet(`<div class="bk">
    ${t ? `<p class="bk-trip"><b>${esc(tripName(t))}</b><span>${esc(dateLong(t.data_partenza))}</span>${busGroup(t).length > 1 ? `<span>bus ${busNo(t)}</span>` : ''}</p>` : ''}
    <div class="bk-money"><div><span>Totale</span><b>${eur(b.totale)}</b></div><div><span>Pagato</span><b>${eur(b.pagato)}</b></div><div><span>Resta</span><b class="${residuo(b) > 0 ? 'due' : ''}">${eur(residuo(b))}</b></div></div>
    <p><span class="chip ${ps.k}">${esc(late ? 'Acconto scaduto da ' + late + ' giorni' : ps.t)}</span></p>
    ${(() => { const o = onlineOf(b); return o ? `<p class="ol-line ${o.k}">${ic('globe')}<span><b>${esc(o.t.charAt(0).toUpperCase() + o.t.slice(1))}.</b> ${esc(o.s)}</span></p>` : ''; })()}
    <dl class="kv">
      <dt>Persone</dt><dd>${num(b.posti)}</dd>
      <dt>Posti</dt><dd>${esc(seatsOf(b).join(', ') || '—')}</dd>
      <dt>Fermata</dt><dd>${esc(b.fermata_partenza || '—')}</dd>
      <dt>Telefono</dt><dd>${esc(b.telefono || '—')}</dd>
      ${b.email ? `<dt>Email</dt><dd>${esc(b.email)}</dd>` : ''}
      <dt>Prenotato</dt><dd>${esc(whenIt(b.created_at))}</dd>
      ${b.note ? `<dt>Note</dt><dd>${esc(b.note)}</dd>` : ''}
    </dl>
    ${b.cliente_id && !b.riserva_aziendale ? `<a class="btn ghost wide-btn" id="bkCli" href="#/clienti?b=${b.id}">${ic('people')} <span>Scheda cliente</span></a>` : ''}
    <div class="row2">
      ${b.telefono ? `<a class="btn ghost" href="${esc(telHref(b.telefono))}">${ic('phone')} Chiama</a>` : ''}
      ${/^\d{11,15}$/.test(wa) && !needsReminder(b) ? `<a class="btn ghost" href="https://wa.me/${wa}" target="_blank" rel="noopener">${ic('chat')} WhatsApp</a>` : ''}
    </div>
    ${t && !isClosed(t) && layoutFor(t).length ? `<button class="btn ghost wide-btn" data-act="cambiaPosti" data-id="${b.id}">${ic('seat')} Cambia posti</button>` : ''}
    ${needsReminder(b) && waHref(b.telefono, '') ? `<a class="btn wa" href="${esc(waHref(b.telefono, reminderText(b)))}" target="_blank" rel="noopener" data-log="sollecito" data-id="${b.id}">${ic('chat')} Ricorda ${num(b.pagato) > 0 ? 'il saldo' : 'l’acconto'} su WhatsApp</a>
    <details class="wa-preview"><summary>Vedi il messaggio</summary><p>${esc(reminderText(b)).replace(/\n/g, '<br>')}</p></details>` : ''}
    ${residuo(b) > 0 && !b.riserva_aziendale ? `<button class="btn primary wide-btn" data-act="incassa" data-id="${b.id}">${ic('money')} Registra un pagamento (deve ${eur(residuo(b))})</button>
    ${t && t.data_partenza >= today() && !/annull|cancel/i.test(String(b.stato || '')) ? `<button class="btn ghost wide-btn pay-online-btn" data-act="payLink" data-id="${b.id}">${ic('globe')} Link per pagare online: carta, PayPal, Apple Pay, Google Pay</button>` : ''}` : ''}
    <section class="bk-pays"><h3>Pagamenti e ricevute</h3><div id="bkPays"><p class="muted">Carico i pagamenti</p></div></section>
    <div class="row2 tight"><button class="btn ghost" data-act="biglietto" data-id="${b.id}">${ic('seat')} Biglietto</button><button class="btn ghost" data-act="conferma" data-id="${b.id}">${ic('doc')} Conferma in PDF</button></div>
    ${b.request_id || ppOrdersOf(b).length ? `<button class="btn ghost wide-btn" data-act="attestaPP" data-id="${b.id}">${ic('doc')} Attestazione PayPal: pagato o non pagato</button>` : ''}
    ${t && !isClosed(t) && !b.riserva_aziendale ? manageButtons(b) : ''}
  </div>`, { title: nameOf(b) });
  loadPays(b); loadKnown(b);
}
/* cliente già censito: quante altre gite ha fatto con voi */
async function loadKnown(b) {
  if (!b.cliente_id || b.riserva_aziendale) return;
  const rows = await get('prenotazioni', { select: 'id,viaggio_id,stato', cliente_id: 'eq.' + b.cliente_id, limit: '200' }).catch(() => null);
  const el = document.querySelector('#bkCli span'); if (!el || !rows) return;
  const n = new Set(rows.filter(x => x.id !== b.id && x.viaggio_id !== b.viaggio_id && !/annull|cancel|eliminat/i.test(x.stato || '')).map(x => x.viaggio_id)).size;
  el.textContent = n ? 'Già cliente: ' + plural(n, 'altra gita', 'altre gite') + ' con voi' : 'Scheda cliente (prima gita)';
}
async function loadPays(b) {
  const box = () => document.getElementById('bkPays');
  try {
    const ps = (await get('pagamenti', { select: 'id,importo,tipo,stato,metodo,metodo_pagamento,data_pagamento,created_at,receipt_number,incassato_da', prenotazione_id: 'eq.' + b.id, order: 'created_at.asc' }) || []).filter(p => !/annullat|bozza/i.test(p.stato || ''));
    if (!box()) return;
    box().innerHTML = ps.length ? ps.map(p => `<div class="pay-row"><div><b class="${isRefund(p) ? 'neg' : ''}">${eur(signed(p))}</b><small>${esc(p.tipo || 'Pagamento')}, ${esc(String(p.metodo || p.metodo_pagamento || '').toLowerCase() || 'metodo non indicato')}, ${esc(dateShort(p.data_pagamento || String(p.created_at).slice(0, 10)))}${p.incassato_da ? ', ' + esc(p.incassato_da) : ''}</small></div>
      <button class="btn ghost small" data-act="ricevuta" data-id="${p.id}">${ic('doc')} Ricevuta</button></div>`).join('') : '<p class="muted">Nessun pagamento registrato.</p>';
  } catch (e) { if (box()) box().innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
}
async function toggleBack(id, ctx) {
  const b = S.bookings.find(x => x.id === id); if (!b || !S.backReady) return;
  const was = backOf(b);
  if (was) S.back = S.back.filter(x => x !== was);
  else S.back.push({ prenotazione_id: id, viaggio_id: b.viaggio_id, risalito_at: new Date().toISOString(), operatore: myName() });
  ctx.render();
  try {
    if (was) await del('dg_rientro_appello', { prenotazione_id: 'eq.' + id });
    else await post('dg_rientro_appello', { prenotazione_id: id, viaggio_id: b.viaggio_id, operatore: myName() || null }, 'return=minimal,resolution=ignore-duplicates');
  } catch (e) {
    if (was) S.back.push(was); else S.back = S.back.filter(x => x.prenotazione_id !== id);
    ctx.render(); toast(e.message, true);
  }
}

export function log(el, ctx) {
  if (el.dataset.log === 'attesa') { markContacted(el.dataset.id, tripById(V.id)); return; }
  const b = S.bookings.find(x => x.id === el.dataset.id); if (!b) return;
  logSent(el.dataset.log, b);
  setTimeout(() => { const open = document.getElementById('sheet'); if (open && el.dataset.log === 'arrivo') { const t = tripById(b.viaggio_id); arrivoSheet(t, stopIndex(b, t)); } ctx.render(); }, 600);
}
export const actions = {
  ...sharedActions,
  ...fillActions,
  ...manageActions,
  ...tripActions(() => tripById(V.id)),
  nuova() { newBooking(V.id); },
  daMsg() { messageSheet(V.id); },
  foglio() { const t = tripById(V.id); if (t) foglioPdf(t); },
  nomi(el, ctx) { V.names = !V.names; ctx.render(); },
  imbCsv() { const t = tripById(V.id); if (t) imbarcoCsv(t); },
  listaPdf() { const t = tripById(V.id); sharePdf('Lista passeggeri', async () => { const r = await fn('dg67-booking-pdf', { action: 'passengers', tripId: t.id, noteFlags: noteFlags(t) }); if (!r || !r.success || !r.signedUrl) throw new Error((r && r.error) || 'Lista non pronta: riprova.'); return { url: r.signedUrl, name: r.filename || 'Lista_passeggeri', who: '', tel: '', text: `Lista passeggeri «${tripName(t)}» ${dateShort(t.data_partenza)}${busGroup(t).length > 1 ? ', bus ' + busNo(t) : ''}.` }; }); },
  autista(el) { autistaSheet(tripById(V.id), el); },
  biglietto(el) { const b = S.bookings.find(x => x.id === el.dataset.id); if (b) bigliettoSheet(b); },
  autCopy() { const i = document.getElementById('autLink'); if (!i) return; i.select(); (navigator.clipboard ? navigator.clipboard.writeText(i.value) : Promise.reject()).then(() => toast('Link copiato'), () => { try { document.execCommand('copy'); toast('Link copiato'); } catch { toast('Tieni premuto sul link per copiarlo', true); } }); },
  checkin(el, ctx) { return toggleCheckin(el.dataset.id, ctx); },
  rientro(el, ctx) { return toggleBack(el.dataset.id, ctx); },
  leg(el, ctx) { V.leg = el.dataset.v; ctx.render(); },
  goTab(el, ctx) { V.tab = tabOf(el.dataset.v); if (el.dataset.f) V.f = el.dataset.f; if (el.dataset.leg) V.leg = el.dataset.leg; if (V.tab === 'conti') loadConti(tripById(V.id), ctx, true); ctx.go('#/viaggio/' + V.id + '?tab=' + V.tab, { replace: true }); window.scrollTo(0, 0); },
  attesa() { waitSheet(tripById(V.id)); },
  attesaSalva(el, ctx) { addWait(tripById(V.id)).then(() => ctx.render()); },
  attesaTogli(el) { return askRemove(el.dataset.id); },
  attesaEsito(el, ctx) { return removeWait(el.dataset.id, el.dataset.v, tripById(V.id)).then(() => ctx.render()); },
  ricevuta(el) { return openReceipt(el.dataset.id); },
  cambiaPosti(el) { return seatPickSheet(el.dataset.id); },
  ...pkActions,
  gruppiBus() { seatPickSheet('', V.id); },
  poster() { posterSheet(tripById(V.id)); },
  posterShare() { posterShare(); },
  posterDown() { posterDown(); },
  spesa() { spesaSheet(tripById(V.id)); },
  spesaCat(el) { return pickCat(el); },
  spesaMet(el) { return pickMet(el); },
  spesaSalva(el, ctx) { return saveSpesa(el, tripById(V.id), ctx); },
  quotePassa() { quoteSheet(tripById(V.id)); },
  quoteOk(el, ctx) { return quoteDo(el, tripById(V.id), ctx); },
  finePdf() { finePdf(tripById(V.id)); },
  chiusura() { chiusuraSheet(tripById(V.id)); },
  chiusuraOk(el, ctx) { return chiusuraOk(el, tripById(V.id), ctx); },
  listaSemplice() { const t = tripById(V.id); if (t) listaBusPdf(t); },
  contiBus(el) { const t = tripById(el.dataset.id || V.id); if (t) contiBusPdf(t); },
  contiReload(el, ctx) { loadConti(tripById(V.id), ctx, true); },
  conferma(el) { return openConfirmation(el.dataset.id); }, attestaPP(el) { return attestazione(el.dataset.id); },
  arrivo(el) { arrivoSheet(tripById(V.id), Number(el.dataset.v)); },
  minuti(el) { V.min = Number(el.dataset.v); arrivoSheet(tripById(V.id), Number(el.dataset.stop)); },
  tab(el, ctx) { V.tab = tabOf(el.dataset.v); if (V.tab === 'conti') loadConti(tripById(V.id), ctx, true); ctx.go('#/viaggio/' + V.id + '?tab=' + V.tab, { replace: true }); },
  filter(el, ctx) { V.f = el.dataset.v; ctx.render(); },
  dupOk(el, ctx) { doubleOk(el.dataset.k); if (V.f === 'doppie') V.f = 'tutti'; ctx.render(); },
  booking(el) { return bookingSheet(el.dataset.id); },
  ...payLinkActions
};
export const inputs = {
  q(el, ctx) { V.q = el.value; ctx.render({ keepFocus: el }); }
};
