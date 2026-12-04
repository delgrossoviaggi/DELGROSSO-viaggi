/* CONTROLLO: riepilogo di ogni gita (posti, riempimento, incassi) e i controlli sui dati,
   come «Controllo» (Statistiche) della versione web: posti non assegnati, numeri mancanti, gite senza bus o sotto il minimo. */
import { S, tripName, tripGroups, groupStats, seatsOf, active, hasBus, accontoScaduto, nameOf, allDoubles } from '../data.js';
import { esc, eur, today, dateShort, plural, num, phoneDigits } from '../util.js';
import { ic } from '../ui.js';
import { csv } from '../legacy.js';

const V = { when: 'next' };
function rows() {
  const t0 = today();
  return tripGroups(S.trips.filter(t => V.when === 'next' ? t.data_partenza >= t0 : t.data_partenza < t0)).map(g => {
    const st = groupStats(g.buses), bs = g.buses.flatMap(t => S.bookings.filter(b => b.viaggio_id === t.id && active(b)));
    return { g, st, bs, fill: st.cap ? Math.round(st.pax / st.cap * 100) : 0, min: num(g.main.minimo_partecipanti) };
  });
}
export function render() {
  const rs = rows(), t0 = today();
  const fut = tripGroups(S.trips.filter(t => t.data_partenza >= t0));
  const futBs = fut.flatMap(g => g.buses.flatMap(t => S.bookings.filter(b => b.viaggio_id === t.id && active(b))));
  const checks = [
    ['Prenotazioni con posti non assegnati', futBs.filter(b => !b.riserva_aziendale && seatsOf(b).length < num(b.posti)), b => nameOf(b) + ': ' + seatsOf(b).length + ' su ' + num(b.posti)],
    ['Prenotazioni senza numero di telefono valido', futBs.filter(b => !b.riserva_aziendale && phoneDigits(b.telefono).length < 9), b => nameOf(b)],
    ['Senza acconto da più di 2 giorni', futBs.filter(b => accontoScaduto(b)), b => nameOf(b)],
    ['Stesso numero due volte sulla stessa gita (doppioni?)', allDoubles(fut), d => nameOf(d.list[0]) + ': ' + d.list.length + ' prenotazioni su ' + tripName(d.g.main) + ' ' + dateShort(d.g.main.data_partenza)],
    ['Gite senza bus assegnato', fut.filter(g => g.buses.some(t => !hasBus(t))), g => tripName(g.main) + ' ' + dateShort(g.main.data_partenza)],
    ['Gite sotto il minimo di partecipanti', fut.filter(g => num(g.main.minimo_partecipanti) && groupStats(g.buses).pax < num(g.main.minimo_partecipanti)), g => tripName(g.main) + ': ' + groupStats(g.buses).pax + ' su minimo ' + num(g.main.minimo_partecipanti)]
  ];
  const tot = rs.reduce((a, r) => ({ pax: a.pax + r.st.pax, cap: a.cap + r.st.cap, tot: a.tot + r.st.tot, paid: a.paid + r.st.paid, res: a.res + r.st.res }), { pax: 0, cap: 0, tot: 0, paid: 0, res: 0 });
  return `<div class="page controllo">
    <a class="back-menu" href="#/menu">${ic('back')} Menu</a>
    <header class="page-head"><div><h1>Controllo</h1><p>Riepilogo delle gite e controlli sui dati</p></div><button class="btn ghost" data-act="cCsv">${ic('down')} CSV</button></header>
    <section class="card"><h3>Controlli sulle partenze in programma</h3><ul class="chk-list">${checks.map(([t, xs, f]) => `<li class="${xs.length ? 'bad' : 'ok'}"><details><summary><span class="chip ${xs.length ? 'none' : 'ok'}">${xs.length || ic('check')}</span><b>${esc(t)}</b></summary>${xs.length ? `<ul>${xs.slice(0, 40).map(x => `<li>${esc(f(x))}</li>`).join('')}</ul>` : '<p class="muted small">Tutto a posto.</p>'}</details></li>`).join('')}</ul></section>
    <section class="card"><header class="row-head"><h3>Riepilogo viaggi</h3><div class="seg small" role="group" aria-label="Quali"><button class="${V.when === 'next' ? 'on' : ''}" aria-pressed="${V.when === 'next'}" data-act="cW" data-v="next">In programma</button><button class="${V.when === 'past' ? 'on' : ''}" aria-pressed="${V.when === 'past'}" data-act="cW" data-v="past">Ultimi fatti</button></div></header>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Gita</th><th>Posti</th><th>Pieno</th><th>Totale</th><th>Incassato</th><th>Da incassare</th></tr></thead><tbody>
      ${rs.map(r => `<tr><td><a href="#/viaggio/${r.g.main.id}"><b>${esc(tripName(r.g.main))}</b></a><small>${esc(dateShort(r.g.main.data_partenza))}${r.g.buses.length > 1 ? ', ' + r.g.buses.length + ' bus' : ''}${r.min && r.st.pax < r.min ? ', sotto il minimo' : ''}</small></td><td>${r.st.pax}/${r.st.cap}</td><td>${r.fill}%</td><td>${eur(r.st.tot)}</td><td>${eur(r.st.paid)}</td><td class="${r.st.res > 0 ? 'due' : ''}">${eur(r.st.res)}</td></tr>`).join('')}
      <tr class="tot"><td><b>Totale</b><small>${plural(rs.length, 'gita', 'gite')}</small></td><td>${tot.pax}/${tot.cap}</td><td>${tot.cap ? Math.round(tot.pax / tot.cap * 100) : 0}%</td><td>${eur(tot.tot)}</td><td>${eur(tot.paid)}</td><td>${eur(tot.res)}</td></tr></tbody></table></div>
      ${V.when === 'past' ? '<p class="muted small">Le gite fatte da più di 10 giorni sono in Contabilità, «Gita per gita».</p>' : ''}</section>
  </div>`;
}
export const title = 'Controllo';
export const actions = {
  cW(el, ctx) { V.when = el.dataset.v; ctx.render(); },
  cCsv() { csv([['Gita', 'Data', 'Bus', 'Posti venduti', 'Posti totali', 'Totale EUR', 'Incassato EUR', 'Da incassare EUR'], ...rows().map(r => [tripName(r.g.main), r.g.main.data_partenza, r.g.buses.length, r.st.pax, r.st.cap, r.st.tot.toFixed(2), r.st.paid.toFixed(2), r.st.res.toFixed(2)])], 'DELGROSSO_RIEPILOGO_VIAGGI'); }
};
