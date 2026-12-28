/* SOLDI, in tre schede:
   Cassa (i contanti che hai in mano, tua o di Raffaele, con spese, entrate, consegne e chiusura della sera),
   Da passare (le quote delle gite tra Nicola e Raffaele e i compensi di Nicola),
   Conti (pagamenti online, contabilità per anno, Excel per il commercialista, movimenti di ognuno, fornitori).
   I vecchi indirizzi (?tab=oggi, anno, quote, compensi) portano alla scheda giusta.
   I conti sono quelli del gestionale attuale (dg_cash_preview_v2 e dg_close_cash_day_v2):
   contanti dall'ultima chiusura, più incassi in contanti, meno spese, rimborsi e consegne. */
import { S, tripById, tripName, isCash, isRefund, signed } from '../data.js';
import { auth, rpc } from '../api.js';
import { esc, eur, num, r2, today, dateLong, dateShort, clock, titleCase, plural, cap } from '../util.js';
import { ic, empty, sheet, closeSheet, toast } from '../ui.js';
import { openReceipt } from '../pdf.js';
import { ACC, loadAcc, isAdmin, transferSheet, transferOk, spesaGenSheet, sgPick, spesaGenOk, entrataSheet, enPick, entrataOk, quoteTab, compTab, compNewSheet, compOk, compLinkSheet, compLinkOk, compPaySheet, compPayOk, annoTab, Y, pickYear, other, excelAnno } from '../conti.js';
import { sharedActions } from '../prenota.js';
import { PP, loadPP, ppCard, ppSync, ppConnect, ppSave, ppObbl, ppWallet, ppAttesta, ppTutte } from '../paypal.js';

const V = { counted: '', note: '', busy: false, tab: 'cassa', who: null, oc: null, ocLoading: false, ocErr: '', sum: null, sumAt: 0 };
const TABS = [['cassa', 'Cassa'], ['passare', 'Da passare'], ['conti', 'Conti']];
const TAB_OF = { oggi: 'cassa', quote: 'passare', compensi: 'passare', anno: 'conti' };
const tabOf = k => TAB_OF[k] || (TABS.some(t => t[0] === k) ? k : 'cassa');
const opOf = id => auth.operators.find(o => o.user_id === id);
const opName = (id, fallback) => { const o = opOf(id); return o ? titleCase(o.nome || o.username) : /paypal/i.test(fallback || '') ? 'PayPal (online)' : titleCase(fallback || 'Senza operatore'); };
/* la cassa che si sta guardando: la mia (S.cash) oppure, per l'amministratore, quella dell'altro operatore (V.oc) */
const viewOp = () => V.who && isAdmin() && auth.me && V.who !== auth.me.user_id ? opOf(V.who) || null : null;
const curCash = () => viewOp() ? V.oc : S.cash;
const cashNow = () => { const c = curCash(); return c && c.success && c.saldo_teorico != null ? num(c.saldo_teorico) : null; };
async function loadOther(ctx) {
  const o = viewOp(); if (!o || V.ocLoading) return;
  V.ocLoading = true; V.ocErr = '';
  try { V.oc = await rpc('dg_cash_preview_for', { p_user_id: o.user_id }); }
  catch (e) { V.oc = null; V.ocErr = /dg_cash_preview_for|function|schema cache/i.test(e.message) ? 'La cassa di ' + titleCase(o.nome || o.username) + ' sarà disponibile dopo l’aggiornamento del database.' : e.message; }
  V.ocLoading = false; if (ctx) ctx.render();
}
async function loadSum(ctx) {
  const o = isAdmin() ? other() : null; if (!o || Date.now() - V.sumAt < 60000) return;
  V.sumAt = Date.now();
  try { V.sum = await rpc('dg_cash_preview_for', { p_user_id: o.user_id }); } catch { V.sum = null; }
  if (ctx) ctx.render();
}
function whoSwitch() {
  const o = isAdmin() ? other() : null; if (!o) return '';
  const on = viewOp();
  const mine = S.cash && S.cash.success ? eur(S.cash.saldo_teorico) : '', theirs = V.sum && V.sum.success ? eur(V.sum.saldo_teorico) : '';
  return `<div class="seg who" role="group" aria-label="Di chi è la cassa"><button class="${on ? '' : 'on'}" aria-pressed="${!on}" data-act="who" data-v="">La mia cassa${mine ? `<small>${mine}</small>` : ''}</button><button class="${on ? 'on' : ''}" aria-pressed="${!!on}" data-act="who" data-v="${o.user_id}">Cassa di ${esc(titleCase(o.nome || o.username))}${theirs ? `<small>${theirs}</small>` : ''}</button></div>`;
}

