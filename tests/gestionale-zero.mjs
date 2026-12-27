// Regole del gestionale rifatto da zero (gestionale-zero/js/regole.js). Nessuna rete, solo dati finti.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as R from '../gestionale-zero/js/regole.js';
import { crea } from '../gestionale-zero/js/demo.js';
let k = 0;
const T = '2027-01-10T10:00:00Z', c = (chi = 'Nicola', ora = T) => ({ id: 'x' + (++k), chi, ora });
const base = () => ({ operatori: ['Nicola', 'Raffaele'], prenotazioni: [], movimenti: [], registro: [], gite: ['a', 'b'].map(id => ({ id, nome: id, data: '2027-01-20', prezzo: 5000, posti: 6, fermate: [{ nome: 'Foggia' }, { nome: 'Rotondo', prezzo: 6000 }], chiusa: false })) });
const pren = (s, o = {}, x = c()) => [R.prenota(s, { gita: 'a', nome: 'Prova Uno', fermata: 'Foggia', posti: [1, 2], ...o }, x), x.id];

test('prenotazione: prezzo della fermata, posti occupati rifiutati', () => {
  let [s, id] = pren(base(), { fermata: 'Rotondo' });
  assert.equal(R.prenDi(s, id).totale, 12000);
  assert.throws(() => pren(s, { posti: [2, 3] }), /occupato/);
  assert.throws(() => pren(s, { posti: [7] }), /inesistente/);
  assert.throws(() => pren(s, { posti: [3, 3] }), /due volte/);
  assert.throws(() => pren(s, { posti: [] }), /almeno un posto/);
});
test('un errore non cambia lo stato di partenza', () => {
  const s = base(), prima = JSON.stringify(s); assert.throws(() => pren(s, { posti: [9] })); pren(s); assert.equal(JSON.stringify(s), prima);
});
test('incasso: mai oltre il residuo, doppio tocco registrato una volta', () => {
  let [s, id] = pren(base()); const x = c();
  s = R.incassa(s, { pren: id, cent: 4000, metodo: 'Contanti' }, x); s = R.incassa(s, { pren: id, cent: 4000, metodo: 'Contanti' }, x);
  assert.equal(R.pagato(s, id), 4000); assert.equal(R.statoPag(s, R.prenDi(s, id)), 'acconto');
  assert.throws(() => R.incassa(s, { pren: id, cent: 6001, metodo: 'POS' }, c()), /supera/);
  for (const v of [0, -1, 1.5, NaN]) assert.throws(() => R.incassa(s, { pren: id, cent: v, metodo: 'POS' }, c()), /importo/);
});
test('cassa: solo contanti, rimborsi, spese e consegne', () => {
  let [s, id] = pren(base());
  s = R.incassa(s, { pren: id, cent: 5000, metodo: 'Contanti' }, c()); s = R.incassa(s, { pren: id, cent: 3000, metodo: 'POS' }, c());
  s = R.rimborsa(s, { pren: id, cent: 1000, metodo: 'Contanti' }, c()); s = R.spesa(s, { gita: 'a', categoria: 'Pedaggi', cent: 500, metodo: 'Contanti' }, c());
  assert.equal(R.cassa(s, 'Nicola'), 3500);
  s = R.consegna(s, { a: 'Raffaele', cent: 3000 }, c()); assert.deepEqual([R.cassa(s, 'Nicola'), R.cassa(s, 'Raffaele')], [500, 3000]);
  assert.throws(() => R.consegna(s, { a: 'Raffaele', cent: 501 }, c()), /contanti/); assert.throws(() => R.consegna(s, { a: 'Nicola', cent: 1 }, c()), /collega/);
  assert.deepEqual(R.contoGita(s, 'a'), { persone: 2, incassato: 7000, spese: 500, margine: 6500, daIncassare: 3000 });
  assert.throws(() => R.rimborsa(s, { pren: id, cent: 7001, metodo: 'POS' }, c()), /più di quanto/);
});
test('annullata: posti liberi, soldi restano e compare il rimborso da fare', () => {
  let [s, id] = pren(base()); s = R.incassa(s, { pren: id, cent: 2000, metodo: 'POS' }, c()); s = R.annulla(s, { pren: id }, c());
  assert.equal(R.postiLiberi(s, 'a').length, 6); assert.equal(R.contoGita(s, 'a').incassato, 2000);
  assert.equal(R.daFare(s, '2027-01-10')[0].tipo, 'rimborso');
  s = R.rimborsa(s, { pren: id, cent: 2000, metodo: 'POS' }, c()); assert.equal(R.daFare(s, '2027-01-10').length, 0);
});
test('acconto scaduto dopo 2 giorni, dopo 1 con pagamento intero', () => {
  let [s, id] = pren(base()); const p = R.prenDi(s, id);
  assert.equal(R.scaduta(s, p, '2027-01-12'), false); assert.equal(R.scaduta(s, p, '2027-01-13'), true);
  s.gite[0].pagamentoIntero = true; assert.equal(R.scaduta(s, p, '2027-01-11'), true);
});
test('sposta: pagamenti seguono, posti ricalcolati se occupati', () => {
  let [s, id] = pren(base()); s = R.incassa(s, { pren: id, cent: 3000, metodo: 'POS' }, c()); [s] = pren(s, { gita: 'b', posti: [1] });
  s = R.sposta(s, { pren: id, gita: 'b', fermata: 'Rotondo' }, c()); const p = R.prenDi(s, id);
  assert.deepEqual(p.posti, [2, 3]); assert.equal(p.totale, 12000); assert.equal(R.residuo(s, p), 9000); assert.equal(R.contoGita(s, 'a').incassato, 0);
});
test('cambia posti: stesso numero, anche riusando i propri', () => {
  let [s, id] = pren(base()); s = R.cambiaPosti(s, { pren: id, posti: [2, 3] }, c()); assert.deepEqual(R.prenDi(s, id).posti, [2, 3]);
  assert.throws(() => R.cambiaPosti(s, { pren: id, posti: [4] }, c()), /Scegli 2/);
});
test('gita chiusa bloccata, si riapre solo con un motivo', () => {
  let s = R.chiudiGita(base(), { gita: 'a' }, c()); assert.throws(() => pren(s), /chiusa/); assert.throws(() => R.riapriGita(s, { gita: 'a', motivo: '' }, c()), /motivo/);
  s = R.riapriGita(s, { gita: 'a', motivo: 'errore' }, c()); pren(s);
});
test('dati finti: nessun posto doppio, nessun pagato oltre il totale', () => {
  const s = crea('2026-12-27');
  for (const g of s.gite) { const v = R.attive(s, g.id).flatMap(p => p.posti); assert.equal(new Set(v).size, v.length); }
  for (const p of s.prenotazioni) assert(R.pagato(s, p.id) <= p.totale);
});
test('separato dal gestionale attuale: nessun indirizzo o chiave del database', () => {
  for (const f of ['index.html', 'js/regole.js', 'js/demo.js', 'js/app.js']) assert.doesNotMatch(fs.readFileSync(new URL('../gestionale-zero/' + f, import.meta.url), 'utf8'), /supabase\.co|sb_publishable|fetch\(|\.\.\/GESTIONALE/);
});
