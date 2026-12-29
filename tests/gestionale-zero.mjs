// Regole del gestionale rifatto da zero (gestionale-zero/js/regole.js). Nessuna rete, solo dati finti.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as TB from '../gestionale-zero/js/tabelle.js';
import * as PO from '../gestionale-zero/js/posti.js';
import * as R from '../gestionale-zero/js/regole.js';
import { mappaGite, meteDi } from '../gestionale-zero/js/mappa.js';
import * as VV from '../gestionale-zero/js/vivo.js';
import { crea } from '../gestionale-zero/js/demo.js';
let k = 0;
const T = '2027-01-10T10:00:00Z', c = (chi = 'Nicola', ora = T) => ({ id: 'x' + (++k), chi, ora });
const MEZZI = [{ id: 'm1', nome: 'Uno', file: [[1, 2, 'aisle', 3, 4], [5, 6, 'empty', 'empty', 'door']] }, { id: 'm2', nome: 'Due', file: [[1, 2, 'aisle', 3, 4]] }];
const base = () => ({ operatori: ['Nicola', 'Raffaele'], mezzi: MEZZI, attesa: [], consensi: {}, prenotazioni: [], movimenti: [], registro: [], gite: ['a', 'b'].map(id => ({ id, nome: id, data: '2027-01-20', prezzo: 5000, bus: [{ id: 'b1', mezzo: 'm1' }], fermate: [{ nome: 'Foggia' }, { nome: 'Rotondo', prezzo: 6000 }], chiusa: false })) });
const pren = (s, o = {}, x = c()) => [R.prenota(s, { gita: 'a', bus: 'b1', nome: 'Prova Uno', fermata: 'Foggia', posti: [1, 2], ...o }, x), x.id];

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
  assert.equal(R.postiLiberi(s, 'a', 'b1').length, 6); assert.equal(R.contoGita(s, 'a').incassato, 2000);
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
  assert.deepEqual(p.posti, [3, 4]); assert.equal(p.totale, 12000); assert.equal(R.residuo(s, p), 9000); assert.equal(R.contoGita(s, 'a').incassato, 0);
});
test('cambia posti: stesso numero, anche riusando i propri', () => {
  let [s, id] = pren(base()); s = R.cambiaPosti(s, { pren: id, posti: [2, 3] }, c()); assert.deepEqual(R.prenDi(s, id).posti, [2, 3]);
  assert.throws(() => R.cambiaPosti(s, { pren: id, posti: [4] }, c()), /Scegli 2/);
});
test('gita chiusa bloccata, si riapre solo con un motivo', () => {
  let s = R.chiudiGita(base(), { gita: 'a' }, c()); assert.throws(() => pren(s), /chiusa/); assert.throws(() => R.riapriGita(s, { gita: 'a', motivo: '' }, c()), /motivo/);
  s = R.riapriGita(s, { gita: 'a', motivo: 'errore' }, c()); pren(s);
});
test('bus BIS: stesso numero su bus diversi, mezzo impegnato rifiutato, si toglie solo vuoto', () => {
  let [s] = pren(base()); s = R.aggiungiBus(s, { gita: 'a', mezzo: 'm2' }, c()); let id; [s, id] = pren(s, { bus: 'b2' });
  assert.equal(R.capienza(s, s.gite[0]), 10); assert.throws(() => R.aggiungiBus(s, { gita: 'a', mezzo: 'm2' }, c()), /già sulla gita/);
  assert.throws(() => R.aggiungiBus(s, { gita: 'b', mezzo: 'm2' }, c()), /impegnato/); assert.throws(() => R.togliBus(s, { gita: 'a', bus: 'b2' }, c()), /prenotazioni/);
  s = R.cambiaPosti(s, { pren: id, bus: 'b1', posti: [3, 4] }, c()); assert.equal(R.prenDi(s, id).bus, 'b1'); s = R.togliBus(s, { gita: 'a', bus: 'b2' }, c()); assert.equal(s.gite[0].bus.length, 1);
});
test('GT 63: 64 posti con quello accanto all\'autista, proposto per ultimo', async () => {
  const D = await import('../gestionale-zero/js/demo.js'), m = D.MEZZI.find(m => m.id === 'rosso'), xs = R.postiMezzo(m); assert.equal(xs.length, 64); assert.equal(xs.at(-1), 64); assert.equal(R.postiMezzo(D.MEZZI.find(m => m.id === 'bianco')).length, 64);
  let s = base(); s = { ...s, mezzi: [{ ...s.mezzi[0], davanti: 7 }, ...s.mezzi.slice(1)] }; assert.ok(!R.vicini(s, 'a', 'b1', 6).includes(7)); assert.equal(R.vicini(s, 'a', 'b1', 7).length, 7); assert.deepEqual(R.vicini(s, 'a', 'b1', 8), []);
  const [t] = pren(s, { posti: [1, 2, 3, 4, 5, 6] }); assert.deepEqual(R.vicini(t, 'a', 'b1', 1), [7]);
});