function diffLine() {
  const theo = cashNow();
  if (V.counted === '' || theo == null) return '';
  const d = r2(num(V.counted) - theo);
  return Math.abs(d) < 0.01 ? `<span class="ok">${ic('check')} Tutto torna</span>` : `<span class="bad">Differenza ${d > 0 ? '+' : '−'} ${eur(Math.abs(d))}: scrivi il motivo nella nota</span>`;
}

function closing() {
  const vo = viewOp(), cc = curCash(), c = cc && cc.success ? cc : null, me = auth.me && auth.me.user_id, who = vo ? titleCase(vo.nome || vo.username) : '';
  const others = vo ? '' : auth.operators.filter(o => o.user_id !== me).map(o => { const x = S.closesToday.find(z => z.operatore_user_id === o.user_id);
    return `<li><span class="avatar small">${esc(titleCase(o.nome || o.username).charAt(0))}</span><span><b>${esc(titleCase(o.nome || o.username))}</b><small>${x ? `ha chiuso alle ${esc(clock(x.created_at))}, contati ${eur(x.contanti_contati)}` : 'non ha ancora chiuso la cassa'}</small></span>${x ? `<span class="chip ok">chiusa</span>` : ''}</li>`; }).join('');
  const done = c && c.today_closed;
  return `<section class="card close-card${done ? ' done' : ''}">
    <h3>Chiusura della sera${vo ? ' di ' + esc(who) : ''}</h3>
    ${done ? `<div class="closed-ok">${ic('check')}<div><b>${vo ? 'La cassa di ' + esc(who) + ' di oggi è chiusa' : 'La tua cassa di oggi è chiusa'}</b><small>Contati ${eur(c.today_counted)}${Math.abs(num(c.today_difference)) >= 0.01 ? `, differenza ${eur(c.today_difference)}` : ', tutto tornava'}${c.today_note ? '. Nota: ' + esc(c.today_note) : ''}</small></div></div>`
      : `<p class="muted">${vo ? 'Scrivi quanti contanti ha davvero ' + esc(who) + ': il gestionale li confronta con il conto della sua cassa. Resta scritto che l’hai chiusa tu.' : 'Conta i contanti che hai davvero e scrivi la cifra: il gestionale la confronta con il conto della cassa.'}</p>
      <label class="field">Contanti contati (€)<input data-input="counted" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(V.counted)}" placeholder="0,00"></label>
      <p class="diff" id="diffLine" aria-live="polite">${diffLine()}</p>
      <label class="field">Nota (serve solo se c'è differenza)<input data-input="note" value="${esc(V.note)}" autocomplete="off"></label>
      <button class="btn primary" data-act="chiudi"${c ? '' : ' disabled'}>${vo ? 'Chiudi la cassa di ' + esc(who) : 'Chiudi la cassa di oggi'}</button>`}
    ${others ? `<ul class="op-close">${others}</ul>` : ''}
  </section>`;
}

