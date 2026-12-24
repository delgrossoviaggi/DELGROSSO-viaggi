/* CREA / MODIFICA PIANTINE: la stessa logica dell'editor della versione web (DG33).
   1. si sceglie il bus e si parte da una bozza (modello GT53/GT63, 57 posti, quella ufficiale o una della libreria);
   2. si tocca una casella e si sceglie cosa è: posto, corridoio, porta, WC…; «Rinumera» mette i posti da 1 a N;
   3. «Salva la bozza» la mette nella libreria (dg2_layout_library): non cambia ancora niente sul sito;
   4. «Pubblica» la rende ufficiale per il bus o per un solo viaggio: lo fa il database (dg28_publish_*),
      che controlla le prenotazioni già fatte. Prima di pubblicare si chiede sempre conferma. */
import { S, tripName, active, seatsOf, busNo } from '../data.js';
import { get, post, patch, rpc, auth } from '../api.js';
import { esc, today, dateShort, titleCase, plural, num } from '../util.js';
import { ic, sheet, closeSheet, toast, empty } from '../ui.js';
import { script, pdfLib } from '../legacy.js';

const TYPES = [['seat', 'Posto'], ['aisle', 'Corridoio'], ['empty', 'Vuoto'], ['door', 'Porta'], ['wc', 'WC'], ['table', 'Tavolo'], ['driver', 'Autista']];
const STATUS = [['available', 'Prenotabile'], ['blocked', 'Bloccato'], ['out_of_service', 'Fuori servizio']];
const E = { bus: '', layout: null, layoutId: '', updatedAt: '', saved: '', sel: null, lib: null, busLay: null, tripLay: null, err: '', busy: false, trip: '' };
const seatModel = () => script('../suite/seat-model.js?v=1').then(() => window.DG2SeatModel);
const digest = () => JSON.stringify(E.layout || null);
const dirty = () => digest() !== E.saved;
const busOf = id => S.fleet.find(f => f.id === id);
/* «Autobus di un collega»: un bus non della flotta (es. il GT 57 di Larino). La piantina si registra solo per quel viaggio
   (dg3_autobus_esterni_viaggio) e il viaggio resta senza bus della flotta, come Napoli 08/12 bus 2. */
const EXT = 'ext';
const extOf = t => (S.extLayouts || []).find(x => x.viaggio_id === t.id);
const rawStops = t => S.stops.filter(s => s.viaggio_id === t.id && s.attiva !== false).sort((a, b) => num(a.ordine) - num(b.ordine));
const busLabel = f => f ? titleCase(f.titolo || [f.marca, f.modello].filter(Boolean).join(' ')) + (f.posti ? ', ' + f.posti + ' posti' : '') : 'Bus';

