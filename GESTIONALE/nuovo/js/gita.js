/* CONTI DELLA GITA: spese fatte durante il viaggio (con la foto dello scontrino),
   riepilogo di fine gita in PDF e quote da passare al collega.
   Le spese sono le stesse «Spese ed entrate» del gestionale attuale (economia_movimenti):
   quelle in contanti entrano da sole nella cassa di chi le registra.
   Le quote seguono la regola dg_transfer_quote_v61: non è un nuovo pagamento e non sposta contanti. */
import { S, busGroup, bookingsOf, tripName, residuo, onBoard, backOf, myName } from './data.js';
import { get, post, rpc, fn, auth, upload as putFile } from './api.js';
import { esc, eur, num, r2, today, plural, titleCase, whenIt, dayWords } from './util.js';
import { ic, sheet, closeSheet, toast, empty } from './ui.js';
import { sharePdf } from './pdf.js';

export const CATS = ['Pedaggi', 'Parcheggio', 'Pranzo', 'Carburante', 'Ingressi e guide', 'Hotel', 'Compenso autista', 'Altro'];
const METODI = ['Contanti', 'Carta', 'POS', 'Bonifico'];
const C = {};                     /* dati per gita: { eco, pays, qt, loading, error } */
const D = { cat: 'Pedaggi', met: 'Contanti', file: null };
const rootOf = t => (busGroup(t)[0] || t).id;
const isAutoIn = e => /automatic/i.test(String(e.origine || ''));
/* il compenso di Nicola è a parte: non è una spesa qualsiasi e non entra nelle quote da passare a Raffaele */
export const isCompenso = e => /compens/i.test(String(e.categoria || '') + ' ' + String(e.descrizione || '')) && /nicola/i.test(String(e.descrizione || '') + ' ' + String(e.note || ''));
const badPay = p => /annull|storn|rimbors|rifiutat|failed/i.test(String(p.tipo || '') + ' ' + String(p.stato || '')) || !(num(p.importo) > 0);

export async function loadConti(t, ctx, force = false) {
  const root = rootOf(t);
  if (C[root] && !force && (C[root].loading || C[root].eco)) return;
  C[root] = { ...(C[root] || {}), loading: true, error: '' };
  const g = busGroup(t), ids = g.map(x => x.id), bids = g.flatMap(x => bookingsOf(x.id).map(b => b.id));
  try {
    const [eco, pays] = await Promise.all([
      get('economia_movimenti', { select: 'id,tipo,categoria,descrizione,importo,metodo,viaggio_id,origine,operatore,operatore_user_id,allegato_path,data_movimento,created_at', viaggio_id: 'in.(' + ids.join(',') + ')', order: 'created_at.desc', limit: '500' }),
      bids.length ? get('pagamenti', { select: 'id,prenotazione_id,viaggio_id,importo,tipo,stato,metodo,metodo_pagamento,incassato_da_user_id,incassato_da', prenotazione_id: 'in.(' + bids.join(',') + ')', limit: '3000' }) : []
    ]);
    const pids = (pays || []).map(p => p.id);
    const [comp, liq] = await Promise.all([
      get('dg_compensi_nicola', { select: 'id,data_compenso,viaggio_id,descrizione,importo_compenso', viaggio_id: 'in.(' + ids.join(',') + ')' }).catch(() => []),
      get('dg_compensi_nicola_liquidazioni', { select: 'compenso_id,importo' }).catch(() => [])
    ]);
    const qt = pids.length ? await get('dg_quote_transfers_v61', { select: 'pagamento_id,da_operatore_user_id,a_operatore_user_id,importo,created_at', tipo_origine: 'eq.viaggio', pagamento_id: 'in.(' + pids.join(',') + ')', limit: '3000' }).catch(() => []) : [];
    C[root] = { eco: eco || [], pays: pays || [], qt: qt || [], comp: (comp || []).map(x => ({ ...x, got: r2((liq || []).filter(l => l.compenso_id === x.id).reduce((a, l) => a + num(l.importo), 0)) })), loading: false, error: '' };
  } catch (e) { C[root] = { loading: false, error: e.message }; }
  if (ctx) ctx.render();
}

