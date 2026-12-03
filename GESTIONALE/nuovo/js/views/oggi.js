/* OGGI: il tabellone delle prossime partenze e le cose da fare, in una schermata. */
import { S, tripGroups, groupStats, stopsOf, tripName, isOnline, isSoldOut, isClosed, hasBus, accontoScaduto, tripById, nameOf, myName, residuo, busNo } from '../data.js';
import { esc, eur, num, today, addDays, dateParts, dateShort, hhmm, daysBetween, plural } from '../util.js';
import { ic, empty } from '../ui.js';

function when(iso) {
  const d = daysBetween(today(), iso);
  return d === 0 ? 'Oggi' : d === 1 ? 'Domani' : 'Tra ' + d + ' giorni';
}
function boardStatus(g) {
  const m = g.main;
  if (g.buses.every(isClosed)) return ['closed', 'Chiuso'];
  if (g.buses.every(isSoldOut)) return ['full', 'Sold out'];
  if (g.buses.some(isOnline)) return ['on', 'In vendita'];
  return ['off', 'Non sul sito'];
}

export function render() {
  const t0 = today(), hour = Number(new Date().toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit' }));
  const hello = hour < 13 ? 'Buongiorno' : hour < 18 ? 'Buon pomeriggio' : 'Buonasera';
  const future = S.trips.filter(t => t.data_partenza >= t0);
  const groups = tripGroups(future);

  /* --- tabellone --- */
  const board = groups.slice(0, 8).map(g => {
    const m = g.main, st = groupStats(g.buses), p = dateParts(m.data_partenza), stops = stopsOf(m);
    const first = stops.find(s => s.orario) || stops[0];
    const time = hhmm(first && first.orario) || hhmm(m.ora_partenza);
    const [sk, sl] = boardStatus(g), pct = st.cap ? Math.min(100, Math.round(st.pax / st.cap * 100)) : 0;
    return `<a class="dep" href="#/viaggio/${m.id}">
      <span class="dep-when"><b>${esc(p.w.slice(0, 3))} ${p.d}</b><small>${esc(p.m)}</small></span>
      <span class="dep-time">${esc(time || '—')}</span>
      <span class="dep-what"><b>${esc(tripName(m))}</b><small>${esc(stops.map(s => s.nome).join(' · ') || 'Fermate da inserire')}</small></span>
      <span class="dep-seats"><b>${st.pax}<i>/${st.cap}</i></b><span class="meter"><i style="width:${pct}%"></i></span><small>${g.buses.length > 1 ? g.buses.length + ' bus' : st.free ? plural(st.free, 'libero', 'liberi') : 'pieno'}</small></span>
      <span class="dep-state ${sk}">${esc(sl)}</span>
    </a>`;
  }).join('');

  /* --- da fare --- */
  const scaduti = S.bookings.filter(b => { const t = tripById(b.viaggio_id); return t && t.data_partenza >= t0 && accontoScaduto(b); })
    .sort((a, b) => accontoScaduto(b) - accontoScaduto(a));
  const week = groups.filter(g => g.main.data_partenza <= addDays(t0, 7)).map(g => ({ g, st: groupStats(g.buses) })).filter(x => x.st.res > 0);
  const noBus = future.filter(t => !hasBus(t) && isOnline(t));
  const todo = [];
  if (scaduti.length) todo.push(`<section class="todo warn">
    <header>${ic('clock')}<div><b>${plural(scaduti.length, 'prenotazione', 'prenotazioni')} senza acconto da più di 2 giorni</b><span>Per regola i posti si possono svincolare: chiama il cliente o libera i posti.</span></div></header>
    <ul>${scaduti.slice(0, 6).map(b => { const t = tripById(b.viaggio_id); return `<li><a href="#/viaggio/${t.id}?tab=passeggeri&f=scaduti"><b>${esc(nameOf(b))}</b><span>${esc(tripName(t))} ${esc(dateShort(t.data_partenza))} · ${plural(num(b.posti), 'posto', 'posti')} · da ${accontoScaduto(b)} giorni</span></a></li>`; }).join('')}</ul>
    ${scaduti.length > 6 ? `<p class="more">e altre ${scaduti.length - 6}</p>` : ''}</section>`);
  if (week.length) todo.push(`<section class="todo">
    <header>${ic('money')}<div><b>Saldi da incassare per le partenze dei prossimi 7 giorni</b><span>${eur(week.reduce((a, x) => a + x.st.res, 0))} in tutto</span></div></header>
    <ul>${week.map(({ g, st }) => `<li><a href="#/viaggio/${g.main.id}?tab=passeggeri&f=dapagare"><b>${esc(tripName(g.main))} · ${esc(dateShort(g.main.data_partenza))}</b><span>${eur(st.res)} da ${plural(g.buses.flatMap(t => S.bookings.filter(b => b.viaggio_id === t.id && residuo(b) > 0 && !/annull/i.test(b.stato || ''))).length, 'cliente', 'clienti')}</span></a></li>`).join('')}</ul></section>`);
  if (noBus.length) todo.push(`<section class="todo warn">
    <header>${ic('bus')}<div><b>${plural(noBus.length, 'viaggio in vendita', 'viaggi in vendita')} senza autobus</b><span>Assegna il bus per avere la piantina giusta.</span></div></header>
    <ul>${noBus.map(t => `<li><a href="#/viaggio/${t.id}?tab=info"><b>${esc(tripName(t))}${busNo(t) > 1 ? ' · bus ' + busNo(t) : ''}</b><span>${esc(dateShort(t.data_partenza))}</span></a></li>`).join('')}</ul></section>`);

  const cash = S.cash && !S.cash.error && S.cash.saldo_teorico != null ? num(S.cash.saldo_teorico) : null;
  const onSale = future.filter(t => isOnline(t) && !isSoldOut(t)).reduce((a, t) => a + Math.max(0, num(t.posti_totali) - S.bookings.filter(b => b.viaggio_id === t.id && !/annull|cancel/i.test(b.stato || '')).reduce((x, b) => x + num(b.posti), 0)), 0);
  const due = groups.reduce((a, g) => a + groupStats(g.buses).res, 0);

  return `<div class="page oggi">
    <header class="page-head"><div><p class="eyebrow-date">${esc(new Date().toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', weekday: 'long', day: 'numeric', month: 'long' }))}</p><h1>${hello}${myName() ? ', ' + esc(myName()) : ''}</h1></div></header>
    <div class="facts">
      <div><span>Contanti nella tua cassa</span><b>${cash == null ? '—' : eur(cash)}</b></div>
      <div><span>Da incassare sulle prossime partenze</span><b class="due">${eur(due)}</b></div>
      <div><span>Posti ancora in vendita sul sito</span><b>${onSale}</b></div>
    </div>
    <section class="board" aria-label="Prossime partenze">
      <header class="board-head"><h2>${ic('bus')} Partenze</h2><a href="#/viaggi">Tutti i viaggi ${ic('next')}</a></header>
      ${board || `<div class="board-empty">Nessuna partenza in programma.</div>`}
    </section>
    <h2 class="sec">Da fare</h2>
    ${todo.join('') || empty('Tutto in ordine', 'Nessun acconto scaduto, nessun saldo urgente, tutti i viaggi hanno il bus.')}
  </div>`;
}
export const title = 'Oggi';
