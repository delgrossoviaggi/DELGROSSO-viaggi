/* GESTIONE DEL VIAGGIO: crea e modifica (con orari e punti d'incontro delle fermate), sito,
   locandina, bus BIS, sposta passeggeri tra i bus, posti DELGROSSO, chiusura, annullamento.
   Stesse funzioni del gestionale attuale: dg_save_trip_v15 (fermate sul sito / solo gestionale; v14 se manca), dg_set_trip_online_state, dg_open_trip_bis_v1,
   dg_reseat_bookings_multibus_v2, dg_reserve_company_seats, dg_trip_closure_preview_v1, dg_close_trip_v1,
   dg26_annulla_viaggio_e_prenotazioni_v1. */
import { S, tripById, tripName, tripStats, groupStats, busGroup, busNo, bookingsOf, nameOf, seatsOf, layoutFor, seatId, seatUsable, seatOwner, isOnline, isSoldOut, isClosed, splitStops, needsBus, paceWords } from './data.js';
import { API, rpc, patch, upload } from './api.js';
import { esc, eur, num, r2, today, uuid, plural, dateShort, titleCase, hhmm } from './util.js';
import { ic, sheet, closeSheet, toast } from './ui.js';
import { autoSeats } from './prenota.js';
import { busyNote, loadCal, CAL } from './calendario.js';

const fleetName = f => f ? titleCase(f.titolo || [f.marca, f.modello].filter(Boolean).join(' ')) : '';
async function busy(el, label, fn) { if (el) { el.disabled = true; el.dataset.t = el.textContent; el.textContent = label; } try { await fn(); } catch (e) { if (el) { el.disabled = false; el.textContent = el.dataset.t; } toast(e.message, true); } }

/* pulsanti nella scheda del viaggio */
export function manageCard(t) {
  const g = busGroup(t), closed = isClosed(t), on = isOnline(t), so = isSoldOut(t), hot = needsBus(g);
  return `<section class="card gv"><div class="sec-row"><h3>Gestione del viaggio</h3><span class="chip ${closed ? '' : on ? (so ? 'part' : 'ok') : 'none'}">${closed ? 'chiuso' : on ? (so ? 'sul sito, sold out' : 'sul sito') : 'non sul sito'}</span></div>
    ${hot && !closed ? `<p class="note hot-n">${ic('bus')} <span><b>Conviene aprire il bus ${hot.next}.</b> ${esc(paceWords(hot).charAt(0).toUpperCase() + paceWords(hot).slice(1))}.</span></p>` : ''}
    ${closed ? `<p class="muted">Il viaggio è chiuso: il riepilogo è salvato e i posti non si cambiano più.</p><div class="manage-grid"><button class="mg" data-act="gvRep">${ic('plus')}<span>Ripeti su un’altra data</span></button></div>` : `<div class="manage-grid">
      <button class="mg" data-act="gvRep">${ic('plus')}<span>Ripeti su un’altra data</span></button>
      ${on && !so && groupStats(g).free > 0 ? `<button class="mg" data-act="riempi" data-id="${t.id}">${ic('seat')}<span>Riempi i posti liberi</span></button>` : ''}
      ${on && !so ? `<a class="mg" href="#/clienti?avvisa=${t.id}">${ic('chat')}<span>Avvisa chi c’era già</span></a>` : ''}
      <button class="mg" data-act="gvEdit">${ic('edit')}<span>Modifica viaggio e fermate</span></button>
      <button class="mg" data-act="gvSite">${ic('globe')}<span>Sul sito</span></button>
      <button class="mg" data-act="gvPoster">${ic('doc')}<span>Locandina sul sito</span></button>
      <button class="mg${hot ? ' hot' : ''}" data-act="gvBis">${ic('bus')}<span>Apri il bus ${g.length + 1} (BIS)</span></button>
      <button class="mg" data-act="gruppiBus">${ic('seat')}<span>Sposta i gruppi in questo bus</span></button>
      ${g.length > 1 ? `<button class="mg" data-act="gvMulti">${ic('swap')}<span>Sposta passeggeri su un altro bus</span></button>` : ''}
      <button class="mg" data-act="gvReserve">${ic('seat')}<span>Posti DELGROSSO</span></button>
      <button class="mg" data-act="gvClose">${ic('check')}<span>Chiudi il viaggio</span></button>
      <button class="mg danger" data-act="gvCancel">${ic('close')}<span>Annulla il viaggio</span></button>
    </div>`}
  </section>`;
}