/* quote di ogni operatore sulla gita: chi ha incassato, più o meno i passaggi già fatti */
function quote(c) {
  const out = {};
  for (const p of c.pays.filter(p => !badPay(p) && p.incassato_da_user_id)) {
    out[p.incassato_da_user_id] = r2((out[p.incassato_da_user_id] || 0) + num(p.importo));
  }
  for (const x of c.qt) {
    out[x.da_operatore_user_id] = r2((out[x.da_operatore_user_id] || 0) - num(x.importo));
    out[x.a_operatore_user_id] = r2((out[x.a_operatore_user_id] || 0) + num(x.importo));
  }
  return out;
}
/* quote ancora mie, pagamento per pagamento (servono per passarle una per una come nel gestionale attuale) */
function myQuoteRows(c, me) {
  const tx = new Map();
  for (const x of c.qt) { if (!tx.has(x.pagamento_id)) tx.set(x.pagamento_id, []); tx.get(x.pagamento_id).push(x); }
  return c.pays.filter(p => !badPay(p) && p.incassato_da_user_id).map(p => {
    let mine = p.incassato_da_user_id === me ? num(p.importo) : 0;
    for (const x of tx.get(p.id) || []) { if (x.da_operatore_user_id === me) mine -= num(x.importo); if (x.a_operatore_user_id === me) mine += num(x.importo); }
    return { p, avail: r2(mine) };
  }).filter(x => x.avail > 0.004);
}

