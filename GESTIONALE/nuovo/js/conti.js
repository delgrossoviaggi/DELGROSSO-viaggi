/* SOLDI, il resto: consegne di contanti, spese generali, quote per gita, compensi di Nicola,
   contabilità per anno. Stesse tabelle e funzioni del gestionale attuale:
   dg_transfer_cash, economia_movimenti, dg_quote_transfers_v61, dg_compensi_nicola(_liquidazioni). */
import { S, tripById, myName } from './data.js';
import { get, getAll, post, rpc, auth } from './api.js';
import { esc, eur, num, r2, today, dateShort, titleCase, plural } from './util.js';
import { ic, sheet, closeSheet, toast, empty } from './ui.js';
import { isCompenso } from './gita.js';
import '../../quote-nette.js';

export const ACC = { data: null, loading: false, error: '' };
const CAT = ['Parcheggio', 'Pedaggi', 'Pranzo', 'Carburante', 'Compenso autista', 'Compenso collaboratore', 'Hotel', 'Ingressi e guide', 'Manutenzione', 'Ufficio', 'Altro'];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const isRef = p => /rimbors/i.test(String(p.tipo || ''));
const val = p => isRef(p) ? -Math.abs(num(p.importo)) : Math.abs(num(p.importo));
const okPay = p => !/annull|storn|bozza/i.test(String(p.stato || ''));
const auto = e => /^(automatico|migrazione)/i.test(String(e.origine || '')) || !!e.pagamento_id;
const nicola = () => auth.operators.find(o => /^nicola$/i.test(o.username || ''));
const raffaele = () => auth.operators.find(o => /^raffaele$/i.test(o.username || ''));
const opN = id => { const o = auth.operators.find(x => x.user_id === id); return o ? titleCase(o.nome || o.username) : '—'; };
export const other = () => auth.operators.find(o => auth.me && o.user_id !== auth.me.user_id && /^(nicola|raffaele)$/i.test(o.username || ''));

export async function loadAcc(ctx, force = false) {
  if (ACC.loading || (ACC.data && !force)) return;
  ACC.loading = true; ACC.error = '';
  try {
    const [pays, rent, tr, eco, comp, liq, trips, qt] = await Promise.all([
      getAll('pagamenti', { select: 'id,prenotazione_id,viaggio_id,cliente,importo,tipo,stato,metodo,metodo_pagamento,data_pagamento,created_at,incassato_da_user_id,incassato_da,receipt_number' }),
      getAll('noleggi_bus_pagamenti', { select: 'id,noleggio_id,importo,tipo,metodo,data_pagamento,created_at,incassato_da_user_id,incassato_da,receipt_number,note' }),
      getAll('cassa_trasferimenti', { select: 'id,da_operatore_user_id,a_operatore_user_id,importo,stato,data_trasferimento,note,created_at' }),
      getAll('economia_movimenti', { select: 'id,tipo,categoria,descrizione,importo,data_movimento,metodo,viaggio_id,origine,pagamento_id,operatore_user_id,operatore,created_at,note' }),
      get('dg_compensi_nicola', { select: 'id,data_compenso,viaggio_id,descrizione,importo_compenso,note', order: 'data_compenso.desc' }),
      get('dg_compensi_nicola_liquidazioni', { select: 'id,compenso_id,trasferimento_id,importo' }),
      get('viaggi', { select: 'id,titolo,destinazione,data_partenza,bis_numero,bis_parent_id,stato', limit: '3000' }),
      getAll('dg_quote_transfers_v61', { select: 'id,tipo_origine,pagamento_id,da_operatore_user_id,a_operatore_user_id,importo,created_at' })
    ]);
    ACC.data = { pays: (pays || []).filter(okPay), rent: rent || [], tr: (tr || []).filter(t => !t.stato || /conferm/i.test(t.stato)).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))), eco: eco || [], comp: comp || [], liq: liq || [], trips: trips || [], qt: qt || [] };
  } catch (e) { ACC.error = e.message; }
  ACC.loading = false; if (ctx) ctx.render();
}
const tripOf = id => (ACC.data && ACC.data.trips.find(t => t.id === id)) || tripById(id);
const tname = t => t ? titleCase(String(t.titolo || t.destinazione || 'Gita').replace(/\s*[-–—]?\s*\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}.*$/, '').replace(/\s*[—-]\s*BIS.*$/i, '')) : 'Gita';

/* ---------- consegna contanti e spesa generale ---------- */
/* «per conto di»: solo l'amministratore registra spese, entrate e consegne della cassa di un altro operatore
   (il gestionale lo usa Nicola anche per la cassa di Raffaele). Resta scritto chi l'ha registrato. */
