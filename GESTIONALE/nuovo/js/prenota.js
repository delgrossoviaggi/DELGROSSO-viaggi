/* PRENOTAZIONE VELOCE e INCASSI, con le stesse funzioni del gestionale attuale:
   dg_save_booking_v13 (prenotazione e posti), dg_generate_confirmation (codice di conferma),
   dg_register_payment (acconti e saldi, con la ricevuta), dg_whatsapp_consenso (sì alle gite su WhatsApp).
   La regola dell'acconto resta: dopo 2 giorni senza acconto i posti si svincolano. */
import { S, tripById, tripName, stopsOf, stopPrice, layoutFor, seatId, seatUsable, seatOwner, tripStats, nameOf, residuo, myName, contactLine, phoneKey, busGroup, active, seatsOf, seatsOfText, fullPay, nameKey } from './data.js';
import { get, rpc } from './api.js';
import { esc, eur, num, r2, today, uuid, phoneDigits, plural, titleCase, dayWords, fold } from './util.js';
import { ic, sheet, closeSheet, toast } from './ui.js';
import { waHref } from './messaggi.js';
import { openReceipt, openConfirmation } from './pdf.js';

const METODI = ['Contanti', 'POS', 'Bonifico'];
let B = null;            /* bozza della nuova prenotazione */
let P = null;            /* bozza dell'incasso */
let BLOCCATI = [];       /* clienti bloccati: il database li rifiuta comunque, qui lo si dice prima */
let CLIENTI = null;      /* rubrica, caricata alla prima prenotazione */

/* posti liberi e scelta automatica di posti vicini */
export function freeSeats(t, except = '') {
  const out = [];
  for (const r of layoutFor(t)) for (const c of r.cells || []) {
    if (c.type !== 'seat' || !seatUsable(c)) continue;
    const id = seatId(c), o = seatOwner(t, id);
    if (!o || o.id === except) out.push(id);
  }
  return out.sort((a, b) => num(a) - num(b));
}
export function autoSeats(t, n) {
  const free = freeSeats(t).map(Number).filter(x => x > 0);
  if (free.length < n) return [];
  for (let k = 0; k + n <= free.length; k++) if (free[k + n - 1] - free[k] === n - 1) return free.slice(k, k + n).map(String);
  return free.slice(0, n).map(String);
}
/* il totale segue il prezzo della fermata scelta (se ne ha uno), altrimenti quello della gita */
const total = () => B.totEdit !== '' ? r2(num(B.totEdit)) : r2(stopPrice(tripById(B.tid), B.stop) * B.pax);
const acconto = () => { const t = total(); return B.acc === 'meta' ? r2(t / 2) : B.acc === 'tutto' ? t : B.acc === 'altro' ? Math.min(t, r2(num(B.accAltro))) : 0; };

