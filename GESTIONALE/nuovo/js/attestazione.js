/* ATTESTAZIONE PAYPAL di una prenotazione: un PDF che dice se il pagamento online è avvenuto oppure no.
   L'esito si legge da PayPal nel momento in cui si crea il documento (azione «attesta» di dg-paypal, sola lettura).
   È un documento DELGROSSO con i dati di PayPal, non la ricevuta di PayPal: lo dice il testo in fondo. */
import { get, fn } from './api.js';
import { eur, num, r2, titleCase } from './util.js';
import { pdfLib } from './legacy.js';
import { sharePdf } from './pdf.js';

const L = 42, R = 553, NAVY = [0.07, 0.16, 0.31], INK = [0.12, 0.19, 0.31], GREY = [0.39, 0.47, 0.59], RED = [0.72, 0.14, 0.14], GREEN = [0.08, 0.45, 0.25], AMBER = [0.7, 0.38, 0.02];
const quando = v => { const d = new Date(v); return v && !isNaN(d) ? d.toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'; };
const VIA = { card: 'carta', applepay: 'Apple Pay', googlepay: 'Google Pay', paypal: 'PayPal' };
const CODICI = { '0500': 'la banca non ha autorizzato', '1330': 'carta non valida', '5100': 'rifiuto generico della banca', '5110': 'codice CVV errato', '00N7': 'codice CVV errato', '5120': 'fondi insufficienti', '5400': 'carta scaduta', '5650': 'la banca chiedeva la conferma del titolare', '9500': 'rifiutata per sospetta frode', '9520': 'carta segnalata persa o rubata' };
const PRESO = /^(COMPLETED|REFUNDED|PARTIALLY_REFUNDED)$/;

/* esito complessivo, dai soli dati di PayPal */
export function esito(ordini) {
  const inc = ordini.flatMap(o => o.incassi || []), somma = l => r2(l.reduce((a, x) => a + num(x.importo), 0));
  const preso = somma(inc.filter(c => PRESO.test(c.stato))), reso = somma(ordini.flatMap(o => o.rimborsi || []).filter(x => x.stato === 'COMPLETED'));
  const tuttoReso = preso > 0 && (reso >= preso - 0.004 || inc.filter(c => PRESO.test(c.stato)).every(c => c.stato === 'REFUNDED'));
  if (tuttoReso) return { k: 'reso', t: 'PAGAMENTO EFFETTUATO E POI RIMBORSATO', s: `PayPal risulta aver incassato ${eur(preso)} e aver restituito l'intero importo.`, c: AMBER, preso, reso: preso };
  if (preso > 0) return { k: 'si', t: 'PAGAMENTO EFFETTUATO', s: `PayPal risulta aver incassato ${eur(preso)}${reso > 0 ? `, di cui ${eur(reso)} rimborsati` : ''}.`, c: GREEN, preso, reso };
  if (inc.some(c => c.stato === 'PENDING')) return { k: 'attesa', t: 'PAGAMENTO IN VERIFICA', s: 'PayPal sta ancora verificando il pagamento: non risulta ancora incassato.', c: AMBER, preso: 0, reso: 0 };
  if (inc.some(c => /DECLINED|FAILED/.test(c.stato))) return { k: 'no', t: 'PAGAMENTO NON EFFETTUATO', s: 'Il pagamento è stato tentato ma rifiutato: nessun importo risulta incassato.', c: RED, preso: 0, reso: 0 };
  return { k: 'no', t: 'PAGAMENTO NON EFFETTUATO', s: ordini.length ? 'Il pagamento è stato aperto ma non completato: nessun importo risulta incassato.' : 'Il cliente non ha mai avviato il pagamento online: nessun ordine PayPal per questa prenotazione.', c: RED, preso: 0, reso: 0 };
}
export function righe(o) {
  const out = [];
  for (const c of o.incassi || []) {
    if (PRESO.test(c.stato)) { out.push(['Incassato', `${eur(c.importo)} il ${quando(c.data)}`], ['Transazione PayPal', c.id]); if (c.commissione) out.push(['Commissione PayPal', `${eur(c.commissione)} (netto ${eur(c.netto)})`]); }
    else if (c.stato === 'PENDING') out.push(['Stato', 'in verifica'], ['Transazione PayPal', c.id]);
    else out.push(['Rifiutato', `${eur(c.importo)} il ${quando(c.data)}`], ['Motivo', (CODICI[c.codice] || 'non specificato') + (c.codice ? ` (codice ${c.codice})` : '')], ['Transazione PayPal', c.id]);
  }
  for (const x of o.rimborsi || []) out.push(['Rimborso', `${eur(x.importo)} il ${quando(x.data)}${x.stato === 'COMPLETED' ? '' : ', in corso'}`], ['Codice rimborso', x.id]);
  if (!(o.incassi || []).length) out.push(['Esito', o.stato === 'SCADUTO' ? 'non completato, ordine scaduto su PayPal' : o.stato === 'APPROVED' ? 'approvato dal cliente ma non incassato' : 'aperto ma non completato']);
  if (o.metodo || o.carta) out.push(['Metodo', (VIA[o.metodo] || 'PayPal') + (o.carta ? ` (${o.carta.replace(/ (\d{4})$/, ' che finisce con $1')})` : '')]);
  return out;
}
export function documento(b, viaggio, d) {
  const E = esito(d.ordini);
  return doc => {
    const row = (k, v) => { doc.ensure(16); doc.label(k, L + 8, doc.y, 9, false, GREY); doc.label(String(v), 190, doc.y, 9.5, true, INK); doc.y += 15; };
    const testo = (s, size, color) => { let line = ''; for (const w of String(s).split(' ')) { if ((line + ' ' + w).length * size * 0.5 > R - L) { doc.ensure(size + 5); doc.label(line, L, doc.y, size, false, color); doc.y += size + 3.5; line = w; } else line = line ? line + ' ' + w : w; } if (line) { doc.ensure(size + 5); doc.label(line, L, doc.y, size, false, color); doc.y += size + 3.5; } };
    doc.box(L, doc.y - 10, R - L, 30, E.c); doc.label(E.t, L + 12, doc.y + 9, 14, true, [1, 1, 1]); doc.y += 38;
    testo(E.s, 10.5, INK); doc.y += 8;
    doc.label('Prenotazione', L, doc.y, 11.5, true, NAVY); doc.y += 17;
    row('Cliente', titleCase(b.cliente_nome || b.cliente || 'Cliente'));
    if (viaggio) row('Viaggio', viaggio);
    row('Codice', b.id_prenotazione || String(b.id).slice(0, 8).toUpperCase());
    row('Prenotato il', quando(b.created_at)); row('Posti', b.posti || '-'); row('Importo da pagare', eur(b.totale)); row('Stato nel gestionale', b.stato || '-');
    doc.y += 8;
    d.ordini.forEach((o, i) => {
      doc.ensure(90); doc.rule(L, doc.y - 8, R - L); doc.y += 6;
      doc.label(d.ordini.length > 1 ? `Tentativo ${i + 1}` : 'Dati di PayPal', L, doc.y, 11.5, true, NAVY); doc.y += 17;
      row('Aperto il', quando(o.creato)); row('Ordine PayPal', o.ordine); righe(o).forEach(([k, v]) => row(k, v)); doc.y += 6;
    });
    doc.ensure(60); doc.rule(L, doc.y - 4, R - L); doc.y += 12;
    testo(d.ordini.length ? `Esito letto direttamente da PayPal il ${quando(d.letto)}. Il documento riporta i dati di PayPal e non sostituisce la ricevuta che PayPal manda per email a chi paga.` : `Controllo fatto il ${quando(d.letto)} sugli ordini creati dal sito per questa prenotazione.`, 8.5, GREY);
  };
}
export function attestazione(id) {
  sharePdf('Attestazione PayPal', async () => {
    const b = (await get('prenotazioni', { select: '*', id: 'eq.' + id }))[0];
    if (!b) throw new Error('Prenotazione non trovata: aggiorna.');
    const d = await fn('dg-paypal', { action: 'attesta', bookingId: id });
    if (!d || !d.success) throw new Error((d && d.error) || 'PayPal non risponde: riprova.');
    const t = b.viaggio_id ? (await get('viaggi', { select: 'titolo,data_partenza', id: 'eq.' + b.viaggio_id }).catch(() => []))[0] : null;
    const viaggio = t ? titleCase(String(t.titolo || '').replace(/\s*\d{1,2}\/\d{1,2}\/\d{4}\s*$/, '')) + ' - ' + String(t.data_partenza || '').split('-').reverse().join('/') : '';
    const P = await pdfLib();
    if (!P || !P.makeCustomPdf) throw new Error('Generatore PDF non aggiornato: ricarica la pagina.');
    const E = esito(d.ordini), who = titleCase(b.cliente_nome || b.cliente || 'Cliente');
    const bytes = P.makeCustomPdf('ATTESTAZIONE PAGAMENTO', 'PAGAMENTO ONLINE CON PAYPAL', documento(b, viaggio, d));
    return { url: URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), name: `Attestazione_PayPal_${who}_${E.k === 'no' ? 'non_pagato' : E.k === 'si' ? 'pagato' : E.k === 'reso' ? 'rimborsato' : 'in_verifica'}`, who, tel: b.telefono,
      text: `Ciao ${who.split(' ')[0]}! Ti mando l'attestazione del pagamento online${viaggio ? ' per ' + viaggio : ''}: ${E.t.toLowerCase()}.\nDELGROSSO Viaggi` };
  });
}