test('posti vicini: preferisce la coppia accanto e non propone posti occupati', () => {
  let s = base(); assert.deepEqual(R.vicini(s, 'a', 'b1', 2), [1, 2]); [s] = pren(s, { posti: [1] });
  assert.deepEqual(R.vicini(s, 'a', 'b1', 2), [3, 4]); assert.deepEqual(R.vicini(s, 'a', 'b1', 6), []); assert.equal(R.vicini(s, 'a', 'b1', 5).length, 5);
});
test('lista d’attesa, pareggio, andamento e clienti', () => {
  let s = R.inAttesa(base(), { gita: 'a', nome: 'Anna', tel: '555', quanti: 2 }, c()); s = R.togliAttesa(s, { id: s.attesa[0].id }, c()); assert.equal(s.attesa.length, 0);
  s.gite[0].costi = 12000; assert.equal(R.pareggio(s, 'a'), 3);
  [s] = pren(s, { tel: '555 1' }); [s] = pren(s, { tel: '5551', posti: [3] }, c('Nicola', '2027-01-12T10:00:00Z'));
  assert.deepEqual(R.andamento(s, 'a', '2027-01-12').map(x => x.tot), [2, 2, 3]); assert.equal(R.clienti(s).length, 1); assert.equal(R.clienti(s)[0].gite, 2);
});
test('previsione, weekend liberi, simulatore e pubblico con consenso', () => {
  let [s] = pren(base(), { tel: '555 1', consenso: true }, c('Nicola', '2027-01-10T10:00:00Z')); [s] = pren(s, { gita: 'b', tel: '555 2', nome: 'Senza Consenso' });
  const p = R.previsione(s, 'a', '2027-01-10'); assert.equal(p.ora, 2); assert.equal(p.previsti, 5); assert.equal(p.stato, 'spingi');
  assert.equal(R.previsione(base(), 'a', '2027-01-10').previsti, 0);
  assert.deepEqual(R.pubblico(s, 'b').map(x => x.k), ['5551']); assert.equal(R.pubblico(s, 'a').length, 0);
  s = R.consenso(s, { k: '5551', si: false }, c()); assert.equal(R.pubblico(s, 'b').length, 0);
  s.gite[0].data = '2027-01-17'; assert.deepEqual(R.weekendLiberi(s, '2027-01-11', '2027-01-31'), ['2027-01-23', '2027-01-30']);
  assert.deepEqual(R.simula({ prezzo: 5000, persone: 40, fissi: 150000, testa: 1000 }), { incasso: 200000, utile: 10000, pareggio: 38 });
});
test('dati finti: nessun posto doppio, nessun pagato oltre il totale', () => {
  const s = crea('2026-12-27');
  for (const g of s.gite) { const v = R.attive(s, g.id).flatMap(p => p.posti.map(n => p.bus + ':' + n)); assert.equal(new Set(v).size, v.length); }
  for (const p of s.prenotazioni) assert(R.pagato(s, p.id) <= p.totale);
});
test('separato dal gestionale attuale: nessun indirizzo o chiave del database', () => {
  for (const f of ['index.html', 'js/regole.js', 'js/demo.js', 'js/gestione.js', 'js/ufficio.js']) assert.doesNotMatch(fs.readFileSync(new URL('../gestionale-zero/' + f, import.meta.url), 'utf8'), /supabase\.co|sb_publishable|fetch\(|\.\.\/GESTIONALE/);
});

/* ---------- viaggi, conti, flotta, scadenze, calendario ---------- */
const M = await import('../gestionale-zero/js/gestione.js');
const piena = () => ({ ...base(), autisti: [{ id: 'u1', nome: 'Aldo' }], noleggi: [], scadenze: [], fermi: [], imp: { kmLitro: 4, gasolio: 200 } });
const G0 = { nome: 'Roma', data: '2027-02-06', prezzo: 5000, mezzo: 'm1', fermate: [{ nome: 'Foggia', ora: '06:30' }, { nome: 'Rotondo', ora: '05:10', prezzo: 6000 }], previsti: { Carburante: 40000 }, minimo: 40, inclusi: ['Colazione'] };
test('viaggio: si crea, ordina le fermate, rifiuta bus occupato e date sbagliate', () => {
  const x = c(); let s = M.salvaGita(piena(), G0, x); const g = R.gitaDi(s, x.id);
  assert.deepEqual([g.fermate[0].nome, g.costi], ['Rotondo', 40000]);
  assert.throws(() => M.salvaGita(s, { ...G0, nome: 'Bari' }, c()), /occupato.*Roma/); s = M.salvaGita(s, { ...G0, nome: 'Bari', mezzo: 'm2' }, c());
  assert.throws(() => M.salvaGita(s, { ...G0, data: '2027-01-01' }, c()), /oggi in poi/); assert.throws(() => M.salvaGita(s, { ...G0, data: '2027-03-06', fine: '2027-03-05' }, c()), /ritorno/);
});
test('viaggio: la modifica rispetta chi ha già prenotato', () => {
  const x = c(); let s = M.salvaGita(piena(), G0, x), y = c(); s = R.prenota(s, { gita: x.id, bus: 'b1', nome: 'Prova', fermata: 'Foggia', posti: [5] }, y);
  s = M.salvaGita(s, { ...G0, id: x.id, prezzo: 7000 }, c()); assert.equal(R.prenDi(s, y.id).totale, 5000); assert.equal(R.gitaDi(s, x.id).prezzo, 7000);
  assert.throws(() => M.salvaGita(s, { ...G0, id: x.id, fermate: [{ nome: 'Rotondo' }] }, c()), /Foggia/); assert.throws(() => M.salvaGita(s, { ...G0, id: x.id, mezzo: 'm2' }, c()), /mancano posti/);
  s = R.incassa(s, { pren: y.id, cent: 2000, metodo: 'POS' }, c()); s = M.annullaGita(s, { gita: x.id, motivo: 'Neve' }, c()); assert.equal(R.daFare(s, '2027-01-10').find(f => f.tipo === 'rimborso').cent, 2000);
});
test('conti: entrate, uscite, voci, annullo e cassa', () => {
  let [s, id] = pren(piena()); s = R.incassa(s, { pren: id, cent: 10000, metodo: 'Contanti' }, c());
  const x = c(); s = M.registra(s, { tipo: 'spesa', categoria: 'Officina', cent: 3000, metodo: 'Contanti', mezzo: 'm1' }, x); s = M.registra(s, { tipo: 'entrata', categoria: 'Altro', cent: 500, metodo: 'Contanti', giorno: '2026-12-30' }, c());
  let p = M.periodo(s, '2027-01-01', '2027-01-31'); assert.deepEqual([p.entrate, p.uscite, p.utile], [10000, 3000, 7000]); assert.equal(R.cassa(s, 'Nicola'), 7500);
  assert.deepEqual(M.mesi(s, '2027-01', 2).map(m => m.utile), [500, 7000]);
  s = M.annullaMovimento(s, { id: x.id }, c()); assert.equal(M.periodo(s, '2027-01-01', '2027-01-31').uscite, 0); assert.equal(R.cassa(s, 'Nicola'), 10500);
  assert.throws(() => M.registra(s, { tipo: 'spesa', categoria: 'Officina', cent: 1, metodo: 'POS', giorno: '2027-02-01' }, c()), /futuro/);
  s = M.registra(s, { tipo: 'spesa', categoria: 'Altro', cent: 1250, metodo: 'POS', nota: '=1+1; "x"' }, c()); assert.match(M.csv(s, '2027-01-01', '2027-01-31'), /"'=1\+1; ""x""".*-12,50/);
});
test('noleggi: il preventivo non blocca il bus, la conferma sì', () => {
  const N = { cliente: 'Scuola', percorso: 'Matera', da: '2027-01-20', a: '2027-01-21', mezzo: 'm1', importo: 90000 }, x = c(); let s = M.salvaNoleggio(piena(), N, x);
  assert.throws(() => M.statoNoleggio(s, { id: x.id, stato: 'confermato' }, c()), /occupato/); assert.throws(() => M.incassaNoleggio(s, { id: x.id, cent: 1, metodo: 'POS' }, c()), /occupato/); assert.throws(() => M.incassaNoleggio(s, { id: x.id, cent: 90001, metodo: 'POS' }, c()), /supera/);
  const y = c(); s = M.salvaNoleggio(s, { ...N, da: '2027-01-25', a: '', confermato: true }, y); s = M.incassaNoleggio(s, { id: y.id, cent: 40000, metodo: 'Bonifico' }, c()); assert.equal(M.residuoNoleggio(s, s.noleggi[1]), 50000);
  assert.throws(() => M.fermaMezzo(s, { mezzo: 'm1', da: '2027-01-24', a: '2027-01-26', motivo: 'Freni' }, c()), /occupato/);
});
test('scadenze: avviso sulla gita a rischio, rinnovo e costo nei conti', () => {
  const x = c(); let s = M.nuovaScadenza(piena(), { tipo: 'Assicurazione', mezzo: 'm1', data: '2027-01-15', ogni: 12 }, x), [z] = M.scadenze(s, '2027-01-10');
  assert.deepEqual([z.stato, z.giorni, z.rischio.nome], ['vicina', 5, 'a']);
  s = M.scadenzaFatta(s, { id: x.id, cent: 80000, metodo: 'Bonifico' }, c()); assert.equal(s.scadenze[0].data, '2028-01-15'); assert.equal(M.scadenze(s, '2027-01-10')[0].rischio, null); assert.equal(M.schedaMezzo(s, 'm1', '2027-01-10').spese, 80000);
  const y = c(); s = M.nuovaScadenza(s, { tipo: 'Pagamento', nota: 'Hotel', data: '2027-01-12' }, y); s = M.scadenzaFatta(s, { id: y.id }, c()); assert.equal(s.scadenze.length, 1);
  assert.equal(M.piuMesi('2027-01-31', 1), '2027-02-28');
});
test('calendario: feste, settimane e giorni liberi', () => {
  assert.deepEqual([M.pasqua(2026), M.pasqua(2027), M.pasqua(2028)], ['2026-04-05', '2027-03-28', '2028-04-16']); assert.equal(M.festa('2027-03-29'), 'Pasquetta');
  assert.equal(M.settimane('2027-02').length, 4); assert.equal(M.settimane('2027-01')[0][0], '2026-12-28');
  assert.deepEqual(M.giorniLiberi(piena(), '2027-01-04', '2027-01-10'), ['2027-01-06', '2027-01-09', '2027-01-10']); assert.equal(M.delGiorno(piena(), '2027-01-20').length, 2);
});
test('locandine: lo sfondo è quello del posto, il ripiego viene segnalato, ogni foto ha autore e file', async () => {
  const { SFONDI, sfondoDi } = await import('../gestionale-zero/js/sfondi.js'), { stat } = await import('node:fs/promises'), q = (nome, sfondo) => { const x = sfondoDi({ nome, sfondo }, M.tema(nome)); return [x.id, x.preciso]; };
  assert.deepEqual(q('Napoli e San Gregorio'), ['napoli', true]); assert.deepEqual(q('Carnevale di Venezia'), ['venezia', true]); assert.deepEqual(q('Assisi e Spello'), ['assisi', true]);
  assert.deepEqual(q('Campitello sulla neve'), ['neve', false]); assert.deepEqual(q('Loreto'), ['toscana', false]); assert.deepEqual(q('Loreto', 'roma'), ['roma', true]);
  for (const [k, x] of Object.entries(SFONDI)) { assert.ok(x.autore && x.titolo && x.url.startsWith('https://www.flickr.com/'), k); for (const p of ['', 'mini-']) assert.ok((await stat(new URL(`../gestionale-zero/sfondi/${p}${k}.webp`, import.meta.url))).size > 1500); }
});
test('locandine: ogni bus ha la sua scena, di giorno e di notte, con i file al loro posto', async () => {
  const { SCENE, scenaDi } = await import('../gestionale-zero/js/scene.js'), { stat } = await import('node:fs/promises'), L = ['rossa', 'bianca', 'grigia', 'limo'];
  assert.deepEqual(scenaDi(['rossa'], false), { a: 'rosso-g', b: null }); assert.deepEqual(scenaDi(['bianca'], true), { a: 'bianco-n', b: null }); assert.equal(scenaDi([], false), null);
  for (const n of [false, true]) for (const a of L) for (const b of L) { const x = scenaDi([a, b], n); for (const [p, k] of [['scena', x.a], x.b && ['solo', x.a], x.b && ['solo', x.b]].filter(Boolean)) { assert.ok(SCENE[k], k); assert.ok((await stat(new URL(`../gestionale-zero/sfondi/${p}-${k}.webp`, import.meta.url))).size > 9000); } }
});
test('locandina allegata: resta alla sua gita, avvisa quando cambiano i dati, si toglie', async () => {
  const { crea } = await import('../gestionale-zero/js/demo.js'), c = () => ({ id: String(Math.random()), chi: 'Nicola', ora: '2026-12-27T10:00:00Z' }), s0 = crea('2026-12-27'), id = s0.gite.find(g => /Venezia/.test(g.nome)).id;
  let s = M.allegaLocandina(s0, { gita: id, foto: 'data:image/jpeg;base64,AA' }, c()); assert.equal(s.gite.find(g => g.id === id).allegata, 'data:image/jpeg;base64,AA'); assert.equal(s.gite.filter(g => g.allegata).length, 1); assert.equal(M.allegataSuperata(s, id), false);
  s = M.sfondoGita(s, { gita: id, sfondo: 'roma' }, c()); assert.equal(M.allegataSuperata(s, id), false);
  const v = structuredClone(s), g = v.gite.find(g => g.id === id); g.fermate[0].prezzo = 9900; g.prezzo = 9900; assert.equal(M.allegataSuperata(v, id), true);
  s = M.allegaLocandina(s, { gita: id, foto: '' }, c()); assert.equal(M.allegataSuperata(s, id), false); assert.ok(!s.gite.find(g => g.id === id).allegata);
});
test('locandina: momento, prezzi per fermata e testo senza dati inventati', () => {
  const x = c(); let s = M.salvaGita(piena(), { ...G0, nome: 'Campitello sulla neve' }, x); assert.equal(M.momento(s, x.id).k, 'ultimi'); const t = M.testoPost(s, x.id);
  assert.match(t, /restano 6 posti/); assert.match(t, /50 € a persona da Foggia/); assert.match(t, /60 € a persona da Rotondo/); assert.match(t, /05:10 Rotondo/); assert.equal(M.tema('Campitello sulla neve'), 'neve');
  s = R.prenota(s, { gita: x.id, bus: 'b1', nome: 'Tutti', fermata: 'Foggia', posti: [1, 2, 3, 4, 5, 6] }, c()); assert.match(M.testoPost(s, x.id), /completo/);
});
test('la demo completa si costruisce in ogni giorno dell’anno', () => { for (const d of ['2027-01-01', '2027-02-28', '2027-07-15', '2027-12-31']) { const s = crea(d); assert.ok(M.scadenze(s, d).length > 5); assert.ok(M.periodo(s, R.piuGiorni(d, -30), d).lista.length); } });

/* ---------- economia e assistente ---------- */
const E = await import('../gestionale-zero/js/economia.js'), AI = await import('../gestionale-zero/js/assistente.js');
test('quadro della gita: ricavi, previsto e speso, margine', () => {
  const x = c(); let s = M.salvaGita(piena(), { ...G0, previsti: { Carburante: 10000, Autista: 5000 } }, x); [s] = pren(s, { gita: x.id, posti: [1, 2, 3, 4] }); s = M.registra(s, { tipo: 'spesa', categoria: 'Carburante', cent: 12000, metodo: 'POS', gita: x.id }, c());
  let q = E.quadroGita(s, x.id, '2027-01-10'); assert.deepEqual([q.ricavi, q.costi, q.utile, q.aTesta], [20000, 17000, 3000, 4250]); assert.equal(q.margine, .15);
  s = M.registra(s, { tipo: 'spesa', categoria: 'Autista', cent: 4000, metodo: 'POS', gita: x.id }, c()); assert.equal(E.quadroGita(s, x.id, '2027-03-01').costi, 16000); assert.match(E.controlli(s, '2027-01-10').esito.map(v => v.d).join(), /Carburante: spesi 120\s€/);
  assert.equal(E.prezzoConsigliato(80000, 40, .2), 2500); assert.equal(E.prezzoConsigliato(80364, 40, .25), 2700);
});
test('conta di cassa: la differenza riallinea i contanti e resta scritta', () => {
  let [s, id] = pren(piena()); s = R.incassa(s, { pren: id, cent: 5000, metodo: 'Contanti' }, c()); s = E.contaCassa(s, { contati: 4750 }, c()); assert.equal(R.cassa(s, 'Nicola'), 4750); assert.equal(s.conte[0].diff, -250); s = E.contaCassa(s, { contati: 4750 }, c()); assert.equal(s.movimenti.length, 2);
});
test('IVA, soldi in arrivo e doppioni', () => {
  assert.deepEqual([E.scorpora(12200, 22), E.scorpora(11000, 10), E.scorpora(999, 22)], [2200, 1000, 180]); let s = piena(); const o = { tipo: 'spesa', categoria: 'Officina', cent: 12200, metodo: 'POS', iva: '22' }; s = M.registra(s, o, c()); s = M.registra(s, o, c());
  assert.deepEqual(E.ivaPeriodo(s, '2027-01-01', '2027-01-31'), [{ segno: -1, aliquota: 22, totale: 24400, iva: 4400 }]); assert.match(E.controlli(s, '2027-01-10').esito[0].t, /due volte/);
  s = M.nuovaScadenza(s, { tipo: 'Bollo', mezzo: 'm1', data: '2027-01-30', importo: 30000 }, c()); [s] = pren(s); const z = E.soldiInArrivo(s, '2027-01-10'); assert.deepEqual([z.entrano, z.escono, z.saldo], [10000, 30000, -20000]);
});
test('i conti quadrano su tutta la demo: voci, metodi, casse e mesi danno lo stesso totale', () => {
  const g = '2026-12-27', s = crea(g), p = M.periodo(s, '2000-01-01', g), som = (xs, f) => xs.reduce((a, x) => a + f(x), 0); assert.equal(som(p.voci, v => v.segno * v.cent), p.utile); const me = E.perMetodo(s, '2000-01-01', g); assert.equal(som(me, m => m.entrate - m.uscite), p.utile);
  assert.equal(som(s.operatori, o => R.cassa(s, o)), me[0].entrate - me[0].uscite); assert.equal(som(M.mesi(s, '2026-12', 24), m => m.utile), p.utile); assert.ok(!E.controlli(s, g).esito.some(x => x.grave));
});
test('assistente: capisce le frasi comuni e non inventa', () => {
  const g = '2026-12-27', s = crea(g), k = t => AI.capisci(t, s, g);
  assert.deepEqual(k('Prenota Anna Neri, 2 posti per Roma da Foggia, acconto 20 euro in contanti').d, { gita: 'roma', nome: 'Anna Neri', tel: '', quanti: 2, fermata: 'Foggia', cent: 2000, metodo: 'Contanti' });
  assert.deepEqual(k('Buongiorno sono Lucia De Santis, vorrei prenotare tre posti per Campitello da San Severo. 333 1234567').d, { gita: 'neve', nome: 'Lucia De Santis', tel: '333 1234567', quanti: 3, fermata: 'San Severo', cent: 0, metodo: '' });
  let x = k('Spesa 1.250,50 euro gasolio con il bus rosso pagato con carta'); assert.deepEqual([x.k, x.d.cent, x.d.categoria, x.d.mezzo, x.d.metodo], ['spesa', 125050, 'Carburante', 'rosso', 'POS']);
  x = k('nuova gita a Matera il 13 marzo 45 euro'); assert.deepEqual([x.k, x.d.nome, x.d.data, x.d.prezzo], ['gita', 'Matera', '2027-03-13', 4500]);
  const p = s.prenotazioni.find(p => p.gita === 'napoli' && R.residuo(s, p) > 0); x = k(`incassa ${p.nome} Napoli`); assert.deepEqual([x.k, x.d.id, x.d.cent], ['incassa', p.id, R.residuo(s, p)]);
  assert.match(k('Chi deve ancora pagare?').t, /da \d+ prenotazioni/); assert.match(k('Quanto ho guadagnato questo mese?').t, /dicembre 2026: entrate/); assert.equal(k('scrivi una poesia'), null); assert.equal(k('Quale gita rende meno e cosa faresti?'), null);
  assert.throws(() => AI.pulisci('cancella', {}, s), /non prevista/); assert.deepEqual(AI.pulisci('spesa', { euro: '12.5', voce: 'Inventata', bus: 'x', data: 'ieri' }, s).d, { cent: 1250, categoria: 'Altro', nota: '', giorno: '', metodo: '', gita: '', mezzo: '', iva: '' });
});

test('modelli 3D: ogni bus ha forma e quattro tele, con le ruote giuste', async () => {
  const { stat } = await import('node:fs/promises'), base = new URL('../gestionale-zero/modelli/', import.meta.url);
  for (const [forma, assi] of [['gt53', 2], ['gt63', 3], ['limo', 2]]) { const d = (await import(new URL(`${forma}.js`, base))).default; assert.equal(d.ruote.length, assi); for (const p of ['muso', 'sx', 'dx', 'coda', 'tetto']) assert.equal(Buffer.from(d.pezzi[p].p, 'base64').length, d.pezzi[p].r * d.pezzi[p].c * 6); }
  for (const b of ['rosso', 'bianco', 'gt53', 'limo']) for (const p of ['muso', 'sx', 'dx', 'coda']) assert.ok((await stat(new URL(`${b}-${p}.webp`, base))).size > 2000);
});

/* ---------- PayPal, accesso e ufficio ---------- */
const PP = await import('../gestionale-zero/js/paypal.js'), U = await import('../gestionale-zero/js/ufficio.js'), AC = await import('../gestionale-zero/js/accesso.js');
const OGGI = '2026-12-27', cx = (chi = 'Nicola') => c(chi, OGGI + 'T18:00:00Z'), pronto = () => PP.aggiorna(crea(OGGI), {}, cx());
test('PayPal: lordo, commissione e netto entrano nei conti una volta sola e i due lati tornano', () => {
  const s0 = crea(OGGI), prima = PP.quadratura(s0); assert.equal(prima.torna, false); assert.equal(prima.mancano.length, 1);
  const s = pronto(), q = PP.quadratura(s); assert.ok(q.torna); assert.equal(q.registrato, PP.saldo(s)); assert.equal(PP.aggiorna(s, {}, cx()).movimenti.length, s.movimenti.length);
  for (const t of PP.conto(s).filter(t => t.tipo === 'incasso' && t.stato === 'COMPLETATO')) { assert.equal(s.movimenti.find(m => m.id === t.id).cent, t.lordo); assert.equal(s.movimenti.find(m => m.id === t.id + ':c').cent, t.comm); }
  const X = PP.riepilogo(s, '2000-01-01', OGGI); assert.equal(X.incassi - X.commissioni - X.rimborsi - X.pagamenti - X.bonifici, X.netto); assert.equal(s.pp.partenza + X.netto, PP.saldo(s));
  const attesa = PP.conto(s).find(t => t.stato === 'IN_ATTESA'); assert.ok(!s.movimenti.some(m => m.tx === attesa.id)); assert.equal(R.pagato(s, attesa.pren), R.pagatoAltrove(s, attesa.pren));
});
test('PayPal: il rimborso totale compare da tutte e due le parti, una volta sola, e la commissione resta spesa', () => {
  const s = pronto(), t = PP.conto(s).find(t => t.tipo === 'incasso' && t.stato === 'COMPLETATO' && !PP.rimborsato(s, t.id)), x = PP.preparaRimborso(s, t.pren, OGGI), k = cx(); assert.equal(x.no, ''); assert.equal(x.cent, t.lordo);
  const n = PP.rimborsaTutto(s, { pren: t.pren, cent: x.cent, annulla: true }, k); assert.equal(PP.saldo(n), PP.saldo(s) - t.lordo); assert.equal(PP.rimborsato(n, t.id), t.lordo); assert.equal(R.pagato(n, t.pren), R.pagatoAltrove(s, t.pren)); assert.ok(R.prenDi(n, t.pren).annullata); assert.ok(PP.quadratura(n).torna); assert.ok(n.movimenti.some(m => m.id === t.id + ':c' && m.tipo === 'spesa'));
  assert.equal(PP.rimborsaTutto(n, { pren: t.pren }, k), n); assert.throws(() => PP.rimborsaTutto(n, { pren: t.pren }, cx()), /già stato rimborsato/); assert.throws(() => PP.rimborsaTutto(s, { pren: t.pren, cent: 1 }, cx()), /cambiato/);
  assert.throws(() => R.rimborsa(s, { pren: t.pren, cent: t.lordo, metodo: 'Contanti' }, cx()), /PayPal/); assert.throws(() => M.annullaMovimento(s, { id: t.id }, cx()), /PayPal/); assert.match(PP.preparaRimborso(s, t.pren, '2027-12-01').no, /180/);
  const povero = structuredClone(s); povero.pp.partenza -= PP.saldo(s); assert.match(PP.preparaRimborso(povero, t.pren, OGGI).no, /non basta/);
});
test('PayPal non tocca i contanti né le quote; il trasferimento in banca cambia solo posto', () => {
  const s = pronto(), n = U.simulaSito(s, {}, cx()); assert.ok(PP.quadratura(n).torna); assert.deepEqual(E.doveSono(n).contanti, E.doveSono(s).contanti); assert.deepEqual(U.quoteAnno(n, '2026').tot, U.quoteAnno(s, '2026').tot);
  assert.equal(M.segno({ tipo: 'trasferimento' }), 0); assert.equal(E.banca(E.allineaBanca(s, { saldo: 123456 }, cx())), 123456);
});
test('quote e compensi: passare la quota non muove contanti, pagare il compenso sì', () => {
  const s = pronto(), q = U.quoteGita(s, 'napoli').q, n = U.passaQuota(s, { gita: 'napoli', a: 'Raffaele', cent: 1000 }, cx()), v = U.quoteGita(n, 'napoli').q; assert.equal(v.Nicola, q.Nicola - 1000); assert.equal(v.Raffaele, q.Raffaele + 1000); assert.equal(R.cassa(n, 'Nicola'), R.cassa(s, 'Nicola')); assert.throws(() => U.passaQuota(n, { gita: 'napoli', a: 'Raffaele', cent: v.Nicola + 1 }, cx()), /più bassa/);
  const p = U.pagaCompenso(s, { id: 'cm1' }, cx()); assert.equal(R.cassa(p, 'Nicola'), R.cassa(s, 'Nicola') + 5000); assert.equal(R.cassa(p, 'Raffaele'), R.cassa(s, 'Raffaele') - 5000); assert.throws(() => U.pagaCompenso(p, { id: 'cm1' }, cx()), /già pagato/);
});
test('notifiche: un avviso per chi prenota e uno per chi paga, dal sito e dal collega', async () => {
  const P = await import('../gestionale-zero/js/posti.js'), di = (s, io) => U.notifiche(s, OGGI, io), ids = (s, io) => new Set(di(s, io).map(n => n.id)), nuovi = (a, b, io) => di(b, io).filter(n => !ids(a, io).has(n.id)).map(n => n.tipo).sort();
  const s = pronto(), a = U.simulaSito(s, { paga: false }, cx()); assert.deepEqual(nuovi(s, a, 'Nicola'), ['prenotazioni']);
  const p = U.chiPaga(a, OGGI); assert.equal(p.id, a.prenotazioni.at(-1).id); const b = P.pagaOnline(a, { pren: p.id, fonte: 'card' }, cx()); assert.deepEqual(nuovi(a, b, 'Nicola'), ['pagamenti']); assert.equal(R.residuo(b, R.prenDi(b, p.id)), 0);
  assert.deepEqual(nuovi(s, U.simulaSito(s, {}, cx()), 'Raffaele'), ['pagamenti', 'prenotazioni']);
  const c = { ...cx(), chi: 'Raffaele' }, i = R.incassa(a, { pren: p.id, cent: 1000, metodo: 'Contanti' }, c); assert.deepEqual(nuovi(a, i, 'Nicola'), ['pagamenti']); assert.deepEqual(nuovi(a, i, 'Raffaele'), []); assert.match(di(i, 'Nicola').find(n => n.id === 'm:' + c.id).d, /Contanti, registrato da Raffaele/);
});
test('notifiche: nascono dai dati, si leggono, e spariscono quando la cosa è risolta', () => {
  const s = pronto(), N = U.notifiche(s, OGGI); assert.ok(N.length > 5); assert.equal(new Set(N.map(n => n.id)).size, N.length); assert.equal(U.notifiche(U.segnaLette(s, N.map(n => n.id)), OGGI).filter(n => !n.letta).length, 0);
  assert.ok(!U.notifiche(U.risolviGuasto(s, { id: 'gu1' }, cx()), OGGI).some(n => n.id === 'g:gu1')); assert.ok(!U.notifiche(U.impostaAvviso(s, { tipo: 'pagamenti', si: false }, cx()), OGGI).some(n => n.tipo === 'pagamenti'));
});
test('partenze: un guasto grave è rosso; fornitore pagato entra una volta nelle spese', () => {
  const s = U.nuovoGuasto(pronto(), { mezzo: 'gt53', testo: 'Freni', grave: true }, cx()), g = R.gitaDi(s, 'venezia'); assert.ok(U.semaforo(s, g, OGGI).rosso.some(t => /freni/.test(t)));
  const k = cx(), p = U.pagaCosto(s, { id: 'co1', metodo: 'Bonifico' }, k); assert.equal(R.contoGita(p, 'napoli').spese, R.contoGita(s, 'napoli').spese + 12000); assert.throws(() => U.pagaCosto(p, { id: 'co1', metodo: 'Bonifico' }, cx()), /già pagato/); assert.ok(U.daPagare(M.annullaMovimento(p, { id: k.id }, cx()), p.costi[0]));
});
test('accesso di prova: serve nome e password', () => { assert.equal(AC.verifica(['Nicola', 'Raffaele'], ' NICOLA ', 'prova'), 'Nicola'); assert.throws(() => AC.verifica(['Nicola'], 'nicola', 'altro')); assert.throws(() => AC.verifica(['Nicola'], 'mario', 'prova')); });
const bp = () => { const s = pronto(); for (const g of s.gite) for (const b of g.bus) delete b.pianta; return s; };
test('piantina: numeri da 1 a N, rinumera, e chi ha prenotato non resta mai senza posto', () => {
  const s = bp(), g = s.gite.find(g => !g.chiusa && R.attive(s, g.id).length), b = g.bus[0], x = PO.pianta(R.mezzoDi(s, b)), p = R.sulBus(s, g.id, b.id)[0], n = p.posti[0];
  PO.verifica(x); const buco = structuredClone(x); buco.file = buco.file.map(r => r.map(c => c === n ? 'empty' : c)); if (buco.davanti === n) buco.davanti = 0;
  assert.throws(() => PO.verifica(buco), /Manca il numero|almeno/); PO.verifica(PO.rinumera(buco));
  const bl = { ...structuredClone(x), bloccati: [n] }; assert.ok(PO.effetti(s, { mezzo: b.mezzo, pianta: bl }).senza.length); assert.throws(() => PO.pubblica(s, { mezzo: b.mezzo, pianta: bl }, cx()), /resterebbe senza/);
  const lib = R.postiLiberi(s, g.id, b.id)[0], q = PO.pubblica(s, { gita: g.id, bus: b.id, pianta: { ...x, bloccati: [lib] } }, cx()), c2 = R.capienza(q, R.gitaDi(q, g.id));
  assert.equal(c2, R.capienza(s, g) - 1); assert.ok(!R.postiLiberi(q, g.id, b.id).includes(lib)); assert.equal(R.capienza(PO.togliPianta(q, { gita: g.id, bus: b.id }, cx()), R.gitaDi(s, g.id)), R.capienza(s, g));
  const piu = structuredClone(x), tot = R.postiMezzo(R.mezzoDi(s, { mezzo: b.mezzo })).length; piu.file.push([tot + 1, 'empty', 'aisle', 'empty', 'empty']); assert.equal(R.postiMezzo(R.mezzoDi(PO.pubblica(s, { mezzo: b.mezzo, gita: '', bus: '', pianta: piu }, cx()), { mezzo: b.mezzo })).length, tot + 1);
  const giro = structuredClone(x), i = giro.file.findIndex(r => r.includes(n)); if (i >= 0) { const j = giro.file[i].indexOf(n), k2 = giro.file[i].findIndex((c, k) => k !== j && Number.isInteger(c)); [giro.file[i][j], giro.file[i][k2]] = [giro.file[i][k2], giro.file[i][j]]; const e = PO.effetti(s, { gita: g.id, bus: b.id, pianta: giro }); assert.equal(e.senza.length, 0); assert.ok(e.spostati.some(v => v.p.id === p.id)); }
});
test('posti riservati: tolti dalla vendita, senza soldi, e si liberano', () => {
  const s = bp(), g = s.gite.find(g => !g.chiusa && R.postiLiberi(s, g.id, g.bus[0].id).length), b = g.bus[0], n = R.postiLiberi(s, g.id, b.id)[0], q = PO.riserva(s, { gita: g.id, bus: b.id, posti: [n], nota: 'Accompagnatore' }, cx());
  assert.equal(R.capienza(q, R.gitaDi(q, g.id)), R.capienza(s, g) - 1); assert.deepEqual(R.contoGita(q, g.id), R.contoGita(s, g.id)); assert.throws(() => R.prenota(q, { gita: g.id, bus: b.id, nome: 'Prova Uno', fermata: g.fermate[0].nome, posti: [n] }, cx())); assert.throws(() => PO.riserva(q, { gita: g.id, bus: b.id, posti: [n] }, cx()), /Non è libero/);
  assert.ok(R.postiLiberi(PO.liberaRiservato(q, { gita: g.id, bus: b.id, posto: n }, cx()), g.id, b.id).includes(n));
});
test('pagamento dal link: salda il residuo una volta sola, con la commissione, e i conti tornano', () => {
  const s = bp(), p = s.prenotazioni.find(p => !p.annullata && !R.gitaDi(s, p.gita).chiusa && R.residuo(s, p) > 0 && !PP.conto(s).some(t => t.pren === p.id && t.stato === 'IN_ATTESA')), x = cx(), q = PO.pagaOnline(s, { pren: p.id, fonte: 'card' }, x);
  assert.equal(R.residuo(q, R.prenDi(q, p.id)), 0); assert.ok(PP.quadratura(q).torna); assert.throws(() => PO.pagaOnline(q, { pren: p.id, fonte: 'card' }, cx()), /già tutto pagato/); assert.equal(PO.pagaOnline(q, { pren: p.id, fonte: 'card' }, x), q);
});
test('archivio: solo foto e PDF piccoli', () => { const s = bp(), d = { nome: 'Fattura gasolio', cartella: 'Fatture', dati: 'data:application/pdf;base64,AAAA' }, q = PO.archivia(s, d, cx()); assert.equal(q.archivio.length, s.archivio.length + 1); assert.throws(() => PO.archivia(s, { ...d, dati: 'data:text/html;base64,AAAA' }, cx()), /foto e PDF/); assert.throws(() => PO.archivia(s, { ...d, dati: d.dati + 'A'.repeat(2e6) }, cx()), /troppo grande/); });
test('versione web: le tabelle danno gli stessi numeri dell’app', () => {
  const s = bp(), G = TB.righeGite(s, OGGI); for (const r of G) { const c = R.contoGita(s, r.id); assert.deepEqual([r.persone, r.incassato, r.spese, r.margine], [c.persone, c.incassato, c.spese, c.margine]); }
  const P = TB.righePren(s); for (const r of P) assert.equal(r.resta, r.p.annullata ? 0 : R.residuo(s, r.p));
  const tutto = TB.primaNota(s, '0000', '9999'), somma = tutto.righe.reduce((a, r) => a + r.entrata - r.uscita, 0); assert.equal(tutto.fine, somma); const mezza = TB.primaNota(s, OGGI.slice(0, 8) + '01', '9999'); assert.equal(mezza.inizio + mezza.righe.reduce((a, r) => a + r.entrata - r.uscita, 0), somma);
  assert.match(TB.csv([{ t: 'Nome', v: r => r.n }, { t: 'Soldi', v: r => r.c, soldi: 1 }], [{ n: '=1+1', c: -1250 }]), /'=1\+1;-12,50$/);
});
test('versione web: trascinare un posto lo sposta o scambia, e la gita chiusa non si tocca', () => {
  const s = bp(), g = s.gite.find(g => !g.chiusa && R.sulBus(s, g.id, g.bus[0].id).length > 1 && R.postiLiberi(s, g.id, g.bus[0].id).length), b = g.bus[0], [p, q] = R.sulBus(s, g.id, b.id), lib = R.postiLiberi(s, g.id, b.id)[0], d = { gita: g.id, bus: b.id, da: p.posti[0] };
  const x = TB.muoviPosto(s, { ...d, a: lib }, cx()); assert.equal(R.occupante(x, g.id, b.id, lib).id, p.id); assert.ok(R.postiLiberi(x, g.id, b.id).includes(p.posti[0]));
  const y = TB.muoviPosto(s, { ...d, a: q.posti[0] }, cx()); assert.equal(R.occupante(y, g.id, b.id, q.posti[0]).id, p.id); assert.equal(R.occupante(y, g.id, b.id, p.posti[0]).id, q.id); assert.equal(R.contoGita(y, g.id).persone, R.contoGita(s, g.id).persone);
  assert.throws(() => TB.muoviPosto(s, { ...d, da: lib, a: p.posti[0] }, cx()), /libero/); assert.throws(() => TB.muoviPosto(s, { ...d, a: 99 }, cx()), /non si può/); assert.throws(() => TB.muoviPosto(PO.riserva(s, { gita: g.id, bus: b.id, posti: [lib] }, cx()), { ...d, a: lib }, cx()), /non si può/); assert.throws(() => TB.muoviPosto(R.chiudiGita(s, { gita: g.id }, cx()), { ...d, a: lib }, cx()));
});
test('planning: ogni impegno è una barra dentro il periodo, senza sovrapporsi sulla stessa riga', () => {
  for (const r of TB.planning(bp(), OGGI, 31)) for (const v of r.voci) { assert.ok(v.col >= 0 && v.lung > 0 && v.col + v.lung <= 31 && v.spazio >= 0); for (const w of r.voci) if (w !== v && w.pista === v.pista) assert.ok(w.col >= v.col + v.lung || v.col >= w.col + w.lung); }
});
test('note, clienti bloccati, doppie prenotazioni e fine settimana', () => {
  const s = pronto(), g = s.gite.find(g => g.id === 'roma'), b = g.bus[0].id, dati = (n, nota) => ({ gita: g.id, bus: b, nome: 'Prova Doppia', tel: '+39 333 000 0001', fermata: g.fermate[0].nome, posti: R.vicini(s, g.id, b, 4).slice(n, n + 1), nota });
  const c1 = cx(), c2 = cx(), a = R.prenota(s, dati(0, 'Vuole stare davanti'), c1); assert.equal(R.prenDi(a, c1.id).nota, 'Vuole stare davanti'); assert.equal(R.prenDi(U.scriviNota(a, { pren: c1.id, nota: '' }, cx()), c1.id).nota, undefined);
  const d = R.prenota(a, { ...dati(1), tel: '3330000001' }, c2), k = U.doppie(d, OGGI).filter(x => x.ps.some(p => p.id === c2.id)); assert.equal(k.length, 1); assert.equal(U.doppie(U.doppiaOk(d, { k: k[0].k }, cx()), OGGI).filter(x => x.k === k[0].k).length, 0);
  const z = U.blocca(s, { tel: '333 0000001', nome: 'Prova Doppia', motivo: 'Non paga' }, cx()); assert.throws(() => R.prenota(z, dati(0), cx()), /bloccati: Non paga/); assert.ok(R.prenota(U.sblocca(z, { tel: '3330000001' }, cx()), dati(0), cx()));
  const W = U.fineSettimana(s, OGGI); assert.equal(W.length, 12); assert.ok(W.every((w, i) => !i || w.da > W[i - 1].fine)); const I = W.map(w => w.idea?.g.id).filter(Boolean); assert.ok(I.length); assert.equal(new Set(I).size, I.length);
  const inv = U.daInvitare(s, 'roma'), su = R.attive(s, 'roma').map(p => R.telKey(p.tel)); assert.ok(inv.length && inv.every(c => c.consenso && !su.includes(R.telKey(c.tel)))); assert.equal(U.daInvitare(U.blocca(s, { tel: inv[0].tel, nome: inv[0].nome, motivo: 'prova' }, cx()), 'roma').some(c => c.k === inv[0].k), false); assert.match(U.testoPosti(s, 'roma', 'Prova Uno'), /^Ciao Prova! Roma.*posti/);
});
test('posto accanto all’autista: in vendita, chiuso o nascosto', () => {
  const s = pronto(), g = s.gite.find(g => g.data > OGGI && !g.chiusa && s.mezzi.find(m => m.id === g.bus[0].mezzo).davanti && !R.occupante(s, g.id, g.bus[0].id, 64)), b = g.bus[0].id, lib = R.postiLiberi(s, g.id, b), cap = R.capienza(s, g); assert.ok(lib.includes(64));
  for (const stato of ['chiuso', 'nascosto']) { const n = PO.fronte(s, { gita: g.id, bus: b, stato }, cx()), x = R.gitaDi(n, g.id); assert.equal(R.postiLiberi(n, g.id, b).includes(64), false); assert.equal(R.capienza(n, x), cap - 1); assert.equal(R.mezzoDi(n, x.bus[0]).davanti, stato === 'chiuso' ? 64 : 0); assert.throws(() => R.prenota(n, { gita: g.id, bus: b, nome: 'Prova Davanti', tel: '', fermata: g.fermate[0].nome, posti: [64] }, cx()), /occupato o inesistente/); assert.deepEqual(R.postiLiberi(PO.fronte(n, { gita: g.id, bus: b, stato: '' }, cx()), g.id, b), lib); }
  const c = cx(), p = R.prenota(s, { gita: g.id, bus: b, nome: 'Prova Davanti', tel: '', fermata: g.fermate[0].nome, posti: [64] }, c); assert.throws(() => PO.fronte(p, { gita: g.id, bus: b, stato: 'chiuso' }, cx()), /già di Prova Davanti/);
  /* dal bus: chi ha già il posto lo tiene, le gite finite non cambiano, le altre si chiudono */
  const fin = s.gite.filter(x => x.data < OGGI || x.chiusa).map(x => [x.id, R.capienza(p, x)]), n = PO.fronte(p, { mezzo: g.bus[0].mezzo, stato: 'chiuso' }, cx()); assert.equal(R.capienza(n, R.gitaDi(n, g.id)), cap); for (const [id, k] of fin) assert.equal(R.capienza(n, R.gitaDi(n, id)), k);
  const m = PO.fronte(s, { mezzo: g.bus[0].mezzo, stato: 'chiuso' }, cx()); assert.equal(R.postiLiberi(m, g.id, b).includes(64), false); assert.ok(R.postiLiberi(PO.fronte(m, { gita: g.id, bus: b, stato: 'vendita' }, cx()), g.id, b).includes(64)); assert.equal(m.mezzi.find(x => x.id === g.bus[0].mezzo).davanti, 64);
  const r = PO.fronte(PO.riserva(s, { gita: g.id, bus: b, posti: [lib[0]], nota: '' }, cx()), { gita: g.id, bus: b, stato: 'nascosto' }, cx()); assert.equal(R.capienza(r, R.gitaDi(r, g.id)), cap - 2);
});
test('tabellone, traguardo del mese e festa', () => {
  const s = pronto(), X = VV.righeTabellone(s, OGGI); assert.ok(X.length && X.every((x, i) => !i || x.data >= X[i - 1].data)); assert.deepEqual(Object.keys(X[0]), ['id', 'nome', 'data', 'ora', 'liberi', 'stato']); assert.equal(VV.corto('Carnevale di Venezia', 14), 'CARNEVALE'); assert.equal(VV.corto('Napoli e San Gregorio', 14), 'NAPOLI');
  const t = VV.traguardo(s, OGGI); assert.equal(t.fatto, M.periodo(s, OGGI.slice(0, 7) + '-01', OGGI.slice(0, 7) + '-31').utile); const u = VV.traguardo(VV.scegliTraguardo(s, { cent: t.fatto * 2 }, cx()), OGGI); assert.equal(u.quota, .5); assert.equal(u.manca, t.fatto);
  const g = R.gitaDi(s, 'roma'), b = g.bus[0].id, tutti = R.postiLiberi(s, 'roma', b), d = { gita: 'roma', bus: b, nome: 'Prova Gruppo', tel: '', fermata: g.fermate[0].nome }; assert.match(VV.daFesteggiare(s, R.prenota(s, { ...d, posti: tutti }, cx())), /tutto pieno/); assert.equal(VV.daFesteggiare(s, s), '');
});
test('orari: le fermate si spostano insieme e chi sale va avvisato', () => {
  assert.equal(U.spostaOra('05:30', 45), '06:15'); assert.equal(U.spostaOra('00:10', -20), '23:50'); assert.equal(U.minutiTra('05:30', '05:15'), -15);
  const s = pronto(), g = R.gitaDi(s, 'roma'), ore = Object.fromEntries(g.fermate.map(f => [f.nome, U.spostaOra(f.ora, 15)])), n = U.cambiaOrari(s, { gita: 'roma', ore }, cx()), p = U.perOrario(n, 'roma'); assert.ok(R.gitaDi(n, 'roma').fermate.every(f => f.ora === ore[f.nome])); assert.equal(p.length, R.attive(s, 'roma').length);
  const t = U.messaggio(n, 'orario', p[0].id, 'Nicola'); assert.ok(t.includes('Nuovo ritrovo: ' + p[0].fermata) && t.includes(ore[p[0].fermata])); assert.throws(() => U.cambiaOrari(n, { gita: 'roma', ore }, cx()), /stessi di prima/); assert.throws(() => U.cambiaOrari(s, { gita: 'roma', ore: { [g.fermate[0].nome]: '' } }, cx()), /Scrivi l’ora/);
  const i = U.segnaInviato(n, { pren: p[0].id, tipo: 'orario' }, cx()), z = U.cambiaOrari(i, { gita: 'roma', ore: { [p[0].fermata]: '04:00' } }, cx()); assert.ok(i.inviati[p[0].id].orario); assert.equal(z.inviati[p[0].id].orario, undefined);
});
test('riepilogo della sera e mappa delle gite', () => {
  const s = pronto(), c = cx(), g = R.gitaDi(s, 'roma'), b = g.bus[0].id, n = R.incassa(R.prenota(s, { gita: 'roma', bus: b, nome: 'Prova Sera', tel: '', fermata: g.fermate[0].nome, posti: R.vicini(s, 'roma', b, 2) }, c), { pren: c.id, cent: 1000, metodo: 'Contanti' }, cx()), OG = R.giornoDi(c.ora), x = U.sera(n, OG), y = U.sera(s, OG);
  assert.equal(x.nuove.length, y.nuove.length + 1); assert.equal(x.persone, y.persone + 2); assert.equal(x.entrate, y.entrate + 1000); assert.equal(x.pagano.find(v => v.p.id === c.id).cent, 1000); assert.ok(!U.testoSera(n, OG).includes('Prova Sera'));
  const M1 = mappaGite(s, OGGI), tot = s.gite.filter(g => !g.annullata && g.data <= OGGI); assert.equal(M1.gite, tot.length); assert.equal(M1.fuori.length, s.gite.filter(g => !g.annullata && !meteDi(g.nome).length).length);
  for (const [t, v] of [['L’EPIFANIA A ROMA 06/01/2027', 'Roma'], ['DOMENICA SULLA NEVE – CAMPITELLO MATESE', 'Campitello Matese'], ['MERCATINI DI LARINO', 'Larino'], ['Napoli & Spaccanapoli', 'Napoli'], ['San Marino & Granada', 'San Marino']]) assert.deepEqual(meteDi(t).map(m => m.nome), [v]); assert.deepEqual(meteDi('Assisi, Cascia, Roccaporena').map(m => m.nome), ['Assisi', 'Cascia']); assert.deepEqual(meteDi('Alberobello & Locorotondo').length, 2);
});
/* ---------- partenza, cambio bus, paesi, anni, voce ---------- */
const PT = await import('../gestionale-zero/js/partenza.js'), CB = await import('../gestionale-zero/js/cambio.js'), PA = await import('../gestionale-zero/js/paesi.js'), AN = await import('../gestionale-zero/js/anni.js'), O28 = '2026-12-28', cc = () => ({ id: 'z' + (++k), chi: 'Nicola', ora: O28 + 'T10:00:00Z' });
test('partenza: fermate in ordine di orario, minuti giusti sull’ora italiana, a cavallo della mezzanotte', () => {
  let s = crea(O28); const g = s.gite.find(g => g.id === 'roma'); assert.equal(PT.tappe(s, 'roma')[0].nome, 'San Giovanni Rotondo');
  const f = PT.tappe(s, 'roma')[1]; assert.equal(PT.secondi(g, f, g.data + 'T04:22:00Z'), 8 * 60); assert.deepEqual(PT.conta(480), { n: '8 min', t: 'alla fermata', tardi: false }); assert.equal(PT.conta(-300).tardi, true);
  g.fermate = [{ nome: 'B', ora: '00:20' }, { nome: 'A', ora: '23:40' }]; const T2 = PT.tappe(s, 'roma'); assert.deepEqual(T2.map(x => x.nome), ['A', 'B']); assert.equal(T2[1].t - T2[0].t, 40);
  assert.equal(PT.secondi({ data: '2027-07-10' }, { t: 330 }, '2027-07-10T03:00:00Z'), 1800);
});
test('partenza: si riparte, si torna indietro, chi non è salito resta scritto', () => {
  let s = crea(O28); const a = PT.tappe(s, 'napoli'), i = PT.fermataOra(a); s = PT.riparti(s, { gita: 'napoli', fermata: a[i].nome }, cc()); assert.match(s.registro[0].testo, /non saliti/); assert.ok(PT.fermataOra(PT.tappe(s, 'napoli')) > i);
  s = PT.riparti(s, { gita: 'napoli', fermata: a[i].nome, torna: true }, cc()); assert.equal(PT.fermataOra(PT.tappe(s, 'napoli')), i); assert.throws(() => PT.riparti(s, { gita: 'napoli', fermata: 'Marte' }, cc()), /non trovata/);
});
test('cambio bus: nessuno perde il posto, nessun doppione, gruppi uniti, soldi uguali', () => {
  const s = crea(O28), x = CB.possibili(s, { gita: 'salerno', bus: 'b1' }).find(m => m.id === 'gt53'); assert.equal(x.separati.length, 0); assert.ok(x.restano.length && x.cambiano.length);
  const n = CB.cambiaBus(s, { gita: 'salerno', bus: 'b1', mezzo: 'gt53' }, cc()), P = R.attive(n, 'salerno'), u = P.flatMap(p => p.posti), ok = new Set(R.postiMezzo(R.mezzoDi(n, R.gitaDi(n, 'salerno').bus[0])));
  assert.equal(new Set(u).size, u.length); assert.ok(u.every(q => ok.has(q))); assert.equal(R.gitaDi(n, 'salerno').bus[0].mezzo, 'gt53'); assert.deepEqual(P.map(p => p.posti.length), R.attive(s, 'salerno').map(p => p.posti.length)); assert.deepEqual(n.movimenti, s.movimenti);
  const c1 = P.find(p => p.postiPrima), r1 = P.find(p => !p.postiPrima); assert.match(U.messaggio(n, 'bus', c1.id, 'Nicola'), /nuov[oi].*prima/s); assert.match(U.messaggio(n, 'bus', r1.id, 'Nicola'), /resta/); assert.equal(CB.daAvvisare(n, 'salerno').length, P.length);
});
test('cambio bus: rifiuta se troppo piccolo, occupato o già sulla gita; tiene i posti DELGROSSO', () => {
  let s = crea(O28); assert.throws(() => CB.cambiaBus(s, { gita: 'napoli', bus: 'b1', mezzo: 'gt53' }, cc()), /mancano 2 posti/); assert.throws(() => CB.cambiaBus(s, { gita: 'neve', bus: 'b2', mezzo: 'rosso' }, cc()), /già su questa gita/); assert.throws(() => CB.cambiaBus(s, { gita: 'roma', bus: 'b1', mezzo: 'limo' }, cc()), /altro bus/);
  const g = R.gitaDi(s, 'roma'); s = M.fermaMezzo(s, { mezzo: 'rosso', da: g.data, a: g.data, motivo: 'Freni' }, cc()); assert.throws(() => CB.cambiaBus(s, { gita: 'roma', bus: 'b1', mezzo: 'rosso' }, cc()), /Freni/);
  R.gitaDi(s, 'roma').bus[0].riservati = [{ n: 64, nota: 'Guida' }]; const n = CB.cambiaBus(s, { gita: 'roma', bus: 'b1', mezzo: 'gt53' }, cc()), r = R.gitaDi(n, 'roma').bus[0].riservati; assert.equal(r.length, 1); assert.ok(r[0].n <= 53 && !R.attive(n, 'roma').some(p => p.posti.includes(r[0].n)));
  assert.deepEqual(CB.gitePerFermo(s, 'bianco', g.data, g.data).map(x => x.g.id), ['roma']);
});
test('da dove salgono: vale il primo paese scritto, le persone tornano', () => {
  for (const [a, b] of [['San Severo – Penny Via Apricena', 'San Severo'], ['SAN NICANDRO G.co', 'San Nicandro'], ['Apricena ROTATORIA ANDANDO VERSO SANSEVERO', 'Apricena'], ['RISERVA', ''], ['CARPINO - TERMINAL BUS', 'Carpino']]) assert.equal(PA.paeseDi(a), b);
  const s = crea(O28), X = PA.daDove(s); assert.equal(X.paesi.reduce((a, v) => a + v.persone, 0), X.persone); assert.equal(X.persone, s.gite.reduce((a, g) => a + R.contoGita(s, g.id).persone, 0)); assert.ok(!X.nuovi.some(n => X.paesi.some(p => p.nome === n.nome))); assert.ok(PA.consigli(X).length);
});
test('anno contro anno: il mese in corso fino a oggi, i mesi a mano non entrano nei conti', () => {
  let s = crea(O28); s.storico = {}; let X = AN.confronto(s, O28); assert.equal(X.contati, 0); const prima = M.periodo(s, '2025-01-01', '2025-12-31');
  s = AN.scriviMese(s, { mese: '2025-11', persone: 100, entrate: 400000, uscite: 300000 }, cc()); X = AN.confronto(s, O28); assert.equal(X.contati, 1); assert.equal(X.tot.utile.prima, 100000); assert.equal(X.tot.entrate.ora, M.periodo(s, '2026-11-01', '2026-11-30').entrate); assert.deepEqual(M.periodo(s, '2025-01-01', '2025-12-31'), prima);
  s = AN.scriviMese(s, { mese: '2025-12', persone: 9, entrate: 1, uscite: 0 }, cc()); assert.equal(AN.confronto(s, O28).mesi[11].vale, false); assert.equal(AN.variazione(120, 100), 20); assert.equal(AN.variazione(5, 0), null); assert.throws(() => AN.scriviMese(s, { mese: '2025-13', persone: 1, entrate: 1, uscite: 1 }, cc()), /mese/);
});
test('voce: capisce le frasi dettate, senza maiuscole', async () => {
  const AI = await import('../gestionale-zero/js/assistente.js'), s = crea(O28), f = t => AI.capisci(t, s, O28); let x = f('due posti per roma a nome rossi'); assert.equal(x.k, 'prenota'); assert.deepEqual([x.d.gita, x.d.nome, x.d.quanti], ['roma', 'Rossi', 2]);
  x = f('tre posti per napoli a nome di maria di bari da foggia telefono 33 31 23 45 67'); assert.deepEqual([x.d.nome, x.d.fermata, x.d.tel.replace(/\D/g, ''), x.d.quanti], ['Maria Di Bari', 'Foggia', '3331234567', 3]);
});
/* ---------- simulatore, gruppi, lista d'attesa ---------- */
const PZ = await import('../gestionale-zero/js/prezzo.js'), GR = await import('../gestionale-zero/js/gruppi.js'), AT = await import('../gestionale-zero/js/attesa.js');
test('simulatore: chi ha già prenotato tiene il suo prezzo, il pareggio è il primo numero che non perde', () => {
  const b = { venduti: 10, gia: 40000, costi: 100000, cap: 60, prezzo: 4000 }, d = { prezzo: 5000, persone: 30, costi: 100000, testa: 500 }, c = PZ.conto(b, d); assert.equal(c.incasso, 140000); assert.equal(c.utile, 25000);
  assert.ok(PZ.conto(b, { ...d, persone: c.pareggio }).utile >= 0 && PZ.conto(b, { ...d, persone: c.pareggio - 1 }).utile < 0); const p = PZ.prezzoPer(b, d, 50000); assert.ok(PZ.conto(b, { ...d, prezzo: p }).utile >= 50000 && PZ.conto(b, { ...d, prezzo: p - 100 }).utile < 50000); assert.equal(PZ.conto(b, { ...d, prezzo: 400 }).pareggio, Infinity);
  let s = crea(O28); const q = E.quadroGita(s, 'roma', O28), z = PZ.base(s, 'roma', O28); assert.equal(PZ.conto(z, { prezzo: 9900, persone: 0, costi: z.costi, testa: 0 }).utile, q.utile); const tot = R.attive(s, 'roma').map(p => p.totale); s = PZ.cambiaPrezzo(s, { gita: 'roma', prezzo: 5500 }, cc()); assert.deepEqual(R.attive(s, 'roma').map(p => p.totale), tot); assert.equal(R.prezzoDi(R.gitaDi(s, 'roma'), 'Foggia'), 5500);
});
const GRUPPO = { gita: 'roma', nome: 'Parrocchia Prova', tipo: 'Parrocchia', referente: 'Don Prova', tel: '555 0101', quanti: 12, gratis: 1, prezzo: 4000, fermata: 'Foggia', entro: '2027-01-02' };
test('gruppo: una prenotazione sola, posti gratis fuori dal totale, conti giusti', () => {
  let s = crea(O28); const prima = R.contoGita(s, 'roma'), x = cc(); s = GR.nuovoGruppo(s, GRUPPO, x); const p = R.prenDi(s, x.id); assert.equal(p.posti.length, 12); assert.equal(p.totale, 44000); assert.equal(R.contoGita(s, 'roma').persone, prima.persone + 12); assert.equal(R.contoGita(s, 'roma').daIncassare, prima.daIncassare + 44000);
  assert.equal(GR.nuovoGruppo(s, GRUPPO, x), s); assert.throws(() => GR.nuovoGruppo(s, { ...GRUPPO, quanti: 60 }, cc()), /60 posti liberi/); assert.throws(() => GR.nuovoGruppo(s, { ...GRUPPO, gratis: 12 }, cc()), /meno delle persone/); assert.throws(() => GR.nuovoGruppo(s, { ...GRUPPO, tel: '' }, cc()), /telefono/);
  assert.equal(R.scaduta(s, p, '2027-01-02'), false); assert.equal(R.scaduta(s, p, '2027-01-03'), true); s = R.incassa(s, { pren: p.id, cent: 30000, metodo: 'Bonifico' }, cc()); assert.match(GR.testoGruppo(s, p.id, 'Nicola'), /restano 140\s€.*12 nomi/s);
  s = GR.cambiaGruppo(s, { pren: p.id, quanti: 14, gratis: 2, prezzo: 4000, entro: '' }, cc()); assert.equal(R.prenDi(s, p.id).totale, 48000); assert.equal(new Set(R.sulBus(s, 'roma', p.bus).flatMap(q => q.posti)).size, prima.persone + 14); assert.throws(() => GR.cambiaGruppo(s, { pren: p.id, quanti: 6, gratis: 0, prezzo: 4000 }, cc()), /già pagato/);
});
test('gruppo: nomi, appello e cambio gita', () => {
  let s = crea(O28); const x = cc(); s = GR.nuovoGruppo(s, { ...GRUPPO, quanti: 3, gratis: 0 }, x); s = GR.scriviNomi(s, { pren: x.id, testo: '1. Anna Uno\n2) Bea Due\n\nCarlo Tre' }, cc()); assert.deepEqual(R.prenDi(s, x.id).gruppo.nomi, ['Anna Uno', 'Bea Due', 'Carlo Tre']); assert.throws(() => GR.scriviNomi(s, { pren: x.id, testo: 'a b\nc d\ne f\ng h' }, cc()), /4 nomi per 3/);
  for (const i of [0, 1]) s = GR.appello(s, { pren: x.id, i }, cc()); assert.equal(GR.aBordo(R.prenDi(s, x.id)), 2); assert.equal(R.prenDi(s, x.id).salito, false); s = GR.appello(s, { pren: x.id, i: 2 }, cc()); assert.equal(R.prenDi(s, x.id).salito, true); s = GR.appello(s, { pren: x.id, i: 0 }, cc()); assert.equal(GR.aBordo(R.prenDi(s, x.id)), 2);
  s = R.sposta(s, { pren: x.id, gita: 'venezia', fermata: 'Foggia' }, cc()); assert.equal(R.prenDi(s, x.id).totale, 12000);
});
test('lista d’attesa: tocca al primo che ci sta, il posto tenuto non si offre due volte', () => {
  let s = crea(O28); s.attesa = []; const g = R.gitaDi(s, 'napoli'), lib = R.postiLiberi(s, 'napoli', 'b1'); g.bus[0].riservati = lib.slice(2).map(n => ({ n, nota: '' }));
  for (const [id, q, h] of [['a', 4, 1], ['b', 2, 2], ['c', 1, 3]]) s = R.inAttesa(s, { gita: 'napoli', nome: 'Prova ' + id, tel: '555', quanti: q }, { id, chi: 'Nicola', ora: `2026-12-2${h}T10:00:00Z` }); const t = Date.parse(O28 + 'T10:00:00Z'), f = (x, y = t) => AT.fila(x, 'napoli', y).filter(a => a.tocca).map(a => a.id);
  assert.deepEqual(f(s), ['b']); s = AT.segnaAvvisato(s, { id: 'b' }, cc()); assert.deepEqual(f(s), ['b']); assert.deepEqual(f(s, t + 25 * 36e5), ['c']); assert.match(AT.testo(s, 'b', 'Nicola'), /2 posti.*24 ore/s);
  const p = R.attive(s, 'napoli').find(p => p.posti.length >= 4), n = R.annulla(s, { pren: p.id }, cc()); assert.deepEqual(AT.liberati(s, n, O28).map(a => a.id).includes('a'), true); assert.deepEqual(AT.liberati(n, n, O28), []);
});
/* ---------- volantino con le locandine ---------- */
const VO = await import('../gestionale-zero/js/volantino.js');
test('volantino: stessa locandina per due date, una carta sola; prezzo, testo e griglia', () => {
  const s = crea(O28), g = structuredClone(s.gite.find(g => !g.annullata && g.data >= O28)), mese = '2027-03'; s.gite = ['2027-03-07', '2027-03-14', '2027-03-20'].map((data, i) => ({ ...structuredClone(g), id: 'x' + i, data, fine: undefined, allegata: i < 2 ? 'https://esempio.it/a.jpg' : '' })); s.prenotazioni = [];
  const C = VO.carte(s, mese, O28); assert.equal(C.length, 2); assert.equal(C[0].quando, '7 e 14 marzo'); assert.equal(C[0].gite.length, 2); assert.match(C[1].quando, /^sab 20 marzo$/); assert.match(C[0].prezzo, /€$/); assert.match(VO.testoMese(mese, C), /marzo[\s\S]*7 e 14 marzo[\s\S]*sab 20 marzo/);
  s.gite[0].annullata = true; assert.equal(VO.carte(s, mese, O28)[0].gite.length, 1); assert.equal(VO.carte(s, mese, '2027-03-15').length, 1);
  for (const [w, h] of [[1000, 950], [1000, 1300]]) for (let n = 1; n <= 9; n++) { const Q = VO.griglia(n, w, h); assert.equal(Q.length, n); for (const [i, q] of Q.entries()) { assert.ok(q.x >= -.01 && q.y >= -.01 && q.x + q.l <= w + .01 && q.y + q.foto + q.fascia <= h + .01); for (const z of Q.slice(i + 1)) assert.ok(z.x >= q.x + q.l - .01 || z.y >= q.y + q.foto + q.fascia - .01); } }
});
test('modifica: nome, telefono, fermata, posti e totale; il pagato non si tocca', () => {
  let [s, id] = pren(base()); s = R.incassa(s, { pren: id, cent: 4000, metodo: 'POS' }, c()); const p = R.prenDi(s, id), d = { pren: id, nome: p.nome, tel: p.tel, fermata: p.fermata, posti: p.posti, totale: p.totale }, fa = o => R.modifica(s, { ...d, ...o }, c());
  assert.throws(() => fa({}), /niente/); let n = fa({ nome: '  Prova   Nuovo ', tel: '555 0199' }), q = R.prenDi(n, id); assert.deepEqual([q.nome, q.tel, q.totale, R.pagato(n, id)], ['Prova Nuovo', '555 0199', p.totale, 4000]); assert.match(n.registro[0].testo, /nome da Prova Uno; telefono/);
  n = fa({ posti: [3, 1, 2], totale: 15000 }); assert.deepEqual(R.prenDi(n, id).posti, [1, 2, 3]); assert.equal(R.residuo(n, R.prenDi(n, id)), 11000); n = fa({ posti: [2], totale: 4000 }); assert.deepEqual(R.postiLiberi(n, 'a', 'b1').includes(1), true); assert.equal(R.residuo(n, R.prenDi(n, id)), 0);
  for (const [o, re] of [[{ nome: 'x' }, /nome/], [{ fermata: 'Marte' }, /fermata/], [{ posti: [] }, /almeno un posto/], [{ posti: [1, 99] }, /inesistente/], [{ totale: 3999 }, /pagato di più/], [{ totale: NaN }, /totale valido/], [{ totale: -1 }, /totale valido/]]) assert.throws(() => fa(o), re);
  const [due] = pren(s, { nome: 'Prova Due', posti: [3] }); assert.throws(() => R.modifica(due, { ...d, posti: [1, 2, 3], totale: 15000 }, c()), /occupato/);
  const bl = structuredClone(s); bl.bloccati = [{ k: '5550166', nome: 'Prova Blocco', motivo: 'prova' }]; assert.throws(() => R.modifica(bl, { ...d, tel: '555 0166' }, c()), /bloccati/); assert.throws(() => R.modifica(R.annulla(s, { pren: id }, c()), { ...d, nome: 'Prova Tre' }, c()), /annullata/);
  const gr = structuredClone(s); R.prenDi(gr, id).gruppo = { nomi: [], su: [] }; assert.throws(() => R.modifica(gr, { ...d, posti: [1], totale: p.totale }, c()), /gruppo/); assert.equal(R.prenDi(R.modifica(gr, { ...d, nome: 'Scuola Prova' }, c()), id).nome, 'Scuola Prova');
});
test('modifica: il totale proposto segue persone e fermata, ma non scende sotto il pagato e rispetta un prezzo deciso a mano', () => {
  let [s, id] = pren(base()); const g = R.gitaDi(s, 'a'), uno = R.prezzoDi(g, 'Foggia'), alto = R.prezzoDi(g, 'Rotondo'); assert.notEqual(uno, alto);
  assert.equal(R.totaleNuovo(s, id, 'Foggia', 2), uno * 2); assert.equal(R.totaleNuovo(s, id, 'Foggia', 3), uno * 3); assert.equal(R.totaleNuovo(s, id, 'Rotondo', 2), alto * 2);
  s = R.incassa(s, { pren: id, cent: uno * 2, metodo: 'POS' }, c()); assert.equal(R.totaleNuovo(s, id, 'Foggia', 1), uno * 2);
  const m = structuredClone(s); R.prenDi(m, id).totale = uno * 2 - 500; assert.equal(R.totaleNuovo(m, id, 'Rotondo', 2), uno * 2 - 500);
});