/* stesso formato della versione web */
export function normalise(config, name = 'Piantina') {
  const input = (config && config.configurazione) || config || {}, rows = Array.isArray(input.rows) ? input.rows : [];
  if (!rows.length) throw new Error('Piantina senza file.');
  if (rows.length > 35) throw new Error('Massimo 35 file.');
  const arr = rows.map((r, i) => {
    const cells = Array.isArray(r) ? r : r.cells;
    if (!Array.isArray(cells) || cells.length < 1 || cells.length > 8) throw new Error('La fila ' + (i + 1) + ' deve avere da 1 a 8 caselle.');
    return { rowNumber: i + 1, label: 'Fila ' + (i + 1), cells: cells.map(c => {
      if (c && typeof c === 'object' && !Array.isArray(c)) {
        if (c.type === 'seat') return { type: 'seat', id: String(c.id ?? ''), label: String(c.id ?? ''), status: ['available', 'blocked', 'out_of_service'].includes(c.status) ? c.status : 'available' };
        return { type: ['aisle', 'empty', 'door', 'wc', 'table', 'driver'].includes(c.type) ? c.type : 'empty' };
      }
      if ((Number.isInteger(c) && c > 0) || (typeof c === 'string' && /^\d+$/.test(c))) return { type: 'seat', id: String(c), label: String(c), status: 'available' };
      return { type: ['aisle', 'empty', 'door', 'wc', 'table', 'driver'].includes(c) ? c : 'empty' };
    }) };
  });
  return { version: 2, creator: 'DELGROSSO-V2-FUSION-DG33', name: String(input.name || name).slice(0, 100), posti_totali: arr.flatMap(r => r.cells).filter(c => c.type === 'seat').length, rows: arr };
}
const count = l => (l && l.rows || []).flatMap(r => (Array.isArray(r) ? r : r && r.cells) || []).filter(c => (c && c.type === 'seat') || (Number.isInteger(c) && c > 0) || (typeof c === 'string' && /^\d+$/.test(c))).length;
function check(l, expected) {
  const ids = l.rows.flatMap(r => r.cells).filter(c => c.type === 'seat').map(c => String(c.id || ''));
  if (ids.length !== expected || new Set(ids).size !== expected || ids.some(v => !/^\d+$/.test(v) || +v < 1 || +v > expected)) throw new Error('La piantina deve avere esattamente i posti da 1 a ' + expected + ', senza doppioni. Usa «Rinumera».');
  if (l.rows.length > 35 || l.rows.some(r => r.cells.length < 1 || r.cells.length > 8)) throw new Error('Schema non pubblicabile.');
}
async function template(n, name) {
  const M = await seatModel();
  const src = n === 53 ? M.fromLegacy('GT53') : M.fromLegacy('GT63'), v = n === 57 ? M.limitedToCapacity(src, 57) : n !== 53 && n !== 63 ? M.limitedToCapacity(src, Math.min(63, n)) : src;
  v.name = name; return normalise(v, name);
}

async function load(ctx, force = false) {
  if (E.busy || (E.lib && !force)) return; E.busy = true; E.err = '';
  try {
    const [lib, bl, tl] = await Promise.all([
      get('dg2_layout_library', { select: 'id,nome,configurazione,attivo,updated_at', order: 'updated_at.desc', limit: '200' }),
      get('dg28_bus_layouts', { select: 'autobus_id,layout_id,versione,configurazione,pubblicata_il' }),
      get('dg28_trip_layouts', { select: 'viaggio_id,autobus_id,layout_id,versione,pubblicata_il' })
    ]);
    E.lib = (lib || []).filter(x => x.attivo !== false); E.busLay = bl || []; E.tripLay = tl || [];
  } catch (e) { E.err = e.message; }
  E.busy = false; if (ctx) ctx.render();
}
function setLayout(l, id = '', updated = '') { E.layout = l; E.layoutId = id; E.updatedAt = updated; E.saved = id ? JSON.stringify(l) : ''; E.sel = null; }

