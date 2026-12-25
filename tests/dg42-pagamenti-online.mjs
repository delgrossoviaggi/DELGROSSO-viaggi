// DG42 — Pagamenti online (PayPal, carta, Apple Pay, Google Pay): prova offline della funzione dg-paypal,
// del codice del sito e delle regole del database. PayPal e il database sono simulati.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const sql = read('supabase/patches/paypal_online_20261223.sql');
const site = read('js/pagamento-online.js');
const fnSrc = read('supabase/functions/dg-paypal/index.ts');
new vm.Script(site, { filename: 'js/pagamento-online.js' });
new vm.Script(read('js/prenota.js'), { filename: 'js/prenota.js' });
new vm.Script(read('js/ricevuta.js'), { filename: 'js/ricevuta.js' });

// Database: funzioni solo per il servizio, pagamento fuori dalle casse degli operatori.
for (const f of ['dg_paypal_prepare', 'dg_paypal_order_new', 'dg_paypal_claim', 'dg_paypal_complete', 'dg_paypal_fail', 'dg_paypal_open_orders']) assert.ok(sql.includes(f), f + ' mancante');
assert.ok(/revoke all on function public\.%s from public, anon, authenticated/.test(sql), 'Le funzioni PayPal non devono essere chiamabili dal browser');
assert.ok(sql.includes("'PayPal','PayPal',dt") && sql.includes("null,'PayPal (online)'"), 'Il pagamento online va registrato come PayPal, senza operatore');
assert.ok(sql.includes('b.confirmation_token<>coalesce(p_token,\'\')'), 'Serve il codice segreto della prenotazione');
assert.ok(sql.includes('enable row level security'), 'paypal_ordini deve avere RLS');

const cred = read('supabase/patches/paypal_credenziali_20261223.sql');
assert.ok(cred.includes("revoke all on function public.dg_paypal_credentials() from public, anon, authenticated") && cred.includes('grant execute on function public.dg_paypal_credentials() to service_role'), 'La chiave segreta la legge solo la funzione dg-paypal');
assert.ok(cred.includes('vault.create_secret') && cred.includes("has_permission('admin','write')"), 'Chiave nel Vault e salvataggio solo per l\'amministratore');
assert.ok(!/decrypted_secret/.test(cred.split('create or replace function public.dg_paypal_config_status')[1].split('$$;')[0]), 'Lo stato per il gestionale non deve mai restituire la chiave');

const ob = read('supabase/patches/paypal_obbligatorio_20261223.sql');
assert.ok(ob.includes("cron.schedule('dg-paypal-scadenze'") && ob.includes("b.request_id is not null and b.created_at >= c.obbligatorio_dal"), 'Annullo automatico solo per le prenotazioni dal sito dopo l\'attivazione');
assert.ok(ob.includes("coalesce(b.stato,'') in ('In attesa acconto','In attesa di pagamento online')") && ob.includes('not exists(select 1 from public.pagamenti p where p.prenotazione_id=b.id)'), 'Non si annulla chi ha pagato o è stato confermato a mano');
assert.ok(read('js/prenota.js').includes('function doneOnline(') && read('js/prenota.js').includes('if(obbl()){doneOnline(result,t,seats);return}'), 'Con il pagamento obbligatorio la conferma arriva solo dopo il pagamento');

// Sito: nessun segreto, importo non scelto dal browser.
assert.ok(!/secret/i.test(site.replace(/segret/gi, '')), 'Il sito non deve contenere segreti PayPal');
assert.ok(!/importo\s*:/.test(site.match(/call\('create'[^)]*\)/)[0]), 'Il browser non deve mandare l\'importo');
assert.ok(read('prenota.html').includes('js/pagamento-online.js'), 'Script di pagamento non caricato');

