/* Documenti PDF con il solo logo ufficiale DELGROSSO (ricevute e conferme).
   Li prepara il server, come nel gestionale attuale; qui si scaricano e si mandano.
   Telefono: menu di condivisione, si sceglie WhatsApp e il cliente, il testo è già scritto.
   Computer: si apre la chat con il testo pronto e il PDF si scarica, da allegare a mano. */
import { get, fn } from './api.js';
import { S, tripById, tripName, nameOf, myName } from './data.js';
import { esc, eur, num, dayWords, titleCase, waNumber } from './util.js';
import { ic, sheet, closeSheet, toast } from './ui.js';
import { waHref } from './messaggi.js';

const safe = s => String(s || 'documento').replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 80) || 'documento';
const first = s => String(s || '').trim().split(/\s+/)[0] || '';
const sign = () => (myName() ? myName() + ', ' : '') + 'DELGROSSO Viaggi';

async function fileFrom(url, name) {
  let r;
  try { r = await fetch(url, { cache: 'no-store' }); } catch { throw new Error('Nessuna connessione: il PDF non si scarica.'); }
  if (!r.ok) throw new Error('Il PDF non si scarica: riprova.');
  const blob = await r.blob();
  if (blob.size < 150) throw new Error('Il PDF è vuoto: riprova.');
  return new File([blob], name, { type: 'application/pdf' });
}
async function bookingRow(id) {
  if (!id) return null;
  return S.bookings.find(x => x.id === id) || (await get('prenotazioni', { select: 'id,cliente,cliente_nome,telefono,viaggio_id', id: 'eq.' + id }).catch(() => []))[0] || null;
}

/* ricevuta di un pagamento: se esiste già si riusa la stessa, senza creare un'altra versione */
async function receipt(pid) {
  const p = (await get('pagamenti', { select: 'id,importo,tipo,viaggio_id,prenotazione_id,cliente,viaggio,receipt_professional_path,receipt_number', id: 'eq.' + pid }))[0];
  if (!p) throw new Error('Pagamento non trovato: aggiorna.');
  const r = p.receipt_professional_path
    ? await fn('send-payment-receipt', { action: 'signed_url', path: p.receipt_professional_path })
    : await fn('professional-receipts', { action: 'generate', kind: 'trip', id: pid });
  if (!r || !r.success || !r.signedUrl) throw new Error((r && r.error) || 'Ricevuta non pronta: riprova.');
  const b = await bookingRow(p.prenotazione_id), t = tripById(p.viaggio_id || (b && b.viaggio_id));
  const who = b ? nameOf(b) : titleCase(p.cliente || 'cliente'), number = r.receiptNumber || p.receipt_number || '';
  const what = t ? `«${tripName(t)}» di ${dayWords(t.data_partenza)}` : (p.viaggio ? `«${p.viaggio}»` : 'il viaggio');
  const refund = /rimborso/i.test(p.tipo || '');
  return {
    url: r.signedUrl, number, who, tel: b && b.telefono,
    file: await fileFrom(r.signedUrl, 'Ricevuta_' + safe(number || pid.slice(0, 8)) + '.pdf'),
    text: `Ciao ${first(who)}! Ti mando la ricevuta${number ? ' n. ' + number : ''} ${refund ? 'del rimborso' : 'del pagamento'} di ${eur(Math.abs(num(p.importo)))} per ${what}. Grazie!\n${sign()}`
  };
}
async function confirmation(bid) {
  const b = await bookingRow(bid); if (!b) throw new Error('Prenotazione non trovata: aggiorna.');
  const r = await fn('dg67-booking-pdf', { bookingId: bid });
  if (!r || !r.success || !r.signedUrl) throw new Error((r && r.error) || 'Conferma non pronta: riprova.');
  const t = tripById(b.viaggio_id), who = nameOf(b);
  return {
    url: r.signedUrl, number: '', who, tel: b.telefono,
    file: await fileFrom(r.signedUrl, safe(String(r.filename || 'Conferma_prenotazione').replace(/\.pdf$/i, '')) + '.pdf'),
    text: `Ciao ${first(who)}! Ti mando la conferma della prenotazione${t ? ` per «${tripName(t)}» di ${dayWords(t.data_partenza)}` : ''}. Ci vediamo a bordo!\n${sign()}`
  };
}

function share(title, load) {
  sheet(`<div class="pdf-wait" role="status"><span class="spin" aria-hidden="true"></span><p>Preparo il PDF con il logo DELGROSSO</p></div>`, { title });
  load().then(R => {
    if (!document.getElementById('sheet')) return;
    const canShare = !!(navigator.canShare && navigator.canShare({ files: [R.file] }));
    const wa = R.tel && waNumber(R.tel) ? waHref(R.tel, R.text) : '';
    sheet(`<div class="pdf-ready">
      <div class="pdf-card">${ic('doc')}<div><b>${esc(R.file.name)}</b>${R.who ? `<small>per ${esc(R.who)}</small>` : ''}</div></div>
      ${canShare ? `<button class="btn wa" id="pdfShare">${ic('chat')} Manda il PDF su WhatsApp</button><p class="muted small">Si apre il menu del telefono: scegli WhatsApp e poi ${R.who ? esc(R.who) : 'la chat'}. Il messaggio è già scritto.</p>`
        : wa ? `<a class="btn wa" id="pdfChat" href="${esc(wa)}" target="_blank" rel="noopener">${ic('chat')} Apri la chat e scarica il PDF</a><p class="muted small">Dal computer WhatsApp non prende allegati dal link: il PDF si scarica, trascinalo nella chat prima di inviare.</p>` : ''}
      <div class="row2"><a class="btn ghost" href="${esc(R.url)}" target="_blank" rel="noopener">${ic('doc')} Apri il PDF</a><button class="btn ghost" id="pdfDown">${ic('down')} Scarica</button></div>
      <details class="wa-preview"><summary>Vedi il messaggio</summary><p>${esc(R.text).replace(/\n/g, '<br>')}</p></details>
    </div>`, { title });
    const down = () => { const u = URL.createObjectURL(R.file), a = document.createElement('a'); a.href = u; a.download = R.file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
    const sh = document.getElementById('pdfShare');
    if (sh) sh.onclick = () => { Promise.resolve(navigator.share({ files: [R.file], text: R.text })).catch(e => { if (!e || e.name !== 'AbortError') toast('Condivisione non riuscita: apri il PDF e mandalo a mano.', true); }); };
    const ch = document.getElementById('pdfChat'); if (ch) ch.addEventListener('click', down);
    document.getElementById('pdfDown').onclick = down;
  }).catch(e => { closeSheet(); toast(e.message, true); });
}
/* PDF qualsiasi preparato dal server: loader() restituisce { url, name, who, tel, text } */
export function sharePdf(title, loader) { share(title, async () => { const R = await loader(); return { ...R, file: await fileFrom(R.url, safe(String(R.name || 'documento').replace(/\.pdf$/i, '')) + '.pdf') }; }); }
export const openReceipt = pid => share('Ricevuta', () => receipt(pid));
export const openConfirmation = bid => share('Conferma di prenotazione', () => confirmation(bid));
