/* FOGLIO DI VIAGGIO: per ogni gita la piantina con i nomi di tutti i partecipanti e chi sale a ogni fermata,
   con le fermate scritte nelle note delle prenotazioni («5 partono da San Nicandro e 4 da San Severo»,
   «due persone prendono il pullman a San Severo», «Torremaggiore», «è possibile fare fermata alla Kendal?»).
   Regola: si sale solo alle fermate previste. Chi chiede una fermata non prevista sale alla sua fermata prevista.
   Il PDF lo fa lo stesso generatore della versione web (logo ufficiale DELGROSSO, piantina pubblicata). */
import { S, busGroup, stopsOf, stopIndex, normStop, puntoWords, nameOf, seatsOf, active, busNo, busName, tripName, myName } from './data.js';
import { townIndex } from './paesi.js';
import { hhmm, dateShort, dayWords, num } from './util.js';
import { script, pdfLib } from './legacy.js';
import { sharePdf } from './pdf.js';
import { normalise } from './views/piantine.js';

/* parole di chi dice dove sale. Le «deboli» («prendiamo», «fanno parte», «aspettano») contano solo se la nota
   parla anche di una fermata, di un paese o del pullman: «non prendiamo quote» e «facciamo parte del gruppo» non sono fermate */
const KW = /\b(sal(e|go|gono|iamo|ite|ira|iranno|ire)|part(o|ono|iamo|ite|ira|iranno|ire)|fermat\w*|scend\w*)\b/i;
const KW_WEAK = /\b(parte|prend\w*|caric\w*|ritir\w*|aspett\w*|raccogl\w*)\b/i;
const BUSW = /\b(pull?man|bus|autobus|corriera)\b/i;
/* parti di una fermata da cercare nella nota: «Lesina & Poggio Imperiale» → lesina, poggio imperiale; «San Nicandro G.co» → anche «san nicandro».
   Con le altre fermate del percorso: «San Severo – Penny Via Apricena» → penny via apricena e penny (parola solo sua),
   ma non «san severo», che è il nome di un'altra fermata. */
const GENERIC = new Set(['prima', 'seconda', 'piazza', 'piazzale', 'viale', 'corso', 'fermata', 'stazione', 'chiesa', 'centro', 'davanti', 'presso', 'parcheggio', 'distributore', 'rotonda', 'uscita', 'casello', 'garganico', 'supermercato', 'incrocio', 'vicino']);
const parts = name => String(name || '').split(/\s*(?:&|\/|,|\+|\be\b|–|\s-\s)\s*/i).map(normStop).filter(p => p.length >= 4).flatMap(p => { const w = p.split(' '); return w.length >= 3 ? [p, w.slice(0, 2).join(' ')] : [p]; });
export function stopParts(stops) {
  const nm = stops.map(s => normStop(s.nome)), has = (n, w) => (' ' + n + ' ').includes(' ' + w + ' ');
  return stops.map((s, i) => {
    const own = nm[i].split(' ').filter(w => w.length >= 5 && !GENERIC.has(w) && !nm.some((n, j) => j !== i && has(n, w)));
    return [...new Set([nm[i], ...parts(s.nome), ...own])].filter(p => p.length >= 4 && !nm.some((n, j) => j !== i && n === p));
  });
}
let IDX = null, IDXN = -1;
const towns = () => { if (!IDX || IDXN !== S.trips.length) { IDX = townIndex(S.trips.flatMap(t => stopsOf(t).map(s => s.nome))); IDXN = S.trips.length; } return IDX; };

/* quante persone salgono a ogni fermata scritta nella nota: «2 salgono a San Severo e 2 ad Apricena» -> {San Severo: 2, Apricena: 2}.
   Per ogni fermata citata si guarda il numero scritto subito prima (in cifre o in lettere). Gli orari («5:25») non contano. */