const cellTxt = c => c.type === 'seat' ? esc(c.id || '?') : { aisle: '', empty: '', door: 'Porta', wc: 'WC', table: 'Tavolo', driver: 'Autista' }[c.type] || '';
function grid() {
  const l = E.layout; if (!l) return '';
  return `<div class="pt-front">Davanti · ${esc(l.name || '')}</div><div class="pt-grid">${l.rows.map((r, i) => `<div class="pt-row"><span class="pt-n">${i + 1}</span>${r.cells.map((c, j) => { const on = E.sel && E.sel[0] === i && E.sel[1] === j;
    return `<button class="pt-cell ${c.type}${c.type === 'seat' && c.status !== 'available' ? ' blocked' : ''}${on ? ' sel' : ''}" data-act="pCell" data-r="${i}" data-c="${j}" aria-label="Fila ${i + 1}, casella ${j + 1}: ${c.type === 'seat' ? 'posto ' + esc(c.id) : TYPES.find(t => t[0] === c.type)[1]}">${cellTxt(c)}</button>`; }).join('')}</div>`).join('')}</div><div class="pt-front back">Dietro</div>`;
}
function cellPanel() {
  if (!E.sel || !E.layout) return '<p class="muted small">Tocca una casella per cambiarla.</p>';
  const [i, j] = E.sel, c = E.layout.rows[i].cells[j];
  return `<div class="pt-panel"><b>Fila ${i + 1}, casella ${j + 1}</b>
    <div class="chips" role="group" aria-label="Che cos'è">${TYPES.map(([k, l]) => `<button class="chip pick ${c.type === k ? 'on' : ''}" aria-pressed="${c.type === k}" data-act="pType" data-v="${k}">${l}</button>`).join('')}</div>
    ${c.type === 'seat' ? `<div class="pt-seatrow"><label class="field">Numero del posto<input data-input="pNum" inputmode="numeric" value="${esc(c.id)}" data-k="${i}-${j}"></label>
      <div class="seg small" role="group" aria-label="Stato">${STATUS.map(([k, l]) => `<button class="${c.status === k ? 'on' : ''}" aria-pressed="${c.status === k}" data-act="pStat" data-v="${k}">${l}</button>`).join('')}</div></div>` : ''}
    <div class="pt-rowacts"><button class="btn ghost small" data-act="pRowAdd" data-v="${i}">Aggiungi una fila sotto</button><button class="btn ghost small" data-act="pRowDel" data-v="${i}" ${E.layout.rows.length < 2 ? 'disabled' : ''}>Togli questa fila</button><button class="btn ghost small" data-act="pCellAdd" data-v="${i}" ${E.layout.rows[i].cells.length >= 8 ? 'disabled' : ''}>+ casella</button><button class="btn ghost small" data-act="pCellDel" data-v="${i}" ${E.layout.rows[i].cells.length <= 1 ? 'disabled' : ''}>− casella</button></div></div>`;
}

