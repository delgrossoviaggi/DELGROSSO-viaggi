/* RICEVUTE: «incassato» solo quando PayPal lo conferma. Risposte finte con la forma vera, nessuna rete. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as RC from '../gestionale-zero/js/ricevute.js';
import { componi } from '../gestionale-zero/js/veri.js';
import { righe, OGGI } from './gestionale-zero-righe.mjs';
const S = () => componi(righe(), OGGI).s, inc = (stato, importo = 20, o = {}) => ({ id: 'C1', stato, importo, data: OGGI + 'T08:00:00Z', commissione: .59, ...o }), risp = (...ordini) => ({ success: true, letto: OGGI + 'T09:00:00Z', ordini }), ord = (incassi = [], rimborsi = []) => ({ ordine: 'O1', creato: OGGI + 'T07:59:00Z', stato: 'COMPLETED', metodo: 'card', carta: 'VISA 1234', incassi, rimborsi });
const mov = (s, id) => s.movimenti.find(m => m.id === id), v = (D, k) => D.righe.find(r => r[0] === k)?.[1];
test('esito: incassato, in verifica, rifiutato, mai completato, rimborsato', () => {
  assert.deepEqual([RC.esito(risp(ord([inc('COMPLETED')]))).k, RC.esito(risp(ord([inc('COMPLETED')]))).comm], ['si', 59]); assert.equal(RC.esito(risp(ord([inc('PENDING')]))).k, 'attesa'); const no = RC.esito(risp(ord([inc('DECLINED', 20, { codice: '5120' })]))); assert.equal(no.k, 'no'); assert.match(no.d, /fondi insufficienti/); assert.match(RC.esito(risp(ord())).d, /non l’ha completato/); assert.match(RC.esito(risp()).d, /Nessun pagamento/);
  assert.equal(RC.esito(risp(ord([inc('REFUNDED')]))).k, 'reso'); const p = RC.esito(risp(ord([inc('PARTIALLY_REFUNDED')], [{ id: 'R', stato: 'COMPLETED', importo: 5 }, { id: 'R2', stato: 'PENDING', importo: 5 }]))); assert.deepEqual([p.k, p.preso, p.reso], ['si', 2000, 500]); assert.equal(RC.esito(risp(ord([inc('DECLINED', 20, { id: 'X' })]), ord([inc('COMPLETED')]))).k, 'si');
});
test('ricevuta PayPal solo con la conferma di PayPal, codice e importo uguali', () => {
  const s = S(), m = mov(s, 'g3'), D = RC.ricevuta(s, m, risp(ord([inc('COMPLETED')]))); assert.equal(D.k, 'si'); assert.match(D.fascia, /INCASSATI 20,00/); assert.match(v(D, 'Pagato con'), /Carta, VISA che finisce con 1234/); assert.equal(v(D, 'Codice PayPal'), 'C1'); assert.match(D.note[0], /Confermato da PayPal/); assert.doesNotMatch(JSON.stringify(D), /ommission/);
  assert.throws(() => RC.ricevuta(s, m), /risposta di PayPal/); for (const r of [risp(ord([inc('PENDING')])), risp(ord([inc('DECLINED')])), risp(ord()), risp(ord([inc('COMPLETED', 20, { id: 'ALTRO' })]))]) assert.throws(() => RC.ricevuta(s, m, r), /non conferma/); assert.throws(() => RC.ricevuta(s, m, risp()), /a mano/); assert.throws(() => RC.ricevuta(s, m, risp(ord([inc('COMPLETED', 19)]))), /19,00/);
  assert.match(v(RC.ricevuta(s, m, risp(ord([inc('REFUNDED')]))), 'Attenzione'), /per intero/);
});
test('ricevute in contanti, di rimborso e di noleggio senza PayPal', () => {
  const s = S(); assert.equal(v(RC.ricevuta(s, mov(s, 'g2')), 'Resta da pagare'), '10,00 €'); assert.equal(RC.ricevuta(s, mov(s, 'g5')).titolo, 'Ricevuta di rimborso'); const n = RC.ricevuta(s, mov(s, 'n1p')); assert.match(n.fascia, /300,00/); assert.match(v(n, 'Noleggio'), /Bari/);
});
test('situazione: pagato, in parte, non incassato, in verifica, rimborsato', () => {
  const s = S(), k = (id, r) => RC.situazione(s, id, r); assert.equal(k('p1').k, 'si'); assert.equal(k('p2').k, 'parte'); assert.equal(k('p4').k, 'reso'); assert.equal(k('p3', risp(ord([inc('COMPLETED')]))).k, 'si'); assert.equal(k('p3', risp(ord([inc('DECLINED', 20, { codice: '5120' })]))).fascia, 'NON INCASSATO'); assert.equal(k('p3', risp(ord([inc('PENDING')]))).k, 'attesa');
  assert.throws(() => k('p3'), /risposta di PayPal/); assert.throws(() => k('p3', risp()), /a mano/); const x = k('p2', risp(ord([inc('DECLINED')]))); assert.equal(x.k, 'parte'); assert.ok(v(x, 'PayPal, rifiutato'));
});
test('confronto: soldi in più, in meno, restituiti fuori dal gestionale', () => {
  const s = S(), t = (id, r) => RC.confronta(s, id, r); assert.ok(t('p3', risp(ord([inc('COMPLETED')]))).ok); assert.match(t('p3', risp(ord([inc('DECLINED')]))).t, /che PayPal non ha incassato/); assert.match(t('p2', risp(ord([inc('COMPLETED', 10)]))).t, /gestionale mancano/); assert.match(t('p3', risp(ord([inc('REFUNDED')]))).t, /restituiti/); assert.ok(t('p3', risp()).amano); assert.ok(t('p2', risp(ord([inc('DECLINED')]))).ok);
});
test('chi controllare: tutti la prima volta, poi solo gli aperti, gli altri ogni ora', () => {
  const s = S(); assert.deepEqual(RC.seguite(s).sort(), ['p2', 'p3']); const L = new Map(), ora = 1e9, l = (id, r) => L.set(id, { r, x: RC.confronta(s, id, r), quando: ora }); assert.equal(RC.daControllare(s, L, ora).length, 2); l('p3', risp(ord([inc('COMPLETED')]))); l('p2', risp(ord([inc('PENDING', 10)])));
  assert.deepEqual(RC.daControllare(s, L, ora + 6e4), []); assert.deepEqual(RC.daControllare(s, L, ora + 18e4), ['p2']); assert.equal(RC.daControllare(s, L, ora + 37e5).length, 2);
});
