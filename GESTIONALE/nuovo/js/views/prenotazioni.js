/* PRENOTAZIONI: tutte le prenotazioni delle partenze in programma, in un elenco solo.
   Come «Prenotazioni» e «Notifiche prenotazioni» della versione web: cerca, guarda le ultime arrivate,
   incassa, apri la scheda del cliente nel suo viaggio. */
import { S, tripById, tripName, nameOf, residuo, seatsOf, payState, accontoScaduto, active, tripStats, tripGroups } from '../data.js';
import { esc, eur, num, fold, today, dateShort, whenIt, plural, phoneDigits } from '../util.js';
import { ic, sheet, closeSheet, empty } from '../ui.js';
import { sharedActions, newBooking } from '../prenota.js';
import { svincolaActions, scadute } from '../svincola.js';
import { fillActions } from '../riempi.js';

const FILTERS = [['tutte', 'Tutte'], ['nuove', 'Ultime arrivate'], ['dapagare', 'Da incassare'], ['scaduti', 'Non pagate oltre il termine']];
const V = { q: '', f: 'tutte', more: 0 };
const PAGE = 150;

function rows() {
  const t0 = today();
  const all = S.bookings.filter(b => active(b)).map(b => ({ b, t: tripById(b.viaggio_id) })).filter(x => x.t && x.t.data_partenza >= t0);
  let list = all;
  if (V.f === 'dapagare') list = all.filter(x => !x.b.riserva_aziendale && residuo(x.b) > 0);
  if (V.f === 'scaduti') { const ids = new Set(scadute().map(b => b.id)); list = all.filter(x => ids.has(x.b.id)); }
  const q = fold(V.q.trim()), qd = phoneDigits(V.q);
  if (q) list = list.filter(x => fold(nameOf(x.b) + ' ' + tripName(x.t) + ' ' + x.t.data_partenza.split('-').reverse().join('/') + ' ' + (x.b.fermata_partenza || '')).includes(q) || (qd.length >= 4 && phoneDigits(x.b.telefono).includes(qd)));
  if (V.f === 'nuove') list = list.slice().sort((a, b) => String(b.b.created_at).localeCompare(String(a.b.created_at)));
  else list = list.slice().sort((a, b) => a.t.data_partenza.localeCompare(b.t.data_partenza) || tripName(a.t).localeCompare(tripName(b.t)) || nameOf(a.b).localeCompare(nameOf(b.b), 'it'));
  return { all, list };
}

function row({ b, t }) {
  const ps = payState(b), seats = seatsOf(b), r = residuo(b), late = accontoScaduto(b);
  return `<li class="bk-row">
    <button class="bk-main" data-act="pOpen" data-id="${b.id}" data-t="${t.id}">
      <span class="bk-who"><b>${esc(nameOf(b))}</b><small>${esc(tripName(t))}, ${esc(dateShort(t.data_partenza))}</small></span>
      <span class="bk-what"><small>${plural(num(b.posti), 'posto', 'posti')}${seats.length ? ' (n. ' + esc(seats.join(', ')) + ')' : ''}${b.fermata_partenza ? ', da ' + esc(b.fermata_partenza) : ''}</small>
        <small class="bk-when">${V.f === 'nuove' ? 'arrivata ' + esc(whenIt(b.created_at)) : late ? 'senza acconto da ' + plural(late, 'giorno', 'giorni') : ''}</small></span>
      <span class="chip ${ps.k}">${esc(ps.t)}${r > 0 && !b.riserva_aziendale ? ' · ' + eur(r) : ''}</span>
    </button>
    ${r > 0 && !b.riserva_aziendale ? `<button class="btn ghost small" data-act="incassa" data-id="${b.id}">Incassa</button>` : ''}
  </li>`;
}

