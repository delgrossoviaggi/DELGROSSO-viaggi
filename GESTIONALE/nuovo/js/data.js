/* Dati del gestionale in memoria e regole di calcolo (posti, incassi, gruppi di bus).
   Le regole sono le stesse del gestionale attuale: qui sono solo scritte in un posto solo. */
import { get, getAll, rpc, auth } from './api.js';
import { putCopy, getCopy } from './copia.js';
import { num, r2, today, addDays, titleCase, daysBetween, dayOf, eur } from './util.js';

export const S = {
  trips: [], bookings: [], seats: [], stops: [], tripLayouts: [], busLayouts: [], extLayouts: [],
  fleet: [], closures: [], cash: null, sent: [], wait: [], back: [], backReady: false, paysToday: [], closesToday: [], scad: [], pp: [],
  loadedAt: 0, loading: false, error: '', partial: [], offline: false, savedAt: 0
};
/* copia sul dispositivo dell'ultimo caricamento riuscito: se manca la linea si apre quella, in sola lettura */
const COPY_KEYS = ['trips', 'bookings', 'seats', 'stops', 'tripLayouts', 'busLayouts', 'extLayouts', 'fleet', 'closures', 'sent', 'wait', 'back', 'backReady', 'paysToday', 'closesToday', 'scad'];
function saveCopy() { if (auth.me) putCopy(auth.me.user_id, Object.fromEntries(COPY_KEYS.map(k => [k, S[k]]))); }
export async function openCopy(userId) {
  const c = await getCopy(userId); if (!c) return false;
  for (const k of COPY_KEYS) if (c.data[k] !== undefined) S[k] = c.data[k];
  S.cash = null; S.savedAt = c.at; S.loadedAt = c.at; return true;
}

/* gite archiviate aperte a mano (dall'elenco «Archiviate» o da un collegamento): restano caricate finché la pagina è aperta */
export const ARCH = new Set();
export async function openArchived(id) {
  const one = await get('viaggi', { select: 'id,bis_parent_id', id: 'eq.' + id, limit: '1' }).catch(() => []);
  const t = one && one[0]; if (!t) return false;
  const root = t.bis_parent_id || t.id;
  const group = await get('viaggi', { select: 'id', or: '(id.eq.' + root + ',bis_parent_id.eq.' + root + ')', limit: '20' }).catch(() => [{ id }]);
  for (const x of group || []) ARCH.add(x.id);
  ARCH.add(id);
  return true;
}

const TRIP_COLS = 'id,id_viaggio,titolo,destinazione,luogo_partenza,descrizione,minimo_partecipanti,data_partenza,ora_partenza,prezzo,stato,pubblicato,posti_totali,autobus_id,bis_parent_id,bis_numero,archiviato_at,locandina,sold_out_manual';
const BOOK_COLS = 'id,viaggio_id,cliente,cliente_nome,telefono,email,posti,totale,pagato,acconto,stato,posti_selezionati,fermata_partenza,giorni_acconto,created_at,note,checkin_effettuato,checked_in_at,checkin_stato,checkin_operatore,riserva_aziendale,cliente_id,request_id';

