/* SCHEDA VIAGGIO: passeggeri per fermata, piantina, fermate e informazioni.
   Un viaggio con più bus si guarda bus per bus, con il riepilogo di tutti in alto. */
import { fleetOf, S, tripById, busGroup, groupStats, tripStats, tripName, stopsOf, isOnline, isSoldOut, isClosed, hasBus, busName, busNo,
  bookingsOf, nameOf, seatsOf, payState, residuo, accontoScaduto, layoutFor, seatId, seatUsable, seatOwner } from '../data.js';
import { esc, eur, num, fold, dateLong, hhmm, plural, waNumber, telHref, whenIt, phoneDigits } from '../util.js';
import { ic, empty, sheet } from '../ui.js';
import { swoosh, routeLine, firstTime, stateOf, busTabs, scene, photoUrl, photoTag } from '../components.js';
import { reminderText, waHref, needsReminder } from '../messaggi.js';

const V = { id: '', q: '', f: 'tutti', tab: 'passeggeri' };
const FILTERS = [['tutti', 'Tutti'], ['dapagare', 'Devono pagare'], ['acconto', 'Con acconto'], ['pagati', 'Pagati'], ['scaduti', 'Acconto scaduto']];

function header(t, group) {
  const gs = groupStats(group), time = firstTime(t), s = stateOf([t]);
  return `<header class="trip-hero">
    ${swoosh()}
    <div class="trip-hero-in">
      <a class="back" href="#/viaggi">${ic('back')} Viaggi</a>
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
  <section class="trip-scene">
    ${scene({ dest: t.destinazione || tripName(t), time, pax: tripStats(t).pax, cap: tripStats(t).cap, cls: 'big' })}
    ${busCard(t)}
  </section>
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
  const q = fold(V.q).trim();
  if (!q) return true;
  const d = q.replace(/\D/g, '');
  if (!/[a-z]/.test(q) && d) return d.length >= 4 ? phoneDigits(b.telefono).includes(d) : seatsOf(b).includes(d);
  return fold(nameOf(b) + ' ' + (b.fermata_partenza || '')).includes(q);
}

function passengers(t) {
  const all = bookingsOf(t.id);
  const list = all.filter(matches);
  const stops = stopsOf(t).map(s => s.nome);
  const ns = stops.map(normStop);
  const key = b => { const f = normStop(b.fermata_partenza); const i = ns.findIndex(s => f && s && (f.includes(s) || s.includes(f))); return i < 0 ? 999 : i; };
  const groups = new Map();
  for (const b of list.sort((a, b) => key(a) - key(b) || nameOf(a).localeCompare(nameOf(b), 'it'))) {
    const k = key(b), label = k === 999 ? titleOr(b.fermata_partenza) : stops[k];
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(b);
  }
  const row = b => { const ps = payState(b), seats = seatsOf(b), late = accontoScaduto(b);
    const wa = needsReminder(b) ? waHref(b.telefono, reminderText(b)) : '';
    return `<div class="pax-line${wa ? ' has-wa' : ''}"><button class="pax" data-act="booking" data-id="${b.id}">
      <span class="pax-seats" aria-label="Posti ${esc(seats.join(', '))}">${seats.length ? esc(seats.slice(0, 4).join(' ')) + (seats.length > 4 ? ` <i>+${seats.length - 4}</i>` : '') : num(b.posti)}</span>
      <span class="pax-who"><b>${esc(nameOf(b))}</b><small>${plural(num(b.posti), 'persona', 'persone')}</small>${b.note ? `<small class="pax-note">${esc(String(b.note).slice(0, 70))}</small>` : ''}</span>
      <span class="pax-pay"><span class="chip ${ps.k}">${esc(late ? 'Acconto scaduto' : ps.t)}</span>${residuo(b) > 0 && !b.riserva_aziendale ? `<small>${eur(residuo(b))}</small>` : ''}</span>
    </button>${wa ? `<a class="pax-wa" href="${esc(wa)}" target="_blank" rel="noopener" aria-label="Scrivi a ${esc(nameOf(b))} su WhatsApp per ${num(b.pagato) > 0 ? 'il saldo' : 'l’acconto'}">${ic('chat')}<span>${num(b.pagato) > 0 ? 'Saldo' : 'Acconto'}</span></a>` : ''}</div>`; };
  const counts = Object.fromEntries(FILTERS.map(([k]) => { const f = V.f; V.f = k; const q = V.q; V.q = ''; const n = all.filter(matches).length; V.f = f; V.q = q; return [k, n]; }));
  return `<div class="toolbar">
      <label class="search">${ic('search')}<input type="search" data-input="q" value="${esc(V.q)}" placeholder="Nome, telefono o numero di posto" aria-label="Cerca passeggero"></label>
    </div>
    <div class="filters" role="group" aria-label="Filtra passeggeri">${FILTERS.map(([k, l]) => counts[k] || k === 'tutti' ? `<button class="${V.f === k ? 'on' : ''}" aria-pressed="${V.f === k}" data-act="filter" data-v="${k}">${l} <small>${counts[k]}</small></button>` : '').join('')}</div>
    ${list.length ? [...groups].map(([stop, bs]) => `<section class="stop-group"><h3>${ic('pin')} ${esc(stop)} <small>${plural(bs.reduce((a, b) => a + num(b.posti), 0), 'persona', 'persone')}</small></h3>${bs.map(row).join('')}</section>`).join('')
      : empty(all.length ? 'Nessun passeggero con questo filtro.' : 'Ancora nessuna prenotazione su questo bus.')}`;
}
/* «SAN NICANDRO G.co» e «San Nicandro Garganico» sono la stessa fermata */
const normStop = s => fold(s).replace(/\bg\.?\s*co\b/g, 'garganico').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
const titleOr = s => String(s || 'Fermata non indicata').trim().replace(/\s+/g, ' ').toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase());

function seatMap(t) {
  const rows = layoutFor(t), cols = Math.max(...rows.map(r => (r.cells || []).length), 1);
  return `<div class="map-legend"><span><i class="lg free"></i>Libero</span><span><i class="lg busy"></i>Occupato</span><span><i class="lg res"></i>Posti DELGROSSO</span></div>
  <div class="seatmap" style="--cols:${cols}"><div class="front"><span class="wheel" aria-hidden="true"></span><span>Autista</span></div>${rows.map(r => `<div class="seatrow">${(r.cells || []).map(c => {
    if (c.type !== 'seat') return `<span class="cell ${c.type === 'door' ? 'door' : 'gap'}">${c.type === 'door' ? 'porta' : ''}</span>`;
    const id = seatId(c), o = seatOwner(t, id);
    if (o) return `<button class="cell seat busy${o.riserva_aziendale ? ' res' : ''}" data-act="booking" data-id="${o.id}" title="${esc(nameOf(o))}" aria-label="Posto ${esc(id)}: ${esc(nameOf(o))}">${esc(id)}</button>`;
    return `<span class="cell seat ${seatUsable(c) ? 'free' : 'off'}" aria-label="Posto ${esc(id)} ${seatUsable(c) ? 'libero' : 'non disponibile'}">${esc(id)}</span>`;
  }).join('')}</div>`).join('')}</div>`;
}

function info(t) {
  const stops = stopsOf(t);
  return `<section class="card"><h3>Fermate e orari</h3>${stops.length ? routeLine(t).replace('class="route"', 'class="route vertical"') : '<p class="muted">Nessuna fermata inserita.</p>'}</section>
  <section class="card"><h3>Dati del viaggio</h3><dl class="kv">
    <dt>Prezzo</dt><dd>${t.prezzo ? eur(t.prezzo) + ' a persona' : '—'}</dd>
    <dt>Posti</dt><dd>${num(t.posti_totali)}</dd>
    <dt>Autobus</dt><dd>${hasBus(t) ? esc(busName(t)) : 'da assegnare'}</dd>
    <dt>Sul sito</dt><dd>${isOnline(t) ? 'sì' : 'no'}${isSoldOut(t) ? ', sold out' : ''}</dd>
    ${t.minimo_partecipanti ? `<dt>Minimo partecipanti</dt><dd>${num(t.minimo_partecipanti)}</dd>` : ''}
  </dl></section>
  ${t.descrizione ? `<section class="card"><h3>Descrizione sul sito</h3><div class="desc">${esc(t.descrizione).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')}</div></section>` : ''}`;
}

export function render(params) {
  const t = tripById(params.id);
  if (!t) return `<div class="page">${empty('Viaggio non trovato', 'Forse è stato archiviato o annullato.')}<p><a class="btn ghost" href="#/viaggi">${ic('back')} Torna ai viaggi</a></p></div>`;
  if (V.id !== t.id) { V.id = t.id; V.q = ''; V.f = 'tutti'; }
  /* i parametri dell'indirizzo (es. dal tabellone) valgono solo quando l'indirizzo cambia */
  if (V.hash !== location.hash) { V.hash = location.hash; if (params.tab) V.tab = params.tab; if (params.f) V.f = params.f; }
  const group = busGroup(t), st = tripStats(t);
  const tabs = [['passeggeri', 'Passeggeri', st.bs.length], ['piantina', 'Piantina', st.free ? st.free + ' liberi' : 'pieno'], ['info', 'Fermate e info', stopsOf(t).length + ' fermate']];
  return `<div class="page viaggio">
    ${header(t, group)}
    <nav class="tabs" role="tablist">${tabs.map(([k, l, n]) => `<button role="tab" aria-selected="${V.tab === k}" class="${V.tab === k ? 'on' : ''}" data-act="tab" data-v="${k}">${l}${n !== '' ? ` <small>${n}</small>` : ''}</button>`).join('')}</nav>
    <div class="tab-body">${V.tab === 'piantina' ? seatMap(t) : V.tab === 'info' ? info(t) : passengers(t)}</div>
  </div>`;
}
export const title = 'Viaggio';

function bookingSheet(id) {
  const b = S.bookings.find(x => x.id === id); if (!b) return;
  const t = tripById(b.viaggio_id), ps = payState(b), wa = waNumber(b.telefono), late = accontoScaduto(b);
  sheet(`<div class="bk">
    ${t ? `<p class="bk-trip"><b>${esc(tripName(t))}</b><span>${esc(dateLong(t.data_partenza))}</span>${busGroup(t).length > 1 ? `<span>bus ${busNo(t)}</span>` : ''}</p>` : ''}
    <div class="bk-money"><div><span>Totale</span><b>${eur(b.totale)}</b></div><div><span>Pagato</span><b>${eur(b.pagato)}</b></div><div><span>Resta</span><b class="${residuo(b) > 0 ? 'due' : ''}">${eur(residuo(b))}</b></div></div>
    <p><span class="chip ${ps.k}">${esc(late ? 'Acconto scaduto da ' + late + ' giorni' : ps.t)}</span></p>
    <dl class="kv">
      <dt>Persone</dt><dd>${num(b.posti)}</dd>
      <dt>Posti</dt><dd>${esc(seatsOf(b).join(', ') || '—')}</dd>
      <dt>Fermata</dt><dd>${esc(b.fermata_partenza || '—')}</dd>
      <dt>Telefono</dt><dd>${esc(b.telefono || '—')}</dd>
      ${b.email ? `<dt>Email</dt><dd>${esc(b.email)}</dd>` : ''}
      <dt>Prenotato</dt><dd>${esc(whenIt(b.created_at))}</dd>
      ${b.note ? `<dt>Note</dt><dd>${esc(b.note)}</dd>` : ''}
    </dl>
    <div class="row2">
      ${b.telefono ? `<a class="btn ghost" href="${esc(telHref(b.telefono))}">${ic('phone')} Chiama</a>` : ''}
      ${/^\d{11,15}$/.test(wa) && !needsReminder(b) ? `<a class="btn ghost" href="https://wa.me/${wa}" target="_blank" rel="noopener">${ic('chat')} WhatsApp</a>` : ''}
    </div>
    ${needsReminder(b) && waHref(b.telefono, '') ? `<a class="btn wa" href="${esc(waHref(b.telefono, reminderText(b)))}" target="_blank" rel="noopener">${ic('chat')} Ricorda ${num(b.pagato) > 0 ? 'il saldo' : 'l’acconto'} su WhatsApp</a>
    <details class="wa-preview"><summary>Vedi il messaggio</summary><p>${esc(reminderText(b)).replace(/\n/g, '<br>')}</p></details>` : ''}
    <p class="note">Incassi e modifiche arrivano nella prossima fase del nuovo gestionale. Per ora falli dal gestionale attuale.</p>
    <a class="btn ghost" href="../semplice/index.html">${ic('old')} Apri il gestionale attuale</a>
  </div>`, { title: nameOf(b) });
}

export const actions = {
  tab(el, ctx) { V.tab = el.dataset.v; ctx.go('#/viaggio/' + V.id + '?tab=' + V.tab, { replace: true }); },
  filter(el, ctx) { V.f = el.dataset.v; ctx.render(); },
  booking(el) { bookingSheet(el.dataset.id); }
};
export const inputs = {
  q(el, ctx) { V.q = el.value; ctx.render({ keepFocus: el }); }
};