export function contiTab(t, ctx) {
  const root = rootOf(t), c = C[root], g = busGroup(t);
  if (!c || (!c.eco && !c.error)) { loadConti(t, ctx); return `<div class="boot inline"><p>Carico i conti della gita</p></div>`; }
  if (c.error) return `<div class="empty"><b>Conti non disponibili</b><span>${esc(c.error)}</span></div><button class="btn ghost" data-act="contiReload">${ic('refresh')} Riprova</button>`;
  const bs = g.flatMap(x => bookingsOf(x.id)).filter(b => !b.riserva_aziendale);
  const pax = bs.reduce((a, b) => a + num(b.posti), 0), on = bs.filter(onBoard).reduce((a, b) => a + num(b.posti), 0), back = bs.filter(backOf).reduce((a, b) => a + num(b.posti), 0);
  const tot = r2(bs.reduce((a, b) => a + num(b.totale), 0)), paid = r2(bs.reduce((a, b) => a + num(b.pagato), 0)), due = r2(bs.reduce((a, b) => a + residuo(b), 0));
  const out = c.eco.filter(e => /uscita/i.test(e.tipo) && !isCompenso(e)), inn = c.eco.filter(e => /entrata/i.test(e.tipo) && !isAutoIn(e));
  const spese = r2(out.reduce((a, e) => a + Math.abs(num(e.importo)), 0)), extra = r2(inn.reduce((a, e) => a + Math.abs(num(e.importo)), 0));
  const compRows = (c.comp || []).length ? c.comp : c.eco.filter(e => /uscita/i.test(e.tipo) && isCompenso(e)).map(e => ({ descrizione: e.descrizione, importo_compenso: Math.abs(num(e.importo)), got: null }));
  const comp = r2(compRows.reduce((a, x) => a + num(x.importo_compenso), 0));
  const res = r2(paid + extra - spese - comp);
  const q = quote(c), me = auth.me && auth.me.user_id, ops = auth.operators.filter(o => /^(nicola|raffaele)$/i.test(String(o.username || '')));
  const other = ops.find(o => o.user_id !== me), myQ = r2(q[me] || 0);
  const opN = o => titleCase(o.nome || o.username);
  return `<div class="conti-grid">
    <section class="card fine">
      <div class="sec-row"><h3>Riepilogo di fine gita</h3>${g.length > 1 ? `<span class="chip">${g.length} bus</span>` : ''}</div>
      <div class="fine-nums">
        <div><small>Incassato</small><b>${eur(paid)}</b><span>su ${eur(tot)}</span></div>
        <div><small>Spese</small><b class="neg">${eur(spese)}</b><span>${plural(out.length, 'voce', 'voci')}</span></div>
        <div class="res"><small>Resta alla gita</small><b>${eur(res)}</b><span>${comp ? 'dopo spese e compenso di Nicola' : extra ? 'con ' + eur(extra) + ' di altre entrate' : 'incassato meno spese'}</span></div>
      </div>
      <dl class="kv fine-kv">
        <dt>Passeggeri</dt><dd>${pax}${on ? `, saliti ${on}` : ''}${back ? `, risaliti ${back}` : ''}</dd>
        <dt>Da incassare</dt><dd class="${due > 0 ? 'due' : 'ok'}">${due > 0 ? eur(due) : 'niente, tutti in regola'}</dd>
        ${ops.map(o => `<dt>Quote di ${esc(opN(o))}</dt><dd>${eur(q[o.user_id] || 0)}</dd>`).join('')}
      </dl>
      <p class="muted small">Le quote sono solo acconti e saldi incassati: il compenso di Nicola è a parte e non c'entra.</p>
      ${myQ > 0.004 && other ? `<button class="btn ghost" data-act="quotePassa">Passa le mie quote a ${esc(opN(other))} (${eur(myQ)})</button>` : ''}
      <button class="btn primary" data-act="finePdf">${ic('doc')} PDF di fine gita</button>
    </section>
    ${comp ? `<section class="card comp-card"><div class="sec-row"><h3>Compenso di Nicola</h3><span class="total-chip">${eur(comp)}</span></div>
      <ul class="spese">${compRows.map(x => `<li><div class="sp-who"><b>${esc(x.descrizione || 'Compenso')}</b><small>${x.got == null ? 'registrato tra le spese' : x.got >= num(x.importo_compenso) - .004 ? 'ricevuto da Raffaele' : 'ricevuto ' + eur(x.got) + ' di ' + eur(x.importo_compenso)}</small></div><b>${eur(x.importo_compenso)}</b></li>`).join('')}</ul>
      <p class="muted small">È a parte: non è tra le spese della gita e non entra nelle quote da passare a Raffaele.</p></section>` : ''}
    <section class="card">
      <div class="sec-row"><h3>Spese della gita</h3><span class="total-chip neg-chip">${eur(spese)}</span></div>
      <button class="btn primary add-spesa" data-act="spesa">${ic('plus')} Aggiungi una spesa</button>
      ${out.length ? `<ul class="spese">${out.map(e => `<li><span class="sp-cat">${esc(e.categoria || 'Spesa')}</span><div class="sp-who"><b>${esc(e.descrizione && e.descrizione !== e.categoria ? e.descrizione : e.categoria || 'Spesa')}</b><small>${esc(String(e.metodo || '').toLowerCase())}${e.operatore ? ', ' + esc(titleCase(e.operatore)) : ''}, ${esc(whenIt(e.created_at))}${e.allegato_path ? ', con scontrino' : ''}</small></div><b class="neg">${eur(Math.abs(num(e.importo)))}</b></li>`).join('')}</ul>`
        : empty('Nessuna spesa registrata', 'Pedaggi, parcheggi, pranzo degli autisti: aggiungili qui anche dal bus, con la foto dello scontrino.')}
    </section>
  </div>`;
}