/* ---------- crea / modifica ---------- */
const F = { stops: [] };
export function tripForm(id) {
  const t = id ? tripById(id) : null;
  const rows = t ? S.stops.filter(s => s.viaggio_id === t.id && s.attiva !== false).sort((a, b) => num(a.ordine) - num(b.ordine)) : [];
  F.split = rows.some(s => splitStops(s.nome).length > 1);
  F.stops = rows.length ? rows.flatMap(s => splitStops(s.nome).map((n, k) => ({ nome: n, orario: k ? '' : String(s.orario || '').slice(0, 5), punto: k ? '' : s.punto_incontro || '', sito: s.sul_sito !== false, prezzo: s.prezzo != null && s.prezzo !== '' ? String(num(s.prezzo)) : '' })))
    : t ? splitStops(t.luogo_partenza).map(n => ({ nome: n, orario: '', punto: '', sito: true, prezzo: '' }))
      : ['San Severo', 'Apricena', 'San Nicandro Garganico'].map(n => ({ nome: n, orario: '', punto: '', sito: true, prezzo: '' }));
  F.id = id || '';
  drawForm(t);
}
function drawForm(t) {
  const v = k => esc(t && t[k] != null ? t[k] : '');
  sheet(`<label class="field">Titolo<input id="tfTitolo" value="${v('titolo')}" placeholder="es. NAPOLI & SPACCANAPOLI 20/12/2026" autocomplete="off"></label>
    <label class="field">Destinazione<input id="tfDest" value="${v('destinazione')}" placeholder="es. Napoli" autocomplete="off"></label>
    <div class="row2 tight"><label class="field">Data<input id="tfData" type="date" value="${v('data_partenza')}"></label><label class="field">Ora<input id="tfOra" type="time" value="${esc(String(t && t.ora_partenza || '').slice(0, 5))}"></label></div>
    <div class="row2 tight"><label class="field">Prezzo a persona (€)<input id="tfPrezzo" type="number" inputmode="decimal" min="0" step="0.01" value="${v('prezzo')}"></label><label class="field">Posti totali<input id="tfPosti" type="number" inputmode="numeric" min="1" value="${v('posti_totali')}"></label></div>
    <label class="field">Autobus<select id="tfBus"><option value="">${t && (S.extLayouts || []).some(x => x.viaggio_id === t.id) ? 'Autobus di un collega' : 'Da assegnare'}</option>${S.fleet.map(f => `<option value="${f.id}" ${t && t.autobus_id === f.id ? 'selected' : ''}>${esc(fleetName(f))}${f.posti ? ', ' + num(f.posti) + ' posti' : ''}</option>`).join('')}</select></label>
    <p class="note warn-n" id="tfBusNote" ${t && busyNote(t.autobus_id, t.data_partenza, t.id) ? '' : 'hidden'}>${t ? esc(busyNote(t.autobus_id, t.data_partenza, t.id)) : ''}</p>
    <span class="field-l">Fermate, orari e punti d'incontro</span>
    <p class="muted small se-help">Le fermate «Solo gestionale» le vedete voi e l'autista e le potete scegliere quando prenotate voi, ma non compaiono sul sito né sulle locandine. Se da una fermata si paga di più (o di meno), scrivi il prezzo accanto: il totale delle prenotazioni da lì si calcola da solo, anche sul sito.</p>
    ${F.split ? '<p class="note">Le fermate erano scritte tutte in una riga: qui le vedi una per una. Se salvi, anche il sito le mostrerà separate.</p>' : ''}
    <div class="stops-ed">${F.stops.map((s, i) => `<div class="se-row"><span class="stop-no">${i + 1}</span><div class="se-f"><input data-se="nome" data-i="${i}" value="${esc(s.nome)}" placeholder="Fermata" aria-label="Fermata ${i + 1}" autocomplete="off"><div class="se-2"><input data-se="orario" data-i="${i}" type="time" value="${esc(s.orario)}" aria-label="Orario fermata ${i + 1}"><input data-se="punto" data-i="${i}" value="${esc(s.punto)}" placeholder="Punto d'incontro" aria-label="Punto d'incontro fermata ${i + 1}" autocomplete="off"></div>
      <label class="se-p"><span>Prezzo da questa fermata</span><input data-se="prezzo" data-i="${i}" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(s.prezzo || '')}" placeholder="come la gita" aria-label="Prezzo a persona da ${esc(s.nome || 'fermata ' + (i + 1))}"><small>€</small></label>
      <div class="seg small se-sito" role="group" aria-label="Dove si vede la fermata ${i + 1}"><button type="button" class="${s.sito ? 'on' : ''}" aria-pressed="${s.sito}" data-act="seSito" data-i="${i}" data-v="1">Sul sito</button><button type="button" class="${s.sito ? '' : 'on'}" aria-pressed="${!s.sito}" data-act="seSito" data-i="${i}" data-v="0">Solo gestionale</button></div></div>
      <div class="se-acts"><button data-act="seUp" data-i="${i}" aria-label="Sposta su" ${i ? '' : 'disabled'}>↑</button><button data-act="seDel" data-i="${i}" aria-label="Togli la fermata">${ic('close')}</button></div></div>`).join('')}</div>
    <button class="btn ghost small add-scad" data-act="seAdd">${ic('plus')} Aggiungi una fermata</button>
    <label class="field">Descrizione per il sito (facoltativa)<textarea id="tfDesc" rows="4">${v('descrizione')}</textarea></label>
    <div class="row2 tight"><label class="field">Sul sito<select id="tfPub"><option value="SI" ${t && t.pubblicato === 'SI' ? 'selected' : ''}>Visibile</option><option value="NO" ${!t || t.pubblicato !== 'SI' ? 'selected' : ''}>Nascosto</option></select></label>
    <label class="field">Stato<select id="tfStato">${['Programmato', 'Confermato', 'SOLD OUT', 'Concluso'].concat(t && t.stato && !['Programmato', 'Confermato', 'SOLD OUT', 'Concluso'].includes(t.stato) ? [t.stato] : []).map(x => `<option ${t && t.stato === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label></div>
    <button class="btn primary" data-act="tfOk">${t ? 'Salva le modifiche' : 'Crea il viaggio'}</button>`, { title: t ? 'Modifica viaggio' : 'Nuovo viaggio', wide: true });
  document.querySelectorAll('#sheet [data-se]').forEach(el => el.addEventListener('input', () => { F.stops[+el.dataset.i][el.dataset.se] = el.value; }));
  const bus = document.getElementById('tfBus'), posti = document.getElementById('tfPosti');
  const note = () => { const n = document.getElementById('tfBusNote'), msg = busyNote(bus.value, (document.getElementById('tfData') || {}).value, t ? t.id : ''); if (n) { n.textContent = msg; n.hidden = !msg; } };
  if (bus) bus.addEventListener('change', () => { if (!t) { const f = S.fleet.find(x => x.id === bus.value); if (f && num(f.posti)) posti.value = num(f.posti); } note(); });
  const dt = document.getElementById('tfData'); if (dt) dt.addEventListener('change', note);
  if (!CAL.mezzi) loadCal(null).then(note);
  F.t = t;
}
function keepForm() { /* conserva i campi principali quando si ridisegna per le fermate */
  const ids = ['tfTitolo', 'tfDest', 'tfData', 'tfOra', 'tfPrezzo', 'tfPosti', 'tfBus', 'tfDesc', 'tfPub', 'tfStato'], vals = {};
  for (const i of ids) { const e = document.getElementById(i); if (e) vals[i] = e.value; }
  const box = document.querySelector('#sheet .sheet-box'), top = box ? box.scrollTop : 0;
  drawForm(F.t);
  for (const i of ids) { const e = document.getElementById(i); if (e && vals[i] != null) e.value = vals[i]; }
  const nb = document.querySelector('#sheet .sheet-box'); if (nb) nb.scrollTop = top;
}
async function saveForm(el, ctx) {
  const t = F.t, v = id => (document.getElementById(id) || {}).value || '';
  /* «San Severo - Penny Via Apricena» resta una fermata sola: il trattino con gli spazi diventa «–»,
     altrimenti si leggerebbe come un elenco di fermate scritte in una riga */
  const stops = F.stops.map(s => ({ ...s, nome: s.nome.trim().replace(/\s+/g, ' ').replace(/\s*\|\s*|\s+-\s*|\s*-\s+/g, ' – ') })).filter(s => s.nome);
  const busId = v('tfBus'), f = S.fleet.find(x => x.id === busId);
  const body = { titolo: v('tfTitolo').trim(), destinazione: v('tfDest').trim(), data_partenza: v('tfData'), ora_partenza: v('tfOra') || null, prezzo: r2(num(v('tfPrezzo'))), posti_totali: Math.floor(num(v('tfPosti'))), autobus_id: busId || null, autobus: f ? fleetName(f) : null, descrizione: v('tfDesc').trim() || null, pubblicato: v('tfPub'), stato: v('tfStato'), minimo_partecipanti: num(t && t.minimo_partecipanti) || 40 };
  if (!body.titolo || !body.destinazione || !body.data_partenza) return toast('Titolo, destinazione e data sono obbligatori.', true);
  if (!(body.posti_totali >= 1)) return toast('Scrivi i posti totali.', true);
  if (!stops.length) return toast('Scrivi almeno una fermata.', true);
  if (new Set(stops.map(s => s.nome.toLowerCase())).size !== stops.length) return toast('Ci sono due fermate con lo stesso nome.', true);
  if (!stops.some(s => s.sito)) return toast('Almeno una fermata deve essere «Sul sito».', true);
  const badPrice = stops.find(s => String(s.prezzo ?? '').trim() !== '' && !(num(s.prezzo) >= 0));
  if (badPrice) return toast('Il prezzo della fermata «' + badPrice.nome + '» non è valido.', true);
  if (f && num(f.posti) && body.posti_totali > num(f.posti)) return toast('Questo autobus ha solo ' + num(f.posti) + ' posti.', true);
  const id = t ? t.id : uuid();
  await busy(el, 'Salvo…', async () => {
    const scelta = await saveTrip(id, body, stops);
    let warn = scelta ? '' : 'Viaggio salvato, ma la scelta «Solo gestionale» non è ancora attiva: per ora tutte le fermate sono sul sito.';
    for (const s of stops) {
      try { await patch('viaggi_fermate', { viaggio_id: 'eq.' + id, nome: 'eq.' + s.nome }, { orario: s.orario || null, punto_incontro: s.punto.trim() || null }); }
      catch { warn = warn || 'Viaggio salvato, ma alcuni orari delle fermate non sono stati salvati: riprova.'; }
      try { await patch('viaggi_fermate', { viaggio_id: 'eq.' + id, nome: 'eq.' + s.nome }, { prezzo: stopPriceValue(s.prezzo) }); }
      catch { if (stopPriceValue(s.prezzo) != null) warn = warn || 'Viaggio salvato, ma il prezzo della fermata «' + s.nome + '» non è stato salvato: riprova.'; }
    }
    closeSheet(); toast(warn || (t ? 'Viaggio aggiornato' : 'Viaggio creato'), !!warn);
    await ctx.refresh(); if (!t) ctx.go('#/viaggio/' + id + '?tab=info');
  });
}

/* prezzo scritto accanto alla fermata: vuoto = prezzo della gita */
const stopPriceValue = x => String(x ?? '').trim() === '' ? null : r2(num(x));
/* salva viaggio e fermate: quelle «Solo gestionale» non vanno sul sito.
   Finché sul server c'è solo dg_save_trip_v14 salva lo stesso, e risponde false se c'erano fermate solo gestionale. */
async function saveTrip(id, body, stops) {
  const names = stops.map(s => s.nome);
  try { await rpc('dg_save_trip_v15', { p_id: id, p_data: body, p_stops: names, p_site_stops: stops.filter(s => s.sito !== false).map(s => s.nome) }); return true; }
  catch (e) {
    if (!/dg_save_trip_v15/.test(String(e && e.message))) throw e;
    await rpc('dg_save_trip_v14', { p_id: id, p_data: body, p_stops: names });
    return stops.every(s => s.sito !== false);
  }
}

/* ---------- RIPETI UNA GITA: stessa gita su un'altra data (fermate con orari, prezzo, bus, piantina, locandina) ---------- */
const R2 = { src: null };
const isoOk = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
export function retitle(title, iso) {
  const [y, m, d] = String(iso).split('-'), rx = /(\d{1,2})([\/.-])(\d{1,2})\2(\d{2,4})/;
  return rx.test(title) ? String(title).replace(rx, (a, x, sep, z, yy) => `${d}${sep}${m}${sep}${yy.length === 2 ? y.slice(2) : y}`) : String(title);
}
export function repeatSheet(src, date = '') {
  const t = busGroup(src)[0] || src; R2.src = t;
  const tl = S.tripLayouts.find(x => x.viaggio_id === t.id && x.layout_id);
  sheet(`<p class="nb-trip">Copia di <b>${esc(tripName(t))}</b> del ${esc(dateShort(t.data_partenza))}: fermate con orari e punti d’incontro, prezzo, bus${tl ? ', piantina' : ''}${t.locandina ? ' e locandina' : ''}. Le prenotazioni non si copiano.</p>
    <label class="field">Nuova data<input id="rpData" type="date" value="${esc(date)}" min="${esc(today())}"></label>
    <label class="field">Titolo<input id="rpTitolo" value="${esc(date ? retitle(t.titolo || '', date) : t.titolo || '')}" autocomplete="off"></label>
    <div class="row2 tight"><label class="field">Ora<input id="rpOra" type="time" value="${esc(String(t.ora_partenza || '').slice(0, 5))}"></label><label class="field">Prezzo a persona (€)<input id="rpPrezzo" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(String(num(t.prezzo)))}"></label></div>
    <label class="field">Autobus<select id="rpBus"><option value="">Da assegnare</option>${S.fleet.map(f => `<option value="${f.id}" ${t.autobus_id === f.id ? 'selected' : ''}>${esc(fleetName(f))}${f.posti ? ', ' + num(f.posti) + ' posti' : ''}</option>`).join('')}</select></label>
    <p class="note warn-n" id="rpNote" hidden></p>
    <label class="check"><input type="checkbox" id="rpPub"><span>Mettila subito sul sito</span></label>
    <p class="muted small">Se non la spunti, la gita resta nascosta: la controlli e poi la metti sul sito da «Sul sito».</p>
    <button class="btn primary" data-act="gvRepOk">${ic('plus')} Crea la gita</button>`, { title: 'Ripeti la gita', wide: true });
  const dt = document.getElementById('rpData'), ti = document.getElementById('rpTitolo'), bus = document.getElementById('rpBus');
  const note = () => {
    const d = dt.value, n = document.getElementById('rpNote'); if (!n) return;
    const same = isoOk(d) ? S.trips.filter(x => x.data_partenza === d && !x.bis_parent_id && String(x.destinazione || '').toLowerCase() === String(t.destinazione || '').toLowerCase()) : [];
    const msg = [busyNote(bus.value, d, ''), same.length ? `C’è già «${tripName(same[0])}» quel giorno.` : ''].filter(Boolean).join(' ');
    n.textContent = msg; n.hidden = !msg;
  };
  dt.addEventListener('change', () => { if (isoOk(dt.value)) ti.value = retitle(t.titolo || '', dt.value); note(); });
  bus.addEventListener('change', note);
  if (!CAL.mezzi) loadCal(null).then(note); else note();
}
async function repeatSave(el, ctx) {
  const t = R2.src, v = id => (document.getElementById(id) || {}).value || '';
  if (!t) return;
  const d = v('rpData'), busId = v('rpBus'), f = S.fleet.find(x => x.id === busId);
  if (!isoOk(d)) return toast('Scegli la nuova data.', true);
  if (d < today()) return toast('La data è già passata.', true);
  const rows = S.stops.filter(s => s.viaggio_id === t.id && s.attiva !== false).sort((a, b) => num(a.ordine) - num(b.ordine));
  const stops = rows.length ? rows.map(s => ({ nome: String(s.nome).trim(), orario: s.orario, punto: s.punto_incontro, sito: s.sul_sito !== false, prezzo: s.prezzo })) : splitStops(t.luogo_partenza).map(n => ({ nome: n, sito: true }));
  if (!stops.length) return toast('La gita di partenza non ha fermate: usa «Nuovo viaggio».', true);
  const posti = f && num(f.posti) ? Math.min(num(t.posti_totali) || num(f.posti), num(f.posti)) : num(t.posti_totali) || 50;
  const body = { titolo: v('rpTitolo').trim() || retitle(t.titolo || '', d), destinazione: t.destinazione, data_partenza: d, ora_partenza: v('rpOra') || null, prezzo: r2(num(v('rpPrezzo'))), posti_totali: posti, autobus_id: busId || null, autobus: f ? fleetName(f) : null, descrizione: t.descrizione || null, pubblicato: (document.getElementById('rpPub') || {}).checked ? 'SI' : 'NO', stato: 'Programmato', minimo_partecipanti: num(t.minimo_partecipanti) || null };
  if (t.locandina) body.locandina = t.locandina;
  const id = uuid(), tl = S.tripLayouts.find(x => x.viaggio_id === t.id && x.layout_id);
  await busy(el, 'Creo…', async () => {
    const warn = (await saveTrip(id, body, stops)) ? [] : ['sito'];
    for (const s of stops) {
      if (!s.orario && !s.punto && stopPriceValue(s.prezzo) == null) continue;
      try { await patch('viaggi_fermate', { viaggio_id: 'eq.' + id, nome: 'eq.' + s.nome }, { orario: s.orario || null, punto_incontro: s.punto || null, ...(stopPriceValue(s.prezzo) != null ? { prezzo: stopPriceValue(s.prezzo) } : {}) }); } catch { warn.push('orari'); }
    }
    if (tl && busId && busId === t.autobus_id) {
      try { const r = await rpc('dg28_publish_trip_layout_v1', { p_viaggio_id: id, p_layout_id: tl.layout_id }); if (!r || r.success !== true) warn.push('piantina'); } catch { warn.push('piantina'); }
    }
    closeSheet();
    toast(warn.length ? `Gita creata, ma ${warn.includes('piantina') ? 'la piantina va pubblicata da «Crea / Modifica piantine»' : warn.includes('sito') ? 'le fermate «Solo gestionale» per ora sono sul sito' : 'alcuni orari delle fermate vanno riscritti'}.` : `Gita creata per ${dateShort(d)}${body.pubblicato === 'SI' ? ' e messa sul sito' : ': è nascosta, mettila sul sito quando è pronta'}.`, !!warn.length);
    await ctx.refresh(); ctx.go('#/viaggio/' + id + '?tab=info');
  });
}

/* ---------- sito: online, nascosto, sold out ---------- */
function siteSheet(t) {
  const on = isOnline(t), so = isSoldOut(t) && /sold/i.test(String(t.stato || ''));
  sheet(`<p class="nb-trip">${esc(tripName(t))}, ${esc(dateShort(t.data_partenza))}: ${on ? (so ? '<b>sul sito, SOLD OUT</b>' : '<b>visibile sul sito</b>') : '<b>non visibile sul sito</b>'}</p>
    ${!on ? `<button class="btn primary" data-act="gvSiteDo" data-v="ONLINE">${ic('globe')} Metti sul sito</button>` : ''}
    ${on && !so ? `<button class="btn ghost" data-act="gvSiteDo" data-v="SOLD_OUT">Segna SOLD OUT</button><p class="muted small">Resta sul sito con la scritta SOLD OUT e online non si prenota più.</p>` : ''}
    ${on && so ? `<button class="btn primary" data-act="gvSiteDo" data-v="REOPEN">Riapri le vendite</button>` : ''}
    ${on ? `<button class="btn danger" data-act="gvSiteDo" data-v="OFFLINE">Togli dal sito</button><p class="muted small">Il viaggio sparisce dal sito. Le prenotazioni già fatte restano.</p>` : ''}`, { title: 'Sul sito' });
}
/* ---------- locandina del sito ---------- */
async function shrink(file) {
  if (!/^image\//.test(file.type || '')) throw new Error('Scegli una foto (JPG, PNG o WEBP).');
  let bmp = null; try { bmp = await createImageBitmap(file); } catch {}
  if (!bmp) return file;
  const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  if (k === 1 && file.size < 1500000 && /jpe?g|webp/i.test(file.type)) return file;
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', .86));
  return blob ? new File([blob], 'locandina.jpg', { type: 'image/jpeg' }) : file;
}
function posterSiteSheet(t) {
  sheet(`${t.locandina ? `<div class="poster-prev"><img src="${esc(t.locandina)}" alt="Locandina di ${esc(tripName(t))}"></div>` : '<p class="muted">Nessuna locandina: sul sito compare una foto dei vostri viaggi.</p>'}
    <label class="btn primary filebtn">${ic('doc')}<span id="poL">${t.locandina ? 'Cambia la locandina' : 'Carica la locandina'}</span><input id="poFile" type="file" accept="image/*"></label>
    ${t.locandina ? '<button class="btn ghost" data-act="gvPosterDel">Togli la locandina</button>' : ''}
    <p class="muted small">Scegli una foto dalla galleria o falla con la fotocamera: si rimpicciolisce da sola e compare subito sul sito.</p>`, { title: 'Locandina sul sito' });
  const fi = document.getElementById('poFile');
  if (fi) fi.onchange = async () => {
    const f = fi.files && fi.files[0]; if (!f) return;
    document.getElementById('poL').textContent = 'Carico la locandina…';
    try {
      const img = await shrink(f), ext = img.type === 'image/png' ? 'png' : img.type === 'image/webp' ? 'webp' : 'jpg', path = 'viaggi/' + t.id + '/' + Date.now() + '.' + ext;
      if (img.size > 15 * 1024 * 1024) throw new Error('La foto è troppo grande (massimo 15 MB).');
      await upload('locandine', path, img);
      const url = API + '/storage/v1/object/public/locandine/' + path;
      await patch('viaggi', { id: 'eq.' + t.id }, { locandina: url });
      t.locandina = url; toast('Locandina caricata'); posterSiteSheet(t);
    } catch (e) { toast(e.message, true); posterSiteSheet(t); }
  };
}
/* ---------- bus BIS ---------- */
function bisSheet(t) {
  const g = busGroup(t), used = new Set(S.trips.filter(x => x.data_partenza === t.data_partenza && x.autobus_id).map(x => x.autobus_id));
  const buses = S.fleet.filter(f => !used.has(f.id));
  sheet(`<p class="muted">Si crea un altro bus per la stessa gita, con le stesse fermate e lo stesso prezzo. Poi puoi spostarci dei passeggeri.</p>
    ${buses.length ? `<label class="field">Bus da aggiungere<select id="biBus">${buses.map(f => `<option value="${f.id}">${esc(fleetName(f))}${f.posti ? ', ' + num(f.posti) + ' posti' : ''}</option>`).join('')}</select></label>
      <label class="check"><input type="checkbox" id="biPub" checked><span>Mettilo subito sul sito</span></label>
      <button class="btn primary" data-act="gvBisOk">Apri il bus ${g.length + 1}</button>` : '<p class="note">Non ci sono bus della flotta liberi in questa data.</p>'}`, { title: 'Apri il bus ' + (g.length + 1) });
}
/* ---------- sposta passeggeri su un altro bus ---------- */
function multiSheet(t) {
  const others = busGroup(t).filter(x => x.id !== t.id);
  const list = bookingsOf(t.id).filter(b => !b.riserva_aziendale).sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'it'));
  sheet(`<label class="field">Sposta dal bus ${busNo(t)} al<select id="mbTo">${others.map(x => `<option value="${x.id}">bus ${busNo(x)}, ${plural(tripStats(x).free, 'posto libero', 'posti liberi')}</option>`).join('')}</select></label>
    <span class="field-l">Chi sposti</span>
    <div class="move-list">${list.map(b => `<label class="mv"><input type="checkbox" data-mb="${b.id}" data-p="${num(b.posti)}"><span><b>${esc(nameOf(b))}</b><small>${plural(num(b.posti), 'persona', 'persone')}${seatsOf(b).length ? ', posti ' + esc(seatsOf(b).join(' ')) : ''}${b.fermata_partenza ? ', ' + esc(titleCase(b.fermata_partenza)) : ''}</small></span></label>`).join('')}</div>
    <p class="muted small">I posti sul bus di arrivo si scelgono da soli, vicini se possibile. I pagamenti restano collegati.</p>
    <button class="btn primary" data-act="gvMultiOk">Sposta</button>`, { title: 'Sposta su un altro bus' });
}
/* ---------- posti DELGROSSO (gratuiti: autista, accompagnatore, ospiti) ---------- */
const R = { sel: new Set() };
function reserveSheet(t) {
  R.sel = new Set();
  const rows = layoutFor(t), cols = Math.max(...rows.map(r => (r.cells || []).length), 1), mine = bookingsOf(t.id).filter(b => b.riserva_aziendale);
  sheet(`${mine.length ? `<p class="note">Già riservati: ${mine.map(b => 'n. ' + esc(seatsOf(b).join(', ') || '?')).join(', ')}. Per liberarli apri il posto sulla piantina e annulla.</p>` : ''}
    <p class="muted small">Posti gratuiti per autista, accompagnatore o ospiti: tocca i posti da riservare.</p>
    ${rows.length ? `<div class="pk-wrap"><div class="seatmap small-map" style="--cols:${cols}"><div class="front"><span class="wheel" aria-hidden="true"></span><span>Autista</span></div>${rows.map(r => `<div class="seatrow">${(r.cells || []).map(c => {
      if (c.type !== 'seat') return `<span class="cell ${c.type === 'door' ? 'door' : 'gap'}"></span>`;
      const s = seatId(c), o = seatOwner(t, s);
      if (o) return `<span class="cell seat busy${o.riserva_aziendale ? ' res' : ''}">${esc(s)}</span>`;
      if (!seatUsable(c)) return `<span class="cell seat off">${esc(s)}</span>`;
      return `<button class="cell seat free" data-act="rsSeat" data-v="${esc(s)}" aria-pressed="false">${esc(s)}</button>`;
    }).join('')}</div>`).join('')}</div></div>` : '<p class="note">Questo bus non ha la piantina.</p>'}
    <label class="field">Nota (facoltativa)<input id="rsNote" placeholder="es. accompagnatore" autocomplete="off"></label>
    <button class="btn primary" id="rsOk" data-act="gvReserveOk" disabled>Tocca i posti da riservare</button>`, { title: 'Posti DELGROSSO', wide: true });
}
/* ---------- chiusura e annullamento ---------- */
async function closeSheetTrip(t) {
  sheet('<div class="pdf-wait"><span class="spin"></span><p>Controllo il viaggio</p></div>', { title: 'Chiudi il viaggio' });
  let p; try { p = await rpc('dg_trip_closure_preview_v1', { p_trip_id: t.id }); } catch (e) { sheet(`<p class="err">${esc(e.message)}</p>`, { title: 'Chiudi il viaggio' }); return; }
  const s = p.summary || {}, w = p.warnings || [], bl = p.blockers || [];
  sheet(`<dl class="kv"><dt>Prenotazioni</dt><dd>${num(s.prenotazioni)}</dd><dt>Passeggeri</dt><dd>${num(s.passeggeri_clienti)}</dd><dt>Incassato</dt><dd>${eur(s.incassato)}</dd><dt>Da incassare</dt><dd>${eur(s.residuo)}</dd><dt>Costi</dt><dd>${eur(s.costi_economia)}</dd><dt>Margine</dt><dd>${eur(s.margine)}</dd></dl>
    ${bl.map(x => `<p class="err">${esc(x)}</p>`).join('')}
    ${w.length ? `<div class="note"><b>Da controllare</b><ul>${w.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}
    <p class="muted small">La chiusura salva il riepilogo finale e blocca le modifiche ai posti. Per riaprirlo serve la versione web.</p>
    ${p.can_close ? `<label class="field">Nota (facoltativa)<input id="ctNote" autocomplete="off"></label>${w.length ? '<label class="check"><input type="checkbox" id="ctForce"><span>Ho controllato gli avvisi: chiudi lo stesso</span></label>' : ''}<button class="btn primary" data-act="gvCloseOk" data-w="${w.length}">Chiudi il viaggio</button>` : ''}`, { title: 'Chiudi il viaggio' });
}
function cancelTrip(t) {
  const st = tripStats(t), paid = st.bs.filter(b => num(b.pagato) > 0), tot = r2(paid.reduce((a, b) => a + num(b.pagato), 0));
  sheet(`<p class="err">Vengono annullate tutte le ${st.bs.length} prenotazioni (${plural(st.pax, 'persona', 'persone')}) e il viaggio sparisce dal sito. ${paid.length ? plural(paid.length, 'cliente ha', 'clienti hanno') + ' già pagato ' + eur(tot) + ': poi dovrai restituire i soldi e registrare i rimborsi. ' : ''}Non si può tornare indietro.</p>
    <label class="field">Motivo<textarea id="caWhy" rows="3" placeholder="es. numero minimo non raggiunto"></textarea></label>
    <label class="field">Per confermare scrivi ANNULLA VIAGGIO<input id="caConf" autocomplete="off" autocapitalize="characters" spellcheck="false"></label>
    <button class="btn danger" data-act="gvCancelOk">Annulla il viaggio</button>`, { title: 'Annullare il viaggio?' });
}

