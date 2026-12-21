/* PDF DEL SINGOLO BUS, pronti con un tocco:
   - lista semplice per fermata (chi sale, telefono, posti, quanto deve ancora pagare, note);
   - conti del bus con i controlli (pagato = pagamenti, posti doppi, quote passate, spese).
   Si costruiscono nel browser con il generatore offline del gestionale (suite/pdf-report.js):
   stesso logo ufficiale, nessun servizio esterno. Non modificano niente. */
import { S, busGroup, busNo, busName, tripName, stopsOf, stopPrice, nameOf, seatsOf, residuo, active } from './data.js';
import { stopGroups, alertText } from './foglio.js';
import { get, auth } from './api.js';
import { num, r2, hhmm, titleCase } from './util.js';
import { pdfLib } from './legacy.js';
import { sharePdf } from './pdf.js';

const NAVY = [0.07, 0.16, 0.31], INK = [0.12, 0.19, 0.31], GREY = [0.39, 0.47, 0.59], ORANGE = [0.76, 0.38, 0.02];
const RED = [0.72, 0.14, 0.14], GREEN = [0.08, 0.45, 0.25], BAND = [0.91, 0.94, 0.99], ZEBRA = [0.967, 0.978, 0.993], HEAD = [0.86, 0.9, 0.97];
const L = 42, R = 553;                       /* margini della pagina A4 (595 punti) */

/* larghezze dei caratteri Helvetica (per allineare a destra e andare a capo senza tagliare le parole) */
const WN = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
const WB = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
const plain = s => String(s ?? '').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
const width = (s, size, bold) => { let w = 0; for (const ch of plain(s)) { const c = ch.normalize('NFD').charCodeAt(0); w += (c >= 32 && c <= 126 ? (bold ? WB : WN)[c - 32] : 556); } return w * size / 1000; };
function wrap(s, maxW, size, bold, maxLines = 99) {
  const words = plain(s).split(' ').filter(Boolean), out = []; let line = '';
  for (const w of words) {
    const tryLine = line ? line + ' ' + w : w;
    if (width(tryLine, size, bold) <= maxW || !line) line = tryLine; else { out.push(line); line = w; }
  }
  if (line) out.push(line);
  if (out.length > maxLines) { const cut = out.slice(0, maxLines); let last = cut[maxLines - 1]; while (last && width(last + '…', size, bold) > maxW) last = last.slice(0, -1); cut[maxLines - 1] = last + '…'; return cut; }
  return out;
}
/* euro con il punto delle migliaia anche sotto i 10.000 (1.090,00 €) */
const eu = v => { const n = r2(num(v)), [i, d] = Math.abs(n).toFixed(2).split('.'); return (n < 0 ? '-' : '') + i.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + d + ' €'; };
const dmy = iso => { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; };
const nowIt = () => new Date().toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const right = (doc, s, x, y, size = 9, bold = false, color = INK) => doc.label(s, x - width(s, size, bold), y, size, bold, color);
const busTitle = t => { const g = busGroup(t); return (g.length > 1 ? 'Bus ' + busNo(t) : 'Bus') + (busName(t) ? ' - ' + busName(t) : ''); };
const fileSafe = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '');
/* posti numerati in ordine, scritti in breve: 1-8, 11, 12 */
function seatText(list) {
  const n = list.map(Number).filter(x => x > 0).sort((a, b) => a - b), out = [];
  for (let i = 0; i < n.length; i++) { let j = i; while (j + 1 < n.length && n[j + 1] === n[j] + 1) j++; out.push(j - i >= 2 ? n[i] + '-' + n[j] : n.slice(i, j + 1).join(', ')); i = j; }
  return out.join(', ');
}
function freeSeatsOf(t) {
  const used = new Set(S.bookings.filter(b => b.viaggio_id === t.id && active(b)).flatMap(b => seatsOf(b).map(Number)));
  const cap = num(t.posti_totali), free = [];
  for (let i = 1; i <= cap; i++) if (!used.has(i)) free.push(i);
  return free;
}
async function build(kind, sub, fn) {
  const P = await pdfLib();
  if (!P || !P.makeCustomPdf) throw new Error('Generatore PDF non aggiornato: ricarica la pagina e riprova.');
  return P.makeCustomPdf(kind, sub, fn);
}
const asFile = (bytes, name, text) => ({ url: URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })), name, who: '', tel: '', text });

