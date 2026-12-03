/* VIAGGI: tutte le partenze, raggruppate per mese. I bus BIS stanno sotto lo stesso viaggio. */
import { S, tripGroups, tripName } from '../data.js';
import { esc, fold, today, monthLabel, plural } from '../util.js';
import { ic, empty } from '../ui.js';
import { rideRow } from '../components.js';
import { tripForm, tripActions } from '../gestviaggio.js';
import { classificaTab, classificaActions } from '../classifica.js';
import { H } from '../storico.js';

const V = { when: 'next', q: '' };

export function render(params, ctx) {
  const t0 = today();
  if (params && params.v && V.hash !== location.hash) { V.hash = location.hash; if (['next', 'past', 'classifica'].includes(params.v)) V.when = params.v; }
  let list = S.trips.filter(t => V.when === 'next' ? t.data_partenza >= t0 : t.data_partenza < t0);
  if (V.when === 'past') list = list.slice().reverse();
  const q = fold(V.q);
  let groups = tripGroups(list);
  if (q) groups = groups.filter(g => fold(tripName(g.main) + ' ' + g.main.destinazione + ' ' + g.main.data_partenza.split('-').reverse().join('/')).includes(q));
  let lastMonth = '', body = '';
  for (const g of groups) {
    const mth = monthLabel(g.main.data_partenza);
    if (mth !== lastMonth) { body += `<h2 class="month">${esc(mth)}</h2>`; lastMonth = mth; }
    body += rideRow(g);
  }
  return `<div class="page viaggi">
    <header class="page-head"><div><h1>Viaggi</h1><p>${plural(tripGroups(S.trips.filter(t => t.data_partenza >= t0)).length, 'partenza in programma', 'partenze in programma')}</p></div><button class="btn primary" data-act="nuovoViaggio">${ic('plus')} Nuovo viaggio</button></header>
    <div class="toolbar">
      <div class="seg" role="group" aria-label="Quali viaggi"><button class="${V.when === 'next' ? 'on' : ''}" aria-pressed="${V.when === 'next'}" data-act="when" data-v="next">In partenza</button><button class="${V.when === 'past' ? 'on' : ''}" aria-pressed="${V.when === 'past'}" data-act="when" data-v="past">Ultimi 10 giorni</button><button class="${V.when === 'classifica' ? 'on' : ''}" aria-pressed="${V.when === 'classifica'}" data-act="when" data-v="classifica">Classifica</button></div>
      ${V.when === 'classifica' ? '' : `<label class="search">${ic('search')}<input type="search" data-input="q" value="${esc(V.q)}" placeholder="Cerca destinazione o data" aria-label="Cerca viaggio"></label>`}
    </div>
    ${V.when === 'classifica' ? `<div class="classifica">${classificaTab(ctx)}</div>` : `<div class="rides">${body || empty(q ? 'Nessun viaggio trovato.' : V.when === 'next' ? 'Nessuna partenza in programma.' : 'Nessun viaggio negli ultimi 10 giorni.', V.when === 'past' ? 'I viaggi passano in archivio quando le quote sono tutte passate a Raffaele.' : '')}</div>`}
  </div>`;
}
export const title = 'Viaggi';
export const actions = {
  ...tripActions(() => null),
  nuovoViaggio() { tripForm(''); },
  ...classificaActions,
  when(el, ctx) { V.when = el.dataset.v; if (V.when === 'classifica') H.list = null; ctx.render(); }
};
export const inputs = {
  q(el, ctx) { V.q = el.value; ctx.render({ keepFocus: el }); }
};
