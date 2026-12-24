/* ASSISTENTE AI: lo stesso assistente della versione web (funzione delgrosso-ai360-v2).
   Gli scrivi o incolli un messaggio; risponde leggendo i dati veri. Se propone delle modifiche le mostra in anteprima:
   non cambia niente finché non premi «Conferma». Le operazioni si eseguono con le stesse funzioni del database
   usate dal resto del gestionale. Sotto: gli acconti da ricevere e le attività segnalate dall'assistente. */
import { S, nameOf, tripById, tripName, stopPrice } from '../data.js';
import { fn, get, post, patch, rpc } from '../api.js';
import { esc, eur, num, today, dateShort, whenIt, plural, uuid } from '../util.js';
import { ic, toast } from '../ui.js';

const FN = 'delgrosso-ai360-v2';
const A = { chat: [], plan: null, planId: '', busy: false, health: '', ev: null, acc: null, err: '', draft: '' };
const LABEL = { create_booking: 'Nuova prenotazione', register_payment: 'Registra un pagamento', cancel_booking: 'Annulla una prenotazione', move_booking: 'Sposta una prenotazione', checkin: 'Check-in', create_task: 'Nuova attività', create_client: 'Nuovo cliente', mark_notification: 'Segna una notifica', open_trip: 'Apri il viaggio', open_booking: 'Apri la prenotazione', open_client: 'Apri i clienti', open_payment: 'Apri i pagamenti', navigate: 'Apri una pagina' };
const romeDate = today;

async function loadSide(ctx) {
  if (A.ev) return;
  A.ev = [];
  try {
    const [ev, acc] = await Promise.all([
      get('assistente_eventi', { select: 'id,tipo,priorita,titolo,messaggio,stato,letto,prenotazione_id,viaggio_id,created_at', stato: 'eq.DA_GESTIRE', order: 'created_at.desc', limit: '60' }).catch(() => []),
      get('dg_assistente_acconti', { select: 'prenotazione_id,cliente,viaggio_id,viaggio,data_partenza,posti,totale,pagato,scadenza_acconto,stato_acconto', data_partenza: 'gte.' + today(), order: 'scadenza_acconto.asc', limit: '40' }).catch(() => [])
    ]);
    A.ev = ev || []; A.acc = acc || [];
  } catch (e) { A.err = e.message; }
  if (ctx) ctx.render();
}
async function health(ctx) {
  if (A.health) return; A.health = 'controllo…';
  try { const r = await fn(FN, { mode: 'health' }); A.health = r && r.advanced_ai_configured ? 'attivo, AI avanzata' + (r.model ? ' (' + r.model + ')' : '') : r && r.operational ? 'attivo, legge i dati veri' : 'non raggiungibile'; }
  catch (e) { A.health = 'non raggiungibile: ' + e.message; }
  if (ctx) ctx.render();
}

const actLine = a => { const p = a.params || {}, b = p.booking_id && S.bookings.find(x => x.id === p.booking_id), t = (p.trip_id || p.target_trip_id) && tripById(p.trip_id || p.target_trip_id);
  const bits = [b ? nameOf(b) : p.customer_name, t ? tripName(t) + ' ' + dateShort(t.data_partenza) : '', p.pax ? plural(num(p.pax), 'posto', 'posti') : '', p.amount ? eur(p.amount) + (p.payment_type ? ' ' + String(p.payment_type).toLowerCase() : '') + (p.method ? ' ' + String(p.method).toLowerCase() : '') : '', p.title || '', p.page || ''].filter(Boolean).join(', ');
  return `<li class="${LABEL[a.type] ? '' : 'bad'}"><b>${esc(LABEL[a.type] || a.type)}</b>${bits ? `<span>${esc(bits)}</span>` : ''}${LABEL[a.type] ? '' : '<small>Questa operazione falla dalla sua pagina del gestionale.</small>'}</li>`; };