export const isAdmin = () => !!(auth.me && auth.me.ruolo === 'admin');
const forOp = id => (id && isAdmin() && auth.me && id !== auth.me.user_id) ? auth.operators.find(o => o.user_id === id) || null : null;
const nm = o => titleCase(o.nome || o.username);
const forNote = o => 'Registrata da ' + nm(auth.me) + ' per conto di ' + nm(o) + ' (nuovo gestionale)';
const TR = { from: null };
export function transferSheet(fromId) {
  const from = forOp(fromId), to = from ? auth.me : other();
  if (!to) return toast('Serve l’altro operatore attivo.', true);
  TR.from = from ? from.user_id : null;
  sheet(`<label class="field">${from ? `Contanti che ${esc(nm(from))} ha consegnato a te` : `Contanti consegnati a ${esc(nm(to))}`} (€)<input id="trImp" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0,00"></label>
    <label class="field">Nota (facoltativa)<input id="trNote" placeholder="es. saldi Napoli 8/12" autocomplete="off"></label>
    <p class="muted small">${from ? `Esce dai contanti di ${esc(nm(from))} ed entra nei tuoi. Resta scritto che l’hai registrata tu per conto di ${esc(nm(from))}.` : `Esce dai tuoi contanti ed entra in quelli di ${esc(nm(to))}.`}</p>
    <button class="btn primary" data-act="trOk">Registra la consegna</button>`, { title: from ? 'Consegna da ' + nm(from) : 'Consegna contanti' });
}
export async function transferOk(el, ctx) {
  const from = forOp(TR.from), to = from ? auth.me : other(), imp = r2(num((document.getElementById('trImp') || {}).value)), note = ((document.getElementById('trNote') || {}).value || '').trim();
  if (!to) return; if (!(imp > 0)) return toast(from ? 'Scrivi quanto ti ha consegnato.' : 'Scrivi quanto hai consegnato.', true);
  el.disabled = true; el.textContent = 'Registro…';
  try {
    if (from) await rpc('dg_transfer_cash_for', { p_from_user_id: from.user_id, p_to_user_id: to.user_id, p_amount: imp, p_note: note || 'Consegna contanti (nuovo gestionale)' });
    else await rpc('dg_transfer_cash', { p_to_user_id: to.user_id, p_amount: imp, p_note: note || 'Consegna contanti (nuovo gestionale)' });
    closeSheet(); toast('Consegna registrata: ' + eur(imp)); ACC.data = null; ctx.refresh();
  } catch (e) { el.disabled = false; el.textContent = 'Riprova'; toast(e.message, true); }
}
const SP = { cat: 'Parcheggio', met: 'Contanti', for: null };
const tripOpt = t => `<option value="${t.id}">${esc(dateShort(t.data_partenza))}, ${esc(tname(t))}${num(t.bis_numero) > 1 ? ' bus ' + num(t.bis_numero) : ''}</option>`;
/* gite per la spesa: quelle caricate più quelle degli ultimi 60 giorni (anche archiviate), dalla più vicina a oggi */
async function fillTrips(selId) {
  const from = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
  let rec = []; try { rec = await get('viaggi', { select: 'id,titolo,destinazione,data_partenza,bis_numero,bis_parent_id', data_partenza: 'gte.' + from, order: 'data_partenza.asc', limit: '200' }); } catch {}
  const sel = document.getElementById(selId); if (!sel || !rec || !rec.length) return;
  const all = new Map(); for (const t of [...S.trips, ...rec]) if (t && t.id && t.data_partenza >= from) all.set(t.id, t);
  const d0 = today(), list = [...all.values()].sort((a, b) => Math.abs(Date.parse(a.data_partenza) - Date.parse(d0)) - Math.abs(Date.parse(b.data_partenza) - Date.parse(d0)) || String(a.data_partenza).localeCompare(String(b.data_partenza)) || num(a.bis_numero) - num(b.bis_numero)).slice(0, 60);
  const keep = sel.value; sel.innerHTML = '<option value="">Nessuna</option>' + list.map(tripOpt).join(''); sel.value = keep;
}
export function spesaGenSheet(forId) {
  const o = forOp(forId); SP.for = o ? o.user_id : null;
  const near = S.trips.filter(t => t.data_partenza >= today().slice(0, 8) + '01' || true).slice(0, 40);
  setTimeout(() => fillTrips('sgTrip'), 0);
  sheet(`${o ? `<p class="for-note">${ic('swap')}<span>Spesa pagata da <b>${esc(nm(o))}</b>: esce dai suoi contanti. Resta scritto che l’hai registrata tu.</span></p>` : ''}<div class="chips">${CAT.map(c => `<button class="chip pick ${SP.cat === c ? 'on' : ''}" data-act="sgCat" data-v="${esc(c)}" aria-pressed="${SP.cat === c}">${esc(c)}</button>`).join('')}</div>
    <label class="field">Importo (€)<input id="sgImp" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0,00"></label>
    <div class="seg met">${['Contanti', 'Carta', 'POS', 'Bonifico'].map(m => `<button class="${SP.met === m ? 'on' : ''}" data-act="sgMet" data-v="${m}" aria-pressed="${SP.met === m}">${m}</button>`).join('')}</div>
    <label class="field">Gita (facoltativa)<select id="sgTrip"><option value="">Nessuna</option>${near.map(tripOpt).join('')}</select></label>
    <label class="field">Descrizione (facoltativa)<input id="sgDesc" autocomplete="off"></label>
    <button class="btn primary" data-act="sgOk">Registra la spesa</button>`, { title: o ? 'Spesa pagata da ' + nm(o) : 'Nuova spesa' });
}
export function sgPick(el, key) { SP[key] = el.dataset.v; el.parentElement.querySelectorAll('button').forEach(b => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
export async function spesaGenOk(el, ctx) {
  const v = id => (document.getElementById(id) || {}).value || '';
  const imp = r2(num(v('sgImp'))); if (!(imp > 0)) return toast('Scrivi l’importo.', true);
  el.disabled = true;
  try {
    const o = forOp(SP.for);
    await post('economia_movimenti', { tipo: 'Uscita', categoria: SP.cat, descrizione: v('sgDesc').trim() || SP.cat, importo: imp, data_movimento: today(), metodo: SP.met, viaggio_id: v('sgTrip') || null, origine: 'manuale', note: o ? forNote(o) : 'Registrata dal nuovo gestionale', ...(o ? { operatore_user_id: o.user_id, operatore: nm(o) } : {}) });
    closeSheet(); toast('Spesa registrata: ' + eur(imp)); ACC.data = null; ctx.refresh();
  } catch (e) { el.disabled = false; toast(e.message, true); }
}

/* altre entrate (non incassi delle gite): contributi, rimborsi ricevuti, vendite… come «Nuova entrata» dell'Economia web */
const ECAT = ['Contributo', 'Rimborso ricevuto', 'Vendita', 'Noleggio extra', 'Altro'];
const EN = { cat: 'Altro', met: 'Contanti', for: null };
export function entrataSheet(forId) {
  const o = forOp(forId); EN.for = o ? o.user_id : null;
  sheet(`${o ? `<p class="for-note">${ic('swap')}<span>Entrata nei contanti di <b>${esc(nm(o))}</b>. Resta scritto che l’hai registrata tu.</span></p>` : ''}<div class="chips">${ECAT.map(c => `<button class="chip pick ${EN.cat === c ? 'on' : ''}" data-act="enCat" data-v="${esc(c)}" aria-pressed="${EN.cat === c}">${esc(c)}</button>`).join('')}</div>
    <label class="field">Importo (€)<input id="enImp" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0,00"></label>
    <div class="seg met">${['Contanti', 'POS', 'Bonifico'].map(m => `<button class="${EN.met === m ? 'on' : ''}" data-act="enMet" data-v="${m}" aria-pressed="${EN.met === m}">${m}</button>`).join('')}</div>
    <label class="field">Descrizione<input id="enDesc" autocomplete="off" placeholder="es. Contributo del Comune"></label>
    <p class="muted small">Per i soldi dei clienti delle gite usa «Incassa» sulla prenotazione: così finiscono anche nella ricevuta.</p>
    <button class="btn primary" data-act="enOk">Registra l’entrata</button>`, { title: o ? 'Entrata di ' + nm(o) : 'Nuova entrata' });
}
export function enPick(el, key) { EN[key] = el.dataset.v; el.parentElement.querySelectorAll('button').forEach(b => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
export async function entrataOk(el, ctx) {
  const v = id => (document.getElementById(id) || {}).value || '';
  const imp = r2(num(v('enImp'))); if (!(imp > 0)) return toast('Scrivi l’importo.', true);
  el.disabled = true;
  try {
    const o = forOp(EN.for);
    await post('economia_movimenti', { tipo: 'Entrata', categoria: EN.cat, descrizione: v('enDesc').trim() || EN.cat, importo: imp, data_movimento: today(), metodo: EN.met, origine: 'manuale', note: o ? forNote(o) : 'Registrata dal nuovo gestionale', ...(o ? { operatore_user_id: o.user_id, operatore: nm(o) } : {}) });
    closeSheet(); toast('Entrata registrata: ' + eur(imp)); ACC.data = null; ctx.refresh();
  } catch (e) { el.disabled = false; toast(e.message, true); }
}

/* ---------- l'anno delle quote e dei compensi ----------
   Dal 1° gennaio 2027 le quote di Nicola e di Raffaele ripartono da zero, e così ogni anno.
   Conta l'ANNO DELLA GITA: un acconto preso a dicembre 2026 per l'Epifania è già del 2027, così una gita non si divide in due anni.
   Non si cancella niente: gli anni passati si riaprono toccando l'anno. */
export const QY = { year: null };
export const yearNow = () => today().slice(0, 4);
export const qYear = () => QY.year || yearNow();
export const yearOfTrip = id => { const t = tripOf(id); return t && t.data_partenza ? String(t.data_partenza).slice(0, 4) : ''; };
/* anno di un pagamento: quello della gita; se la gita non c'è più, quello del pagamento */
export const yearOfPay = p => yearOfTrip(p.viaggio_id) || String(p.data_pagamento || p.created_at || '').slice(0, 4);
export function quoteYears() {
  const A = ACC.data, now = yearNow(), ys = new Set([now]);
  if (A) { A.pays.forEach(p => ys.add(yearOfPay(p))); A.comp.forEach(c => ys.add(String(c.data_compenso || '').slice(0, 4))); }
  if (today().slice(5, 7) === '12') ys.add(String(+now + 1));
  return [...ys].filter(y => /^20\d\d$/.test(y)).sort();
}
export const yearBar = () => `<div class="year-bar"><div class="seg" role="group" aria-label="Anno">${quoteYears().map(y => `<button class="${qYear() === y ? 'on' : ''}" aria-pressed="${qYear() === y}" data-act="qAnno" data-v="${y}">${y}</button>`).join('')}</div></div>`;
export const pickYear = v => { QY.year = v === yearNow() ? null : v; };

/* ---------- quote per gita ---------- */
export function quoteTab() {
  const A = ACC.data, ops = [nicola(), raffaele()].filter(Boolean), me = auth.me && auth.me.user_id;
  /* quote al netto dei rimborsi: i soldi già ridati al cliente non sono più di nessuno e stanno nella sezione «Rimborsi» */
  const N = globalThis.dgQuoteNette(A.pays, A.qt, 'viaggio');
  const G = new Map();
  for (const { p, q: pq } of N.rows.filter(x => yearOfPay(x.p) === qYear())) {
    const t = tripOf(p.viaggio_id), root = t ? (t.bis_parent_id || t.id) : ''; if (!root) continue;
    if (!G.has(root)) G.set(root, {}); const q = G.get(root);
    for (const op of Object.keys(pq)) q[op] = r2((q[op] || 0) + pq[op]);
  }
  const rows = [...G].map(([root, q]) => ({ t: tripOf(root), root, q })).filter(r => ops.some(o => (r.q[o.user_id] || 0) > .004)).sort((a, b) => String(b.t && b.t.data_partenza || '').localeCompare(String(a.t && a.t.data_partenza || '')));
  const tot = Object.fromEntries(ops.map(o => [o.user_id, r2(rows.reduce((a, r) => a + (r.q[o.user_id] || 0), 0))]));
  const y = qYear();
  return `${yearBar()}<div class="fine-nums q-tot">${ops.map(o => `<div><small>Quote di ${esc(opN(o.user_id))}, ${y}</small><b>${eur(tot[o.user_id])}</b></div>`).join('')}</div>
    <p class="muted small">Ogni 1° gennaio le quote ripartono da zero: qui ci sono solo le gite del ${y}, contate per data della gita. Gli altri anni restano salvati: tocca l’anno per vederli.</p>
    <p class="muted small">Le quote dicono a chi sono attribuiti gli incassi di ogni gita. Passarle al collega non sposta contanti: per i soldi usa «Consegna contanti».</p>
    ${rows.length ? `<ul class="q-list">${rows.map(r => { const my = r2(r.q[me] || 0), here = tripById(r.root);
      return `<li><div class="q-t"><b>${esc(tname(r.t))}</b><small>${esc(r.t ? dateShort(r.t.data_partenza) : '')}</small></div><div class="q-ops">${ops.map(o => `<span><small>${esc(opN(o.user_id))}</small><b>${eur(r.q[o.user_id] || 0)}</b></span>`).join('')}</div>${my > .004 && here ? `<a class="btn ghost small" href="#/viaggio/${r.root}?tab=conti">Passa le mie quote</a>` : ''}</li>`; }).join('')}</ul>` : empty('Quote ' + y + ' a zero', 'Compariranno con i primi incassi delle gite del ' + y + '.')}${refundBox(N.refunds.filter(x => yearOfPay(x.p) === y), ops, y)}`;
}
/* i soldi ridati ai clienti: chi li ha pagati, per quale gita, e se li ha anticipati per il collega */
function refundBox(list, ops, y) {
  if (!list.length) return '';
  const rows = list.slice().sort((a, b) => String(b.p.data_pagamento || b.p.created_at || '').localeCompare(String(a.p.data_pagamento || a.p.created_at || '')));
  const sum = id => r2(list.filter(x => x.by === id).reduce((a, x) => a + x.amount, 0));
  return `<section class="q-refunds" id="rimborsi"><h2>Rimborsi ${y}</h2>
    <p class="muted small">Soldi ridati ai clienti: sono già tolti dalle quote qui sopra.</p>
    <div class="fine-nums q-tot">${ops.map(o => `<div><small>Restituiti da ${esc(opN(o.user_id))}</small><b>${eur(sum(o.user_id))}</b></div>`).join('')}</div>
    <ul class="q-list">${rows.map(x => { const t = tripOf(x.p.viaggio_id), others = Object.keys(x.from).filter(id => id !== x.by && x.from[id] > .004);
      return `<li><div class="q-t"><b>${esc(titleCase(x.p.cliente || 'Cliente'))}</b><small>${t ? esc(tname(t)) + ' ' + esc(dateShort(t.data_partenza)) + '<br>' : ''}Restituiti da ${esc(opN(x.by))} il ${esc(dateShort(String(x.p.data_pagamento || x.p.created_at || '').slice(0, 10)))}</small>${others.length ? `<small class="q-adv">La quota era di ${esc(others.map(opN).join(' e '))}: ${eur(x.advanced)} anticipati da ${esc(opN(x.by))}</small>` : ''}</div><div class="q-ops"><span><small>Rimborso</small><b>${eur(x.amount)}</b></span></div></li>`; }).join('')}</ul></section>`;
}

/* ---------- compensi di Nicola ---------- */
export function compTab() {
  const A = ACC.data, nic = nicola(), raf = raffaele(), used = new Set(A.liq.map(l => l.trasferimento_id));
  const y = qYear();
  const every = A.comp.map(c => { const got = r2(A.liq.filter(l => l.compenso_id === c.id).reduce((a, l) => a + num(l.importo), 0)); return { ...c, got, rem: Math.max(0, r2(num(c.importo_compenso) - got)) }; });
  const rows = every.filter(c => String(c.data_compenso || '').slice(0, 4) === y), late = every.filter(c => c.rem > 0 && String(c.data_compenso || '').slice(0, 4) < y);
  const mat = r2(rows.reduce((a, c) => a + num(c.importo_compenso), 0)), got = r2(rows.reduce((a, c) => a + c.got, 0));
  const free = A.tr.filter(t => nic && raf && t.da_operatore_user_id === raf.user_id && t.a_operatore_user_id === nic.user_id && !used.has(t.id));
  /* lo può segnare Raffaele, oppure l'amministratore per conto suo (il gestionale lo usa Nicola) */
  const isRaf = !!(raf && auth.me && (auth.me.user_id === raf.user_id || isAdmin()));
  return `${yearBar()}${late.length ? `<p class="banner warn-b"><span>Degli anni prima restano da ricevere <b>${eur(late.reduce((a, c) => a + c.rem, 0))}</b>: tocca l’anno per vederli.</span></p>` : ''}<div class="fine-nums q-tot"><div><small>Maturato</small><b>${eur(mat)}</b></div><div><small>Ricevuto</small><b>${eur(got)}</b></div><div class="res"><small>Da ricevere</small><b>${eur(Math.max(0, r2(mat - got)))}</b></div></div>
    <button class="btn primary wide-btn" data-act="compNew">${ic('plus')} Registra un compenso</button>
    ${rows.length ? `<ul class="q-list">${rows.map(c => { const t = c.viaggio_id && tripOf(c.viaggio_id);
      return `<li><div class="q-t"><b>${esc(c.descrizione || 'Compenso')}</b><small>${esc(dateShort(c.data_compenso))}${t ? ', ' + esc(tname(t)) : ''}, ricevuto ${eur(c.got)} di ${eur(c.importo_compenso)}</small></div>${c.rem > 0 ? `<span class="chip part">mancano ${eur(c.rem)}</span>${isRaf ? `<button class="btn primary small" data-act="compPay" data-id="${c.id}">Pagato a Nicola (${eur(c.rem)})</button>` : ''}${free.some(f => num(f.importo) <= c.rem + .005) ? `<button class="btn ghost small" data-act="compLink" data-id="${c.id}">Abbina pagamento</button>` : isRaf ? '' : '<small class="muted comp-hint">Lo segna Raffaele con «Pagato a Nicola»</small>'}` : '<span class="chip ok">pagato</span>'}</li>`; }).join('')}</ul>` : empty('Nessun compenso nel ' + y)}
    <p class="muted small">Quando Raffaele dà il compenso in contanti tocca «Pagato a Nicola»: registra la consegna dalla cassa di Raffaele e segna il compenso come pagato, in un passaggio solo. Ogni anno si conta da zero.</p>`;
}
export function compNewSheet() {
  const trips = (ACC.data ? ACC.data.trips : S.trips).filter(t => !t.bis_parent_id).sort((a, b) => String(b.data_partenza).localeCompare(String(a.data_partenza))).slice(0, 60);
  sheet(`<div class="row2 tight"><label class="field">Data<input id="cnData" type="date" value="${today()}"></label><label class="field">Importo (€)<input id="cnImp" type="number" inputmode="decimal" min="0.01" step="0.01"></label></div>
    <label class="field">Descrizione<input id="cnDesc" placeholder="es. Giornata Napoli 8/12" autocomplete="off"></label>
    <label class="field">Gita (facoltativa)<select id="cnTrip"><option value="">Nessuna</option>${trips.map(t => `<option value="${t.id}">${esc(dateShort(t.data_partenza))}, ${esc(tname(t))}</option>`).join('')}</select></label>
    <p class="muted small">Registrare il compenso non muove soldi: serve a sapere quanto spetta.</p>
    <button class="btn primary" data-act="compOk">Registra</button>`, { title: 'Compenso di Nicola' });
}
export async function compOk(el, ctx) {
  const v = id => (document.getElementById(id) || {}).value || '';
  const imp = r2(num(v('cnImp'))), desc = v('cnDesc').trim();
  if (!(imp > 0) || desc.length < 4) return toast('Scrivi importo e descrizione.', true);
  el.disabled = true;
  try { await post('dg_compensi_nicola', { data_compenso: v('cnData') || today(), descrizione: desc, importo_compenso: imp, viaggio_id: v('cnTrip') || null, note: null }); closeSheet(); toast('Compenso registrato'); await loadAcc(ctx, true); }
  catch (e) { el.disabled = false; toast(e.message, true); }
}
export function compLinkSheet(id) {
  const A = ACC.data, c = A.comp.find(x => x.id === id); if (!c) return;
  const got = A.liq.filter(l => l.compenso_id === id).reduce((a, l) => a + num(l.importo), 0), rem = r2(num(c.importo_compenso) - got);
  const nic = nicola(), raf = raffaele(), used = new Set(A.liq.map(l => l.trasferimento_id));
  const free = A.tr.filter(t => t.da_operatore_user_id === (raf && raf.user_id) && t.a_operatore_user_id === (nic && nic.user_id) && !used.has(t.id) && num(t.importo) <= rem + .005);
  sheet(`<p class="nb-trip">${esc(c.descrizione)}: mancano <b>${eur(rem)}</b></p>
    <div class="move-list">${free.map(t => `<label class="mv"><input type="radio" name="clTr" value="${t.id}"><span><b>${eur(t.importo)}</b><small>${esc(dateShort(t.data_trasferimento || String(t.created_at).slice(0, 10)))}${t.note ? ', ' + esc(String(t.note).slice(0, 50)) : ''}</small></span></label>`).join('')}</div>
    <button class="btn primary" data-act="compLinkOk" data-id="${id}">Abbina</button>`, { title: 'Abbina un pagamento' });
}
export async function compLinkOk(el, ctx) {
  const A = ACC.data, c = A.comp.find(x => x.id === el.dataset.id), s = document.querySelector('#sheet input[name=clTr]:checked');
  if (!c || !s) return toast('Scegli il pagamento.', true);
  const t = A.tr.find(x => x.id === s.value); el.disabled = true;
  try { await post('dg_compensi_nicola_liquidazioni', { compenso_id: c.id, trasferimento_id: t.id, importo: num(t.importo) }); closeSheet(); toast('Pagamento abbinato'); await loadAcc(ctx, true); }
  catch (e) { el.disabled = false; toast(e.message, true); }
}

/* «Pagato a Nicola»: solo Raffaele. Consegna di contanti Raffaele → Nicola (dg_transfer_cash) e abbinamento al compenso, in un passaggio. */
export function compPaySheet(id) {
  const A = ACC.data, c = A && A.comp.find(x => x.id === id), raf = raffaele(), nic = nicola(); if (!c) return;
  if (!raf || !nic || !auth.me || (auth.me.user_id !== raf.user_id && !isAdmin())) return toast('Il pagamento lo registra Raffaele o l’amministratore.', true);
  const mine = auth.me.user_id === raf.user_id;
  const got = A.liq.filter(l => l.compenso_id === id).reduce((a, l) => a + num(l.importo), 0), rem = r2(num(c.importo_compenso) - got);
  if (!(rem > 0)) return toast('Compenso già pagato.', true);
  sheet(`<p class="nb-trip">${esc(c.descrizione || 'Compenso')}: <b>${eur(rem)}</b></p>
    <p>${mine ? 'Hai dato a Nicola' : 'Raffaele ha dato a Nicola'} <b>${eur(rem)}</b> in contanti?</p>
    <p class="muted small">Registro la consegna dalla ${mine ? 'tua cassa' : 'cassa di Raffaele (resta scritto che l’hai registrata tu)'} e segno il compenso come pagato. Non tocca le quote né gli incassi dei passeggeri.</p>
    <button class="btn primary" data-act="compPayOk" data-id="${id}">Sì, pagato ${eur(rem)}</button>`, { title: 'Pagato a Nicola' });
}
export async function compPayOk(el, ctx) {
  const A = ACC.data, c = A && A.comp.find(x => x.id === el.dataset.id), nic = nicola(), raf = raffaele(); if (!c || !nic || !raf) return;
  const got = A.liq.filter(l => l.compenso_id === c.id).reduce((a, l) => a + num(l.importo), 0), rem = r2(num(c.importo_compenso) - got);
  if (!(rem > 0)) return toast('Compenso già pagato.', true);
  el.disabled = true; el.textContent = 'Registro…';
  let tid = null;
  try {
    const nota = 'Compenso Nicola - ' + String(c.descrizione || '').slice(0, 120);
    const r = auth.me.user_id === raf.user_id ? await rpc('dg_transfer_cash', { p_to_user_id: nic.user_id, p_amount: rem, p_note: nota })
      : await rpc('dg_transfer_cash_for', { p_from_user_id: raf.user_id, p_to_user_id: nic.user_id, p_amount: rem, p_note: nota });
    tid = r && (r.id || (Array.isArray(r) && r[0] && r[0].id));
  } catch (e) { el.disabled = false; el.textContent = 'Riprova'; return toast(e.message, true); }
  try {
    if (!tid) throw new Error('manca il numero della consegna');
    await post('dg_compensi_nicola_liquidazioni', { compenso_id: c.id, trasferimento_id: tid, importo: rem });
    closeSheet(); toast('Fatto: ' + eur(rem) + ' a Nicola, compenso pagato');
  } catch (e) { closeSheet(); toast('Consegna registrata ma non abbinata: tocca «Abbina pagamento».', true); }
  await loadAcc(ctx, true);
}

/* ---------- contabilità per anno ---------- */
export const Y = { year: today().slice(0, 4), mode: 'pagamento' };
export function annoTab() {
  const A = ACC.data, dayOfPay = p => String(p.data_pagamento || p.created_at || '').slice(0, 10);
  const dPay = p => { if (Y.mode === 'gita') { const t = tripOf(p.viaggio_id); if (t && t.data_partenza) return t.data_partenza; } return dayOfPay(p); };
  const dEco = e => { if (Y.mode === 'gita' && e.viaggio_id) { const t = tripOf(e.viaggio_id); if (t && t.data_partenza) return t.data_partenza; } return String(e.data_movimento || e.created_at || '').slice(0, 10); };
  const years = [...new Set([...A.pays.map(dPay), ...A.eco.map(dEco), today()].map(d => String(d).slice(0, 4)).filter(y => /^20\d\d$/.test(y)))].sort();
  if (!years.includes(String(+today().slice(0, 4) + 1)) && today().slice(5, 7) === '12') years.push(String(+today().slice(0, 4) + 1));
  const inY = d => String(d).slice(0, 4) === Y.year;
  const pays = A.pays.filter(p => inY(dPay(p))), rent = A.rent.filter(p => inY(String(p.data_pagamento || p.created_at).slice(0, 10)));
  const eco = A.eco.filter(e => !auto(e) && inY(dEco(e)));
  const inc = r2(pays.reduce((a, p) => a + val(p), 0)), nol = r2(rent.reduce((a, p) => a + val(p), 0));
  const altre = r2(eco.filter(e => /entrata/i.test(e.tipo)).reduce((a, e) => a + Math.abs(num(e.importo)), 0));
  const spese = r2(eco.filter(e => /uscita/i.test(e.tipo) && !isCompenso(e)).reduce((a, e) => a + Math.abs(num(e.importo)), 0));
  const compN = r2(eco.filter(e => /uscita/i.test(e.tipo) && isCompenso(e)).reduce((a, e) => a + Math.abs(num(e.importo)), 0));
  const ris = r2(inc + nol + altre - spese - compN);
  const months = Array.from({ length: 12 }, (_, i) => { const m = Y.year + '-' + String(i + 1).padStart(2, '0');
    const e = r2(pays.filter(p => dPay(p).startsWith(m)).reduce((a, p) => a + val(p), 0) + rent.filter(p => String(p.data_pagamento || p.created_at).startsWith(m)).reduce((a, p) => a + val(p), 0) + eco.filter(x => /entrata/i.test(x.tipo) && dEco(x).startsWith(m)).reduce((a, x) => a + Math.abs(num(x.importo)), 0));
    const u = r2(eco.filter(x => /uscita/i.test(x.tipo) && dEco(x).startsWith(m)).reduce((a, x) => a + Math.abs(num(x.importo)), 0));
    return { m: MESI[i], e, u, r: r2(e - u) }; }).filter(x => x.e || x.u);
  const byTrip = new Map();
  for (const p of pays) { const t = tripOf(p.viaggio_id); if (!t) continue; const k = t.bis_parent_id || t.id; if (!byTrip.has(k)) byTrip.set(k, { e: 0, u: 0 }); byTrip.get(k).e += val(p); }
  for (const x of eco.filter(x => /uscita/i.test(x.tipo) && x.viaggio_id)) { const t = tripOf(x.viaggio_id); if (!t) continue; const k = t.bis_parent_id || t.id; if (!byTrip.has(k)) byTrip.set(k, { e: 0, u: 0 }); byTrip.get(k).u += Math.abs(num(x.importo)); }
  const trips = [...byTrip].map(([k, v]) => ({ t: tripOf(k), e: r2(v.e), u: r2(v.u), r: r2(v.e - v.u) })).sort((a, b) => String(b.t && b.t.data_partenza || '').localeCompare(String(a.t && a.t.data_partenza || '')));
  const byOp = new Map(); for (const p of pays) { const k = p.incassato_da_user_id || ''; byOp.set(k, r2((byOp.get(k) || 0) + val(p))); }
  return `<div class="year-bar"><div class="seg" role="group" aria-label="Anno">${years.map(y => `<button class="${Y.year === y ? 'on' : ''}" aria-pressed="${Y.year === y}" data-act="annoY" data-v="${y}">${y}</button>`).join('')}</div>
      <div class="seg small" role="group" aria-label="Come contare"><button class="${Y.mode === 'pagamento' ? 'on' : ''}" data-act="annoM" data-v="pagamento" aria-pressed="${Y.mode === 'pagamento'}">Per data del pagamento</button><button class="${Y.mode === 'gita' ? 'on' : ''}" data-act="annoM" data-v="gita" aria-pressed="${Y.mode === 'gita'}">Per data della gita</button></div></div>
    <div class="xls-row"><button class="btn ghost" data-act="excel">${ic('down')} Excel per il commercialista (${esc(Y.year)})</button><small class="muted">Incassi, noleggi, spese, compensi e riepilogo mese per mese, contati ${Y.mode === 'gita' ? 'per data della gita' : 'per data del pagamento'}.</small></div>
    ${Y.year === '2027' ? `<p class="note">Il 2027 parte da zero: qui ci sono solo gli incassi e le spese del 2027. Il 2026 resta consultabile. Anche le quote di Nicola e Raffaele e i compensi ripartono da zero. I contanti in mano non si azzerano: sono quelli contati nella chiusura della sera.</p>` : ''}
    <div class="fine-nums"><div><small>Incassi gite</small><b>${eur(inc)}</b><span>${plural(pays.length, 'pagamento', 'pagamenti')}</span></div><div><small>Spese</small><b class="neg">${eur(spese)}</b><span>${compN ? 'senza i compensi di Nicola (' + eur(compN) + ', a parte)' : nol || altre ? 'noleggi ' + eur(nol) + ', altre entrate ' + eur(altre) : 'tutte le uscite'}</span></div><div class="res"><small>Risultato ${esc(Y.year)}</small><b>${eur(ris)}</b><span>${compN ? 'dopo spese e compensi di Nicola' : 'incassi più entrate meno spese'}</span></div></div>
    <section class="card"><h3>Mese per mese</h3>${months.length ? `<table class="tbl"><thead><tr><th>Mese</th><th>Entrate</th><th>Spese</th><th>Risultato</th></tr></thead><tbody>${months.map(x => `<tr><td>${x.m}</td><td>${eur(x.e)}</td><td>${eur(x.u)}</td><td class="${x.r < 0 ? 'neg' : ''}"><b>${eur(x.r)}</b></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Ancora nessun movimento in questo anno.</p>'}</section>
    <section class="card"><h3>Gita per gita</h3>${trips.length ? `<table class="tbl"><thead><tr><th>Gita</th><th>Incassi</th><th>Spese</th><th>Risultato</th></tr></thead><tbody>${trips.map(x => `<tr><td><b>${esc(tname(x.t))}</b><small>${esc(x.t ? dateShort(x.t.data_partenza) : '')}</small></td><td>${eur(x.e)}</td><td>${eur(x.u)}</td><td class="${x.r < 0 ? 'neg' : ''}"><b>${eur(x.r)}</b></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Nessuna gita in questo anno.</p>'}</section>
    ${catCard(eco)}
    <section class="card"><h3>Incassi per operatore</h3><dl class="kv">${[...byOp].map(([k, v]) => `<dt>${esc(k ? opN(k) : 'Non indicato')}</dt><dd>${eur(v)}</dd>`).join('') || '<dt>Nessuno</dt><dd></dd>'}</dl></section>`;
}

/* analisi per categoria: dove vanno le spese dell'anno (e da dove vengono le altre entrate) */
function catCard(eco) {
  const sum = re => { const m = new Map(); for (const e of eco.filter(x => re.test(x.tipo))) { const k = String(e.categoria || 'Altro').trim() || 'Altro'; m.set(k, r2((m.get(k) || 0) + Math.abs(num(e.importo)))); } return [...m].sort((a, b) => b[1] - a[1]); };
  const out = sum(/uscita/i), inn = sum(/entrata/i), max = Math.max(1, ...out.map(x => x[1]));
  if (!out.length && !inn.length) return '';
  return `<section class="card"><h3>Spese per categoria</h3>${out.length ? `<ul class="cat-bars">${out.map(([k, v]) => `<li><span>${esc(k)}</span><i style="--w:${Math.max(2, Math.round(v / max * 100))}%"></i><b>${eur(v)}</b></li>`).join('')}</ul>` : '<p class="muted">Nessuna spesa.</p>'}
    ${inn.length ? `<h4>Altre entrate</h4><dl class="kv">${inn.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${eur(v)}</dd>`).join('')}</dl>` : ''}</section>`;
}

/* ---------- EXCEL PER IL COMMERCIALISTA: l'anno scelto, con gli stessi conti della pagina ---------- */
let xlsxLib = null;
const loadXlsx = () => window.XLSX ? Promise.resolve(window.XLSX) : xlsxLib || (xlsxLib = new Promise((ok, ko) => {
  const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
  s.onload = () => ok(window.XLSX); s.onerror = () => { xlsxLib = null; ko(new Error('Non riesco a preparare il file Excel: controlla la connessione.')); };
  document.head.appendChild(s);
}));
const dt = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], 12)) : ''; };
const metodo = x => titleCase(String((x.metodo && String(x.metodo).trim()) || x.metodo_pagamento || 'non indicato'));
export function excelRows(A, year, mode) {
  const dayOfPay = p => String(p.data_pagamento || p.created_at || '').slice(0, 10);
  const dPay = p => { if (mode === 'gita') { const t = tripOf(p.viaggio_id); if (t && t.data_partenza) return t.data_partenza; } return dayOfPay(p); };
  const dEco = e => { if (mode === 'gita' && e.viaggio_id) { const t = tripOf(e.viaggio_id); if (t && t.data_partenza) return t.data_partenza; } return String(e.data_movimento || e.created_at || '').slice(0, 10); };
  const inY = d => String(d).slice(0, 4) === year, dRent = p => String(p.data_pagamento || p.created_at).slice(0, 10);
  const pays = A.pays.filter(p => inY(dPay(p))).sort((a, b) => dPay(a).localeCompare(dPay(b))), rent = A.rent.filter(p => inY(dRent(p))).sort((a, b) => dRent(a).localeCompare(dRent(b)));
  const eco = A.eco.filter(e => !auto(e) && inY(dEco(e))).sort((a, b) => dEco(a).localeCompare(dEco(b)));
  const comp = A.comp.filter(c => inY(String(c.data_compenso || '').slice(0, 10)));
  const inc = r2(pays.reduce((a, p) => a + val(p), 0)), nol = r2(rent.reduce((a, p) => a + val(p), 0));
  const altre = r2(eco.filter(e => /entrata/i.test(e.tipo)).reduce((a, e) => a + Math.abs(num(e.importo)), 0));
  const spese = r2(eco.filter(e => /uscita/i.test(e.tipo) && !isCompenso(e)).reduce((a, e) => a + Math.abs(num(e.importo)), 0));
  const compN = r2(eco.filter(e => /uscita/i.test(e.tipo) && isCompenso(e)).reduce((a, e) => a + Math.abs(num(e.importo)), 0));
  const op = (id, fb) => id ? opN(id) : titleCase(fb || '');
  const months = MESI.map((m, i) => { const k = year + '-' + String(i + 1).padStart(2, '0');
    const e = r2(pays.filter(p => dPay(p).startsWith(k)).reduce((a, p) => a + val(p), 0) + rent.filter(p => dRent(p).startsWith(k)).reduce((a, p) => a + val(p), 0) + eco.filter(x => /entrata/i.test(x.tipo) && dEco(x).startsWith(k)).reduce((a, x) => a + Math.abs(num(x.importo)), 0));
    const u = r2(eco.filter(x => /uscita/i.test(x.tipo) && dEco(x).startsWith(k)).reduce((a, x) => a + Math.abs(num(x.importo)), 0));
    return [m.charAt(0).toUpperCase() + m.slice(1), e, u, r2(e - u)]; });
  const byMet = new Map(); for (const p of [...pays, ...rent]) { const k = metodo(p); byMet.set(k, r2((byMet.get(k) || 0) + val(p))); }
  const ren = new Map((A.ren || []).map(n => [n.id, n]));
  return {
    riepilogo: [
      ['DELGROSSO Viaggi, contabilità ' + year], ['Conteggio ' + (mode === 'gita' ? 'per data della gita' : 'per data del pagamento') + ', creato il ' + today().split('-').reverse().join('/')], [],
      ['Voce', 'Importo (€)'], ['Incassi gite', inc], ['Noleggi', nol], ['Altre entrate', altre], ['Spese', spese], ['Compensi di Nicola', compN], ['Risultato', r2(inc + nol + altre - spese - compN)], [],
      ['Mese', 'Entrate (€)', 'Uscite (€)', 'Risultato (€)'], ...months, [],
      ['Incassi per metodo', 'Importo (€)'], ...[...byMet].sort((a, b) => b[1] - a[1]), [],
      ['Documento interno per il commercialista. Le ricevute sono nel gestionale; le uscite mese per mese comprendono i compensi di Nicola.']
    ],
    incassi: [['Data', 'Ricevuta', 'Cliente', 'Gita', 'Data gita', 'Tipo', 'Metodo', 'Importo (€)', 'Incassato da'],
      ...pays.map(p => { const t = tripOf(p.viaggio_id); return [dt(dayOfPay(p)), p.receipt_number || '', titleCase(p.cliente || ''), t ? tname(t) : '', t ? dt(t.data_partenza) : '', titleCase(p.tipo || ''), metodo(p), val(p), op(p.incassato_da_user_id, p.incassato_da)]; })],
    noleggi: [['Data', 'Ricevuta', 'Cliente', 'Tratta', 'Tipo', 'Metodo', 'Importo (€)', 'Incassato da'],
      ...rent.map(p => { const n = ren.get(p.noleggio_id) || {}; return [dt(dRent(p)), p.receipt_number || '', titleCase(n.azienda || n.referente || ''), [n.tratta_partenza, n.tratta_destinazione].filter(Boolean).join(' - '), titleCase(p.tipo || ''), metodo(p), val(p), op(p.incassato_da_user_id, p.incassato_da)]; })],
    spese: [['Data', 'Entrata o uscita', 'Categoria', 'Descrizione', 'Gita', 'Metodo', 'Importo (€)', 'Operatore', 'Nota'],
      ...eco.map(e => { const t = e.viaggio_id ? tripOf(e.viaggio_id) : null; return [dt(String(e.data_movimento || e.created_at).slice(0, 10)), /entrata/i.test(e.tipo) ? 'Entrata' : 'Uscita', e.categoria || '', e.descrizione || '', t ? tname(t) + ' ' + dateShort(t.data_partenza) : '', metodo(e), Math.abs(num(e.importo)), op(e.operatore_user_id, e.operatore), e.note || '']; })],
    compensi: [['Data', 'Gita', 'Descrizione', 'Compenso (€)', 'Ricevuto da Raffaele (€)'],
      ...comp.map(c => { const t = c.viaggio_id ? tripOf(c.viaggio_id) : null; return [dt(c.data_compenso), t ? tname(t) + ' ' + dateShort(t.data_partenza) : '', c.descrizione || '', num(c.importo_compenso), r2(A.liq.filter(l => l.compenso_id === c.id).reduce((a, l) => a + num(l.importo), 0))]; })],
    counts: { pays: pays.length, rent: rent.length, eco: eco.length, comp: comp.length }
  };
}
export async function excelAnno(el) {
  const label = el.textContent; el.disabled = true; el.textContent = 'Preparo il file…';
  try {
    const [X, ren] = await Promise.all([loadXlsx(), get('noleggi_bus', { select: 'id,azienda,referente,tratta_partenza,tratta_destinazione', limit: '2000' }).catch(() => [])]);
    const R = excelRows({ ...ACC.data, ren }, Y.year, Y.mode), wb = X.utils.book_new();
    const money = '#,##0.00 "€";-#,##0.00 "€"';
    const add = (name, rows, widths, moneyCols) => {
      const ws = X.utils.aoa_to_sheet(rows, { dateNF: 'dd/mm/yyyy', cellDates: true });
      ws['!cols'] = widths.map(w => ({ wch: w }));
      const range = X.utils.decode_range(ws['!ref'] || 'A1');
      for (let r = 1; r <= range.e.r; r++) for (const c of moneyCols) { const cell = ws[X.utils.encode_cell({ r, c })]; if (cell && cell.t === 'n') cell.z = money; }
      X.utils.book_append_sheet(wb, ws, name);
    };
    add('Riepilogo', R.riepilogo, [34, 16, 16, 16], [1, 2, 3]);
    add('Incassi gite', R.incassi, [12, 20, 26, 28, 12, 12, 14, 14, 16], [7]);
    add('Noleggi', R.noleggi, [12, 20, 26, 30, 12, 14, 14, 16], [6]);
    add('Spese e entrate', R.spese, [12, 14, 22, 34, 28, 14, 14, 16, 30], [6]);
    add('Compensi Nicola', R.compensi, [12, 28, 34, 16, 22], [3, 4]);
    X.writeFile(wb, 'DELGROSSO_contabilita_' + Y.year + (Y.mode === 'gita' ? '_per_data_gita' : '') + '.xlsx', { compression: true });
    toast('Excel pronto: ' + plural(R.counts.pays, 'incasso', 'incassi') + ', ' + plural(R.counts.eco, 'movimento', 'movimenti'));
  } catch (e) { toast(e.message, true); }
  el.disabled = false; el.textContent = label;
}
