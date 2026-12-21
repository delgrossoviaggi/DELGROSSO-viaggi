/* SOLDI: la cassa di oggi, chi ha incassato cosa, la chiusura della sera.
   I conti sono quelli del gestionale attuale (dg_cash_preview_v2 e dg_close_cash_day_v2):
   contanti dall'ultima chiusura, più incassi in contanti, meno spese, rimborsi e consegne. */
import { S, tripById, tripName, isCash, isRefund, signed } from '../data.js';
import { auth, rpc } from '../api.js';
import { esc, eur, num, r2, today, dateLong, dateShort, clock, titleCase, plural, cap } from '../util.js';
import { ic, empty, sheet, closeSheet, toast } from '../ui.js';
import { openReceipt } from '../pdf.js';
import { ACC, loadAcc, transferSheet, transferOk, spesaGenSheet, sgPick, spesaGenOk, entrataSheet, enPick, entrataOk, quoteTab, compTab, compNewSheet, compOk, compLinkSheet, compLinkOk, compPaySheet, compPayOk, annoTab, Y, other, excelAnno } from '../conti.js';
import { sharedActions } from '../prenota.js';

const V = { counted: '', note: '', busy: false, tab: 'oggi' };
const TABS = [['oggi', 'Oggi'], ['anno', 'Contabilità'], ['quote', 'Quote'], ['compensi', 'Compensi']];
const opOf = id => auth.operators.find(o => o.user_id === id);
const opName = (id, fallback) => { const o = opOf(id); return o ? titleCase(o.nome || o.username) : titleCase(fallback || 'Senza operatore'); };
const cashNow = () => S.cash && S.cash.success && S.cash.saldo_teorico != null ? num(S.cash.saldo_teorico) : null;

function diffLine() {
  const theo = cashNow();
  if (V.counted === '' || theo == null) return '';
  const d = r2(num(V.counted) - theo);
  return Math.abs(d) < 0.01 ? `<span class="ok">${ic('check')} Tutto torna</span>` : `<span class="bad">Differenza ${d > 0 ? '+' : '−'} ${eur(Math.abs(d))}: scrivi il motivo nella nota</span>`;
}

function closing() {
  const c = S.cash && S.cash.success ? S.cash : null, me = auth.me && auth.me.user_id;
  const others = auth.operators.filter(o => o.user_id !== me).map(o => { const x = S.closesToday.find(z => z.operatore_user_id === o.user_id);
    return `<li><span class="avatar small">${esc(titleCase(o.nome || o.username).charAt(0))}</span><span><b>${esc(titleCase(o.nome || o.username))}</b><small>${x ? `ha chiuso alle ${esc(clock(x.created_at))}, contati ${eur(x.contanti_contati)}` : 'non ha ancora chiuso la cassa'}</small></span>${x ? `<span class="chip ok">chiusa</span>` : ''}</li>`; }).join('');
  const done = c && c.today_closed;
  return `<section class="card close-card${done ? ' done' : ''}">
    <h3>Chiusura della sera</h3>
    ${done ? `<div class="closed-ok">${ic('check')}<div><b>La tua cassa di oggi è chiusa</b><small>Contati ${eur(c.today_counted)}${Math.abs(num(c.today_difference)) >= 0.01 ? `, differenza ${eur(c.today_difference)}` : ', tutto tornava'}${c.today_note ? '. Nota: ' + esc(c.today_note) : ''}</small></div></div>`
      : `<p class="muted">Conta i contanti che hai davvero e scrivi la cifra: il gestionale la confronta con il conto della cassa.</p>
      <label class="field">Contanti contati (€)<input data-input="counted" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(V.counted)}" placeholder="0,00"></label>
      <p class="diff" id="diffLine" aria-live="polite">${diffLine()}</p>
      <label class="field">Nota (serve solo se c'è differenza)<input data-input="note" value="${esc(V.note)}" autocomplete="off"></label>
      <button class="btn primary" data-act="chiudi"${c ? '' : ' disabled'}>Chiudi la cassa di oggi</button>`}
    ${others ? `<ul class="op-close">${others}</ul>` : ''}
  </section>`;
}

