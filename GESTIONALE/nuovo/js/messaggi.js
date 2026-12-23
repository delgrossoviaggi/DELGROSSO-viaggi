/* Messaggi WhatsApp già scritti: si apre WhatsApp con il testo pronto, l'operatore preme invia.
   Nessun invio automatico. */
import { tripById, tripName, nameOf, seatsOf, residuo, accontoScaduto, myName, stopsOf, fullPay } from './data.js';
import { eur, num, dateLong, hhmm, waNumber, fold } from './util.js';
import { stopIndex, S, sentFor, stopContacts } from './data.js';
import { rpc, auth } from './api.js';
import { today, daysBetween, dateParts } from './util.js';

export const firstName = b => nameOf(b).split(' ')[0] || '';
/* fermata e orario del cliente, se la fermata ha l'orario */
function stopTime(b, t) {
  const f = fold(b.fermata_partenza).replace(/\bg\.?\s*co\b/g, 'garganico');
  const s = stopsOf(t).find(x => { const n = fold(x.nome).replace(/\bg\.?\s*co\b/g, 'garganico'); return f && (f.includes(n) || n.includes(f)); });
  return s && hhmm(s.orario) ? `${s.nome} alle ${hhmm(s.orario)}${s.luogo ? ' (' + s.luogo + ')' : ''}` : '';
}

/* sollecito: acconto se non ha pagato niente, saldo se ha già versato qualcosa */
/* a chi si passa l'acconto: il referente della fermata (Raffaele o Nicola) */
function accontoA(b) {
  const cs = stopContacts(b.fermata_partenza), me = String(myName() || '').toLowerCase();
  if (cs.length === 1 && me && cs[0].nome.toLowerCase() === me.split(' ')[0]) return 'Fammi sapere quando puoi passarlo.';
  return 'Puoi passarlo a ' + cs.map(c => c.nome + ' (' + c.tel + ')').join(' o a ') + '.';
}
export function reminderText(b) {
  const t = tripById(b.viaggio_id); if (!t) return '';
  const who = myName() || 'DELGROSSO Viaggi', seats = seatsOf(b), paid = num(b.pagato), res = residuo(b);
  const head = `Ciao ${firstName(b)}! Sono ${who} di DELGROSSO Viaggi 🚌`;
  const d = Number(String(t.data_partenza).slice(8, 10)), mese = dateLong(t.data_partenza).toLowerCase().split(' ').slice(-1)[0];
  const trip = `la gita «${tripName(t)}» ${d === 8 || d === 11 ? 'dell’' : 'del '}${d} ${mese}`;
  const posti = `${num(b.posti)} ${num(b.posti) === 1 ? 'posto' : 'posti'}${seats.length ? ' (n. ' + seats.join(', ') + ')' : ''}`;
  if (paid <= 0) {
    return `${head}\nTi scrivo per la prenotazione per ${trip}: ${posti}, totale ${eur(b.totale)}.\n${fullPay(t) ? 'Il posto si blocca solo con il pagamento intero, senza acconto: finché non arriva non è garantito e può essere dato ad altri.' : 'Manca ancora l\'acconto: senza acconto, dopo 2 giorni dalla prenotazione i posti vengono svincolati.'}\n${accontoA(b)} Grazie!`;
  }
  const st = stopTime(b, t);
  return `${head}\nTi ricordo il saldo per ${trip}: restano ${eur(res)} (totale ${eur(b.totale)}, hai già versato ${eur(paid)}).${st ? `\nPartenza da ${st}.` : ''}\nGrazie e a presto!`;
}
/* acconto in scadenza (oggi o domani): promemoria gentile prima che i posti si liberino */
export function scadenzaText(b, left) {
  const t = tripById(b.viaggio_id); if (!t) return '';
  const who = myName() || 'DELGROSSO Viaggi', seats = seatsOf(b);
  const d = Number(String(t.data_partenza).slice(8, 10)), mese = dateLong(t.data_partenza).toLowerCase().split(' ').slice(-1)[0];
  const trip = `la gita «${tripName(t)}» ${d === 8 || d === 11 ? 'dell’' : 'del '}${d} ${mese}`;
  const posti = `${num(b.posti)} ${num(b.posti) === 1 ? 'posto' : 'posti'}${seats.length ? ' (n. ' + seats.join(', ') + ')' : ''}`;
  return `Ciao ${firstName(b)}! Sono ${who} di DELGROSSO Viaggi 🚌\nTi ricordo ${fullPay(t) ? 'il pagamento' : 'l\'acconto'} per ${trip}: ${posti}, totale ${eur(b.totale)}.\n${fullPay(t) ? 'I posti si bloccano solo con il pagamento intero: paga subito, altrimenti possono essere dati ad altri.' : `Per tenere i posti l'acconto va dato entro ${left === 0 ? 'oggi' : 'domani'}: dopo, i posti vengono liberati per chi è in attesa.`}\n${accontoA(b)} Grazie!`;
}
export function waHref(phone, text) {
  const n = waNumber(phone);
  if (!/^\d{11,15}$/.test(n)) return '';
  return 'https://wa.me/' + n + (text ? '?text=' + encodeURIComponent(text) : '');
}
export const needsReminder = b => !b.riserva_aziendale && residuo(b) > 0;
export { accontoScaduto };