function cashHero() {
  const vo = viewOp(), cc = curCash(), c = cc && cc.success ? cc : null;
  const head = vo ? 'Contanti che dovrebbe avere ' + esc(titleCase(vo.nome || vo.username)) : 'Contanti che dovresti avere in mano';
  if (!c) return `<section class="cash-hero"><small>${head}</small><b class="cash-n">—</b><p>${vo ? (V.ocLoading ? 'Calcolo la cassa…' : esc(V.ocErr || 'Non riesco a calcolare la cassa.')) : 'Non riesco a calcolare la cassa. Tocca aggiorna in alto.'}</p></section>`;
  const line = (l, v, sign = '') => num(v) ? `<div><dt>${l}</dt><dd>${sign}${eur(v)}</dd></div>` : '';
  return `<section class="cash-hero">
    <small>${head}</small>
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
  if (params && params.tab && V.hash !== location.hash) { V.hash = location.hash; V.tab = tabOf(params.tab); }
  const o = other();
  let body;
  const vo = viewOp();
  if (vo && !V.oc && !V.ocLoading && !V.ocErr) loadOther(ctx);
  const vn = vo ? esc(titleCase(vo.nome || vo.username)) : '';
  if (V.tab === 'conti' && !PP.rows) loadPP(ctx);
  if (V.tab === 'cassa') loadSum(ctx);
  if (V.tab === 'cassa') body = `${whoSwitch()}${vo ? `<p class="for-note">${ic('swap')}<span>Stai guardando la cassa di <b>${vn}</b>: spese, entrate, consegne e chiusura le registri tu per conto suo, e resta scritto.</span></p>` : ''}<div class="soldi-grid">${cashHero()}${closing()}</div>
    <div class="cash-acts">${vo
      ? `<button class="btn ghost" data-act="transferFrom">${ic('swap')} ${vn} consegna contanti a te</button><button class="btn ghost" data-act="spesaFor">${ic('plus')} Spesa pagata da ${vn}</button><button class="btn ghost" data-act="entrataFor">${ic('plus')} Entrata di ${vn}</button>`
      : `${o ? `<button class="btn ghost" data-act="transfer">${ic('swap')} Consegna contanti a ${esc(titleCase(o.nome || o.username))}</button>` : ''}<button class="btn ghost" data-act="spesaGen">${ic('plus')} Nuova spesa</button><button class="btn ghost" data-act="entrata">${ic('plus')} Nuova entrata</button>`}</div>
    ${incassi()}`;
  else if (ACC.error) body = `${empty('Conti non disponibili', ACC.error)}<button class="btn ghost" data-act="accReload">${ic('refresh')} Riprova</button>`;
  else if (!ACC.data) { loadAcc(ctx); body = '<div class="boot inline"><p>Carico i conti</p></div>'; }
  else body = V.tab === 'conti' ? contiBody() : `<p class="tab-intro">Le quote delle gite che uno dei due deve passare all’altro, gita per gita, e i compensi di Nicola. I contanti in mano sono nella scheda «Cassa».</p>${quoteTab()}<h2 class="sec">Compensi di Nicola</h2>${compTab()}`;
  return `<div class="page soldi">
    <header class="page-head"><h1>Soldi</h1><p>${esc(cap(dateLong(today())))}</p></header>
    <nav class="tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" aria-selected="${V.tab === k}" class="${V.tab === k ? 'on' : ''}" data-act="sTab" data-v="${k}">${l}</button>`).join('')}</nav>
    <div class="tab-body">${body}</div>
  </div>`;
}
export const title = 'Soldi';
/* CONTI: pagamenti online, i registri di ognuno e la contabilità dell'anno */
function contiBody() {
  const L = [['#/contabilita?chi=nicola', 'Contabilità Nicola', 'Movimenti, saldo, PDF e CSV'], ['#/contabilita?chi=raffaele', 'Contabilità Raffaele', 'Movimenti, saldo, PDF e CSV'], ['#/pagamenti', 'Tutti i pagamenti', 'Acconti, saldi e rimborsi con la ricevuta'], ['#/fornitori', 'Fornitori e costi', 'Costi di ogni gita, previsti e pagati']];
  return `${ppCard()}<ul class="link-grid">${L.map(([h, l, w]) => `<li><a href="${h}"><b>${l}</b><small>${w}</small>${ic('next', 'go')}</a></li>`).join('')}</ul><h2 class="sec">Contabilità dell’anno</h2>${annoTab()}`;
}

