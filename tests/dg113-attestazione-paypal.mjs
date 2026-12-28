// DG113 — Attestazione PayPal «pagato / non pagato»: funzione dg-paypal e PDF del gestionale. PayPal e database simulati, dati inventati.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_SERVICE_ROLE_KEY: 'svc', PAYPAL_CLIENT_ID: 'CID', PAYPAL_CLIENT_SECRET: 'SEC', PAYPAL_ENV: 'sandbox' };
globalThis.Deno = { env: { get: k => env[k] }, serve: () => {} };
const B = '11111111-1111-4111-8111-111111111111', U = '22222222-2222-4222-8222-222222222222';
let rows = [], orders = {}, scritture = 0;
const R = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
globalThis.fetch = async (url, init = {}) => {
  url = String(url);
  if (url.endsWith('/auth/v1/user')) return init.headers.Authorization === 'Bearer OPER' ? R({ id: U }) : R({}, 401);
  if (url.includes('/rest/v1/operatori_gestionale')) return R([{ user_id: U }]);
  if (url.includes('/rest/v1/paypal_ordini')) { assert.ok(url.includes('prenotazione_id=eq.' + B)); return R(rows); }
  if (url.endsWith('/rpc/dg_paypal_credentials')) return R({ client_id: '', secret: '', obbligatorio: true, minuti: 120 });
  if (url.endsWith('/v1/oauth2/token')) return R({ access_token: 'AT', expires_in: 3600 });
  if ((init.method || 'GET') !== 'GET') { scritture++; return R({}, 500); }
  const k = url.split('/').pop(); return orders[k] ? R(orders[k]) : R({}, orders[k] === null ? 500 : 404);
};
const { handle } = await import('../supabase/functions/dg-paypal/index.ts');
const chiama = async (auth = 'OPER') => { const r = await handle(new Request('https://x/', { method: 'POST', headers: { Authorization: 'Bearer ' + auth }, body: JSON.stringify({ action: 'attesta', bookingId: B }) })); return [r.status, await r.json()]; };
const riga = (order_id, x = {}) => ({ order_id, capture_id: null, stato: 'CREATO', errore: null, fonte: null, created_at: '2026-12-28T08:14:27Z', ambiente: 'sandbox', ...x });
const ordine = (status, captures, refunds, last = '4242') => ({ status, payment_source: { card: { brand: 'VISA', last_digits: last } }, purchase_units: [{ custom_id: B, payments: { captures, refunds } }] });
const cap = (status, x = {}) => ({ id: 'CAP' + status, status, amount: { value: '21.00', currency_code: 'EUR' }, create_time: '2026-12-28T08:21:52Z', seller_receivable_breakdown: { paypal_fee: { value: '1.06' }, net_amount: { value: '19.94' } }, ...x });

/* funzioni del gestionale, senza il browser */
const src = read('GESTIONALE/nuovo/js/attestazione.js').replace(/^import .*$/gm, '').replace(/^export /gm, '');
const eur = v => Number(v).toFixed(2).replace('.', ',') + ' €';
const A = new Function('eur', 'num', 'r2', 'titleCase', src + ';return { esito, righe, documento };')(eur, v => Number(v) || 0, v => Math.round(v * 100) / 100, s => String(s).toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()));
globalThis.window = undefined;
const pdf = createRequire(import.meta.url)('../GESTIONALE/suite/pdf-report.js');
const b = { id: B, cliente: 'MARIO ROSSI', posti: 1, totale: 21, stato: 'Annullata', created_at: '2026-12-28T08:13:00Z', id_prenotazione: 'DG-P-ESEMPIO' };
const crea = (nome, d) => { const x = pdf.makeCustomPdf('ATTESTAZIONE PAGAMENTO', 'PAGAMENTO ONLINE CON PAYPAL', A.documento(b, 'Domenica Sulla Neve - 03/01/2027', d)); assert.ok(Buffer.from(x).subarray(0, 5).toString() === '%PDF-'); if (process.env.USCITA) writeFileSync(process.env.USCITA + '/' + nome + '.pdf', Buffer.from(x)); };

assert.equal((await chiama('ALTRO'))[0], 403, 'solo operatori');
let [s, d] = await chiama();
assert.ok(d.success && A.esito(d.ordini).k === 'no' && /mai avviato/.test(A.esito(d.ordini).s), 'mai avviato'); crea('mai-avviato', d);
rows = [riga('ORDRIFIUTATO1', { stato: 'RIFIUTATO' }), riga('ORDSCADUTO001'), riga('ORDPAGATO0001', { stato: 'PAGATO' })];
orders = { ORDRIFIUTATO1: ordine('COMPLETED', [cap('DECLINED', { processor_response: { response_code: '5650' } })]), ORDPAGATO0001: ordine('COMPLETED', [cap('COMPLETED')]) };
[s, d] = await chiama(); let e = A.esito(d.ordini);
assert.ok(e.k === 'si' && e.preso === 21 && d.ordini[1].stato === 'SCADUTO' && d.ordini[0].incassi[0].codice === '5650', 'rifiutato, scaduto, poi pagato'); crea('pagato', d);
assert.ok(A.righe(d.ordini[0]).some(r => /conferma del titolare/.test(r[1])) && A.righe(d.ordini[2]).some(r => r[1] === 'carta (VISA che finisce con 4242)'), 'motivo e carta');
rows = rows.slice(0, 2); [s, d] = await chiama(); e = A.esito(d.ordini); assert.ok(e.k === 'no' && e.preso === 0 && /rifiutato/.test(e.s), 'solo rifiuti: non effettuato'); crea('non-pagato', d);
rows = [riga('ORDPAGATO0001', { stato: 'PAGATO' })]; orders.ORDPAGATO0001 = ordine('COMPLETED', [cap('REFUNDED')], [{ id: 'RIM1', status: 'COMPLETED', amount: { value: '21.00', currency_code: 'EUR' }, create_time: '2026-12-28T08:25:00Z' }]);
[s, d] = await chiama(); assert.equal(A.esito(d.ordini).k, 'reso', 'rimborsato'); crea('rimborsato', d);
orders.ORDPAGATO0001 = ordine('COMPLETED', [cap('PENDING')]); [s, d] = await chiama(); assert.equal(A.esito(d.ordini).k, 'attesa', 'in verifica');
orders.ORDPAGATO0001 = undefined; orders.CAPX = cap('COMPLETED'); rows = [riga('ORDPAGATO0001', { stato: 'PAGATO', capture_id: 'CAPX' })];
[s, d] = await chiama(); assert.equal(A.esito(d.ordini).k, 'si', 'ordine vecchio: si legge la transazione');
rows = [riga('ORDPAGATO0001')]; orders.ORDPAGATO0001 = null; [s, d] = await chiama(); assert.ok(!d.success && !d.ordini, 'PayPal non risponde: nessun esito');
orders.ORDPAGATO0001 = { ...ordine('COMPLETED', [cap('COMPLETED')]) }; orders.ORDPAGATO0001.purchase_units[0].custom_id = 'altro'; [s, d] = await chiama(); assert.ok(!d.success, 'ordine di un altro: nessun documento');
assert.equal(scritture, 0, 'sola lettura');
console.log('DG113 attestazione PayPal: PASS');
