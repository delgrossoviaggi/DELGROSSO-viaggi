/* LINK PER PAGARE ONLINE: per le prenotazioni fatte da voi (al telefono, su WhatsApp, in ufficio) il cliente può pagare
   quello che resta con carta (anche prepagata), PayPal, Apple Pay o Google Pay, dalla pagina del sito paga.html.
   Il link contiene il codice segreto della prenotazione (confirmation_token): apre solo quella prenotazione e solo l'importo che resta.
   Il pagamento si registra da solo, con la ricevuta, come per chi prenota dal sito. Qui si prepara il messaggio:
   si apre WhatsApp con il testo pronto e l'operatore preme invia. Nessun invio automatico. */
import { S, tripById, tripName, nameOf, residuo, seatsOf, myName } from './data.js';
import { get } from './api.js';
import { esc, eur, num, plural, dayWords, waNumber } from './util.js';
import { ic, sheet, toast } from './ui.js';
import { firstName } from './messaggi.js';

const SITE = 'https://www.delgrossoviaggi.it';
export const payUrl = (id, token) => SITE + '/paga.html#' + encodeURIComponent(id) + '.' + encodeURIComponent(token);

export function payLinkText(b, url) {
  const t = tripById(b.viaggio_id), seats = seatsOf(b);
  return `Ciao ${firstName(b)}! Sono ${myName() || 'lo staff'} di DELGROSSO Viaggi 🚌\n`
    + `Per la gita «${t ? tripName(t) : 'DELGROSSO'}»${t ? ' di ' + dayWords(t.data_partenza) : ''}: ${plural(num(b.posti), 'posto', 'posti')}${seats.length ? ' (n. ' + seats.join(', ') + ')' : ''}, da pagare ${eur(residuo(b))}.\n`
    + `Puoi pagare online da qui, con carta (anche prepagata), PayPal, Apple Pay o Google Pay:\n${url}\n`
    + `Appena paghi la prenotazione risulta pagata e ricevi la conferma. Grazie!`;
}

export async function payLinkSheet(id) {
  const b = S.bookings.find(x => x.id === id); if (!b) return;
  if (!(residuo(b) > 0)) return toast('Questa prenotazione è già pagata.', true);
  let token = '';
  try { const r = await get('prenotazioni', { select: 'confirmation_token', id: 'eq.' + id, limit: '1' }); token = r && r[0] && r[0].confirmation_token || ''; }
  catch (e) { return toast(e.message, true); }
  if (!token) return toast('Questa prenotazione non ha ancora il codice per il pagamento online: apri «Conferma in PDF» una volta e riprova.', true);
  const url = payUrl(id, token), text = payLinkText(b, url), wa = waNumber(b.telefono);
  sheet(`<p>Il cliente apre il link, vede la gita e l'importo (${eur(residuo(b))}) e paga con carta (anche prepagata), Apple Pay, Google Pay o PayPal. Il pagamento si registra da solo, con la ricevuta, e qui la prenotazione risulta pagata.</p>
    <details class="wa-preview" open><summary>Messaggio che mandi</summary><p>${esc(text).replace(/\n/g, '<br>')}</p></details>
    <label class="field">Link<input id="payLinkUrl" readonly value="${esc(url)}" onfocus="this.select()"></label>
    <div class="row2">${/^\d{11,15}$/.test(wa) ? `<a class="btn wa" href="https://wa.me/${wa}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${ic('chat')} Apri WhatsApp di ${esc(firstName(b))}</a>` : `<a class="btn wa" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener">${ic('chat')} Scegli su WhatsApp</a>`}<button class="btn ghost" data-act="payLinkCopy">Copia il link</button></div>
    <p class="muted small">Il link vale solo per questa prenotazione e chiede solo quello che resta da pagare. Se nel frattempo il cliente paga in contanti, registralo come sempre: il link dirà che è già pagata.</p>`, { title: 'Link per pagare online' });
}

export const payLinkActions = {
  payLink(el) { return payLinkSheet(el.dataset.id); },
  payLinkCopy() { const i = document.getElementById('payLinkUrl'); if (!i) return; i.select(); (navigator.clipboard ? navigator.clipboard.writeText(i.value) : Promise.reject()).then(() => toast('Link copiato'), () => { try { document.execCommand('copy'); toast('Link copiato'); } catch { toast('Tieni premuto sul link per copiarlo', true); } }); }
};