/* ================= LISTA SEMPLICE PER FERMATA ================= */
export function listaBusDoc(t) {
  const { groups, alerts, all } = stopGroups(t);
  const pax = all.reduce((a, b) => a + num(b.posti), 0), due = r2(all.reduce((a, b) => a + residuo(b), 0)), free = freeSeatsOf(t);
  return doc => {
    doc.label(plain(tripName(t)) + ' - ' + dmy(t.data_partenza), L, doc.y, 13, true, NAVY); doc.y += 16;
    doc.label(busTitle(t) + (num(t.posti_totali) ? ' - ' + num(t.posti_totali) + ' posti' : ''), L, doc.y, 9, false, GREY); doc.y += 14;
    doc.box(L, doc.y - 10, R - L, 30, BAND);
    doc.label('Passeggeri: ' + pax, L + 8, doc.y + 4, 10, true, NAVY);
    doc.label('Posti liberi: ' + (free.length ? seatText(free) : 'nessuno'), L + 120, doc.y + 4, 9, false, INK);
    right(doc, 'Da incassare: ' + eu(due), R - 8, doc.y + 4, 10, true, due > 0 ? RED : GREEN);
    doc.y += 34;
    const head = () => {
      doc.ensure(24); doc.box(L, doc.y - 9, R - L, 17, HEAD);
      doc.label('Nome', L + 6, doc.y + 2, 7.5, true); doc.label('Telefono', 214, doc.y + 2, 7.5, true);
      right(doc, 'Pers.', 330, doc.y + 2, 7.5, true); doc.label('Posti', 342, doc.y + 2, 7.5, true); right(doc, 'Da incassare', R - 6, doc.y + 2, 7.5, true);
      doc.y += 16;
    };
    for (const g of groups) {
      if (!g.bs.length && !g.fromNotes.length) continue;
      const n = g.bs.reduce((a, b) => a + num(b.posti), 0);
      doc.ensure(60); doc.y += 4;
      doc.box(L, doc.y - 12, R - L, 22, [0.07, 0.16, 0.31]);
      doc.label(plain(g.s.nome || 'Fermata') + (hhmm(g.s.orario) ? '  -  ore ' + hhmm(g.s.orario) : ''), L + 8, doc.y + 3, 10.5, true, [1, 1, 1]);
      right(doc, n + (n === 1 ? ' persona' : ' persone'), R - 8, doc.y + 3, 9.5, true, [1, 1, 1]);
      doc.y += 20; head();
      g.bs.slice().sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'it')).forEach((b, i) => {
        const names = wrap(nameOf(b), 162, 9, true, 2), seats = wrap(seatText(seatsOf(b)) || 'da assegnare', 120, 8.5, false, 2);
        const note = plain(b.note) ? wrap(b.note, R - L - 22, 7.5, false, 3) : [];
        const h = Math.max(names.length, seats.length) * 11 + note.length * 9.5 + 7;
        doc.ensure(h + 2);
        if (i % 2 === 0) doc.box(L, doc.y - 9, R - L, h, ZEBRA);
        names.forEach((s, k) => doc.label(s, L + 6, doc.y + 2 + k * 11, 9, true));
        doc.label(plain(b.telefono || '-'), 214, doc.y + 2, 8.5, false);
        right(doc, String(num(b.posti)), 330, doc.y + 2, 9, true);
        seats.forEach((s, k) => doc.label(s, 342, doc.y + 2 + k * 11, 8.5, false));
        const r = residuo(b); right(doc, r > 0 ? eu(r) : 'saldato', R - 6, doc.y + 2, 9, r > 0, r > 0 ? RED : GREEN);
        const top = doc.y + 2 + Math.max(names.length, seats.length) * 11;
        note.forEach((s, k) => doc.label(s, L + 14, top + k * 9.5, 7.5, false, ORANGE));
        doc.y += h;
      });
      for (const { b } of g.fromNotes) {
        const lines = wrap('Dalla nota: ' + nameOf(b) + ' (prenotato a ' + (b.fermata_partenza || '?') + ') sale anche qui. Controlla quanti.', R - L - 14, 8, false, 2);
        doc.ensure(lines.length * 10 + 6); lines.forEach(s => { doc.label(s, L + 6, doc.y + 2, 8, false, ORANGE); doc.y += 10; }); doc.y += 2;
      }
      doc.y += 6;
    }
    if (alerts.length) {
      doc.ensure(40); doc.y += 6; doc.label('Da controllare (note con altre fermate)', L, doc.y, 10.5, true, NAVY); doc.y += 14;
      for (const { b, x } of alerts) for (const s of wrap('- ' + alertText(b, t, x), R - L - 6, 8, false, 3)) { doc.ensure(12); doc.label(s, L + 4, doc.y, 8, false, ORANGE); doc.y += 11; }
    }
    doc.ensure(30); doc.y += 8; doc.rule(L, doc.y - 8, R - L);
    doc.label('Totale passeggeri: ' + pax + '   -   Da incassare: ' + eu(due), L, doc.y + 4, 10, true, NAVY);
    doc.label('Generata il ' + nowIt() + ' dai dati del gestionale.', L, doc.y + 18, 7.5, false, GREY); doc.y += 26;
  };
}
export function listaBusPdf(t) {
  sharePdf('Lista per fermata', async () => {
    const bytes = await build('LISTA PASSEGGERI', 'PER FERMATA - ' + busTitle(t).toUpperCase(), listaBusDoc(t));
    return asFile(bytes, 'Lista_passeggeri_' + fileSafe(tripName(t)) + '_' + t.data_partenza + (busGroup(t).length > 1 ? '_Bus' + busNo(t) : ''), `Lista passeggeri per fermata «${tripName(t)}» ${dmy(t.data_partenza)}, ${busTitle(t)}.`);
  });
}

