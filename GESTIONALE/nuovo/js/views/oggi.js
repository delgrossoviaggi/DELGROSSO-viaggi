/* OGGI: la prossima partenza come un biglietto, le corse in programma, le cose da fare. */
import { S, tripGroups, groupStats, tripName, isOnline, isSoldOut, hasBus, accontoScaduto, tripById, nameOf, myName, residuo, busNo } from '../data.js';
import { esc, eur, num, today, addDays, dateShort, plural, cap } from '../util.js';
import { ic, empty } from '../ui.js';
import { swoosh, rideRow, nextTicket } from '../components.js';
import { skyNow } from '../livrea.js';
import { reminderText, waHref } from '../messaggi.js';

export function render() {
  const t0 = today(), hour = Number(new Date().toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit' }));
  const hello = hour < 13 ? 'Buongiorno' : hour < 18 ? 'Buon pomeriggio' : 'Buonasera';
  const future = S.trips.filter(t => t.data_partenza >= t0);
  const groups = tripGroups(future);

  const scaduti = S.bookings.filter(b => { const t = tripById(b.viaggio_id); return t && t.data_partenza >= t0 && accontoScaduto(b); })
    .sort((a, b) => accontoScaduto(b) - accontoScaduto(a));
  const week = groups.filter(g => g.main.data_partenza <= addDays(t0, 7)).map(g => ({ g, st: groupStats(g.buses) })).filter(x => x.st.res > 0);
  const noBus = future.filter(t => !hasBus(t) && isOnline(t));
  const cash = S.cash && !S.cash.error && S.cash.saldo_teorico != null ? num(S.cash.saldo_teorico) : null;
  const onSale = future.filter(t => isOnline(t) && !isSoldOut(t)).reduce((a, t) => a + groupStats([t]).free, 0);
  const due = groups.reduce((a, g) => a + groupStats(g.buses).res, 0);

  const item = (href, title, lines, wa = '') => `<li class="${wa ? 'with-wa' : ''}"><a href="${href}"><b>${esc(title)}</b><span class="li-sub">${lines.map(l => `<span>${esc(l)}</span>`).join('')}</span>${ic('next', 'go')}</a>${wa ? `<a class="li-wa" href="${esc(wa)}" target="_blank" rel="noopener" aria-label="Scrivi su WhatsApp a ${esc(title)}">${ic('chat')}</a>` : ''}</li>`;
  const todo = [];
  if (scaduti.length) todo.push(`<section class="todo warn">
    <header><span class="badge">${ic('clock')}</span><div><h3>${plural(scaduti.length, 'prenotazione', 'prenotazioni')} senza acconto da più di 2 giorni</h3><p>Per regola i posti si possono svincolare: chiama il cliente o libera i posti.</p></div></header>
    <ul>${scaduti.slice(0, 5).map(b => { const t = tripById(b.viaggio_id); return item(`#/viaggio/${t.id}?tab=passeggeri&f=scaduti`, nameOf(b), [tripName(t) + ' ' + dateShort(t.data_partenza), plural(num(b.posti), 'posto', 'posti'), 'da ' + accontoScaduto(b) + ' giorni'], waHref(b.telefono, reminderText(b))); }).join('')}</ul>
    ${scaduti.length > 5 ? `<p class="more">e altre ${scaduti.length - 5}</p>` : ''}</section>`);
  if (week.length) todo.push(`<section class="todo">
    <header><span class="badge">${ic('money')}</span><div><h3>Saldi delle partenze dei prossimi 7 giorni</h3><p>${eur(week.reduce((a, x) => a + x.st.res, 0))} ancora da incassare</p></div></header>
    <ul>${week.map(({ g, st }) => { const n = g.buses.flatMap(t => S.bookings.filter(b => b.viaggio_id === t.id && residuo(b) > 0 && !b.riserva_aziendale && !/annull/i.test(b.stato || ''))).length; return item(`#/viaggio/${g.main.id}?tab=passeggeri&f=dapagare`, tripName(g.main) + ' ' + dateShort(g.main.data_partenza), [eur(st.res), plural(n, 'cliente', 'clienti')]); }).join('')}</ul></section>`);
  if (noBus.length) todo.push(`<section class="todo warn">
    <header><span class="badge">${ic('bus')}</span><div><h3>${plural(noBus.length, 'viaggio in vendita', 'viaggi in vendita')} senza autobus</h3><p>Assegna il bus per avere la piantina giusta.</p></div></header>
    <ul>${noBus.map(t => item(`#/viaggio/${t.id}?tab=info`, tripName(t) + (busNo(t) > 1 ? ' bus ' + busNo(t) : ''), [dateShort(t.data_partenza)])).join('')}</ul></section>`);

  return `<div class="page oggi">
    <section class="hero sky-${skyNow()}">
      ${swoosh('draw')}
      <div class="hero-in">
        <p class="hero-date">${esc(cap(new Date().toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', weekday: 'long', day: 'numeric', month: 'long' })))}</p>
        <h1>${hello}${myName() ? ', ' + esc(myName()) : ''}</h1>
        <div class="hero-facts">
          <div><small>Contanti nella tua cassa</small><b>${cash == null ? '—' : eur(cash)}</b></div>
          <div><small>Da incassare sulle partenze</small><b>${eur(due)}</b></div>
          <div><small>Posti in vendita sul sito</small><b>${onSale}</b></div>
        </div>
      </div>
    </section>
    <div class="oggi-grid">
      <div class="col-main">
        ${groups[0] ? `<h2 class="sec first">Prossima partenza</h2>${nextTicket(groups[0])}` : ''}
        <div class="sec-row"><h2 class="sec">Partenze in programma</h2><a class="sec-link" href="#/viaggi">Tutti i viaggi ${ic('next')}</a></div>
        <div class="rides">${groups.slice(1, 7).map(g => rideRow(g)).join('') || (groups[0] ? '' : empty('Nessuna partenza in programma.'))}</div>
      </div>
      <aside class="col-side">
        <h2 class="sec first">Da fare</h2>
        ${todo.join('') || empty('Tutto in ordine', 'Nessun acconto scaduto, nessun saldo urgente, tutti i viaggi hanno il bus.')}
      </aside>
    </div>
  </div>`;
}
export const title = 'Oggi';