function cashHero() {
  const c = S.cash && S.cash.success ? S.cash : null;
  if (!c) return `<section class="cash-hero"><small>Contanti che dovresti avere in mano</small><b class="cash-n">—</b><p>Non riesco a calcolare la cassa. Tocca aggiorna in alto.</p></section>`;
  const line = (l, v, sign = '') => num(v) ? `<div><dt>${l}</dt><dd>${sign}${eur(v)}</dd></div>` : '';
  return `<section class="cash-hero">
    <small>Contanti che dovresti avere in mano</small>
    <b class="cash-n">${eur(c.saldo_teorico)}</b>
    <dl class="cash-lines">
      <div><dt>Dall'ultima chiusura${c.previous_date ? ' del ' + esc(dateShort(c.previous_date)) : ''}</dt><dd>${eur(c.saldo_iniziale)}</dd></div>
      <div><dt>Acconti e saldi in contanti</dt><dd>+ ${eur(num(c.incassi_viaggi) + num(c.incassi_noleggi))}</dd></div>
      ${line('Altre entrate', c.entrate_manual, '+ ')}${line('Spese pagate', c.uscite_manual, '− ')}
      ${line('Rimborsi', num(c.rimborsi_viaggi) + num(c.rimborsi_noleggi), '− ')}
      ${line('Contanti ricevuti', c.trasferimenti_entrata, '+ ')}${line('Contanti consegnati', c.trasferimenti_uscita, '− ')}
    </dl>
  </section>`;
}

function incassi() {
  const pays = S.paysToday, me = auth.me && auth.me.user_id;
  if (!pays.length) return `<section class="card"><h3>Incassati oggi</h3>${empty('Nessun incasso oggi', 'Gli acconti e i saldi registrati oggi compaiono qui, con la ricevuta PDF pronta da mandare.')}</section>`;
  const groups = new Map();
  for (const p of pays) { const k = p.incassato_da_user_id || 'x:' + (p.incassato_da || ''); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(p); }
  const list = [...groups].sort(([a], [b]) => (b === me) - (a === me));
  const all = r2(pays.reduce((a, p) => a + signed(p), 0));
  return `<section class="card">
    <div class="sec-row"><h3>Incassati oggi</h3><span class="total-chip">${eur(all)} in tutto</span></div>
    ${list.map(([k, ps]) => { const tot = r2(ps.reduce((a, p) => a + signed(p), 0)), cash = r2(ps.filter(isCash).reduce((a, p) => a + signed(p), 0)), name = opName(k.startsWith('x:') ? '' : k, ps[0].incassato_da);
      return `<div class="op-block">
        <header><span class="avatar">${esc(name.charAt(0))}</span><div><b>${esc(name)}${k === me ? ' (tu)' : ''}</b><small>${plural(ps.length, 'pagamento', 'pagamenti')}</small></div><div class="op-tot"><b>${eur(tot)}</b><small>in contanti ${eur(cash)}</small></div></header>
        <ul class="pay-list">${ps.map(p => { const t = tripById(p.viaggio_id);
          return `<li><span class="pay-time">${esc(clock(p.created_at))}</span><div class="pay-who"><b>${esc(titleCase(p.cliente || 'Cliente'))}</b><small>${esc(p.tipo || 'Pagamento')}${t ? ', ' + esc(tripName(t)) + ' ' + esc(dateShort(t.data_partenza)) : p.viaggio ? ', ' + esc(p.viaggio) : ''}, ${esc(String(p.metodo || p.metodo_pagamento || 'metodo non indicato').toLowerCase())}</small></div>
            <b class="pay-amt${isRefund(p) ? ' neg' : ''}">${eur(signed(p))}</b>
            <button class="btn ghost small" data-act="ricevuta" data-id="${p.id}" aria-label="Ricevuta PDF di ${esc(titleCase(p.cliente || 'cliente'))}">${ic('doc')}<span class="lbl">Ricevuta</span></button></li>`; }).join('')}</ul>
      </div>`; }).join('')}
  </section>`;
}