/* ---------- nuova spesa ---------- */
export function spesaSheet(t) {
  D.file = null;
  sheet(`<div class="chips cats" role="group" aria-label="Che spesa">${CATS.map(c => `<button class="chip pick ${c === D.cat ? 'on' : ''}" data-act="spesaCat" data-v="${esc(c)}" aria-pressed="${c === D.cat}">${esc(c)}</button>`).join('')}</div>
    <label class="field">Importo (€)<input id="spImp" type="number" inputmode="decimal" min="0.01" step="0.01" placeholder="0,00"></label>
    <div class="seg met" role="group" aria-label="Come hai pagato">${METODI.map(m => `<button class="${m === D.met ? 'on' : ''}" data-act="spesaMet" data-v="${m}" aria-pressed="${m === D.met}">${m}</button>`).join('')}</div>
    <label class="field">Descrizione (facoltativa)<input id="spDesc" autocomplete="off" placeholder="es. parcheggio bus a Napoli"></label>
    <label class="btn ghost filebtn">${ic('doc')}<span id="spFileL">Foto dello scontrino (facoltativa)</span><input id="spFile" type="file" accept="image/*,application/pdf" capture="environment"></label>
    <p class="muted small">${D.met === 'Contanti' ? 'Pagata in contanti: si toglie da sola dai contanti della tua cassa.' : 'Pagata con ' + esc(D.met.toLowerCase()) + ': non tocca i contanti della cassa.'}</p>
    <button class="btn primary" data-act="spesaSalva">Registra la spesa</button>`, { title: 'Spesa per ' + tripName(busGroup(t)[0] || t) });
  const f = document.getElementById('spFile');
  if (f) f.onchange = () => { D.file = f.files && f.files[0] || null; const l = document.getElementById('spFileL'); if (l) l.textContent = D.file ? D.file.name : 'Foto dello scontrino (facoltativa)'; };
}
export function pickCat(el) { D.cat = el.dataset.v; document.querySelectorAll('#sheet .cats .chip').forEach(b => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
export function pickMet(el) {
  D.met = el.dataset.v; document.querySelectorAll('#sheet .seg.met button').forEach(b => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
  const p = document.querySelector('#sheet .seg.met ~ .field ~ .filebtn ~ p'); if (p) p.textContent = D.met === 'Contanti' ? 'Pagata in contanti: si toglie da sola dai contanti della tua cassa.' : 'Pagata con ' + D.met.toLowerCase() + ': non tocca i contanti della cassa.';
}
/* la foto si rimpicciolisce prima di caricarla: scontrino leggibile, file leggero */
async function shrink(file) {
  if (!/^image\//.test(file.type || '') || file.size < 600000) return file;
  try {
    const img = await createImageBitmap(file), k = Math.min(1, 1800 / Math.max(img.width, img.height));
    const cv = document.createElement('canvas'); cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    const blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.82));
    return blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}
async function uploadReceipt(file, cat) {
  const f = await shrink(file);
  if (f.size > 15 * 1024 * 1024) throw new Error('Il file è troppo grande (massimo 15 MB).');
  const ext = f.type === 'application/pdf' ? 'pdf' : f.type === 'image/png' ? 'png' : f.type === 'image/webp' ? 'webp' : 'jpg';
  const slug = String(cat).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'spesa';
  const path = 'economia/' + today().slice(0, 4) + '/' + Date.now() + '-' + slug + '.' + ext;
  await putFile('gestionale-documenti', path, f);
  return path;
}
export async function saveSpesa(el, t, ctx) {
  const v = id => (document.getElementById(id) || {}).value || '';
  const imp = r2(num(String(v('spImp')).replace(',', '.')));
  if (!(imp > 0)) return toast('Scrivi l’importo della spesa.', true);
  el.disabled = true; el.textContent = D.file ? 'Carico lo scontrino…' : 'Registro…';
  try {
    const row = { tipo: 'Uscita', categoria: D.cat, descrizione: v('spDesc').trim() || D.cat, importo: imp, data_movimento: today(), metodo: D.met, viaggio_id: t.id, origine: 'manuale', note: 'Registrata dal nuovo gestionale' };
    if (D.file) row.allegato_path = await uploadReceipt(D.file, D.cat);
    const r = await post('economia_movimenti', row);
    const c = C[rootOf(t)]; if (c && c.eco && Array.isArray(r) && r[0]) c.eco.unshift(r[0]);
    closeSheet(); toast('Spesa registrata: ' + eur(imp));
    if (D.met === 'Contanti') ctx.refresh(); else ctx.render();
  } catch (e) { el.disabled = false; el.textContent = 'Registra la spesa'; toast(e.message, true); }
}

/* ---------- quote al collega ---------- */
export function quoteSheet(t) {
  const c = C[rootOf(t)], me = auth.me && auth.me.user_id, other = auth.operators.find(o => o.user_id !== me && /^(nicola|raffaele)$/i.test(String(o.username || '')));
  if (!c || !other) return;
  const rows = myQuoteRows(c, me), max = r2(rows.reduce((a, x) => a + x.avail, 0));
  if (!(max > 0)) return toast('Non hai quote su questa gita.', true);
  const name = titleCase(other.nome || other.username);
  sheet(`<p class="big-q">Le tue quote su questa gita: <b>${eur(max)}</b></p>
    <label class="field">Quanto passi a ${esc(name)} (€)<input id="qtImp" type="number" inputmode="decimal" min="0.01" step="0.01" value="${max.toFixed(2)}"></label>
    <p class="muted small">Non è un nuovo pagamento e non sposta i contanti: cambia solo a chi sono attribuite le quote, come nel gestionale attuale.</p>
    <button class="btn primary" data-act="quoteOk">Passa le quote a ${esc(name)}</button><button class="btn ghost" data-act="closeSheet">Annulla</button>`, { title: 'Passa le quote' });
}
export async function quoteDo(el, t, ctx) {
  const c = C[rootOf(t)], me = auth.me && auth.me.user_id, other = auth.operators.find(o => o.user_id !== me && /^(nicola|raffaele)$/i.test(String(o.username || '')));
  if (!c || !other) return;
  const rows = myQuoteRows(c, me), max = r2(rows.reduce((a, x) => a + x.avail, 0));
  const amount = r2(num((document.getElementById('qtImp') || {}).value));
  if (!(amount > 0)) return toast('Scrivi l’importo.', true);
  if (amount > max + 0.004) return toast('Puoi passare al massimo ' + eur(max) + '.', true);
  const note = 'Quote ' + tripName(busGroup(t)[0] || t) + ' ' + (busGroup(t)[0] || t).data_partenza;
  el.disabled = true; let moved = 0, n = 0;
  try {
    for (const x of rows) {
      const left = r2(amount - moved); if (left <= 0.004) break;
      const part = r2(Math.min(x.avail, left)); n++; el.textContent = 'Passo le quote… ' + n;
      await rpc('dg_transfer_quote_v61', { p_tipo_origine: 'viaggio', p_pagamento_id: x.p.id, p_da_operatore_user_id: me, p_a_operatore_user_id: other.user_id, p_importo: part, p_nota: note, p_request_id: crypto.randomUUID() });
      moved = r2(moved + part);
    }
    closeSheet(); toast('Quote passate: ' + eur(moved));
  } catch (e) { toast((moved ? 'Passati ' + eur(moved) + ' su ' + eur(amount) + '. ' : '') + e.message, true); closeSheet(); }
  await loadConti(t, ctx, true);
}

/* ---------- PDF di fine gita (preparato dal server, solo logo ufficiale) ---------- */
export function finePdf(t) {
  const m = busGroup(t)[0] || t;
  sharePdf('Riepilogo di fine gita', async () => {
    const r = await fn('dg104-riepilogo-gita', { tripId: m.id });
    if (!r || !r.success || !r.signedUrl) throw new Error((r && r.error) || 'Riepilogo non pronto: riprova.');
    return { url: r.signedUrl, name: r.filename || 'DELGROSSO_Fine_gita.pdf', who: '', tel: '', text: `Riepilogo di fine gita «${tripName(m)}» di ${dayWords(m.data_partenza)}.\n${myName() ? myName() + ', ' : ''}DELGROSSO Viaggi` };
  });
}
