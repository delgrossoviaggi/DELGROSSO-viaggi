/* Pezzi grafici condivisi: la corsa (riga del tabellone), la linea del percorso, il ricciolo della livrea. */
import { groupStats, tripStats, tripName, stopsOf, ownPrice, isOnline, isSoldOut, isClosed, hasBus, busNo, busName, fleetOf } from './data.js';
import { scene, coach, photoUrl, photoTag, axlesFor } from './livrea.js';
import { esc, eur, dateParts, hhmm, titleCase, plural, daysBetween, today } from './util.js';
import { ic } from './ui.js';

/* il ricciolo ambra della livrea del bus DELGROSSO */
export const swoosh = (cls = '') => `<svg class="swoosh ${cls}" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true"><path d="M-10 104 C 140 112, 300 86, 420 48 S 560 6, 620 14" pathLength="1"/></svg>`;

/* assi del primo bus della gita (posti del bus 1, non il totale dei bus) */
const axlesOf = g => axlesFor(tripStats(g.main).cap);
const cap = s => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
export function stateOf(buses) {
  if (buses.every(isClosed)) return { k: 'closed', t: 'Chiuso' };
  if (buses.every(isSoldOut)) return { k: 'full', t: 'Sold out' };
  if (buses.some(isOnline)) return { k: 'on', t: 'In vendita' };
  return { k: 'off', t: 'Non sul sito' };
}
export const firstTime = t => { const s = stopsOf(t), f = s.find(x => x.orario) || s[0]; return hhmm(f && f.orario) || hhmm(t.ora_partenza); };
export const destOf = t => titleCase(t.destinazione || tripName(t));
export function whenWord(iso) {
  const d = daysBetween(today(), iso);
  return d === 0 ? 'Oggi' : d === 1 ? 'Domani' : d > 1 && d < 7 ? 'tra ' + d + ' giorni' : '';
}

/* linea del percorso: fermata ● ── ● ── ● destinazione */
export function routeLine(t, { compact = false } = {}) {
  const stops = stopsOf(t);
  const pts = compact
    ? [stops[0] ? { nome: stops[0].nome, sub: stops.length > 1 ? '+' + (stops.length - 1) + (stops.length === 2 ? ' fermata' : ' fermate') : '' } : null, { nome: destOf(t), dest: true }].filter(Boolean)
    : [...stops.map(s => ({ nome: s.nome, sub: hhmm(s.orario) ? 'ore ' + hhmm(s.orario) : '', luogo: s.luogo, interna: !s.sito, prezzo: ownPrice(t, s) })), { nome: destOf(t), dest: true }];
  return `<ol class="route${compact ? ' compact' : ''}">${pts.map(p => `<li class="${p.dest ? 'dest' : ''}"><i></i><b>${esc(p.nome)}</b>${p.prezzo != null ? `<span class="tag-prezzo">${esc(eur(p.prezzo))} a persona</span>` : ''}${p.interna ? '<span class="tag-gest">solo gestionale</span>' : ''}${p.sub ? `<small>${esc(p.sub)}</small>` : ''}${p.luogo ? `<small class="luogo">${esc(p.luogo)}</small>` : ''}</li>`).join('')}</ol>`;
}