const NUMW = { uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, undici: 11, dodici: 12 };
const normD = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\bg\.?\s*co\b/g, 'garganico').replace(/(\d)[:.](\d)/g, '$1h$2').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
export function stopCounts(note, stops, max) {
  const n = ' ' + normD(note) + ' ', ms = [], PW = puntoWords(stops), P = stopParts(stops).map((x, i) => [...x, ...PW[i]]);
  stops.forEach((s, i) => { for (const p of P[i]) { let at = n.indexOf(' ' + p + ' '); while (at >= 0) { ms.push({ i, a: at + 1, z: at + 1 + p.length }); at = n.indexOf(' ' + p + ' ', at + 1); } } });
  ms.sort((x, y) => x.a - y.a || (y.z - y.a) - (x.z - x.a));
  const out = {}; let prev = 0;
  for (const m of ms) {
    if (m.a < prev) continue;
    const from = Math.max(prev, m.a - 70), own = ' ' + normD(stops[m.i].nome) + ' ' + normD(stops[m.i].luogo) + ' ';
    /* «Viale Due Giugno»: un numero che fa parte del nome o del punto d'incontro non sono persone */
    const toks = [...n.slice(from, m.a).matchAll(/\b(\d{1,2}|uno|una|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici)\b/g)].filter(x => !own.includes(' ' + n.slice(from + x.index, m.z).trim() + ' '));
    let tk = toks.pop(), end = m.z;
    /* «via Torremaggiore 6 p.», «Apricena 2 persone»: il numero subito dopo, se prima non ce n'è */
    if (!tk) { const af = n.slice(m.z).match(/^ (\d{1,2}|uno|una|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici) (p|pax|pers\w*)\b/); if (af) { tk = af; end = m.z + af[0].length; } }
    if (tk) { const v = /\d/.test(tk[1]) ? +tk[1] : NUMW[tk[1]]; if (v > 0 && v <= max && out[m.i] == null) out[m.i] = v; }
    prev = end;
  }
  return out;
}
/* come si divide il gruppo tra le fermate: quanti salgono alla fermata prenotata e quanti alle altre scritte nella nota */
export function splitOf(b, t, x = noteInfo(b, t)) {
  const own = stopIndex(b, t), tot = num(b.posti);
  if (!x || x.level !== 'alert' || !x.stops.length) return { own, qui: tot, away: [] };
  const c = x.counts || {}, away = x.stops.map(i => ({ i, n: c[i] || null })), known = away.reduce((a, y) => a + (y.n || 0), 0);
  /* «la fermata la prendiamo al Penny», «saliamo ad Apricena»: una sola fermata prevista nella nota, senza numeri
     e senza la fermata prenotata → sale lì tutto il gruppo */
  if (away.length === 1 && !known && !x.ownNamed && !x.fuori) return { own, qui: 0, away: [{ i: away[0].i, n: tot }], tutti: true };
  const qui = own >= 0 && c[own] ? c[own] : Math.max(0, tot - known);
  return { own, qui, away };
}
/* dove sale davvero chi ha prenotato: la fermata scritta e quello che dice la nota.
   [{ i, n, nota, tutti }]: i = fermata (-1 = non tra quelle previste), n = persone (null = «una parte»),
   nota = lo dice la nota, tutti = tutto il gruppo sale alla fermata della nota */
export function boardingOf(b, t, sp = splitOf(b, t)) {
  if (!sp.away.length) return [{ i: sp.own, n: num(b.posti), nota: false, tutti: false }];
  if (sp.tutti) return [{ i: sp.away[0].i, n: sp.away[0].n, nota: true, tutti: true }];
  return [...(sp.qui > 0 ? [{ i: sp.own, n: sp.qui, nota: false, tutti: false }] : []), ...sp.away.map(y => ({ i: y.i, n: y.n, nota: true, tutti: false }))];
}
/* la fermata dove si spunta la prenotazione: la sua, o quella della nota se ci sale tutto il gruppo */
export const mainStop = (b, t, sp = splitOf(b, t)) => sp.tutti ? sp.away[0].i : sp.own;

