/* PAGAMENTI ONLINE (PayPal) nella pagina Soldi.
   I soldi pagati dal sito arrivano sul conto PayPal: non sono nei contanti di Nicola né di Raffaele e non entrano nelle quote.
   Il riquadro compare solo quando c'è almeno un pagamento online; segnala anche quelli da controllare. */
import { get, fn, rpc } from './api.js';
import { esc, eur, num, r2, today, dateShort, clock, titleCase, plural } from './util.js';
import { ic, toast, sheet, closeSheet } from './ui.js';
import { isAdmin } from './conti.js';
import { attestazione } from './attestazione.js';

export const PP = { rows: null, web: null, loading: false, off: false, syncing: false, cfg: null, saving: false };
const VIA = { card: 'carta', applepay: 'Apple Pay', googlepay: 'Google Pay', paypal: 'conto PayPal' };
/* motivo leggibile, senza ripetere quello che la riga dice già */
const why = e => { const t = String(e || '').replace(/^Incassato su PayPal ma non registrato:\s*/i, '');
  return /ANNULLATA/i.test(t) ? 'Motivo: la prenotazione risultava annullata.' : /IMPORTO/i.test(t) ? 'Motivo: importo diverso da quello da pagare.' : 'Dettaglio: ' + t; };

export async function loadPP(ctx, force) {
  if (PP.loading || PP.off || (PP.rows && !force)) return;
  PP.loading = true;
  try {
    PP.cfg = await rpc('dg_paypal_config_status', {}).catch(() => null);
    PP.rows = await get('paypal_ordini', { select: 'order_id,prenotazione_id,cliente,importo,stato,fonte,errore,created_at,pagato_at,ambiente', order: 'created_at.desc', limit: '200' });
    /* ultime prenotazioni arrivate dal sito, anche annullate: servono per l'attestazione «pagato / non pagato» */
    PP.web = await get('prenotazioni', { select: 'id,cliente,cliente_nome,totale,pagato,stato,created_at', request_id: 'not.is.null', created_at: 'gte.2026-12-23T21:30:00Z', order: 'created_at.desc', limit: '40' }).catch(() => null);
  } catch (e) { PP.rows = null; PP.off = true; console.warn('paypal_ordini', e); }
  PP.loading = false;
  if (ctx) ctx.render();
}

const linked = () => !!(PP.cfg && PP.cfg.client_id && PP.cfg.secret);
function linkLine() {
  if (!PP.cfg) return '';
  if (!linked()) return isAdmin() ? `<div class="pp-link"><p><b>PayPal non è ancora collegato.</b> Incolla qui le due chiavi dell'app «Sito DELGROSSO» di PayPal: da quel momento sul sito compare il pagamento online.</p>
    <button class="btn primary" data-act="ppConnect">${ic('plus')} Collega PayPal</button></div>` : '<p class="muted small">PayPal non è ancora collegato: lo collega l’amministratore.</p>';
  const ob = PP.cfg.obbligatorio !== false, mi = Number(PP.cfg.minuti) || 20;
  const rule = `<p class="small pp-rule">${ob ? `<b>Pagamento online obbligatorio</b> per chi prenota dal sito: i posti restano bloccati ${mi} minuti; se non paga, la prenotazione si annulla da sola.` : '<b>Pagamento online facoltativo</b>: chi prenota dal sito può anche pagare in contanti.'}${isAdmin() ? ` <button class="linkish" data-act="ppObbl" data-v="${ob ? '0' : '1'}">${ob ? 'Rendi facoltativo' : 'Rendi obbligatorio'}</button>` : ''}</p>`;
  return rule + `<p class="muted small pp-ok">${ic('check')} PayPal collegato${PP.cfg.ambiente === 'sandbox' ? ' (prova)' : ''}${PP.cfg.updated_by ? ' da ' + esc(titleCase(PP.cfg.updated_by)) : ''}${PP.cfg.updated_at ? ' il ' + esc(dateShort(String(PP.cfg.updated_at).slice(0, 10))) : ''}.${isAdmin() ? ' <button class="linkish" data-act="ppConnect">Cambia chiavi</button>' : ''}</p>`;
}

