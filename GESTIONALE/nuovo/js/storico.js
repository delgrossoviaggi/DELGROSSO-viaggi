/* STORICO DELLE GITE: tutte le gite, con passeggeri, incassi, spese e velocità di vendita.
   Serve alla classifica delle gite e al calcolatore (per partire dai costi di una gita fatta).
   I conti sono quelli della scheda «Conti» della gita: incassato più altre entrate,
   meno le spese della gita e il compenso di Nicola (che resta a parte dalle quote). */
import { getAll } from './api.js';
import { num, r2, today, daysBetween, dayOf, titleCase, fold } from './util.js';
import { tripName } from './data.js';
import { isCompenso } from './gita.js';

export const H = { list: null, loading: false, error: '' };
const live = b => !/annull|cancel|eliminat/i.test(String(b.stato || '')) && !b.riserva_aziendale;
const isAutoIn = e => /automatic/i.test(String(e.origine || ''));
const sum = (xs, f) => r2(xs.reduce((a, x) => a + f(x), 0));
/* «Napoli (NA)», «NAPOLI ( NA)» e «Napoli» sono la stessa destinazione */
export const destOfTrip = t => titleCase(String(t.destinazione || tripName(t)).replace(/\(\s*[A-Za-z]{2}\s*\)/g, ' ').replace(/\s+/g, ' ').trim());
const destKey = t => fold(destOfTrip(t)).replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();

export function build(trips, bks, eco, comp) {
  const roots = new Map();
  for (const t of trips.filter(t => !/annull/i.test(String(t.stato || '')))) { const k = t.bis_parent_id || t.id; if (!roots.has(k)) roots.set(k, []); roots.get(k).push(t); }
  return [...roots].map(([k, buses]) => {
    buses.sort((a, b) => (num(a.bis_numero) || 1) - (num(b.bis_numero) || 1));
    const main = buses.find(t => t.id === k) || buses[0], ids = new Set(buses.map(t => t.id));
    const bs = bks.filter(b => ids.has(b.viaggio_id) && live(b)).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const ex = eco.filter(e => ids.has(e.viaggio_id));
    const spese = ex.filter(e => /uscita/i.test(e.tipo) && !isCompenso(e)), extraE = ex.filter(e => /entrata/i.test(e.tipo) && !isAutoIn(e));
    const compRows = comp.filter(c => ids.has(c.viaggio_id));
    const compT = compRows.length ? sum(compRows, c => num(c.importo_compenso)) : sum(ex.filter(e => /uscita/i.test(e.tipo) && isCompenso(e)), e => Math.abs(num(e.importo)));
    const pax = sum(bs, b => num(b.posti)), cap = sum(buses, t => num(t.posti_totali));
    const incassato = sum(bs, b => num(b.pagato)), valore = sum(bs, b => num(b.totale)), speseT = sum(spese, e => Math.abs(num(e.importo))), extra = sum(extraE, e => Math.abs(num(e.importo)));
    /* quanto ci ha messo a riempirsi: dalla prima prenotazione al 90% dei posti */
    const first = bs.length ? dayOf(bs[0].created_at) : '';
    let cum = 0, fullDay = '';
    const target = Math.ceil(cap * 0.9);
    for (const b of bs) { cum += num(b.posti); if (cap && cum >= target) { fullDay = dayOf(b.created_at); break; } }
    const byCat = {};
    for (const e of spese) { const c = String(e.categoria || 'Altro'); byCat[c] = r2((byCat[c] || 0) + Math.abs(num(e.importo))); }
    return {
      id: k, main, buses, date: main.data_partenza, name: tripName(main), dest: destOfTrip(main), key: destKey(main), prezzo: num(main.prezzo),
      pax, cap, fill: cap ? pax / cap : 0, valore, incassato, extra, spese: speseT, comp: compT, guadagno: r2(incassato + extra - speseT - compT),
      noSpese: !spese.length, first, fullDays: fullDay && first ? daysBetween(first, fullDay) + 1 : null, byCat
    };
  }).sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

export async function loadStorico(ctx, force = false) {
  if (H.loading || (H.list && !force)) return;
  H.loading = true; H.error = '';
  try {
    const [trips, bks, eco, comp] = await Promise.all([
      getAll('viaggi', { select: 'id,titolo,destinazione,data_partenza,posti_totali,prezzo,bis_parent_id,bis_numero,stato,minimo_partecipanti' }),
      getAll('prenotazioni', { select: 'id,viaggio_id,posti,totale,pagato,stato,created_at,riserva_aziendale' }),
      getAll('economia_movimenti', { select: 'id,viaggio_id,tipo,categoria,descrizione,importo,origine,pagamento_id,note', viaggio_id: 'not.is.null' }),
      getAll('dg_compensi_nicola', { select: 'id,viaggio_id,importo_compenso' }).catch(() => [])
    ]);
    H.list = build(trips || [], bks || [], eco || [], comp || []);
  } catch (e) { H.error = e.message; }
  H.loading = false;
  if (ctx) ctx.render();
}
export const pastTrips = () => (H.list || []).filter(x => x.date && x.date < today());

/* le destinazioni, con la media delle volte che ci siete andati */
export function destinations(list) {
  const m = new Map();
  for (const x of list) { if (!m.has(x.key)) m.set(x.key, { dest: x.dest, n: 0, pax: 0, fill: 0, guadagno: 0, last: '' }); const d = m.get(x.key); d.n++; d.pax += x.pax; d.fill += x.fill; d.guadagno += x.guadagno; if (x.date > d.last) d.last = x.date; }
  return [...m.values()].map(d => ({ ...d, pax: Math.round(d.pax / d.n), fill: d.fill / d.n, guadagno: r2(d.guadagno / d.n), repeat: d.fill / d.n >= 0.9 && d.guadagno > 0 }))
    .sort((a, b) => b.guadagno - a.guadagno || b.fill - a.fill);
}
