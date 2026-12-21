/* VIAGGI: tutte le partenze, raggruppate per mese. I bus BIS stanno sotto lo stesso viaggio. */
import { S, tripGroups, tripName, isOnline } from '../data.js';
import { get } from '../api.js';
import { esc, fold, today, monthLabel, plural, dateShort, titleCase, eur, num } from '../util.js';
import { ic, empty } from '../ui.js';
import { rideRow } from '../components.js';
import { tripForm, tripActions } from '../gestviaggio.js';
import { classificaTab, classificaActions } from '../classifica.js';
import { H } from '../storico.js';

const V = { when: 'next', q: '' };
/* gite annullate: non stanno tra le partenze, si caricano solo quando le guardi */
const AN = { list: null, busy: false, error: '' };
async function loadAnnullati(ctx) {
  if (AN.busy) return; AN.busy = true; AN.error = '';
  try {
    const ts = await get('viaggi', { select: 'id,titolo,destinazione,data_partenza,stato,bis_parent_id,bis_numero,prezzo', stato: 'ilike.*annull*', order: 'data_partenza.desc', limit: '200' }) || [];
    const ids = ts.map(t => t.id);
    const bs = ids.length ? await get('prenotazioni', { select: 'id,viaggio_id,posti,pagato,stato', viaggio_id: 'in.(' + ids.join(',') + ')', limit: '3000' }).catch(() => []) : [];
    AN.list = ts.map(t => { const xs = (bs || []).filter(b => b.viaggio_id === t.id), live = xs.filter(b => !/annull|cancel|eliminat/i.test(String(b.stato || ''))); return { t, n: xs.length, live: live.length, paid: live.reduce((a, b) => a + num(b.pagato), 0) }; });
  } catch (e) { AN.error = e.message; }
  AN.busy = false; ctx.render();
}
/* gite archiviate degli ultimi 4 mesi: si aprono come le altre, per conti, PDF e assenti dopo la gita */
const AR = { list: null, busy: false, error: '' };
async function loadArchiviate(ctx) {
  if (AR.busy) return; AR.busy = true; AR.error = '';
  try {
    const d = new Date(); d.setDate(d.getDate() - 120);
    AR.list = await get('viaggi', { select: 'id,titolo,destinazione,data_partenza,stato,bis_parent_id,bis_numero,archiviato_at', archiviato_at: 'not.is.null', data_partenza: 'gte.' + d.toISOString().slice(0, 10), order: 'data_partenza.desc', limit: '300' }) || [];
  } catch (e) { AR.error = e.message; }
  AR.busy = false; ctx.render();
}
function archiviateTab(ctx) {
  if (!AR.list && !AR.error) { loadArchiviate(ctx); return '<div class="boot inline"><p>Carico le gite archiviate</p></div>'; }
  if (AR.error) return empty('Non riesco a caricare', AR.error);
  const q = fold(V.q), roots = AR.list.filter(t => !t.bis_parent_id || !AR.list.some(x => x.id === t.bis_parent_id));
  const list = roots.filter(t => !q || fold(tripName(t) + ' ' + t.data_partenza.split('-').reverse().join('/')).includes(q));
  return list.length ? `<ul class="vx-list">${list.map(t => { const n = AR.list.filter(x => x.id === t.id || x.bis_parent_id === t.id).length; return `<li><a class="vx-link" href="#/viaggio/${t.id}?tab=conti"><span><b>${esc(tripName(t))}</b><small>${esc(dateShort(t.data_partenza))}${n > 1 ? ', ' + n + ' bus' : ''}${/annull/i.test(String(t.stato || '')) ? ', annullata' : ''}</small></span><span class="vx-n">Apri ${ic('next')}</span></a></li>`; }).join('')}</ul>`
    : empty(q ? 'Nessuna gita archiviata trovata.' : 'Nessuna gita archiviata negli ultimi 4 mesi');
}
function annullatiTab(ctx) {
  if (!AN.list && !AN.error) { loadAnnullati(ctx); return '<div class="boot inline"><p>Carico le gite annullate</p></div>'; }
  if (AN.error) return empty('Non riesco a caricare', AN.error);
  const q = fold(V.q), list = AN.list.filter(x => !q || fold(tripName(x.t) + ' ' + x.t.data_partenza.split('-').reverse().join('/')).includes(q));
  return list.length ? `<ul class="vx-list">${list.map(x => `<li><span><b>${esc(tripName(x.t))}</b><small>${esc(dateShort(x.t.data_partenza))}${x.t.bis_numero > 1 ? ', bus ' + x.t.bis_numero : ''}, ${esc(String(x.t.stato || 'annullata').toLowerCase())}</small></span><span class="vx-n">${x.live ? `<span class="chip none">${plural(x.live, 'prenotazione ancora attiva', 'prenotazioni ancora attive')}${x.paid ? ', ' + eur(x.paid) + ' pagati' : ''}</span>` : x.n ? `<small>${plural(x.n, 'prenotazione annullata', 'prenotazioni annullate')}</small>` : '<small>nessuna prenotazione</small>'}${x.live ? `<a class="btn ghost small" href="#/radar?q=${encodeURIComponent(titleCase(x.t.destinazione || x.t.titolo || ''))}">Vedi chi</a>` : ''}</span></li>`).join('')}</ul>`
    : empty(q ? 'Nessuna gita annullata trovata.' : 'Nessuna gita annullata');
}

