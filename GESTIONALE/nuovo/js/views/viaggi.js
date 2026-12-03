/* VIAGGI: tutte le partenze, raggruppate per mese. I bus BIS stanno sotto lo stesso viaggio. */
import { S, tripGroups, groupStats, tripStats, tripName, stopsOf, isOnline, isSoldOut, isClosed, hasBus, busNo } from '../data.js';
import { esc, eur, fold, today, dateParts, monthLabel, hhmm, plural } from '../util.js';
import { ic, empty } from '../ui.js';

const V = { when: 'next', q: '' };

function chips(g) {
  const out = [];
  if (g.buses.every(isClosed)) out.push('<span class="chip">Chiuso</span>');
  else if (g.buses.every(isSoldOut)) out.push('<span class="chip full">Sold out</span>');
  else if (g.buses.some(isOnline)) out.push('<span class="chip on">In vendita</span>');
  else out.push('<span class="chip off">Non sul sito</span>');
  if (g.buses.some(t => !hasBus(t))) out.push('<span class="chip warn">Bus da assegnare</span>');
  return out.join('');
}

function card(g) {
  const m = g.main, st = groupStats(g.buses), p = dateParts(m.data_partenza), stops = stopsOf(m);
  const first = stops.find(s => s.orario) || stops[0], time = hhmm(first && first.orario) || hhmm(m.ora_partenza);
  const buses = g.buses.map(t => { const s = tripStats(t), pct = s.cap ? Math.min(100, Math.round(s.pax / s.cap * 100)) : 0;
    return `<span class="busline"><span>${g.buses.length > 1 ? 'Bus ' + busNo(t) : 'Posti'}</span><span class="meter"><i style="width:${pct}%"></i></span><b>${s.pax}/${s.cap}</b></span>`; }).join('');
  return `<a class="trip" href="#/viaggio/${m.id}">
    <span class="trip-date"><b>${p.d}</b><small>${esc(p.m)}</small><small>${esc(p.w.slice(0, 3))}</small></span>
    <span class="trip-body">
      <span class="trip-title">${esc(tripName(m))}</span>
      <span class="trip-sub">${esc(time ? 'ore ' + time + ' · ' : '')}${esc(stops.map(s => s.nome).join(', ') || 'Fermate da inserire')}</span>
      <span class="trip-buses">${buses}</span>
      <span class="trip-foot">${chips(g)}${st.res > 0 ? `<span class="due">da incassare ${eur(st.res)}</span>` : st.pax ? '<span class="ok">tutto incassato</span>' : ''}</span>
    </span>
    ${ic('next', 'trip-go')}
  </a>`;
}

export function render() {
  const t0 = today();
  let list = S.trips.filter(t => V.when === 'next' ? t.data_partenza >= t0 : t.data_partenza < t0);
  if (V.when === 'past') list = list.slice().reverse();
  const q = fold(V.q);
  let groups = tripGroups(list);
  if (q) groups = groups.filter(g => fold(tripName(g.main) + ' ' + g.main.destinazione + ' ' + g.main.data_partenza.split('-').reverse().join('/')).includes(q));
  let lastMonth = '', body = '';
  for (const g of groups) {
    const mth = monthLabel(g.main.data_partenza);
    if (mth !== lastMonth) { body += `<h2 class="month">${esc(mth)}</h2>`; lastMonth = mth; }
    body += card(g);
  }
  return `<div class="page viaggi">
    <header class="page-head"><h1>Viaggi</h1><p>${plural(tripGroups(S.trips.filter(t => t.data_partenza >= t0)).length, 'partenza in programma', 'partenze in programma')}</p></header>
    <div class="toolbar">
      <div class="seg" role="group" aria-label="Quali viaggi"><button class="${V.when === 'next' ? 'on' : ''}" aria-pressed="${V.when === 'next'}" data-act="when" data-v="next">In partenza</button><button class="${V.when === 'past' ? 'on' : ''}" aria-pressed="${V.when === 'past'}" data-act="when" data-v="past">Ultimi 10 giorni</button></div>
      <label class="search">${ic('search')}<input type="search" data-input="q" value="${esc(V.q)}" placeholder="Cerca destinazione o data" aria-label="Cerca viaggio"></label>
    </div>
    <div class="trips">${body || empty(q ? 'Nessun viaggio trovato.' : V.when === 'next' ? 'Nessuna partenza in programma.' : 'Nessun viaggio negli ultimi 10 giorni.', V.when === 'past' ? 'I viaggi passano in archivio quando le quote sono tutte passate a Raffaele.' : '')}</div>
  </div>`;
}
export const title = 'Viaggi';
export const actions = {
  when(el, ctx) { V.when = el.dataset.v; ctx.render(); }
};
export const inputs = {
  q(el, ctx) { V.q = el.value; ctx.render({ keepFocus: el }); }
};