export async function loadAll() {
  S.loading = true; S.error = ''; S.partial = [];
  /* un pezzo che non arriva non svuota la pagina: resta l'ultimo dato buono e lo si dice in alto */
  const opt = (label, p, old) => p.catch(() => { S.partial.push(label); return old; });
  try {
    const from = addDays(today(), -10);
    const trips = await get('viaggi', { select: TRIP_COLS, data_partenza: 'gte.' + from, archiviato_at: 'is.null', order: 'data_partenza.asc,titolo.asc', limit: '300' });
    const keep = [...ARCH].filter(id => !(trips || []).some(t => t.id === id));
    const extra = keep.length ? await get('viaggi', { select: TRIP_COLS, id: 'in.(' + keep.join(',') + ')' }).catch(() => []) : [];
    const list = [...(trips || []).filter(t => !/annullat/i.test(String(t.stato || ''))), ...(extra || [])]
      .sort((a, b) => String(a.data_partenza).localeCompare(String(b.data_partenza)) || num(a.bis_numero) - num(b.bis_numero) || String(a.titolo).localeCompare(String(b.titolo)));
    const ids = list.map(t => t.id), inList = 'in.(' + ids.join(',') + ')', none = Promise.resolve([]);
    const [bookings, seats, stops, tl, bl, ext, fleet, closures, cash, sent, wait, back, pays, closes, docs, mans, pp] = await Promise.all([
      ids.length ? getAll('prenotazioni', { select: BOOK_COLS, viaggio_id: inList }) : none,
      ids.length ? getAll('prenotazione_posti', { select: 'viaggio_id,prenotazione_id,posto', viaggio_id: inList }) : none,
      ids.length ? get('viaggi_fermate', { select: 'viaggio_id,nome,orario,punto_incontro,ordine,attiva,sul_sito,prezzo', viaggio_id: inList })
        .catch(() => get('viaggi_fermate', { select: 'viaggio_id,nome,orario,punto_incontro,ordine,attiva,sul_sito', viaggio_id: inList }))
        .catch(() => get('viaggi_fermate', { select: 'viaggio_id,nome,orario,punto_incontro,ordine,attiva', viaggio_id: inList })).catch(() => { S.partial.push('fermate'); return S.stops; }) : none,
      ids.length ? opt('piantine', get('dg28_trip_layouts', { select: 'viaggio_id,autobus_id,layout_id,configurazione', viaggio_id: inList }), S.tripLayouts) : none,
      opt('piantine', get('dg28_bus_layouts', { select: 'autobus_id,configurazione' }), S.busLayouts),
      ids.length ? opt('bus esterni', get('dg3_autobus_esterni_viaggio', { select: 'viaggio_id,posti_totali,configurazione', viaggio_id: inList, attivo: 'eq.true' }), S.extLayouts) : none,
      opt('bus', get('flotta', { select: 'id,titolo,marca,modello,posti,targa,attivo,foto_gallery', order: 'titolo.asc' }), S.fleet),
      ids.length ? opt('chiusure', get('dg_viaggi_chiusure', { select: 'viaggio_id,chiusa_at', viaggio_id: inList, stato_chiusura: 'eq.CHIUSA' }), S.closures) : none,
      opt('cassa', rpc('dg_cash_preview_v2', { p_date: today() }), null),
      ids.length ? opt('messaggi inviati', get('dg_whatsapp_invii', { select: 'tipo,viaggio_id,prenotazione_id,inviato_il,inviato_da', viaggio_id: inList, tipo: 'in.(promemoria,arrivo,sollecito,gita)', order: 'inviato_il.desc', limit: '5000' }), S.sent) : none,
      ids.length ? opt('lista d’attesa', get('lista_attesa', { select: 'id,viaggio_id,nome,cognome,telefono,fermata_partenza,posti,stato,priorita,note,contattato_at,created_at', viaggio_id: inList, stato: 'eq.In attesa', order: 'priorita.desc,created_at.asc' }), S.wait) : none,
      ids.length ? get('dg_rientro_appello', { select: 'prenotazione_id,viaggio_id,risalito_at,operatore', viaggio_id: inList }).catch(() => null) : none,
      opt('incassi di oggi', get('pagamenti', { select: 'id,prenotazione_id,viaggio_id,cliente,importo,tipo,stato,metodo,metodo_pagamento,receipt_number,receipt_professional_path,created_at,data_pagamento,incassato_da,incassato_da_user_id', created_at: 'gte.' + addDays(today(), -1) + 'T00:00:00Z', order: 'created_at.desc', limit: '500' }), null),
      opt('chiusure di cassa', get('cassa_chiusure', { select: 'data_chiusura,operatore_user_id,operatore,saldo_teorico,contanti_contati,differenza,note,created_at', data_chiusura: 'eq.' + today() }), S.closesToday),
      opt('scadenze', get('documenti_gestionali', { select: 'id,categoria,titolo,flotta_id,scadenza,note,storage_path', flotta_id: 'not.is.null', scadenza: 'not.is.null', order: 'scadenza.asc', limit: '1000' }), null),
      opt('scadenze', get('manutenzioni_flotta', { select: 'id,tipo,descrizione,flotta_id,prossima_data', prossima_data: 'not.is.null', order: 'prossima_data.asc', limit: '1000' }), null),
      /* pagamenti online (PayPal) degli ultimi due mesi: stato di ogni prenotazione pagata dal sito o con il link */
      opt('pagamenti online', get('paypal_ordini', { select: 'order_id,prenotazione_id,viaggio_id,stato,importo,fonte,errore,created_at,pagato_at,ambiente', created_at: 'gte.' + addDays(today(), -60) + 'T00:00:00Z', order: 'created_at.desc', limit: '3000' }), S.pp)
    ]);
    Object.assign(S, {
      trips: list, bookings: bookings || [], seats: seats || [], stops: stops || [], tripLayouts: tl || [], busLayouts: bl || [],
      extLayouts: ext || [], fleet: (fleet || []).filter(f => f.attivo !== false), closures: closures || [], cash, sent: sent || [], pp: pp || [],
      wait: wait || [], back: back || [], backReady: back !== null,
      paysToday: pays === null ? S.paysToday.filter(p => dayOf(p.created_at) === today()) : pays.filter(p => dayOf(p.created_at) === today() && !/annullat|bozza/i.test(String(p.stato || ''))), closesToday: closes || [],
      scad: docs === null || mans === null ? S.scad : [...(docs || []).map(d => ({ id: d.id, kind: 'doc', tipo: d.categoria || 'Scadenza', flotta_id: d.flotta_id, data: d.scadenza, note: d.note || '', foto: d.storage_path || '' })), ...(mans || []).map(m => ({ id: m.id, kind: 'man', tipo: m.tipo || 'Manutenzione', flotta_id: m.flotta_id, data: m.prossima_data, note: m.descrizione || '' }))].sort((a, b) => String(a.data).localeCompare(String(b.data))),
      loadedAt: Date.now(), offline: false, savedAt: 0
    });
    S.partial = [...new Set(S.partial)];
    saveCopy();
  } catch (e) { S.error = e.message; S.offline = !!e.net; }
  S.loading = false;
}

