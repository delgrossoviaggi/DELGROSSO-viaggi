/* PAYPAL SUI DATI VERI: commissioni, rimborsi e rimborso totale, con un database e una funzione PayPal finti. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../gestionale-zero/js/regole.js';
import * as PP from '../gestionale-zero/js/paypal.js';
import * as W from '../gestionale-zero/js/scrivi.js';
import { componi } from '../gestionale-zero/js/veri.js';
import { righe, OGGI } from './gestionale-zero-righe.mjs';
const ORA = OGGI + 'T09:00:00.000Z', comm = (rif, importo, tipo = 'Uscita') => ({ id: 'k' + rif, tipo, categoria: 'Commissioni PayPal', descrizione: 'Commissione', importo, metodo: 'PayPal', viaggio_id: 'v1', origine: 'paypal_commissione', riferimento: rif, created_at: ORA, data_movimento: OGGI });
const reso = d => { d.pagamenti.push({ id: 'g9', prenotazione_id: 'p3', viaggio_id: 'v1', importo: -20, tipo: 'Rimborso', stato: 'Registrato', metodo: 'PayPal', created_at: ORA, data_pagamento: OGGI }); d.economia_movimenti.push({ id: 'e99', tipo: 'Uscita', importo: 20, pagamento_id: 'g9', origine: 'automatico_pagamento', created_at: ORA }); d.prenotazioni.find(p => p.id === 'p3').pagato = 0; d.dg114_paypal_rimborsi = [{ refund_id: 'R1', capture_id: 'C1', pagamento_id: 'g9', importo: 20, stato: 'COMPLETED', chiesto_da_nome: 'Nicola', quando: ORA }]; return d; };
test('la commissione letta da PayPal è una spesa della gita e il confronto torna', () => {
  const d = righe(); d.economia_movimenti.push(comm('C1', .59)); const { s, confronto } = componi(d, OGGI), t = PP.conto(s).find(t => t.id === 'g3'); assert.equal(t.comm, 59); assert.equal(PP.saldo(s), 1941); assert.ok(PP.quadratura(s).torna); assert.deepEqual(confronto.righe.filter(r => !r.ok), []);
  const m = s.movimenti.find(m => m.id === 'kC1'); assert.deepEqual([m.tipo, m.categoria, m.gita, m.cent], ['spesa', PP.VOCE, 'v1', 59]); assert.ok(!confronto.note.some(n => /commissione/.test(n))); assert.ok(componi(righe(), OGGI).confronto.note.some(n => /senza commissione/.test(n)));
});
test('rimborso completato, commissione resa e rimborso in corso', () => {
  const d = reso(righe()); d.economia_movimenti.push(comm('C1', .59), comm('R1', .35, 'Entrata')); let { s, confronto } = componi(d, OGGI); assert.equal(PP.rimborsabile(s, 'p3'), 0); assert.equal(PP.saldo(s), -59 + 35); assert.ok(PP.quadratura(s).torna); assert.deepEqual(confronto.righe.filter(r => !r.ok), []); assert.equal(PP.conto(s).find(t => t.id === 'g9').da, 'Nicola');
  const e = righe(); e.dg114_paypal_rimborsi = [{ refund_id: 'R1', capture_id: 'C1', pagamento_id: null, importo: 20, stato: 'PENDING', quando: ORA }]; s = componi(e, OGGI).s; assert.equal(PP.rimborsabile(s, 'p3'), 0); assert.equal(R.pagato(s, 'p3'), 2000); assert.equal(PP.saldo(s), 2000);
});
const prova = async (d, opz, risposta) => { const s = componi(d, OGGI).s, log = [], P = W.prepara(s, [PP.rimborsaTutto, { pren: 'p3', cent: 2000, ...opz }, ''], { chi: 'Nicola', ora: ORA, nuovoId: () => 'n1' }); const L = { funzione: async (n, x) => { log.push([n, x]); return risposta(); }, rpc: async (n, x) => { log.push([n, x]); return {}; }, leggi: async (t, o) => d[t].filter(r => t === 'prenotazioni' ? r.id === o.id.slice(3) : r.prenotazione_id === o.prenotazione_id?.slice(3)) }; let nota, err; try { nota = await W.invia(P.passi, L); } catch (e) { err = e; } return { log, nota, err }; };
test('il rimborso totale chiede a PayPal la cifra confermata, poi annulla', async () => {
  let x = await prova(righe(), { annulla: true }, () => ({ success: true, reso: 20, attesa: false })); assert.equal(x.err, undefined); assert.deepEqual(x.log.map(l => l[0]), ['dg114-paypal-conti', 'dg_save_booking_v13']); assert.deepEqual(x.log[0][1], { action: 'rimborsa', bookingId: 'p3', cent: 2000 }); assert.equal(x.log[1][1].p_data.stato, 'Annullata');
  x = await prova(righe(), {}, () => ({ success: true, attesa: true })); assert.match(x.nota, /completando/); assert.equal(x.log.length, 1);
  x = await prova(righe(), { annulla: true }, () => { throw new Error('Il saldo PayPal non basta'); }); assert.match(x.err.message, /saldo/); assert.equal(x.err.rileggi, true); assert.equal(x.log.length, 1);
});
test('cifra cambiata, già rimborsato o senza PayPal: non parte niente', async () => {
  const p = (d, o) => () => W.prepara(componi(d, OGGI).s, [PP.rimborsaTutto, o, ''], { chi: 'Nicola', ora: ORA, nuovoId: () => 'n1' }); assert.throws(p(righe(), { pren: 'p3', cent: 1500 }), /importo è cambiato/); assert.throws(p(righe(), { pren: 'p3' }), /manca l’importo/); assert.throws(p(reso(righe()), { pren: 'p3', cent: 2000 }), /già stato rimborsato/); assert.throws(p(righe(), { pren: 'p1', cent: 2000 }), /non ha pagato con PayPal/);
});
test('somme per viaggio: ogni operazione in un gruppo solo e il totale è quello generale', () => {
  const d = reso(righe()); d.economia_movimenti.push(comm('C1', .59)); const s = componi(d, OGGI).s, V = PP.perViaggio(s), g = V.find(g => g.gita?.id === 'v1'); assert.deepEqual([g.incassi, g.rimborsi, g.commissioni, g.netto, g.quanti], [2000, 2000, 59, -59, 1]); assert.equal(V.reduce((a, g) => a + g.netto, 0), PP.saldo(s)); assert.equal(V.flatMap(g => g.tx).length, PP.conto(s).length);
  s.pp.conto.push({ id: 'X', tipo: 'pagamento', stato: 'COMPLETATO', lordo: 500, comm: 0, ora: ORA, nome: 'Altro' }, { id: 'Y', tipo: 'incasso', stato: 'IN_ATTESA', pren: 'p3', lordo: 700, comm: 0, ora: ORA, nome: 'Attesa' }); const W2 = PP.perViaggio(s); assert.equal(W2.at(-1).gita, undefined); assert.equal(W2.at(-1).uscite, 500); assert.equal(W2.find(g => g.gita?.id === 'v1').attesa, 700); assert.equal(W2.reduce((a, g) => a + g.netto, 0), PP.saldo(s)); assert.match(PP.viaggiExcel(s).split('\r\n').at(-1), /^Totale;;1;20,00;-0,59;-20,00;-5,00;-5,59$/);
});
