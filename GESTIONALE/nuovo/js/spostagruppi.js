/* SPOSTA GRUPPI E CAMBIO POSTI: tutto sulla piantina, nello stesso bus.
   Si usa dalla pagina «Sposta gruppi» (menu), dalla piantina della gita e da «Cambia posti» della prenotazione. */
import { S, tripById, busGroup, busNo, isClosed, layoutFor, seatId, seatUsable, seatOwner, seatsOf, nameOf, tripName, myName } from './data.js';
import { esc, num, plural, titleCase, dayWords } from './util.js';
import { ic, sheet, toast, closeSheet } from './ui.js';
import { waHref, firstName } from './messaggi.js';
import { rpc } from './api.js';

/* ---------- CAMBIO POSTI E SPOSTA GRUPPI: tutto sulla piantina ----------
   1) si tocca il gruppo da spostare (col mouse, passando sopra a un posto, si vede di chi è)
   2) si toccano i nuovi posti: liberi, oppure quelli di un altro gruppo dello stesso bus,
      e allora i due gruppi si scambiano di posto (sempre gruppi interi, mai metà).
   Lo scambio lo fa il server in un colpo solo (dg_reseat_bookings_multibus_v2 con bus di
   arrivo = stesso bus): pagamenti e ricevute restano dove sono. */
