/* SALVATAGGIO VERO (spento): un database finto riceve le scritture, poi si rilegge tutto e deve tornare ciò che la persona ha visto. Nessuna rete, nomi e importi inventati. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../gestionale-zero/js/regole.js';
import * as M from '../gestionale-zero/js/gestione.js';
import * as U from '../gestionale-zero/js/ufficio.js';
import * as AT from '../gestionale-zero/js/attesa.js';
import * as P from '../gestionale-zero/js/posti.js';
import { componi } from '../gestionale-zero/js/veri.js';
import * as W from '../gestionale-zero/js/scrivi.js';
import { righe, OGGI } from './gestionale-zero-righe.mjs';

const ORA = OGGI + 'T09:00:00.000Z', eq = x => String(x).replace(/^eq\./, ''), trova = (s, id) => s.prenotazioni.find(p => p.id === id);
/* imita le funzioni del database: stessi nomi, stessi rifiuti */
function finto(prima = () => {}) {
  const d = righe(), log = []; let k = 0; prima(d);
  const conti = id => { const b = d.prenotazioni.find(b => b.id === id); b.pagato = Math.max(0, d.pagamenti.filter(p => p.prenotazione_id === id).reduce((a, p) => a + p.importo, 0)); if (b.stato !== 'Annullata') b.stato = b.pagato >= b.totale ? 'Pagata' : b.pagato ? 'Acconto Ricevuto' : b.stato; return b; }, no = m => { throw Object.assign(new Error(W.spiega(m))); };
  const RPC = {
    dg_save_booking_v13({ p_id, p_data: x, p_seats }) { const v = d.viaggi.find(v => v.id === x.viaggio_id), via = x.stato === 'Annullata'; if (!v) no('VIAGGIO_NON_TROVATO'); if (!via && d.prenotazione_posti.some(p => p.viaggio_id === v.id && p.prenotazione_id !== p_id && p_seats.includes(p.posto))) no('POSTO_GIA_OCCUPATO'); let b = d.prenotazioni.find(b => b.id === p_id); if (!b) d.prenotazioni.push(b = { id: p_id, pagato: 0, created_at: ORA }); if (x.totale < b.pagato) no('TOTALE_INFERIORE_AL_PAGATO'); const { cliente_nome, ...y } = x; Object.assign(b, y); d.prenotazione_posti = d.prenotazione_posti.filter(p => p.prenotazione_id !== p_id).concat(via ? [] : p_seats.map(posto => ({ prenotazione_id: p_id, viaggio_id: v.id, posto }))); return conti(p_id); },
    dg_register_payment(x) { const b = conti(x.p_booking_id), r = x.p_tipo === 'Rimborso'; if (!r && b.stato === 'Annullata') no('PRENOTAZIONE_ANNULLATA: SOLO_RIMBORSI_CONSENTITI'); if (!r && x.p_importo > b.totale - b.pagato + .005) no('IMPORTO_SUPERIORE_AL_RESIDUO'); if (r && x.p_importo > b.pagato + .005) no('RIMBORSO_SUPERIORE_AL_PAGATO'); const id = 'pag' + ++k; d.pagamenti.push({ id, prenotazione_id: b.id, viaggio_id: b.viaggio_id, importo: r ? -x.p_importo : x.p_importo, tipo: x.p_tipo, stato: 'Registrato', metodo: x.p_metodo, created_at: ORA, data_pagamento: x.p_data, incassato_da_user_id: 'u-nic' }); d.economia_movimenti.push({ id: 'eco' + k, tipo: r ? 'Uscita' : 'Entrata', importo: x.p_importo, pagamento_id: id, origine: 'automatico_pagamento', created_at: ORA }); conti(b.id); return { payment_id: id }; },
    dg_generate_confirmation: () => ({}), dg_whatsapp_consenso: () => ({}),
    dg_transfer_cash(x) { d.cassa_trasferimenti.push({ id: 'tr' + ++k, da_operatore_user_id: 'u-nic', a_operatore_user_id: x.p_to_user_id, importo: x.p_amount, stato: 'Confermato', created_at: ORA }); }
  };
  const L = { leggi: async (t, o) => d[t].filter(r => Object.entries(o).every(([c, v]) => ['select', 'order'].includes(c) || r[c] === eq(v))), rpc: async (n, x) => { log.push([n, x]); return structuredClone(RPC[n](structuredClone(x))); }, metti: async (t, x) => { log.push(['+' + t, x]); d[t].push({ created_at: ORA, operatore_user_id: 'u-nic', ...x }); }, cambia: async (t, id, x) => { log.push(['~' + t, x]); const r = d[t].find(r => r.id === id); assert.ok(r, id); return Object.assign(r, x); } };
  const leggi = () => { const x = structuredClone(d); x.lista_attesa = x.lista_attesa.filter(a => !a.stato || a.stato === 'In attesa'); return componi(x, OGGI).s; };
  return { d, log, L, leggi, async fai(...ops) { let n = 0; const P = W.prepara(leggi(), ops, { chi: 'Nicola', ora: ORA, nuovoId: () => 'nuovo' + ++k + n++ }); const note = await W.invia(P.passi, L); return { note, atteso: P.s, s: leggi() }; } };
}
/* ciò che conta deve essere uguale tra quanto mostrato e quanto riletto */
const vista = s => ({ pren: s.prenotazioni.map(p => [p.id, p.gita, p.bus, p.nome, p.tel, p.fermata, p.annullata ? 'liberi' : p.posti, p.totale, p.annullata, p.salito, p.nota || '', R.pagato(s, p.id)]).sort((a, b) => a[0] < b[0] ? -1 : 1), cassa: s.operatori.map(o => R.cassa(s, o)), attesa: s.attesa.map(a => [a.id, a.nome, a.tel, a.quanti, a.avvisato || '']), gite: s.gite.map(g => R.contoGita(s, g.id).incassato) });
const torna = x => assert.deepEqual(vista(x.s), vista(x.atteso));

