// DG114: commissioni, rimborsi visti su PayPal e rimborso totale chiesto dal gestionale. PayPal e database simulati, dati inventati.
import assert from 'node:assert/strict';
const env = { SUPABASE_URL: 'https://sb.test', SUPABASE_SERVICE_ROLE_KEY: 'svc' };
globalThis.Deno = { env: { get: k => env[k] }, serve: () => {} }; console.error = () => {};
const B = '11111111-1111-4111-8111-111111111111', U = '22222222-2222-4222-8222-222222222222', OGGI = new Date().toISOString();
let ordini, conto, rimborsi, commissioni, chiesti, ruolo = 'admin', guasto = '';
const R = (d, s = 200) => new Response(JSON.stringify(d), { status: s });
const nuovo = (n = 1) => { ordini = []; conto = {}; rimborsi = new Map(); commissioni = new Map(); chiesti = []; guasto = ''; for (let i = 1; i <= n; i++) { ordini.push({ order_id: 'O' + i, capture_id: 'C' + i, prenotazione_id: B, stato: 'PAGATO', ambiente: 'live', pagamento_id: 'P' + i, pagato_at: OGGI }); conto['C' + i] = { preso: 21, resi: [], data: OGGI }; } };
const capt = id => { const c = conto[id], r = c.resi.filter(x => x.status !== 'FAILED').reduce((a, x) => a + +x.amount.value, 0); return { id, status: r >= c.preso ? 'REFUNDED' : r ? 'PARTIALLY_REFUNDED' : 'COMPLETED', amount: { value: c.preso.toFixed(2), currency_code: 'EUR' }, create_time: c.data, seller_receivable_breakdown: { paypal_fee: { value: '1.06' }, net_amount: { value: '19.94' } } }; };
const rendi = (id, valore, status = 'COMPLETED') => { const x = { id: `R${id}${conto[id].resi.length + 1}`, status, amount: { value: valore, currency_code: 'EUR' }, create_time: OGGI }; conto[id].resi.push(x); return x; };
const chiavi = new Map();
globalThis.fetch = async (url, init = {}) => {
  url = String(url); const b = init.body && url.includes('{') === false && init.body[0] === '{' ? JSON.parse(init.body) : {};
  if (url.endsWith('/auth/v1/user')) return init.headers.Authorization === 'Bearer OPER' ? R({ id: U }) : R({}, 401);
  if (url.includes('operatori_gestionale')) return R([{ user_id: U, nome: 'NICOLA PROVA', ruolo }]);
  if (url.includes('/rest/v1/paypal_ordini')) return R(ordini);
  if (url.endsWith('dg108_cron_ok')) return R(b.p_token === 'giusto');
  if (url.endsWith('dg_paypal_credentials')) return R({ client_id: 'CID', secret: 'SEC', ambiente: 'live' });
  if (url.endsWith('dg114_paypal_da_leggere')) return R(ordini);
  if (url.endsWith('dg114_paypal_incasso')) { const gia = commissioni.has(b.p_capture); commissioni.set(b.p_capture, b.p_commissione); return R(!gia); }
  if (url.endsWith('dg114_paypal_rimborso')) { if (guasto === 'db') return R({}, 500); const gia = rimborsi.get(b.p_refund)?.p_stato === 'COMPLETED'; rimborsi.set(b.p_refund, { ...rimborsi.get(b.p_refund), ...b, p_nome: b.p_nome || rimborsi.get(b.p_refund)?.p_nome }); return R({ nuovo: !gia && b.p_stato === 'COMPLETED' }); }
  if (url.endsWith('/oauth2/token')) return R({ access_token: 'AT', expires_in: 3600, scope: 'https://uri.paypal.com/services/payments/refund' });
  const o = /checkout\/orders\/(\w+)$/.exec(url); if (o) { const c = 'C' + o[1].slice(1); return guasto === 'letture' ? R({}, 500) : R({ purchase_units: [{ custom_id: guasto === 'altro' ? 'altro' : B, payments: { captures: [capt(c)], refunds: conto[c].resi } }] }); }
  const r = /captures\/(\w+)\/refund$/.exec(url); if (r) { const k = init.headers['PayPal-Request-Id']; chiesti.push([r[1], b.amount.value, k]); if (chiavi.has(k)) return R(chiavi.get(k), 201);
    if (guasto === 'fondi') return R({ name: 'UNPROCESSABLE_ENTITY', details: [{ issue: 'REFUND_FAILED_INSUFFICIENT_FUNDS' }] }, 422); if (guasto === 'muto') throw new Error('rete'); const x = rendi(r[1], b.amount.value, guasto === 'attesa' ? 'PENDING' : 'COMPLETED'); chiavi.set(k, x); if (guasto === 'perso') throw new Error('rete'); return R(x, 201); }
  throw new Error('richiesta inattesa ' + url);
};
const { handle } = await import('../supabase/functions/dg114-paypal-conti/index.ts');
const chiama = async (d, auth = 'OPER') => { chiavi.size > 50 && chiavi.clear(); const r = await handle(new Request('https://x/', { method: 'POST', headers: { Authorization: 'Bearer ' + auth }, body: JSON.stringify(d) })); return { s: r.status, ...(await r.json()) }; };
const rimborsa = (cent, auth) => chiama({ action: 'rimborsa', bookingId: B, cent }, auth), via = n => { chiavi.clear(); nuovo(n); };