export const PK = { trip: '', id: '', sel: new Set(), own: [], from: '' };
const bySeat = (x, y) => num(x) - num(y);
export const tipOf = (b, t) => `${nameOf(b)}, ${plural(num(b.posti), 'persona', 'persone')}${b.fermata_partenza && !b.riserva_aziendale ? ', ' + titleCase(b.fermata_partenza) : ''}. Posti ${seatsOf(b).join(' ')}`;
export function pkPick(b) { PK.id = b ? b.id : ''; PK.own = b ? seatsOf(b) : []; PK.sel = new Set(PK.own); }
export function seatPickSheet(id, tripId) {
  const b = id ? S.bookings.find(x => x.id === id) : null;
  const t = tripById(b ? b.viaggio_id : tripId); if (!t) return;
  if (isClosed(t)) return toast('Il viaggio è chiuso: i posti non si cambiano più.', true);
  if (!layoutFor(t).length) return toast('Questo bus non ha la piantina.', true);
  PK.trip = t.id; PK.from = b ? 'booking' : 'map'; pkPick(b);
  sheet('<div id="pkBox"></div>', { title: b ? 'Cambia posti' : busGroup(t).length > 1 ? 'Sposta i gruppi nel bus ' + busNo(t) : 'Sposta i gruppi', wide: true });
  pkDraw();
}
export function pkDraw() {
  const box = document.getElementById('pkBox'); if (!box) return;
  hideTip();
  const focus = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.v : '';
  box.innerHTML = pkHtml();
  if (focus) { const f = box.querySelector(`[data-v="${CSS.escape(focus)}"]`); if (f) f.focus({ preventScroll: true }); }
}
/* la piantina con i gruppi: nel foglio (dalla gita o dalla prenotazione) o nella pagina «Sposta gruppi» */
export function pkHtml() {
  const t = tripById(PK.trip); if (!t) return '';
  const b = PK.id ? S.bookings.find(x => x.id === PK.id) : null;
  const need = b ? num(b.posti) : 0, rows = layoutFor(t), cols = Math.max(...rows.map(r => (r.cells || []).length), 1);
  const plan = b ? swapPlan(b, t) : [], goes = {};
  plan.forEach(x => x.to.forEach(s => { goes[s] = x.o; }));
  const named = (s, label) => `<b>${esc(s)}</b><small>${esc(label)}</small>`;
  const cell = c => {
    if (c.type !== 'seat') return `<span class="cell ${c.type === 'door' ? 'door' : 'gap'}">${c.type === 'door' ? 'porta' : ''}</span>`;
    const s = seatId(c), o = seatOwner(t, s);
    if (o && o.riserva_aziendale && (!b || o.id !== b.id)) return `<span class="cell seat busy res named" aria-label="Posto ${esc(s)} DELGROSSO">${named(s, 'DELGROSSO')}</span>`;
    if (!b) {
      if (o) return `<button class="cell seat busy named" data-act="pkGroup" data-o="${o.id}" data-v="${esc(s)}" data-tip="${esc(tipOf(o, t))}" aria-label="Posto ${esc(s)}: ${esc(tipOf(o, t))}. Tocca per spostare il gruppo">${named(s, nameOf(o))}</button>`;
      return `<span class="cell seat ${seatUsable(c) ? 'free' : 'off'}" aria-label="Posto ${esc(s)} ${seatUsable(c) ? 'libero' : 'non disponibile'}">${esc(s)}</span>`;
    }
    if (o && o.id !== b.id) { const on = PK.sel.has(s);
      return `<button class="cell seat ${on ? 'sel' : 'busy'} swap named" data-act="pkSwap" data-o="${o.id}" data-v="${esc(s)}" data-tip="${esc(on ? 'Qui va ' + nameOf(b) + '. ' + tipOf(o, t) : tipOf(o, t))}" aria-pressed="${on}" aria-label="Posto ${esc(s)}: ${esc(tipOf(o, t))}. Tocca per scambiare">${named(s, on ? nameOf(b) : nameOf(o))}</button>`; }
    if (!seatUsable(c) && !PK.sel.has(s)) return `<span class="cell seat off">${esc(s)}</span>`;
    const on = PK.sel.has(s), g = !on && goes[s];
    if (g) return `<button class="cell seat to named" data-act="pk" data-v="${esc(s)}" data-tip="${esc('Qui va ' + nameOf(g) + ' (scambio)')}" aria-pressed="false" aria-label="Posto ${esc(s)}: qui va ${esc(nameOf(g))}">${named(s, nameOf(g))}</button>`;
    return `<button class="cell seat ${on ? 'sel named' : 'free'}" data-act="pk" data-v="${esc(s)}" aria-pressed="${on}" aria-label="Posto ${esc(s)}${on ? ': ' + esc(nameOf(b)) : ' libero'}">${on ? named(s, nameOf(b)) : esc(s)}</button>`;
  };
  return `${b
    ? `<div class="map-legend pk-legend"><span><i class="lg sel"></i>${esc(nameOf(b))}</span><span><i class="lg free"></i>Libero</span><span><i class="lg busy"></i>Altro gruppo: si scambia</span>${plan.length ? '<span><i class="lg to"></i>Dove va l’altro gruppo</span>' : ''}</div>`
    : `<p class="pk-head">Tocca il gruppo da spostare.</p>
       <p class="muted small pk-hint">Col mouse, passando sopra a un posto vedi di chi è. Poi scegli i nuovi posti: liberi, oppure quelli di un altro gruppo, e i due gruppi si scambiano di posto.</p>`}
    <div class="pk-wrap"><div class="seatmap with-names pk-map" style="--cols:${cols}"><div class="front"><span class="wheel" aria-hidden="true"></span><span>Autista</span></div>${rows.map(r => `<div class="seatrow">${(r.cells || []).map(cell).join('')}</div>`).join('')}</div></div>
    ${b || PK.from !== 'page' ? `<div class="pk-bar">${b
      ? `<div class="pk-status"><span>Sposta <b>${esc(nameOf(b))}</b>, ${plural(need, 'persona', 'persone')}: tocca ${need > 1 ? 'i nuovi posti' : 'il nuovo posto'}</span><span class="pk-count">${PK.sel.size} di ${need}</span></div>
        ${plan.length ? `<p class="pk-swap">${ic('swap')}<span>Scambio: ${plan.map(x => `<b>${esc(nameOf(x.o))}</b> va ${x.to.length > 1 ? 'ai posti' : 'al posto'} ${esc(x.to.join(', '))}`).join('; ')}</span></p>` : ''}
        <div class="pk-btns"><button class="btn primary" data-act="pkSave" ${PK.sel.size === need ? '' : 'disabled'}>${plan.length ? 'Salva e scambia i posti' : 'Salva i nuovi posti'}</button>
        ${PK.from === 'booking' ? `<button class="btn ghost" data-act="booking" data-id="${b.id}">Annulla</button>` : `<button class="btn ghost" data-act="pkBack">Cambia gruppo</button>`}</div>`
      : `<button class="btn ghost" data-act="closeSheet">Chiudi</button>`}</div>` : ''}`;
}
/* chi viene scambiato e dove va: stesso calcolo del server (gruppi in ordine di codice, posti liberati in ordine) */
function swapPlan(b, t) {
  const sel = [...PK.sel].sort(bySeat), ids = [];
  for (const s of sel) { const o = seatOwner(t, s); if (o && o.id !== b.id && !ids.includes(o.id)) ids.push(o.id); }
  ids.sort();
  const freed = PK.own.filter(s => !PK.sel.has(s)).sort(bySeat);
  let pos = 0;
  return ids.map(id => { const o = S.bookings.find(x => x.id === id), n = num(o && o.posti); const to = freed.slice(pos, pos + n); pos += n; return { o, to }; }).filter(x => x.o);
}
function pkGroup(el) {
  const o = S.bookings.find(x => x.id === el.dataset.o); if (!o) return;
  if (seatsOf(o).length !== num(o.posti)) return toast(`I posti di ${nameOf(o)} non tornano: sistemali prima dalla sua prenotazione.`, true);
  pkPick(o); pkDraw();
}
function pkToggle(el) {
  const b = S.bookings.find(x => x.id === PK.id); if (!b) return;
  const s = el.dataset.v, need = num(b.posti);
  if (PK.sel.has(s)) PK.sel.delete(s);
  else if (PK.sel.size >= need) {
    if (need === 1) { PK.sel.clear(); PK.sel.add(s); }
    else return toast(`Hai già scelto ${need} posti: togline uno prima.`, true);
  } else PK.sel.add(s);
  pkDraw();
}
/* posto di un altro gruppo: si prende (o si lascia) tutto il gruppo, mai metà */
function pkSwap(el) {
  const b = S.bookings.find(x => x.id === PK.id), o = S.bookings.find(x => x.id === el.dataset.o); if (!b || !o) return;
  const t = tripById(b.viaggio_id), need = num(b.posti), os = seatsOf(o);
  if (!t || !os.length) return;
  if (os.length !== num(o.posti)) return toast(`I posti di ${nameOf(o)} non tornano: sistemali prima dalla sua prenotazione.`, true);
  if (os.every(s => PK.sel.has(s))) { os.forEach(s => PK.sel.delete(s)); return pkDraw(); }
  const add = os.filter(s => !PK.sel.has(s));
  if (os.length > need) return toast(`${nameOf(o)} sono ${plural(os.length, 'persona', 'persone')}: non entrano al posto di ${plural(need, 'persona', 'persone')}.`, true);
  /* gruppo grande uguale: si prendono i suoi posti al posto di quelli scelti;
     altrimenti, se ci sono ancora solo i posti di prima, si comincia da capo */
  if (PK.sel.size + add.length > need && (os.length === need || (PK.own.every(s => PK.sel.has(s)) && PK.sel.size === PK.own.length))) PK.sel.clear();
  if (PK.sel.size + add.length > need) return toast(`Per prendere i posti di ${nameOf(o)} ne servono ${os.length}: togline prima ${PK.sel.size + add.length - need} tra quelli scelti.`, true);
  add.forEach(s => PK.sel.add(s));
  pkDraw();
}
function seatsText(b, t, seats) {
  return `Ciao ${firstName(b)}! Ti confermo ${seats.length > 1 ? 'i nuovi posti' : 'il nuovo posto'} per «${tripName(t)}» di ${dayWords(t.data_partenza)}: n. ${seats.join(', ')}.\nA presto! ${myName() ? myName() + ', ' : ''}DELGROSSO Viaggi`;
}
function seatsNotice(b, t, seats) {
  const text = seatsText(b, t, seats), wa = waHref(b.telefono, text);
  return `<div class="pk-done"><p><b>${esc(nameOf(b))}</b>: ${seats.length > 1 ? 'posti' : 'posto'} n. ${esc(seats.join(', '))}</p>${wa ? `<a class="btn wa" href="${esc(wa)}" target="_blank" rel="noopener">${ic('chat')} Avvisa ${esc(firstName(b))} su WhatsApp</a>
    <details class="wa-preview"><summary>Vedi il messaggio</summary><p>${esc(text).replace(/\n/g, '<br>')}</p></details>` : ''}</div>`;
}
async function pkSave(el, ctx) {
  const b = S.bookings.find(x => x.id === PK.id); if (!b) return;
  const t = tripById(b.viaggio_id), seats = [...PK.sel].sort(bySeat);
  if (seats.join() === [...PK.own].sort(bySeat).join()) return PK.from === 'booking' ? closeSheet() : (pkPick(null), pkDraw());
  const plan = swapPlan(b, t), label = el.textContent, again = PK.from === 'map' ? `<button class="btn ghost" data-act="gruppiBus">${ic('seat')} Sposta un altro gruppo</button>` : PK.from === 'page' ? `<button class="btn ghost" data-act="closeSheet">${ic('seat')} Sposta un altro gruppo</button>` : '';
  el.disabled = true; el.textContent = 'Salvo…';
  try {
    if (plan.length) {
      const r = await rpc('dg_reseat_bookings_multibus_v2', { p_booking_ids: [b.id], p_target_trip_id: t.id, p_target_seats: seats.map(String) });
      const moved = (r && r.displaced || []).map(d => ({ o: S.bookings.find(x => x.id === d.booking_id), to: (d.new_seats || []).map(String) })).filter(x => x.o);
      const done = moved.length ? moved : plan;
      sheet(`<div class="closed-ok">${ic('check')}<div><b>Posti scambiati</b><small>${esc(nameOf(b))} e ${esc(done.map(x => nameOf(x.o)).join(', '))} hanno cambiato posto. Pagamenti e ricevute restano uguali.</small></div></div>
        ${seatsNotice(b, t, seats)}${done.map(x => seatsNotice(x.o, t, x.to)).join('')}
        ${again}<button class="btn ghost" data-act="closeSheet">Chiudi</button>`, { title: 'Cambia posti' });
    } else {
      await rpc('dg_save_booking_v13', { p_id: b.id, p_seats: seats, p_data: {
        viaggio_id: b.viaggio_id, cliente: b.cliente_nome || b.cliente, cliente_nome: b.cliente_nome || b.cliente, telefono: b.telefono || null, email: b.email || null,
        posti: num(b.posti), totale: num(b.totale), stato: b.stato || 'In attesa acconto', note: b.note || null,
        fermata_partenza: b.fermata_partenza || 'Non indicata', giorni_acconto: num(b.giorni_acconto) || 2 } });
      sheet(`<div class="closed-ok">${ic('check')}<div><b>Posti aggiornati</b><small>${esc(nameOf(b))} ora ha ${seats.length > 1 ? 'i posti' : 'il posto'} n. ${esc(seats.join(', '))}</small></div></div>
        ${seatsNotice(b, t, seats)}
        ${again}<button class="btn ghost" data-act="closeSheet">Chiudi</button>`, { title: 'Cambia posti' });
    }
    if (PK.from !== 'booking') pkPick(null);
    ctx.refresh();
  } catch (e) { el.disabled = false; el.textContent = label; toast(e.message, true); }
}
/* nome del gruppo quando si passa sopra col mouse (o ci si arriva con la tastiera),
   e tutti i posti dello stesso gruppo si accendono insieme */
