/* AVVISI SUL TELEFONO: iscrizione, passaggio dal vecchio e pagina da aprire. Telefono e server finti: non parte nessun avviso. */
import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import * as T from '../gestionale-zero/js/avvisi.js';
import { componi } from '../gestionale-zero/js/veri.js';
import { righe, OGGI } from './gestionale-zero-righe.mjs';

const CH = 'AQIDBA', leggi = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const metti = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
/* un telefono con due servizi: quello del gestionale vecchio e quello del nuovo */
function telefono({ permesso = 'granted', vecchio = false, ua = 'Android' } = {}) {
  const S = {}, fai = (scope, sub) => S[scope] = { scope: 'https://www.delgrossoviaggi.it' + scope, sub, pushManager: { getSubscription: async () => S[scope].sub, subscribe: async o => S[scope].sub = iscr('nuovo', scope, o.applicationServerKey) } };
  const iscr = (n, scope, k = new Uint8Array([1, 2, 3, 4])) => ({ endpoint: 'https://push.invalid/' + n, options: { applicationServerKey: k }, toJSON() { return { endpoint: this.endpoint }; }, unsubscribe: async () => { S[scope].sub = null; return true; } });
  if (vecchio) { fai('/GESTIONALE/nuovo/', null); S['/GESTIONALE/nuovo/'].sub = iscr('vecchio', '/GESTIONALE/nuovo/'); }
  metti('navigator', { userAgent: ua, serviceWorker: { ready: Promise.resolve(), register: async (f, o) => { assert.equal(f, '/gestionale-zero/push-sw.js'); return S[o.scope] || fai(o.scope, null); }, getRegistration: async s => S[s] } }); metti('PushManager', class {}); metti('Notification', { permission: permesso, requestPermission: async () => permesso === 'default' ? 'granted' : permesso });
  const log = [], vivi = vecchio ? { 'https://push.invalid/vecchio': { filtro: 'mie', riepilogo: false } } : {};
  const chi = async d => { log.push(d); const e = d.endpoint; if (d.action === 'chiave') return { success: true, publicKey: CH }; if (d.action === 'iscrivi') vivi[d.subscription.endpoint] = { filtro: 'tutte', riepilogo: true }; if (d.action === 'togli') delete vivi[e]; if (d.action === 'impostazioni') Object.assign(vivi[e], { filtro: d.filtro ?? vivi[e].filtro, riepilogo: d.riepilogo ?? vivi[e].riepilogo }); return { success: true, attivo: !!vivi[e], ...(vivi[e] || {}), telefoni: Object.keys(vivi).map(k => ({ chi: 'Nicola', tipo: 'Android', questo: k === e })) }; };
  return { S, log, vivi, chi };
}
test('accendere, scegliere e spegnere', async () => {
  const f = telefono({ permesso: 'default' }); assert.deepEqual(await T.stato(f.chi), { k: 'spenti', vecchio: false }); assert.equal(await T.accendi(f.chi), ''); Notification.permission = 'granted'; assert.deepEqual(f.log.map(d => d.action), ['chiave', 'iscrivi']); assert.equal(f.log[1].platform, 'Android');
  assert.equal((await T.stato(f.chi)).k, 'accesi'); await T.scegli({ filtro: 'mie' }, f.chi); await T.scegli({ riepilogo: false }, f.chi); const s = await T.stato(f.chi); assert.deepEqual([s.filtro, s.sera], ['mie', false]);
  await T.spegni(f.chi); assert.deepEqual(f.vivi, {}); assert.equal((await T.stato(f.chi)).k, 'spenti'); await assert.rejects(T.prova(f.chi), /Prima accendi/);
});
test('dal vecchio al nuovo: stesse scelte e nessun doppione', async () => {
  const f = telefono({ vecchio: true }); assert.equal((await T.stato(f.chi)).vecchio, true); assert.equal(await T.accendi(f.chi), ''); assert.deepEqual(f.vivi, { 'https://push.invalid/nuovo': { filtro: 'mie', riepilogo: false } }); assert.equal(f.S['/GESTIONALE/nuovo/'].sub, null);
});
test('se il nuovo non si accende, il vecchio resta acceso', async () => {
  const f = telefono({ vecchio: true }); await assert.rejects(T.accendi(async d => { if (d.action === 'iscrivi') throw new Error('rete'); return f.chi(d); }), /rete/); assert.ok(f.vivi['https://push.invalid/vecchio']); assert.ok(f.S['/GESTIONALE/nuovo/'].sub);
});
test('permesso negato e iPhone senza icona si spiegano', async () => {
  let f = telefono({ permesso: 'denied' }); assert.equal((await T.stato(f.chi)).k, 'bloccati'); await assert.rejects(T.accendi(f.chi), /bloccati/); assert.deepEqual(f.log, []); f = telefono({ ua: 'iPhone' }); assert.equal((await T.stato(f.chi)).k, 'icona');
});
test('l’avviso toccato apre la cosa giusta', () => {
  const o = {}, eventi = {}; vm.runInNewContext(leggi('gestionale-zero/push-sw.js') + ';o.dove = dove', { o, self: { addEventListener: (k, f) => { eventi[k] = f; } } }); const I = '11111111-1111-4111-8111-111111111111', J = I.replaceAll('1', '2');
  assert.deepEqual(Object.keys(eventi).sort(), ['activate', 'install', 'notificationclick', 'push']);
  /* gli indirizzi sono quelli che scrive oggi il server */
  const srv = leggi('supabase/functions/dg108-avvisi/index.ts'); for (const x of ['?tab=passeggeri&b=', '#/altro?tab=preventivi', '"prev-" + id', '"sera-" + day', '#/oggi']) assert.ok(srv.includes(x), x);
  for (const [u, t, k] of [[`/GESTIONALE/nuovo/#/viaggio/${J}?tab=passeggeri&b=${I}`, 'pren-' + I, 'apri-prenotazione-' + I], [`/GESTIONALE/nuovo/#/viaggio/${J}?tab=passeggeri`, 'attesa-' + I, 'apri-gita-' + J], ['/GESTIONALE/nuovo/#/altro?tab=preventivi', 'prev-' + I, 'apri-preventivo-' + I], ['/GESTIONALE/nuovo/#/oggi', 'sera-2026-12-29', 'sera'], ['/GESTIONALE/nuovo/#/oggi', 'prova', 'oggi'], ['https://male.invalid/', '', 'oggi'], [undefined, undefined, 'oggi']]) assert.equal(o.dove(u, t), k);
  const { s } = componi(righe(), OGGI); assert.deepEqual(T.meta(s, 'apri-prenotazione-p1'), { az: 'passeggero', id: 'p1' }); assert.deepEqual(T.meta(s, 'apri-gita-v2'), { az: 'gita', id: 'v1' }); assert.equal(T.meta(s, 'apri-prenotazione-boh'), null); assert.deepEqual(T.meta(s, 'sera'), { vai: 'sera' });
});
test('il manifest apre il nuovo e le icone esistono', () => { const m = JSON.parse(leggi('gestionale-zero/manifest.webmanifest')); assert.equal(m.start_url, './studio.html'); for (const i of m.icons) assert.ok(readFileSync(new URL('../gestionale-zero/' + i.src, import.meta.url)).length); });