/* cosa dice la nota sulla fermata. level: 'alert' = sale (anche) da un'altra parte o chiede una fermata; 'info' = indicazioni sulla sua fermata */
export function noteInfo(b, t) {
  const note = String(b.note || '').trim(); if (!note || b.riserva_aziendale) return null;
  const n = ' ' + normStop(note) + ' ', stops = stopsOf(t), own = stopIndex(b, t);
  const P = stopParts(stops), PW = puntoWords(stops), nm = stops.map(s => normStop(s.nome)), inN = p => n.includes(' ' + p + ' ');
  let hits = []; stops.forEach((s, i) => { if (P[i].some(inN) || PW[i].some(inN)) hits.push(i); });
  const dest = normStop(t.destinazione || ''), onRoute = k => stops.some(s => normStop(s.nome).includes(k)) || normStop(b.fermata_partenza).includes(k);
  /* «via Torremaggiore» è una strada, non il paese */
  const nt = n.replace(/ (via|viale|corso|piazza|piazzale) [a-z]+(?= )/g, ' ');
  const others = towns().filter(x => nt.includes(' ' + x.k + ' ') && !onRoute(x.k) && !(dest && dest.includes(x.k))).map(x => x.name);
  let kw = KW.test(note) || (KW_WEAK.test(note) && (hits.length > 0 || others.length > 0 || BUSW.test(note))); const short = note.length <= 30 && !/\d/.test(note);
  /* regola DELGROSSO: si sale solo alle fermate previste. Una fermata non prevista non si fa: il cliente sale alla sua fermata prevista */
  const counts = hits.length ? stopCounts(note, stops, num(b.posti)) : {};
  /* «la fermata a San Severo la prendiamo al Penny»: San Severo sta dentro «San Severo – Penny Via Apricena», senza un numero non è un'altra fermata */
  hits = hits.filter(j => counts[j] != null || !hits.some(k => k !== j && nm[k] !== nm[j] && (' ' + nm[k] + ' ').includes(' ' + nm[j] + ' ')));
  const away = hits.filter(i => i !== own), ownNamed = hits.includes(own);
  /* «2 persone da San Severo»: un numero davanti a un'altra fermata prevista dice già dove salgono;
     il punto d'incontro di un'altra fermata («Fiat – Viale Due Giugno») anche */
  if (away.some(i => counts[i] != null || PW[i].some(inN))) kw = true;
  if ((kw || short) && others.length) return { level: 'alert', fuori: true, stops: away, towns: [...new Set(others)], note, counts, ownNamed };
  if ((kw || short) && away.length) return { level: 'alert', stops: away, towns: [], note, counts, ownNamed };
  if (kw && /fermat/i.test(note) && !hits.length) return { level: 'alert', fuori: true, stops: [], towns: [], note, ask: true };
  if (hits.length || kw) return { level: 'info', stops: hits, towns: [], note };
  return null;
}
export const plannedStop = (b, t) => { const st = stopsOf(t), i = stopIndex(b, t); return i >= 0 ? st[i] : null; };
export const alertText = (b, t, x) => {
  const st = stopsOf(t), s = plannedStop(b, t), own = s ? s.nome + (hhmm(s.orario) ? ' alle ' + hhmm(s.orario) : '') : b.fermata_partenza || 'fermata da scegliere';
  if (x.fuori) return `${nameOf(b)}: ${x.ask ? 'chiede una fermata' : 'chiede ' + x.towns.join(', ')} che non è prevista. Sale a ${own}, come da programma`;
  if (splitOf(b, t, x).tutti) return `${nameOf(b)} (prenotato a ${b.fermata_partenza || own}): la nota dice ${st[x.stops[0]] ? st[x.stops[0]].nome : 'un\'altra fermata'}, sale lì tutto il gruppo. Controlla`;
  return `${nameOf(b)} (prenotato a ${own}): nella nota c’è ${x.stops.map(i => st[i] && st[i].nome).filter(Boolean).join(', ')}, fermata prevista: controlla chi sale lì`;
};
/* messaggio pronto per il cliente: la fermata non prevista non si fa, si sale alla fermata prevista */
export function fuoriText(b, t) {
  const s = plannedStop(b, t), first = nameOf(b).split(' ')[0], when = dayWords(t.data_partenza);
  const where = s ? `${s.nome}${hhmm(s.orario) ? ' alle ' + hhmm(s.orario) : ''}${s.luogo ? ', ' + s.luogo : ''}` : 'una delle fermate previste';
  return `Ciao ${first}! Per la gita «${tripName(t)}» di ${when}: la fermata che hai chiesto non è prevista, quindi si sale a ${where}. Grazie!\n${myName() ? myName() + ', ' : ''}DELGROSSO Viaggi`;
}

