/* MEZZI: guasti e problemi dei bus (anomalie) e il controllo prima della partenza (checklist).
   Come «Anomalie» e «Checklist mezzi» della versione web: stesse tabelle anomalie_gestionale e checklist_mezzi.
   Scadenze, rifornimenti e manutenzioni restano in «Gestione flotta». */
import { S, tripName, busGroup } from '../data.js';
import { get, post, patch } from '../api.js';
import { esc, today, addDays, dateShort, plural, titleCase, whenIt } from '../util.js';
import { ic, sheet, closeSheet, toast, empty } from '../ui.js';

const PRIO = ['Bassa', 'Media', 'Alta', 'Critica'];
const CHECK = [['luci', 'Luci'], ['pneumatici', 'Gomme'], ['climatizzazione', 'Aria condizionata'], ['porte', 'Porte'], ['bagagliaio', 'Bagagliaio'], ['estintore', 'Estintore'], ['documentazione', 'Documenti a bordo'], ['pulizia', 'Pulizia'], ['carburante', 'Carburante']];
const D = { an: null, ck: null, loading: false, error: '' };
const V = { tab: 'anomalie', chiuse: false };
async function load(ctx, force = false) {
  if (D.loading || (D.an && !force)) return;
  D.loading = true; D.error = '';
  try {
    const [an, ck] = await Promise.all([get('anomalie_gestionale', { select: '*', order: 'data_segnalazione.desc,created_at.desc', limit: '500' }), get('checklist_mezzi', { select: '*', order: 'data_check.desc,created_at.desc', limit: '300' })]);
    D.an = an || []; D.ck = ck || [];
  } catch (e) { D.error = e.message; }
  D.loading = false; if (ctx) ctx.render();
}
const bus = id => S.fleet.find(f => f.id === id);
const busN = f => f ? titleCase(f.titolo || [f.marca, f.modello].filter(Boolean).join(' ')) + (f.targa ? ' (' + f.targa + ')' : '') : 'Bus';
const fleet = () => S.fleet.filter(f => f.attivo !== false);
const isOpen = a => a.stato === 'Aperta' || a.stato === 'In lavorazione';

