/* NOLEGGI E PREVENTIVI: stesse tabelle e funzioni del gestionale attuale
   (noleggi_bus, dg_save_rental_v15, dg_register_rental_payment, preventivi, professional-quotes).
   Ricevute e preventivi in PDF con il solo logo ufficiale, da mandare su WhatsApp. */
import { S, myName } from './data.js';
import { get, post, patch, rpc, fn } from './api.js';
import { esc, eur, num, r2, today, uuid, dateShort, titleCase, plural, telHref, waNumber, dayWords } from './util.js';
import { ic, sheet, closeSheet, toast, empty } from './ui.js';
import { sharePdf } from './pdf.js';

export const L = { ren: null, pre: null, loading: false, error: '' };
const fleetName = f => f ? titleCase(f.titolo || [f.marca, f.modello].filter(Boolean).join(' ')) : '';
const QSTATI = ['Nuovo', 'In Lavorazione', 'Inviato', 'Accettato', 'Rifiutato', 'Annullato'];
const QSERV = ['Gran Turismo', 'Limousine Bus', 'NCC / Mercedes V250D', 'Navetta Eventi', 'Viaggio di Gruppo'];
const RSTATI = ['Richiesto', 'Confermato', 'In corso', 'Completato', 'Annullato'];
async function busy(el, label, f) { el.disabled = true; const t = el.textContent; el.textContent = label; try { await f(); } catch (e) { el.disabled = false; el.textContent = t; toast(e.message, true); } }

export async function loadLavori(ctx, force = false) {
  if (L.loading || (L.ren && !force)) return;
  L.loading = true; L.error = '';
  try {
    const [ren, pre] = await Promise.all([
      get('noleggi_bus', { select: 'id,id_noleggio,referente,azienda,telefono,email,tratta_partenza,tratta_destinazione,data_partenza,ora_partenza,data_ritorno,passeggeri,servizio_tipo,prezzo_concordato,acconto,saldo,stato_pagamento,stato_noleggio,note,archiviato_at', order: 'data_partenza.desc', limit: '500' }),
      get('preventivi', { select: 'id,numero_preventivo,nome,cognome,azienda,telefono,email,servizio,servizio_richiesto,destinazione,luogo_partenza,data_partenza,data_viaggio,numero_passeggeri,importo_preventivo,importo,stato,dettagli_offerta,created_at', order: 'created_at.desc', limit: '500' })
    ]);
    L.ren = (ren || []).filter(x => !x.archiviato_at); L.pre = pre || [];
  } catch (e) { L.error = e.message; }
  L.loading = false; if (ctx) ctx.render();
}
const contacts = (tel, mail) => tel || mail ? `<div class="row2">${tel ? `<a class="btn ghost small" href="${esc(telHref(tel))}">${ic('phone')} Chiama</a>` : ''}${waNumber(tel) ? `<a class="btn ghost small" href="https://wa.me/${waNumber(tel)}" target="_blank" rel="noopener">${ic('chat')} WhatsApp</a>` : mail ? `<a class="btn ghost small" href="mailto:${esc(mail)}">Email</a>` : ''}</div>` : '';

