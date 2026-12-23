/* LIBERA I POSTI SENZA ACCONTO: la regola è che dopo 2 giorni senza acconto i posti si svincolano.
   Scegli le prenotazioni da liberare (tutte segnate, togli chi hai sentito), confermi, e i posti tornano liberi.
   Subito dopo: chi è in lista d'attesa per quelle gite, con il messaggio WhatsApp pronto. */
import { S, tripById, tripName, nameOf, seatsOf, accontoScaduto, busGroup, groupStats, busNo, isOnline, isSoldOut, waitName } from './data.js';
import { esc, num, plural, dateShort } from './util.js';
import { ic, sheet, closeSheet, toast } from './ui.js';
import { cancelBooking } from './gestione.js';
import { waitFor, waitText } from './attesa.js';
import { waHref } from './messaggi.js';
import { waNumber, today } from './util.js';

const X = { off: new Set(), done: null };
export const scadute = () => S.bookings.filter(b => { const t = tripById(b.viaggio_id); return t && t.data_partenza >= today() && accontoScaduto(b); });
const chosen = () => scadute().filter(b => !X.off.has(b.id));

function pick() {
  const list = scadute(), sel = chosen(), pax = sel.reduce((a, b) => a + num(b.posti), 0);
  if (!list.length) return sheet('<p>Non ci sono più prenotazioni senza acconto da liberare.</p>', { title: 'Libera i posti' });
  const by = new Map(); for (const b of list) { const t = tripById(b.viaggio_id), k = t.bis_parent_id || t.id; if (!by.has(k)) by.set(k, []); by.get(k).push(b); }
  sheet(`<p>Queste prenotazioni non sono state pagate entro il termine: per regola i posti si possono liberare. <b>Togli la spunta</b> a chi hai sentito e paga a breve.</p>
    ${[...by].sort((a, b) => String(tripById(a[0]).data_partenza).localeCompare(String(tripById(b[0]).data_partenza))).map(([k, bs]) => { const m = tripById(k);
      return `<section class="sv-trip"><h3>${esc(tripName(m))} <small>${esc(dateShort(m.data_partenza))}</small></h3>
        ${bs.sort((a, b) => accontoScaduto(b) - accontoScaduto(a)).map(b => { const t = tripById(b.viaggio_id), on = !X.off.has(b.id), seats = seatsOf(b);
          return `<label class="sv-row${on ? ' on' : ''}"><input type="checkbox" data-sv="${b.id}" ${on ? 'checked' : ''}><span><b>${esc(nameOf(b))}</b><small>${plural(num(b.posti), 'posto', 'posti')}${seats.length ? ' (n. ' + esc(seats.join(', ')) + ')' : ''}${busGroup(t).length > 1 ? ', bus ' + busNo(t) : ''}, non pagata da ${accontoScaduto(b) === 1 ? '1 giorno' : accontoScaduto(b) + ' giorni'}</small></span></label>`; }).join('')}
      </section>`; }).join('')}
    <button class="btn danger" data-act="svOk" ${sel.length ? '' : 'disabled'}>${sel.length ? `Libera ${plural(pax, 'posto', 'posti')} (${plural(sel.length, 'prenotazione', 'prenotazioni')})` : 'Nessuna prenotazione scelta'}</button>
    <p class="muted small">Le prenotazioni risultano annullate e i posti tornano in vendita. Se poi il cliente paga, va prenotato di nuovo.</p>`, { title: 'Libera i posti non pagati', wide: true });
  document.querySelectorAll('#sheet [data-sv]').forEach(c => c.addEventListener('change', () => { if (c.checked) X.off.delete(c.dataset.sv); else X.off.add(c.dataset.sv); const y = document.querySelector('#sheet .sheet-box').scrollTop; pick(); document.querySelector('#sheet .sheet-box').scrollTop = y; }));
}