export function tripActions(getTrip) {
  const T = () => getTrip();
  return {
    gvEdit() { tripForm(T().id); },
    gvRep() { repeatSheet(T()); },
    gvRepOk(el, ctx) { return repeatSave(el, ctx); },
    seAdd() { F.stops.push({ nome: '', orario: '', punto: '', sito: true, prezzo: '' }); keepForm(); },
    seSito(el) { const s = F.stops[+el.dataset.i]; if (s) { s.sito = el.dataset.v === '1'; keepForm(); } },
    seDel(el) { F.stops.splice(+el.dataset.i, 1); keepForm(); },
    seUp(el) { const i = +el.dataset.i; if (i > 0) { [F.stops[i - 1], F.stops[i]] = [F.stops[i], F.stops[i - 1]]; keepForm(); } },
    tfOk(el, ctx) { return saveForm(el, ctx); },
    gvSite() { siteSheet(T()); },
    gvSiteDo(el, ctx) { const a = el.dataset.v; busy(el, 'Un momento…', async () => { await rpc('dg_set_trip_online_state', { p_trip_id: T().id, p_action: a }); closeSheet(); toast({ ONLINE: 'Ora è visibile sul sito', OFFLINE: 'Tolto dal sito', SOLD_OUT: 'Segnato SOLD OUT', REOPEN: 'Vendite riaperte' }[a]); ctx.refresh(); }); },
    gvPoster() { posterSiteSheet(T()); },
    gvPosterDel(el) { const t = T(); busy(el, 'Tolgo…', async () => { await patch('viaggi', { id: 'eq.' + t.id }, { locandina: null }); t.locandina = null; toast('Locandina tolta'); posterSiteSheet(t); }); },
    gvBis() { bisSheet(T()); },
    gvBisOk(el, ctx) { const t = T(); busy(el, 'Apro…', async () => { const r = await rpc('dg_open_trip_bis_v1', { p_source_trip_id: t.id, p_bus_id: document.getElementById('biBus').value, p_publish: document.getElementById('biPub').checked }); closeSheet(); toast('Aperto il bus ' + (r && r.bis_numero || busGroup(t).length + 1) + (r && r.bus_conflict ? ': il bus scelto non era libero, cambialo da «Modifica viaggio»' : '')); await ctx.refresh(); if (r && r.trip_id) ctx.go('#/viaggio/' + r.trip_id + '?tab=passeggeri'); }); },
    gvMulti() { multiSheet(T()); },
    gvMultiOk(el, ctx) {
      const t = T(), to = tripById((document.getElementById('mbTo') || {}).value), sel = [...document.querySelectorAll('#sheet [data-mb]:checked')];
      if (!to || !sel.length) return toast('Scegli chi spostare.', true);
      const pax = sel.reduce((a, x) => a + num(x.dataset.p), 0), seats = autoSeats(to, pax);
      if (tripStats(to).free < pax || (layoutFor(to).length && seats.length !== pax)) return toast('Sul bus di arrivo non ci sono abbastanza posti liberi.', true);
      busy(el, 'Sposto…', async () => { await rpc('dg_reseat_bookings_multibus_v2', { p_booking_ids: sel.map(x => x.dataset.mb), p_target_trip_id: to.id, p_target_seats: seats.map(String) }); closeSheet(); toast(plural(pax, 'persona spostata', 'persone spostate') + ' sul bus ' + busNo(to)); ctx.refresh(); });
    },
    gvReserve() { reserveSheet(T()); },
    rsSeat(el) { const s = el.dataset.v; R.sel.has(s) ? R.sel.delete(s) : R.sel.add(s); const on = R.sel.has(s); el.className = 'cell seat ' + (on ? 'sel' : 'free'); el.setAttribute('aria-pressed', on); const b = document.getElementById('rsOk'), xs = [...R.sel].sort((a, b) => num(a) - num(b)); b.disabled = !xs.length; b.textContent = xs.length ? 'Riserva ' + plural(xs.length, 'posto', 'posti') + ' (' + xs.join(', ') + ')' : 'Tocca i posti da riservare'; },
    gvReserveOk(el, ctx) { const t = T(), seats = [...R.sel].sort((a, b) => num(a) - num(b)); busy(el, 'Riservo…', async () => { await rpc('dg_reserve_company_seats', { p_trip_id: t.id, p_seats: seats, p_note: (document.getElementById('rsNote') || {}).value.trim() || null }); closeSheet(); toast('Riservati per DELGROSSO: posti ' + seats.join(', ')); ctx.refresh(); }); },
    gvClose() { closeSheetTrip(T()); },
    gvCloseOk(el, ctx) { const t = T(), w = num(el.dataset.w), force = !!(document.getElementById('ctForce') || {}).checked; if (w && !force) return toast('Spunta «Ho controllato gli avvisi» per chiudere.', true); busy(el, 'Chiudo…', async () => { await rpc('dg_close_trip_v1', { p_trip_id: t.id, p_note: ((document.getElementById('ctNote') || {}).value || '').trim() || null, p_force: force }); closeSheet(); toast('Viaggio chiuso'); ctx.refresh(); }); },
    gvCancel() { cancelTrip(T()); },
    gvCancelOk(el, ctx) {
      const t = T(), why = ((document.getElementById('caWhy') || {}).value || '').trim(), conf = ((document.getElementById('caConf') || {}).value || '').trim().toUpperCase().replace(/\s+/g, ' ');
      if (why.length < 8) return toast('Scrivi il motivo (almeno 8 lettere).', true);
      if (conf !== 'ANNULLA VIAGGIO') return toast('Scrivi ANNULLA VIAGGIO per confermare.', true);
      busy(el, 'Annullo…', async () => { const r = await rpc('dg26_annulla_viaggio_e_prenotazioni_v1', { p_viaggio_id: t.id, p_motivo: why, p_conferma: conf });
        await ctx.refresh(); ctx.go('#/viaggi');
        sheet(`<div class="closed-ok">${ic('check')}<div><b>Viaggio annullato</b><small>${num(r && r.prenotazioni_annullate)} prenotazioni annullate.${num(r && r.totale_rimborsi_da_eseguire) > 0 ? ' Da restituire ' + eur(r.totale_rimborsi_da_eseguire) + ' a ' + plural(num(r.prenotazioni_con_rimborso), 'cliente', 'clienti') + ': registra i rimborsi dalla scheda di ognuno.' : ''}</small></div></div><button class="btn ghost" data-act="closeSheet">Chiudi</button>`, { title: 'Viaggio annullato' }); });
    }
  };
}
