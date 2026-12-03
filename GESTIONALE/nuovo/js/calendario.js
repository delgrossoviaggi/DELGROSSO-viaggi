/* CALENDARIO DEI BUS: quale bus è occupato in quale giorno, tra gite e noleggi, per non prenotarlo due volte. */
import { S, tripName, busNo, busGroup } from './data.js';
import { get } from './api.js';
import { esc, today, addDays, dateShort, titleCase, plural } from './util.js';
import { ic, empty } from './ui.js';
import { L, loadLavori } from './lavori.js';

export const CAL = { mezzi: null, loading: false };
const fleetName = f => f ? titleCase(f.titolo || [f.marca, f.modello].filter(Boolean).join(' ')) : '';
const GIORNI = ['D', 'L', 'M', 'M', 'G', 'V', 'S'];
export async function loadCal(ctx) {
  if (CAL.loading) return; CAL.loading = true;
  try { await loadLavori(null); CAL.mezzi = await get('noleggi_bus_mezzi', { select: 'noleggio_id,flotta_id', limit: '5000' }).catch(() => []); } catch { CAL.mezzi = []; }
  CAL.loading = false; if (ctx) ctx.render();
}
/* ogni uso di un bus, giorno per giorno */
export function usesOf(busId, except = '') {
  const out = [];
  for (const t of S.trips.filter(t => t.autobus_id === busId && t.id !== except && !/annull/i.test(String(t.stato || ''))))
    out.push({ d: t.data_partenza, kind: 'gita', label: tripName(t) + (busGroup(t).length > 1 ? ' bus ' + busNo(t) : ''), href: '#/viaggio/' + t.id });
  const ids = new Set((CAL.mezzi || []).filter(m => m.flotta_id === busId).map(m => m.noleggio_id));
  for (const n of (L.ren || []).filter(n => ids.has(n.id) && !/annull/i.test(String(n.stato_noleggio || '')))) {
    const from = String(n.data_partenza || '').slice(0, 10), to = String(n.data_ritorno || n.data_partenza || '').slice(0, 10);
    for (let d = from, k = 0; d && d <= to && k < 15; d = addDays(d, 1), k++) out.push({ d, kind: 'noleggio', label: 'Noleggio ' + (n.azienda || n.referente || n.tratta_destinazione || ''), href: '#/altro?tab=noleggi' });
  }
  return out.sort((a, b) => a.d.localeCompare(b.d));
}
export function clashes(busId) {
  const by = new Map(); for (const u of usesOf(busId)) { if (u.d < today()) continue; if (!by.has(u.d)) by.set(u.d, []); by.get(u.d).push(u); }
  return [...by].filter(([, us]) => us.length > 1);
}
export function busyNote(busId, date, except = '') {
  if (!busId || !date) return '';
  const us = usesOf(busId, except).filter(u => u.d === date);
  return us.length ? 'Attenzione: questo bus il ' + dateShort(date) + ' è già occupato (' + us.map(u => u.label).join(', ') + ').' : '';
}
export function calTab() {
  if (!CAL.mezzi) return '<div class="boot inline"><p>Carico il calendario</p></div>';
  const t0 = today(), days = Array.from({ length: 21 }, (_, i) => addDays(t0, i));
  const fleet = S.fleet.slice().sort((a, b) => fleetName(a).localeCompare(fleetName(b), 'it'));
  const all = fleet.flatMap(f => clashes(f.id).map(([d, us]) => ({ f, d, us })));
  return `${all.length ? `<div class="banner bad">${ic('alert')} <b>Bus prenotati due volte:</b> ${all.map(x => esc(fleetName(x.f)) + ' il ' + esc(dateShort(x.d)) + ' (' + x.us.map(u => esc(u.label)).join(' e ') + ')').join('; ')}</div>` : ''}
    <div class="cal-legend"><span><i class="cl gita"></i>Gita</span><span><i class="cl noleggio"></i>Noleggio</span><span><i class="cl clash"></i>Due impegni</span></div>
    ${fleet.map(f => { const us = usesOf(f.id).filter(u => u.d >= t0), by = d => us.filter(u => u.d === d);
      return `<section class="card cal-card"><div class="sec-row"><h3>${esc(fleetName(f))}</h3><small class="muted">${esc(f.targa || '')}</small></div>
        <div class="strip" role="list">${days.map(d => { const x = by(d), cls = x.length > 1 ? 'clash' : x.length ? x[0].kind : ''; const dt = new Date(d + 'T12:00:00Z');
          return `<span role="listitem" class="day ${cls}" title="${esc(dateShort(d))}${x.length ? ': ' + esc(x.map(u => u.label).join(', ')) : ': libero'}"><small>${GIORNI[dt.getUTCDay()]}</small><b>${dt.getUTCDate()}</b></span>`; }).join('')}</div>
        ${us.length ? `<ul class="cal-uses">${us.slice(0, 8).map(u => `<li><a href="${u.href}"><span class="chip ${u.kind === 'gita' ? 'ok' : 'part'}">${esc(dateShort(u.d))}</span><span>${esc(u.label)}</span></a></li>`).join('')}${us.length > 8 ? `<li class="muted small">e altri ${us.length - 8} giorni</li>` : ''}</ul>` : '<p class="muted small">Libero nei prossimi giorni.</p>'}
      </section>`; }).join('') || empty('Nessun bus nella flotta')}`;
}