function confirm() {
  const sel = chosen(), pax = sel.reduce((a, b) => a + num(b.posti), 0);
  sheet(`<p class="big-q">Liberare <b>${plural(pax, 'posto', 'posti')}</b> di ${plural(sel.length, 'prenotazione', 'prenotazioni')}?</p>
    <ul class="sv-sum">${sel.map(b => `<li>${esc(nameOf(b))}, ${esc(tripName(tripById(b.viaggio_id)))} ${esc(dateShort(tripById(b.viaggio_id).data_partenza))}: ${plural(num(b.posti), 'posto', 'posti')}</li>`).join('')}</ul>
    <p>Le prenotazioni vengono annullate. Non si torna indietro con un tocco: se un cliente paga dopo, va prenotato di nuovo.</p>
    <button class="btn danger" data-act="svGo">Sì, libera i posti</button><button class="btn ghost" data-act="svBack">Indietro</button>`, { title: 'Confermi?' });
}

async function run(el, ctx) {
  const sel = chosen(); el.disabled = true;
  const ok = [], ko = [];
  for (let i = 0; i < sel.length; i++) {
    el.textContent = `Libero ${i + 1} di ${sel.length}…`;
    try { await cancelBooking(sel[i]); ok.push(sel[i]); } catch (e) { ko.push({ b: sel[i], e: e.message }); }
  }
  const trips = [...new Set(ok.map(b => { const t = tripById(b.viaggio_id); return t.bis_parent_id || t.id; }))];
  X.done = { ok, ko, trips, pax: ok.reduce((a, b) => a + num(b.posti), 0) }; X.off = new Set();
  await ctx.refresh();
  after();
}

/* dopo: chi è in lista d'attesa su quelle gite, e le gite segnate sold out sul sito da riaprire */
function after() {
  const d = X.done; if (!d) return;
  const rows = d.trips.map(k => tripById(k)).filter(Boolean).map(m => { const g = busGroup(m), free = groupStats(g).free, w = waitFor(g);
    const so = isOnline(m) && isSoldOut(m) && free > 0 && (m.sold_out_manual === true || /sold/i.test(String(m.stato || '')));
    return `<section class="sv-trip"><h3>${esc(tripName(m))} <small>${esc(dateShort(m.data_partenza))}, ora ${plural(free, 'posto libero', 'posti liberi')}</small></h3>
      ${w.length ? `<p class="muted small">In lista d'attesa: avvisali in ordine.</p><div class="msg-list">${w.slice(0, 5).map(x => `<div class="msg-row"><div class="mr-who"><b>${esc(waitName(x))}</b><small>${plural(num(x.posti), 'persona', 'persone')}${x.fermata_partenza ? ', da ' + esc(x.fermata_partenza) : ''}</small></div>${waNumber(x.telefono) ? `<a class="btn wa small" href="${esc(waHref(x.telefono, waitText(x, m, free)))}" target="_blank" rel="noopener">${ic('chat')} Avvisa</a>` : '<span class="chip">senza numero</span>'}</div>`).join('')}</div>`
        : '<p class="muted small">Nessuno in lista d’attesa: i posti sono di nuovo in vendita.</p>'}
      ${free > 0 ? `<button class="btn primary small" data-act="riempi" data-id="${m.id}" data-mode="liberati" data-n="${d.ok.filter(b => g.some(x => x.id === b.viaggio_id)).reduce((a, b) => a + num(b.posti), 0)}">${ic('seat')} Riempi i posti liberati</button>` : ''}
      ${so ? `<p class="note warn-n">Sul sito questa gita risulta ancora <b>sold out</b>: riaprila da «Fermate e info», «Sul sito». <a href="#/viaggio/${m.id}?tab=info">Apri la gita</a></p>` : ''}
    </section>`; }).join('');
  sheet(`<div class="closed-ok">${ic('check')}<div><b>${plural(d.pax, 'posto liberato', 'posti liberati')}</b><small>${plural(d.ok.length, 'prenotazione annullata', 'prenotazioni annullate')}</small></div></div>
    ${d.ko.length ? `<p class="note warn-n">Non sono riuscito a liberare: ${d.ko.map(x => esc(nameOf(x.b)) + ' (' + esc(x.e) + ')').join(', ')}. Riprova da Oggi.</p>` : ''}
    ${rows}`, { title: 'Posti liberati', wide: true });
}

export const svincolaActions = {
  svincola() { X.off = new Set(); pick(); },
  svOk() { if (chosen().length) confirm(); },
  svBack() { pick(); },
  svGo(el, ctx) { return run(el, ctx); }
};