/* ================= CONTI DEL BUS CON I CONTROLLI ================= */
const isRefund = p => /rimbors/i.test(String(p.tipo || ''));
const voidPay = p => /annull|storn|rifiutat|failed|bozza/i.test(String(p.stato || '')) || !(num(p.importo) > 0);
const sign = p => isRefund(p) ? -Math.abs(num(p.importo)) : Math.abs(num(p.importo));
const opName = (id, fb) => { const o = auth.operators.find(x => x.user_id === id); return o ? titleCase(o.nome || o.username) : titleCase(fb || 'Non indicato'); };

export async function loadBusAccounts(t) {
  const bks = await get('prenotazioni', { select: 'id,cliente_nome,cliente,posti,totale,pagato,stato,note,fermata_partenza,riserva_aziendale,posti_selezionati', viaggio_id: 'eq.' + t.id, limit: '1000' });
  const ids = (bks || []).map(b => b.id);
  const [pays, seats, eco] = await Promise.all([
    ids.length ? get('pagamenti', { select: 'id,prenotazione_id,importo,tipo,stato,metodo,metodo_pagamento,data_pagamento,created_at,incassato_da,incassato_da_user_id,receipt_number', prenotazione_id: 'in.(' + ids.join(',') + ')', order: 'data_pagamento.asc,created_at.asc', limit: '3000' }) : [],
    get('prenotazione_posti', { select: 'prenotazione_id,posto', viaggio_id: 'eq.' + t.id, limit: '3000' }).catch(() => null),
    get('economia_movimenti', { select: 'id,tipo,categoria,descrizione,importo,metodo,operatore,origine,pagamento_id,created_at', viaggio_id: 'eq.' + t.id, limit: '500' }).catch(() => [])
  ]);
  const pids = (pays || []).map(p => p.id);
  const qt = pids.length ? await get('dg_quote_transfers_v61', { select: 'pagamento_id,da_operatore_user_id,a_operatore_user_id,importo', tipo_origine: 'eq.viaggio', pagamento_id: 'in.(' + pids.join(',') + ')', limit: '3000' }).catch(() => []) : [];
  return { bks: bks || [], pays: pays || [], seats, eco: eco || [], qt: qt || [] };
}