/* ---- prenotazioni ---- */
export const active = b => !/annull|cancel|eliminat/i.test(String(b && b.stato || ''));
export const nameOf = b => titleCase(String(b.cliente_nome || b.cliente || 'Cliente').trim());
export const residuo = b => Math.max(0, r2(num(b.totale) - num(b.pagato)));
export const seatsOfText = b => String(b.posti_selezionati || '').split(/[,;\s]+/).map(s => s.trim()).filter(s => /^[1-9]\d{0,3}$/.test(s));
export function seatsOf(b) {
  const rows = S.seats.filter(s => s.prenotazione_id === b.id).map(s => String(s.posto));
  return (rows.length ? rows : seatsOfText(b)).sort((x, y) => num(x) - num(y));
}
/* stato di pagamento in parole semplici */
export function payState(b) {
  if (b.riserva_aziendale) return { k: 'res', t: 'Posti DELGROSSO' };
  const tot = num(b.totale), paid = num(b.pagato);
  if (tot > 0 && paid >= tot - 0.004) return { k: 'ok', t: 'Pagato' };
  if (paid > 0) return { k: 'part', t: 'Acconto' };
  return { k: 'none', t: 'Da pagare' };
}
/* regola: dopo 2 giorni senza acconto i posti si svincolano */
export function accontoScaduto(b) {
  if (!active(b) || b.riserva_aziendale || num(b.pagato) > 0 || num(b.totale) <= 0) return 0;
  const d = daysBetween(dayOf(b.created_at) || String(b.created_at).slice(0, 10), today());
  /* pagamento intero: il posto si blocca solo pagando subito, quindi dal giorno dopo si può liberare */
  if (fullPay(tripById(b.viaggio_id))) return d >= 1 ? d : 0;
  return d > num(b.giorni_acconto || 2) ? d : 0;
}

/* acconto che scade oggi (0) o domani (1), con la stessa regola dei 2 giorni; -1 se non è in scadenza */
export function accontoInScadenza(b) {
  if (!active(b) || b.riserva_aziendale || num(b.pagato) > 0 || num(b.totale) <= 0) return -1;
  if (fullPay(tripById(b.viaggio_id))) return daysBetween(dayOf(b.created_at), today()) === 0 ? 0 : -1;
  const left = num(b.giorni_acconto || 2) - daysBetween(String(b.created_at).slice(0, 10), today());
  return left === 0 || left === 1 ? left : -1;
}

