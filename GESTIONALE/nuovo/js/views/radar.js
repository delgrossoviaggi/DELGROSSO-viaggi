/* RADAR PRENOTATI: cerca in tutte le prenotazioni di sempre (anche gite passate e, se vuoi, annullate):
   per nome, telefono, codice, fermata, gita o data. Totale, pagato e da incassare; stampa e CSV.
   Come «Radar Prenotati» della versione web (stessa funzione del database: dg_radar_prenotati_v1). */
import { rpc } from '../api.js';
import { tripById } from '../data.js';
import { esc, eur, num, plural, dateShort, titleCase, telHref } from '../util.js';
import { ic, empty } from '../ui.js';
import { csv } from '../legacy.js';

const V = { q: '', all: false, r: null, busy: false, seq: 0, timer: 0 };
const cancelled = s => /annull|cancel/i.test(String(s || ''));
async function search(ctx) {
  const q = V.q.trim(), seq = ++V.seq;
  if (q.length < 2) { V.r = null; V.busy = false; ctx.render(); return; }
  V.busy = true; ctx.render();
  try { const r = await rpc('dg_radar_prenotati_v1', { p_query: q, p_include_cancelled: V.all }); if (seq === V.seq) V.r = r; }
  catch (e) { if (seq === V.seq) V.r = { error: e.message }; }
  if (seq === V.seq) { V.busy = false; ctx.render(); }
}
export const title = 'Radar prenotati';
export function render(params, ctx) {
  if (params && params.q && V.hash !== location.hash) { V.hash = location.hash; V.q = params.q; setTimeout(() => search(ctx), 0); }
  const r = V.r, rows = r && r.rows || [], trips = r && r.trips || [], s = r && r.summary || {};
  const byTrip = new Map(trips.map(t => [t.trip_id, { t, rows: [] }]));
  for (const x of rows) { if (!byTrip.has(x.trip_id)) byTrip.set(x.trip_id, { t: { trip_id: x.trip_id, trip_title: x.trip_title, data_partenza: x.data_partenza }, rows: [] }); byTrip.get(x.trip_id).rows.push(x); }
  const groups = [...byTrip.values()].filter(g => g.rows.length).sort((a, b) => String(b.t.data_partenza).localeCompare(String(a.t.data_partenza)));
  return `<div class="page radar">
    <a class="back-menu" href="#/clienti">${ic('back')} Clienti</a>
    <header class="page-head"><div><h1>Radar prenotati</h1><p>Cerca in tutte le prenotazioni, anche delle gite passate</p></div>
      ${rows.length ? `<div class="head-acts"><button class="btn ghost" data-act="rdPrint">${ic('doc')} Stampa</button><button class="btn ghost" data-act="rdCsv">${ic('down')} CSV</button></div>` : ''}</header>
    <div class="toolbar"><label class="search">${ic('search')}<input type="search" data-input="rq" value="${esc(V.q)}" placeholder="Nome, telefono, codice, fermata, gita o data (es. 20/12/2026)" aria-label="Cerca nelle prenotazioni" autofocus></label>
      <label class="check rd-all"><input type="checkbox" data-act="rdAll" ${V.all ? 'checked' : ''}><span>Anche annullate</span></label></div>
    ${V.busy ? '<p class="muted" role="status">Cerco…</p>' : ''}
    ${r && r.error ? `<p class="err">${esc(r.error)}</p>` : ''}
    ${r && !r.error && rows.length ? `<div class="rd-sum"><div><small>Prenotazioni</small><b>${num(s.bookings || rows.length)}</b></div><div><small>Persone</small><b>${num(s.passengers)}</b></div><div><small>Totale</small><b>${eur(s.total)}</b></div><div><small>Pagato</small><b class="pos">${eur(s.paid)}</b></div><div><small>Da incassare</small><b class="neg">${eur(s.residual)}</b></div></div>` : ''}
    ${!V.q.trim() ? empty('Scrivi cosa cerchi', 'Almeno 2 lettere o 3 cifre del telefono. Trovi anche le gite già fatte.') : r && !r.error && !rows.length && !V.busy ? empty('Nessuna prenotazione trovata', V.all ? '' : 'Prova anche con «Anche annullate».') : ''}
    ${groups.map(g => { const here = tripById(g.t.trip_id); return `<section class="card rd-trip"><header class="sec-row"><h3>${esc(titleCase(g.t.trip_title || 'Gita'))} <small>${esc(dateShort(g.t.data_partenza))}</small></h3>${here ? `<a class="link" href="#/viaggio/${g.t.trip_id}?tab=passeggeri">Apri la gita</a>` : ''}</header>
      <ul class="rd-list">${g.rows.map(x => `<li class="${cancelled(x.booking_status) ? 'off' : ''}">
        ${here ? `<a class="rd-who" href="#/viaggio/${x.trip_id}?tab=passeggeri&b=${x.booking_id}">` : '<div class="rd-who">'}<b>${esc(titleCase(x.cliente))}</b><small>${plural(num(x.posti), 'posto', 'posti')}${x.posti_selezionati ? ' (n. ' + esc(x.posti_selezionati) + ')' : ''}${x.fermata_partenza ? ', da ' + esc(x.fermata_partenza) : ''}${x.riserva_aziendale ? ', posti DELGROSSO' : ''}</small>${here ? '</a>' : '</div>'}
        <span class="rd-money"><span class="chip ${cancelled(x.booking_status) ? '' : num(x.saldo) > 0 ? (num(x.pagato) > 0 ? 'part' : 'none') : 'ok'}">${cancelled(x.booking_status) ? 'annullata' : num(x.saldo) > 0 ? 'deve ' + eur(x.saldo) : 'pagato'}</span><small>${eur(x.pagato)} su ${eur(x.totale)}</small></span>
        ${x.telefono ? `<a class="call" href="${esc(telHref(x.telefono))}" aria-label="Chiama ${esc(titleCase(x.cliente))}">${ic('phone')}</a>` : ''}
      </li>`).join('')}</ul></section>`; }).join('')}
  </div>`;
}
export const actions = {
  rdAll(el, ctx) { V.all = el.checked; search(ctx); },
  rdPrint() { window.print(); },
  rdCsv() {
    const rows = (V.r && V.r.rows) || [];
    csv([['Gita', 'Data', 'Cliente', 'Telefono', 'Persone', 'Posti', 'Fermata', 'Stato', 'Totale EUR', 'Pagato EUR', 'Da incassare EUR'],
      ...rows.map(x => [titleCase(x.trip_title), x.data_partenza, titleCase(x.cliente), x.telefono || '', num(x.posti), x.posti_selezionati || '', x.fermata_partenza || '', x.booking_status || '', num(x.totale).toFixed(2), num(x.pagato).toFixed(2), num(x.saldo).toFixed(2)])], 'Radar_prenotati_' + V.q.trim().replace(/[^A-Za-z0-9]+/g, '_'));
  }
};
export const inputs = {
  rq(el, ctx) { V.q = el.value; clearTimeout(V.timer); V.timer = setTimeout(() => search(ctx), 350); }
};
