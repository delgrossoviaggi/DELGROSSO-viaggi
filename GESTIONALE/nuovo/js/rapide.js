/* AZIONI RAPIDE: il tasto «+» in basso, sempre a portata da ogni pagina.
   Le cose di ogni giorno con un tocco: prenotare, incassare, spese, contanti, gita nuova, cliente nuovo.
   Le funzioni sono le stesse di prima (stessi pannelli, stesse regole del database): qui cambia solo da dove si aprono. */
import { S, tripById, tripName, nameOf, residuo, seatsOf, tripGroups, tripStats } from './data.js';
import { esc, eur, num, fold, today, dateShort, plural, phoneDigits } from './util.js';
import { ic, sheet, closeSheet } from './ui.js';
import { sharedActions, newBooking } from './prenota.js';
import { messageSheet } from './messaggio.js';
import { openSearch } from './cerca.js';
import { newClientSheet, nuovoClienteActions } from './nuovocliente.js';
import { payLinkActions } from './pagalink.js';
import { transferSheet, transferOk, spesaGenSheet, sgPick, spesaGenOk, entrataSheet, enPick, entrataOk, other } from './conti.js';

const Q = { q: '' };
const TASKS = [
  ['prenota', 'plus', 'Nuova prenotazione', 'Scegli la gita, poi nome e posti'],
  ['daMsg', 'chat', 'Prenota da un messaggio', 'Incolli il messaggio WhatsApp del cliente'],
  ['incasso', 'money', 'Incassa acconto o saldo', 'Cerchi il cliente e registri quanto ha dato'],
  ['spesa', 'down', 'Segna una spesa', 'Pagata con i contanti della tua cassa o con altro'],
  ['entrata', 'plus', 'Nuova entrata', 'Soldi in più che non sono una prenotazione'],
  ['consegna', 'swap', 'Consegna contanti', 'Passi i contanti al collega'],
  ['gita', 'bus', 'Nuova gita', 'Crea la partenza e mettila sul sito'],
  ['cliente', 'people', 'Nuovo cliente', 'In rubrica anche senza prenotazione'],
  ['cerca', 'search', 'Cerca', 'Gite, clienti, prenotazioni, ricevute']
];

export function quickSheet() {
  const o = other();
  sheet(`<ul class="qk">${TASKS.filter(([k]) => k !== 'consegna' || o).map(([k, i, l, w]) => `<li><button data-act="qk" data-v="${k}"><span class="qk-ic">${ic(i)}</span><span class="qk-t"><b>${esc(k === 'consegna' && o ? 'Consegna contanti a ' + cap1(o.nome || o.username) : l)}</b><small>${esc(w)}</small></span>${ic('next', 'qk-go')}</button></li>`).join('')}</ul>`, { title: 'Cosa devi fare?' });
}
const cap1 = s => String(s || '').toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase());

/* scegli la gita per la prenotazione: solo i bus con posti liberi, in ordine di data */
function tripPick() {
  const buses = tripGroups(S.trips.filter(t => t.data_partenza >= today())).flatMap(g => g.buses).filter(t => tripStats(t).free > 0);
  sheet(buses.length ? `<ul class="pick-trips">${buses.map(t => `<li><button class="pt" data-act="qkTrip" data-id="${t.id}"><span class="pt-d">${esc(dateShort(t.data_partenza))}</span><span class="pt-t"><b>${esc(tripName(t))}</b><small>${plural(tripStats(t).free, 'posto libero', 'posti liberi')}${num(t.bis_numero) > 1 ? ', bus ' + num(t.bis_numero) : ''}</small></span>${ic('next')}</button></li>`).join('')}</ul>`
    : '<p class="muted">Tutte le partenze in programma sono piene.</p>', { title: 'Nuova prenotazione: quale gita?' });
}