/* pagamento intero, senza acconto: lo dice il programma della gita («Pagamento alla prenotazione»), come sul sito */
export const fullPay = t => /pagamento\s+(?:intero\s+|completo\s+)?alla\s+prenotazione|pagamento\s+intero/i.test(String(t && t.descrizione || ''));

/* ---- viaggi ---- */
export const tripById = id => S.trips.find(t => t.id === id);
export const bookingsOf = id => S.bookings.filter(b => b.viaggio_id === id && active(b));
export const tripLabel = t => String(t && (t.titolo || t.destinazione) || 'Viaggio')
  .replace(/\d{1,2}[\/-]\d{1,2}[\/-]\d{2,4}/g, ' ').replace(/[—–]\s*BIS.*$/i, ' ').replace(/\s{2,}/g, ' ').replace(/[\s\-–—·&]+$/, '').trim();
export const tripName = t => titleCase(tripLabel(t));
export const isClosed = t => /chius/i.test(String(t.stato || '')) || S.closures.some(c => c.viaggio_id === t.id);
export const isSoldOut = t => t.sold_out_manual === true || /sold\s*out/i.test(String(t.stato || '')) || tripStats(t).free <= 0;
export const isOnline = t => String(t.pubblicato || '').toUpperCase() === 'SI';
export const hasBus = t => !!t.autobus_id || S.extLayouts.some(x => x.viaggio_id === t.id);
export const busNo = t => num(t.bis_numero) || 1;

export function tripStats(t) {
  const bs = bookingsOf(t.id);
  const pax = bs.reduce((a, b) => a + num(b.posti), 0), cap = num(t.posti_totali);
  return {
    bs, pax, cap, free: Math.max(0, cap - pax),
    tot: r2(bs.reduce((a, b) => a + num(b.totale), 0)),
    paid: r2(bs.reduce((a, b) => a + num(b.pagato), 0)),
    res: r2(bs.reduce((a, b) => a + residuo(b), 0))
  };
}
/* un viaggio con i suoi bus BIS: si mostrano insieme */
export function busGroup(t) {
  const root = t.bis_parent_id || t.id;
  return S.trips.filter(x => x.id === root || x.bis_parent_id === root).sort((a, b) => busNo(a) - busNo(b));
}
export function tripGroups(list) {
  const seen = new Set(), out = [];
  for (const t of list) {
    const root = t.bis_parent_id || t.id;
    if (seen.has(root)) continue;
    seen.add(root);
    const buses = busGroup(t).filter(x => list.includes(x));
    out.push({ root, main: buses[0] || t, buses: buses.length ? buses : [t] });
  }
  return out;
}
/* ritmo di vendita della gita (tutti i bus): posti venduti al giorno nelle ultime 2 settimane e quando sarà pieno */
export function paceOf(buses) {
  const t0 = today(), main = buses[0], left = daysBetween(t0, main.data_partenza);
  const bs = buses.flatMap(t => bookingsOf(t.id)).filter(b => !b.riserva_aziendale), st = groupStats(buses);
  const first = bs.map(b => dayOf(b.created_at)).filter(Boolean).sort()[0];
  if (!first || left <= 0) return null;
  const span = Math.max(7, Math.min(14, daysBetween(first, t0) + 1)), from = addDays(t0, 1 - span); /* almeno una settimana: un giorno di corsa non fa il ritmo */
  const sold = bs.filter(b => dayOf(b.created_at) >= from).reduce((a, b) => a + num(b.posti), 0), rate = sold / span;
  return { rate, sold, span, left, free: st.free, cap: st.cap, pax: st.pax, full: rate > 0 ? Math.ceil(st.free / rate) : Infinity, next: buses.length + 1 };
}
/* conviene aprire un altro bus? sì se, al ritmo di adesso, fino alla partenza ci sarebbero almeno 15 posti in più da vendere
   (contando chi è già in lista d'attesa): per 2 o 3 persone un bus in più non conviene */
