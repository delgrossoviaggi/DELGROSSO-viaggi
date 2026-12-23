/* GESTIONE DELLA PRENOTAZIONE: modifica dei dati, sposta su un'altra gita o un altro bus,
   segna assenti, rimborso, annulla. Stesse regole e funzioni del gestionale attuale
   (dg_save_booking_v13 per prenotazione e posti, dg_register_payment per i rimborsi). */
import { S, tripById, tripName, tripStats, stopsOf, stopPrice, nameOf, seatsOf, residuo, busGroup, busNo, myName } from './data.js';
import { rpc } from './api.js';
import { esc, eur, num, r2, today, plural, dateShort } from './util.js';
import { ic, sheet, closeSheet, toast } from './ui.js';
import { autoSeats, freeSeats } from './prenota.js';

const METODI = ['Contanti', 'Bonifico', 'POS'];
const raw = b => String(b.cliente_nome || b.cliente || 'Cliente').trim();
const body = (b, over = {}) => ({ viaggio_id: b.viaggio_id, fermata_partenza: b.fermata_partenza || 'Non indicata', giorni_acconto: num(b.giorni_acconto) || 2, cliente: raw(b), cliente_nome: raw(b), telefono: b.telefono || null, email: b.email || null, posti: num(b.posti) || 1, totale: num(b.totale), stato: b.stato || 'In attesa acconto', note: b.note || null, ...over });
const find = id => S.bookings.find(x => x.id === id);
/* annulla una prenotazione: i posti tornano liberi, i pagamenti restano registrati */
export const cancelBooking = b => rpc('dg_save_booking_v13', { p_id: b.id, p_seats: [], p_data: body(b, { stato: 'Annullata' }) });
const back = id => `<button class="btn ghost" data-act="booking" data-id="${id}">Indietro</button>`;
const dayIt = () => new Date().toLocaleDateString('it-IT', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Rome' });
async function busy(el, label, fn) { el.disabled = true; const t = el.textContent; el.textContent = label; try { await fn(); } catch (e) { el.disabled = false; el.textContent = t; toast(e.message, true); } }

/* pulsanti nella scheda della prenotazione */
export const manageButtons = b => `<div class="manage-grid">
  <button class="mg" data-act="bkEdit" data-id="${b.id}">${ic('edit')}<span>Modifica dati</span></button>
  <button class="mg" data-act="bkMove" data-id="${b.id}">${ic('next')}<span>Sposta su un'altra gita</span></button>
  <button class="mg" data-act="bkAbsent" data-id="${b.id}">${ic('people')}<span>Segna assenti</span></button>
  ${num(b.pagato) > 0 ? `<button class="mg" data-act="bkRefund" data-id="${b.id}">${ic('money')}<span>Registra un rimborso</span></button>` : ''}
  <button class="mg danger" data-act="bkCancel" data-id="${b.id}">${ic('close')}<span>Annulla prenotazione</span></button>
</div>`;

/* ---------- modifica dati ---------- */
function editSheet(id) {
  const b = find(id); if (!b) return;
  const t = tripById(b.viaggio_id), stops = stopsOf(t || {}), names = stops.map(s => s.nome);
  const cur = b.fermata_partenza || '';
  sheet(`<label class="field">Nome e cognome<input id="ebNome" value="${esc(raw(b))}" autocomplete="off"></label>
    <label class="field">Telefono<input id="ebTel" type="tel" inputmode="tel" value="${esc(b.telefono || '')}" autocomplete="off"></label>
    <label class="field">Fermata<select id="ebFerm">${(cur && !names.some(n => n.toLowerCase() === cur.toLowerCase()) ? [cur] : []).concat(names).map(n => `<option ${n.toLowerCase() === cur.toLowerCase() ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <div class="row2 tight"><label class="field">Persone<input id="ebPosti" type="number" inputmode="numeric" min="1" value="${num(b.posti)}"></label><label class="field">Totale (€)<input id="ebTot" type="number" inputmode="decimal" min="0" step="0.01" value="${num(b.totale)}"></label></div>
    <label class="field">Note<input id="ebNote" value="${esc(b.note || '')}" autocomplete="off"></label>
    <p class="muted small">Se cambi le persone, i posti si riassegnano da soli (poi puoi sceglierli da «Cambia posti»). Prezzo a persona <b id="ebPrezzo">${eur(stopPrice(t, cur))}</b>. Pagato finora ${eur(b.pagato)}.</p>
    <button class="btn primary" data-act="bkEditOk" data-id="${id}">Salva le modifiche</button>${back(id)}`, { title: 'Modifica ' + nameOf(b) });
  /* il totale segue persone e fermata (prezzo della fermata, se ne ha uno); un totale scritto a mano resta se cambi solo la fermata */
  const p = document.getElementById('ebPosti'), fe = document.getElementById('ebFerm'), to = document.getElementById('ebTot'), pr = document.getElementById('ebPrezzo');
  let lastStop = cur;
  if (p && t) p.oninput = () => { to.value = r2(stopPrice(t, fe ? fe.value : cur) * num(p.value)); };
  if (fe && t) fe.onchange = () => {
    if (Math.abs(num(to.value) - r2(stopPrice(t, lastStop) * num(p.value))) < 0.005) to.value = r2(stopPrice(t, fe.value) * num(p.value));
    if (pr) pr.textContent = eur(stopPrice(t, fe.value));
    lastStop = fe.value;
  };
}
async function editOk(el, ctx) {
  const b = find(el.dataset.id); if (!b) return;
  const v = id => (document.getElementById(id) || {}).value || '';
  const nome = v('ebNome').trim().replace(/\s+/g, ' '), ferm = v('ebFerm').trim(), posti = Math.floor(num(v('ebPosti'))), tot = r2(num(v('ebTot')));
  if (nome.length < 2 || !ferm) return toast('Nome e fermata sono obbligatori.', true);
  if (!(posti >= 1)) return toast('Persone non valide.', true);
  if (tot < num(b.pagato) - 0.004) return toast('Il totale non può essere minore di quanto già pagato (' + eur(b.pagato) + ').', true);
  const t = tripById(b.viaggio_id);
  let seats = seatsOf(b);
  if (t && posti !== seats.length) {
    if (posti - num(b.posti) > tripStats(t).free) return toast('Su questo bus restano solo ' + plural(tripStats(t).free, 'posto libero', 'posti liberi') + '.', true);
    const free = freeSeats(t, b.id).filter(x => !seats.includes(x));
    seats = posti < seats.length ? seats.slice(0, posti) : seats.concat(free.slice(0, posti - seats.length));
    if (seats.length !== posti) seats = [];
  }
  await busy(el, 'Salvo…', async () => {
    await rpc('dg_save_booking_v13', { p_id: b.id, p_seats: seats, p_data: body(b, { cliente: nome, cliente_nome: nome, telefono: v('ebTel').trim() || null, fermata_partenza: ferm, posti, totale: tot, note: v('ebNote').trim() || null }) });
    closeSheet(); toast('Prenotazione aggiornata'); ctx.refresh();
  });
}

/* ---------- sposta su un'altra gita o un altro bus ---------- */
function moveSheet(id) {
  const b = find(id); if (!b) return;
  const from = tripById(b.viaggio_id), need = num(b.posti);
  const opts = S.trips.filter(t => t.id !== b.viaggio_id && t.data_partenza >= today() && tripStats(t).free >= need && !/chius/i.test(String(t.stato || '')));
  sheet(`<p class="nb-trip">${esc(nameOf(b))}, ${plural(need, 'persona', 'persone')}, ora su <b>${esc(from ? tripName(from) + ' ' + dateShort(from.data_partenza) : '')}</b></p>
    ${opts.length ? `<div class="move-list">${opts.map(t => `<label class="mv"><input type="radio" name="mvTrip" value="${t.id}"><span><b>${esc(tripName(t))}${busGroup(t).length > 1 ? ' bus ' + busNo(t) : ''}</b><small>${esc(dateShort(t.data_partenza))}, ${plural(tripStats(t).free, 'posto libero', 'posti liberi')}</small></span></label>`).join('')}</div>
      <p class="muted small">I pagamenti restano collegati alla prenotazione. I posti nuovi si scelgono da soli, vicini se possibile. Totale e fermata restano uguali: se serve, cambiali dopo con «Modifica dati».</p>
      <button class="btn primary" data-act="bkMoveOk" data-id="${id}">Sposta</button>` : '<p class="muted">Nessun\'altra gita in programma ha abbastanza posti liberi.</p>'}
    ${back(id)}`, { title: 'Sposta su un\'altra gita' });
}
async function moveOk(el, ctx) {
  const b = find(el.dataset.id); if (!b) return;
  const sel = document.querySelector('#sheet input[name=mvTrip]:checked'); if (!sel) return toast('Scegli la gita.', true);
  const t = tripById(sel.value); if (!t) return;
  const seats = autoSeats(t, num(b.posti));
  await busy(el, 'Sposto…', async () => {
    await rpc('dg_save_booking_v13', { p_id: b.id, p_seats: seats, p_data: body(b, { viaggio_id: t.id }) });
    closeSheet(); toast('Spostata su ' + tripName(t) + ' ' + dateShort(t.data_partenza)); ctx.refresh();
  });
}

/* ---------- segna assenti: la prenotazione si riduce a chi si è presentato.
   Se non viene nessuno la prenotazione si annulla e i soldi pagati restano (quota trattenuta, nessun rimborso). ---------- */
const A = { id: '', pres: 1, free: new Set(), tot: 0, edited: false };
function absentSheet(id, keep = false) {
  const b = find(id); if (!b) return;
  const tot = num(b.posti), paid = r2(num(b.pagato)), t = tripById(b.viaggio_id), price = (t && stopPrice(t, b.fermata_partenza)) || r2(num(b.totale) / Math.max(1, tot));
  const seats = seatsOf(b);
  if (!keep || A.id !== id) { A.id = id; A.pres = Math.max(0, tot - 1); A.edited = false; }
  const abs = tot - A.pres;
  if (!keep || A.free.size !== abs) A.free = new Set(seats.slice(seats.length - abs));
  if (!A.edited) A.tot = r2(Math.max(paid, num(b.totale) - abs * price));
  const none = A.pres === 0;
  sheet(`<p class="nb-trip">${esc(nameOf(b))}: prenotati ${tot}, pagato ${eur(paid)} su ${eur(b.totale)}</p>
    <div class="nb-row"><span class="field-l">Quanti si sono presentati?</span><div class="stepper"><button data-act="abStep" data-id="${id}" data-v="-1" ${A.pres <= 0 ? 'disabled' : ''} aria-label="Uno in meno">−</button><b>${A.pres}</b><button data-act="abStep" data-id="${id}" data-v="1" ${A.pres >= tot - 1 ? 'disabled' : ''} aria-label="Uno in più">+</button></div></div>
    ${none ? `<p class="note">Non viene nessuno: la prenotazione si annulla e ${seats.length ? 'i posti n. ' + esc(seats.join(', ')) + ' tornano liberi' : 'non occupa più posti'}. ${paid > 0 ? 'I ' + eur(paid) + ' già pagati restano a noi: nessun rimborso.' : 'Non aveva pagato niente.'}</p>`
      : seats.length ? `<span class="field-l">Posti da liberare: scegline ${abs}</span><div class="chips">${seats.map(s => `<button class="chip pick ${A.free.has(s) ? 'on' : ''}" data-act="abSeat" data-v="${esc(s)}" aria-pressed="${A.free.has(s)}">n. ${esc(s)}</button>`).join('')}</div>` : ''}
    ${none ? '<p class="muted small">Sulla prenotazione resta una nota con data e importo trattenuto.</p>' : `<label class="field">Nuovo totale della prenotazione (€)<input id="abTot" type="number" inputmode="decimal" min="0" step="0.01" value="${A.tot.toFixed(2)}"></label>
    <dl class="kv"><dt>Non più dovuti</dt><dd id="abOff">${eur(Math.max(0, r2(num(b.totale) - A.tot)))}</dd><dt>Resta da pagare</dt><dd id="abLeft">${eur(Math.max(0, r2(A.tot - paid)))}</dd></dl>
    <p class="muted small">Proposta: gli assenti non pagano la loro quota (${eur(price)} a testa), ma quello che è già stato pagato non si restituisce. Sulla prenotazione resta una nota.</p>`}
    <button class="btn primary" data-act="abOk" data-id="${id}">${none ? 'Conferma: non viene nessuno' : `Conferma: ${A.pres} presenti su ${tot}`}</button>${back(id)}`, { title: 'Segna assenti' });
  const i = document.getElementById('abTot');
  if (i) i.oninput = () => { A.tot = r2(num(i.value)); A.edited = true; document.getElementById('abOff').textContent = eur(Math.max(0, r2(num(b.totale) - A.tot))); document.getElementById('abLeft').textContent = eur(Math.max(0, r2(A.tot - paid))); };
}
async function absentOk(el, ctx) {
  const b = find(el.dataset.id); if (!b) return;
  const tot = num(b.posti), paid = r2(num(b.pagato)), seats = seatsOf(b), absent = tot - A.pres;
  if (A.pres === 0) return noneCame(el, ctx, b);
  if (seats.length && A.free.size !== absent) return toast('Scegli ' + plural(absent, 'posto', 'posti') + ' da liberare (ora ' + A.free.size + ').', true);
  if (A.tot < paid - 0.004) return toast('Il totale non può scendere sotto a quanto già pagato (' + eur(paid) + '). Per restituire soldi usa «Registra un rimborso».', true);
  const off = Math.max(0, r2(num(b.totale) - A.tot));
  const line = dayIt() + ': presenti ' + A.pres + ' su ' + tot + '. ' + plural(absent, 'assente', 'assenti') + ': ' + eur(off) + ' non dovuti, prenotazione ridotta a ' + plural(A.pres, 'persona', 'persone') + ' e ' + eur(A.tot) + ' (deciso da ' + (myName() || 'operatore') + ').';
  await busy(el, 'Salvo…', async () => {
    await rpc('dg_save_booking_v13', { p_id: b.id, p_seats: seats.filter(s => !A.free.has(s)), p_data: body(b, { posti: A.pres, totale: A.tot, note: [b.note, line].filter(Boolean).join(' ') }) });
    closeSheet(); toast('Fatto: ' + A.pres + ' presenti, totale ' + eur(A.tot)); ctx.refresh();
  });
}

/* nessuno si è presentato: prenotazione annullata, posti liberi, soldi pagati trattenuti (il totale scende a quanto già pagato) */
async function noneCame(el, ctx, b) {
  const tot = num(b.posti), paid = r2(num(b.pagato));
  const line = dayIt() + ': non è venuto nessuno (' + plural(tot, 'prenotato', 'prenotati') + '). ' + (paid > 0 ? 'I ' + eur(paid) + ' pagati restano a noi, quota trattenuta: nessun rimborso' : 'Non aveva pagato niente') + ' (deciso da ' + (myName() || 'operatore') + ').';
  await busy(el, 'Salvo…', async () => {
    await rpc('dg_save_booking_v13', { p_id: b.id, p_seats: [], p_data: body(b, { stato: 'Annullata', totale: paid, note: [b.note, line].filter(Boolean).join(' ') }) });
    closeSheet(); toast(paid > 0 ? 'Fatto: annullata, ' + eur(paid) + ' trattenuti' : 'Fatto: prenotazione annullata'); ctx.refresh();
  });
}

/* ---------- rimborso ---------- */
function refundSheet(id) {
  const b = find(id); if (!b) return;
  const max = num(b.pagato);
  sheet(`<p class="nb-trip">${esc(nameOf(b))} ha pagato <b>${eur(max)}</b>. Il rimborso viene registrato e tolto dal pagato.</p>
    <label class="field">Importo restituito (€)<input id="rfImp" type="number" inputmode="decimal" min="0.01" step="0.01" max="${max}" value="${max}"></label>
    <div class="seg met" role="group" aria-label="Come lo restituisci">${METODI.map((m, i) => `<button class="${i === 0 ? 'on' : ''}" data-act="rfMet" data-v="${m}" aria-pressed="${i === 0}">${m}</button>`).join('')}</div>
    <label class="field">Motivo<input id="rfNote" placeholder="es. viaggio annullato dal cliente" autocomplete="off"></label>
    <button class="btn danger" data-act="rfOk" data-id="${id}">Registra il rimborso</button>${back(id)}`, { title: 'Rimborso' });
}
async function refundOk(el, ctx) {
  const b = find(el.dataset.id); if (!b) return;
  const imp = r2(num((document.getElementById('rfImp') || {}).value)), note = ((document.getElementById('rfNote') || {}).value || '').trim();
  const met = (document.querySelector('#sheet [data-act=rfMet].on') || {}).dataset?.v || 'Contanti';
  if (!(imp > 0) || imp > num(b.pagato) + 0.005) return toast('Importo non valido (massimo ' + eur(b.pagato) + ').', true);
  if (note.length < 3) return toast('Scrivi il motivo del rimborso.', true);
  await busy(el, 'Registro…', async () => {
    const r = await rpc('dg_register_payment', { p_booking_id: b.id, p_tipo: 'Rimborso', p_importo: imp, p_metodo: met, p_data: today(), p_note: note });
    const pid = r && r.payment_id;
    sheet(`<div class="closed-ok">${ic('check')}<div><b>Rimborso registrato</b><small>${esc(nameOf(b))}: ${eur(imp)} ${met === 'Contanti' ? 'in contanti' : 'con ' + esc(met)}.</small></div></div>
      ${pid ? `<button class="btn ghost" data-act="ricevuta" data-id="${pid}">${ic('doc')} Ricevuta del rimborso in PDF</button>` : ''}<button class="btn ghost" data-act="closeSheet">Chiudi</button>`, { title: 'Rimborso' });
    ctx.refresh();
  });
}

/* ---------- annulla ---------- */
function cancelSheet(id) {
  const b = find(id); if (!b) return;
  sheet(`<p class="big-q">Annullare la prenotazione di <b>${esc(nameOf(b))}</b>?</p>
    <p>${plural(num(b.posti), 'posto', 'posti')}${seatsOf(b).length ? ' (n. ' + esc(seatsOf(b).join(', ')) + ')' : ''}: tornano liberi.</p>
    ${num(b.pagato) > 0 ? `<p class="note">Ha già pagato ${eur(b.pagato)}: i pagamenti restano registrati. Se restituisci i soldi, registra il rimborso.</p>` : ''}
    <button class="btn danger" data-act="bkCancelOk" data-id="${id}">Sì, annulla la prenotazione</button>${back(id)}`, { title: 'Annulla prenotazione' });
}
async function cancelOk(el, ctx) {
  const b = find(el.dataset.id); if (!b) return;
  await busy(el, 'Annullo…', async () => {
    await rpc('dg_save_booking_v13', { p_id: b.id, p_seats: [], p_data: body(b, { stato: 'Annullata' }) });
    closeSheet(); toast('Prenotazione annullata'); ctx.refresh();
  });
}

export const manageActions = {
  bkEdit(el) { return editSheet(el.dataset.id); }, bkEditOk(el, ctx) { return editOk(el, ctx); },
  bkMove(el) { return moveSheet(el.dataset.id); }, bkMoveOk(el, ctx) { return moveOk(el, ctx); },
  bkAbsent(el) { return absentSheet(el.dataset.id); },
  abStep(el) { A.pres += Number(el.dataset.v); A.edited = false; A.free = new Set(); absentSheet(el.dataset.id, true); },
  abSeat(el) { const v = el.dataset.v; A.free.has(v) ? A.free.delete(v) : A.free.add(v); const on = A.free.has(v); el.classList.toggle('on', on); el.setAttribute('aria-pressed', on); },
  abOk(el, ctx) { return absentOk(el, ctx); },
  bkRefund(el) { return refundSheet(el.dataset.id); },
  rfMet(el) { document.querySelectorAll('#sheet [data-act=rfMet]').forEach(b => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); },
  rfOk(el, ctx) { return refundOk(el, ctx); },
  bkCancel(el) { return cancelSheet(el.dataset.id); }, bkCancelOk(el, ctx) { return cancelOk(el, ctx); }
};
