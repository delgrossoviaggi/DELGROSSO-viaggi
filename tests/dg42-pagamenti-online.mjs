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
const pp = new Map(); let senzaLink = false, rifiutaBanca = false, declineNext = false, refuseNext = '', auth3ds = null, ultimoOrdine = null, n = 0;
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const body = init.body && String(init.body).startsWith('{') ? JSON.parse(init.body) : {};
  const R = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
  if (url.startsWith('https://sb.test/rest/v1/rpc/')) { assert.equal(init.headers.Authorization, 'Bearer svc'); return R(rpcs[url.split('/').pop()](body)); }
  if (url.endsWith('/v1/oauth2/token')) return R({ access_token: 'AT', expires_in: 3600 });
  assert.ok(url.startsWith('https://api-m.sandbox.paypal.com/'), 'Ambiente sandbox: ' + url);
  if (url.endsWith('/v2/checkout/orders')) { ultimoOrdine = body; const id = 'ORD' + String(++n).padStart(10, '0'); const pag = body.payment_source?.paypal; pp.set(id, { status: pag ? 'PAYER_ACTION_REQUIRED' : 'APPROVED', amount: body.purchase_units[0].amount }); return R({ id, links: pag && !senzaLink ? [{ rel: 'payer-action', href: 'https://www.paypal.com/checkoutnow?token=' + id }] : [] }, 201); }
  const m = url.match(/orders\/([A-Z0-9]+)(\/capture)?$/), o = pp.get(m[1]);
  const full = () => ({ id: m[1], status: o.status, payment_source: { card: auth3ds ? { authentication_result: auth3ds } : {} }, purchase_units: [{ payments: { captures: o.status === 'COMPLETED' ? [{ id: 'CAP', status: rifiutaBanca ? 'DECLINED' : 'COMPLETED', amount: o.amount, ...(rifiutaBanca ? { processor_response: { response_code: '5650' } } : {}) }] : [] } }] });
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