/* elenco «Attestazioni PayPal»: una riga per prenotazione dal sito, con l'esito e il PDF */
function webList() {
  const list = (PP.web || []).slice(0, PP.all ? 40 : 6); if (!list.length) return '';
  return `<div class="sec-row"><h3>Prenotazioni dal sito: pagate o no</h3></div>
    <p class="muted small">«Attestazione» crea un PDF con l'esito letto da PayPal in quel momento, anche per chi non ha pagato.</p>
    <ul class="pay-list">${list.map(b => { const os = (PP.rows || []).filter(o => o.prenotazione_id === b.id), ok = os.some(o => o.stato === 'PAGATO');
      return `<li><div class="pay-who"><b>${esc(titleCase(b.cliente_nome || b.cliente || 'Cliente'))}</b><small>${eur(b.totale)}, ${esc(dateShort(String(b.created_at).slice(0, 10)))} alle ${esc(clock(b.created_at))}: ${ok ? 'pagata online' : num(b.pagato) > 0 ? 'pagata in altro modo' : os.length ? 'pagamento non completato' : 'pagamento mai avviato'}${/annull/i.test(b.stato || '') ? ', annullata' : ''}</small></div><button class="btn ghost small" data-act="ppAttesta" data-id="${b.id}">${ic('doc')} Attestazione</button></li>`; }).join('')}</ul>
    ${!PP.all && PP.web.length > 6 ? '<button class="linkish" data-act="ppTutte">Mostra le altre</button>' : ''}`;
}
export const ppAttesta = el => attestazione(el.dataset.id);
export function ppTutte(el, ctx) { PP.all = true; ctx.render(); }

export function ppCard() {
  const rows = (PP.rows || []).filter(o => o.ambiente !== 'sandbox' || o.stato === 'PAGATO');
  if (!rows.length) return PP.cfg ? `<section class="card pp-card"><div class="sec-row"><h3>Pagamenti online (PayPal)</h3></div>${linkLine()}${webList()}</section>` : '';
  const paid = rows.filter(o => o.stato === 'PAGATO');
  const month = today().slice(0, 7), y = today().slice(0, 4);
  const sum = list => r2(list.reduce((a, o) => a + num(o.importo), 0));
  const mPaid = paid.filter(o => String(o.pagato_at || o.created_at).slice(0, 7) === month);
  const yPaid = paid.filter(o => String(o.pagato_at || o.created_at).slice(0, 4) === y);
  const prob = rows.filter(o => o.stato === 'ERRORE' || o.stato === 'IN_ATTESA' || (o.stato === 'IN_CATTURA' && Date.now() - Date.parse(o.created_at) > 10 * 60000));
  const test = paid.some(o => o.ambiente === 'sandbox');
  return `<section class="card pp-card">
    <div class="sec-row"><h3>Pagamenti online (PayPal)</h3><span class="total-chip">${eur(sum(mPaid))} questo mese</span></div>
    ${linkLine()}
    <p class="muted small">Arrivano sul conto PayPal: non sono nei contanti di nessuno e non entrano nelle quote. Nel ${y}: ${eur(sum(yPaid))}, ${plural(yPaid.length, 'pagamento', 'pagamenti')}.${test ? ' Ci sono pagamenti di prova (sandbox).' : ''}</p>
    ${prob.length ? `<ul class="pp-prob">${prob.map(o => `<li><b>${esc(titleCase(o.cliente || 'Cliente'))}</b> ${eur(o.importo)}: ${o.stato === 'ERRORE' ? 'incassato su PayPal ma non registrato. Controlla la prenotazione: se è annullata, rimborsa da PayPal.' : o.stato === 'IN_ATTESA' ? 'PayPal lo sta verificando: si registra da solo quando è approvato.' : 'pagamento rimasto a metà: tocca «Controlla».'}${o.errore ? `<small>${esc(why(o.errore))}</small>` : ''}</li>`).join('')}</ul>` : ''}
    ${paid.length ? `<ul class="pay-list">${paid.slice(0, 8).map(o => `<li><div class="pay-who"><b>${esc(titleCase(o.cliente || 'Cliente'))}</b><small>${esc(VIA[o.fonte] || 'PayPal')}, ${esc(dateShort(String(o.pagato_at || o.created_at).slice(0, 10)))} alle ${esc(clock(o.pagato_at || o.created_at))}${o.ambiente === 'sandbox' ? ', prova' : ''}</small></div><b class="pay-amt">${eur(o.importo)}</b></li>`).join('')}</ul>` : ''}
    <button class="btn ghost small" data-act="ppSync" ${PP.syncing ? 'disabled' : ''}>${ic('refresh')} ${PP.syncing ? 'Controllo…' : 'Controlla i pagamenti online'}</button>
    ${webList()}
  </section>`;
}

