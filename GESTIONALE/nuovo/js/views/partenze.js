/* CENTRO PARTENZE: «partire senza sorprese». Le partenze dei prossimi giorni con un semaforo
   (verde tutto a posto, giallo da sistemare, rosso da sistemare subito) e il perché, gli acconti da recuperare,
   le prenotazioni da completare e il briefing da stampare. Come «Centro Partenze» della versione web. */
import { S, tripGroups, groupStats, tripName, hasBus, busName, seatsOf, layoutFor, active, nameOf, residuo, sentFor, tripById, accontoScaduto } from '../data.js';
import { esc, eur, num, today, addDays, dateShort, plural, phoneDigits, daysBetween } from '../util.js';
import { ic, empty } from '../ui.js';
import { firstTime } from '../components.js';
import { reminderText, waHref, logSent } from '../messaggi.js';

const V = { giorni: 7 };
export function semaforo(g) {
  const st = groupStats(g.buses), d = daysBetween(today(), g.main.data_partenza);
  const bs = g.buses.flatMap(t => S.bookings.filter(b => b.viaggio_id === t.id && active(b)));
  const real = bs.filter(b => !b.riserva_aziendale);
  const red = [], amber = [];
  const noBus = g.buses.filter(t => !hasBus(t)); if (noBus.length) red.push(noBus.length === g.buses.length ? 'manca il bus' : plural(noBus.length, 'bus da assegnare', 'bus da assegnare'));
  const noSeat = bs.filter(b => layoutFor(tripById(b.viaggio_id)).length && seatsOf(b).length < num(b.posti)); if (noSeat.length) red.push(plural(noSeat.length, 'prenotazione senza posti', 'prenotazioni senza posti'));
  const proms = real.filter(b => !sentFor('promemoria', b.id));
  if (d <= 1 && proms.length) red.push(plural(proms.length, 'promemoria da mandare', 'promemoria da mandare'));
  const noAcc = real.filter(b => num(b.pagato) <= 0 && num(b.totale) > 0); if (noAcc.length) (d <= 2 ? red : amber).push(plural(noAcc.length, 'senza acconto', 'senza acconto'));
  const due = real.reduce((a, b) => a + residuo(b), 0); if (due > 0) amber.push(eur(due) + ' da incassare');
  const noTel = real.filter(b => phoneDigits(b.telefono).length < 9); if (noTel.length) amber.push(plural(noTel.length, 'senza telefono', 'senza telefono'));
  const min = num(g.main.minimo_partecipanti); if (min && st.pax < min) amber.push(`${st.pax} iscritti su un minimo di ${min}`);
  return { st, d, bs, real, red, amber, color: red.length ? 'red' : amber.length ? 'amber' : 'green', noAcc, noSeat, noTel };
}
export const title = 'Centro partenze';
export function render() {
  const t0 = today(), end = addDays(t0, V.giorni);
  const groups = tripGroups(S.trips.filter(t => t.data_partenza >= t0 && t.data_partenza <= end && !/annull/i.test(String(t.stato || '')))).map(g => ({ g, s: semaforo(g) }));
  const acc = groups.flatMap(({ g, s }) => s.noAcc.map(b => ({ b, g }))).sort((a, b) => a.g.main.data_partenza.localeCompare(b.g.main.data_partenza) || nameOf(a.b).localeCompare(nameOf(b.b), 'it'));
  const todo = groups.flatMap(({ g, s }) => [...s.noSeat.map(b => ({ b, g, why: 'posti da assegnare' })), ...s.noTel.map(b => ({ b, g, why: 'manca il telefono' })), ...s.real.filter(b => !String(b.fermata_partenza || '').trim()).map(b => ({ b, g, why: 'manca la fermata' }))]);
  const word = { red: 'Da sistemare subito', amber: 'Da sistemare', green: 'Tutto a posto' };
  return `<div class="page partenze">
    <a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>Centro partenze</h1><p>Partire senza sorprese: le partenze dei prossimi ${V.giorni} giorni</p></div>
      <div class="head-acts"><div class="seg small" role="group" aria-label="Quanti giorni">${[3, 7, 14].map(n => `<button class="${V.giorni === n ? 'on' : ''}" aria-pressed="${V.giorni === n}" data-act="cpGiorni" data-v="${n}">${n} giorni</button>`).join('')}</div>
      <button class="btn ghost" data-act="cpPrint">${ic('doc')} Stampa il briefing</button></div></header>
    ${groups.length ? `<div class="cp-grid">${groups.map(({ g, s }) => `<a class="card cp-trip cp-${s.color}" href="#/viaggio/${g.main.id}">
      <div class="cp-head"><span class="cp-dot" aria-hidden="true"></span><b>${esc(word[s.color])}</b><small>${s.d === 0 ? 'oggi' : s.d === 1 ? 'domani' : 'tra ' + s.d + ' giorni'}</small></div>
      <h3>${esc(tripName(g.main))}</h3>
      <p class="cp-when">${esc(dateShort(g.main.data_partenza))}${firstTime(g.main) ? ', ore ' + esc(firstTime(g.main)) : ''} · ${s.st.pax}/${s.st.cap} posti${g.buses.length > 1 ? ' · ' + g.buses.length + ' bus' : ''}</p>
      <p class="cp-bus">${esc(g.buses.map(t => busName(t) || 'bus da assegnare').join(', '))}</p>
      ${s.red.length || s.amber.length ? `<ul class="cp-why">${s.red.map(x => `<li class="r">${esc(x)}</li>`).join('')}${s.amber.map(x => `<li class="a">${esc(x)}</li>`).join('')}</ul>` : '<p class="cp-ok">Bus, posti, acconti e promemoria a posto.</p>'}
    </a>`).join('')}</div>` : empty('Nessuna partenza nei prossimi giorni', 'Allarga a 14 giorni per vedere più avanti.')}
    ${acc.length ? `<section class="card"><h3>Acconti da recuperare <small class="muted">${acc.length}</small></h3><ul class="cp-list">${acc.map(({ b, g }) => { const wa = waHref(b.telefono, reminderText(b)), late = accontoScaduto(b); return `<li><a href="#/viaggio/${b.viaggio_id}?tab=passeggeri&b=${b.id}"><b>${esc(nameOf(b))}</b><small>${esc(tripName(g.main))} ${esc(dateShort(g.main.data_partenza))}, ${plural(num(b.posti), 'posto', 'posti')}, ${eur(b.totale)}${late ? ', da ' + plural(late, 'giorno', 'giorni') : ''}</small></a>${wa ? `<a class="btn wa small" href="${esc(wa)}" target="_blank" rel="noopener" data-log="sollecito" data-id="${b.id}">${ic('chat')} Scrivi</a>` : ''}</li>`; }).join('')}</ul></section>` : ''}
    ${todo.length ? `<section class="card"><h3>Prenotazioni da completare <small class="muted">${todo.length}</small></h3><ul class="cp-list">${todo.map(({ b, g, why }) => `<li><a href="#/viaggio/${b.viaggio_id}?tab=passeggeri&b=${b.id}"><b>${esc(nameOf(b))}</b><small>${esc(tripName(g.main))} ${esc(dateShort(g.main.data_partenza))}: ${esc(why)}</small></a></li>`).join('')}</ul></section>` : ''}
  </div>`;
}
export const actions = {
  cpGiorni(el, ctx) { V.giorni = Number(el.dataset.v); ctx.render(); },
  cpPrint() { window.print(); }
};
export function log(el) { const b = S.bookings.find(x => x.id === el.dataset.id); if (b) logSent(el.dataset.log, b); }
