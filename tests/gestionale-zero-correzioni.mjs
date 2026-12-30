/* CORREZIONI: incassi scritti male, rimborsi di una parte, gruppi tra i bus, ricevute col numero. Database finto, nomi e importi inventati. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../gestionale-zero/js/regole.js';
import * as C from '../gestionale-zero/js/correzioni.js';
import * as RC from '../gestionale-zero/js/ricevute.js';
import * as W from '../gestionale-zero/js/scrivi.js';
import { componi } from '../gestionale-zero/js/veri.js';
import { righe, OGGI } from './gestionale-zero-righe.mjs';
const ORA = OGGI + 'T09:00:00.000Z', eq = x => String(x).replace(/^eq\./, '');
function finto(prima = () => {}) {
  const d = righe(), log = []; d.dg_zero_extra = []; prima(d); const no = m => { throw new Error(W.spiega(m)); };
  const conti = id => { const b = d.prenotazioni.find(b => b.id === id); b.pagato = Math.max(0, d.pagamenti.filter(p => p.prenotazione_id === id).reduce((a, p) => a + p.importo, 0)); return b; };
  const RPC = {
    dg_update_payment_v14(x) { const p = d.pagamenti.find(p => p.id === x.p_payment_id) || no('PAGAMENTO_NON_TROVATO'), b = conti(p.prenotazione_id), v = x.p_tipo === 'Rimborso' ? -x.p_importo : x.p_importo; if (b.totale > 0 && b.pagato - p.importo + v > b.totale) no('IMPORTO_SUPERIORE_AL_TOTALE'); Object.assign(p, { importo: v, tipo: x.p_tipo, metodo: x.p_metodo, metodo_pagamento: x.p_metodo, data_pagamento: x.p_data, note: x.p_note }); conti(b.id); },
    dg_change_payment_collector(x) { (x.p_kind === 'rental' ? d.noleggi_bus_pagamenti : d.pagamenti).find(p => p.id === x.p_payment_id).incassato_da_user_id = x.p_user_id; },
    dg_delete_payment(x) { const p = d.pagamenti.find(p => p.id === x.p_payment_id); d.pagamenti = d.pagamenti.filter(q => q !== p); d.economia_movimenti = d.economia_movimenti.filter(e => e.pagamento_id !== p.id); conti(p.prenotazione_id); },
    dg_register_payment(x) { const r = x.p_tipo === 'Rimborso', id = 'nuovo' + d.pagamenti.length; d.pagamenti.push({ id, prenotazione_id: x.p_booking_id, viaggio_id: 'v1', importo: r ? -x.p_importo : x.p_importo, tipo: x.p_tipo, stato: 'Registrato', metodo: x.p_metodo, created_at: ORA, data_pagamento: x.p_data, incassato_da_user_id: 'u-nic', receipt_number: 'DG-RIM-2026-0000009' }); conti(x.p_booking_id); },
    dg_save_booking_v13(x) { const b = d.prenotazioni.find(b => b.id === x.p_id); if (x.p_data.totale < b.pagato) no('TOTALE_INFERIORE_AL_PAGATO'); const { cliente_nome, ...y } = x.p_data; Object.assign(b, y); return { totale: b.totale }; },
    dg_reseat_bookings_multibus_v2(x) { const s = leggi(), P = C.pianoGruppo(s, { gita: 'v1', pren: x.p_booking_ids, a: x.p_target_trip_id, posti: x.p_target_seats.map(Number) }); for (const [L, bus] of [[P.vanno, P.a], [P.vengono, P.da]]) for (const p of L) { d.prenotazioni.find(b => b.id === p.id).viaggio_id = bus; d.prenotazione_posti = d.prenotazione_posti.filter(q => q.prenotazione_id !== p.id).concat(P.nuovi.get(p.id).map(n => ({ prenotazione_id: p.id, viaggio_id: bus, posto: String(n) }))); } },
    dg_generate_confirmation: () => ({})
  };
  const L = { leggi: async (t, o) => structuredClone(d[t].filter(r => Object.entries(o).every(([c, v]) => ['select', 'order'].includes(c) || r[c] === eq(v)))), rpc: async (n, x) => { log.push([n, x]); if (n === d.guasto) throw new Error('linea caduta'); return RPC[n](structuredClone(x)); } };
  const leggi = () => componi(structuredClone(d), OGGI).s; let k = 0;
  return { d, log, L, leggi, async fai(...ops) { const P = W.prepara(leggi(), ops, { chi: 'Nicola', ora: ORA, nuovoId: () => 'n' + ++k }), note = await W.invia(P.passi, L); return { note, atteso: P.s, s: leggi() }; } };
}
const vista = s => ({ pren: s.prenotazioni.map(p => [p.id, p.bus, p.posti.join(), p.totale, p.annullata, R.pagato(s, p.id)]).sort(), cassa: s.operatori.map(o => [o, R.cassa(s, o)]), mov: s.movimenti.filter(m => m.pren).map(m => [m.cent, m.metodo, m.giorno || R.giornoDi(m.ora), m.chi]).sort() }), torna = x => assert.deepEqual(vista(x.s), vista(x.atteso));
const come = (s, id, o = {}) => { const m = s.movimenti.find(m => m.id === id); return { mov: id, cent: m.cent, metodo: m.metodo, giorno: m.giorno, chi: m.chi, ...o }; }, ctx = (id = 'c1') => ({ chi: 'Nicola', ora: ORA, id });

test('correggere un incasso: importo, metodo, giorno e chi l’ha preso', async () => {
  const f = finto(d => { d.pagamenti.find(p => p.id === 'g2').note = 'Nota vecchia'; }), s = f.leggi(), prima = [R.cassa(s, 'Nicola'), R.cassa(s, 'Raffaele')];
  const x = await f.fai(C.correggi, come(s, 'g2', { cent: 1500, chi: 'Nicola' })); torna(x); assert.deepEqual([R.cassa(x.s, 'Nicola'), R.cassa(x.s, 'Raffaele')], [prima[0] + 1500, prima[1] - 1000]); assert.equal(R.residuo(x.s, R.prenDi(x.s, 'p2')), 500);
  assert.deepEqual(f.log.map(l => l[0]), ['dg_update_payment_v14', 'dg_change_payment_collector']); assert.deepEqual([f.log[0][1].p_tipo, f.log[0][1].p_note, f.log[0][1].p_importo], ['Acconto', 'Nota vecchia', 15]);
  const y = await f.fai(C.correggi, come(f.leggi(), 'g2', { metodo: 'POS', giorno: R.piuGiorni(OGGI, -1) })); torna(y); assert.equal(f.log.length, 3, 'chi non cambia non si riscrive');
});
test('solo chi ha preso i soldi: gli importi non si toccano, anche nei noleggi', async () => {
  const f = finto(); torna(await f.fai(C.correggi, come(f.leggi(), 'g1', { chi: 'Nicola' })).catch(e => { assert.match(e.message, /passaggio di quota/); return { s: f.leggi(), atteso: f.leggi() }; })); assert.equal(f.log.length, 0);
  torna(await f.fai(C.correggi, come(f.leggi(), 'g2', { chi: 'Nicola' }))); assert.deepEqual(f.log.map(l => l[0]), ['dg_change_payment_collector']); assert.equal(f.log[0][1].p_kind, 'trip');
  torna(await f.fai(C.correggi, { mov: 'n1p', chi: 'Nicola' })); assert.equal(f.log[1][1].p_kind, 'rental'); assert.throws(() => C.cancella(f.leggi(), { mov: 'n1p', motivo: 'Prova' }, ctx()), /noleggio non si cancella/);
});
test('che cosa non si può correggere', () => {
  const s = finto().leggi(), no = (o, re) => assert.throws(() => C.correggi(s, { ...come(s, 'g2'), ...o }, ctx()), re);
  no({}, /Non hai cambiato niente/); no({ cent: 2001 }, /più del totale/); no({ cent: 0 }, /importo valido/); no({ metodo: 'PayPal' }, /Scegli come/); no({ giorno: R.piuGiorni(OGGI, 1) }, /dopo oggi/); no({ chi: 'Altro' }, /Scegli chi/); no({ mov: 'g3' }, /PayPal/); no({ mov: 'e6' }, /non è un incasso/); no({ mov: 'boh' }, /non trovata/);
  assert.throws(() => C.correggi(s, come(s, 'g4', { cent: 1000 }), ctx()), /restituito più/); assert.throws(() => C.cancella(s, { mov: 'g4', motivo: 'Prova' }, ctx()), /restituito più/); assert.throws(() => C.cancella(s, { mov: 'g2', motivo: ' ' }, ctx()), /motivo/);
});
test('se un collega l’ha già cambiato non si scrive niente', async () => {
  for (const [k, cambia] of Object.entries({ importo: p => { p.importo = 12; }, chi: p => { p.incassato_da_user_id = 'u-nic'; }, sparito: (p, d) => { d.pagamenti = d.pagamenti.filter(q => q !== p); } })) {
    const f = finto(), P = W.prepara(f.leggi(), [C.correggi, come(f.leggi(), 'g2', { cent: 1500 }), ''], { chi: 'Nicola', ora: ORA, nuovoId: () => 'n' }); cambia(f.d.pagamenti.find(p => p.id === 'g2'), f.d); await assert.rejects(W.invia(P.passi, f.L), /Nel frattempo/, k); assert.equal(f.log.length, 0);
  }
});
test('se si ferma a metà dice che cosa è salvato', async () => { const f = finto(d => { d.guasto = 'dg_change_payment_collector'; }); await assert.rejects(f.fai(C.correggi, come(f.leggi(), 'g2', { cent: 1500, chi: 'Nicola' })), /Importo, metodo e giorno sono corretti\. Chi ha preso i soldi no: linea caduta/); });
test('cancellare un incasso sbagliato', async () => { const f = finto(), x = await f.fai(C.cancella, { mov: 'g2', motivo: 'Scritto due volte' }); torna(x); assert.equal(R.pagato(x.s, 'p2'), 0); assert.deepEqual(f.log, [['dg_delete_payment', { p_payment_id: 'g2', p_reason: 'Scritto due volte' }]]); });
test('avvisa se dopo quell’incasso la cassa è stata contata', () => { const s = finto().leggi(), m = id => s.movimenti.find(m => m.id === id); assert.equal(C.contataDopo(s, m('g4')), true); assert.equal(C.contataDopo(s, m('g1')), false); });
test('rimborso di una parte, abbassando il totale', async () => {
  const f = finto(), p = R.prenDi(f.leggi(), 'p1'), x = await f.fai(R.rimborsa, { pren: 'p1', cent: 1500, metodo: 'Contanti' }, '', R.modifica, { pren: 'p1', nome: p.nome, tel: p.tel, fermata: p.fermata, posti: p.posti, totale: 2500 }, ''); torna(x); assert.deepEqual([R.pagato(x.s, 'p1'), R.residuo(x.s, R.prenDi(x.s, 'p1'))], [2500, 0]); assert.deepEqual(f.log.slice(0, 2).map(l => l[0]), ['dg_register_payment', 'dg_save_booking_v13']);
  const g = finto(), y = await g.fai(R.rimborsa, { pren: 'p1', cent: 1500, metodo: 'POS' }, ''); torna(y); assert.equal(R.residuo(y.s, R.prenDi(y.s, 'p1')), 1500); assert.throws(() => R.rimborsa(g.leggi(), { pren: 'p1', cent: 2501, metodo: 'POS' }, ctx()), /più di quanto/);
});
test('un gruppo passa sull’altro bus, anche facendo cambio', async () => {
  const f = finto(), x = await f.fai(C.spostaGruppo, { gita: 'v1', pren: ['p2', 'p1'], a: 'v2', posti: [4, 1, 3] }); torna(x); const dove = id => { const p = R.prenDi(x.s, id); return [p.bus, p.posti.join()]; };
  assert.deepEqual([dove('p1'), dove('p2'), dove('p3')], [['v2', '1,3'], ['v2', '4'], ['v1', '3']]); assert.deepEqual(f.log[0], ['dg_reseat_bookings_multibus_v2', { p_booking_ids: ['p1', 'p2'], p_target_trip_id: 'v2', p_target_seats: ['1', '3', '4'] }]); assert.equal(f.log.filter(l => l[0] === 'dg_generate_confirmation').length, 3); assert.equal(R.pagato(x.s, 'p1'), 4000);
});
test('che cosa non si può spostare', () => {
  const s = finto().leggi(), no = (o, re) => assert.throws(() => C.pianoGruppo(s, { gita: 'v1', pren: ['p1'], a: 'v2', posti: [2, 3], ...o }), re); no({ pren: [] }, /Scegli chi/); no({ posti: [2] }, /Scegli 2 posti: adesso sono 1/); no({ posti: [2, 99] }, /non disponibile: 99/); no({ a: 'v1' }, /già su questo bus/); no({ pren: ['p1', 'p3'] }, /stesso bus/); no({ pren: ['p4'] }, /annullata/);
  no({ pren: ['p3'], a: 'v1', posti: [1] }, /non disponibile: 1/); no({ pren: ['p3'], a: 'v1', posti: [3] }, /tutto o niente/); s.gite.find(g => g.id === 'v1').chiusa = true; assert.throws(() => C.spostaGruppo(s, { gita: 'v1', pren: ['p1'], a: 'v2', posti: [2, 3] }, ctx()), /chiusa/);
});
test('se intanto uno dei due ha cambiato posto non parte niente', async () => { const f = finto(), P = W.prepara(f.leggi(), [C.spostaGruppo, { gita: 'v1', pren: ['p2'], a: 'v2', posti: [1] }, ''], { chi: 'Nicola', ora: ORA, nuovoId: () => 'n' }); f.d.prenotazione_posti.find(x => x.prenotazione_id === 'p3').posto = '7'; await assert.rejects(W.invia(P.passi, f.L), /Nel frattempo/); assert.equal(f.log.length, 0); });
test('la ricevuta porta il numero del database, e senza numero non lo inventa', () => {
  const s = finto(d => { d.pagamenti.find(p => p.id === 'g2').receipt_number = 'DG-2026-0000042'; }).leggi(), r = id => RC.ricevuta(s, s.movimenti.find(m => m.id === id)).righe; assert.deepEqual(r('g2')[0], ['Ricevuta numero', 'DG-2026-0000042']); assert.ok(!r('g4').some(x => /numero/.test(x[0])));
});