/* la corsa: come una riga di orario dei bus di linea */
export function rideRow(g, { showDate = true } = {}) {
  const m = g.main, st = groupStats(g.buses), p = dateParts(m.data_partenza), time = firstTime(m), s = stateOf(g.buses);
  const pct = st.cap ? Math.min(100, Math.round(st.pax / st.cap * 100)) : 0, ww = whenWord(m.data_partenza);
  return `<a class="ride" href="#/viaggio/${m.id}">
    ${showDate ? `<span class="ride-date"><small>${esc(cap(ww || p.w.slice(0, 3)))}</small><b>${p.d}</b><small>${esc(p.m)}</small></span>` : ''}
    <span class="ride-time">${esc(time || '—')}</span>
    <span class="ride-main">
      <span class="ride-title">${esc(tripName(m))}</span>
      ${routeLine(m, { compact: true })}
    </span>
    <span class="ride-side">
      <span class="ride-coach">${coach({ pax: st.pax, cap: st.cap, w: 128, label: false, axles: axlesOf(g) })}</span>
      <span class="seats ${pct >= 100 ? 'full' : ''}"><b>${st.pax}</b><span>/${st.cap}</span></span>
      <span class="ride-meta">${g.buses.length > 1 ? `<span class="pill blue">${g.buses.length} bus</span>` : ''}${g.buses.some(t => !hasBus(t)) ? '<span class="pill warn">Bus da assegnare</span>' : ''}<span class="pill ${s.k}">${esc(s.t)}</span></span>
      ${st.res > 0 ? `<span class="ride-due">da incassare <b>${eur(st.res)}</b></span>` : st.pax ? '<span class="ride-ok">tutto incassato</span>' : ''}
    </span>
  </a>`;
}

/* biglietto della prossima partenza */
export function nextTicket(g) {
  const m = g.main, st = groupStats(g.buses), p = dateParts(m.data_partenza), s = stateOf(g.buses), ww = whenWord(m.data_partenza);
  return `<a class="ticket" href="#/viaggio/${m.id}">
    <span class="ticket-top">
      <span class="ticket-when">${esc(cap(ww ? ww + ', ' + p.w : p.w))} ${p.d} ${esc(p.m)}</span>
      <span class="pill ${s.k}">${esc(s.t)}</span>
    </span>
    <span class="ticket-title">${esc(tripName(m))}</span>
    ${scene({ dest: m.destinazione || tripName(m), time: firstTime(m), pax: st.pax, cap: st.cap, cls: 'in-ticket', axles: axlesOf(g) })}
    ${busChips(g.buses)}
    ${routeLine(m).replace('class="route"', 'class="route only-wide"')}${routeLine(m, { compact: true }).replace('class="route compact"', 'class="route compact only-narrow"')}
    <span class="ticket-foot">
      <span><small>Passeggeri</small><b>${st.pax}<i>/${st.cap}</i></b></span>
      <span><small>${g.buses.length > 1 ? 'Autobus' : 'Posti liberi'}</small><b>${g.buses.length > 1 ? g.buses.length : st.free}</b></span>
      <span><small>Da incassare</small><b class="${st.res > 0 ? 'due' : ''}">${eur(st.res)}</b></span>
      <span class="ticket-go">Apri ${ic('next')}</span>
    </span>
  </a>`;
}

/* i bus della gita: foto della flotta (o bus esterno), nome e posti */
export function busChips(buses) {
  return `<span class="busrow">${buses.map(t => { const f = fleetOf(t), s = tripStats(t), url = photoUrl(f, 240, 150);
    return `<span class="buschip">${url ? photoTag(url, busName(t), 'mini') : `<span class="busphoto mini none">${ic('bus')}</span>`}<span class="buschip-txt">${buses.length > 1 ? `<small class="busno">Bus ${busNo(t)}</small>` : ''}<b>${esc(busName(t) || 'Bus da assegnare')}</b><small>${s.pax} su ${s.cap} posti</small></span></span>`; }).join('')}</span>`;
}
export const busTabs = (group, current, tab) => group.length > 1 ? `<div class="bus-tabs" role="group" aria-label="Autobus">${group.map(b => { const s = tripStats(b); return `<a class="${b.id === current.id ? 'on' : ''}" ${b.id === current.id ? 'aria-current="true"' : ''} href="#/viaggio/${b.id}?tab=${tab}">${photoUrl(fleetOf(b), 160, 100) ? photoTag(photoUrl(fleetOf(b), 160, 100), '', 'tab') : ic('bus')}<b>Bus ${busNo(b)}</b><small>${s.pax}/${s.cap}</small></a>`; }).join('')}</div>` : '';
export { plural, scene, coach, photoUrl, photoTag };
