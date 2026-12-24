/* OPERATIVO: il colpo d'occhio di chi organizza, come il «Centro operativo» della versione web:
   chi è salito oggi, i viaggi in programma (bus, minimo, incassi), le attività aperte, le scadenze e i noleggi. */
import { S, tripName, tripGroups, groupStats, onBoard, hasBus } from '../data.js';
import { get } from '../api.js';
import { esc, eur, today, addDays, dateShort, titleCase, plural, num } from '../util.js';
import { ic, empty } from '../ui.js';
import { fleetName, scadState } from './altro.js';

const V = { att: null, sca: null, nol: null, busy: false, at: 0, err: '' };
async function load(ctx) {
  if (V.busy || (V.att && Date.now() - V.at < 60000)) return;
  V.busy = true; V.err = '';
  try {
    const [a, s, n] = await Promise.all([
      get('attivita_gestionale', { select: 'id,titolo,descrizione,stato,priorita,scadenza,completata_at', completata_at: 'is.null', order: 'scadenza.asc.nullslast', limit: '500' }),
      get('scadenze_gestionale', { select: 'id,titolo,tipo,stato,priorita,data_scadenza,completata_at', completata_at: 'is.null', order: 'data_scadenza.asc', limit: '500' }),
      get('noleggi_bus', { select: 'id,referente,azienda,tratta_partenza,tratta_destinazione,data_partenza,ora_partenza,passeggeri,stato_noleggio,stato_pagamento,archiviato_at', archiviato_at: 'is.null', data_partenza: 'gte.' + addDays(today(), -1), order: 'data_partenza.asc', limit: '200' }).catch(() => [])
    ]);
    V.att = (a || []).filter(x => !/complet/i.test(x.stato || '')); V.sca = (s || []).filter(x => !/complet/i.test(x.stato || '')); V.nol = n || []; V.at = Date.now();
  } catch (e) { V.err = e.message; }
  V.busy = false; if (ctx) ctx.render();
}