export async function ppSync(el, ctx) {
  if (PP.syncing) return;
  PP.syncing = true; ctx.render();
  try {
    const r = await fn('dg-paypal', { action: 'sync' });
    if (!r || !r.success) throw new Error((r && r.error) || 'Controllo non riuscito');
    const n = (r.pagati || []).length, p = (r.problemi || []).length;
    toast(n ? (n === 1 ? 'Registrato 1 pagamento online rimasto a metà.' : `Registrati ${n} pagamenti online rimasti a metà.`) : p ? `${plural(p, 'pagamento', 'pagamenti')} da controllare.` : 'Pagamenti online: tutto a posto.', !!p && !n);
  } catch (e) { toast(e.message || 'Controllo non riuscito', true); }
  PP.syncing = false;
  await loadPP(null, true);
  ctx.render();
}

/* «Collega PayPal»: Nicola incolla le due chiavi copiate da PayPal. La chiave segreta va nel Vault e non si rilegge più. */
export function ppConnect() {
  if (!isAdmin()) return toast('Solo l’amministratore può collegare PayPal.', true);
  const has = linked();
  sheet(`<p>Apri PayPal dal telefono: <b>Sviluppatore</b>, poi <b>App e credenziali</b> (in alto <b>Live</b>), poi l’app <b>«Sito DELGROSSO»</b>. Copia e incolla qui le due chiavi.</p>
    <label class="field">ID cliente (Client ID)<input id="ppCid" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Incolla l’ID cliente" value="${esc(PP.cfg && PP.cfg.client_id || '')}"></label>
    <label class="field">Chiave segreta (Secret)<input id="ppSec" type="password" autocomplete="new-password" autocapitalize="off" spellcheck="false" placeholder="${has ? 'Lascia vuoto per tenere quella salvata' : 'Incolla la chiave segreta'}"></label>
    <p class="muted small">La chiave segreta viene salvata cifrata: dopo il salvataggio non la può rileggere nessuno. Non mandarla mai in chat o su WhatsApp.</p>
    <button class="btn primary" data-act="ppSave">${ic('check')} Salva e prova il collegamento</button>`, { title: 'Collega PayPal' });
}

export async function ppSave(el, ctx) {
  if (PP.saving) return;
  const cid = (document.getElementById('ppCid') || {}).value || '', sec = (document.getElementById('ppSec') || {}).value || '';
  if (cid.trim().length < 20) return toast('Incolla l’ID cliente di PayPal.', true);
  if (!linked() && sec.trim().length < 20) return toast('Incolla anche la chiave segreta.', true);
  PP.saving = true; if (el) { el.disabled = true; el.textContent = 'Salvo e provo…'; }
  try {
    PP.cfg = await rpc('dg_paypal_set_credentials', { p_client_id: cid.trim(), p_secret: sec.trim() || null, p_ambiente: 'live' });
    const s = document.getElementById('ppSec'); if (s) s.value = '';
    const r = await fn('dg-paypal', { action: 'check' }).catch(e => ({ success: false, error: e.message }));
    if (r && r.success) { closeSheet(); toast('PayPal collegato: sul sito ora compare il pagamento online.'); }
    else toast((r && r.error) || 'Chiavi salvate, ma PayPal non le accetta: ricontrolla di averle copiate dall’app Live.', true);
  } catch (e) { toast(e.message || 'Salvataggio non riuscito', true); }
  PP.saving = false; if (el) { el.disabled = false; el.innerHTML = `${ic('check')} Salva e prova il collegamento`; }
  ctx.render();
}

