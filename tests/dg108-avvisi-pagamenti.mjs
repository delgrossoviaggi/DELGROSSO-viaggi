/* AVVISI SUL TELEFONO: un avviso per chi prenota e uno per chi paga, una volta sola. Funzione vera, database e invio finti. */
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const U = n => `00000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`, ora = () => new Date().toISOString();
const DB = {
  viaggi: [{ id: U(1), titolo: 'NAPOLI', data_partenza: '2026-12-30' }],
  prenotazioni: [{ id: U(2), viaggio_id: U(1), cliente: 'GIULIA PROVA', posti: 2, fermata_partenza: 'San Severo', totale: 70, pagato: 70, confirmation_token: 'tok', request_id: 'r1', created_at: ora(), push_notified_at: null, riserva_aziendale: false }],
  pagamenti: [{ id: U(3), prenotazione_id: U(2), importo: 70, tipo: 'saldo', stato: 'registrato', metodo: 'PayPal', created_at: ora(), incassato_da_user_id: null },
    { id: U(4), prenotazione_id: U(2), importo: 20, tipo: 'acconto', stato: 'registrato', metodo: 'Contanti', created_at: ora(), incassato_da_user_id: 'u-raf', incassato_da: 'Raffaele' },
    { id: U(5), prenotazione_id: U(2), importo: 20, tipo: 'saldo', stato: 'registrato', metodo: 'PayPal', created_at: new Date(Date.now() - 864e5).toISOString(), incassato_da_user_id: null }],
  push_subscriptions: ['nic', 'raf'].map(x => ({ id: x, endpoint: x, p256dh: 'x', auth: 'x', user_id: 'u-' + x, user_name: x === 'nic' ? 'Nicola' : 'Raffaele', active: true, filtro: 'tutte' })),
  dg108_avvisi_pagamenti: [],
};
class Q {
  constructor(t) { this.t = t; this.f = []; this.op = 'select'; }
  select() { this.sel = 1; return this; } eq(k, v) { this.f.push(r => r[k] === v); return this; } is(k, v) { this.f.push(r => (r[k] ?? null) === v); return this; } not(k) { this.f.push(r => r[k] != null); return this; }
  order() { return this; } limit(n) { this.n = n; return this; } maybeSingle() { this.uno = 1; return this; }
  update(d) { this.op = 'update'; this.d = d; return this; } delete() { this.op = 'delete'; return this; } upsert(d) { this.op = 'upsert'; this.d = d; return this; }
  then(ok, no) { return Promise.resolve().then(() => {
    let righe = DB[this.t].filter(r => this.f.every(f => f(r)));
    if (this.op === 'upsert') { righe = DB[this.t].some(r => r.pagamento_id === this.d.pagamento_id) ? [] : [this.d]; DB[this.t].push(...righe); }
    if (this.op === 'update') righe.forEach(r => Object.assign(r, this.d));
    if (this.op === 'delete') DB[this.t] = DB[this.t].filter(r => !righe.includes(r));
    return { data: this.uno ? righe[0] ?? null : righe.slice(0, this.n), error: null };
  }).then(ok, no); }
}
let mandati = [], stato = 201, serve;
globalThis.__sb = { from: t => new Q(t), rpc: async (n, a) => ({ data: n === 'dg108_cron_ok' ? a.p_token === 'segreto-del-database' : n === 'dg108_push_vapid' ? { public: 'a', private: {} } : { obbligatorio: false }, error: null }), auth: {} };
globalThis.__push = async (s, p) => { if (stato < 300) mandati.push({ a: s.id, ...JSON.parse(p) }); return { status: stato, text: '' }; };
globalThis.Deno = { env: { get: () => 'x' }, serve: f => { serve = f; } };
const src = stripTypeScriptTypes(readFileSync(new URL('../supabase/functions/dg108-avvisi/index.ts', import.meta.url), 'utf8')).replace(/^import .*$/gm, '');
const f = join(mkdtempSync(join(tmpdir(), 'dg108-')), 'f.mjs'); writeFileSync(f, `const createClient = () => globalThis.__sb, sendPush = globalThis.__push, newVapidKeys = null;\n${src}`); await import(f);
const chiama = async b => { mandati = []; const r = await serve(new Request('http://x', { method: 'POST', body: JSON.stringify(b) })); return { s: r.status, ...(await r.json()) }; }, segreto = 'segreto-del-database';

assert.equal((await chiama({ action: 'pagamento', id: U(3), segreto: 'sbagliato' })).s, 403);
assert.equal((await chiama({ action: 'nuova', bookingId: U(2), segreto: 'sbagliato' })).s, 403);
/* chi prenota */
await chiama({ action: 'nuova', bookingId: U(2), segreto }); assert.equal(mandati.length, 2); assert.equal(mandati[0].title, 'Nuova prenotazione dal sito'); const tag = mandati[0].tag;
await chiama({ action: 'nuova', bookingId: U(2), token: 'tok' }); assert.equal(mandati.length, 0);
/* chi paga: se l'invio non riesce si può riprovare, poi una volta sola da qualunque parte arrivi */
stato = 500; await chiama({ action: 'pagamento', id: U(3), segreto }); assert.equal(DB.dg108_avvisi_pagamenti.length, 0); stato = 201;
await chiama({ action: 'pagamento', id: U(3), segreto }); assert.equal(mandati.length, 2); assert.equal(mandati[0].title, 'Pagati online 70 €'); assert.match(mandati[0].body, /Giulia Prova: 2 posti per Napoli del 30\/12\. Tutto pagato/); assert.notEqual(mandati[0].tag, tag);
DB.pagamenti = DB.pagamenti.filter(p => p.id !== U(5)); assert.equal((await chiama({ action: 'pagata', bookingId: U(2), token: 'tok' })).alreadySent, true); assert.equal(mandati.length, 0);
assert.equal((await chiama({ action: 'pagata', bookingId: U(2), token: 'altro' })).s, 403);
/* contanti presi da Raffaele: avvisa tutti, anche chi li registra */
await chiama({ action: 'pagamento', id: U(4), segreto }); assert.deepEqual(mandati.map(m => m.a), ['nic', 'raf']); assert.equal(mandati[0].title, 'Incassati 20 €'); assert.match(mandati[0].body, /Contanti, registrato da Raffaele/);
/* inserita dal gestionale */
DB.prenotazioni.push({ ...DB.prenotazioni[0], id: U(6), request_id: null, push_notified_at: null }); await chiama({ action: 'nuova', bookingId: U(6), segreto }); assert.equal(mandati.length, 2); assert.equal(mandati[0].title, 'Nuova prenotazione dal gestionale');
/* un pagamento vecchio non avvisa */
DB.pagamenti.push({ id: U(5), importo: 20, stato: 'registrato', created_at: new Date(Date.now() - 864e5).toISOString() }); assert.equal((await chiama({ action: 'pagamento', id: U(5), segreto })).skipped, 'pagamento non recente');
console.log('DG108 avvisi per chi prenota e chi paga: PASS');