export function render(params, ctx) {
  const t0 = today();
  if (params && params.v && V.hash !== location.hash) { V.hash = location.hash; if (['next', 'past', 'classifica', 'nascosti', 'annullati', 'archiviate'].includes(params.v)) V.when = params.v; }
  let list = S.trips.filter(t => V.when === 'past' ? t.data_partenza < t0 : t.data_partenza >= t0);
  if (V.when === 'nascosti') list = list.filter(t => !isOnline(t));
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
      <div class="seg" role="group" aria-label="Quali viaggi"><button class="${V.when === 'next' ? 'on' : ''}" aria-pressed="${V.when === 'next'}" data-act="when" data-v="next">In partenza</button><button class="${V.when === 'past' ? 'on' : ''}" aria-pressed="${V.when === 'past'}" data-act="when" data-v="past">Ultimi 10 giorni</button><button class="${V.when === 'classifica' ? 'on' : ''}" aria-pressed="${V.when === 'classifica'}" data-act="when" data-v="classifica">Classifica</button><button class="${V.when === 'nascosti' ? 'on' : ''}" aria-pressed="${V.when === 'nascosti'}" data-act="when" data-v="nascosti">Non sul sito</button><button class="${V.when === 'annullati' ? 'on' : ''}" aria-pressed="${V.when === 'annullati'}" data-act="when" data-v="annullati">Annullati</button><button class="${V.when === 'archiviate' ? 'on' : ''}" aria-pressed="${V.when === 'archiviate'}" data-act="when" data-v="archiviate">Archiviate</button></div>
      ${V.when === 'classifica' ? '' : `<label class="search">${ic('search')}<input type="search" data-input="q" value="${esc(V.q)}" placeholder="Cerca destinazione o data" aria-label="Cerca viaggio"></label>`}
    </div>
    ${V.when === 'nascosti' ? '<p class="muted small">Le gite in programma che non si vedono sul sito. Quando una è pronta: aprila, «Sul sito», poi «Metti sul sito».</p>' : ''}
    ${V.when === 'classifica' ? `<div class="classifica">${classificaTab(ctx)}</div>` : V.when === 'annullati' ? annullatiTab(ctx) : V.when === 'archiviate' ? archiviateTab(ctx) : `<div class="rides">${body || empty(q ? 'Nessun viaggio trovato.' : V.when === 'nascosti' ? 'Tutte le gite in programma sono sul sito.' : V.when === 'next' ? 'Nessuna partenza in programma.' : 'Nessun viaggio negli ultimi 10 giorni.', V.when === 'past' ? 'I viaggi passano in archivio quando le quote sono tutte passate a Raffaele.' : '')}</div>`}
  </div>`;
}
export const title = 'Viaggi';
export const actions = {
  ...tripActions(() => null),
  nuovoViaggio() { tripForm(''); },
  ...classificaActions,
  when(el, ctx) { V.when = el.dataset.v; if (V.when === 'classifica') H.list = null; if (V.when === 'annullati') AN.list = null; if (V.when === 'archiviate') AR.list = null; ctx.render(); }
};
export const inputs = {
  q(el, ctx) { V.q = el.value; ctx.render({ keepFocus: el }); }
};