// Funzione dg-paypal con PayPal e database simulati.
const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_SERVICE_ROLE_KEY: 'svc', PAYPAL_CLIENT_ID: 'CID', PAYPAL_CLIENT_SECRET: 'SEC', PAYPAL_ENV: 'sandbox' };
globalThis.Deno = { env: { get: k => env[k] }, serve() {} };
const B = '9a9a9a9a-0000-4000-8000-000000000001';
const db = { booking: { id: B, token: 'tok', due: 110, stato: 'Confermata' }, orders: new Map(), pays: [] };
const rpcs = {
  dg_paypal_prepare: a => a.p_booking === B && a.p_token === db.booking.token ? (db.booking.due > 0 ? { ok: true, importo: db.booking.due, descrizione: 'Roma' } : { ok: false, motivo: 'GIA_PAGATA' }) : { ok: false, motivo: 'PRENOTAZIONE_NON_TROVATA' },
  dg_paypal_order_new: a => { db.orders.set(a.p_order_id, { stato: 'CREATO', importo: a.p_importo }); return { ok: true }; },
  dg_paypal_claim: a => { const o = db.orders.get(a.p_order_id); if (!o || (a.p_token !== null && a.p_token !== db.booking.token)) return { ok: false, motivo: 'ORDINE_NON_TROVATO' }; if (o.stato === 'PAGATO') return { ok: true, gia: true, importo: o.importo }; o.stato = 'IN_CATTURA'; return { ok: true }; },
  dg_paypal_complete: a => { const o = db.orders.get(a.p_order_id); if (o.stato === 'PAGATO') return { ok: true, gia: true, importo: o.importo }; if (a.p_stato !== 'COMPLETED') return { ok: false, motivo: 'IN_ATTESA' }; o.stato = 'PAGATO'; db.booking.due = 0; db.pays.push(a); return { ok: true, importo: a.p_importo, ricevuta: 'DG-RIC-1' }; },
  dg_paypal_fail: a => { const o = db.orders.get(a.p_order_id); o.stato = a.p_stato; o.errore = a.p_errore; return { ok: true }; },
  dg_paypal_open_orders: () => [],
  dg_paypal_credentials: () => ({ client_id: '', secret: '', obbligatorio: true, minuti: 20 }),
};
const pp = new Map(); let declineNext = false, refuseNext = '', n = 0;
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const body = init.body && String(init.body).startsWith('{') ? JSON.parse(init.body) : {};
  const R = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
  if (url.startsWith('https://sb.test/rest/v1/rpc/')) { assert.equal(init.headers.Authorization, 'Bearer svc'); return R(rpcs[url.split('/').pop()](body)); }
  if (url.endsWith('/v1/oauth2/token')) return R({ access_token: 'AT', expires_in: 3600 });
  assert.ok(url.startsWith('https://api-m.sandbox.paypal.com/'), 'Ambiente sandbox: ' + url);
  if (url.endsWith('/v2/checkout/orders')) { const id = 'ORD' + String(++n).padStart(10, '0'); pp.set(id, { status: 'APPROVED', amount: body.purchase_units[0].amount }); return R({ id }, 201); }
  const m = url.match(/orders\/([A-Z0-9]+)(\/capture)?$/), o = pp.get(m[1]);
  const full = () => ({ id: m[1], status: o.status, payment_source: { card: {} }, purchase_units: [{ payments: { captures: o.status === 'COMPLETED' ? [{ id: 'CAP', status: 'COMPLETED', amount: o.amount }] : [] } }] });
  if (m[2]) { if (refuseNext) { const issue = refuseNext; refuseNext = ''; o.status = 'CREATED'; return R({ debug_id: 'dbg123', details: [{ issue }] }, 422); } if (declineNext) { declineNext = false; return R({ details: [{ issue: 'INSTRUMENT_DECLINED' }] }, 422); } o.status = 'COMPLETED'; return R(full(), 201); }
  return R(full());
};
const { handle } = await import('../supabase/functions/dg-paypal/index.ts');
const call = async b => { const r = await handle(new Request('https://x/', { method: 'POST', body: JSON.stringify(b) })); return [r.status, await r.json()]; };

let [s, d] = await call({ action: 'config', bookingId: B, token: 'tok' });
assert.ok(d.enabled && d.payable && d.importo === 110 && d.clientId === 'CID' && d.obbligatorio === true && d.minuti === 20 && !JSON.stringify(d).includes('SEC'), 'config');
[s, d] = await call({ action: 'create', bookingId: B, token: 'sbagliato' });
assert.equal(s, 409, 'token sbagliato');
[s, d] = await call({ action: 'create', bookingId: B, token: 'tok', importo: 1 });
assert.ok(d.success && pp.get(d.orderId).amount.value === '110.00', 'importo deciso dal server');
const id = d.orderId; declineNext = true;
[s, d] = await call({ action: 'capture', bookingId: B, token: 'tok', orderId: id });
assert.ok(!d.success && d.retry, 'carta rifiutata: si riprova');