export function newBooking(tid, preset = {}) {
  const t = tripById(tid); if (!t) return;
  const free = tripStats(t).free;
  if (free <= 0) return toast('Questo bus è pieno: metti il cliente in lista d’attesa.', true);
  const pax = Math.max(1, Math.min(free, num(preset.pax) || 1));
  B = { tid, nome: preset.nome || '', tel: preset.tel || '', pax, stop: preset.stop || '', seats: preset.seats && preset.seats.length ? preset.seats.map(String) : autoSeats(t, pax), totEdit: '', acc: 'nessuno', accAltro: '', met: 'Contanti', note: preset.note || '', wa: false };
  if (preset.seats && preset.seats.length) B.pax = preset.seats.length;
  if (!CLIENTI) get('clienti', { select: 'nome,cognome,telefono', limit: '5000' }).then(r => { CLIENTI = r || []; }).catch(() => { CLIENTI = []; });
  get('dg_clienti_bloccati', { select: 'nome,telefono_chiave' }).then(r => { BLOCCATI = r || []; const el = document.getElementById('nbSugg'); if (el && B) el.innerHTML = suggestions(); }).catch(() => {});
  drawBooking();
}
function seatMapPick(t) {
  const rows = layoutFor(t); if (!rows.length) return '<p class="muted small">Questo bus non ha ancora la piantina: i posti si assegnano dopo.</p>';
  const cols = Math.max(...rows.map(r => (r.cells || []).length), 1), sel = new Set(B.seats);
  return `<div class="pk-wrap"><div class="seatmap small-map" style="--cols:${cols}"><div class="front"><span class="wheel" aria-hidden="true"></span><span>Autista</span></div>${rows.map(r => `<div class="seatrow">${(r.cells || []).map(c => {
    if (c.type !== 'seat') return `<span class="cell ${c.type === 'door' ? 'door' : 'gap'}"></span>`;
    const s = seatId(c), o = seatOwner(t, s);
    if (o) return `<span class="cell seat busy${o.riserva_aziendale ? ' res' : ''}">${esc(s)}</span>`;
    if (!seatUsable(c)) return `<span class="cell seat off">${esc(s)}</span>`;
    return `<button class="cell seat ${sel.has(s) ? 'sel' : 'free'}" data-act="nbSeat" data-v="${esc(s)}" aria-pressed="${sel.has(s)}" aria-label="Posto ${esc(s)}">${esc(s)}</button>`;
  }).join('')}</div>`).join('')}</div></div>`;
}
/* lo stesso numero ha già una prenotazione su questa gita (anche su un altro bus)? */
function dupHint() {
  const k = phoneKey(B.tel), t = tripById(B.tid); if (!k || !t) return '';
  const ids = new Set(busGroup(t).map(x => x.id));
  const same = S.bookings.filter(b => ids.has(b.viaggio_id) && active(b) && !b.riserva_aziendale && phoneKey(b.telefono) === k);
  if (!same.length) return '';
  return `<div class="nb-dup" role="status"><b>Questo numero ha già prenotato questa gita</b>${same.map(b => esc(nameOf(b)) + ', ' + plural(num(b.posti), 'posto', 'posti') + (seatsOf(b).length ? ' (n. ' + esc(seatsOf(b).join(', ')) + ')' : '')).join('<br>')}<br><small>Se vuole aggiungere persone va bene; controlla solo di non salvarla due volte.</small></div>`;
}
/* POSTI PREFERITI: dove si siede di solito un cliente abituale (dalle sue prenotazioni passate, per numero di telefono) */
const FAV = new Map();
function favLoad(k) {
  FAV.set(k, { loading: true });
  get('prenotazioni', { select: 'posti_selezionati,viaggio_id,stato', telefono: 'match.' + k.split('').join('\\D*'), order: 'created_at.desc', limit: '40' })
    .then(rows => {
      const c = new Map(); let n = 0;
      for (const r of rows || []) { if (!active(r)) continue; const ss = seatsOfText(r); if (!ss.length) continue; n++; for (const x of ss) c.set(x, (c.get(x) || 0) + 1); }
      FAV.set(k, { n, seats: [...c].filter(x => x[1] >= 2 || n === 1).sort((a, b) => b[1] - a[1] || num(a[0]) - num(b[0])).map(x => x[0]) });
    }).catch(() => FAV.set(k, { n: 0, seats: [] }))
    .finally(() => { const el = document.getElementById('nbSugg'); if (el && B) el.innerHTML = suggestions(); });
}
export function favPick() {
  const k = phoneKey(B.tel); if (!k) return null;
  if (!FAV.has(k)) { favLoad(k); return null; }
  const f = FAV.get(k); if (!f || f.loading || f.n < 2 || !f.seats.length) return null;
  const t = tripById(B.tid), free = new Set(freeSeats(t)), want = f.seats.slice(0, B.pax);
  return { n: f.n, want, ok: want.filter(x => free.has(x)), taken: want.filter(x => !free.has(x)) };
}
function favHint() {
  if (!B || !layoutFor(tripById(B.tid)).length) return '';
  const p = favPick(); if (!p) return '';
  const same = p.ok.length === B.pax && p.ok.every(x => B.seats.includes(x));
  return `<div class="nb-fav">${ic('seat')}<span>Di solito si siede ${p.want.length === 1 ? 'al posto' : 'ai posti'} <b>${esc(p.want.join(', '))}</b> (${p.n} gite)${p.taken.length ? `: oggi ${p.taken.length === 1 ? 'il ' + esc(p.taken[0]) + ' è già preso' : 'i posti ' + esc(p.taken.join(', ')) + ' sono già presi'}` : ''}.</span>${same ? '<small>Scelti</small>' : p.ok.length ? `<button class="btn ghost small" data-act="nbFav">${p.ok.length === B.pax ? 'Usa questi' : 'Usa i liberi'}</button>` : ''}</div>`;
}
/* il collegamento alla scheda lo fa il database quando si salva (nome e cognome + telefono): qui lo si dice prima */
function knownHint() {
  if (!CLIENTI || !B) return '';
  const n = nameKey(B.nome), d = phoneDigits(B.tel), t = d.length >= 9 ? d.slice(-9) : '';
  if (!n || !n.includes(' ')) return '';
  const all = CLIENTI.map(c => ({ n: nameKey([c.nome, c.cognome].join(' ')), t: phoneDigits(c.telefono).length >= 9 ? phoneDigits(c.telefono).slice(-9) : '' }));
  const same = all.filter(c => c.n === n);
  if (same.length && (t ? same.some(c => c.t === t) || (same.length === 1 && !same[0].t) : same.length === 1))
    return `<div class="nb-known" role="status">${ic('check')}<span><b>Cliente già registrato</b>: la prenotazione si collega da sola alla sua scheda.</span></div>`;
  if (t && same.length) return '<p class="muted small">C’è già un cliente con questo nome ma con un altro numero: se è lui, toccalo qui sotto. Altrimenti salvo una scheda nuova.</p>';
  return '';
}
function blockHint() {
  const d = phoneDigits(B.tel), t = d.length >= 9 ? d.slice(-9) : '', n = nameKey(B.nome);
  if (t && BLOCCATI.some(x => x.telefono_chiave === t)) return '<div class="nb-dup" role="alert"><b>Cliente bloccato</b>Questo numero non può prenotare. Per riammetterlo sbloccalo dalla sua scheda in Clienti.</div>';
  if (n.includes(' ') && BLOCCATI.some(x => nameKey(x.nome) === n)) return '<div class="nb-dup" role="alert"><b>Attenzione</b>Ha lo stesso nome di un cliente bloccato: controlla che non sia la stessa persona con un altro numero.</div>';
  return '';
}
const suggestions = () => blockHint() + knownHint() + dupHint() + favHint() + clientSugg();
function clientSugg() {
  if (!CLIENTI) return '';
  const q = fold(B.nome).trim(), d = phoneDigits(B.tel);
  if (q.length < 3 && d.length < 4) return '';
  const seen = new Set();
  const list = CLIENTI.map(c => ({ n: titleCase([c.nome, c.cognome].filter(Boolean).join(' ').trim()), t: c.telefono || '' }))
    .filter(c => c.n && ((q.length >= 3 && fold(c.n).includes(q)) || (d.length >= 4 && phoneDigits(c.t).includes(d))))
    .filter(c => { const k = c.n + c.t; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 4);
  return list.length ? `<div class="sugg"><small>Clienti già registrati</small>${list.map(c => `<button class="chip pick" data-act="nbPick" data-n="${esc(c.n)}" data-t="${esc(c.t)}">${esc(c.n)}${c.t ? ' · ' + esc(c.t) : ''}</button>`).join('')}</div>` : '';
}
function drawBooking(keep) {
  const t = tripById(B.tid), st = tripStats(t), stops = stopsOf(t), tot = total(), acc = acconto(), half = r2(tot / 2);
  const scroll = keep && document.querySelector('#sheet .sheet-box') ? document.querySelector('#sheet .sheet-box').scrollTop : 0;
  sheet(`<p class="nb-trip"><b>${esc(tripName(t))}</b> ${esc(dayWords(t.data_partenza))}, ${plural(st.free, 'posto libero', 'posti liberi')}</p>
    <label class="field">Nome e cognome<input id="nbNome" data-nb="nome" value="${esc(B.nome)}" autocomplete="off"></label>
    <label class="field">Telefono<input id="nbTel" data-nb="tel" type="tel" inputmode="tel" value="${esc(B.tel)}" autocomplete="off"></label>
    <div id="nbSugg">${suggestions()}</div>
    <div class="nb-row"><span class="field-l">Persone</span><div class="stepper"><button data-act="nbPax" data-v="-1" aria-label="Una persona in meno" ${B.pax <= 1 ? 'disabled' : ''}>−</button><b>${B.pax}</b><button data-act="nbPax" data-v="1" aria-label="Una persona in più" ${B.pax >= st.free ? 'disabled' : ''}>+</button></div></div>
    <label class="field">Fermata<select id="nbStop" data-nb="stop"><option value="">Scegli la fermata</option>${stops.map(s => `<option value="${esc(s.nome)}" ${B.stop === s.nome ? 'selected' : ''}>${esc(s.nome)}</option>`).join('')}</select></label>
    <div class="nb-seats"><span class="field-l">Posti <small id="nbSeatsL">${B.seats.length ? 'n. ' + esc(B.seats.join(', ')) : 'da scegliere'}${layoutFor(t).length ? ` (${B.seats.length} di ${B.pax})` : ''}</small></span>${seatMapPick(t)}</div>
    <label class="field">Totale (€)<input id="nbTot" data-nb="totEdit" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(B.totEdit !== '' ? B.totEdit : String(tot))}"></label>
    <span class="field-l">${fullPay(t) ? 'Paga adesso (intero, senza acconto)' : 'Acconto adesso'}</span>
    <div class="chips">${[['nessuno', 'Nessuno'], ...(fullPay(t) ? [] : [['meta', 'Metà · ' + eur(half)]]), ['tutto', 'Tutto · ' + eur(tot)], ...(fullPay(t) ? [] : [['altro', 'Altra cifra']])].map(([k, l]) => `<button class="chip pick ${B.acc === k ? 'on' : ''}" data-act="nbAcc" data-v="${k}" aria-pressed="${B.acc === k}">${esc(l)}</button>`).join('')}</div>
    ${B.acc === 'altro' ? `<label class="field">Acconto ricevuto (€)<input id="nbAccAltro" data-nb="accAltro" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(B.accAltro)}"></label>` : ''}
    ${B.acc !== 'nessuno' ? `<div class="seg met" role="group" aria-label="Come ha pagato">${METODI.map(m => `<button class="${B.met === m ? 'on' : ''}" data-act="nbMet" data-v="${m}" aria-pressed="${B.met === m}">${m}</button>`).join('')}</div>`
      : `<p class="muted small">${fullPay(t) ? 'Il posto si blocca solo con il pagamento: se non paga oggi, da domani si può liberare.' : 'Senza acconto, dopo 2 giorni i posti si svincolano.'}</p>`}
    <label class="field">Note (facoltative)<input id="nbNote" data-nb="note" value="${esc(B.note)}" autocomplete="off"></label>
    <label class="check"><input type="checkbox" id="nbWa" ${B.wa ? 'checked' : ''}><span>Vuole ricevere le nuove gite su WhatsApp</span></label>
    <button class="btn primary" data-act="nbSave">Salva la prenotazione${acc > 0 ? (acc >= tot - 0.004 ? ' e il pagamento di ' : ' e l’acconto di ') + eur(acc) : ''}</button>`, { title: 'Nuova prenotazione', wide: true });
  const box = document.querySelector('#sheet .sheet-box'); if (box && scroll) box.scrollTop = scroll;
  /* i campi aggiornano la bozza senza ridisegnare il pannello */
  document.querySelectorAll('#sheet [data-nb]').forEach(el => {
    el.addEventListener('input', () => {
      B[el.dataset.nb] = el.value;
      if (el.dataset.nb === 'nome' || el.dataset.nb === 'tel') { const s = document.getElementById('nbSugg'); if (s) s.innerHTML = suggestions(); }
      if (el.dataset.nb === 'totEdit' || el.dataset.nb === 'accAltro') { const b = document.querySelector('#sheet [data-act=nbSave]'); const a = acconto(); if (b) b.textContent = 'Salva la prenotazione' + (a > 0 ? ' e l’acconto di ' + eur(a) : ''); }
    });
    if (el.tagName === 'SELECT') el.addEventListener('change', () => { B[el.dataset.nb] = el.value; if (el.dataset.nb === 'stop' && B.totEdit === '') drawBooking(true); });
  });
  const w = document.getElementById('nbWa'); if (w) w.onchange = () => { B.wa = w.checked; };
}
export const nb = {
  pick(el) { B.nome = el.dataset.n; B.tel = el.dataset.t; drawBooking(true); },
  fav() { const p = favPick(); if (!p || !p.ok.length) return; const rest = B.seats.filter(x => !p.ok.includes(x)); B.seats = p.ok.concat(rest).slice(0, B.pax).sort((a, b) => num(a) - num(b)); drawBooking(true); },
  pax(el) { const t = tripById(B.tid), n = Math.max(1, Math.min(tripStats(t).free, B.pax + Number(el.dataset.v))); if (n === B.pax) return; B.pax = n; B.seats = autoSeats(t, n); drawBooking(true); },
  seat(el) {
    const s = el.dataset.v, i = B.seats.indexOf(s);
    if (i >= 0) B.seats.splice(i, 1);
    else if (B.seats.length >= B.pax) { if (B.pax === 1) B.seats = [s]; else return toast(`Hai già scelto ${B.pax} posti: togline uno prima.`, true); }
    else B.seats.push(s);
    B.seats.sort((a, b) => num(a) - num(b)); drawBooking(true);
  },
  acc(el) { B.acc = el.dataset.v; drawBooking(true); },
  met(el) { B.met = el.dataset.v; drawBooking(true); },
  async save(el, ctx) {
    const t = tripById(B.tid); if (!t) return;
    const nome = B.nome.trim().replace(/\s+/g, ' '), tot = total(), acc = acconto(), withMap = layoutFor(t).length > 0;
    if (nome.length < 2) return toast('Scrivi nome e cognome.', true);
    if (B.tel.trim() && phoneDigits(B.tel).length < 9) return toast('Il telefono sembra incompleto.', true);
    if (!B.stop) return toast('Scegli la fermata.', true);
    if (withMap && B.seats.length !== B.pax) return toast(`Scegli ${plural(B.pax, 'posto', 'posti')} sulla piantina.`, true);
    if (B.pax > tripStats(t).free) return toast('Non ci sono abbastanza posti liberi.', true);
    if (!(tot >= 0)) return toast('Totale non valido.', true);
    if (acc < 0 || acc > tot + 0.004) return toast('L’acconto non può superare il totale.', true);
    if (B.acc === 'altro' && !(acc > 0)) return toast('Scrivi l’acconto ricevuto.', true);
    el.disabled = true; el.textContent = 'Salvo…';
    const id = uuid(), seats = withMap ? B.seats.slice() : [];
    try {
      await rpc('dg_save_booking_v13', { p_id: id, p_seats: seats, p_data: { viaggio_id: t.id, fermata_partenza: B.stop, giorni_acconto: 2, cliente: nome, cliente_nome: nome, telefono: B.tel.trim() || null, email: null, posti: B.pax, totale: tot, stato: 'In attesa acconto', note: B.note.trim() || null, viaggio_codice: t.id_viaggio || null, data_prenotazione: today() } });
    } catch (e) { el.disabled = false; el.textContent = 'Salva la prenotazione'; return toast(e.message, true); }
    let warn = '', pid = '';
    try { await rpc('dg_generate_confirmation', { p_booking_id: id }); } catch { warn = 'Il codice di conferma non è stato generato: si può rifare dal gestionale attuale.'; }
    if (acc > 0) {
      try { const r = await rpc('dg_register_payment', { p_booking_id: id, p_tipo: acc >= tot - 0.004 ? 'Saldo' : 'Acconto', p_importo: acc, p_metodo: B.met, p_data: today(), p_note: 'Acconto alla prenotazione (nuovo gestionale)' }); pid = r && r.payment_id || ''; }
      catch (e) { warn = 'Prenotazione salvata, ma l’acconto NON è stato registrato (' + e.message + '): registralo dalla scheda del cliente.'; }
    }
    if (B.wa && phoneDigits(B.tel).length >= 9) { try { await rpc('dg_whatsapp_consenso', { p_telefono: B.tel.trim(), p_nome: nome, p_consenso: 'si' }); } catch {} }
    const first = nome.split(' ')[0], st = B.stop;
    const text = `Ciao ${first}! ${fullPay(t) && !(acc > 0) ? 'Ho registrato la tua richiesta' : 'Ti confermo la prenotazione'} per «${tripName(t)}» di ${dayWords(t.data_partenza)}: ${plural(B.pax, 'persona', 'persone')}${seats.length ? ', posti n. ' + seats.join(', ') : ''}, partenza da ${st}.\nTotale ${eur(tot)}${acc > 0 && !warn.includes('acconto') ? `, ricevuto ${eur(acc)}${tot - acc > 0.004 ? ', resta ' + eur(r2(tot - acc)) : ''}` : (fullPay(t) ? '. I posti si bloccano solo con il pagamento intero, senza acconto: paga subito, altrimenti possono essere dati ad altri' : '. Per tenere i posti serve l’acconto entro 2 giorni')}.\n${acc >= tot - 0.004 && acc > 0 ? 'Per informazioni' : fullPay(t) ? 'Per il pagamento e per informazioni' : 'Per l’acconto e per informazioni'}: ${contactLine(st)}.\n${myName() ? myName() + ', ' : ''}DELGROSSO Viaggi`;
    const wa = waHref(B.tel, text);
    sheet(`<div class="closed-ok">${ic('check')}<div><b>Prenotazione salvata</b><small>${esc(nome)}, ${plural(B.pax, 'persona', 'persone')}${seats.length ? ', posti ' + esc(seats.join(', ')) : ''}${acc > 0 && !warn.includes('acconto') ? ', acconto ' + eur(acc) : ''}</small></div></div>
      ${warn ? `<p class="err">${esc(warn)}</p>` : ''}
      <p class="contact-line">${ic('phone')}<span>Per ${esc(st)} il cliente contatta <b>${esc(contactLine(st))}</b>: è scritto anche nella conferma.</span></p>
      ${wa ? `<a class="btn wa" href="${esc(wa)}" target="_blank" rel="noopener">${ic('chat')} Manda la conferma su WhatsApp</a>` : ''}
      <button class="btn ghost" data-act="conferma" data-id="${id}">${ic('doc')} Conferma in PDF</button>
      ${pid ? `<button class="btn ghost" data-act="ricevuta" data-id="${pid}">${ic('doc')} Ricevuta in PDF</button>` : ''}
      <button class="btn ghost" data-act="closeSheet">Chiudi</button>`, { title: 'Nuova prenotazione' });
    B = null; ctx.refresh();
  }
};

/* ---------- INCASSO: acconto o saldo dalla scheda del cliente ---------- */
const payAmount = b => { const r = residuo(b); return P.amt === 'tutto' ? r : P.amt === 'meta' ? Math.min(r, r2(num(b.totale) / 2)) : Math.min(r, r2(num(P.altro))); };
export function paySheet(id) {
  const b = S.bookings.find(x => x.id === id); if (!b) return;
  const r = residuo(b); if (r <= 0) return toast(nameOf(b) + ' ha già pagato tutto.');
  if (!P || P.id !== id) P = { id, amt: 'tutto', altro: '', met: 'Contanti' };
  const half = r2(num(b.totale) / 2), a = payAmount(b);
  const opts = [['tutto', (num(b.pagato) > 0 ? 'Saldo · ' : 'Tutto · ') + eur(r)]].concat(!fullPay(tripById(b.viaggio_id)) && num(b.pagato) <= 0 && half > 0 && half < r ? [['meta', 'Acconto metà · ' + eur(half)]] : []).concat([['altro', 'Altra cifra']]);
  sheet(`<p class="nb-trip">Totale ${eur(b.totale)}, versato ${eur(b.pagato)}, <b>deve ${eur(r)}</b></p>
    <div class="chips">${opts.map(([k, l]) => `<button class="chip pick ${P.amt === k ? 'on' : ''}" data-act="payAmt" data-v="${k}" aria-pressed="${P.amt === k}">${esc(l)}</button>`).join('')}</div>
    ${P.amt === 'altro' ? `<label class="field">Importo ricevuto (€)<input id="payAltro" type="number" inputmode="decimal" min="0.01" step="0.01" max="${r}" value="${esc(P.altro)}" placeholder="massimo ${esc(String(r).replace('.', ','))}"></label>` : ''}
    <div class="seg met" role="group" aria-label="Come ha pagato">${METODI.map(m => `<button class="${P.met === m ? 'on' : ''}" data-act="payMet" data-v="${m}" aria-pressed="${P.met === m}">${m}</button>`).join('')}</div>
    <button class="btn primary" data-act="payOk" id="payOk">${a > 0 ? 'Registra ' + eur(a) + (P.met === 'Contanti' ? ' in contanti' : ' con ' + P.met) : 'Scrivi l’importo'}</button>
    <p class="muted small">Risulta incassato da ${esc(myName() || 'te')}. Dopo puoi mandare la ricevuta in PDF.</p>`, { title: 'Incassa da ' + nameOf(b) });
  const inp = document.getElementById('payAltro');
  if (inp) { inp.focus(); inp.oninput = () => { P.altro = inp.value; const x = payAmount(b), btn = document.getElementById('payOk'); if (btn) btn.textContent = x > 0 ? 'Registra ' + eur(x) + (P.met === 'Contanti' ? ' in contanti' : ' con ' + P.met) : 'Scrivi l’importo'; }; }
}
export const pay = {
  amt(el) { P.amt = el.dataset.v; paySheet(P.id); },
  met(el) { P.met = el.dataset.v; paySheet(P.id); },
  async ok(el, ctx) {
    const b = S.bookings.find(x => x.id === P.id); if (!b) return;
    const r = residuo(b), amt = payAmount(b);
    if (!(amt > 0)) return toast('Scrivi l’importo ricevuto.', true);
    if (amt > r + 0.005) return toast('L’importo supera quanto resta da pagare (' + eur(r) + ').', true);
    const tipo = num(b.pagato) <= 0 && amt < r - 0.004 ? 'Acconto' : 'Saldo';
    el.disabled = true; el.textContent = 'Registro…';
    try {
      const res = await rpc('dg_register_payment', { p_booking_id: b.id, p_tipo: tipo, p_importo: amt, p_metodo: P.met, p_data: today(), p_note: 'Registrato dal nuovo gestionale' });
      const pid = res && res.payment_id, rest = r2(r - amt), met = P.met;
      P = null;
      sheet(`<div class="closed-ok">${ic('check')}<div><b>Incasso registrato</b><small>${esc(nameOf(b))}: ${esc(tipo.toLowerCase())} di ${eur(amt)} ${met === 'Contanti' ? 'in contanti' : 'con ' + esc(met)}. ${rest > 0 ? 'Resta da pagare ' + eur(rest) + '.' : 'Ha pagato tutto.'}</small></div></div>
        ${pid ? `<button class="btn wa" data-act="ricevuta" data-id="${pid}">${ic('doc')} Manda la ricevuta al cliente</button>` : ''}
        <button class="btn ghost" data-act="closeSheet">Chiudi</button>`, { title: 'Incasso' });
      ctx.refresh();
    } catch (e) { el.disabled = false; el.textContent = 'Riprova'; toast(e.message, true); }
  }
};
export { openReceipt, openConfirmation };
/* azioni dei pannelli di prenotazione e incasso: valgono in ogni pagina */
export const sharedActions = {
  nbPick(el) { return nb.pick(el); }, nbFav() { nb.fav(); }, nbPax(el) { return nb.pax(el); }, nbSeat(el) { return nb.seat(el); }, nbAcc(el) { return nb.acc(el); }, nbMet(el) { return nb.met(el); },
  nbSave(el, ctx) { return nb.save(el, ctx); },
  incassa(el) { return paySheet(el.dataset.id); }, payAmt(el) { return pay.amt(el); }, payMet(el) { return pay.met(el); }, payOk(el, ctx) { return pay.ok(el, ctx); },
  ricevuta(el) { return openReceipt(el.dataset.id); }, conferma(el) { return openConfirmation(el.dataset.id); }
};