export const inputs = {
  counted(el) { V.counted = el.value; const d = document.getElementById('diffLine'); if (d) d.innerHTML = diffLine(); },
  note(el) { V.note = el.value; }
};
export const actions = {
  ...sharedActions,
  sTab(el, ctx) { V.tab = tabOf(el.dataset.v); if (V.tab !== 'cassa') loadAcc(null, true).then(() => ctx.render()); ctx.go('#/soldi?tab=' + V.tab, { replace: true }); },
  accReload(el, ctx) { loadAcc(ctx, true); },
  ppSync(el, ctx) { return ppSync(el, ctx); },
  ppConnect() { return ppConnect(); },
  ppSave(el, ctx) { return ppSave(el, ctx); },
  ppObbl(el, ctx) { return ppObbl(el, ctx); },
  ppWallet(el) { return ppWallet(el); }, ppAttesta(el) { return ppAttesta(el); }, ppTutte(el, ctx) { return ppTutte(el, ctx); },
  who(el, ctx) { V.who = el.dataset.v || null; V.oc = null; V.sumAt = 0; V.ocErr = ''; V.counted = ''; V.note = ''; ctx.render(); },
  transferFrom() { const vo = viewOp(); if (vo) transferSheet(vo.user_id); },
  spesaFor() { const vo = viewOp(); if (vo) spesaGenSheet(vo.user_id); },
  entrataFor() { const vo = viewOp(); if (vo) entrataSheet(vo.user_id); },
  transfer() { transferSheet(); }, trOk(el, ctx) { V.oc = null; V.sumAt = 0; return transferOk(el, ctx); },
  entrata() { entrataSheet(); }, enCat(el) { return enPick(el, 'cat'); }, enMet(el) { return enPick(el, 'met'); }, enOk(el, ctx) { V.oc = null; V.sumAt = 0; return entrataOk(el, ctx); },
  spesaGen() { spesaGenSheet(); }, sgCat(el) { return sgPick(el, 'cat'); }, sgMet(el) { return sgPick(el, 'met'); }, sgOk(el, ctx) { V.oc = null; V.sumAt = 0; return spesaGenOk(el, ctx); },
  compNew() { compNewSheet(); }, compOk(el, ctx) { return compOk(el, ctx); }, compLink(el) { return compLinkSheet(el.dataset.id); }, compLinkOk(el, ctx) { return compLinkOk(el, ctx); }, compPay(el) { return compPaySheet(el.dataset.id); }, compPayOk(el, ctx) { return compPayOk(el, ctx); },
  qAnno(el, ctx) { pickYear(el.dataset.v); ctx.render(); },
  annoY(el, ctx) { Y.year = el.dataset.v; ctx.render(); }, annoM(el, ctx) { Y.mode = el.dataset.v; ctx.render(); },
  ricevuta(el) { return openReceipt(el.dataset.id); },
  excel(el) { return excelAnno(el); },
  chiudi() {
    if (V.counted === '' || !(num(V.counted) >= 0)) return toast('Scrivi quanti contanti hai contato.', true);
    const counted = r2(num(V.counted)), theo = cashNow(), d = theo == null ? 0 : r2(counted - theo);
    if (Math.abs(d) >= 0.01 && V.note.trim().length < 3) return toast(`C'è una differenza di ${eur(d)}: scrivi il motivo nella nota.`, true);
    const vo = viewOp(), vn = vo ? esc(titleCase(vo.nome || vo.username)) : '';
    sheet(`<p class="big-q">Contati <b>${eur(counted)}</b>${theo != null ? `, il gestionale si aspetta <b>${eur(theo)}</b>` : ''}.</p>
      <p>${Math.abs(d) >= 0.01 ? `Differenza di <b>${eur(d)}</b>, con la nota: «${esc(V.note.trim())}».` : 'Tutto torna.'}</p>
      <p class="muted">Dopo la chiusura la cassa ${vo ? 'di ' + vn + ' ' : ''}di domani riparte da ${eur(counted)}.${vo ? ' Resta scritto che l’hai chiusa tu per conto di ' + vn + '.' : ''}</p>
      <button class="btn primary" data-act="chiudiOk">Sì, chiudi la cassa</button><button class="btn ghost" data-act="closeSheet">Annulla</button>`, { title: vo ? 'Chiudere la cassa di ' + vn + '?' : 'Chiudere la cassa di oggi?' });
  },
  async chiudiOk(el, ctx) {
    if (V.busy) return; V.busy = true; el.disabled = true; el.textContent = 'Chiudo…';
    try {
      const vo = viewOp();
      if (vo) await rpc('dg_close_cash_day_for', { p_user_id: vo.user_id, p_counted: r2(num(V.counted)), p_note: V.note.trim() || null });
      else await rpc('dg_close_cash_day_v2', { p_counted: r2(num(V.counted)), p_note: V.note.trim() || null, p_date: today() });
      V.oc = null; V.sumAt = 0;
      closeSheet(); toast('Cassa di oggi chiusa'); V.counted = ''; V.note = '';
      await ctx.refresh();
    } catch (e) { toast(e.message, true); el.disabled = false; el.textContent = 'Sì, chiudi la cassa'; }
    V.busy = false;
  }
};