export const BUS_MIN = 15;
export function needsBus(buses) {
  const main = buses[0]; if (!main || isClosed(main)) return null;
  const p = paceOf(buses); if (!p || p.left < 3 || p.pax < p.cap * 0.6) return null;
  const wait = S.wait.filter(w => buses.some(t => t.id === w.viaggio_id)).reduce((a, w) => a + (num(w.posti) || 1), 0);
  const extra = Math.round(p.rate * Math.max(0, p.left - (p.free ? p.full : 0))) + wait;
  if ((p.free === 0 || p.full < p.left) && extra >= BUS_MIN) return { ...p, wait, extra, why: p.free ? 'pace' : 'full' };
  return null;
}
const posti = n => n === 1 ? '1 posto' : n + ' posti';
export const paceWords = n => (n.why === 'full' ? 'è già pieno' : `vendi circa ${posti(Math.max(1, Math.round(n.rate)))} al giorno e sarà pieno tra ${n.full === 1 ? '1 giorno' : n.full + ' giorni'}`)
  + (n.extra >= 50 ? ': a questo ritmo riempiresti un altro bus intero' : `: fino alla partenza potresti venderne altri ${n.extra}`) + (n.wait ? ` (${n.wait} già in lista d'attesa)` : '');
export function groupStats(buses) {
  return buses.map(tripStats).reduce((a, s) => ({ pax: a.pax + s.pax, cap: a.cap + s.cap, free: a.free + s.free, tot: a.tot + s.tot, paid: a.paid + s.paid, res: r2(a.res + s.res) }), { pax: 0, cap: 0, free: 0, tot: 0, paid: 0, res: 0 });
}
/* Fermate del viaggio. Spesso sono scritte tutte in una riga («San Severo - Apricena - Foggia»): le separo,
   l'orario e il punto d'incontro della riga restano alla prima. */
const LIST_RX = /\s-|-\s|\|/;
export const splitStops = n => LIST_RX.test(String(n || '')) ? String(n).split(/\s*\|\s*|\s*-\s*/).map(x => x.trim()).filter(Boolean) : [String(n || '').trim()].filter(Boolean);
export function stopsOf(t) {
  const st = S.stops.filter(s => s.viaggio_id === t.id && s.attiva !== false).sort((a, b) => num(a.ordine) - num(b.ordine));
  if (st.length) return st.flatMap(s => splitStops(s.nome).map((n, k) => ({ nome: titleCase(n), orario: k ? null : s.orario, luogo: k ? '' : (s.punto_incontro || ''), sito: s.sul_sito !== false, prezzo: hasPrice(s) ? num(s.prezzo) : null })));
  return splitStops(t.luogo_partenza).map(n => ({ nome: titleCase(n), orario: null, luogo: '', sito: true, prezzo: null }));
}
/* PREZZO PER FERMATA: una fermata può avere un suo prezzo a persona (es. San Giovanni Rotondo 60 € invece di 50 €).
   Senza prezzo vale quello della gita. Il nome si confronta senza maiuscole e spazi doppi, come fa il database. */
const hasPrice = s => s && s.prezzo != null && s.prezzo !== '' && Number.isFinite(Number(s.prezzo));
const stopKey = n => String(n || '').trim().toLowerCase().replace(/\s+/g, ' ');
export function stopPrice(t, fermata) {
  if (!t) return 0;
  const k = stopKey(fermata);
  const row = k ? S.stops.find(s => s.viaggio_id === t.id && s.attiva !== false && hasPrice(s) && stopKey(s.nome) === k) : null;
  return row ? num(row.prezzo) : num(t.prezzo);
}
/* la fermata ha un prezzo diverso da quello della gita? (per mostrarlo accanto al nome) */
export const ownPrice = (t, s) => s && s.prezzo != null && t && num(s.prezzo) !== num(t.prezzo) ? num(s.prezzo) : null;
/* le fermate che i clienti vedono (sito, locandine): senza quelle «solo gestionale» */
export const siteStopsOf = t => stopsOf(t).filter(s => s.sito);
export const fleetOf = t => t && t.autobus_id ? S.fleet.find(x => x.id === t.autobus_id) || null : null;
export function busName(t) {
  if (t.autobus_id) { const f = S.fleet.find(x => x.id === t.autobus_id); return f ? titleCase(f.titolo || [f.marca, f.modello].filter(Boolean).join(' ')) : 'Bus della flotta'; }
  const ex = S.extLayouts.find(x => x.viaggio_id === t.id);
  return ex ? 'Bus esterno ' + num(ex.posti_totali || t.posti_totali) + ' posti' : '';
}

