/* PAGAMENTI: tutti gli acconti, i saldi e i rimborsi registrati, con la ricevuta PDF di ognuno.
   Come «Pagamenti» e «Ricevute e documenti» della versione web. I dati sono quelli della Contabilità. */
import { tripById, tripName } from '../data.js';
import { auth } from '../api.js';
import { esc, eur, num, r2, fold, today, addDays, dayOf, whenIt, titleCase, plural } from '../util.js';
import { ic, empty } from '../ui.js';
import { ACC, loadAcc } from '../conti.js';
import { sharedActions } from '../prenota.js';

const PERIODS = [['oggi', 'Oggi'], ['7', 'Ultimi 7 giorni'], ['30', 'Ultimi 30 giorni'], ['tutti', 'Tutti']];
const V = { q: '', p: '30', more: 0 };
const PAGE = 150;
let fresh = 0; /* i pagamenti si ricaricano quando si apre la pagina, se sono di più di un minuto fa */
const isRef = p => /rimbors/i.test(String(p.tipo || ''));
const val = p => isRef(p) ? -Math.abs(num(p.importo)) : Math.abs(num(p.importo));
const day = p => String(p.data_pagamento || dayOf(p.created_at) || '').slice(0, 10);
const opName = (id, fb) => { const o = auth.operators.find(x => x.user_id === id); return titleCase(o ? (o.nome || o.username) : (fb || '')); };
const tripOf = id => (ACC.data && ACC.data.trips.find(t => t.id === id)) || tripById(id);
const metodo = p => titleCase(String((p.metodo && String(p.metodo).trim()) || p.metodo_pagamento || ''));

function list() {
  const A = ACC.data, t0 = today();
  const from = V.p === 'oggi' ? t0 : V.p === 'tutti' ? '' : addDays(t0, -Number(V.p) + 1);
  const pays = A.pays.map(p => ({ ...p, kind: 'gita', t: tripOf(p.viaggio_id) }));
  const rent = A.rent.map(p => ({ ...p, kind: 'noleggio' }));
  let xs = [...pays, ...rent].filter(p => !from || day(p) >= from);
  const q = fold(V.q.trim());
  if (q) xs = xs.filter(p => fold([p.cliente, p.receipt_number, p.kind === 'gita' && p.t ? tripName(p.t) : 'noleggio', p.tipo, metodo(p), opName(p.incassato_da_user_id, p.incassato_da), String(num(p.importo)).replace('.', ',')].join(' ')).includes(q));
  return xs.sort((a, b) => String(b.created_at || b.data_pagamento).localeCompare(String(a.created_at || a.data_pagamento)));
}

function row(p) {
  const v = val(p), t = p.t;
  return `<li class="yl-row">
    <span class="yl-who"><b>${esc(titleCase(p.cliente || (p.kind === 'noleggio' ? 'Noleggio' : 'Cliente')))}</b>
      <small>${p.kind === 'gita' ? (t ? `<a href="#/viaggio/${t.id}?tab=conti">${esc(tripName(t))}</a>` : 'Gita') : 'Noleggio'}${p.receipt_number ? ', ricevuta n. ' + esc(p.receipt_number) : ''}</small>
      <small>${esc(whenIt(p.created_at || p.data_pagamento))}${metodo(p) ? ', ' + esc(metodo(p)) : ''}${opName(p.incassato_da_user_id, p.incassato_da) ? ', incassato da ' + esc(opName(p.incassato_da_user_id, p.incassato_da)) : ''}</small></span>
    <span class="yl-amt"><b class="${v < 0 ? 'neg' : ''}">${v < 0 ? '− ' : ''}${eur(Math.abs(v))}</b><small>${esc(titleCase(p.tipo || ''))}</small></span>
    ${p.kind === 'gita' ? `<button class="btn ghost small" data-act="ricevuta" data-id="${p.id}">${ic('doc')} Ricevuta</button>` : '<span></span>'}
  </li>`;
}

export function render(params, ctx) {
  const head = `<a class="back-menu" href="#/soldi?tab=conti">${ic('back')} Soldi</a><header class="page-head"><div><h1>Pagamenti</h1><p>Acconti, saldi e rimborsi, con la ricevuta di ognuno</p></div>
    <a class="btn primary" href="#/prenotazioni?f=dapagare">${ic('plus')} Registra acconto / saldo</a></header>`;
  if (ACC.error) return `<div class="page pagamenti">${head}${empty('Pagamenti non disponibili', ACC.error)}<button class="btn ghost" data-act="accReload">${ic('refresh')} Riprova</button></div>`;
  if (!ACC.data) { fresh = Date.now(); loadAcc(ctx); return `<div class="page pagamenti">${head}<div class="boot inline"><p>Carico i pagamenti</p></div></div>`; }
  if (!ACC.loading && Date.now() - fresh > 60000) { fresh = Date.now(); loadAcc(ctx, true); }
  const xs = list(), shown = xs.slice(0, PAGE + V.more), tot = r2(xs.reduce((a, p) => a + val(p), 0));
  return `<div class="page pagamenti">${head}
    <div class="toolbar"><label class="search">${ic('search')}<input type="search" data-input="yq" value="${esc(V.q)}" placeholder="Cliente, numero di ricevuta, gita" aria-label="Cerca un pagamento"></label></div>
    <div class="filters" role="group" aria-label="Periodo">${PERIODS.map(([k, l]) => `<button class="${V.p === k ? 'on' : ''}" aria-pressed="${V.p === k}" data-act="yP" data-v="${k}">${esc(l)}</button>`).join('')}</div>
    <p class="muted small">${plural(xs.length, 'pagamento', 'pagamenti')}, in tutto <b>${eur(tot)}</b></p>
    ${shown.length ? `<ul class="yl-list">${shown.map(row).join('')}</ul>` : empty(V.q ? 'Nessun pagamento trovato.' : 'Nessun pagamento in questo periodo.')}
    ${xs.length > shown.length ? `<button class="btn ghost" data-act="yMore">Mostra altri ${Math.min(PAGE, xs.length - shown.length)}</button>` : ''}
  </div>`;
}
export const title = 'Pagamenti';

export const actions = {
  ...sharedActions,
  yP(el, ctx) { V.p = el.dataset.v; V.more = 0; ctx.render(); },
  yMore(el, ctx) { V.more += PAGE; ctx.render(); },
  accReload(el, ctx) { loadAcc(ctx, true); }
};
export const inputs = {
  yq(el, ctx) { V.q = el.value; V.more = 0; ctx.render(); }
};