test('è acceso, e una sola riga lo spegne', () => {
  assert.equal(W.ATTIVO, true); const h = readFileSync(new URL('../gestionale-zero/studio.html', import.meta.url), 'utf8'); assert.match(h, /if \(VERO\) \{ if \(!SCRIVE\) throw new Error\('Sola lettura/); assert.equal(h.match(/W\.linea\(/g).length, 2);
});
test('la prova si apre solo dall’anteprima e lascia passare solo una prenotazione finta', () => {
  const l = (hostname, search) => ({ hostname, search }), A = 'delgrosso-viaggi-abc123-delgrossoviaggis-projects.vercel.app'; assert.equal(W.inProva(l(A, '?dati=veri&prova=1')), W.PROVA_APERTA); for (const x of [l(A, '?dati=veri'), l('delgrossoviaggi.it', '?prova=1'), l('delgrosso-viaggi.vercel.app', '?prova=1'), l('localhost', '?prova=1'), l(A + '.altro.it', '?prova=1')]) assert.equal(W.inProva(x), false);
  const s = finto().leggi(), d = { gita: 'v1', bus: 'v1', nome: 'Prova Gestionale', tel: '', fermata: 'San Severo', posti: [9] }; W.soloProva(s, [R.prenota, d, 'x']); for (const x of [{ nome: 'Mario Rossi' }, { nome: 'Provanzano Ugo' }, { tel: '555' }, { consenso: true }, { posti: [9, 10] }]) assert.throws(() => W.soloProva(s, [R.prenota, { ...d, ...x }, 'x']), /Prova del salvataggio/);
  assert.throws(() => W.soloProva(s, [R.prenota, d, 'x', R.incassa, { pren: 'x', cent: 100, metodo: 'POS' }, '']), /senza soldi/); assert.throws(() => W.soloProva(s, [R.incassa, { pren: 'p2', cent: 1, metodo: 'POS' }, '']), /senza soldi/); assert.throws(() => W.soloProva(s, [R.annulla, { pren: 'p1' }, '']), /finta/);
  const v = structuredClone(s); v.prenotazioni.push({ ...v.prenotazioni.find(p => p.id === 'p4'), id: 'f1', nome: 'Prova Gestionale', annullata: false }); W.soloProva({ ...v, movimenti: [] }, [R.annulla, { pren: 'f1' }, '']); assert.throws(() => W.soloProva(v, [R.prenota, d, 'x']), /già una prenotazione finta/);
});
test('prenotare con acconto, consenso e lista d’attesa', async () => {
  const f = finto(), x = await f.fai(R.prenota, { gita: 'v1', bus: 'v1', nome: 'Prova Nuova', tel: '555 0123 456', fermata: 'San Giovanni Rotondo', posti: [8, 7], consenso: true, nota: 'Due valigie' }, 'b9', R.incassa, { pren: 'b9', cent: 1050, metodo: 'POS' }, '', R.togliAttesa, { id: 'a1' }, '');
  torna(x); assert.equal(x.note, ''); assert.deepEqual(f.log.map(l => l[0]), ['dg_save_booking_v13', 'dg_whatsapp_consenso', 'dg_generate_confirmation', 'dg_register_payment', '~lista_attesa']);
  assert.deepEqual(f.log[0][1], { p_id: 'b9', p_seats: ['7', '8'], p_data: { viaggio_id: 'v1', fermata_partenza: 'SAN GIOVANNI ROTONDO', giorni_acconto: 2, cliente: 'Prova Nuova', cliente_nome: 'Prova Nuova', telefono: '555 0123 456', email: null, posti: 2, totale: 50, stato: 'In attesa acconto', note: 'Due valigie' } });
  assert.deepEqual([f.log[3][1].p_tipo, f.log[3][1].p_importo, f.log[3][1].p_metodo], ['Acconto', 10.5, 'POS']); assert.equal(f.d.lista_attesa[0].stato, 'Convertita'); assert.equal(f.d.lista_attesa[0].convertita_prenotazione_id, 'b9');
});
test('una fermata scritta insieme a un’altra resta quella scelta', async () => { const f = finto(), x = await f.fai(R.prenota, { gita: 'v1', bus: 'v1', nome: 'Prova Apricena', tel: '', fermata: 'Apricena', posti: [9] }, 'b8'); torna(x); assert.equal(f.log[0][1].p_data.fermata_partenza, 'APRICENA'); });
test('saldo, rimborso e annullamento: casse e gite tornano', async () => {
  const f = finto(); torna(await f.fai(R.incassa, { pren: 'p2', cent: 1000, metodo: 'Contanti' })); assert.equal(f.log.at(-1)[1].p_tipo, 'Saldo'); assert.equal(f.d.prenotazioni.find(b => b.id === 'p2').stato, 'Pagata');
  torna(await f.fai(R.annulla, { pren: 'p1' })); assert.deepEqual(f.log.at(-1)[1].p_seats, []); assert.equal(f.log.at(-1)[1].p_data.stato, 'Annullata'); assert.equal(f.log.at(-1)[1].p_data.cliente, 'PROVA UNO');
  torna(await f.fai(R.rimborsa, { pren: 'p1', cent: 4000, metodo: 'Contanti' })); assert.equal(f.d.pagamenti.at(-1).importo, -40);
  await assert.rejects(f.fai(R.annulla, { pren: 'p2', trattieni: true }), /non si salva ancora/);
});
test('cambio posto, spostamento, nota e appello senza perdere niente', async () => {
  const f = finto(d => { d.prenotazioni[0].email = 'prova@example.invalid'; d.prenotazioni[0].checkin_effettuato = true; d.viaggi.push({ id: 'v5', titolo: 'GAETA', data_partenza: d.viaggi[0].data_partenza, prezzo: 30, stato: 'Programmato', posti_totali: 16, autobus_id: null }); d.viaggi_fermate.push({ viaggio_id: 'v5', nome: 'FOGGIA', orario: '06:00:00', ordine: 1, attiva: true }); d.dg3_autobus_esterni_viaggio.push({ viaggio_id: 'v5', posti_totali: 16 }); });
  torna(await f.fai(R.cambiaPosti, { pren: 'p1', posti: [10, 11] })); const y = f.log.find(l => l[0] === 'dg_save_booking_v13')[1].p_data; assert.equal(y.email, 'prova@example.invalid'); assert.equal(y.fermata_partenza, 'San Severo - Stazione'); assert.equal(y.note, 'Vuole stare davanti');
  torna(await f.fai(U.scriviNota, { pren: 'p1', nota: 'Celiaco' })); torna(await f.fai(R.sposta, { pren: 'p1', gita: 'v5', fermata: 'Foggia' })); assert.equal(f.d.prenotazioni[0].viaggio_id, 'v5'); assert.equal(f.d.prenotazioni[0].totale, 60); assert.equal(f.d.prenotazioni[0].checkin_effettuato, false);
  torna(await f.fai(R.segnaSalito, { pren: 'p2' })); assert.equal(f.log.at(-1)[1].checkin_stato, 'PRESENTE'); torna(await f.fai(R.segnaSalito, { pren: 'p2' })); assert.equal(f.log.at(-1)[1].checkin_effettuato, false);
});
test('modifica: si scrive solo ciò che è cambiato, il resto resta com’è nel database', async () => {
  const f = finto(d => { d.prenotazioni[0].email = 'prova@example.invalid'; }), di = () => { const p = trova(f.leggi(), 'p1'); return { pren: 'p1', nome: p.nome, tel: p.tel, fermata: p.fermata, posti: p.posti, totale: p.totale }; }, corpo = () => f.log.filter(l => l[0] === 'dg_save_booking_v13').at(-1)[1], pagati = structuredClone(f.d.pagamenti);
  torna(await f.fai(R.modifica, { ...di(), tel: '555 0188' })); assert.deepEqual([corpo().p_data.cliente, corpo().p_data.telefono, corpo().p_data.email, corpo().p_data.fermata_partenza, corpo().p_data.note], ['PROVA UNO', '555 0188', 'prova@example.invalid', 'San Severo - Stazione', 'Vuole stare davanti']);
  const d = di(); torna(await f.fai(R.modifica, { ...d, nome: 'Prova Corretta', posti: [...d.posti, 9], totale: d.totale + 2000 })); assert.equal(corpo().p_data.posti, d.posti.length + 1); assert.ok(corpo().p_seats.includes('9')); assert.equal(corpo().p_data.cliente, 'Prova Corretta');
  torna(await f.fai(R.modifica, { ...di(), posti: [9], totale: R.pagato(f.leggi(), 'p1') })); torna(await f.fai(R.modifica, { ...di(), fermata: 'Apricena' })); assert.equal(corpo().p_data.fermata_partenza, 'APRICENA'); assert.deepEqual(f.d.pagamenti, pagati);
  /* un collega l'ha cambiata intanto: non si scrive */
  const passi = W.prepara(f.leggi(), [R.modifica, { ...di(), nome: 'Prova Tardi' }], { chi: 'Nicola', ora: ORA, nuovoId: () => 'z' }).passi; await f.fai(R.cambiaPosti, { pren: 'p1', posti: [10] }); const n = f.log.length; await assert.rejects(W.invia(passi, f.L), e => e.rileggi && /è cambiata/.test(e.message)); assert.equal(f.log.length, n);
});
test('spese, entrate, consegne e lista d’attesa', async () => {
  const f = finto(); torna(await f.fai(M.registra, { tipo: 'spesa', categoria: 'Pedaggi', cent: 1234, metodo: 'Contanti', nota: 'Casello', giorno: OGGI, gita: 'v1', mezzo: '', iva: '22' })); const r = f.log.at(-1)[1]; assert.deepEqual([r.tipo, r.importo, r.viaggio_id, r.flotta_id, r.origine], ['Uscita', 12.34, 'v1', null, 'manuale']); assert.match(r.note, /IVA 22%/);
  torna(await f.fai(M.registra, { tipo: 'entrata', categoria: M.ENTRATE[0], cent: 5000, metodo: 'Bonifico', nota: '', giorno: OGGI })); torna(await f.fai(R.consegna, { a: 'Raffaele', cent: 1500 })); assert.equal(f.log.at(-1)[1].p_to_user_id, 'u-raf');
  torna(await f.fai(R.inAttesa, { gita: 'v1', nome: 'Prova Fila', tel: '555 0177', quanti: 3 })); torna(await f.fai(AT.segnaAvvisato, { id: 'a1' })); torna(await f.fai(R.togliAttesa, { id: 'a1' })); assert.equal(f.d.lista_attesa[0].stato, 'Annullata');
});
test('se un collega l’ha cambiata nel frattempo non si scrive niente', async () => {
  const f = finto(), s = f.leggi(), prep = (op, d) => W.prepara(s, [op, d], { chi: 'Nicola', ora: ORA, nuovoId: () => 'z' }).passi, a = prep(R.incassa, { pren: 'p2', cent: 1000, metodo: 'Contanti' }), b = prep(R.cambiaPosti, { pren: 'p2', posti: [12] });
  await f.fai(R.incassa, { pren: 'p2', cent: 500, metodo: 'POS' }); await f.fai(R.cambiaPosti, { pren: 'p2', posti: [6] }); const n = f.log.length;
  for (const p of [a, b]) await assert.rejects(W.invia(p, f.L), e => e.rileggi && /è cambiata/.test(e.message)); assert.equal(f.log.length, n);
});
test('ciò che non si salva ancora viene fermato prima di inviare', async () => {
  const f = finto(); await assert.rejects(f.fai(R.incassa, { pren: 'p2', cent: 1000, metodo: 'POS' }, '', P.fronte, { mezzo: 'x', stato: 'chiuso' }), /non salva ancora/); assert.equal(f.log.length, 0); assert.equal(W.siSalva(P.fronte), false); assert.equal(W.siSalva(R.prenota), true);
});
test('se si ferma a metà dice che cosa è salvato', async () => {
  const f = finto(), rpc = f.L.rpc; f.L.rpc = (n, x) => n === 'dg_register_payment' ? Promise.reject(Object.assign(new Error(W.INCERTO), { incerto: true })) : rpc(n, x);
  await assert.rejects(f.fai(R.prenota, { gita: 'v1', bus: 'v1', nome: 'Prova Meta', tel: '', fermata: 'San Severo', posti: [9] }, 'b7', R.incassa, { pren: 'b7', cent: 2000, metodo: 'Contanti' }, ''), e => e.parziale && /La prenotazione: salvato. L’incasso: Non so/.test(e.message)); assert.ok(trova(f.leggi(), 'b7'));
});
test('la linea: niente ripetizioni, esito incerto detto chiaramente', async () => {
  const prova = async (risp, via = 'rpc') => { let n = 0, u, o; const L = W.linea({ token: async () => 'T', attesa: 50, fetch: async (a, b) => { n++; u = a; o = b; return risp(b); } }); let e = null, v; try { v = via === 'rpc' ? await L.rpc('x', { a: 1 }) : await L[via]('t', 'id1', { a: 1 }); } catch (z) { e = z; } return { n, u, o, e, v }; }, R_ = (status, x) => ({ ok: status < 300, status, text: async () => x });
  let r = await prova(() => R_(200, '{"id":1}')); assert.deepEqual(r.v, { id: 1 }); assert.equal(r.o.headers.Authorization, 'Bearer T');
  r = await prova(() => { throw new TypeError('rete'); }); assert.ok(r.e.incerto); assert.equal(r.n, 1);
  r = await prova(o => new Promise((_, no) => o.signal.addEventListener('abort', () => no(new Error('tempo'))))); assert.ok(r.e.incerto); assert.equal(r.n, 1);
  r = await prova(() => R_(502, '<html>')); assert.ok(r.e.incerto); r = await prova(() => R_(400, '{"message":"POSTO_GIA_OCCUPATO"}')); assert.ok(!r.e.incerto); assert.match(r.e.message, /appena stato preso/);
  r = await prova(() => R_(401, '{}')); assert.ok(r.e.fuori); r = await prova(() => R_(200, '[]'), 'cambia'); assert.match(r.e.message, /Non è stato modificato/); assert.match(r.u, /t\?id=eq\.id1$/);
});
test('appello senza linea: aspetta e riprova, e un invio già arrivato non diventa un errore', async () => {
  const rete = Object.assign(new Error('giù'), { rete: true }), P = f => [{ nome: 'L’appello', fa: f, x: {} }]; let n = 0, attese = 0; const aspetta = async () => { attese++; };
  await W.inviaAppello(P(async () => { if (++n < 4) throw rete; }), {}, aspetta); assert.deepEqual([n, attese], [4, 3]);
  n = 0; await W.inviaAppello(P(async () => { throw ++n === 1 ? rete : new Error('duplicate key value violates unique constraint'); }), {}, aspetta); assert.equal(n, 2);
  n = 0; await assert.rejects(W.inviaAppello(P(async () => { n++; throw new Error('Operatore non autorizzato.'); }), {}, aspetta), /autorizzato/); assert.equal(n, 1);
});