/* chi può */
via(); assert.equal((await rimborsa(2100, 'ALTRO')).s, 403); ruolo = 'autista'; assert.equal((await rimborsa(2100)).s, 403); ruolo = 'admin'; assert.equal((await chiama({ action: 'giro', segreto: 'no' })).s, 403); assert.equal((await chiama({ action: 'giro' })).s, 403); assert.equal(chiesti.length, 0);
/* il giro legge commissioni e rimborsi fatti su PayPal, e ripeterlo non raddoppia niente */
let r = await chiama({ action: 'giro', segreto: 'giusto' }); assert.deepEqual([r.letti, r.commissioni, r.rimborsi], [1, 1, 0]); assert.equal(commissioni.get('C1'), 1.06);
rendi('C1', '21.00'); r = await chiama({ action: 'giro', segreto: 'giusto' }); assert.deepEqual([r.commissioni, r.rimborsi], [0, 1]); r = await chiama({ action: 'aggiorna' }); assert.equal(r.rimborsi, 0); assert.equal(rimborsi.size, 1); assert.equal([...rimborsi.values()][0].p_nome ?? null, null);
r = await rimborsa(2100); assert.equal(r.s, 409); assert.match(r.error, /già per rimborsato/); assert.equal(chiesti.length, 0);
/* rimborso totale di due pagamenti; la cifra deve essere quella di PayPal */
via(2); r = await rimborsa(2100); assert.match(r.error, /42,00/); assert.equal(chiesti.length, 0); r = await rimborsa(4200); assert.deepEqual([r.success, r.reso, r.attesa], [true, 42, false]); assert.deepEqual(chiesti.map(x => x[1]), ['21.00', '21.00']); assert.equal([...rimborsi.values()][0].p_nome, 'NICOLA'); r = await rimborsa(4200); assert.equal(r.success, false); assert.equal(chiesti.length, 2);
/* già restituita una parte: si restituisce solo il resto */
via(); rendi('C1', '5.00'); r = await rimborsa(1600); assert.equal(r.reso, 16); assert.equal(chiesti[0][1], '16.00');
/* risposta persa: il rimborso c'è, si trova rileggendo, senza chiederlo due volte */
via(); guasto = 'perso'; r = await rimborsa(2100); assert.equal(r.success, true); assert.equal(chiesti.length, 1); assert.equal(conto.C1.resi.length, 1);
/* nessuna risposta e nessun rimborso: lo dice, e il secondo tentativo porta lo stesso codice */
via(); guasto = 'muto'; r = await rimborsa(2100); assert.equal(r.s, 502); assert.match(r.error, /non parte due volte/); guasto = ''; r = await rimborsa(2100); assert.equal(r.success, true); assert.equal(chiesti[0][2], chiesti[1][2]);
/* saldo insufficiente, in corso, registrazione non riuscita, ordine di un altro, PayPal spento, troppo vecchio, pagamento da sistemare */
via(); guasto = 'fondi'; r = await rimborsa(2100); assert.match(r.error, /saldo PayPal non basta/); assert.equal(rimborsi.size, 0);
via(); guasto = 'attesa'; r = await rimborsa(2100); assert.equal(r.attesa, true); assert.equal([...rimborsi.values()][0].p_stato, 'PENDING'); conto.C1.resi[0].status = 'COMPLETED'; guasto = ''; r = await chiama({ action: 'giro', segreto: 'giusto' }); assert.equal(r.rimborsi, 1);
via(); guasto = 'db'; r = await rimborsa(2100); assert.match(r.error, /Non ripeterlo/);
via(); guasto = 'altro'; assert.equal((await rimborsa(2100)).success, false); assert.equal(chiesti.length, 0);
via(); guasto = 'letture'; assert.equal((await rimborsa(2100)).s, 502); assert.equal(chiesti.length, 0);
via(); conto.C1.data = new Date(Date.now() - 181 * 864e5).toISOString(); assert.match((await rimborsa(2100)).error, /180 giorni/); assert.equal(chiesti.length, 0);
via(); ordini.push({ ...ordini[0], capture_id: 'C9', stato: 'ERRORE' }); assert.match((await rimborsa(2100)).error, /da sistemare/); assert.equal(chiesti.length, 0);
for (const c of [0, -1, 1.5, 'x']) assert.equal((await rimborsa(c)).s, 400);
console.log('DG114 PayPal nei conti: PASS');