/* promemoria del giorno prima: dove e a che ora presentarsi, i posti, l'eventuale saldo */
function stopOf(b, t) { const i = stopIndex(b, t); return i >= 0 ? stopsOf(t)[i] : null; }
function quando(t) {
  const d = daysBetween(today(), t.data_partenza), p = dateParts(t.data_partenza);
  return d === 0 ? 'Oggi' : d === 1 ? 'Domani' : p.w.charAt(0).toUpperCase() + p.w.slice(1) + ' ' + p.d + ' ' + dateLong(t.data_partenza).split(' ').slice(-1)[0];
}
export function promemoriaText(b) {
  const t = tripById(b.viaggio_id); if (!t) return '';
  const s = stopOf(b, t), seats = seatsOf(b), res = residuo(b), who = myName() || 'DELGROSSO Viaggi';
  const ritrovo = s ? `Ritrovo a ${s.nome}${hhmm(s.orario) ? ' alle ' + hhmm(s.orario) : ''}${s.luogo ? ', ' + s.luogo : ''}.` : (b.fermata_partenza ? `Ritrovo a ${b.fermata_partenza}.` : '');
  return `Ciao ${firstName(b)}! ${quando(t)} si parte per «${tripName(t)}» 🚌\n${ritrovo}${seats.length ? `\nI tuoi posti: n. ${seats.join(', ')}.` : ''}${res > 0 && !b.riserva_aziendale ? `\nRestano da saldare ${eur(res)}.` : ''}\nBuon viaggio da ${who} e da tutta DELGROSSO Viaggi!`;
}
export function arrivoText(b, minuti) {
  const t = tripById(b.viaggio_id); if (!t) return '';
  const s = stopOf(b, t), dove = s ? s.nome : (b.fermata_partenza || 'alla fermata');
  return `Ciao ${firstName(b)}! Il bus DELGROSSO arriva a ${dove} tra circa ${minuti} minuti 🚌${s && s.luogo ? `\nCi vediamo a ${s.luogo}.` : ''}`;
}
/* registra che il messaggio è stato aperto (lo vede anche l'altro operatore) */
export function logSent(tipo, b) {
  if (!b) return;
  S.sent.unshift({ tipo, viaggio_id: b.viaggio_id, prenotazione_id: b.id, inviato_il: new Date().toISOString(), inviato_da: auth.me && auth.me.user_id });
  rpc('dg_whatsapp_registra_messaggio', { p_telefono: b.telefono, p_tipo: tipo, p_viaggio_id: b.viaggio_id, p_prenotazione_id: b.id }).catch(() => {});
}
export { sentFor };