export function render(params, ctx) {
  loadSide(ctx); health(ctx);
  const ok = A.plan && A.plan.actions && A.plan.actions.every(a => LABEL[a.type]);
  return `<div class="page assistente">
    <a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>Assistente AI</h1><p>Scrivi o incolla un messaggio: legge i dati veri e prepara le operazioni, che partono solo quando confermi</p></div></header>
    <p class="muted small">Stato: ${esc(A.health || '—')}</p>
    <section class="card ai-chat">
      <div class="ai-log" id="aiLog">${A.chat.length ? A.chat.map(m => `<div class="ai-msg ${m.role}">${esc(m.text).replace(/\n/g, '<br>')}</div>`).join('') : '<p class="muted">Esempi: «Maria Rossi 2 posti Napoli 20 dicembre da San Severo», «ha pagato 50 euro di acconto in contanti», «chi deve ancora pagare per Larino?»</p>'}${A.busy ? '<div class="ai-msg assistant wait">Controllo i dati e preparo…</div>' : ''}</div>
      ${A.plan && A.plan.actions && A.plan.actions.length ? `<div class="ai-plan"><b>Anteprima: niente è stato ancora cambiato</b>${(A.plan.preview || []).map(x => `<p class="muted small">${esc(x)}</p>`).join('')}<ul>${A.plan.actions.map(actLine).join('')}</ul>
        <div class="row2 tight"><button class="btn primary" data-act="aiOk" ${ok && !A.busy ? '' : 'disabled'}>${ic('check')} Conferma</button><button class="btn ghost" data-act="aiNo">Annulla</button></div></div>` : ''}
      <div class="ai-input"><textarea id="aiText" data-input="aiT" rows="3" placeholder="Scrivi qui o incolla il messaggio WhatsApp del cliente">${esc(A.draft)}</textarea><button class="btn primary" data-act="aiSend" ${A.busy ? 'disabled' : ''}>Invia</button></div>
    </section>
    <div class="op-grid">
      <section class="card op-card"><header><h3>Acconti da ricevere</h3><a class="link" href="#/prenotazioni?f=dapagare">Prenotazioni</a></header>${A.acc === null ? '<p class="muted">Carico…</p>' : A.acc.length ? `<ul class="op-list">${A.acc.slice(0, 15).map(x => `<li><a href="#/viaggio/${x.viaggio_id}?b=${x.prenotazione_id}"><span><b>${esc(x.cliente || 'Cliente')}</b><small>${esc(x.viaggio || '')}${x.data_partenza ? ', ' + esc(dateShort(x.data_partenza)) : ''}, ${plural(num(x.posti), 'posto', 'posti')}${x.scadenza_acconto ? ', entro ' + esc(whenIt(x.scadenza_acconto)) : ''}</small></span><span class="chip ${/scadut/i.test(x.stato_acconto || '') ? 'none' : 'part'}">${esc(String(x.stato_acconto || 'da ricevere').toLowerCase())}</span>${ic('next')}</a></li>`).join('')}</ul>` : '<p class="muted">Nessun acconto in attesa.</p>'}</section>
      <section class="card op-card"><header><h3>Attività dell’assistente</h3>${A.ev && A.ev.length ? '<button class="btn ghost small" data-act="aiEvAll">Segna tutte gestite</button>' : ''}</header>${A.ev === null ? '<p class="muted">Carico…</p>' : A.ev.length ? `<ul class="op-list">${A.ev.slice(0, 20).map(x => { const b = x.prenotazione_id && S.bookings.find(y => y.id === x.prenotazione_id);
        return `<li><a href="${b ? '#/viaggio/' + b.viaggio_id + '?b=' + b.id : '#/prenotazioni?f=nuove'}"><span><b>${esc(x.titolo || x.tipo || 'Avviso')}</b><small>${esc(x.messaggio || '')} · ${esc(whenIt(x.created_at))}</small></span>${ic('next')}</a></li>`; }).join('')}</ul>` : '<p class="muted">Niente da gestire.</p>'}</section>
    </div>
  </div>`;
}
export const title = 'Assistente AI';