export const title = 'Mezzi';
export function render(params, ctx) {
  if (params && params.tab && V.hash !== location.hash) { V.hash = location.hash; if (['anomalie', 'checklist'].includes(params.tab)) V.tab = params.tab; }
  if (!D.an && !D.error) load(ctx);
  const openN = (D.an || []).filter(isOpen).length;
  const head = `<a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>Guasti e controlli dei bus</h1><p>${D.an ? (openN ? plural(openN, 'problema aperto', 'problemi aperti') : 'Nessun problema aperto') : 'Problemi segnalati e controlli prima di partire'}</p></div>
      <div class="head-acts"><a class="btn ghost" href="#/altro?tab=bus">${ic('bus')} Scadenze dei bus</a><button class="btn primary" data-act="${V.tab === 'checklist' ? 'ckNew' : 'anNew'}">${ic('plus')} ${V.tab === 'checklist' ? 'Nuovo controllo' : 'Segnala un problema'}</button></div></header>
    <nav class="tabs" role="tablist">${[['anomalie', 'Problemi', openN], ['checklist', 'Controlli prima di partire', (D.ck || []).length]].map(([k, l, n]) => `<button role="tab" aria-selected="${V.tab === k}" class="${V.tab === k ? 'on' : ''}" data-act="mzTab" data-v="${k}">${l} <small>${n}</small></button>`).join('')}</nav>`;
  if (!D.an) return `<div class="page mezzi">${head}${D.error ? `${empty('Non riesco a caricare', D.error)}<button class="btn ghost" data-act="mzReload">${ic('refresh')} Riprova</button>` : '<div class="boot inline"><p>Carico</p></div>'}</div>`;
  let body;
  if (V.tab === 'checklist') {
    const t0 = today(), soon = [];
    for (const t of S.trips) { if (!t.autobus_id || t.data_partenza < t0 || t.data_partenza > addDays(t0, 3)) continue; if (!D.ck.some(c => c.flotta_id === t.autobus_id && c.data_check >= addDays(t.data_partenza, -2) && c.data_check <= t.data_partenza)) soon.push(t); }
    body = `${soon.length ? `<div class="banner warn-b">${ic('check')}<span>Da controllare prima di partire: ${soon.map(t => `<b>${esc(busN(bus(t.autobus_id)))}</b> per ${esc(tripName(t))} ${esc(dateShort(t.data_partenza))}`).join('; ')}.</span><button class="btn ghost small" data-act="ckNew" data-bus="${soon[0].autobus_id}" data-t="${soon[0].id}">Fai il controllo</button></div>` : ''}
      ${D.ck.length ? `<ul class="mz-list">${D.ck.map(c => { const ko = CHECK.filter(([k]) => !c[k]); return `<li><button class="mz-main" data-act="ckEdit" data-id="${c.id}"><b>${esc(busN(bus(c.flotta_id)))}</b><small>${esc(dateShort(c.data_check))}${c.viaggio_id ? ', ' + esc(tripName(S.trips.find(t => t.id === c.viaggio_id) || {})) : ''}${ko.length && c.esito !== 'OK' ? ', da vedere: ' + esc(ko.map(x => x[1].toLowerCase()).join(', ')) : ''}</small>${c.note ? `<small class="muted">${esc(c.note)}</small>` : ''}</button><span class="chip ${c.esito === 'OK' ? 'ok' : c.esito === 'Non OK' ? 'none' : 'part'}">${esc(c.esito === 'OK' ? 'tutto ok' : c.esito === 'Non OK' ? 'non ok' : 'incompleto')}</span></li>`; }).join('')}</ul>`
        : empty('Nessun controllo ancora', 'Prima di una partenza, spunta luci, gomme, porte, estintore e il resto: resta segnato con la data.')}`;
  } else {
    const list = D.an.filter(a => V.chiuse ? !isOpen(a) : isOpen(a)).sort((a, b) => V.chiuse ? 0 : PRIO.indexOf(b.priorita) - PRIO.indexOf(a.priorita) || String(a.data_segnalazione).localeCompare(String(b.data_segnalazione)));
    body = `<div class="filters" role="group" aria-label="Quali"><button class="${!V.chiuse ? 'on' : ''}" aria-pressed="${!V.chiuse}" data-act="anChiuse" data-v="0">Aperti</button><button class="${V.chiuse ? 'on' : ''}" aria-pressed="${V.chiuse}" data-act="anChiuse" data-v="1">Risolti</button></div>
      ${list.length ? `<ul class="mz-list">${list.map(a => `<li class="p-${esc(String(a.priorita).toLowerCase())}"><button class="mz-main" data-act="anEdit" data-id="${a.id}"><b>${esc(a.titolo)}</b><small>${esc(a.flotta_id ? busN(bus(a.flotta_id)) : 'Nessun bus')}, segnalato ${esc(dateShort(a.data_segnalazione))}${a.stato === 'In lavorazione' ? ', in officina' : ''}${a.data_risoluzione ? ', risolto ' + esc(dateShort(a.data_risoluzione)) : ''}</small>${a.descrizione ? `<small class="muted">${esc(a.descrizione)}</small>` : ''}</button>
        <span class="chip ${a.priorita === 'Critica' || a.priorita === 'Alta' ? 'none' : a.priorita === 'Media' ? 'part' : ''}">${esc(a.priorita === 'Critica' ? 'fermo' : a.priorita.toLowerCase())}</span>${isOpen(a) ? `<button class="btn ghost small" data-act="anFix" data-id="${a.id}">Risolto</button>` : ''}</li>`).join('')}</ul>`
        : empty(V.chiuse ? 'Nessun problema risolto' : 'Nessun problema aperto', V.chiuse ? '' : 'Se un bus ha un guasto o qualcosa da sistemare, segnalalo: resta qui finché non è risolto.')}`;
  }
  return `<div class="page mezzi">${head}${body}</div>`;
}