/* chi sale a ogni fermata di un bus: in ordine di percorso, con le prenotazioni che nella nota citano quella fermata */
export function stopGroups(t) {
  const all = S.bookings.filter(b => b.viaggio_id === t.id && active(b) && !b.riserva_aziendale), st = stopsOf(t);
  const M = new Map(all.map(b => [b.id, mainStop(b, t)]));
  const groups = st.map((s, i) => ({ s, i, bs: all.filter(b => M.get(b.id) === i), fromNotes: [] }));
  const other = all.filter(b => M.get(b.id) < 0);
  if (other.length) groups.push({ s: { nome: 'Altre fermate', orario: null }, i: -1, bs: other, fromNotes: [] });
  const alerts = [];
  for (const b of all) { const x = noteInfo(b, t); if (!x) continue; b._nota = x;
    if (x.level === 'alert') { alerts.push({ b, x }); if (!splitOf(b, t, x).tutti) for (const i of x.stops) if (groups[i]) groups[i].fromNotes.push({ b, x }); } }
  return { groups, alerts, all };
}

/* PDF: un foglio per tutta la gita (tutti i bus) */
export async function foglioPdf(t) {
  const buses = busGroup(t), main = buses[0] || t;
  sharePdf('Foglio di viaggio', async () => {
    await Promise.all([script('../seatmap-groups.js?v=1'), pdfLib()]);
    if (!window.DG2Pdf || !window.DG2Pdf.makeOperationalPdf || !window.DGSeatGroups) throw new Error('Generatore PDF non disponibile.');
    const out = buses.map(bus => {
      const { groups, alerts, all } = stopGroups(bus);
      const rows = all.map(b => ({ ...b, sedili: seatsOf(b).map(String), notaFermata: b._nota ? b._nota.note : '' }));
      const byId = new Map(rows.map(r => [r.id, r]));
      const res = S.bookings.filter(b => b.viaggio_id === bus.id && active(b) && b.riserva_aziendale).map(b => ({ ...b, cliente_nome: b.cliente || b.cliente_nome || 'DELGROSSO VIAGGI', sedili: seatsOf(b).map(String) }));
      const tl = S.tripLayouts.find(x => x.viaggio_id === bus.id), bl = S.busLayouts.find(x => x.autobus_id === bus.autobus_id), ext = S.extLayouts.find(x => x.viaggio_id === bus.id);
      const saved = tl || bl || ext; let layout = null; const warnings = [];
      if (saved) { try { layout = normalise(saved.configurazione, 'Piantina ufficiale'); } catch (e) { warnings.push('Piantina non leggibile: ' + e.message); } }
      else warnings.push('Questo bus non ha una piantina pubblicata: la piantina non si stampa.');
      return {
        trip: bus, name: (buses.length > 1 ? 'BUS ' + busNo(bus) + ' - ' : '') + String(busName(bus) || 'Bus').toUpperCase(),
        bookings: rows, reservedBookings: res, layout, official: !!layout, layoutSource: tl || ext ? 'viaggio' : bl ? 'autobus' : null, layoutVersion: null,
        seatRows: S.seats.filter(x => x.viaggio_id === bus.id), warnings,
        stopGroups: groups.map(g => ({ name: g.s.nome, time: hhmm(g.s.orario), bookings: g.bs.map(b => byId.get(b.id)).filter(Boolean),
          fromNotes: g.fromNotes.map(({ b }) => { const y = splitOf(b, bus, b._nota).away.find(z => z.i === g.i); return { who: `${nameOf(b)}: ${y && y.n ? (y.n === 1 ? '1 persona sale qui' : y.n + ' persone salgono qui') : 'una parte del gruppo sale qui'} (prenotato a ${b.fermata_partenza || '?'}, ${b.posti} persone in tutto)`, note: b._nota.note }; }) })),
        noteAlerts: alerts.map(({ b, x }) => ({ title: alertText(b, bus, x), note: x.note }))
      };
    });
    const bytes = window.DG2Pdf.makeOperationalPdf([{ trip: main, title: tripName(main) + ' - ' + dateShort(main.data_partenza), buses: out }], { onlyMaps: false, title: 'FOGLIO DI VIAGGIO - PIANTINA E FERMATE' });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    return { url, name: 'Foglio_viaggio_' + tripName(main) + '_' + main.data_partenza, who: '', tel: '', text: `Foglio di viaggio «${tripName(main)}» ${dateShort(main.data_partenza)}: piantina con i nomi e chi sale a ogni fermata.` };
  });
}