/* esecuzione: stesse operazioni della versione web, con le stesse funzioni del database */
async function audit(azione, entita, id, dati = {}) { try { await post('audit_log_gestionale', { azione, entita, entita_id: id || null, descrizione: 'Operazione confermata tramite Assistente DELGROSSO AI 360 (gestionale nuovo)', dati }, 'return=minimal'); } catch {} }
async function run(a, ctx) {
  const p = a.params || {}, t = a.type;
  if (t === 'create_booking') {
    const v = tripById(p.trip_id); if (!v) throw new Error('Viaggio non trovato');
    const pax = num(p.pax); if (pax < 1) throw new Error('Numero di posti non valido');
    const used = S.bookings.filter(b => b.viaggio_id === v.id && !/annull|cancel/i.test(String(b.stato || ''))).reduce((n, b) => n + num(b.posti), 0);
    if (num(v.posti_totali) > 0 && used + pax > num(v.posti_totali)) throw new Error('Posti insufficienti');
    const id = uuid(), total = Math.round(num(p.total ?? stopPrice(v, p.departure_stop) * pax) * 100) / 100, name = String(p.customer_name || '').trim();
    await rpc('dg_save_booking_v13', { p_id: id, p_data: { viaggio_id: v.id, cliente: name, cliente_nome: name, telefono: p.phone || null, email: p.email || null, posti: pax, totale: total, stato: 'In attesa acconto', note: p.notes || 'Inserita tramite Assistente DELGROSSO AI 360', fermata_partenza: p.departure_stop || 'Da definire', giorni_acconto: num(p.deposit_days || 2), data_prenotazione: romeDate(), viaggio_codice: v.id_viaggio || null }, p_seats: [] });
    try { await rpc('dg_generate_confirmation', { p_booking_id: id }); } catch {}
    await audit('AI_CREATE_BOOKING', 'prenotazioni', id, { trip_id: v.id, pax }); return { type: t, id };
  }
  if (t === 'register_payment') {
    const amount = num(p.amount); if (amount <= 0) throw new Error('Importo non valido'); const tipo = p.payment_type || 'Acconto';
    const r = await rpc('dg_register_payment', { p_booking_id: p.booking_id, p_tipo: tipo, p_importo: amount, p_metodo: p.method || 'Contanti', p_data: p.date || romeDate(), p_note: p.notes || 'Registrato tramite Assistente AI 360' });
    try { await rpc('sync_prenotazione_pagamenti', { p_prenotazione_id: p.booking_id }); } catch {}
    await audit(tipo === 'Rimborso' ? 'AI_REFUND_PAYMENT' : 'AI_REGISTER_PAYMENT', 'prenotazioni', p.booking_id, { amount, payment_type: tipo }); return { type: t, result: r, payment_id: r && r.payment_id };
  }
  if (t === 'move_booking') {
    const b = S.bookings.find(x => x.id === p.booking_id), v = tripById(p.target_trip_id); if (!b || !v) throw new Error('Prenotazione o viaggio non trovato');
    const r = await rpc('dg_move_bookings_keep_seats', { p_booking_ids: [b.id], p_target_trip_id: v.id, p_target_stop: p.departure_stop || null });
    try { await rpc('dg_generate_confirmation', { p_booking_id: b.id }); } catch {}
    await audit('AI_MOVE_BOOKING_KEEP_SEATS', 'prenotazioni', b.id, { target_trip_id: v.id, seats_preserved: true }); return { type: t, id: b.id, result: r };
  }
  if (t === 'cancel_booking') {
    const b = S.bookings.find(x => x.id === p.booking_id); if (!b) throw new Error('Prenotazione non trovata');
    await rpc('dg_save_booking_v13', { p_id: b.id, p_data: { viaggio_id: b.viaggio_id, cliente: b.cliente || b.cliente_nome || 'Cliente', cliente_nome: b.cliente_nome || b.cliente || 'Cliente', telefono: b.telefono || null, email: b.email || null, posti: num(b.posti || 1), totale: num(b.totale), stato: 'Annullata', note: b.note || p.reason || null, fermata_partenza: b.fermata_partenza || 'Da definire', giorni_acconto: num(b.giorni_acconto || 2), data_prenotazione: String(b.created_at || '').slice(0, 10) || romeDate(), viaggio_codice: null }, p_seats: [] });
    await audit('AI_CANCEL_BOOKING', 'prenotazioni', b.id, { reason: p.reason }); return { type: t, id: b.id };
  }
  if (t === 'checkin') {
    const b = S.bookings.find(x => x.id === p.booking_id); if (!b) throw new Error('Prenotazione non trovata');
    const st = p.status || 'PRESENTE', yes = String(st).toUpperCase() === 'PRESENTE';
    await patch('prenotazioni', { id: 'eq.' + b.id }, { checkin_effettuato: yes, checkin_stato: st, checked_in_at: yes ? new Date().toISOString() : null, checkin_operatore: 'Assistente AI 360' });
    try { await post('accessi_checkin', { prenotazione_id: b.id, viaggio_id: b.viaggio_id, cliente: b.cliente, telefono: b.telefono || null, esito: st, operatore: 'Assistente AI 360' }, 'return=minimal'); } catch {}
    return { type: t, id: b.id };
  }
  if (t === 'create_task') { const r = await post('attivita_gestionale', { titolo: p.title, descrizione: p.description || null, stato: 'aperta', priorita: p.priority || 'normale', scadenza: p.due_date || null }); return { type: t, id: r && r[0] && r[0].id }; }
  if (t === 'create_client') { const r = await post('clienti', { nome: p.name || '', cognome: p.surname || '', telefono: p.phone || null, email: p.email || null, note: p.notes || null, stato_cliente: 'Attivo', codice_cliente: 'CL-' + String(Date.now()).slice(-6) }); return { type: t, id: r && r[0] && r[0].id }; }
  if (t === 'mark_notification') { const id = p.notification_id || p.id; if (!id) throw new Error('Notifica non indicata'); await patch('notifiche', { id: 'eq.' + id }, { letto: p.read !== false }); return { type: t, id }; }
  if (t === 'open_trip') { setTimeout(() => ctx.go('#/viaggio/' + (p.trip_id || p.id)), 50); return { type: t }; }
  if (t === 'open_booking') { const b = S.bookings.find(x => x.id === (p.booking_id || p.id)); if (b) setTimeout(() => ctx.go('#/viaggio/' + b.viaggio_id + '?b=' + b.id), 50); return { type: t }; }
  if (t === 'open_client') { setTimeout(() => ctx.go('#/clienti'), 50); return { type: t }; }
  if (t === 'open_payment') { setTimeout(() => ctx.go('#/pagamenti'), 50); return { type: t }; }
  if (t === 'navigate') { const map = { dashboard: 'oggi', viaggi: 'viaggi', prenotazioni: 'prenotazioni', pagamenti: 'pagamenti', clienti: 'clienti', cassa: 'soldi', agenda: 'agenda', flotta: 'altro?tab=bus', noleggi: 'altro?tab=noleggi', preventivi: 'altro?tab=preventivi' }; setTimeout(() => ctx.go('#/' + (map[String(p.page)] || 'menu')), 50); return { type: t }; }
  throw new Error('Operazione non disponibile qui: ' + t);
}