const A = { id: '', prio: 'Media', stato: 'Aperta' };
function pick(group, v) { document.querySelectorAll(`#sheet [data-act=${group}]`).forEach(b => { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
const busSelect = (id, sel) => `<label class="field">Bus<select id="${id}"><option value="">Scegli il bus</option>${fleet().map(f => `<option value="${f.id}" ${sel === f.id ? 'selected' : ''}>${esc(busN(f))}</option>`).join('')}</select></label>`;
function anSheet(id) {
  const a = id ? D.an.find(x => x.id === id) : null;
  Object.assign(A, { id: id || '', prio: a ? a.priorita : 'Media', stato: a ? a.stato : 'Aperta' });
  sheet(`${busSelect('anBus', a && a.flotta_id)}
    <label class="field">Che problema c’è<input id="anTit" value="${esc(a ? a.titolo : '')}" placeholder="es. Aria condizionata che non raffredda" autocomplete="off"></label>
    <label class="field">Dettagli<textarea id="anDesc" rows="3">${esc(a && a.descrizione || '')}</textarea></label>
    <span class="field-l">Quanto è grave</span><div class="seg" role="group" aria-label="Gravità">${PRIO.map(p => `<button class="${A.prio === p ? 'on' : ''}" aria-pressed="${A.prio === p}" data-act="anPrio" data-v="${p}">${p === 'Critica' ? 'Bus fermo' : p}</button>`).join('')}</div>
    ${a ? `<span class="field-l">A che punto è</span><div class="seg" role="group" aria-label="Stato">${['Aperta', 'In lavorazione', 'Risolta'].map(s => `<button class="${A.stato === s ? 'on' : ''}" aria-pressed="${A.stato === s}" data-act="anStato" data-v="${s}">${s === 'Aperta' ? 'Da sistemare' : s === 'In lavorazione' ? 'In officina' : 'Risolto'}</button>`).join('')}</div>` : ''}
    <label class="field">Data<input id="anData" type="date" value="${esc(a ? a.data_segnalazione : today())}" max="${today()}"></label>
    <button class="btn primary" data-act="anOk">${a ? 'Salva' : 'Segnala'}</button>`, { title: a ? 'Problema del bus' : 'Segnala un problema' });
}
const C = { id: '', vals: {} };
function ckSheet(id, busId = '', tripId = '') {
  const c = id ? D.ck.find(x => x.id === id) : null;
  C.id = id || ''; C.vals = Object.fromEntries(CHECK.map(([k]) => [k, c ? !!c[k] : false]));
  const t0 = today(), trips = S.trips.filter(t => t.data_partenza >= addDays(t0, -1) && t.data_partenza <= addDays(t0, 10)).sort((a, b) => a.data_partenza.localeCompare(b.data_partenza));
  sheet(`${busSelect('ckBus', c ? c.flotta_id : busId)}
    <div class="row2 tight"><label class="field">Data<input id="ckData" type="date" value="${esc(c ? c.data_check : today())}"></label><label class="field">Per la gita (facoltativa)<select id="ckTrip"><option value="">Nessuna</option>${trips.map(t => `<option value="${t.id}" ${(c ? c.viaggio_id : tripId) === t.id ? 'selected' : ''}>${esc(dateShort(t.data_partenza))}, ${esc(tripName(t))}</option>`).join('')}</select></label></div>
    <span class="field-l">Tocca quello che è a posto</span><div class="ck-grid">${CHECK.map(([k, l]) => `<button class="ck-item ${C.vals[k] ? 'on' : ''}" aria-pressed="${C.vals[k]}" data-act="ckTog" data-k="${k}">${ic('check')}<span>${l}</span></button>`).join('')}</div>
    <button class="btn ghost small" data-act="ckAll">Tutto a posto</button>
    <label class="field">Note<input id="ckNote" value="${esc(c && c.note || '')}" placeholder="es. gomma posteriore da controllare" autocomplete="off"></label>
    <button class="btn primary" data-act="ckOk">${c ? 'Salva il controllo' : 'Salva il controllo'}</button>`, { title: 'Controllo del bus', wide: true });
}
export const actions = {
  mzTab(el, ctx) { V.tab = el.dataset.v; ctx.render(); },
  mzReload(el, ctx) { D.error = ''; load(ctx, true); },
  anChiuse(el, ctx) { V.chiuse = el.dataset.v === '1'; ctx.render(); },
  anNew() { anSheet(''); }, anEdit(el) { return anSheet(el.dataset.id); },
  anPrio(el) { A.prio = el.dataset.v; pick('anPrio', A.prio); },
  anStato(el) { A.stato = el.dataset.v; pick('anStato', A.stato); },
  async anOk(el, ctx) {
    const v = id => ((document.getElementById(id) || {}).value || '').trim();
    const row = { flotta_id: v('anBus') || null, titolo: v('anTit'), descrizione: v('anDesc') || null, priorita: A.prio, data_segnalazione: v('anData') || today() };
    if (row.titolo.length < 3) return toast('Scrivi qual è il problema.', true);
    el.disabled = true;
    try {
      if (A.id) await patch('anomalie_gestionale', { id: 'eq.' + A.id }, { ...row, stato: A.stato, data_risoluzione: A.stato === 'Risolta' ? today() : null, updated_at: new Date().toISOString() });
      else await post('anomalie_gestionale', { ...row, stato: 'Aperta' }, 'return=minimal');
      closeSheet(); toast(A.id ? 'Salvato' : 'Problema segnalato'); await load(ctx, true);
    } catch (e) { el.disabled = false; toast(/permission|policy|42501/i.test(e.message) ? 'Non hai il permesso per i mezzi.' : e.message, true); }
  },
  async anFix(el, ctx) {
    el.disabled = true;
    try { await patch('anomalie_gestionale', { id: 'eq.' + el.dataset.id }, { stato: 'Risolta', data_risoluzione: today(), updated_at: new Date().toISOString() }); toast('Segnato come risolto'); await load(ctx, true); }
    catch (e) { el.disabled = false; toast(e.message, true); }
  },
  ckNew(el) { ckSheet('', el.dataset.bus || '', el.dataset.t || ''); }, ckEdit(el) { return ckSheet(el.dataset.id); },
  ckTog(el) { const k = el.dataset.k; C.vals[k] = !C.vals[k]; el.classList.toggle('on', C.vals[k]); el.setAttribute('aria-pressed', C.vals[k]); },
  ckAll() { for (const [k] of CHECK) C.vals[k] = true; document.querySelectorAll('#sheet .ck-item').forEach(b => { b.classList.add('on'); b.setAttribute('aria-pressed', 'true'); }); },
  async ckOk(el, ctx) {
    const v = id => ((document.getElementById(id) || {}).value || '').trim();
    const flotta_id = v('ckBus'); if (!flotta_id) return toast('Scegli il bus.', true);
    const n = CHECK.filter(([k]) => C.vals[k]).length;
    const row = { flotta_id, data_check: v('ckData') || today(), viaggio_id: v('ckTrip') || null, note: v('ckNote') || null, ...C.vals, esito: n === CHECK.length ? 'OK' : n === 0 ? 'Non OK' : 'Incompleta' };
    el.disabled = true;
    try {
      if (C.id) await patch('checklist_mezzi', { id: 'eq.' + C.id }, { ...row, updated_at: new Date().toISOString() });
      else await post('checklist_mezzi', row, 'return=minimal');
      closeSheet(); toast(row.esito === 'OK' ? 'Controllo fatto: tutto a posto' : 'Controllo salvato'); await load(ctx, true);
    } catch (e) { el.disabled = false; toast(e.message, true); }
  }
};