export function render(params) {
  if (params && params.f && V.hash !== location.hash) { V.hash = location.hash; if (FILTERS.some(f => f[0] === params.f)) { V.f = params.f; V.more = 0; } }
  const { all, list } = rows(), shown = list.slice(0, PAGE + V.more);
  const pax = all.reduce((a, x) => a + num(x.b.posti), 0), sc = V.f === 'scaduti' ? list.reduce((a, x) => a + num(x.b.posti), 0) : 0;
  return `<div class="page prenotazioni">
    <a class="back-menu" href="#/viaggi">${ic('back')} Gite</a>
    <header class="page-head"><div><h1>Prenotazioni</h1><p>${plural(all.length, 'prenotazione', 'prenotazioni')} delle partenze in programma, ${plural(pax, 'posto', 'posti')}</p></div>
      <button class="btn primary" data-act="pNew">${ic('plus')} Nuova prenotazione</button></header>
    <div class="toolbar"><label class="search">${ic('search')}<input type="search" data-input="pq" value="${esc(V.q)}" placeholder="Nome, telefono o viaggio" aria-label="Cerca una prenotazione"></label></div>
    <div class="filters" role="group" aria-label="Quali prenotazioni">${FILTERS.map(([k, l]) => `<button class="${V.f === k ? 'on' : ''}" aria-pressed="${V.f === k}" data-act="pF" data-v="${k}">${esc(l)}</button>`).join('')}</div>
    ${V.f === 'scaduti' && list.length ? `<div class="banner warn-b">${ic('clock')}<span>Con «Pagamento alla prenotazione» i posti si liberano dal giorno dopo; con l’acconto, dopo 2 giorni.</span><button class="btn ghost small" data-act="svincola">${ic('seat')} Libera i posti (${plural(sc, 'posto', 'posti')})</button></div>` : ''}
    ${V.f === 'dapagare' && list.length ? `<p class="muted small">Totale da incassare: <b>${eur(list.reduce((a, x) => a + residuo(x.b), 0))}</b>. Tocca «Incassa» per registrare acconto o saldo.</p>` : ''}
    ${shown.length ? `<ul class="bk-list">${shown.map(row).join('')}</ul>` : empty(V.q ? 'Nessuna prenotazione trovata.' : V.f === 'scaduti' ? 'Nessuna prenotazione non pagata oltre il termine.' : V.f === 'dapagare' ? 'Nessuno deve pagare.' : 'Nessuna prenotazione.')}
    ${list.length > shown.length ? `<button class="btn ghost" data-act="pMore">Mostra altre ${Math.min(PAGE, list.length - shown.length)}</button>` : ''}
  </div>`;
}
export const title = 'Prenotazioni';

export const actions = {
  ...sharedActions,
  ...svincolaActions,
  ...fillActions,
  pF(el, ctx) { V.f = el.dataset.v; V.more = 0; ctx.go('#/prenotazioni?f=' + V.f, { replace: true }); },
  pMore(el, ctx) { V.more += PAGE; ctx.render(); },
  pOpen(el, ctx) { ctx.go('#/viaggio/' + el.dataset.t + '?b=' + el.dataset.id); },
  pNew() {
    const groups = tripGroups(S.trips.filter(t => t.data_partenza >= today())), buses = groups.flatMap(g => g.buses).filter(t => tripStats(t).free > 0);
    sheet(buses.length ? `<p class="muted">Per quale viaggio?</p><ul class="pick-trips">${buses.map(t => `<li><button class="pt" data-act="pNewGo" data-id="${t.id}"><span class="pt-d">${esc(dateShort(t.data_partenza))}</span><span class="pt-t"><b>${esc(tripName(t))}</b><small>${plural(tripStats(t).free, 'posto libero', 'posti liberi')}${num(t.bis_numero) > 1 ? ', bus ' + num(t.bis_numero) : ''}</small></span>${ic('next')}</button></li>`).join('')}</ul>`
      : '<p class="muted">Tutte le partenze in programma sono piene.</p>', { title: 'Nuova prenotazione' });
  },
  pNewGo(el) { closeSheet(); newBooking(el.dataset.id); }
};
export const inputs = {
  pq(el, ctx) { V.q = el.value; V.more = 0; ctx.render(); }
};