/* Pagamento online obbligatorio sì/no (solo amministratore). Quando torna obbligatorio vale per le prenotazioni da quel momento. */
export async function ppObbl(el, ctx) {
  if (!isAdmin()) return toast('Solo l’amministratore può cambiare questa regola.', true);
  const on = el && el.dataset.v === '1';
  if (!confirm(on ? 'Rendere obbligatorio il pagamento online per chi prenota dal sito? Chi non paga entro il tempo previsto perde la prenotazione.' : 'Rendere facoltativo il pagamento online? Chi prenota dal sito potrà anche pagare in contanti e la prenotazione non si annullerà da sola.')) return;
  try { PP.cfg = await rpc('dg_paypal_set_obbligatorio', { p_on: on, p_minuti: null }); toast(on ? 'Pagamento online ora obbligatorio sul sito.' : 'Pagamento online ora facoltativo.'); }
  catch (e) { toast(e.message || 'Modifica non riuscita', true); }
  ctx.render();
}

/* «Attiva Apple Pay sul sito»: registra www.delgrossoviaggi.it per Apple Pay sul conto PayPal Business (lo fa il server con le chiavi salvate)
   e dice come è finito l'ultimo pagamento online rimasto a metà. Se il sito è già registrato non cambia niente. */
const METODO = { apple_pay: 'Apple Pay', google_pay: 'Google Pay', card: 'carta', paypal: 'conto PayPal', nessuno: 'nessuno' };
export async function ppWallet(el) {
  if (!isAdmin()) return toast('Solo l’amministratore può farlo.', true);
  const label = el.innerHTML; el.disabled = true; el.textContent = 'Attivo…';
  try {
    const r = await fn('dg-paypal', { action: 'wallet' });
    if (!r || !r.success) throw new Error((r && r.error) || 'Non riuscito: riprova tra poco.');
    const nuovi = r.nuovi || [], ok = (r.registrati || []).includes('www.delgrossoviaggi.it') || nuovi.some(x => x.esito === 'registrato');
    sheet(`${ok ? `<div class="closed-ok">${ic('check')}<div><b>Apple Pay attivo sul sito</b><small>www.delgrossoviaggi.it è registrato sul conto PayPal Business${nuovi.some(x => x.esito === 'registrato') ? ' (registrato adesso)' : ' (era già registrato)'}. Prova a pagare con Apple Pay da iPhone.</small></div></div>`
      : `<p class="note warn-n"><b>PayPal non ha registrato il sito.</b> Risposta: ${esc(nuovi.map(x => x.esito + (x.dettaglio ? ' ' + x.dettaglio : '')).join('; ') || r.elenco || 'nessuna')}</p><p class="muted small">Si può fare anche da developer.paypal.com: Apps & Credentials, Live, app «Sito DELGROSSO», Apple Pay, aggiungi il dominio www.delgrossoviaggi.it.</p>`}
      ${r.ultimo ? `<p class="muted small">Ultimo pagamento rimasto a metà: ${esc(String(r.ultimo.stato || '').toLowerCase())}, metodo scelto: ${esc(r.ultimo.metodo.split(',').map(m => METODO[m] || m).join(', '))}.</p>` : ''}`, { title: 'Apple Pay sul sito' });
  } catch (e) { toast(e.message, true); }
  el.disabled = false; el.innerHTML = label;
}