export function render(params, ctx) {
  load(ctx);
  const fleet = S.fleet.filter(f => num(f.posti) > 0);
  if (!E.bus && fleet.length) E.bus = fleet[0].id;
  const b = busOf(E.bus), head = `<a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>Crea / Modifica piantine</h1><p>Disegna la disposizione dei posti, salvala e pubblicala per il bus o per un viaggio</p></div></header>`;
  if (E.err) return `<div class="page piantine">${head}${empty('Piantine non disponibili', E.err)}<button class="btn ghost" data-act="pReload">${ic('refresh')} Riprova</button></div>`;
  if (!E.lib) return `<div class="page piantine">${head}<div class="boot inline"><p>Carico le piantine</p></div></div>`;
  const official = E.busLay.find(x => x.autobus_id === E.bus);
  const t0 = today(), ext = E.bus === EXT, trips = S.trips.filter(t => t.data_partenza >= t0 && (ext ? !/annull|cancel/i.test(t.stato || '') : t.autobus_id === E.bus));
  const n = count(E.layout), cap = b ? num(b.posti) : 0;
  return `<div class="page piantine">${head}
    <section class="card"><h3>1. Il bus</h3>
      <label class="field">Bus<select data-input="pBus">${fleet.map(f => `<option value="${f.id}" ${f.id === E.bus ? 'selected' : ''}>${esc(busLabel(f))}</option>`).join('')}<option value="${EXT}" ${ext ? 'selected' : ''}>Autobus di un collega (non della flotta)</option></select></label>
      <p class="muted small">${official ? `Piantina ufficiale pubblicata: versione ${esc(official.versione || '?')}${official.pubblicata_il ? ', il ' + esc(dateShort(String(official.pubblicata_il).slice(0, 10))) : ''}.` : (ext ? 'Per un bus di un collega la piantina vale solo per il viaggio che scegli: il viaggio non usa più un bus della flotta.' : 'Questo bus non ha ancora una piantina ufficiale.')}</p>
      <div class="pt-start"><button class="btn ghost small" data-act="pNew">Nuova bozza da ${cap || 53} posti</button><button class="btn ghost small" data-act="pNew57">Bozza 57 posti</button>${official ? '<button class="btn ghost small" data-act="pOfficial">Parti da quella ufficiale</button>' : ''}<button class="btn ghost small" data-act="pLib">Dalla libreria (${E.lib.length})</button></div></section>
    ${E.layout ? `<section class="card pt-editor"><h3>2. Disegna</h3>
      <label class="field">Nome della piantina<input data-input="pName" value="${esc(E.layout.name || '')}" autocomplete="off"></label>
      <p class="pt-count ${cap && n !== cap ? 'bad' : 'ok'}"><b>${n}</b> posti nel disegno${cap ? `, il bus ne ha <b>${cap}</b>` : ''}${dirty() ? ' · modifiche non salvate' : E.layoutId ? ' · salvata nella libreria' : ''}</p>
      <div class="pt-layout">${grid()}<div class="pt-side">${cellPanel()}
        <div class="pt-tools"><button class="btn ghost small" data-act="pRenum">Rinumera i posti da 1</button><button class="btn ghost small" data-act="pRowAdd" data-v="${E.layout.rows.length - 1}">Aggiungi una fila in fondo</button><button class="btn ghost small" data-act="pPdf">${ic('doc')} PDF</button></div></div></div></section>
    <section class="card"><h3>3. Salva e pubblica</h3>
      <button class="btn primary" data-act="pSave">${E.layoutId ? 'Salva le modifiche nella libreria' : 'Salva la bozza nella libreria'}</button>
      <p class="muted small">Salvare non cambia il sito: la piantina diventa ufficiale solo quando la pubblichi.</p>
      ${ext ? (trips.length ? `<div class="pt-pub"><label class="field">Viaggio con l'autobus di un collega<select data-input="pTrip"><option value="">Scegli il viaggio</option>${trips.map(t => `<option value="${t.id}" ${E.trip === t.id ? 'selected' : ''}>${esc(dateShort(t.data_partenza))}, ${esc(tripName(t))}${num(t.bis_numero) > 1 ? ', bus ' + busNo(t) : ''}, ${num(t.posti_totali)} posti${t.autobus_id ? ' (ora ' + esc(busLabel(busOf(t.autobus_id)).replace(/, \d+ posti$/, '')) + ')' : extOf(t) ? ' (già bus di un collega)' : ''}</option>`).join('')}</select></label>
        <button class="btn ghost" data-act="pPubExt" ${E.layoutId && !dirty() && E.trip ? '' : 'disabled'}>Applica come bus di un collega</button></div>` : '<p class="muted small">Nessun viaggio in programma.</p>') : `<div class="pt-pub"><button class="btn ghost" data-act="pPubBus" ${E.layoutId && !dirty() ? '' : 'disabled'}>Pubblica per ${esc(b ? busLabel(b) : 'il bus')}</button></div>
      ${trips.length ? `<div class="pt-pub"><label class="field">Oppure solo per un viaggio di questo bus<select data-input="pTrip"><option value="">Scegli il viaggio</option>${trips.map(t => `<option value="${t.id}" ${E.trip === t.id ? 'selected' : ''}>${esc(dateShort(t.data_partenza))}, ${esc(tripName(t))}${num(t.bis_numero) > 1 ? ', bus ' + busNo(t) : ''}${E.tripLay.some(x => x.viaggio_id === t.id) ? ' (ha già la sua)' : ''}</option>`).join('')}</select></label>
        <button class="btn ghost" data-act="pPubTrip" ${E.layoutId && !dirty() && E.trip ? '' : 'disabled'}>Applica al viaggio scelto</button></div>` : '<p class="muted small">Nessun viaggio in programma con questo bus.</p>'}`}
      <p class="muted small">Il database controlla che i posti già prenotati restino nel disegno; se manca qualcosa la pubblicazione si ferma e non cambia niente.</p></section>`
    : '<p class="muted">Scegli da dove partire: una bozza nuova, quella ufficiale o una della libreria.</p>'}
  </div>`;
}
export const title = 'Piantine';