/* tutti i conti e i controlli del bus, senza disegnare niente (servono anche alle prove) */
export function busAccounts(t, D) {
  const act = D.bks.filter(b => active(b) && !b.riserva_aziendale), canc = D.bks.filter(b => !active(b));
  const good = D.pays.filter(p => !voidPay(p)), byB = new Map();
  for (const p of good) byB.set(p.prenotazione_id, r2((byB.get(p.prenotazione_id) || 0) + sign(p)));
  const incassato = r2(good.reduce((a, p) => a + sign(p), 0));
  const tot = r2(act.reduce((a, b) => a + num(b.totale), 0)), paidAct = r2(act.reduce((a, b) => a + num(b.pagato), 0));
  const due = r2(act.reduce((a, b) => a + residuo(b), 0)), pax = act.reduce((a, b) => a + num(b.posti), 0);
  const kept = canc.filter(b => (byB.get(b.id) || 0) > 0.004).map(b => ({ b, amt: byB.get(b.id) }));
  /* chi ha incassato, quote passate e quote finali per operatore */
  const ops = new Map(), add = (id, name, k, v) => { const key = id || 'x:' + (name || ''); if (!ops.has(key)) ops.set(key, { name: opName(id, name), inc: 0, dato: 0, ricevuto: 0 }); ops.get(key)[k] = r2(ops.get(key)[k] + v); };
  for (const p of good) add(p.incassato_da_user_id, p.incassato_da, 'inc', sign(p));
  for (const x of D.qt) { add(x.da_operatore_user_id, '', 'dato', num(x.importo)); add(x.a_operatore_user_id, '', 'ricevuto', num(x.importo)); }
  const opRows = [...ops.values()].map(o => ({ ...o, quota: r2(o.inc - o.dato + o.ricevuto) })).filter(o => o.inc || o.dato || o.ricevuto);
  const spese = D.eco.filter(e => /uscita/i.test(e.tipo) && !e.pagamento_id && !/^automatic/i.test(String(e.origine || '')));
  const speseTot = r2(spese.reduce((a, e) => a + Math.abs(num(e.importo)), 0));
  /* controlli */
  const checks = [];
  const mism = D.bks.filter(b => Math.abs(num(b.pagato) - (byB.get(b.id) || 0)) > 0.004);
  checks.push(mism.length ? { ok: false, t: 'Pagato e pagamenti non coincidono per ' + mism.map(b => nameOf(b) + ' (' + eu(b.pagato) + ' scritto, ' + eu(byB.get(b.id) || 0) + ' nei pagamenti)').join('; ') + '.' }
    : { ok: true, t: 'Il «pagato» di ogni prenotazione coincide con i suoi pagamenti (' + eu(r2(D.bks.reduce((a, b) => a + num(b.pagato), 0))) + ' = ' + eu(incassato) + ').' });
  const seatList = b => D.seats ? D.seats.filter(s => s.prenotazione_id === b.id).map(s => String(s.posto)) : seatsOf(b);
  const owner = new Map(), dup = new Set();
  for (const b of act) for (const s of seatList(b)) { if (owner.has(s) && owner.get(s) !== b.id) dup.add(s); owner.set(s, b.id); }
  checks.push(dup.size ? { ok: false, t: 'Posti assegnati a due prenotazioni: ' + [...dup].sort((a, b) => a - b).join(', ') + '.' } : { ok: true, t: 'Nessun posto assegnato due volte.' });
  const wrongSeats = act.filter(b => seatList(b).length !== num(b.posti));
  checks.push(wrongSeats.length ? { ok: false, t: 'Posti diversi dalle persone: ' + wrongSeats.map(b => nameOf(b) + ' (' + num(b.posti) + ' persone, ' + (seatList(b).length ? seatList(b).length + ' posti' : 'nessun posto') + ')').join('; ') + '.' } : { ok: true, t: 'Ogni prenotazione ha tanti posti quante persone.' });
  const over = act.filter(b => num(b.pagato) > num(b.totale) + 0.004);
  if (over.length) checks.push({ ok: false, t: 'Pagato più del totale: ' + over.map(b => nameOf(b) + ' (' + eu(b.pagato) + ' su ' + eu(b.totale) + ')').join('; ') + '.' });
  const offPrice = act.filter(b => { const p = stopPrice(t, b.fermata_partenza); return p > 0 && Math.abs(num(b.totale) - p * num(b.posti)) > 0.004; });
  checks.push(offPrice.length ? { ok: null, t: 'Totale diverso dal prezzo per persona (sconti, gratuità o quote trattenute): ' + offPrice.map(b => nameOf(b) + ' ' + eu(b.totale) + ' per ' + num(b.posti)).join('; ') + '.' } : { ok: true, t: 'Tutti i totali seguono il prezzo per persona.' });
  const opSum = r2(opRows.reduce((a, o) => a + o.quota, 0));
  checks.push(Math.abs(opSum - incassato) > 0.004 ? { ok: false, t: 'Le quote degli operatori (' + eu(opSum) + ') non tornano con l\'incassato (' + eu(incassato) + ').' } : { ok: true, t: 'Le quote degli operatori sommano all\'incassato (' + eu(incassato) + ').' });
  const noRec = good.filter(p => !p.receipt_number);
  if (noRec.length) checks.push({ ok: null, t: noRec.length + (noRec.length === 1 ? ' pagamento senza numero di ricevuta.' : ' pagamenti senza numero di ricevuta.') });
  if (kept.length) checks.push({ ok: null, t: 'Prenotazioni annullate con soldi pagati: ' + kept.map(x => nameOf(x.b) + ' ' + eu(x.amt)).join('; ') + '. Controlla la nota: trattenuti o da restituire.' });
  return { act, canc, kept, good, byB, incassato, tot, paidAct, due, pax, opRows, spese, speseTot, checks, free: freeSeatsOf(t) };
}