/* ---- piantina ---- */
export function layoutFor(t) {
  const tl = S.tripLayouts.find(x => x.viaggio_id === t.id && (!t.autobus_id || !x.autobus_id || x.autobus_id === t.autobus_id));
  const ex = !t.autobus_id && S.extLayouts.find(x => x.viaggio_id === t.id);
  const bl = t.autobus_id && S.busLayouts.find(x => x.autobus_id === t.autobus_id);
  const rows = (tl && tl.configurazione && tl.configurazione.rows) || (ex && ex.configurazione && ex.configurazione.rows) || (bl && bl.configurazione && bl.configurazione.rows);
  if (Array.isArray(rows) && rows.length) return rows;
  const out = [], n = num(t.posti_totali);
  for (let i = 1; i <= n; i += 4) { const c = []; for (let k = 0; k < 4; k++) { if (k === 2) c.push({ type: 'aisle' }); const v = i + k; c.push(v <= n ? { type: 'seat', id: String(v) } : { type: 'empty' }); } out.push({ cells: c }); }
  return out;
}
export const seatId = c => String(c.label || c.id || '');
export const seatUsable = c => !c.status || c.status === 'available';
export function seatOwner(t, seat) {
  for (const s of S.seats) if (s.viaggio_id === t.id && String(s.posto) === seat) { const b = S.bookings.find(x => x.id === s.prenotazione_id && active(x)); if (b) return b; }
  return bookingsOf(t.id).find(b => seatsOfText(b).includes(seat)) || null;
}

/* fermata di una prenotazione tra quelle del viaggio («SAN NICANDRO G.co» = «San Nicandro Garganico») */
export const normStop = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\bg\.?\s*co\b/g, 'garganico').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
/* quello che il cliente ha aggiunto alla fermata: «San Severo - FERMATA BAR FIAT» -> «FERMATA BAR FIAT» */
export function extraOf(raw, stop, others = []) {
  const k = normStop(stop); if (!k) return '';
  const known = others.map(normStop).filter(Boolean), out = [];
  for (const part of String(raw || '').split(/\s*[-–(),]\s*|\s+-|-\s+/).map(x => x.trim()).filter(Boolean)) {
    const n = normStop(part);
    if (!n || n === k || k.includes(n) || known.some(o => o === n || o.includes(n) || (n.includes(o) && n.length - o.length < 4))) continue;
    out.push(n.startsWith(k + ' ') ? part.split(/\s+/).slice(k.split(' ').length).join(' ') : part);
  }
  return out.join(', ').replace(/[()]/g, '').trim();
}
/* a quale fermata sale il cliente: vince la fermata scritta per prima («San Severo Penny via Apricena» è San Severo) */
/* le parole del punto d'incontro che sono solo di quella fermata: «Fiat – Viale Due Giugno» → fiat, giugno;
   «Stazione Ferroviaria FS» → stazione, ferroviaria. Servono quando in un paese ci sono due fermate */
