/* CONTABILITÀ NICOLA / RAFFAELE: tutti i movimenti registrati da un operatore, come nella versione web.
   I conti li fa lo stesso modulo della versione web (DG2OperatorLedger), quindi i numeri sono identici;
   anche i PDF sono gli stessi (DG2Pdf, logo ufficiale DELGROSSO). Nessun pagamento viene creato o modificato qui. */
import { S } from '../data.js';
import { auth, get } from '../api.js';
import { esc, eur, fold, titleCase, plural, dateShort } from '../util.js';
import { ic, empty, toast } from '../ui.js';
import { ACC, loadAcc, qYear, yearBar, yearOfPay, pickYear } from '../conti.js';
import { ledgerLib, pdfLib, csv } from '../legacy.js';

const V = { who: '', trip: '', q: '', more: 0, model: null, at: 0, err: '', busy: false, names: null };
const PAGE = 120;
const c2e = c => eur((Number(c) || 0) / 100);
const n = x => String(x ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
const cashMethod = p => /^(contanti|contante|cash|denaro contante)$/.test(n(p.metodo_pagamento || p.metodo));
const refund = p => /rimborso/i.test(String(p.tipo || ''));
const cents = x => { const v = Number(x); return Number.isFinite(v) ? Math.round(v * 100) : null; };
const meWho = () => { const u = n(auth.me && (auth.me.username || auth.me.nome)); return u === 'raffaele' ? 'raffaele' : 'nicola'; };

/* noleggi: registro separato, stesse regole della versione web */
function rentals(A, ops) {
  const byId = new Map(ops.filter(x => x.attivo !== false).map(o => [String(o.user_id), n(o.username || o.nome)]));
  const names = new Map((V.names || []).map(r => [String(r.id), r]));
  const out = { nicola: { net: 0, cash: 0, items: [] }, raffaele: { net: 0, cash: 0, items: [] }, nonAttribuiti: { net: 0, cash: 0, items: [] } };
  const seen = new Set();
  for (const p of A.rent) {
    if (String(p.data_pagamento || p.created_at || '').slice(0, 4) !== qYear()) continue;
    if (seen.has(String(p.id))) continue; seen.add(String(p.id));
    const a = cents(p.importo); if (a === null) continue;
    const id = String(p.incassato_da_user_id || ''), w0 = id ? (byId.get(id) || '') : n(p.incassato_da), who = w0 === 'nicola' || w0 === 'raffaele' ? w0 : 'nonAttribuiti';
    const amount = refund(p) ? -Math.abs(a) : a, r = names.get(String(p.noleggio_id));
    out[who].net += amount; if (cashMethod(p)) out[who].cash += amount;
    out[who].items.push({ amount, date: p.data_pagamento || '', method: p.metodo || 'Non indicato', kind: p.tipo || 'Pagamento', rental: (r && (r.referente || r.azienda)) || 'Noleggio' });
  }
  return out;
}

async function build(ctx, force = false) {
  if (V.busy) return;
  V.busy = true; V.err = '';
  try {
    if (force || !ACC.data) await loadAcc(null, true);
    if (ACC.error) throw new Error(ACC.error);
    const [L] = await Promise.all([ledgerLib(), V.names ? null : get('noleggi_bus', { select: 'id,referente,azienda', limit: '5000' }).then(r => { V.names = r || []; }).catch(() => { V.names = []; })]);
    const A = ACC.data, ops = auth.all.length ? auth.all : auth.operators;
    const model = L.build({ trips: A.trips, bookings: S.bookings, payments: A.pays.filter(p => yearOfPay(p) === qYear()), operators: ops, transfers: A.tr.filter(t => String(t.data_trasferimento || t.created_at || '').slice(0, 4) === qYear()) });
    V.year = qYear(); V.model = { ...model, rentals: rentals(A, ops) }; V.at = Date.now();
  } catch (e) { V.err = e.message; }
  V.busy = false; if (ctx) ctx.render();
}

function stat(label, value, sub) { return `<div class="ct-stat"><small>${esc(label)}</small><b>${value}</b>${sub ? `<span>${esc(sub)}</span>` : ''}</div>`; }

export function render(params, ctx) {
  if (params && params.chi && V.hash !== location.hash) { V.hash = location.hash; if (['nicola', 'raffaele'].includes(params.chi)) { V.who = params.chi; V.trip = ''; V.q = ''; V.more = 0; } }
  if (!V.who) V.who = meWho();
  const title = V.who === 'nicola' ? 'Nicola' : 'Raffaele';
  const head = `<a class="back-menu" href="#/soldi?tab=conti">${ic('back')} Soldi</a>
    <header class="page-head"><div><h1>Contabilità ${title}</h1><p>I movimenti registrati da ${title}, anno per anno, con PDF e CSV</p></div>
    <div class="seg" role="group" aria-label="Operatore"><button class="${V.who === 'nicola' ? 'on' : ''}" aria-pressed="${V.who === 'nicola'}" data-act="ctWho" data-v="nicola">Nicola</button><button class="${V.who === 'raffaele' ? 'on' : ''}" aria-pressed="${V.who === 'raffaele'}" data-act="ctWho" data-v="raffaele">Raffaele</button></div></header>`;
  if (V.err) return `<div class="page conta">${head}${empty('Contabilità non disponibile', V.err)}<button class="btn ghost" data-act="ctReload">${ic('refresh')} Riprova</button></div>`;
  if (V.model && V.year !== qYear()) V.model = null;
  if (!V.model || Date.now() - V.at > 60000) { build(ctx, !!V.model); if (!V.model) return `<div class="page conta">${head}<div class="boot inline"><p>Carico la contabilità</p></div></div>`; }
  const prof = V.model.profiles[V.who], rent = V.model.rentals[V.who];
  const q = fold(V.q.trim());
  const movs = prof.movements.filter(x => (!V.trip || x.rootTripId === V.trip) && (!q || fold([x.client, x.trip, x.receipt, x.booking, x.method].join(' ')).includes(q)));
  const shown = movs.slice(0, PAGE + V.more);
  const inHand = prof.cash + rent.cash + prof.transferredIn - prof.transferredOut;
  return `<div class="page conta">${head}${yearBar()}
    <p class="muted small">Solo il ${qYear()}: ogni 1° gennaio si riparte da zero. Gli incassi contano per data della gita, le consegne di contanti e i noleggi per il giorno in cui sono avvenuti.</p>
    <div class="ct-actions"><button class="btn ghost" data-act="ctPdf">${ic('doc')} PDF contabilità ${title}</button><button class="btn ghost" data-act="ctCsv">${ic('down')} CSV</button><button class="btn ghost" data-act="ctReload">${ic('refresh')} Aggiorna</button></div>
    <section class="ct-stats">
      ${stat('Gite, netto', c2e(prof.net), 'Incassi meno rimborsi')}
      ${stat('Gite, contanti', c2e(prof.cash), 'Senza POS e bonifici')}
      ${stat('Gite, POS e bonifici', c2e(prof.electronic), prof.unknown ? 'Metodo da verificare: ' + c2e(prof.unknown) : '')}
      ${stat('Noleggi, netto', c2e(rent.net), 'Registro noleggi')}
      ${stat('Trasferimenti ricevuti', c2e(prof.transferredIn), 'Contanti avuti')}
      ${stat('Trasferimenti consegnati', c2e(prof.transferredOut), 'Contanti dati')}
    </section>
    <section class="card ct-hand"><h3>Quadratura contanti ${qYear()}</h3>
      <p>Contanti gite ${c2e(prof.cash)} + contanti noleggi ${c2e(rent.cash)} + ricevuti ${c2e(prof.transferredIn)} − consegnati ${c2e(prof.transferredOut)} = <b>${c2e(inHand)}</b></p>
      <p class="muted small">I contanti davvero in cassa possono essere diversi per spese, prelievi o chiusure: per quelli conta la chiusura della sera in Soldi.</p></section>
    <section class="card"><h3>Movimenti: incassi, acconti, saldi e rimborsi</h3>
      <div class="ct-filters"><label class="field">Viaggio<select data-input="ctTrip"><option value="">Tutti i viaggi</option>${prof.trips.map(g => `<option value="${esc(g.id)}" ${g.id === V.trip ? 'selected' : ''}>${esc(titleCase(g.trip && g.trip.titolo || 'Viaggio'))}, ${esc(g.trip && g.trip.data_partenza ? dateShort(g.trip.data_partenza) : '')}</option>`).join('')}</select></label>
        <label class="search">${ic('search')}<input type="search" data-input="ctQ" value="${esc(V.q)}" placeholder="Cliente, ricevuta" aria-label="Cerca cliente o ricevuta"></label></div>
      ${shown.length ? `<ul class="ct-movs">${shown.map(m => `<li><span class="ct-d">${esc(m.date.split('-').reverse().join('/'))}</span><span class="ct-who"><b>${esc(titleCase(m.client))}</b><small>${esc(titleCase(m.trip))}${m.bus > 1 ? ', bus ' + m.bus : ''}${m.receipt ? ', ricevuta ' + esc(m.receipt) : ''}</small></span><span class="ct-met">${esc(titleCase(m.method))}</span><span class="ct-amt ${m.amount < 0 ? 'neg' : ''}"><b>${m.amount < 0 ? '− ' : ''}${c2e(Math.abs(m.amount))}</b><small>${m.refund ? 'Rimborso' : 'Incasso'}</small></span></li>`).join('')}</ul>` : '<p class="muted">Nessun movimento con questo filtro.</p>'}
      ${movs.length > shown.length ? `<button class="btn ghost" data-act="ctMore">Mostra altri ${Math.min(PAGE, movs.length - shown.length)}</button>` : ''}
      <p class="muted small">${plural(movs.length, 'movimento', 'movimenti')} nel filtro. I totali in alto contano tutti i movimenti di ${title} nel ${qYear()}.</p></section>
    <section class="card"><h3>Riepilogo per viaggio</h3>
      ${prof.trips.length ? `<table class="tbl ct-trips"><thead><tr><th>Viaggio</th><th>Netto</th><th>Contanti</th><th>POS e bonifici</th><th></th></tr></thead><tbody>${prof.trips.map(g => `<tr><td><b>${esc(titleCase(g.trip && g.trip.titolo || 'Viaggio'))}</b><small>${esc(g.trip && g.trip.data_partenza ? dateShort(g.trip.data_partenza) : '')}, ${plural(g.movements.length, 'movimento', 'movimenti')}</small></td><td>${c2e(g.net)}</td><td>${c2e(g.cash)}</td><td>${c2e(g.electronic)}</td><td><button class="btn ghost small" data-act="ctPdfTrip" data-id="${esc(g.id)}">PDF</button></td></tr>`).join('')}</tbody></table>` : '<p class="muted">Nessun viaggio.</p>'}</section>
    <section class="card"><h3>Noleggi</h3>
      ${rent.items.length ? `<ul class="ct-movs">${rent.items.slice().sort((a, b) => String(b.date).localeCompare(String(a.date))).map(m => `<li><span class="ct-d">${esc(String(m.date).slice(0, 10).split('-').reverse().join('/'))}</span><span class="ct-who"><b>${esc(titleCase(m.rental))}</b><small>${esc(m.kind)}</small></span><span class="ct-met">${esc(titleCase(m.method))}</span><span class="ct-amt ${m.amount < 0 ? 'neg' : ''}"><b>${c2e(m.amount)}</b></span></li>`).join('')}</ul>` : '<p class="muted">Nessun incasso di noleggio.</p>'}</section>
    ${V.model.issues && V.model.issues.length ? `<details class="card quiet"><summary>${plural(V.model.issues.length, 'controllo da fare', 'controlli da fare')}</summary><ul class="small">${V.model.issues.slice(0, 30).map(i => `<li>${esc(i)}</li>`).join('')}</ul></details>` : ''}
  </div>`;
}
export const title = 'Contabilità';

async function pdf(el, trip = '') {
  try {
    el.disabled = true;
    const P = await pdfLib(); if (!P || !P.saveOperatorPdf) throw new Error('Generatore PDF non disponibile.');
    const prof = V.model.profiles[V.who];
    const file = P.saveOperatorPdf({ ...prof, name: prof.name + ' ' + qYear(), rentals: trip ? null : V.model.rentals[V.who] }, trip);
    toast('PDF pronto: ' + file);
  } catch (e) { toast(e.message, true); }
  el.disabled = false;
}
export const actions = {
  qAnno(el, ctx) { pickYear(el.dataset.v); V.trip = ''; V.more = 0; ctx.render(); },
  ctWho(el, ctx) { ctx.go('#/contabilita?chi=' + el.dataset.v); },
  ctReload(el, ctx) { V.model = null; V.err = ''; build(ctx, true); ctx.render(); },
  ctMore(el, ctx) { V.more += PAGE; ctx.render(); },
  ctPdf(el) { return pdf(el); },
  ctPdfTrip(el) { return pdf(el, el.dataset.id); },
  ctCsv() {
    const p = V.model.profiles[V.who];
    csv([['Data', 'Operatore', 'Cliente', 'Viaggio', 'BUS', 'Ricevuta', 'Metodo', 'Tipo', 'Importo EUR'], ...p.movements.map(x => [x.date, V.who, x.client, x.trip, x.bus, x.receipt, x.method, x.refund ? 'Rimborso' : 'Incasso', (x.amount / 100).toFixed(2)])], 'DELGROSSO_CONTABILITA_' + V.who.toUpperCase() + '_' + qYear());
  }
};
export const inputs = {
  ctTrip(el, ctx) { V.trip = el.value; V.more = 0; ctx.render(); },
  ctQ(el, ctx) { V.q = el.value; V.more = 0; ctx.render(); }
};