/* incasso: chi deve ancora pagare, si cerca per nome, telefono o gita */
function debtors() {
  const t0 = today();
  return S.bookings.filter(b => { const t = tripById(b.viaggio_id); return t && t.data_partenza >= addDaysSafe(t0, -3) && residuo(b) > 0 && !b.riserva_aziendale && !/annull/i.test(String(b.stato || '')); })
    .map(b => ({ b, t: tripById(b.viaggio_id) }))
    .sort((a, x) => String(a.t.data_partenza).localeCompare(String(x.t.data_partenza)) || nameOf(a.b).localeCompare(nameOf(x.b), 'it'));
}
const addDaysSafe = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
function payList() {
  const q = fold(Q.q).trim(), d = q.replace(/\D/g, '');
  const xs = debtors().filter(({ b, t }) => !q || (d.length >= 4 && !/[a-z]/.test(q) ? phoneDigits(b.telefono).includes(d) : fold(nameOf(b) + ' ' + tripName(t) + ' ' + seatsOf(b).join(' ')).includes(q)));
  return xs.length ? `<ul class="qk-pay">${xs.slice(0, 40).map(({ b, t }) => `<li><button data-act="incassa" data-id="${b.id}"><span class="qp-who"><b>${esc(nameOf(b))}</b><small>${esc(tripName(t))} ${esc(dateShort(t.data_partenza))}${seatsOf(b).length ? ', posti ' + esc(seatsOf(b).slice(0, 6).join(' ')) : ''}</small></span><span class="qp-amt"><b>${eur(residuo(b))}</b><small>${num(b.pagato) > 0 ? 'saldo' : 'da pagare'}</small></span></button></li>`).join('')}</ul>${xs.length > 40 ? `<p class="muted small">Ne vedi 40 su ${xs.length}: scrivi il nome per trovare gli altri.</p>` : ''}`
    : `<p class="muted">${q ? 'Nessuno con «' + esc(Q.q) + '» deve ancora pagare.' : 'Nessuno deve pagare sulle partenze in programma.'}</p>`;
}
function paySearch() {
  Q.q = '';
  sheet(`<label class="search">${ic('search')}<input type="search" id="qkPayQ" placeholder="Nome, telefono, gita o posto" aria-label="Cerca chi deve pagare" autocomplete="off"></label>
    <p class="muted small">Chi prenota dal sito paga online: qui ci sono le prenotazioni fatte da voi con acconto o saldo ancora da incassare.</p>
    <div id="qkPayOut">${payList()}</div>`, { title: 'Incassa acconto o saldo' });
  const inp = document.getElementById('qkPayQ');
  if (inp) inp.addEventListener('input', () => { Q.q = inp.value; const o = document.getElementById('qkPayOut'); if (o) o.innerHTML = payList(); });
}

/* le azioni dei pannelli che si aprono da qui valgono in tutte le pagine */
export function globalActions(go) {
  return {
    ...sharedActions,
    ...nuovoClienteActions,
    ...payLinkActions,
    fab() { quickSheet(); },
    qk(el, ctx) {
      const v = el.dataset.v;
      if (v === 'prenota') return tripPick();
      if (v === 'daMsg') { closeSheet(); return messageSheet(); }
      if (v === 'incasso') return paySearch();
      if (v === 'spesa') return spesaGenSheet();
      if (v === 'entrata') return entrataSheet();
      if (v === 'consegna') return transferSheet();
      if (v === 'cliente') return newClientSheet();
      if (v === 'cerca') { closeSheet(); return openSearch(); }
      if (v === 'gita') { closeSheet(); return go('gita', ctx); }
    },
    qkTrip(el) { closeSheet(); newBooking(el.dataset.id); },
    trOk(el, ctx) { return transferOk(el, ctx); },
    sgCat(el) { return sgPick(el, 'cat'); }, sgMet(el) { return sgPick(el, 'met'); }, sgOk(el, ctx) { return spesaGenOk(el, ctx); },
    enCat(el) { return enPick(el, 'cat'); }, enMet(el) { return enPick(el, 'met'); }, enOk(el, ctx) { return entrataOk(el, ctx); }
  };
}