{
  // Carta rifiutata dalla banca: nessun pagamento, codice salvato, si può riprovare
  const o = (await call({ action: 'create', bookingId: B, token: 'tok', source: 'card', carta: true }))[1].orderId; rifiutaBanca = true;
  const r = (await call({ action: 'capture', bookingId: B, token: 'tok', orderId: o, source: 'card' }))[1]; rifiutaBanca = false;
  assert.ok(!r.success && r.retry && /carta è stata rifiutata/.test(r.error) && !db.pays.length && db.orders.get(o).stato === 'RIFIUTATO' && db.orders.get(o).errore.includes('banca 5650'), 'carta rifiutata: codice salvato ' + JSON.stringify([r, db.orders.get(o), db.pays]));
}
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
// Sito: Apple Pay, carta (primo pulsante PayPal) e PayPal; un wallet rifiutato si nasconde e la carta porta a termine il pagamento.
{
  const prova = async (apOk, sdkErrori, modulo, pagina) => {
    const campi = [], cfs = { valido: true, guasto: false };
    db.booking.due = 20; db.pays.length = 0;
    const caricati = [], bottoni = {}, nodi = {}, inviati = [], ord = [], disegnati = []; let sessione, clic, stato, confermati = 0;
    const nodo = () => ({ hidden: true, on: {}, attr: {}, addEventListener(k, f) { this.on[k] = f; }, setAttribute(k, v) { this.attr[k] = v; }, textContent: '', className: '', appendChild() {}, firstChild: { addEventListener: (_, f) => { clic = f; } }, set innerHTML(v) { this.h = v; }, get innerHTML() { return this.h; } });
    const el = { ...nodo(), innerHTML: '', querySelector: q => (nodi[q] ||= nodo()) };
    class AP { constructor() { sessione = this; } static canMakePayments() { return true; } begin() {} abort() {} completePayment(x) { stato = x; } completeMerchantValidation() {} completePaymentMethodSelection() {} }
    AP.STATUS_SUCCESS = 0; AP.STATUS_FAILURE = 1;
    const win = { ApplePaySession: AP, paypal: { FUNDING: { PAYPAL: 'paypal', CARD: 'card' }, Buttons: c => { ord.push(c.fundingSource); bottoni[c.fundingSource] = c; return { isEligible: () => true, render: async () => { disegnati.push(c.fundingSource); } }; },
      CardFields: modulo && (c => { const f = () => ({ render: async q => { campi.push(q); } }); return { isEligible: () => true, NumberField: f, ExpiryField: f, CVVField: f, NameField: f, getState: async () => ({ isFormValid: cfs.valido }), submit: async () => { if (cfs.guasto) throw new Error('rete'); const id = await c.createOrder(); await c.onApprove({ orderID: id }); } }; }),
      Applepay: () => ({ config: async () => ({ isEligible: apOk, countryCode: 'IT', merchantCapabilities: [], supportedNetworks: [] }), confirmOrder: async () => { confermati++; } }), Googlepay: () => ({ config: async () => ({ isEligible: false }) }) } };
    const ctx = vm.createContext({ window: win, setTimeout: (f, ms) => { if (ms < 8000) f(); }, clearTimeout() {}, console: { ...console, error() {}, warn() {} }, Intl, ApplePaySession: AP,
      document: { createElement: () => ({ setAttribute() {} }), head: { appendChild: x => { caricati.push(x.src); const ko = sdkErrori-- > 0; queueMicrotask(() => ko ? x.onerror() : x.onload()); } } },
      fetch: async (u, i) => { inviati.push(JSON.parse(i.body)); return handle(new Request('https://x/', i)); } });
    assert.ok(site.includes('const CARTA_PAGINA = true;'), 'carta sulla pagina PayPal attiva');
    win.location = { assign: u => { inviati.push({ vaiA: u }); } }; win.addEventListener = () => {};
    const conf = (a, b) => site.replace(/const CARTA_PAGINA = \w+;/, `const CARTA_PAGINA = ${a};`).replace(/const CARTA_SUL_SITO = \w+;/, `const CARTA_SUL_SITO = ${b};`);
    vm.runInContext(pagina === 'sito' ? conf(true, true) : pagina ? conf(true, false) : conf(false, true), ctx);
    const st = { pagato: null };
    const m = await win.DGPagaOnline.mount(el, { bookingId: B, token: 'tok', obbligatorio: true, onPaid: x => { st.pagato = x; } });
    await new Promise(r => setTimeout(r, 20));
    return { campi, cf: cfs, disegnati, m, st, caricati, bottoni, nodi, inviati, ord, el, get sessione() { return sessione; }, clic: () => clic(), stato: () => stato, confermati: () => confermati };
  };
  let p = await prova(true, 1);
  assert.ok(p.m.ok && p.caricati[0] === p.caricati[1] && p.caricati[0].includes('components=buttons,applepay,googlepay'), 'secondo tentativo se PayPal non si carica');
  assert.deepEqual(p.ord, ['card', 'paypal'], 'carta prima di PayPal');
  assert.ok(p.el.innerHTML.indexOf('id="dgApple"') < p.el.innerHTML.indexOf('id="dgPayPal"') && p.el.innerHTML.indexOf('id="dgPayPal"') < p.el.innerHTML.indexOf('id="dgCard"'), 'ordine dei pulsanti');
  assert.equal(p.nodi['#dgApple'].hidden, false, 'Apple Pay visibile se PayPal lo dichiara attivo');
  assert.ok(/Come pagare con la carta/.test(p.el.innerHTML) && p.nodi['#dgCard'].hidden === false && !p.disegnati.includes('card'), 'la carta parte dalla guida');
  p.nodi['#dgCardOpen'].on.click();
  assert.ok(p.nodi['#dgCardGuida'].hidden === false && p.nodi['#dgCardOpen'].attr['aria-expanded'] === 'true' && p.disegnati.filter(x => x === 'card').length === 1, 'al tocco: guida e pulsante PayPal');
  p.nodi['#dgCardOpen'].on.click(); p.nodi['#dgCardOpen'].on.click();
  assert.equal(p.disegnati.filter(x => x === 'card').length, 1, 'pulsante disegnato una volta sola');
  refuseNext = 'TRANSACTION_REFUSED';
  p.clic(); await p.sessione.onpaymentauthorized({ payment: { token: {}, billingContact: {} } });
  assert.ok(p.stato() === 1 && p.nodi['#dgApple'].hidden && /Paga con la carta/.test(p.nodi['#dgPayMsg'].textContent) && !p.st.pagato && !db.pays.length, 'Apple Pay rifiutato: si nasconde, niente pagamento');
  let o = await p.bottoni.card.createOrder(); await p.bottoni.card.onApprove({ orderID: o }, {});
  assert.ok(p.st.pagato && p.st.pagato.importo === 20 && db.pays.length === 1, 'poi la carta paga una volta sola');
  p = await prova(true, 0);
  p.clic(); await p.sessione.onpaymentauthorized({ payment: { token: {}, billingContact: {} } });
  assert.ok(p.stato() === 0 && p.confermati() === 1 && p.st.pagato && db.pays.length === 1 && p.inviati.some(x => x.action === 'capture' && x.source === 'applepay'), 'Apple Pay riuscito e registrato');
  // Carta scritta sulla pagina: 4 campi, verifica della banca chiesta a PayPal, un solo pagamento anche con due tocchi.
  p = await prova(false, 0, true);
  assert.ok(p.caricati[0].includes('card-fields') && p.nodi['#dgModulo'].hidden === false && /Numero della carta/.test(p.nodi['#dgModulo'].innerHTML) && !p.ord.includes('card'), 'modulo sulla pagina, niente finestra PayPal');
  assert.deepEqual(p.campi.sort(), ['#dgCvv', '#dgNome', '#dgNumero', '#dgScadenza'], 'quattro campi');
  const vai = p.nodi['#dgCardVai'].on.click;
  p.cf.valido = false; await vai();
  assert.ok(/Controlla i dati/.test(p.nodi['#dgPayMsg'].textContent) && !p.inviati.some(x => x.action === 'create'), 'dati incompleti: nessun ordine');
  p.cf.valido = true;
  auth3ds = { liability_shift: 'NO', three_d_secure: { enrollment_status: 'Y', authentication_status: 'N' } };
  await vai();
  assert.ok(/banca non ha confermato/.test(p.nodi['#dgPayMsg'].textContent) && !db.pays.length && !p.st.pagato && p.nodi['#dgCardVai'].disabled === false, 'banca non conferma: niente incasso, si può riprovare');
  assert.equal(ultimoOrdine.payment_source.card.attributes.verification.method, 'SCA_ALWAYS', 'conferma della banca sempre richiesta');
  assert.ok(!ultimoOrdine.application_context, 'ordine carta senza finestra PayPal');
  auth3ds = { liability_shift: 'POSSIBLE', three_d_secure: { enrollment_status: 'Y', authentication_status: 'Y' } };
  const prima = p.inviati.filter(x => x.action === 'create').length;
  await Promise.all([vai(), vai()]);
  assert.ok(p.st.pagato && db.pays.length === 1 && p.inviati.filter(x => x.action === 'create').length === prima + 1, 'due tocchi, un solo pagamento');
  auth3ds = null;
  // Diario: i passaggi della carta arrivano alla funzione, senza dati della carta
  const diario = p.inviati.filter(x => x.action === 'report').map(x => x.evento);
  assert.ok(['pagina-aperta', 'carta-dati-incompleti', 'carta-inviata', 'carta-approvata'].every(x => diario.includes(x)), 'diario dei passaggi: ' + diario);
  p = await prova(false, 0, true); p.cf.guasto = true;
  await p.nodi['#dgCardVai'].on.click();
  assert.ok(/non riuscito/.test(p.nodi['#dgPayMsg'].textContent) && p.nodi['#dgCard'].hidden === false && p.ord.includes('card') && !db.pays.length, 'guasto del modulo: compare la strada di riserva');
  // Carta sulla pagina intera di PayPal: ordine per la pagina carta, si va su PayPal, al ritorno si incassa una volta sola.
  p = await prova(false, 0, true, true);
  assert.ok(/Paga .* con la carta/.test(p.nodi['#dgModulo'].innerHTML) && !p.campi.length && p.ord.includes('paypal') && !p.ord.includes('card'), 'un solo pulsante carta, più PayPal');
  await Promise.all([p.nodi['#dgCartaVai'].on.click(), p.nodi['#dgCartaVai'].on.click()]);
  let viaggi = p.inviati.filter(x => x.vaiA); const ordP = viaggi[0]?.vaiA.split('token=')[1];
  assert.ok(viaggi.length === 1 && viaggi[0].vaiA.startsWith('https://www.paypal.com/'), 'due tocchi, una sola partenza verso PayPal');
  const ec = ultimoOrdine.payment_source.paypal.experience_context;
  assert.ok(ec.landing_page === 'GUEST_CHECKOUT' && ec.return_url.endsWith('/paga.html?ritorno=1') && ec.cancel_url.endsWith('/paga.html?annullato=1') && !JSON.stringify(ec).includes('tok'), 'pagina carta, ritorno sul sito, nessun codice segreto a PayPal');
  let rit = (await call({ action: 'ritorno', orderId: ordP }))[1];
  assert.ok(!rit.success && rit.daPagare && !db.pays.length, 'tornato senza pagare: niente incasso');
  pp.get(ordP).status = 'APPROVED';
  rit = (await call({ action: 'ritorno', orderId: ordP }))[1];
  assert.ok(rit.success && rit.importo === 20 && db.pays.length === 1, 'approvato: si incassa');
  rit = (await call({ action: 'ritorno', orderId: ordP }))[1];
  assert.ok(rit.success && db.pays.length === 1, 'pagina ricaricata: nessun secondo incasso');
  assert.equal((await call({ action: 'ritorno', orderId: 'x;y' }))[0], 400, 'ordine non valido');
  // Carta sul nostro sito, con la pagina PayPal come riserva solo se qualcosa non va
  p = await prova(false, 0, true, 'sito');
  assert.ok(p.campi.length === 4 && !p.nodi['#dgCartaVai'], 'quattro campi sul sito, nessun secondo pulsante');
  p.cf.guasto = true; await p.nodi['#dgCardVai'].on.click();
  assert.ok(p.nodi['#dgCartaVai'] && p.nodi['#dgCard'].hidden === false, 'se il modulo non va compare la pagina PayPal');
  await p.nodi['#dgCartaVai'].on.click(); assert.equal(p.inviati.filter(x => x.vaiA).length, 1, 'e la riserva funziona');
  p = await prova(false, 0, false, 'sito');
  assert.ok(p.nodi['#dgCartaVai'] && p.nodi['#dgModulo'].hidden === false, 'senza campi: subito la pagina PayPal');
  senzaLink = true; p = await prova(false, 0, true, true); await p.nodi['#dgCartaVai'].on.click(); senzaLink = false;
  assert.ok(!p.inviati.some(x => x.vaiA) && p.campi.length === 4, 'PayPal senza link: compaiono i campi sulla pagina');
  p = await prova(false, 9, true, true);
  assert.ok(p.m.ok, 'PayPal non si carica: la carta resta disponibile');
  await p.nodi['#dgCartaVai'].on.click(); assert.equal(p.inviati.filter(x => x.vaiA).length, 1, 'e porta alla pagina PayPal');
  p = await prova(false, 0);
  assert.notEqual(p.nodi['#dgApple']?.hidden, false, 'Apple Pay nascosto se il conto non è abilitato');
  p.bottoni.card.onError(new Error('finestra chiusa'));
  assert.ok(p.inviati.some(x => x.action === 'report'), 'errore della finestra segnalato');
}
{
  // Ripresa del pagamento: il link si salva prima di pagare e si toglie a pagamento avvenuto o scaduto; avvisi subito e al pagamento
  const pren = readFileSync(new URL('../js/prenota.js', import.meta.url), 'utf8'), av = readFileSync(new URL('../supabase/functions/dg108-avvisi/index.ts', import.meta.url), 'utf8');
  const d = pren.slice(pren.indexOf('function doneOnline('));
  assert.ok(d.indexOf('rip.salva(pend)') > 0 && d.indexOf('rip.salva(pend)') < d.indexOf('notifyOperators(result);') && d.indexOf('notifyOperators(result);') < d.indexOf('const onPaid'), 'prenotazione ricordata e operatori avvisati prima del pagamento');
  assert.ok(d.includes("notifyOperators(result,'pagata')") && av.includes('action === "pagata"') && av.includes('DA PAGARE'), 'secondo avviso a pagamento avvenuto');
}
env.PAYPAL_CLIENT_SECRET = '';
assert.ok(fnSrc.includes('enabled: false'), 'Senza credenziali il pagamento online resta spento');

console.log('DG42 pagamenti online (carta, Apple Pay, Google Pay, PayPal): PASS');