export function render(params, ctx) {
  if (params && params.tab && TABS.some(t => t[0] === params.tab) && V.hash !== location.hash) { V.hash = location.hash; V.tab = params.tab; }
  const o = other();
  let body;
  if (V.tab === 'oggi') body = `<div class="soldi-grid">${cashHero()}${closing()}</div>
    <div class="cash-acts">${o ? `<button class="btn ghost" data-act="transfer">${ic('swap')} Consegna contanti a ${esc(titleCase(o.nome || o.username))}</button>` : ''}<button class="btn ghost" data-act="spesaGen">${ic('plus')} Nuova spesa</button><button class="btn ghost" data-act="entrata">${ic('plus')} Nuova entrata</button></div>
    ${incassi()}`;
  else if (ACC.error) body = `${empty('Conti non disponibili', ACC.error)}<button class="btn ghost" data-act="accReload">${ic('refresh')} Riprova</button>`;
  else if (!ACC.data) { loadAcc(ctx); body = '<div class="boot inline"><p>Carico i conti</p></div>'; }
  else body = V.tab === 'anno' ? annoTab() : V.tab === 'quote' ? quoteTab() : compTab();
  return `<div class="page soldi">
    <header class="page-head"><h1>Soldi</h1><p>${esc(cap(dateLong(today())))}</p></header>
    <nav class="tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" aria-selected="${V.tab === k}" class="${V.tab === k ? 'on' : ''}" data-act="sTab" data-v="${k}">${l}</button>`).join('')}</nav>
    <div class="tab-body">${body}</div>
  </div>`;
}
export const title = 'Soldi';

export const inputs = {
  counted(el) { V.counted = el.value; const d = document.getElementById('diffLine'); if (d) d.innerHTML = diffLine(); },
  note(el) { V.note = el.value; }
};
export const actions = {
  ...sharedActions,
  sTab(el, ctx) { V.tab = el.dataset.v; if (V.tab !== 'oggi') loadAcc(null, true).then(() => ctx.render()); ctx.go('#/soldi?tab=' + V.tab, { replace: true }); },
  accReload(el, ctx) { loadAcc(ctx, true); },
  transfer() { transferSheet(); }, trOk(el, ctx) { transferOk(el, ctx); },
  entrata() { entrataSheet(); }, enCat(el) { enPick(el, 'cat'); }, enMet(el) { enPick(el, 'met'); }, enOk(el, ctx) { entrataOk(el, ctx); },
  spesaGen() { spesaGenSheet(); }, sgCat(el) { sgPick(el, 'cat'); }, sgMet(el) { sgPick(el, 'met'); }, sgOk(el, ctx) { spesaGenOk(el, ctx); },
  compNew() { compNewSheet(); }, compOk(el, ctx) { compOk(el, ctx); }, compLink(el) { compLinkSheet(el.dataset.id); }, compLinkOk(el, ctx) { compLinkOk(el, ctx); }, compPay(el) { compPaySheet(el.dataset.id); }, compPayOk(el, ctx) { compPayOk(el, ctx); },
  annoY(el, ctx) { Y.year = el.dataset.v; ctx.render(); }, annoM(el, ctx) { Y.mode = el.dataset.v; ctx.render(); },
  ricevuta(el) { openReceipt(el.dataset.id); },
  excel(el) { excelAnno(el); },
  chiudi() {
    if (V.counted === '' || !(num(V.counted) >= 0)) return toast('Scrivi quanti contanti hai contato.', true);
    const counted = r2(num(V.counted)), theo = cashNow(), d = theo == null ? 0 : r2(counted - theo);
    if (Math.abs(d) >= 0.01 && V.note.trim().length < 3) return toast(`C'è una differenza di ${eur(d)}: scrivi il motivo nella nota.`, true);
    sheet(`<p class="big-q">Contati <b>${eur(counted)}</b>${theo != null ? `, il gestionale si aspetta <b>${eur(theo)}</b>` : ''}.</p>
      <p>${Math.abs(d) >= 0.01 ? `Differenza di <b>${eur(d)}</b>, con la nota: «${esc(V.note.trim())}».` : 'Tutto torna.'}</p>
      <p class="muted">Dopo la chiusura la cassa di domani riparte da ${eur(counted)}.</p>
      <button class="btn primary" data-act="chiudiOk">Sì, chiudi la cassa</button><button class="btn ghost" data-act="closeSheet">Annulla</button>`, { title: 'Chiudere la cassa di oggi?' });
  },
  async chiudiOk(el, ctx) {
    if (V.busy) return; V.busy = true; el.disabled = true; el.textContent = 'Chiudo…';
    try {
      await rpc('dg_close_cash_day_v2', { p_counted: r2(num(V.counted)), p_note: V.note.trim() || null, p_date: today() });
      closeSheet(); toast('Cassa di oggi chiusa'); V.counted = ''; V.note = '';
      await ctx.refresh();
    } catch (e) { toast(e.message, true); el.disabled = false; el.textContent = 'Sì, chiudi la cassa'; }
    V.busy = false;
  }
};