export const actions = {
  async aiSend(el, ctx) {
    const msg = ((document.getElementById('aiText') || {}).value || '').trim();
    if (msg.length < 2) return toast('Scrivi un messaggio.', true);
    A.chat.push({ role: 'user', text: msg }); A.draft = ''; A.busy = true; A.plan = null; ctx.render();
    try {
      const r = await fn(FN, { mode: 'plan', message: msg, history: A.chat.slice(-16).map(x => ({ role: x.role, content: x.text })) });
      const p = (r && r.plan) || {};
      A.chat.push({ role: 'assistant', text: p.needs_clarification ? (p.clarification_question || p.assistant_message || 'Mi serve un dato in più.') : (p.assistant_message || 'Ho preparato il piano.') });
      if (p.actions && p.actions.length) { A.plan = p; A.planId = r.plan_id || ''; }
    } catch (e) { A.chat.push({ role: 'assistant', text: 'L’assistente non ha risposto (' + e.message + '). Non ho cambiato niente.' }); }
    A.busy = false; ctx.render();
    const log = document.getElementById('aiLog'); if (log) log.scrollTop = log.scrollHeight;
  },
  async aiOk(el, ctx) {
    if (!A.plan) return; A.busy = true; ctx.render();
    const results = [];
    try {
      const c = A.planId ? await fn(FN, { mode: 'claim', plan_id: A.planId }) : { plan: A.plan };
      for (const a of ((c && c.plan) || A.plan).actions || []) results.push(await run(a, ctx));
      if (A.planId) await fn(FN, { mode: 'complete', plan_id: A.planId, ok: true, result: results }).catch(() => {});
      A.chat.push({ role: 'assistant', text: '✓ Fatto: ' + plural(results.length, 'operazione eseguita', 'operazioni eseguite') + '.' });
      A.plan = null; toast('Operazione eseguita'); ctx.refresh();
    } catch (e) {
      if (A.planId) fn(FN, { mode: 'complete', plan_id: A.planId, ok: false, result: results, error: e.message }).catch(() => {});
      A.chat.push({ role: 'assistant', text: 'Operazione non completata: ' + e.message + (results.length ? ' (' + results.length + ' già eseguite)' : '') });
    }
    A.busy = false; ctx.render();
  },
  async aiNo(el, ctx) { if (A.planId) fn(FN, { mode: 'cancel', plan_id: A.planId }).catch(() => {}); A.plan = null; A.chat.push({ role: 'assistant', text: 'Annullato: non ho cambiato niente.' }); ctx.render(); },
  async aiEvAll(el, ctx) {
    el.disabled = true;
    try { const ids = A.ev.map(x => x.id); for (let i = 0; i < ids.length; i += 80) await patch('assistente_eventi', { id: 'in.(' + ids.slice(i, i + 80).join(',') + ')' }, { stato: 'RISOLTO', letto: true, resolved_at: new Date().toISOString() }); A.ev = []; toast('Segnate come gestite'); }
    catch (e) { toast(e.message, true); }
    ctx.render();
  }
};
export const inputs = { aiT(el) { A.draft = el.value; } };