export function render(params, ctx) {
  load(ctx);
  const t0 = today(), soon = addDays(t0, 1);
  const groups = tripGroups(S.trips.filter(t => t.data_partenza >= t0));
  const now = groups.filter(g => g.main.data_partenza <= soon);
  const next = groups.filter(g => g.main.data_partenza <= addDays(t0, 30));
  const card = (title, body, link = '') => `<section class="card op-card"><header><h3>${title}</h3>${link}</header>${body}</section>`;
  const checkin = now.length ? `<ul class="op-list">${now.map(g => { const bs = g.buses.flatMap(t => S.bookings.filter(b => b.viaggio_id === t.id && !/annull/i.test(b.stato || ''))); const tot = bs.reduce((a, b) => a + num(b.posti), 0), on = bs.filter(onBoard).reduce((a, b) => a + num(b.posti), 0);
    return `<li><a href="#/viaggio/${g.main.id}?tab=imbarco"><span><b>${esc(tripName(g.main))}</b><small>${esc(dateShort(g.main.data_partenza))}${g.buses.length > 1 ? ', ' + g.buses.length + ' bus' : ''}</small></span><span class="chip ${on >= tot && tot ? 'ok' : on ? 'part' : ''}">${on}/${tot} saliti</span>${ic('next')}</a></li>`; }).join('')}</ul>` : '<p class="muted">Nessuna partenza oggi o domani.</p>';
  const trips = next.length ? `<ul class="op-list">${next.map(g => { const st = groupStats(g.buses), min = num(g.main.minimo_partecipanti), noBus = g.buses.some(t => !hasBus(t));
    return `<li><a href="#/viaggio/${g.main.id}"><span><b>${esc(tripName(g.main))}</b><small>${esc(dateShort(g.main.data_partenza))}, ${st.pax}/${st.cap} posti${st.res > 0 ? ', da incassare ' + eur(st.res) : ''}</small></span><span class="op-chips">${noBus ? '<span class="chip none">bus da assegnare</span>' : ''}${min && st.pax < min ? `<span class="chip part">sotto il minimo (${min})</span>` : ''}${st.free <= 0 ? '<span class="chip ok">pieno</span>' : ''}</span>${ic('next')}</a></li>`; }).join('')}</ul>` : '<p class="muted">Nessun viaggio nei prossimi 30 giorni.</p>';
  if (V.err) return `<div class="page operativo"><a class="back-menu" href="#/menu">${ic('back')} Altro</a><header class="page-head"><h1>Operativo</h1></header>${empty('Dati non disponibili', V.err)}</div>`;
  const att = !V.att ? '<p class="muted">Carico…</p>' : V.att.length ? `<ul class="op-list">${V.att.slice(0, 12).map(x => `<li><a href="#/agenda"><span><b>${esc(x.titolo || 'Attività')}</b><small>${x.scadenza ? 'entro ' + esc(dateShort(x.scadenza)) : 'senza data'}${/alta/i.test(x.priorita || '') ? ', priorità alta' : ''}</small></span>${x.scadenza && x.scadenza < t0 ? '<span class="chip none">scaduta</span>' : ''}${ic('next')}</a></li>`).join('')}</ul>` : '<p class="muted">Nessuna attività aperta.</p>';
  const busScad = S.scad.filter(x => x.data <= addDays(t0, 60));
  const sca = !V.sca ? '<p class="muted">Carico…</p>' : (V.sca.length || busScad.length) ? `<ul class="op-list">${V.sca.map(x => `<li><a href="#/agenda"><span><b>${esc(titleCase(x.titolo || x.tipo || 'Scadenza'))}</b><small>${esc(dateShort(x.data_scadenza))}${x.tipo ? ', ' + esc(x.tipo) : ''}</small></span>${x.data_scadenza < t0 ? '<span class="chip none">scaduta</span>' : ''}${ic('next')}</a></li>`).join('')}${busScad.map(x => { const s = scadState(x); return `<li><a href="#/altro?tab=bus"><span><b>${esc(x.tipo)} ${esc(fleetName(S.fleet.find(f => f.id === x.flotta_id)))}</b><small>bus</small></span><span class="chip ${s.k}">${esc(s.t)}</span>${ic('next')}</a></li>`; }).join('')}</ul>` : '<p class="muted">Nessuna scadenza aperta.</p>';
  const nol = !V.nol ? '<p class="muted">Carico…</p>' : V.nol.length ? `<ul class="op-list">${V.nol.slice(0, 12).map(r => `<li><a href="#/altro?tab=noleggi"><span><b>${esc(titleCase(r.referente || r.azienda || 'Noleggio'))}</b><small>${esc(dateShort(String(r.data_partenza).slice(0, 10)))}${r.tratta_destinazione ? ', ' + esc(titleCase(r.tratta_destinazione)) : ''}${r.passeggeri ? ', ' + plural(num(r.passeggeri), 'passeggero', 'passeggeri') : ''}</small></span>${r.stato_noleggio ? `<span class="chip">${esc(String(r.stato_noleggio).toLowerCase())}</span>` : ''}${ic('next')}</a></li>`).join('')}</ul>` : '<p class="muted">Nessun noleggio in programma.</p>';
  return `<div class="page operativo">
    <a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>Operativo</h1><p>Check-in, viaggi in programma, attività, scadenze e noleggi</p></div></header>
    <div class="op-grid">
      ${card('Check-in e presenze', checkin)}
      ${card('Viaggi dei prossimi 30 giorni', trips, '<a class="link" href="#/viaggi">Tutti i viaggi</a>')}
      ${card('Attività aperte', att, '<a class="link" href="#/agenda">Agenda</a>')}
      ${card('Scadenze', sca, '<a class="link" href="#/agenda?p=scaduti">Agenda</a>')}
      ${card('Noleggi', nol, '<a class="link" href="#/altro?tab=noleggi">Tutti i noleggi</a>')}
    </div>
  </div>`;
}
export const title = 'Operativo';
export const actions = {};
