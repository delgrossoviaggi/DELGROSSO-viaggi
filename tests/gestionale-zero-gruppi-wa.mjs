/* GRUPPI WHATSAPP delle gite. Dati finti, nessuna rete: non si apre e non si manda niente. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../gestionale-zero/js/regole.js';
import * as G from '../gestionale-zero/js/gruppi-wa.js';
import { componi } from '../gestionale-zero/js/veri.js';
import * as W from '../gestionale-zero/js/scrivi.js';
import { righe, OGGI } from './gestionale-zero-righe.mjs';

const ORA = OGGI + 'T09:00:00.000Z', POI = OGGI + 'T10:00:00.000Z', L1 = 'https://chat.whatsapp.com/ProvaFinta0001', L2 = 'https://chat.whatsapp.com/ProvaFinta0002', eq = x => String(x).replace(/^eq\./, ''), LT = 'dg_whatsapp_trip_invites_v61', ST = 'dg_trip_group_consents_v65', TEL = { p1: '320 555 0101', p2: '+39 320 555 0102', p3: '3205550101' };
function finto(prima = () => {}) {
  const d = { ...righe(), [LT]: [], [ST]: [] }, log = []; for (const b of d.prenotazioni) if (TEL[b.id]) b.telefono = TEL[b.id]; prima(d); const col = o => Object.entries(o).filter(([c]) => !['select', 'order'].includes(c));
  const L = { leggi: async (t, o) => structuredClone(d[t].filter(r => col(o).every(([c, v]) => r[c] === eq(v)))), metti: async (t, x) => { log.push(['+' + t, x]); d[t].push(structuredClone(x)); }, cambia: async (t, id, x, c = 'id') => { log.push(['~' + t, x]); const r = d[t].find(r => r[c] === id); assert.ok(r); Object.assign(r, x); }, rpc: async n => { throw new Error('non serve ' + n); } };
  const leggi = () => componi(structuredClone(d), OGGI).s; return { d, log, L, leggi, async fai(op, x, ora = ORA) { const p = W.prepara(leggi(), [op, x], { chi: 'Nicola', ora, nuovoId: () => 'n' }); await W.invia(p.passi, L); return { atteso: p.s, s: leggi() }; } };
}
const vista = s => [s.gite.map(g => g.bus.map(b => b.invito?.link || '')), s.prenotazioni.map(p => [p.id, p.invitoGruppo || ''])], torna = x => assert.deepEqual(vista(x.s), vista(x.atteso));

test('link e numeri scritti in tutti i modi', () => {
  for (const t of [L1, ` Entra: ${L1}?mode=ac_t `, 'https://chat.whatsapp.com/invite/ProvaFinta0001']) assert.equal(G.linkGruppo(t), L1); for (const t of ['', 'https://wa.me/393331234567', 'http://chat.whatsapp.com/ProvaFinta0001', 'https://chat.whatsapp.com/abc', 'https://chat.whatsapp.com.finto.it/ProvaFinta0001']) assert.throws(() => G.linkGruppo(t), /link d’invito/);
  assert.deepEqual(['320 555 0101', '+39 320 555 0101', '0039 320 555 0101', '0882 555 010', '+41 79 555 01 01', '555 0101', '', '320 555 01'].map(G.numero), ['393205550101', '393205550101', '393205550101', '390882555010', '41795550101', '', '', '']);
});
test('una riga per numero: chi è su due bus riceve i due link, chi non ha numero si vede a parte', () => {
  const f = finto(d => d[LT].push({ trip_id: 'v1', invite_url: L1, updated_at: ORA })), s = f.leggi(), { persone: P, senza } = G.rubrica(s, 'v1'); const x = P.find(p => p.n === '393205550101'); assert.deepEqual(x.pren.map(p => p.id).sort(), ['p1', 'p3']); assert.deepEqual([x.link.length, x.manca.length], [1, 1]); assert.ok(!P.some(p => p.pren.some(q => q.annullata)) && senza.every(p => !G.numero(p.tel)));
  assert.match(G.testo(s, 'v1', x.n, 'Nicola'), /gruppo WhatsApp del bus 1 della gita/); f.d[LT].push({ trip_id: 'v2', invite_url: L2, updated_at: ORA }); const t = G.testo(f.leggi(), 'v1', x.n, 'Nicola'); assert.match(t, new RegExp(`Bus 1: ${L1}\\nBus 2: ${L2}`)); f.d[LT][1].invite_url = L1; assert.equal(G.testo(f.leggi(), 'v1', x.n, 'Nicola').split(L1).length, 2);
  assert.throws(() => G.testo(finto().leggi(), 'v1', x.n, 'Nicola'), /Prima salva/); assert.equal(G.rubrica(s, 'v1', 'v2').persone.length, 1);
});
test('il link si salva sul bus giusto, si cambia, e non copre quello di un collega', async () => {
  const f = finto(); torna(await f.fai(G.salvaLink, { gita: 'v1', link: { v1: L1, v2: '' } })); assert.deepEqual(f.d[LT], [{ trip_id: 'v1', invite_url: L1, updated_by: 'u-nic', updated_at: ORA }]); await assert.rejects(f.fai(G.salvaLink, { gita: 'v1', link: { v1: L1, v2: '' } }), /Non c’è un link nuovo/);
  torna(await f.fai(G.salvaLink, { gita: 'v1', link: { v1: L2, v2: L1 } }, POI)); assert.deepEqual(f.d[LT].map(r => r.invite_url), [L2, L1]);
  const p = W.prepara(f.leggi(), [G.salvaLink, { gita: 'v1', link: { v1: L1 } }], { chi: 'Nicola', ora: POI, nuovoId: () => 'n' }), era = structuredClone(f.d); f.d[LT][0].invite_url = 'https://chat.whatsapp.com/DelCollega0001'; const n = f.log.length; await assert.rejects(W.invia(p.passi, f.L), /cambiato/); assert.equal(f.log.length, n); assert.equal(era[LT].length, 2);
});
test('l’invito si segna solo a chi ha detto sì, e torna da rifare se il link o il bus cambiano', async () => {
  const f = finto(), n = '393205550101', st = () => G.rubrica(f.leggi(), 'v1').persone.find(x => x.n === n).stato; await assert.rejects(f.fai(G.segnaInvito, { gita: 'v1', n }), /Prima salva/); await f.fai(G.salvaLink, { gita: 'v1', link: { v1: L1 } }); assert.equal(st(), '');
  torna(await f.fai(G.segnaInvito, { gita: 'v1', n })); assert.deepEqual(f.d[ST].map(r => [r.booking_id, r.trip_id, r.recorded_by, r.revoked_at]), [['p1', 'v1', 'u-nic', null]]); assert.equal(st(), 'fatto');
  await f.fai(G.salvaLink, { gita: 'v1', link: { v1: L2 } }, POI); assert.equal(st(), 'vecchio'); await f.fai(G.segnaInvito, { gita: 'v1', n }, POI); assert.equal(st(), 'fatto'); assert.equal(f.d[ST].length, 1);
  f.d[ST][0].revoked_at = POI; assert.equal(st(), ''); f.d[ST][0].revoked_at = null; f.d[ST][0].trip_id = 'altro'; assert.equal(st(), '');
});
test('rubrica: un contatto per numero, senza caratteri che rompono il file', () => {
  const s = finto(d => { d.prenotazioni[0].cliente = 'PROVA; UNO, X'; }).leggi(), v = G.vcf(s, 'v1', G.rubrica(s, 'v1').persone); assert.equal(v.match(/BEGIN:VCARD/g).length, G.rubrica(s, 'v1').persone.length); assert.match(v, /\\; .*\\,/); assert.match(v, /TEL;TYPE=CELL:\+393205550101\r\n/);
});
test('un link scritto male nel database non arriva nella pagina; senza le tabelle il resto funziona', () => {
  const s = finto(d => d[LT].push({ trip_id: 'v1', invite_url: 'javascript:alert(1)', updated_at: ORA })).leggi(); assert.ok(!R.gitaDi(s, 'v1').bus[0].invito); const d = righe(); delete d[LT]; assert.ok(componi(d, OGGI).s.gite.length);
});
test('da qui non parte niente da solo: nessun servizio di invio', () => { for (const f of ['gruppi-wa.js', 'gruppi-wa-pagine.js']) assert.doesNotMatch(readFileSync(new URL('../gestionale-zero/js/' + f, import.meta.url), 'utf8'), /fetch\(|funzione\(|window\.open|graph\.facebook|location\.href/); });
