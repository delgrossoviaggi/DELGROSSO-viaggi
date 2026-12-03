/* Messaggi WhatsApp già scritti: si apre WhatsApp con il testo pronto, l'operatore preme invia.
   Nessun invio automatico. */
import { tripById, tripName, nameOf, seatsOf, residuo, accontoScaduto, myName, stopsOf } from './data.js';
import { eur, num, dateLong, hhmm, waNumber, fold } from './util.js';

const firstName = b => nameOf(b).split(' ')[0] || '';
/* fermata e orario del cliente, se la fermata ha l'orario */
function stopTime(b, t) {
  const f = fold(b.fermata_partenza).replace(/\bg\.?\s*co\b/g, 'garganico');
  const s = stopsOf(t).find(x => { const n = fold(x.nome).replace(/\bg\.?\s*co\b/g, 'garganico'); return f && (f.includes(n) || n.includes(f)); });
  return s && hhmm(s.orario) ? `${s.nome} alle ${hhmm(s.orario)}${s.luogo ? ' (' + s.luogo + ')' : ''}` : '';
}

/* sollecito: acconto se non ha pagato niente, saldo se ha già versato qualcosa */
export function reminderText(b) {
  const t = tripById(b.viaggio_id); if (!t) return '';
  const who = myName() || 'DELGROSSO Viaggi', seats = seatsOf(b), paid = num(b.pagato), res = residuo(b);
  const head = `Ciao ${firstName(b)}! Sono ${who} di DELGROSSO Viaggi 🚌`;
  const d = Number(String(t.data_partenza).slice(8, 10)), mese = dateLong(t.data_partenza).toLowerCase().split(' ').slice(-1)[0];
  const trip = `la gita «${tripName(t)}» ${d === 8 || d === 11 ? 'dell’' : 'del '}${d} ${mese}`;
  const posti = `${num(b.posti)} ${num(b.posti) === 1 ? 'posto' : 'posti'}${seats.length ? ' (n. ' + seats.join(', ') + ')' : ''}`;
  if (paid <= 0) {
    return `${head}\nTi scrivo per la prenotazione per ${trip}: ${posti}, totale ${eur(b.totale)}.\nManca ancora l'acconto: senza acconto, dopo 2 giorni dalla prenotazione i posti vengono svincolati.\nFammi sapere quando puoi passarlo. Grazie!`;
  }
  const st = stopTime(b, t);
  return `${head}\nTi ricordo il saldo per ${trip}: restano ${eur(res)} (totale ${eur(b.totale)}, hai già versato ${eur(paid)}).${st ? `\nPartenza da ${st}.` : ''}\nGrazie e a presto!`;
}
export function waHref(phone, text) {
  const n = waNumber(phone);
  if (!/^\d{11,15}$/.test(n)) return '';
  return 'https://wa.me/' + n + (text ? '?text=' + encodeURIComponent(text) : '');
}
export const needsReminder = b => !b.riserva_aziendale && residuo(b) > 0;
export { accontoScaduto };
