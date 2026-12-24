/* NOTIFICHE: nuove prenotazioni dal sito, preventivi ricevuti e avvisi del gestionale (tabella «notifiche»),
   come la campanella e la pagina «Notifiche» della versione web. Si possono segnare come lette. */
import { S } from '../data.js';
import { get, patch } from '../api.js';
import { esc, whenIt, plural } from '../util.js';
import { ic, empty, toast } from '../ui.js';

let V0 = '';
export const N = { list: null, err: '', at: 0, f: 'tutte', busy: false };
export async function loadNotifiche(ctx, force = false) {
  if (N.busy || (!force && N.list && Date.now() - N.at < 60000)) return;
  N.busy = true; N.err = '';
  try { N.list = await get('notifiche', { select: 'id,titolo,messaggio,tipo,letto,created_at,riferimento', order: 'created_at.desc', limit: '400' }) || []; N.at = Date.now(); }
  catch (e) { N.err = e.message; }
  N.busy = false; if (ctx) ctx.render();
}
export const unread = () => (N.list || []).filter(x => !x.letto).length;
const kindOf = x => /prenotaz/i.test(x.titolo) ? 'bk' : /preventiv/i.test(x.titolo) ? 'qt' : /WARNING|ERROR/i.test(x.tipo) ? 'warn' : 'info';
const ICON = { bk: 'seat', qt: 'doc', warn: 'alert', info: 'clock' };

export function render(params, ctx) {
  if (params && params.f && V0 !== location.hash) { V0 = location.hash; if (['tutte', 'nuove'].includes(params.f)) N.f = params.f; }
  loadNotifiche(ctx);
  const head = `<a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>Notifiche</h1><p>Nuove prenotazioni, preventivi ricevuti e avvisi del gestionale</p></div>
    ${N.list && unread() ? `<button class="btn ghost" data-act="nAll">${ic('check')} Segna tutte come lette</button>` : ''}</header>`;
  if (N.err) return `<div class="page notif">${head}${empty('Notifiche non disponibili', N.err)}<button class="btn ghost" data-act="nReload">${ic('refresh')} Riprova</button></div>`;
  if (!N.list) return `<div class="page notif">${head}<div class="boot inline"><p>Carico le notifiche</p></div></div>`;
  const list = N.f === 'nuove' ? N.list.filter(x => !x.letto) : N.list;
  return `<div class="page notif">${head}
    <div class="filters" role="group" aria-label="Quali notifiche"><button class="${N.f === 'tutte' ? 'on' : ''}" aria-pressed="${N.f === 'tutte'}" data-act="nF" data-v="tutte">Tutte (${N.list.length})</button><button class="${N.f === 'nuove' ? 'on' : ''}" aria-pressed="${N.f === 'nuove'}" data-act="nF" data-v="nuove">Da leggere (${unread()})</button></div>
    ${list.length ? `<ul class="nt-list">${list.map(x => { const k = kindOf(x);
      return `<li class="${x.letto ? '' : 'new'}"><button class="nt" data-act="nOpen" data-id="${x.id}">
        <span class="nt-ic ${k}">${ic(ICON[k])}</span>
        <span class="nt-t"><b>${esc(x.titolo || 'Notifica')}</b><span>${esc(x.messaggio || '')}</span><small>${esc(whenIt(x.created_at))}${x.letto ? '' : ' · da leggere'}</small></span>
        ${ic('next', 'nt-go')}</button></li>`; }).join('')}</ul>` : empty(N.f === 'nuove' ? 'Hai letto tutto.' : 'Nessuna notifica.')}
    <p class="muted small">${plural(N.list.length, 'notifica', 'notifiche')} più recenti. Le nuove prenotazioni le trovi anche in Prenotazioni, «Ultime arrivate».</p>
  </div>`;
}
export const title = 'Notifiche';

async function markRead(ids) {
  if (!ids.length) return;
  try {
    for (let i = 0; i < ids.length; i += 80) await patch('notifiche', { id: 'in.(' + ids.slice(i, i + 80).join(',') + ')' }, { letto: true });
    N.list.forEach(x => { if (ids.includes(x.id)) x.letto = true; });
  } catch (e) { toast(e.message, true); }
}
export const actions = {
  nF(el, ctx) { N.f = el.dataset.v; ctx.render(); },
  nReload(el, ctx) { loadNotifiche(ctx, true); },
  async nAll(el, ctx) { el.disabled = true; await markRead(N.list.filter(x => !x.letto).map(x => x.id)); toast('Tutte lette'); ctx.render(); },
  async nOpen(el, ctx) {
    const x = (N.list || []).find(n => n.id === el.dataset.id); if (!x) return;
    if (!x.letto) markRead([x.id]).then(() => ctx.render());
    const k = kindOf(x), b = k === 'bk' && S.bookings.find(y => y.id === x.riferimento);
    if (b) return ctx.go('#/viaggio/' + b.viaggio_id + '?b=' + b.id);
    if (k === 'qt') return ctx.go('#/altro?tab=preventivi');
    if (k === 'bk') return toast('Prenotazione non più tra le partenze in programma.');
  }
};
