/* RICHIESTE DI PREVENTIVO: lettura, regole e salvataggio contro un database finto. Nessuna rete, persone e importi inventati. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as Q from '../gestionale-zero/js/preventivi.js';
import * as U from '../gestionale-zero/js/ufficio.js';
import * as DB from '../gestionale-zero/js/demo.js';
import * as W from '../gestionale-zero/js/scrivi.js';
import { componi } from '../gestionale-zero/js/veri.js';
import { righe, OGGI } from './gestionale-zero-righe.mjs';

const ORA = OGGI + 'T09:00:00.000Z', V1 = OGGI + 'T08:00:00.1+00:00';
const RIGA = { id: 'q1', numero_preventivo: 'PRE-1', nome: 'ROSA', cognome: "D'ESEMPIO", azienda: null, telefono: '555 0190', email: 'rosa@example.invalid', origine: 'sito', servizio: 'Limousine Bus', luogo_partenza: 'APRICENA', destinazione: 'BARI', data_partenza: OGGI, numero_passeggeri: 12, messaggio: 'Prima riga\n<b>seconda</b>', importo_preventivo: 0, importo: 0, dettagli_offerta: null, stato: 'Nuovo', created_at: V1, updated_at: V1 };
function finto(riga = {}, risposta = { success: true, number: 'DG-PV-2026-000001', signedUrl: 'https://esempio.invalid/x.pdf' }) {
  const d = righe(), log = []; d.preventivi = [{ ...RIGA, ...riga }, { ...RIGA, id: 'q2', origine: 'gestionale', stato: 'Accettato', numero_preventivo: 'PRE-2' }]; let k = 0;
  const L = { leggi: async (t, o) => d[t].filter(r => 'eq.' + r.id === o.id), metti: async (t, x) => { log.push(['+' + t, x]); d[t].push({ created_at: ORA, updated_at: ORA, ...x }); }, cambia: async (t, id, x) => { log.push(['~' + t, x]); return Object.assign(d[t].find(r => r.id === id), x, { updated_at: 'dopo' + ++k }); }, funzione: async (n, x) => { log.push([n, x]); return risposta; } };
  const s = () => componi(structuredClone(d), OGGI).s; return { d, log, L, s, fai: async (...ops) => { const P = W.prepara(s(), ops, { chi: 'Nicola', ora: ORA, nuovoId: () => 'nuovo' + ++k }); await W.invia(P.passi, L); return { atteso: P.s, s: s() }; } };
}
const uno = (s, id = 'q1') => s.preventivi.find(q => q.id === id), modulo = q => ({ id: q.id, nome: q.nome, cognome: q.cognome, azienda: q.azienda, tel: q.tel, email: q.email, servizio: q.servizio, da: q.da, a: q.a, giorno: q.giorno, persone: String(q.persone), importo: q.importo, dettagli: q.dettagli });
const senza = q => ({ ...q, agg: '', ora: '', numero: '' });

test('la richiesta dal sito si legge, si ripulisce e avvisa finché non si risponde', () => {
  const s = finto().s(), q = uno(s); assert.equal(Q.chiE(q), 'Rosa D’Esempio'); assert.equal(q.a, 'Bari'); assert.equal(q.persone, 12); assert.equal(q.sito, true); assert.match(q.messaggio, /^Prima riga\n/); assert.doesNotMatch(q.messaggio, /[<>]/);
  const N = U.notifiche(s, OGGI, 'Nicola').filter(n => n.az === 'preventivo'); assert.deepEqual(N.map(n => n.rif), ['q1']); assert.match(N[0].t, /chiede un preventivo/); assert.equal(U.notifiche(finto({ stato: 'Inviato' }).s(), OGGI, 'Nicola').some(n => n.az === 'preventivo'), false);
  assert.deepEqual(Q.elenco(s).map(q => q.id), ['q1', 'q2']);
});
test('senza la tabella il gestionale si apre lo stesso', () => { assert.deepEqual(componi(righe(), OGGI).s.preventivi, []); });
test('prezzo e offerta: si scrive solo ciò che cambia', async () => {
  const f = finto(), x = await f.fai(Q.salva, { ...modulo(uno(f.s())), importo: 85050, dettagli: 'Bus e autista.\nPedaggi compresi.' }, ''); assert.deepEqual(f.log, [['~preventivi', { importo_preventivo: 850.5, importo: 850.5, dettagli_offerta: 'Bus e autista.\nPedaggi compresi.', operatore: 'Nicola', data_modifica: ORA }]]);
  assert.deepEqual(senza(uno(x.s)), senza(uno(x.atteso))); assert.equal(f.d.preventivi[0].cognome, "D'ESEMPIO");
  await f.fai(Q.salva, modulo(uno(f.s())), ''); assert.equal(f.log.length, 1); await f.fai(Q.salva, { ...modulo(uno(f.s())), persone: '20' }, ''); assert.equal(f.d.preventivi[0].numero_passeggeri, 20); assert.equal(f.d.preventivi[0].passeggeri, 20);
});
test('una richiesta scritta in ufficio torna uguale', async () => {
  const f = finto(), x = await f.fai(Q.salva, { id: '', nome: 'Scuola', cognome: '', tel: '555 0191', servizio: 'Gran Turismo', da: 'San Severo', a: 'Matera', giorno: '', persone: '50', importo: 0, dettagli: '' }, 'q9'); assert.deepEqual(senza(uno(x.s, 'q9')), senza(uno(x.atteso, 'q9'))); assert.equal(f.log[0][1].origine, 'gestionale'); assert.equal(U.notifiche(x.s, OGGI, 'Nicola').some(n => n.rif === 'q9'), false);
});
test('stato e PDF; se nel frattempo è cambiato non si scrive', async () => {
  const f = finto({ importo_preventivo: 500, importo: 500, dettagli_offerta: 'Bus e autista' }), x = await f.fai(Q.segna, { id: 'q1', stato: 'Inviato' }, ''); assert.equal(uno(x.s).stato, 'Inviato'); assert.deepEqual(Object.keys(f.log[0][1]).sort(), ['data_modifica', 'operatore', 'stato']);
  const d = { id: 'q1' }; await f.fai(Q.emetti, d, ''); assert.deepEqual(f.log.at(-1), ['professional-quotes', { action: 'generate', id: 'q1' }]); assert.equal(d.url, 'https://esempio.invalid/x.pdf'); assert.equal(d.numero, 'DG-PV-2026-000001');
  const P = W.prepara(f.s(), [Q.segna, { id: 'q1', stato: 'Accettato' }, ''], { chi: 'Nicola', ora: ORA, nuovoId: () => 'z' }), n = f.log.length; f.d.preventivi[0].updated_at = 'altro'; await assert.rejects(W.invia(P.passi, f.L), e => e.rileggi === true && /cambiato/.test(e.message)); assert.equal(f.log.length, n);
  await assert.rejects(finto({ importo: 1, importo_preventivo: 1, dettagli_offerta: 'Bus' }, { success: false, error: 'No' }).fai(Q.emetti, { id: 'q1' }, ''), /No/); await assert.rejects(finto().fai(Q.emetti, { id: 'q1' }, ''), /importo/);
});
test('ciò che non torna viene rifiutato e i conti non si muovono', async () => {
  const s = finto().s(), c = { chi: 'Nicola', ora: ORA, id: 'k' }, q = modulo(uno(s)); for (const [x, e] of [[{ nome: '' }, /nome/], [{ tel: '' }, /telefono/], [{ a: '' }, /destinazione/], [{ persone: '0' }, /persone/], [{ importo: -1 }, /importo/], [{ servizio: 'Razzo' }, /servizio/], [{ giorno: 'domani' }, /data/]]) assert.throws(() => Q.salva(s, { ...q, ...x }, c), e);
  assert.throws(() => Q.segna(s, { id: 'q1', stato: 'Convertito' }, c), /Stato/); assert.throws(() => Q.segna(finto({ stato: 'Convertito' }).s(), { id: 'q1', stato: 'Nuovo' }, c), /prenotazione/); const n = Q.salva(s, { ...q, importo: 90000 }, c); assert.deepEqual([n.movimenti, n.noleggi], [s.movimenti, s.noleggi]);
});
test('nella prova c’è una richiesta finta e si può modificare due volte', () => {
  let s = DB.crea(OGGI); const q = s.preventivi.find(q => q.sito); assert.ok(q); let k = 0; for (const p of ['30', '31']) s = Q.salva(s, { ...modulo(q), persone: p }, { chi: 'Nicola', ora: ORA, id: 'm' + k++ }); assert.equal(uno(s, q.id).persone, 31); assert.match(Q.testo(uno(s, q.id), 'Nicola', '1 gen'), /preventivo PRE-PROVA per Roma del 1 gen/);
});
test('senza offerta il PDF non parte: il messaggio del cliente non ci finisce dentro', async () => {
  const f = finto({ importo: 500, importo_preventivo: 500 }); assert.ok(uno(f.s()).messaggio); await assert.rejects(f.fai(Q.emetti, { id: 'q1' }, ''), /tua offerta/); assert.deepEqual(f.log, []);
});