// Rifiuto di PayPal: messaggio chiaro, niente pagamento registrato, metodo e codice per l'assistenza salvati.
const rif = async (issue, source) => { const o = (await call({ action: 'create', bookingId: B, token: 'tok', source }))[1].orderId; refuseNext = issue; const r = (await call({ action: 'capture', bookingId: B, token: 'tok', orderId: o, source }))[1]; return [r, db.orders.get(o)]; };
let [rf, ro] = await rif('TRANSACTION_REFUSED', 'card');
assert.ok(!rf.success && /PayPal ha rifiutato/.test(rf.error) && ro.stato === 'CREATO' && ro.errore === 'TRANSACTION_REFUSED / ordine CREATED / metodo card / debug dbg123' && db.pays.length === 0, 'rifiuto di PayPal');
[rf, ro] = await rif('PAYEE_ACCOUNT_RESTRICTED', '<x>');
assert.ok(/problema tecnico/.test(rf.error) && ro.errore.includes('metodo ?'), 'conto PayPal con restrizioni');
[s, d] = await call({ action: 'report', bookingId: B, token: 'tok', source: 'card', dettaglio: '<b>x</b>' });
assert.ok(d.success, 'errore del browser segnalato');
[s, d] = await call({ action: 'report', bookingId: B, token: 'sbagliato', source: 'card' });
assert.equal(s, 404, 'segnalazione solo con il codice della prenotazione');

[s, d] = await call({ action: 'capture', bookingId: B, token: 'tok', orderId: id });
assert.ok(d.success && d.importo === 110 && d.fonte === 'card', 'pagamento registrato');
[s, d] = await call({ action: 'capture', bookingId: B, token: 'tok', orderId: id });
assert.ok(d.success && d.gia && db.pays.length === 1, 'nessun doppio pagamento');
[s, d] = await call({ action: 'create', bookingId: B, token: 'tok' });
assert.equal(s, 409, 'prenotazione già pagata');
[s, d] = await call({ action: 'sync' });
assert.equal(s, 403, 'controllo riservato agli operatori');
[s, d] = await call({ action: 'capture', bookingId: B, token: 'tok', orderId: 'x;y' });
assert.equal(s, 400, 'ordine non valido');
// Sito: Apple Pay e Google Pay spenti (nemmeno chiesti a PayPal), PayPal e carta presenti; pagamento con carta fino in fondo.
{
  db.booking.due = 20; db.pays.length = 0;
  const caricati = [], bottoni = {}, nodi = {};
  const nodo = () => ({ hidden: true, textContent: '', className: '', set innerHTML(v) { this.h = v; }, get innerHTML() { return this.h; } });
  const el = { ...nodo(), innerHTML: '', querySelector: q => (nodi[q] ||= nodo()) };
  const win = { ApplePaySession: { canMakePayments: () => true }, paypal: { FUNDING: { PAYPAL: 'paypal', CARD: 'card' }, Buttons: c => { bottoni[c.fundingSource] = c; return { isEligible: () => true, render: async () => {} }; }, Applepay: () => { throw new Error('Apple Pay non va chiamato'); }, Googlepay: () => { throw new Error('Google Pay non va chiamato'); } } };
  const inviati = [];
  const ctx = vm.createContext({ window: win, console: { ...console, error() {}, warn: (...a) => { throw new Error('avviso inatteso ' + a.join(' ')); } }, Intl, ApplePaySession: win.ApplePaySession,
    document: { createElement: () => ({ setAttribute() {} }), head: { appendChild: x => { caricati.push(x.src); x.onload(); } } },
    fetch: async (u, i) => { inviati.push(JSON.parse(i.body)); return handle(new Request('https://x/', i)); } });
  vm.runInContext(site, ctx);
  let pagato = null;
  const m = await win.DGPagaOnline.mount(el, { bookingId: B, token: 'tok', obbligatorio: true, onPaid: x => { pagato = x; } });
  assert.ok(m.ok && caricati.length === 1 && caricati[0].includes('components=buttons&'), 'si carica solo PayPal con i pulsanti');
  assert.ok(bottoni.paypal && bottoni.card && !/Apple Pay|Google Pay/.test(el.innerHTML), 'restano PayPal e carta');
  const oid = await bottoni.card.createOrder();
  assert.equal(inviati.at(-1).source, 'card', 'metodo salvato alla creazione');
  refuseNext = 'TRANSACTION_REFUSED';
  await bottoni.card.onApprove({ orderID: oid }, {});
  assert.ok(/PayPal ha rifiutato/.test(nodi['#dgPayMsg'].textContent) && !pagato, 'il cliente vede il motivo e la prenotazione non risulta pagata');
  bottoni.card.onError(new Error('finestra chiusa'));
  assert.ok(inviati.some(x => x.action === 'report' && x.orderId === oid), 'errore della finestra segnalato');
  const o2 = await bottoni.card.createOrder();
  await bottoni.card.onApprove({ orderID: o2 }, {});
  assert.ok(pagato && pagato.importo === 20 && db.pays.length === 1, 'secondo tentativo pagato e registrato una volta');
}
env.PAYPAL_CLIENT_SECRET = '';
assert.ok(fnSrc.includes('enabled: false'), 'Senza credenziali il pagamento online resta spento');

console.log('DG42 pagamenti online (PayPal e carta; Apple Pay e Google Pay spenti): PASS');
