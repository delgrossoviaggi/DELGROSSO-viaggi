/* CERCA TUTTO: da ogni pagina (lente in alto, o il tasto «/» sul computer).
   Gite, prenotazioni, clienti, numeri di ricevuta, noleggi e preventivi. */
import { S, tripName, nameOf, busGroup, busNo } from './data.js';
import { get } from './api.js';
import { esc, eur, fold, phoneDigits, dateShort, plural, titleCase } from './util.js';
import { ic, sheet } from './ui.js';
import { ensureClienti } from './views/clienti.js';
import { L, loadLavori } from './lavori.js';
import { openReceipt } from './pdf.js';

const Q = { q: '', rcp: [], rcpFor: '', timer: 0 };
let CLI = null;
const has = (text, q) => fold(text).includes(q);
const digits = q => q.replace(/\D/g, '');
const dmy = iso => String(iso || '').slice(0, 10).split('-').reverse().join('/');

function results() {
  const raw = Q.q.trim(), q = fold(raw), d = digits(raw);
  if (q.length < 2) return `<p class="muted search-hint">Scrivi un nome, un telefono, una gita, una data (es. 20/12) o il numero di una ricevuta.</p>`;
  const phone = x => d.length >= 4 && phoneDigits(x).includes(d);
  const trips = S.trips.filter(t => !t.bis_parent_id && (has(tripName(t) + ' ' + (t.destinazione || ''), q) || dmy(t.data_partenza).includes(raw) || dmy(t.data_partenza).slice(0, 5) === raw)).slice(0, 6);
  const books = S.bookings.filter(b => !/annull|cancel|eliminat/i.test(String(b.stato || '')) && (has(nameOf(b), q) || phone(b.telefono))).slice(0, 8);
  const cl = (CLI || []).filter(c => has(c.nome, q) || phone(c.tel)).slice(0, 6);
  const ren = (L.ren || []).filter(n => has([n.azienda, n.referente, n.tratta_partenza, n.tratta_destinazione, n.id_noleggio].join(' '), q) || phone(n.telefono)).slice(0, 4);
  const pre = (L.pre || []).filter(p => has([p.nome, p.cognome, p.azienda, p.destinazione, p.numero_preventivo].join(' '), q) || phone(p.telefono)).slice(0, 4);
  const sec = (title, items) => items.length ? `<h3 class="sr-h">${title}</h3><ul class="sr-list">${items.join('')}</ul>` : '';
  const row = (href, icon, b, sm) => `<li><a href="${href}">${ic(icon)}<span><b>${esc(b)}</b><small>${esc(sm)}</small></span>${ic('next', 'go')}</a></li>`;
  const tripOf = id => S.trips.find(t => t.id === id);
  const html = sec('Gite', trips.map(t => row(`#/viaggio/${t.id}`, 'bus', tripName(t), dateShort(t.data_partenza) + (busGroup(t).length > 1 ? ', ' + busGroup(t).length + ' bus' : ''))))
    + sec('Prenotazioni', books.map(b => { const t = tripOf(b.viaggio_id); return row(`#/viaggio/${b.viaggio_id}?tab=passeggeri&b=${b.id}`, 'seat', nameOf(b), (t ? tripName(t) + ' ' + dateShort(t.data_partenza) + (busGroup(t).length > 1 ? ' bus ' + busNo(t) : '') + ', ' : '') + plural(Number(b.posti) || 0, 'posto', 'posti')); }))
    + sec('Clienti', cl.map(c => row(`#/clienti?k=${encodeURIComponent(c.k)}`, 'people', c.nome, (c.tel || 'senza telefono') + (c.gite ? ', ' + plural(c.gite, 'gita', 'gite') : ''))))
    + sec('Ricevute', Q.rcp.map(p => `<li><button data-sr="rcp" data-id="${esc(p.id)}">${ic('doc')}<span><b>${esc(p.receipt_number)}</b><small>${esc(titleCase(p.cliente || 'Cliente'))}, ${esc(String(p.tipo || 'pagamento').toLowerCase())} ${eur(p.importo)}, ${esc(dateShort(String(p.created_at).slice(0, 10)))}</small></span>${ic('next', 'go')}</button></li>`))
    + sec('Noleggi', ren.map(n => row('#/altro?tab=noleggi', 'bus', n.azienda || n.referente || 'Noleggio', [n.tratta_partenza, n.tratta_destinazione].filter(Boolean).join(' → ') + (n.data_partenza ? ', ' + dateShort(n.data_partenza) : ''))))
    + sec('Preventivi', pre.map(p => row('#/altro?tab=preventivi', 'doc', [p.nome, p.cognome].filter(Boolean).join(' ') || p.azienda || 'Preventivo', (p.numero_preventivo ? p.numero_preventivo + ', ' : '') + (p.destinazione || p.servizio || ''))));
  return html || `<p class="muted search-hint">Niente per «${esc(raw)}».${!CLI ? ' Carico ancora i clienti…' : ''}</p>`;
}
const draw = () => { const o = document.getElementById('srOut'); if (o) o.innerHTML = results(); };

/* i numeri di ricevuta si cercano nel database (sono tanti e non stanno tutti in memoria) */
function receipts() {
  clearTimeout(Q.timer);
  const raw = Q.q.trim(), d = digits(raw);
  if (!(d.length >= 3 || /rcp|dg-/i.test(raw))) { Q.rcp = []; return; }
  Q.timer = setTimeout(async () => {
    const term = /rcp|dg-/i.test(raw) ? raw.toUpperCase() : d.replace(/^0+/, '');
    try { Q.rcp = (await get('pagamenti', { select: 'id,receipt_number,cliente,tipo,importo,created_at', receipt_number: 'ilike.*' + term + '*', order: 'created_at.desc', limit: '6' })) || []; }
    catch { Q.rcp = []; }
    Q.rcpFor = raw; if (raw === Q.q.trim()) draw();
  }, 250);
}

export function openSearch() {
  sheet(`<label class="search big-search">${ic('search')}<input id="srIn" type="search" value="${esc(Q.q)}" placeholder="Nome, telefono, gita, data o ricevuta" aria-label="Cerca in tutto il gestionale" autocomplete="off" enterkeyhint="search"></label>
    <div id="srOut" aria-live="polite">${results()}</div>`, { title: 'Cerca' });
  const inp = document.getElementById('srIn');
  inp.focus(); inp.select();
  inp.addEventListener('input', () => { Q.q = inp.value; receipts(); draw(); });
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { const a = document.querySelector('#srOut a, #srOut button'); if (a) a.click(); } });
  document.getElementById('srOut').addEventListener('click', e => { const b = e.target.closest('[data-sr="rcp"]'); if (b) openReceipt(b.dataset.id); });
  /* i clienti e i noleggi si caricano la prima volta che si cerca */
  if (!CLI) ensureClienti().then(list => { CLI = list; draw(); }).catch(() => {});
  if (!L.ren && !L.loading) loadLavori(null).then(draw).catch(() => {});
}