function renumber() { let n = 0; for (const r of E.layout.rows) for (const c of r.cells) if (c.type === 'seat') { n++; c.id = String(n); c.label = String(n); } E.layout.posti_totali = n; }
const cur = () => E.layout.rows[E.sel[0]].cells[E.sel[1]];
/* sul telefono la casella scelta si cambia in un pannello dal basso, senza perdere di vista la piantina */
const narrow = () => window.matchMedia('(max-width: 899px)').matches;
function show(ctx) { ctx.render(); if (narrow() && E.sel && E.layout) sheet(cellPanel() + '<button class="btn primary" data-act="pDone">Fatto</button>', { title: 'Fila ' + (E.sel[0] + 1) + ', casella ' + (E.sel[1] + 1) }); else closeSheet(); }
const reRow = () => E.layout.rows.forEach((r, i) => { r.rowNumber = i + 1; r.label = 'Fila ' + (i + 1); });
const seatNums = v => String(v || '').split(/[^0-9]+/).filter(Boolean);
function occupiedFor(t) {
  const bs = S.bookings.filter(b => b.viaggio_id === t.id && active(b)), occ = new Set();
  for (const b of bs) seatsOf(b).forEach(s => occ.add(String(s)));
  return { bs, occ };
}
export const actions = {
  pReload(el, ctx) { load(ctx, true); },
  async pNew(el, ctx) { const b = busOf(E.bus); try { setLayout(await template(num(b && b.posti) || 53, 'Nuova piantina ' + (b ? (b.titolo || b.modello || '') : ''))); } catch (e) { toast(e.message, true); } ctx.render(); },
  async pNew57(el, ctx) { const b = busOf(E.bus); try { setLayout(await template(57, 'Piantina 57 posti ' + (b ? (b.titolo || '') : ''))); } catch (e) { toast(e.message, true); } ctx.render(); },
  pOfficial(el, ctx) { const o = E.busLay.find(x => x.autobus_id === E.bus); if (!o) return; try { const l = normalise(o.configurazione, 'Piantina ufficiale'); const lib = E.lib.find(x => x.id === o.layout_id); setLayout(l); if (lib) { E.layoutId = lib.id; E.updatedAt = lib.updated_at; E.saved = ''; } toast('Caricata quella ufficiale: le modifiche vanno salvate e ripubblicate.'); } catch (e) { toast(e.message, true); } ctx.render(); },
  pLib() {
    sheet(E.lib.length ? `<ul class="pick-trips">${E.lib.map(x => `<li><button class="pt" data-act="pLibGo" data-id="${x.id}"><span class="pt-d">${count(x.configurazione)} posti</span><span class="pt-t"><b>${esc(x.nome || 'Piantina')}</b><small>modificata il ${esc(dateShort(String(x.updated_at).slice(0, 10)))}</small></span>${ic('next')}</button></li>`).join('')}</ul>` : '<p class="muted">La libreria è vuota.</p>', { title: 'Libreria delle piantine' });
  },
  pLibGo(el, ctx) { const x = E.lib.find(l => l.id === el.dataset.id); if (!x) return; try { setLayout(normalise(x.configurazione, x.nome), x.id, x.updated_at); E.layout.name = x.nome || E.layout.name; E.saved = JSON.stringify(E.layout); } catch (e) { return toast(e.message, true); } closeSheet(); ctx.render(); },
  pCell(el, ctx) { E.sel = [+el.dataset.r, +el.dataset.c]; show(ctx); },
  pDone(el, ctx) { closeSheet(); ctx.render(); },
  pType(el, ctx) { const c = cur(), k = el.dataset.v; if (k === 'seat') { const used = new Set(E.layout.rows.flatMap(r => r.cells).filter(x => x.type === 'seat').map(x => +x.id)); let n = 1; while (used.has(n)) n++; Object.assign(c, { type: 'seat', id: String(n), label: String(n), status: 'available' }); } else { for (const key of Object.keys(c)) delete c[key]; c.type = k; } show(ctx); },
  pStat(el, ctx) { cur().status = el.dataset.v; show(ctx); },
  pRowAdd(el, ctx) { const i = +el.dataset.v, w = (E.layout.rows[i] || E.layout.rows[0]).cells.length; E.layout.rows.splice(i + 1, 0, { cells: Array.from({ length: w }, (_, j) => ({ type: j === 2 && w === 5 ? 'aisle' : 'empty' })) }); reRow(); E.sel = [i + 1, 0]; show(ctx); },
  pRowDel(el, ctx) { if (E.layout.rows.length < 2) return; E.layout.rows.splice(+el.dataset.v, 1); reRow(); E.sel = null; closeSheet(); ctx.render(); },
  pCellAdd(el, ctx) { const r = E.layout.rows[+el.dataset.v]; if (r.cells.length < 8) r.cells.push({ type: 'empty' }); show(ctx); },
  pCellDel(el, ctx) { const r = E.layout.rows[+el.dataset.v]; if (r.cells.length > 1) { r.cells.pop(); E.sel = null; } closeSheet(); ctx.render(); },
  pRenum(el, ctx) { renumber(); toast('Posti rinumerati da 1 a ' + E.layout.posti_totali); ctx.render(); },
  async pPdf(el) {
    try {
      const rows = E.layout.rows.map(r => r.cells.map(c => c.type === 'seat' ? +c.id : c.type === 'door' ? 'door' : c.type === 'aisle' ? 'aisle' : 'empty'));
      if (rows.some(r => r.length !== 5)) throw new Error('Il PDF si fa con file da 5 caselle.');
      const P = await pdfLib(); P.saveLayoutPdf({ name: E.layout.name, rows });
    } catch (e) { toast(e.message, true); }
  },
  async pSave(el, ctx) {
    const l = E.layout; if (!l) return;
    if (!l.name || l.name.trim().length < 3) return toast('Dai alla piantina un nome di almeno 3 lettere.', true);
    l.posti_totali = count(l); el.disabled = true;
    try {
      const fields = { nome: l.name.trim(), configurazione: l, updated_by: auth.me && auth.me.user_id };
      let rec;
      if (E.layoutId) rec = await patch('dg2_layout_library', { id: 'eq.' + E.layoutId, ...(E.updatedAt ? { updated_at: 'eq.' + E.updatedAt } : {}) }, fields);
      else rec = await post('dg2_layout_library', { ...fields, attivo: true, created_by: auth.me && auth.me.user_id });
      if (!Array.isArray(rec) || !rec[0] || !rec[0].id) throw new Error('Salvataggio non confermato: forse l’altro operatore l’ha cambiata. Ricarica la piantina e riprova.');
      E.layoutId = rec[0].id; E.updatedAt = rec[0].updated_at || ''; E.saved = digest();
      E.lib = null; await load(null, true); toast('Bozza salvata nella libreria');
    } catch (e) { toast(e.message, true); }
    el.disabled = false; ctx.render();
  },
  pPubBus(el, ctx) {
    const b = busOf(E.bus); if (!b) return;
    try { if (!E.layoutId || dirty()) throw new Error('Salva prima la bozza.'); check(E.layout, num(b.posti)); } catch (e) { return toast(e.message, true); }
    const t0 = today(), pending = S.trips.filter(t => t.autobus_id === b.id && t.data_partenza >= t0 && S.bookings.some(x => x.viaggio_id === t.id && active(x)) && !E.tripLay.some(o => o.viaggio_id === t.id));
    if (pending.length) return toast('Non si può cambiare la piantina generale: ' + plural(pending.length, 'viaggio in programma ha', 'viaggi in programma hanno') + ' già prenotati. Applicala prima a quei viaggi uno per uno.', true);
    sheet(`<p class="big-q">Pubblicare per ${esc(busLabel(b))} la piantina «${esc(E.layout.name)}» con ${count(E.layout)} posti?</p><p class="muted">Diventa quella ufficiale del bus, anche sul sito. Il database controlla le prenotazioni già fatte.</p>
      <button class="btn primary" data-act="pPubBusOk">Sì, pubblica</button><button class="btn ghost" data-act="closeSheet">No</button>`, { title: 'Pubblica la piantina' });
  },
  async pPubBusOk(el, ctx) {
    el.disabled = true;
    try { const r = await rpc('dg28_publish_bus_layout_v1', { p_autobus_id: E.bus, p_layout_id: E.layoutId }); if (!r || r.success !== true) throw new Error((r && (r.error || r.message)) || 'Pubblicazione non confermata dal database.'); closeSheet(); toast('Pubblicata: versione ' + (r.versione || '')); E.lib = null; await load(null, true); ctx.refresh(); }
    catch (e) { el.disabled = false; toast(e.message, true); }
  },
  pPubTrip(el, ctx) {
    const t = S.trips.find(x => x.id === E.trip); if (!t) return toast('Scegli il viaggio.', true);
    try { if (!E.layoutId || dirty()) throw new Error('Salva prima la bozza.'); check(E.layout, num(t.posti_totali)); } catch (e) { return toast(e.message, true); }
    const { bs, occ } = occupiedFor(t), ok = new Set(E.layout.rows.flatMap(r => r.cells).filter(c => c.type === 'seat' && c.status === 'available').map(c => String(c.id)));
    const missing = [...occ].filter(s => !ok.has(s));
    if (missing.length) return toast('Questi posti sono già prenotati ma nel disegno mancano o sono bloccati: ' + missing.join(', ') + '.', true);
    sheet(`<p class="big-q">Applicare «${esc(E.layout.name)}» al viaggio ${esc(tripName(t))} del ${esc(dateShort(t.data_partenza))}?</p><p class="muted">${plural(bs.length, 'prenotazione verrà controllata', 'prenotazioni verranno controllate')}. Se i posti cambiano posizione nel bus, avvisa i clienti.</p>
      <button class="btn primary" data-act="pPubTripOk">Sì, applica</button><button class="btn ghost" data-act="closeSheet">No</button>`, { title: 'Piantina del viaggio' });
  },
  pPubExt(el, ctx) {
    const t = S.trips.find(x => x.id === E.trip); if (!t) return toast('Scegli il viaggio.', true);
    try { if (!E.layoutId || dirty()) throw new Error('Salva prima la bozza.'); check(E.layout, num(t.posti_totali)); } catch (e) { return toast(e.message + ' Il viaggio ha ' + num(t.posti_totali) + ' posti.', true); }
    const { bs, occ } = occupiedFor(t), ok = new Set(E.layout.rows.flatMap(r => r.cells).filter(c => c.type === 'seat' && c.status === 'available').map(c => String(c.id)));
    const missing = [...occ].filter(s => !ok.has(s));
    if (missing.length) return toast('Questi posti sono già prenotati ma nel disegno mancano o sono bloccati: ' + missing.join(', ') + '.', true);
    if (t.autobus_id && !rawStops(t).length) return toast('Questo viaggio non ha fermate salvate: apri «Modifica viaggio», salvalo e riprova.', true);
    const fb = t.autobus_id && busOf(t.autobus_id);
    sheet(`<p class="big-q">Applicare «${esc(E.layout.name)}» al viaggio ${esc(tripName(t))} del ${esc(dateShort(t.data_partenza))}${num(t.bis_numero) > 1 ? ', bus ' + busNo(t) : ''}, come autobus di un collega da ${num(t.posti_totali)} posti?</p>
      ${fb ? `<p class="muted">Il viaggio non userà più ${esc(busLabel(fb).replace(/, \d+ posti$/, ''))}: quel bus resta libero per altre gite.</p>` : ''}
      <p class="muted">${plural(bs.length, 'prenotazione resta', 'prenotazioni restano')} con gli stessi numeri di posto. Se i posti cambiano posizione nel bus, avvisa i clienti.</p>
      <button class="btn primary" data-act="pPubExtOk">Sì, applica</button><button class="btn ghost" data-act="closeSheet">No</button>`, { title: 'Autobus di un collega' });
  },
  async pPubExtOk(el, ctx) {
    const t = S.trips.find(x => x.id === E.trip); if (!t) return;
    el.disabled = true;
    try {
      const lib = E.lib.find(x => x.id === E.layoutId), cfg = (lib && lib.configurazione) || E.layout;
      const prev = await get('dg3_autobus_esterni_viaggio', { select: 'versione', viaggio_id: 'eq.' + t.id }).catch(() => []);
      const who = (auth.me && (auth.me.nome || auth.me.username)) || '';
      await post('dg3_autobus_esterni_viaggio?on_conflict=viaggio_id', {
        viaggio_id: t.id, posti_totali: num(t.posti_totali), tipo_servizio: 'Autobus di collega', disposizione_verificata: false, attivo: true,
        note: 'Piantina «' + E.layout.name + '» dalla libreria, applicata' + (who ? ' da ' + who : '') + ' il ' + dateShort(today()) + '.',
        versione: prev && prev[0] ? num(prev[0].versione) + 1 : 1, layout_id: E.layoutId, configurazione: cfg
      }, 'resolution=merge-duplicates,return=representation');
      if (t.autobus_id) {
        /* il viaggio lascia il bus della flotta: stesso salvataggio di «Modifica viaggio», con le stesse fermate */
        const st = rawStops(t), body = { titolo: t.titolo, destinazione: t.destinazione, data_partenza: t.data_partenza, ora_partenza: t.ora_partenza || null, prezzo: num(t.prezzo), posti_totali: num(t.posti_totali), autobus_id: null, autobus: null, descrizione: t.descrizione || null, pubblicato: t.pubblicato, stato: t.stato, minimo_partecipanti: num(t.minimo_partecipanti) || 40 };
        try { await rpc('dg_save_trip_v15', { p_id: t.id, p_data: body, p_stops: st.map(s => s.nome), p_site_stops: st.filter(s => s.sul_sito !== false).map(s => s.nome) }); }
        catch (e) { closeSheet(); return toast('Piantina registrata, ma il viaggio ha ancora il suo bus: apri «Modifica viaggio» e metti Autobus «Autobus di un collega». (' + e.message + ')', true); }
      }
      closeSheet(); toast('Fatto: ' + tripName(t) + ' ora usa «' + E.layout.name + '».'); E.lib = null; await load(null, true); ctx.refresh();
    } catch (e) { el.disabled = false; toast(e.message, true); }
  },
  async pPubTripOk(el, ctx) {
    el.disabled = true;
    try { const r = await rpc('dg28_publish_trip_layout_v1', { p_viaggio_id: E.trip, p_layout_id: E.layoutId }); if (!r || r.success !== true) throw new Error((r && (r.error || r.message)) || 'Pubblicazione non confermata dal database.'); closeSheet(); toast('Applicata al viaggio: versione ' + (r.versione || '')); E.lib = null; await load(null, true); ctx.refresh(); }
    catch (e) { el.disabled = false; toast(e.message, true); }
  }
};
export const inputs = {
  pBus(el, ctx) { E.bus = el.value; E.trip = ''; ctx.render(); },
  pTrip(el, ctx) { E.trip = el.value; ctx.render(); },
  pName(el) { if (E.layout) E.layout.name = el.value; },
  pNum(el) { if (!E.sel) return; const c = cur(); const v = el.value.replace(/\D/g, ''); c.id = v; c.label = v; const b = document.querySelector(`.pt-cell[data-r="${E.sel[0]}"][data-c="${E.sel[1]}"]`); if (b) b.textContent = v || '?'; }
};
