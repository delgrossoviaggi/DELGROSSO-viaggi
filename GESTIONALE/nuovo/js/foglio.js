/* FOGLIO DI VIAGGIO: per ogni gita la piantina con i nomi di tutti i partecipanti e chi sale a ogni fermata,
   con le fermate scritte nelle note delle prenotazioni («5 partono da San Nicandro e 4 da San Severo»,
   «due persone prendono il pullman a San Severo», «Torremaggiore», «è possibile fare fermata alla Kendal?»).
   Regola: si sale solo alle fermate previste. Chi chiede una fermata non prevista sale alla sua fermata prevista.
   Il PDF lo fa lo stesso generatore della versione web (logo ufficiale DELGROSSO, piantina pubblicata). */
import { S, busGroup, stopsOf, stopIndex, normStop, nameOf, seatsOf, active, busNo, busName, tripName, myName } from './data.js';
import { townIndex } from './paesi.js';
import { hhmm, dateShort, dayWords } from './util.js';
import { script, pdfLib } from './legacy.js';
import { sharePdf } from './pdf.js';
import { normalise } from './views/piantine.js';

/* parole di chi dice dove sale. Le «deboli» («prendiamo», «fanno parte», «aspettano») contano solo se la nota
   parla anche di una fermata, di un paese o del pullman: «non prendiamo quote» e «facciamo parte del gruppo» non sono fermate */
const KW = /\b(sal(e|go|gono|iamo|ite|ira|iranno|ire)|part(o|ono|iamo|ite|ira|iranno|ire)|fermat\w*|scend\w*)\b/i;
const KW_WEAK = /\b(parte|prend\w*|caric\w*|ritir\w*|aspett\w*|raccogl\w*)\b/i;
const BUSW = /\b(pull?man|bus|autobus|corriera)\b/i;
/* parti di una fermata da cercare nella nota: «Lesina & Poggio Imperiale» → lesina, poggio imperiale; «San Nicandro G.co» → anche «san nicandro» */
const parts = name => String(name || '').split(/\s*(?:&|\/|,|\+|\be\b)\s*/i).map(normStop).filter(p => p.length >= 4).flatMap(p => { const w = p.split(' '); return w.length >= 3 ? [p, w.slice(0, 2).join(' ')] : [p]; });
let IDX = null, IDXN = -1;
const towns = () => { if (!IDX || IDXN !== S.trips.length) { IDX = townIndex(S.trips.flatMap(t => stopsOf(t).map(s => s.nome))); IDXN = S.trips.length; } return IDX; };

/* cosa dice la nota sulla fermata. level: 'alert' = sale (anche) da un'altra parte o chiede una fermata; 'info' = indicazioni sulla sua fermata */
export function noteInfo(b, t) {
  const note = String(b.note || '').trim(); if (!note || b.riserva_aziendale) return null;
  const n = ' ' + normStop(note) + ' ', stops = stopsOf(t), own = stopIndex(b, t);
  const hits = []; stops.forEach((s, i) => { if (parts(s.nome).some(p => n.includes(' ' + p + ' '))) hits.push(i); });
  const dest = normStop(t.destinazione || ''), onRoute = k => stops.some(s => normStop(s.nome).includes(k)) || normStop(b.fermata_partenza).includes(k);
  const others = towns().filter(x => n.includes(' ' + x.k + ' ') && !onRoute(x.k) && !(dest && dest.includes(x.k))).map(x => x.name);
  const kw = KW.test(note) || (KW_WEAK.test(note) && (hits.length > 0 || others.length > 0 || BUSW.test(note))), short = note.length <= 30 && !/\d/.test(note);
  const away = hits.filter(i => i !== own);
  /* regola DELGROSSO: si sale solo alle fermate previste. Una fermata non prevista non si fa: il cliente sale alla sua fermata prevista */
  if ((kw || short) && others.length) return { level: 'alert', fuori: true, stops: away, towns: [...new Set(others)], note };
  if ((kw || short) && away.length) return { level: 'alert', stops: away, towns: [], note };
  if (kw && /fermat/i.test(note) && !hits.length) return { level: 'alert', fuori: true, stops: [], towns: [], note, ask: true };
  if (hits.length || kw) return { level: 'info', stops: hits, towns: [], note };
  return null;
}
export const plannedStop = (b, t) => { const st = stopsOf(t), i = stopIndex(b, t); return i >= 0 ? st[i] : null; };
export const alertText = (b, t, x) => {
  const st = stopsOf(t), s = plannedStop(b, t), own = s ? s.nome + (hhmm(s.orario) ? ' alle ' + hhmm(s.orario) : '') : b.fermata_partenza || 'fermata da scegliere';
  if (x.fuori) return `${nameOf(b)}: ${x.ask ? 'chiede una fermata' : 'chiede ' + x.towns.join(', ')} che non è prevista. Sale a ${own}, come da programma`;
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
  const groups = st.map((s, i) => ({ s, i, bs: all.filter(b => stopIndex(b, t) === i), fromNotes: [] }));
  const other = all.filter(b => stopIndex(b, t) < 0);
  if (other.length) groups.push({ s: { nome: 'Altre fermate', orario: null }, i: -1, bs: other, fromNotes: [] });
  const alerts = [];
  for (const b of all) { const x = noteInfo(b, t); if (!x) continue; b._nota = x;
    if (x.level === 'alert') { alerts.push({ b, x }); for (const i of x.stops) if (groups[i]) groups[i].fromNotes.push({ b, x }); } }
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
          fromNotes: g.fromNotes.map(({ b }) => ({ who: `${nameOf(b)}, prenotato a ${b.fermata_partenza || '?'} (${b.posti} persone in tutto)`, note: b._nota.note })) })),
        noteAlerts: alerts.map(({ b, x }) => ({ title: alertText(b, bus, x), note: x.note }))
      };
    });
    const bytes = window.DG2Pdf.makeOperationalPdf([{ trip: main, title: tripName(main) + ' - ' + dateShort(main.data_partenza), buses: out }], { onlyMaps: false, title: 'FOGLIO DI VIAGGIO - PIANTINA E FERMATE' });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    return { url, name: 'Foglio_viaggio_' + tripName(main) + '_' + main.data_partenza, who: '', tel: '', text: `Foglio di viaggio «${tripName(main)}» ${dateShort(main.data_partenza)}: piantina con i nomi e chi sale a ogni fermata.` };
  });
}
