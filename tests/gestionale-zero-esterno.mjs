/* BUS ESTERNO: regole e richieste al database. Database finto, nessuna rete. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../gestionale-zero/js/regole.js';
import * as M from '../gestionale-zero/js/gestione.js';
import * as U from '../gestionale-zero/js/ufficio.js';
import { cambiaBus, pianoEsterno, possibili, daAvvisare } from '../gestionale-zero/js/cambio.js';
import { crea } from '../gestionale-zero/js/demo.js';
import { componi } from '../gestionale-zero/js/veri.js';
import * as W from '../gestionale-zero/js/scrivi.js';
import { righe, OGGI } from './gestionale-zero-righe.mjs';

const ORA = OGGI + 'T09:00:00.000Z', eq = x => String(x).replace(/^eq\./, ''), O28 = '2026-07-28', cc = (id = crypto.randomUUID()) => ({ id, ora: O28 + 'T09:00:00.000Z', chi: 'Nicola' }), COLLEGA = (o = {}) => ({ nome: 'Autolinee Rossi', posti: 57, come: '', ...o });
function finto(prima = () => {}) {
  const d = righe(), log = []; let k = 0; d.dg_zero_extra ||= []; prima(d); const V = id => d.viaggi.find(v => v.id === id), siede = (id, v, q) => { d.prenotazione_posti = d.prenotazione_posti.filter(x => x.prenotazione_id !== id).concat(q.map(posto => ({ id: 'pp' + ++k, prenotazione_id: id, viaggio_id: v, posto }))); };
  const est = (id, c) => { d.dg3_autobus_esterni_viaggio = d.dg3_autobus_esterni_viaggio.filter(e => e.viaggio_id !== id).concat({ viaggio_id: id, posti_totali: n(c), configurazione: c }); }, n = c => c.rows.flatMap(r => r.cells).filter(x => x.type === 'seat').length;
  const RPC = {
    dg_bus_esterno_v1(x) { const v = V(x.p_trip_id); assert.equal(v.autobus_id || null, x.p_bus_prima); est(v.id, x.p_configurazione); Object.assign(v, { autobus_id: null, autobus: null, posti_totali: n(x.p_configurazione) }); for (const [i, q] of Object.entries(x.p_posti)) { siede(i, v.id, q); d.prenotazioni.find(b => b.id === i).posti_selezionati = q.join(', '); } },
    dg_bis_esterno_v1(x) { const v = V(x.p_trip_id); d.viaggi.push({ ...v, id: x.p_nuovo_id, bis_parent_id: v.id, bis_numero: 3, autobus_id: null, posti_totali: n(x.p_configurazione), pubblicato: x.p_publish ? 'SI' : 'NO' }); est(x.p_nuovo_id, x.p_configurazione); },
    dg_zero_salva_v1({ p_righe }) { for (const r of p_righe) d.dg_zero_extra.push({ chiave: r.chiave, valore: r.valore, versione: 1 }); }
  };
  const L = { leggi: async (t, o) => structuredClone(d[t].filter(r => Object.entries(o).every(([c, v]) => ['select', 'order'].includes(c) || r[c] === eq(v)))), rpc: async (f, x) => { log.push([f, x]); return structuredClone(RPC[f](structuredClone(x))); } }, leggi = () => componi(structuredClone(d), OGGI).s;
  return { d, log, L, leggi, async fai(...ops) { const p = W.prepara(leggi(), ops, { chi: 'Nicola', ora: ORA, nuovoId: () => 'nuovo' + ++k }); await W.invia(p.passi, L); return { atteso: p.s, s: leggi() }; } };
}
const vista = s => [s.gite.map(g => [g.id, g.bus.map(b => { const m = R.mezzoDi(s, b); return [m.nome, m.file, !!m.esterno]; })]), s.prenotazioni.map(p => [p.id, [...p.posti].sort((a, b) => a - b)]).sort()], torna = x => assert.deepEqual(vista(x.s), vista(x.atteso));

test('il bus esterno: posti da 1 in su, piantina normale o copiata', () => {
  const s = crea(O28), m = R.mezzoEsterno(s, COLLEGA(), 'e'); assert.deepEqual(R.postiMezzo(m), Array.from({ length: 57 }, (_, i) => i + 1)); assert.equal(m.nome, 'Bus esterno Autolinee Rossi, 57 posti');
  const t = s.mezzi.find(m => m.id === 'gt53'), n = t.file.flat().filter(Number.isInteger).length, c = R.mezzoEsterno(s, COLLEGA({ posti: n, come: 'gt53' }), 'e'); assert.deepEqual(R.postiMezzo(c), Array.from({ length: n }, (_, i) => i + 1)); assert.deepEqual(c.file.map(f => f.map(x => Number.isInteger(x) ? 1 : x)), t.file.map(f => f.map(x => Number.isInteger(x) ? 1 : x)));
  assert.throws(() => R.mezzoEsterno(s, COLLEGA({ come: 'gt53' }), 'e'), /ha \d+ posti, qui ne hai scritti 57/); for (const posti of [0, 101, 2.5, NaN]) assert.throws(() => R.mezzoEsterno(s, COLLEGA({ posti }), 'e'), /da 1 a 100/); assert.throws(() => R.mezzoEsterno(s, COLLEGA({ nome: ' <> ' }), 'e'), /di chi/);
});
test('cambio sul bus esterno: tutti seduti, un posto a testa, e chi cambia riceve il messaggio senza il nome del collega', () => {
  const s = crea(O28), d = { gita: 'salerno', bus: 'b1', esterno: COLLEGA() }, era = JSON.stringify(s), x = pianoEsterno(s, d); assert.equal(JSON.stringify(s), era); assert.ok(x.basta); const n = cambiaBus(s, d, cc('q')), P = R.attive(n, 'salerno').filter(p => p.bus === 'b1'), u = P.flatMap(p => p.posti); assert.equal(new Set(u).size, u.length); assert.ok(u.every(k => k >= 1 && k <= 57)); assert.equal(P.filter(p => p.postiPrima).length, x.cambiano.length); assert.equal(R.busDi(R.gitaDi(n, 'salerno'), 'b1').mezzo, 'est-q');
  const a = daAvvisare(n, 'salerno'), t = U.messaggio(n, 'bus', a[0].id, 'Nicola'); assert.match(t, /un altro autobus da 57 posti/); assert.doesNotMatch(t, /Rossi/);
  assert.throws(() => cambiaBus(s, { ...d, esterno: COLLEGA({ posti: 4 }) }, cc()), /non c’è posto per tutti/); const z = cambiaBus(n, { gita: 'salerno', bus: 'b1', mezzo: possibili(n, { gita: 'salerno', bus: 'b1' }).find(m => !m.occupato && m.basta).id }, cc()); assert.ok(!R.mezzoDi(z, R.busDi(R.gitaDi(z, 'salerno'), 'b1')).esterno);
});
test('un bus esterno vale solo per la sua gita: non si propone per le altre', () => { const n = R.aggiungiBus(crea(O28), { gita: 'salerno', esterno: COLLEGA() }, cc('w')); assert.equal(R.gitaDi(n, 'salerno').bus.at(-1).mezzo, 'est-w'); assert.ok(!possibili(n, { gita: 'roma', bus: 'b1' }).some(m => m.id === 'est-w')); });
test('nel database: una richiesta sola, e rileggendo torna uguale', async () => {
  const f = finto(d => { d.dg28_trip_layouts = []; }), x = await f.fai(cambiaBus, { gita: 'v1', bus: 'v1', esterno: COLLEGA() }); torna(x); assert.deepEqual(f.log.map(l => l[0]).filter(n => n !== 'dg_zero_salva_v1'), ['dg_bus_esterno_v1']); assert.equal(f.log[0][1].p_configurazione.name, 'Autolinee Rossi');
  const g = finto(d => { d.viaggi[0].pubblicato = 'SI'; }), y = await g.fai(R.aggiungiBus, { gita: 'v1', esterno: COLLEGA({ nome: 'D’Angelo bus' }) }, 'n9'); torna(y); assert.equal(g.d.viaggi.find(v => v.id === 'n9').pubblicato, 'SI'); assert.equal(g.log.length, 1);
});
test('se la linea cade dice che cosa è successo davvero', async () => {
  const cade = () => { throw Object.assign(new Error(W.INCERTO), { incerto: true, rete: true }); }, vai = { gita: 'v1', bus: 'v1', esterno: COLLEGA() }, f = finto(d => { d.dg28_trip_layouts = []; }), vera = f.L.rpc, era = vista(f.leggi());
  f.L.rpc = async (k, z) => k === 'dg_bus_esterno_v1' ? cade() : vera(k, z); await assert.rejects(f.fai(cambiaBus, vai), /non risulta fatto/); assert.deepEqual(vista(f.leggi()), era); f.L.rpc = async (k, z) => { const r = await vera(k, z); return k === 'dg_bus_esterno_v1' ? cade() : r; }; torna(await f.fai(cambiaBus, vai));
});
test('modificare una gita con il bus esterno non lo perde', () => { let n = R.aggiungiBus(crea(O28), { gita: 'salerno', esterno: COLLEGA() }, cc('w')); n = cambiaBus(n, { gita: 'salerno', bus: 'b1', esterno: COLLEGA({ nome: 'Altro' }) }, cc('z')); const g = R.gitaDi(n, 'salerno'), m = M.salvaGita(n, { ...g, id: g.id, mezzo: 'est-z', prezzo: g.prezzo + 100 }, cc()); assert.deepEqual(R.gitaDi(m, 'salerno').bus.map(b => b.mezzo), ['est-z', ...g.bus.slice(1).map(b => b.mezzo)]); });