const PUNTO_X = new Set(['fermata', 'davanti', 'presso', 'vicino', 'prima', 'dopo', 'della', 'dello', 'delle', 'degli', 'alla', 'allo', 'alle', 'dalla', 'metri', 'circa', 'angolo', 'lato', 'fronte', 'adiacente', 'viale', 'corso', 'strada', 'piazza', 'piazzale', 'incrocio', 'parcheggio', 'zona', 'uscita']);
export function puntoWords(stops) {
  const nm = stops.map(s => normStop(s.nome)), has = (x, w) => (' ' + x + ' ').includes(' ' + w + ' ');
  const pw = stops.map(s => [...new Set(normStop(s.luogo).split(' ').filter(w => w.length >= 4 && !PUNTO_X.has(w)))]);
  return pw.map((ws, i) => ws.filter(w => !stops.some((_, j) => j !== i && (has(nm[j], w) || pw[j].includes(w)))));
}
export function stopIndex(b, t) {
  const f = normStop(b.fermata_partenza); if (!f) return -1;
  let best = -1, at = Infinity; const st = stopsOf(t), score = [];
  /* 1) la fermata scritta uguale; 2) la fermata che compare per prima in quello scritto, a pari posto la più precisa
     («San Severo - Penny Via Apricena» è il Penny, non San Severo); 3) quello scritto è un pezzo del nome di una fermata
     («Apricena» resta Apricena anche se c'è «San Severo – Penny Via Apricena») */
  st.forEach((x, i) => { const s = normStop(x.nome); score[i] = -1; if (!s) return; const p = f.indexOf(s);
    const sc = s === f ? 0 : p >= 0 ? 1 + p * 1000 + (500 - Math.min(s.length, 499)) : s.includes(f) ? 1e7 + s.length : -1;
    score[i] = sc; if (sc >= 0 && sc < at) { at = sc; best = i; } });
  /* il punto d'incontro scritto nella prenotazione sceglie tra le fermate: «San Severo - Fermata Bar Fiat» → quella della Fiat */
  const PW = puntoWords(st), byPunto = st.map((_, i) => i).filter(i => PW[i].some(w => (' ' + f + ' ').includes(' ' + w + ' ')));
  if (byPunto.length) return byPunto.sort((a, c) => (score[a] < 0 ? 1e9 : score[a]) - (score[c] < 0 ? 1e9 : score[c]))[0];
  return best;
}
export const onBoard = b => b.checkin_effettuato === true || String(b.checkin_stato || '').toUpperCase() === 'PRESENTE';
export const sentFor = (tipo, bookingId) => S.sent.find(x => x.tipo === tipo && x.prenotazione_id === bookingId);
/* appello al rientro, lista d'attesa, incassi del giorno */
export const backOf = b => S.back.find(x => x.prenotazione_id === b.id);
export const waitOf = tripId => S.wait.filter(w => w.viaggio_id === tripId);
export const waitName = w => titleCase([w.nome, w.cognome].filter(Boolean).join(' ').trim() || 'Cliente');
export const isRefund = p => /rimborso/i.test(String(p.tipo || ''));
export const isCash = p => /contant/i.test(String((p.metodo && String(p.metodo).trim()) || p.metodo_pagamento || ''));
export const signed = p => isRefund(p) ? -Math.abs(num(p.importo)) : Math.abs(num(p.importo));
/* DOPPIE PRENOTAZIONI: lo stesso numero con più prenotazioni attive sulla stessa gita (anche su bus diversi).
   «Va bene così» (es. ha aggiunto persone dopo) si ricorda su questo dispositivo; se arriva un'altra prenotazione l'avviso torna. */
/* stessa regola del database (dg_private.name_key): ordine delle parole, accenti e apostrofi non contano */
export const nameKey = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f'’`´]/g, '').split(/[^a-z]+/).filter(Boolean).sort().join(' ');
export const phoneKey = x => { const d = String(x || '').replace(/\D/g, '').replace(/^(00)?39(?=\d{9,10}$)/, ''); return d.length >= 9 ? d : ''; };
const OKD = 'dg-nuovo-doppie-ok';
const okDoubles = () => { try { return new Set(JSON.parse(localStorage.getItem(OKD) || '[]')); } catch { return new Set(); } };
export function doublesOf(buses) {
  const by = new Map(), ok = okDoubles(), ids = new Set(buses.map(t => t.id));
  for (const b of S.bookings) {
    if (!ids.has(b.viaggio_id) || !active(b) || b.riserva_aziendale) continue;
    const k = phoneKey(b.telefono); if (!k) continue;
    if (!by.has(k)) by.set(k, []); by.get(k).push(b);
  }
  return [...by].filter(([, l]) => l.length > 1).map(([tel, list]) => ({ tel, list: list.sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || ''))), key: list.map(b => b.id).sort().join(',') })).filter(d => !ok.has(d.key));
}
export function doubleOk(key) { const s = okDoubles(); s.add(key); try { localStorage.setItem(OKD, JSON.stringify([...s].slice(-300))); } catch {} }
/* le doppie di tutte le gite in programma */
export const allDoubles = groups => groups.flatMap(g => doublesOf(g.buses).map(d => ({ ...d, g })));
/* referente per fermata, come sul sito e nella conferma PDF: San Severo, Foggia, Apricena, Lesina → Raffaele;
   San Nicandro Garganico → Nicola; altre fermate o miste: tutti e due. Numeri del sito. */