/* ---------- noleggi ---------- */
export function noleggiTab() {
  const up = L.ren.filter(n => String(n.data_partenza) >= today() || num(n.saldo) > 0), old = L.ren.filter(n => !up.includes(n));
  const card = n => `<section class="card job"><div class="sec-row"><h3>${esc(n.azienda || n.referente || 'Noleggio')}</h3><span class="chip ${/saldat/i.test(n.stato_pagamento || '') ? 'ok' : num(n.acconto) > 0 ? 'part' : 'none'}">${esc(n.stato_pagamento || n.stato_noleggio || '')}</span></div>
    <p class="job-sub">${esc(dateShort(n.data_partenza))}${n.ora_partenza ? ' ore ' + esc(String(n.ora_partenza).slice(0, 5)) : ''}, ${esc(n.tratta_partenza || '')} → ${esc(n.tratta_destinazione || '')}, ${plural(num(n.passeggeri), 'passeggero', 'passeggeri')}${n.stato_noleggio ? ', ' + esc(n.stato_noleggio.toLowerCase()) : ''}</p>
    <div class="fine-nums job-n"><div><small>Prezzo</small><b>${eur(n.prezzo_concordato)}</b></div><div><small>Pagato</small><b>${eur(r2(num(n.prezzo_concordato) - num(n.saldo)))}</b></div><div><small>Resta</small><b class="${num(n.saldo) > 0 ? 'neg' : ''}">${eur(n.saldo)}</b></div></div>
    ${contacts(n.telefono, n.email)}
    <div class="row2"><button class="btn ghost" data-act="rnEdit" data-id="${n.id}">${ic('edit')} Modifica</button><button class="btn primary" data-act="rnPay" data-id="${n.id}">${ic('money')} Pagamento</button></div></section>`;
  return `<button class="btn primary wide-btn" data-act="rnEdit">${ic('plus')} Nuovo noleggio</button>
    ${up.length ? up.map(card).join('') : empty('Nessun noleggio in programma', 'Creane uno con il pulsante qui sopra.')}
    ${old.length ? `<details class="wait-add"><summary>Noleggi passati e saldati (${old.length})</summary>${old.map(card).join('')}</details>` : ''}`;
}
export async function rentalSheet(id) {
  const r = id ? L.ren.find(x => x.id === id) : null;
  let veh = [];
  if (r) try { veh = (await get('noleggi_bus_mezzi', { select: 'flotta_id', noleggio_id: 'eq.' + id })).map(x => x.flotta_id); } catch {}
  const v = k => esc(r && r[k] != null ? r[k] : '');
  sheet(`<div class="row2 tight"><label class="field">Referente<input id="rnRef" value="${v('referente')}" autocomplete="off"></label><label class="field">Azienda o gruppo<input id="rnAz" value="${v('azienda')}" autocomplete="off"></label></div>
    <div class="row2 tight"><label class="field">Telefono<input id="rnTel" type="tel" inputmode="tel" value="${v('telefono')}"></label><label class="field">Email<input id="rnMail" type="email" value="${v('email')}"></label></div>
    <div class="row2 tight"><label class="field">Partenza da<input id="rnFrom" value="${v('tratta_partenza')}" autocomplete="off"></label><label class="field">Destinazione<input id="rnTo" value="${v('tratta_destinazione')}" autocomplete="off"></label></div>
    <div class="row2 tight"><label class="field">Data<input id="rnData" type="date" value="${v('data_partenza')}"></label><label class="field">Ora<input id="rnOra" type="time" value="${esc(String(r && r.ora_partenza || '').slice(0, 5))}"></label></div>
    <div class="row2 tight"><label class="field">Ritorno (facoltativo)<input id="rnRit" type="date" value="${v('data_ritorno')}"></label><label class="field">Passeggeri<input id="rnPax" type="number" inputmode="numeric" min="1" value="${v('passeggeri') || 1}"></label></div>
    <div class="row2 tight"><label class="field">Prezzo concordato (€)<input id="rnPrezzo" type="number" inputmode="decimal" min="0" step="0.01" value="${v('prezzo_concordato')}"></label><label class="field">Stato<select id="rnStato">${RSTATI.map(x => `<option ${r && r.stato_noleggio === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
    <span class="field-l">Mezzi</span><div class="move-list">${S.fleet.map(f => `<label class="mv"><input type="checkbox" class="rnVeh" value="${f.id}" ${veh.includes(f.id) ? 'checked' : ''}><span><b>${esc(fleetName(f))}</b><small>${num(f.posti)} posti${f.targa ? ', ' + esc(f.targa) : ''}</small></span></label>`).join('')}</div>
    <label class="field">Note<input id="rnNote" value="${v('note')}" autocomplete="off"></label>
    <p class="muted small">Per mettere «Confermato» serve almeno un acconto registrato e un mezzo scelto.</p>
    <button class="btn primary" data-act="rnOk" data-id="${r ? r.id : ''}">${r ? 'Salva le modifiche' : 'Crea il noleggio'}</button>`, { title: r ? 'Modifica noleggio' : 'Nuovo noleggio', wide: true });
}
export function rentalOk(el, ctx) {
  const r = el.dataset.id ? L.ren.find(x => x.id === el.dataset.id) : null, v = id => (document.getElementById(id) || {}).value || '';
  const ids = [...document.querySelectorAll('#sheet .rnVeh:checked')].map(x => x.value), pax = Math.floor(num(v('rnPax')));
  const cap = S.fleet.filter(f => ids.includes(f.id)).reduce((a, f) => a + num(f.posti), 0);
  if (!v('rnFrom').trim() || !v('rnTo').trim() || !v('rnData')) return toast('Partenza, destinazione e data sono obbligatorie.', true);
  if (ids.length && cap < pax) return toast('I mezzi scelti hanno ' + cap + ' posti per ' + pax + ' passeggeri.', true);
  busy(el, 'Salvo…', async () => {
    await rpc('dg_save_rental_v15', { p_id: r ? r.id : uuid(), p_vehicle_ids: ids, p_data: { id_noleggio: r && r.id_noleggio || null, referente: v('rnRef').trim() || null, azienda: v('rnAz').trim() || null, telefono: v('rnTel').trim() || null, email: v('rnMail').trim() || null, tratta_partenza: v('rnFrom').trim(), tratta_destinazione: v('rnTo').trim(), data_partenza: v('rnData'), ora_partenza: v('rnOra') || null, data_ritorno: v('rnRit') || null, passeggeri: pax, servizio_tipo: r && r.servizio_tipo || 'Andata e ritorno', prezzo_concordato: r2(num(v('rnPrezzo'))), stato_noleggio: v('rnStato'), note: v('rnNote').trim() || null } });
    closeSheet(); toast(r ? 'Noleggio aggiornato' : 'Noleggio creato'); loadLavori(ctx, true);
  });
}
export function rentalPaySheet(id) {
  const r = L.ren.find(x => x.id === id); if (!r) return;
  sheet(`<p class="nb-trip">${esc(r.azienda || r.referente || '')}: prezzo ${eur(r.prezzo_concordato)}, <b>resta ${eur(r.saldo)}</b></p>
    <div class="seg met" data-g="tipo">${['Acconto', 'Saldo', 'Rimborso'].map((x, i) => `<button class="${(num(r.acconto) > 0 ? x === 'Saldo' : x === 'Acconto') ? 'on' : ''}" data-act="rpPick" data-v="${x}">${x}</button>`).join('')}</div>
    <div class="seg met" data-g="met">${['Contanti', 'Bonifico', 'POS'].map((x, i) => `<button class="${i === 0 ? 'on' : ''}" data-act="rpPick" data-v="${x}">${x}</button>`).join('')}</div>
    <label class="field">Importo (€)<input id="rpImp" type="number" inputmode="decimal" min="0.01" step="0.01" value="${num(r.saldo) || ''}"></label>
    <label class="field">Nota (facoltativa)<input id="rpNote" autocomplete="off"></label>
    <button class="btn primary" data-act="rpOk" data-id="${id}">Registra il pagamento</button>`, { title: 'Pagamento noleggio' });
}
export function rentalPayOk(el, ctx) {
  const r = L.ren.find(x => x.id === el.dataset.id); if (!r) return;
  const pick = g => (document.querySelector(`#sheet [data-g=${g}] .on`) || {}).dataset?.v;
  const tipo = pick('tipo') || 'Acconto', met = pick('met') || 'Contanti', imp = r2(num((document.getElementById('rpImp') || {}).value));
  if (!(imp > 0)) return toast('Importo non valido.', true);
  if (tipo !== 'Rimborso' && num(r.saldo) > 0 && imp > num(r.saldo) + .005) return toast('Supera quanto resta (' + eur(r.saldo) + ').', true);
  busy(el, 'Registro…', async () => {
    const res = await rpc('dg_register_rental_payment', { p_noleggio_id: r.id, p_tipo: tipo, p_importo: imp, p_metodo: met, p_data: today(), p_note: ((document.getElementById('rpNote') || {}).value || '').trim() || null });
    const pid = res && (res.payment_id || res.id), who = r.referente || r.azienda || 'cliente';
    sheet(`<div class="closed-ok">${ic('check')}<div><b>Pagamento registrato</b><small>${esc(who)}: ${esc(tipo.toLowerCase())} di ${eur(imp)} ${met === 'Contanti' ? 'in contanti' : 'con ' + esc(met)}.</small></div></div>
      ${pid && tipo !== 'Rimborso' ? `<button class="btn wa" data-act="rnRcpt" data-id="${pid}" data-n="${r.id}">${ic('doc')} Manda la ricevuta</button>` : ''}<button class="btn ghost" data-act="closeSheet">Chiudi</button>`, { title: 'Pagamento noleggio' });
    loadLavori(ctx, true); ctx.refresh();
  });
}
export function rentalReceipt(pid, rid) {
  const r = L.ren.find(x => x.id === rid) || {}, who = titleCase(r.referente || r.azienda || 'cliente');
  sharePdf('Ricevuta del noleggio', async () => {
    const cur = (await get('noleggi_bus_pagamenti', { select: 'id,importo,receipt_professional_path,receipt_number', id: 'eq.' + pid }).catch(() => []))[0] || {};
    const x = cur.receipt_professional_path ? await fn('send-payment-receipt', { action: 'signed_url', path: cur.receipt_professional_path }) : await fn('professional-receipts', { action: 'generate', kind: 'rental', id: pid });
    if (!x || !x.success || !x.signedUrl) throw new Error((x && x.error) || 'Ricevuta non pronta.');
    const n = x.receiptNumber || cur.receipt_number || '';
    return { url: x.signedUrl, name: 'Ricevuta_' + (n || pid.slice(0, 8)), who, tel: r.telefono, text: `Buongiorno ${who.split(' ')[0]}, le mando la ricevuta${n ? ' n. ' + n : ''} del pagamento di ${eur(cur.importo)} per il noleggio del ${dateShort(r.data_partenza)}. Grazie!\n${myName() ? myName() + ', ' : ''}DELGROSSO Viaggi` };
  });
}

/* ---------- preventivi ---------- */
export function preventiviTab() {
  const open = L.pre.filter(q => !/rifiutat|annullat|accettat/i.test(q.stato || '')), done = L.pre.filter(q => !open.includes(q));
  const card = q => { const name = [q.nome, q.cognome].filter(Boolean).join(' ') || q.azienda || 'Richiesta';
    return `<section class="card job"><div class="sec-row"><h3>${esc(titleCase(name))}</h3><span class="chip ${/accettat/i.test(q.stato || '') ? 'ok' : /rifiutat|annullat/i.test(q.stato || '') ? '' : 'part'}">${esc(q.stato || 'Nuovo')}</span></div>
      <p class="job-sub">${q.numero_preventivo ? esc(q.numero_preventivo) + ', ' : ''}${esc(q.servizio || q.servizio_richiesto || '')}, ${esc(q.luogo_partenza || '')} → ${esc(q.destinazione || '')}${q.data_partenza || q.data_viaggio ? ', ' + esc(dateShort(q.data_partenza || q.data_viaggio)) : ''}${num(q.numero_passeggeri) ? ', ' + plural(num(q.numero_passeggeri), 'persona', 'persone') : ''}</p>
      ${num(q.importo_preventivo || q.importo) ? `<p class="job-amt">${eur(q.importo_preventivo || q.importo)}</p>` : ''}
      ${contacts(q.telefono, q.email)}
      <div class="row2"><button class="btn ghost" data-act="qtEdit" data-id="${q.id}">${ic('edit')} Modifica</button><button class="btn primary" data-act="qtPdf" data-id="${q.id}">${ic('doc')} PDF da mandare</button></div></section>`; };
  return `<button class="btn primary wide-btn" data-act="qtEdit">${ic('plus')} Nuovo preventivo</button>
    ${open.length ? open.map(card).join('') : empty('Nessun preventivo aperto', 'Le richieste dal sito compaiono qui.')}
    ${done.length ? `<details class="wait-add"><summary>Accettati, rifiutati e annullati (${done.length})</summary>${done.map(card).join('')}</details>` : ''}`;
}
export function quoteFormSheet(id) {
  const q = id ? L.pre.find(x => x.id === id) : null, v = k => esc(q && q[k] != null ? q[k] : '');
  const serv = q && (q.servizio || q.servizio_richiesto);
  sheet(`<div class="row2 tight"><label class="field">Nome<input id="qNome" value="${v('nome')}" autocomplete="off"></label><label class="field">Cognome<input id="qCog" value="${v('cognome')}" autocomplete="off"></label></div>
    <div class="row2 tight"><label class="field">Telefono<input id="qTel" type="tel" inputmode="tel" value="${v('telefono')}"></label><label class="field">Email<input id="qMail" type="email" value="${v('email')}"></label></div>
    <label class="field">Azienda o gruppo (facoltativo)<input id="qAz" value="${v('azienda')}" autocomplete="off"></label>
    <label class="field">Servizio<select id="qServ">${QSERV.concat(serv && !QSERV.includes(serv) ? [serv] : []).map(x => `<option ${serv === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>
    <div class="row2 tight"><label class="field">Partenza da<input id="qFrom" value="${v('luogo_partenza')}" autocomplete="off"></label><label class="field">Destinazione<input id="qTo" value="${v('destinazione')}" autocomplete="off"></label></div>
    <div class="row2 tight"><label class="field">Data<input id="qData" type="date" value="${esc(String(q && (q.data_partenza || q.data_viaggio) || '').slice(0, 10))}"></label><label class="field">Passeggeri<input id="qPax" type="number" inputmode="numeric" min="1" value="${v('numero_passeggeri')}"></label></div>
    <div class="row2 tight"><label class="field">Importo proposto (€)<input id="qImp" type="number" inputmode="decimal" min="0" step="0.01" value="${v('importo_preventivo')}"></label><label class="field">Stato<select id="qStato">${QSTATI.concat(q && q.stato && !QSTATI.includes(q.stato) ? [q.stato] : []).map(x => `<option ${q && q.stato === x ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label></div>
    <label class="field">Dettagli dell'offerta (vanno nel PDF)<textarea id="qDet" rows="4">${v('dettagli_offerta')}</textarea></label>
    <button class="btn primary" data-act="qtOk" data-id="${q ? q.id : ''}">${q ? 'Salva' : 'Crea il preventivo'}</button>`, { title: q ? 'Modifica preventivo' : 'Nuovo preventivo', wide: true });
}
export function quoteFormOk(el, ctx) {
  const q = el.dataset.id ? L.pre.find(x => x.id === el.dataset.id) : null, v = id => (document.getElementById(id) || {}).value || '';
  const pax = Math.max(1, Math.floor(num(v('qPax'))) || 1), imp = r2(num(v('qImp')));
  const body = { nome: v('qNome').trim(), cognome: v('qCog').trim() || null, telefono: v('qTel').trim(), email: v('qMail').trim() || null, azienda: v('qAz').trim() || null, servizio: v('qServ'), luogo_partenza: v('qFrom').trim() || null, destinazione: v('qTo').trim(), data_partenza: v('qData') || null, data_viaggio: v('qData') || null, numero_passeggeri: pax, passeggeri: pax, importo_preventivo: imp, importo: imp, stato: v('qStato'), dettagli_offerta: v('qDet').trim() || null, operatore: myName() || null, data_modifica: new Date().toISOString() };
  if (!body.nome || !body.telefono || !body.destinazione) return toast('Nome, telefono e destinazione sono obbligatori.', true);
  busy(el, 'Salvo…', async () => {
    if (q) { const r = await patch('preventivi', { id: 'eq.' + q.id }, body); if (!Array.isArray(r) || !r.length) throw new Error('Preventivo non aggiornato.'); }
    else await post('preventivi', { ...body, origine: 'gestionale' });
    closeSheet(); toast(q ? 'Preventivo aggiornato' : 'Preventivo creato'); loadLavori(ctx, true);
  });
}
export function quotePdf(id) {
  const q = L.pre.find(x => x.id === id) || {}, who = titleCase([q.nome, q.cognome].filter(Boolean).join(' ') || q.azienda || 'cliente');
  sharePdf('Preventivo', async () => {
    const r = await fn('professional-quotes', { action: 'generate', id });
    if (!r || !r.success || !r.signedUrl) throw new Error((r && r.error) || 'Preventivo non pronto.');
    return { url: r.signedUrl, name: r.filename || 'Preventivo_' + (q.numero_preventivo || id.slice(0, 8)), who, tel: q.telefono, text: `Buongiorno ${who.split(' ')[0]}, le mando il preventivo${q.numero_preventivo ? ' ' + q.numero_preventivo : ''} per ${q.destinazione || 'il servizio richiesto'}${q.data_partenza || q.data_viaggio ? ' del ' + dateShort(q.data_partenza || q.data_viaggio) : ''}. Resto a disposizione per qualsiasi domanda.\n${myName() ? myName() + ', ' : ''}DELGROSSO Viaggi` };
  });
}
export const lavoriActions = {
  rnEdit(el) { rentalSheet(el.dataset.id || ''); }, rnOk(el, ctx) { return rentalOk(el, ctx); },
  rnPay(el) { return rentalPaySheet(el.dataset.id); }, rpOk(el, ctx) { return rentalPayOk(el, ctx); },
  rpPick(el) { el.parentElement.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === el)); },
  rnRcpt(el) { return rentalReceipt(el.dataset.id, el.dataset.n); },
  qtEdit(el) { quoteFormSheet(el.dataset.id || ''); }, qtOk(el, ctx) { return quoteFormOk(el, ctx); }, qtPdf(el) { return quotePdf(el.dataset.id); }
};
