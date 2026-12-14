/* SPOSTA GRUPPI NELLO STESSO BUS: si sceglie la gita e il bus, poi sulla piantina si tocca il gruppo
   e i nuovi posti (liberi o di un altro gruppo, che si scambia di posto). */
import { S, tripById, tripGroups, tripName, tripStats, busNo, isClosed } from '../data.js';
import { esc, today, dateShort } from '../util.js';
import { ic, empty } from '../ui.js';
import { PK, pkOpenPage, pkHtml, pkActions } from '../spostagruppi.js';

export function render(params) {
  if (params.id && tripById(params.id)) pkOpenPage(params.id);
  else if (PK.from === 'page') PK.trip = '';
  const t = PK.from === 'page' && PK.trip ? tripById(PK.trip) : null;
  const groups = tripGroups(S.trips.filter(x => x.data_partenza >= today() && !isClosed(x)));
  const picker = groups.length ? `<ul class="sp-trips">${groups.map(g => `<li class="sp-trip${g.buses.some(x => t && x.id === t.id) ? ' on' : ''}">
      <span class="sp-d">${esc(dateShort(g.main.data_partenza))}</span><b class="sp-n">${esc(tripName(g.main))}</b>
      <span class="sp-bus">${g.buses.map(x => { const st = tripStats(x), on = t && x.id === t.id;
        return `<a class="chip-btn${on ? ' on' : ''}" href="#/sposta?id=${esc(x.id)}" ${on ? 'aria-current="true"' : ''}>${g.buses.length > 1 ? 'Bus ' + busNo(x) : 'Piantina'} <small>${st.pax}/${st.cap}</small></a>`; }).join('')}</span></li>`).join('')}</ul>`
    : empty('Nessuna gita in programma', 'Quando ci sono gite in programma le trovi qui.');
  return `<div class="page sposta">
    <header class="page-head"><h1>Sposta gruppi nello stesso bus</h1><p>Scegli la gita e il bus. Sulla piantina tocca il gruppo, poi i nuovi posti: se sono di un altro gruppo, i due gruppi si scambiano di posto.</p></header>
    ${t ? `<section class="card sp-map"><div class="sp-map-head"><div><small>${esc(dateShort(t.data_partenza))}</small><h2>${esc(tripName(t))}${tripGroupsLen(t) > 1 ? ' · Bus ' + busNo(t) : ''}</h2></div><a class="btn ghost small" href="#/sposta">Cambia gita</a></div><div id="pkBox">${pkHtml()}</div></section>` : ''}
    <section class="sp-pick"><h2 class="sp-h">${t ? 'Altre gite' : 'Per quale gita?'}</h2>${picker}</section>
  </div>`;
}
const tripGroupsLen = t => S.trips.filter(x => (x.bis_parent_id || x.id) === (t.bis_parent_id || t.id)).length;
export const title = 'Sposta gruppi';
export const actions = { ...pkActions };