export const RAFFAELE = { nome: 'Raffaele', tel: '320 573 0466' }, NICOLA = { nome: 'Nicola', tel: '366 212 7916' };
export function stopContacts(f) { const s = String(f || '').toLowerCase(), n = /nicandro/.test(s), r = /severo|foggia|apricena|lesina/.test(s); return n && !r ? [NICOLA] : r && !n ? [RAFFAELE] : [RAFFAELE, NICOLA]; }
export const contactLine = f => stopContacts(f).map(c => c.nome + ' ' + c.tel).join(' o ');
export const myName = () => (auth.me && (auth.me.nome || auth.me.username)) || '';

/* PAGAMENTO ONLINE di una prenotazione, in parole semplici (dalla tabella paypal_ordini e dallo stato della prenotazione):
   pagato online, da controllare (incassato su PayPal ma non registrato), in verifica, il cliente sta pagando, aspetta il pagamento. */
export const ONLINE_VIA = { card: 'carta', applepay: 'Apple Pay', googlepay: 'Google Pay', paypal: 'conto PayPal' };
export const ppOrdersOf = b => S.pp.filter(o => o.prenotazione_id === b.id && o.ambiente !== 'sandbox');
export function onlineOf(b, minuti = 120) {
  const os = ppOrdersOf(b), paid = os.filter(o => o.stato === 'PAGATO');
  const bad = os.find(o => o.stato === 'ERRORE');
  if (bad) return { k: 'bad', t: 'pagamento online da controllare', s: 'Incassato su PayPal ma non registrato: controlla in Soldi, Conti.' };
  const wait = os.find(o => o.stato === 'IN_ATTESA');
  if (wait) return { k: 'part', t: 'PayPal sta verificando il pagamento', s: 'Si registra da solo quando PayPal lo approva.' };
  if (paid.length && residuo(b) <= 0) { const o = paid[0]; return { k: 'ok', t: 'pagato online', s: eur(paid.reduce((a, x) => a + num(x.importo), 0)) + ' con ' + (ONLINE_VIA[o.fonte] || 'PayPal') + '.', paid: true }; }
  const live = os.find(o => (o.stato === 'CREATO' || o.stato === 'IN_CATTURA') && Date.now() - Date.parse(o.created_at) < 30 * 60000);
  if (live && residuo(b) > 0) return { k: 'part', t: 'sta pagando online', s: 'Ha aperto il pagamento da poco.' };
  if (/in attesa di pagamento online/i.test(String(b.stato || ''))) { const end = new Date(Date.parse(b.created_at) + minuti * 60000);
    return { k: 'part', t: 'aspetta il pagamento online', s: end > new Date() ? 'Se non paga entro le ' + end.toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' }) + ' si annulla da sola.' : 'Tempo scaduto: si annulla da sola tra pochi minuti.', end }; }
  if (paid.length) { const o = paid[0]; return { k: 'part', t: 'pagato in parte online', s: eur(paid.reduce((a, x) => a + num(x.importo), 0)) + ' con ' + (ONLINE_VIA[o.fonte] || 'PayPal') + '.', paid: true }; }
  return null;
}
/* incassato online su un gruppo di bus, e i pagamenti online da controllare */
export const onlinePaid = buses => { const ids = new Set(buses.map(t => t.id)); return S.pp.filter(o => ids.has(o.viaggio_id) && o.stato === 'PAGATO' && o.ambiente !== 'sandbox').reduce((a, o) => a + num(o.importo), 0); };
export const ppProblems = () => S.pp.filter(o => o.ambiente !== 'sandbox' && (o.stato === 'ERRORE' || (o.stato === 'IN_CATTURA' && Date.now() - Date.parse(o.created_at) > 10 * 60000)));
