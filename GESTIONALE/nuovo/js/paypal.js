/* PAGAMENTI ONLINE (PayPal) nella pagina Soldi.
   I soldi pagati dal sito arrivano sul conto PayPal: non sono nei contanti di Nicola né di Raffaele e non entrano nelle quote.
   Il riquadro compare solo quando c'è almeno un pagamento online; segnala anche quelli da controllare. */
import { get, fn } from './api.js';
import { esc, eur, num, r2, today, dateShort, clock, titleCase, plural } from './util.js';
import { ic, toast } from './ui.js';

export const PP = { rows: null, loading: false, off: false, syncing: false };
const VIA = { card: 'carta', applepay: 'Apple Pay', googlepay: 'Google Pay', paypal: 'conto PayPal' };
/* motivo leggibile, senza ripetere quello che la riga dice già */
const why = e => { const t = String(e || '').replace(/^Incassato su PayPal ma non registrato:\s*/i, '');
  return /ANNULLATA/i.test(t) ? 'Motivo: la prenotazione risultava annullata.' : /IMPORTO/i.test(t) ? 'Motivo: importo diverso da quello da pagare.' : 'Dettaglio: ' + t; };

export async function loadPP(ctx, force) {
  if (PP.loading || PP.off || (PP.rows && !force)) return;
  PP.loading = true;
  try {
    PP.rows = await get('paypal_ordini', { select: 'order_id,prenotazione_id,cliente,importo,stato,fonte,errore,created_at,pagato_at,ambiente', order: 'created_at.desc', limit: '200' });
  } catch (e) { PP.rows = null; PP.off = true; console.warn('paypal_ordini', e); }
  PP.loading = false;
  if (ctx) ctx.render();
}

export function ppCard() {
  const rows = (PP.rows || []).filter(o => o.ambiente !== 'sandbox' || o.stato === 'PAGATO');
  if (!rows.length) return '';
  const paid = rows.filter(o => o.stato === 'PAGATO');
  const month = today().slice(0, 7), y = today().slice(0, 4);
  const sum = list => r2(list.reduce((a, o) => a + num(o.importo), 0));
  const mPaid = paid.filter(o => String(o.pagato_at || o.created_at).slice(0, 7) === month);
  const yPaid = paid.filter(o => String(o.pagato_at || o.created_at).slice(0, 4) === y);
  const prob = rows.filter(o => o.stato === 'ERRORE' || o.stato === 'IN_ATTESA' || (o.stato === 'IN_CATTURA' && Date.now() - Date.parse(o.created_at) > 10 * 60000));
  const test = paid.some(o => o.ambiente === 'sandbox');
  return `<section class="card pp-card">
    <div class="sec-row"><h3>Pagamenti online (PayPal)</h3><span class="total-chip">${eur(sum(mPaid))} questo mese</span></div>
    <p class="muted small">Arrivano sul conto PayPal: non sono nei contanti di nessuno e non entrano nelle quote. Nel ${y}: ${eur(sum(yPaid))}, ${plural(yPaid.length, 'pagamento', 'pagamenti')}.${test ? ' Ci sono pagamenti di prova (sandbox).' : ''}</p>
    ${prob.length ? `<ul class="pp-prob">${prob.map(o => `<li><b>${esc(titleCase(o.cliente || 'Cliente'))}</b> ${eur(o.importo)}: ${o.stato === 'ERRORE' ? 'incassato su PayPal ma non registrato. Controlla la prenotazione: se è annullata, rimborsa da PayPal.' : o.stato === 'IN_ATTESA' ? 'PayPal lo sta verificando: si registra da solo quando è approvato.' : 'pagamento rimasto a metà: tocca «Controlla».'}${o.errore ? `<small>${esc(why(o.errore))}</small>` : ''}</li>`).join('')}</ul>` : ''}
    ${paid.length ? `<ul class="pay-list">${paid.slice(0, 8).map(o => `<li><div class="pay-who"><b>${esc(titleCase(o.cliente || 'Cliente'))}</b><small>${esc(VIA[o.fonte] || 'PayPal')}, ${esc(dateShort(String(o.pagato_at || o.created_at).slice(0, 10)))} alle ${esc(clock(o.pagato_at || o.created_at))}${o.ambiente === 'sandbox' ? ', prova' : ''}</small></div><b class="pay-amt">${eur(o.importo)}</b></li>`).join('')}</ul>` : ''}
    <button class="btn ghost small" data-act="ppSync" ${PP.syncing ? 'disabled' : ''}>${ic('refresh')} ${PP.syncing ? 'Controllo…' : 'Controlla i pagamenti online'}</button>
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