let TIP = null;
export function hideTip() { if (TIP) TIP.hidden = true; document.querySelectorAll('.seat.hl').forEach(x => x.classList.remove('hl')); }
function showTip(el) {
  if (!TIP) { TIP = document.createElement('div'); TIP.className = 'seat-tip'; TIP.setAttribute('role', 'tooltip'); document.body.appendChild(TIP); }
  hideTip();
  TIP.textContent = el.dataset.tip; TIP.hidden = false;
  const map = el.closest('.seatmap');
  if (map && el.dataset.o) map.querySelectorAll(`[data-o="${CSS.escape(el.dataset.o)}"]`).forEach(x => x.classList.add('hl'));
  const r = el.getBoundingClientRect(), w = TIP.offsetWidth, h = TIP.offsetHeight;
  const left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2));
  const top = r.top - h - 8 >= 8 ? r.top - h - 8 : r.bottom + 8;
  TIP.style.left = left + 'px'; TIP.style.top = top + 'px';
}
if (typeof document !== 'undefined') {
  document.addEventListener('pointerover', e => { if (e.pointerType !== 'mouse') return; const el = e.target.closest && e.target.closest('[data-tip]'); if (el) showTip(el); });
  document.addEventListener('pointerout', e => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el && !el.contains(e.relatedTarget)) hideTip(); });
  document.addEventListener('focusin', e => { const el = e.target.closest && e.target.closest('[data-tip]'); if (el && el.matches(':focus-visible')) showTip(el); else hideTip(); });
  document.addEventListener('pointerdown', () => hideTip(), true);
  document.addEventListener('scroll', () => hideTip(), true);
}

/* pagina «Sposta gruppi»: apre un bus direttamente, senza foglio */
export function pkOpenPage(tripId) {
  const t = tripById(tripId); if (!t) { PK.trip = ''; return; }
  if (PK.trip !== t.id || PK.from !== 'page') { PK.trip = t.id; PK.from = 'page'; pkPick(null); }
}
export const pkActions = {
  pk(el) { return pkToggle(el); },
  pkSwap(el) { return pkSwap(el); },
  pkGroup(el) { return pkGroup(el); },
  pkBack() { pkPick(null); pkDraw(); },
  pkSave(el, ctx) { return pkSave(el, ctx); }
};