export function contiBusDoc(t, D) {
  const A = busAccounts(t, D);
  return doc => {
    doc.label(plain(tripName(t)) + ' - ' + dmy(t.data_partenza), L, doc.y, 13, true, NAVY); doc.y += 16;
    doc.label(busTitle(t) + '  -  aggiornata il ' + nowIt(), L, doc.y, 9, false, GREY); doc.y += 16;
    /* tre riquadri */
    const bw = (R - L - 16) / 3, boxes = [['INCASSATO', eu(A.incassato), A.good.length + ' pagamenti', GREEN], ['DA INCASSARE', eu(A.due), A.due > 0 ? 'da chi non ha saldato' : 'tutti in regola', A.due > 0 ? RED : GREEN], ['PASSEGGERI', String(A.pax), A.free.length ? 'liberi: ' + seatText(A.free) : 'bus pieno', NAVY]];
    boxes.forEach(([k, v, s, c], i) => { const x = L + i * (bw + 8); doc.box(x, doc.y - 8, bw, 50, BAND); doc.label(k, x + 8, doc.y + 4, 7.5, true, GREY); doc.label(v, x + 8, doc.y + 22, 15, true, c); doc.label(wrap(s, bw - 14, 7, false, 1)[0] || '', x + 8, doc.y + 35, 7, false, GREY); });
    doc.y += 56;
    const section = s => { doc.ensure(44); doc.y += 6; doc.label(s, L, doc.y, 11, true, NAVY); doc.rule(L, doc.y + 5, R - L, [0.07, 0.16, 0.31]); doc.y += 18; };
    const thead = cols => { doc.ensure(22); doc.box(L, doc.y - 9, R - L, 16, HEAD); cols.forEach(([s, x, al]) => al === 'r' ? right(doc, s, x, doc.y + 2, 7.5, true) : doc.label(s, x, doc.y + 2, 7.5, true)); doc.y += 15; };
    /* prenotazioni */
    section('Prenotazioni del bus (' + A.act.length + ')');
    thead([['Nome', L + 6], ['Pers.', 222, 'r'], ['Totale', 288, 'r'], ['Pagato', 350, 'r'], ['Resta', 410, 'r'], ['Nota', 420]]);
    A.act.slice().sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'it')).forEach((b, i) => {
      const nm = wrap(nameOf(b), 158, 8.5, true, 2), nt = plain(b.note) ? wrap(b.note, R - 424, 6.8, false, 3) : [];
      const h = Math.max(nm.length * 10.5, nt.length * 8.2) + 6; doc.ensure(h + 2);
      if (i % 2 === 0) doc.box(L, doc.y - 8, R - L, h, ZEBRA);
      nm.forEach((s, k) => doc.label(s, L + 6, doc.y + 2 + k * 10.5, 8.5, true));
      right(doc, String(num(b.posti)), 222, doc.y + 2, 8.5); right(doc, eu(b.totale), 288, doc.y + 2, 8.5); right(doc, eu(b.pagato), 350, doc.y + 2, 8.5);
      const r = residuo(b); right(doc, r > 0 ? eu(r) : '-', 410, doc.y + 2, 8.5, r > 0, r > 0 ? RED : GREY);
      nt.forEach((s, k) => doc.label(s, 420, doc.y + 1.5 + k * 8.2, 6.8, false, ORANGE));
      doc.y += h;
    });
    doc.ensure(20); doc.box(L, doc.y - 8, R - L, 16, BAND);
    doc.label('Totale', L + 6, doc.y + 3, 8.5, true); right(doc, String(A.pax), 222, doc.y + 3, 8.5, true); right(doc, eu(A.tot), 288, doc.y + 3, 8.5, true); right(doc, eu(A.paidAct), 350, doc.y + 3, 8.5, true); right(doc, eu(A.due), 410, doc.y + 3, 8.5, true, A.due > 0 ? RED : GREEN);
    doc.y += 20;
    if (A.canc.length) {
      const lines = A.canc.map(b => nameOf(b) + ' (' + num(b.posti) + ')' + ((A.byB.get(b.id) || 0) > 0.004 ? ': ' + eu(A.byB.get(b.id)) + ' pagati' : ': niente pagato'));
      for (const s of wrap('Annullate: ' + lines.join('; ') + '.', R - L - 4, 7.8, false, 6)) { doc.ensure(11); doc.label(s, L + 2, doc.y + 2, 7.8, false, GREY); doc.y += 10; }
      doc.y += 4;
    }
    /* pagamenti */
    section('Pagamenti registrati (' + A.good.length + ')');
    thead([['Data', L + 6], ['Cliente', 98], ['Tipo', 262], ['Ricevuta', 318], ['Importo', 468, 'r'], ['Incassato da', 478]]);
    const bn = new Map(D.bks.map(b => [b.id, b]));
    A.good.forEach((p, i) => {
      doc.ensure(14); if (i % 2 === 0) doc.box(L, doc.y - 8, R - L, 13, ZEBRA);
      const b = bn.get(p.prenotazione_id);
      doc.label(dmy(p.data_pagamento || p.created_at), L + 6, doc.y + 1.5, 7.8); doc.label(wrap(b ? nameOf(b) : 'Prenotazione', 158, 7.8, false, 1)[0], 98, doc.y + 1.5, 7.8);
      doc.label(plain(p.tipo || '').slice(0, 12), 262, doc.y + 1.5, 7.8); doc.label(String(p.receipt_number || '-').replace(/^DG-RCP-\d{4}-/, 'n. '), 318, doc.y + 1.5, 7.8);
      right(doc, eu(sign(p)), 468, doc.y + 1.5, 7.8, true, isRefund(p) ? RED : INK); doc.label(opName(p.incassato_da_user_id, p.incassato_da), 478, doc.y + 1.5, 7.8);
      doc.y += 13;
    });
    doc.ensure(18); doc.box(L, doc.y - 8, R - L, 15, BAND); doc.label('Totale pagamenti', L + 6, doc.y + 2.5, 8.5, true); right(doc, eu(A.incassato), 468, doc.y + 2.5, 8.5, true); doc.y += 20;
    /* chi ha i soldi */
    section('Chi ha incassato e quote');
    for (const o of A.opRows) {
      const s = o.name + ': incassato ' + eu(o.inc) + (o.dato ? ', quote passate al collega ' + eu(o.dato) : '') + (o.ricevuto ? ', quote ricevute ' + eu(o.ricevuto) : '') + '.';
      for (const l of wrap(s, R - L - 120, 8.5, false, 2)) { doc.ensure(13); doc.label(l, L + 4, doc.y + 2, 8.5); doc.y += 11; }
      right(doc, 'quota ' + eu(o.quota), R - 4, doc.y - 9, 9, true, NAVY); doc.y += 3;
    }
    if (!A.opRows.length) { doc.label('Nessun incasso registrato.', L + 4, doc.y + 2, 8.5, false, GREY); doc.y += 14; }
    /* spese */
    section('Spese del bus');
    if (A.spese.length) {
      for (const e of A.spese) { doc.ensure(13); doc.label(plain((e.categoria || 'Spesa') + (e.descrizione && e.descrizione !== e.categoria ? ': ' + e.descrizione : '') + (e.operatore ? ' (' + titleCase(e.operatore) + ')' : '')).slice(0, 90), L + 4, doc.y + 2, 8.5); right(doc, eu(Math.abs(num(e.importo))), R - 4, doc.y + 2, 8.5, true, RED); doc.y += 12; }
      doc.ensure(16); doc.label('Incassato meno spese', L + 4, doc.y + 4, 9, true, NAVY); right(doc, eu(r2(A.incassato - A.speseTot)), R - 4, doc.y + 4, 9.5, true, NAVY); doc.y += 18;
    } else { doc.label('Nessuna spesa registrata su questo bus (le spese della gita intera possono essere sul bus 1).', L + 4, doc.y + 2, 8, false, GREY); doc.y += 14; }
    /* controlli */
    section('Controlli fatti');
    for (const c of A.checks) {
      const tag = c.ok === true ? 'OK' : c.ok === false ? 'DA VERIFICARE' : 'DA SAPERE', col = c.ok === true ? GREEN : c.ok === false ? RED : ORANGE;
      const lines = wrap(c.t, R - L - 96, 8.2, false, 6); doc.ensure(lines.length * 10.5 + 4);
      doc.label(tag, L + 4, doc.y + 2, 7.8, true, col); lines.forEach((s, k) => doc.label(s, L + 90, doc.y + 2 + k * 10.5, 8.2)); doc.y += lines.length * 10.5 + 4;
    }
  };
}
export function contiBusPdf(t) {
  sharePdf('Conti del bus', async () => {
    const D = await loadBusAccounts(t);
    const bytes = await build('CONTI DEL BUS', 'CONTABILITA E CONTROLLI - ' + busTitle(t).toUpperCase(), contiBusDoc(t, D));
    return asFile(bytes, 'Conti_' + fileSafe(tripName(t)) + '_' + t.data_partenza + (busGroup(t).length > 1 ? '_Bus' + busNo(t) : ''), `Conti del ${busTitle(t)} «${tripName(t)}» ${dmy(t.data_partenza)}, con i controlli.`);
  });
}
