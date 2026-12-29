/* DATI VERI, SOLA LETTURA: le righe del database diventano lo stato del nuovo gestionale. Persone e importi inventati, nessuna rete. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as R from '../gestionale-zero/js/regole.js';
import * as PP from '../gestionale-zero/js/paypal.js';
import * as E from '../gestionale-zero/js/economia.js';
import * as U from '../gestionale-zero/js/ufficio.js';
import * as PO from '../gestionale-zero/js/posti.js';
import { componi, pulisci, bello, codicePaga } from '../gestionale-zero/js/veri.js';
import { righe, OGGI } from './gestionale-zero-righe.mjs';

const di = () => componi(righe(), OGGI), P = (s, id) => s.prenotazioni.find(p => p.id === id);
test('gite, bus BIS, fermate e posti', () => {
  const { s, chi } = di(), g = R.gitaDi(s, 'v1'); assert.equal(chi, 'Nicola'); assert.deepEqual(s.operatori, ['Nicola', 'Raffaele']);
  assert.equal(g.nome, 'Napoli & Spaccanapoli'); assert.equal(g.bus.length, 2); assert.equal(s.gite.length, 3); assert.equal(g.bus[1].mezzo, 'est-v2'); assert.equal(R.capienza(s, g), 16 + 8 - 2);
  assert.deepEqual(g.fermate.map(f => [f.nome, f.prezzo]), [['San Severo', undefined], ['Apricena', undefined], ['San Giovanni Rotondo', 2500]]); assert.equal(R.gitaDi(s, 'v3').annullata, true); assert.equal(R.gitaDi(s, 'v4').chiusa, true);
  assert.equal(P(s, 'p1').fermata, 'San Severo'); assert.deepEqual(P(s, 'p1').posti, [3, 4]); assert.match(R.fuoriVendita(s, g.bus[0], 1), /riservato/); assert.equal(R.occupante(s, 'v1', 'v2', 1).id, 'p3'); assert.equal(P(s, 'p1').nota, 'Vuole stare davanti'); assert.equal(R.bloccato(s, '5550199000').motivo, 'Non paga');
});
test('soldi: pagamenti, PayPal, noleggi, spese, consegne e conta di cassa, senza contare due volte', () => {
  const { s, confronto } = di(); assert.equal(R.pagato(s, 'p1'), 4000); assert.equal(R.residuo(s, P(s, 'p2')), 1000); assert.equal(R.pagato(s, 'p4'), 0);
  assert.equal(R.cassa(s, 'Nicola'), 4000 + 2000 - 2000 - 5000 + 10000 - 100); assert.equal(R.cassa(s, 'Raffaele'), 1000 + 5000 + 30000 - 10000 + 0);
  assert.equal(PP.saldo(s), 2000); assert.ok(PP.quadratura(s).torna); assert.equal(s.movimenti.filter(m => m.categoria === 'Noleggio').length, 1); assert.equal(new Set(s.movimenti.map(m => m.id)).size, s.movimenti.length);
  assert.deepEqual(confronto.righe.filter(r => !r.ok), []); assert.ok(confronto.righe.length >= 11); assert.ok(E.controlli(s, OGGI)); assert.ok(U.numeri || U.anno(s, OGGI.slice(0, 4), OGGI));
});
test('il confronto segnala una differenza e un posto senza numero', () => {
  const d = righe(); d.prenotazioni.find(p => p.id === 'p1').pagato = 35; d.prenotazione_posti = d.prenotazione_posti.filter(x => x.prenotazione_id !== 'p3'); d.prenotazioni.find(p => p.id === 'p3').posti_selezionati = '';
  const { confronto: c } = componi(d, OGGI), no = c.righe.filter(r => !r.ok); assert.deepEqual(no.map(r => r.voce).sort(), ['Da incassare', 'Incassato', 'Persone']); assert.ok(c.note.some(n => /1 persone ma 0 posti/.test(n)));
});
test('chi prenota dal sito e chi paga finiscono nelle notifiche', () => {
  const { s } = di(), N = U.notifiche(s, OGGI, 'Nicola'); assert.ok(N.some(n => n.id === 'p:p2' && /Dal sito/.test(n.d))); assert.ok(N.some(n => n.id === 't:g3')); assert.ok(N.some(n => n.id === 'm:g2' && /Raffaele/.test(n.d))); assert.ok(!N.some(n => n.id === 'm:g1'));
});
test('i testi scritti dai clienti non diventano codice', () => {
  const brutto = `<img src=x onerror="alert('1')">&lt;b&gt;`; assert.doesNotMatch(pulisci(brutto), /[<>"'`]|&[a-z#]/i); assert.equal(bello("d'angelo LUCA"), 'D’Angelo Luca');
  const d = righe(); for (const t of Object.values(d)) if (Array.isArray(t)) for (const r of t) for (const k of ['cliente', 'cliente_nome', 'telefono', 'fermata_partenza', 'nome', 'punto_incontro', 'note', 'descrizione', 'titolo', 'referente']) if (k in r && !(t === d.operatori_gestionale)) r[k] = brutto + (r[k] || '');
  assert.doesNotMatch(JSON.stringify(componi(d, OGGI).s.prenotazioni.concat(componi(d, OGGI).s.gite)).replace(/\\?"/g, ''), /[<>`]/);
});
test('nessuna scrittura: le sole richieste POST sono accesso, rinnovo, lettura della cassa e lettura di PayPal', () => {
  const t = readFileSync(new URL('../gestionale-zero/js/veri.js', import.meta.url), 'utf8'); assert.doesNotMatch(t, /'(PATCH|PUT|DELETE)'/); assert.equal(t.match(/method: 'POST'/g).length, 5); /* «config» con una prenotazione chiede soltanto se si può pagare e quanto */ assert.deepEqual(t.match(/action: '\w+'/g), ["action: 'attesta'", "action: 'config'"]); assert.equal(t.match(/fetch\(/g).length, 1);
});
test('gita fatta: chi ha disdetto perde quanto ha pagato; se la gita non parte, si rende', () => {
  const prova = f => { const d = righe(), b = d.prenotazioni.find(p => p.id === 'p1'); b.stato = 'Annullata'; f(d.viaggi.find(v => v.id === b.viaggio_id)); const { s } = componi(d, OGGI); return { p: P(s, 'p1'), q: E.quadroGita(s, P(s, 'p1').gita, OGGI) }; };
  const fatta = prova(v => { v.data_partenza = R.piuGiorni(OGGI, -5); }); assert.equal(fatta.p.trattenuto, true); assert.equal(fatta.q.daRendere, 0); assert.equal(fatta.q.trattenuto, 4000);
  const dopo = prova(() => {}); assert.ok(!dopo.p.trattenuto); assert.equal(dopo.q.daRendere, 4000);
  const saltata = prova(v => { v.data_partenza = R.piuGiorni(OGGI, -5); v.stato = 'Annullato'; }); assert.ok(!saltata.p.trattenuto); assert.equal(saltata.q.daRendere, 4000);
});
test('una prova PayPal chiusa con metodo Altro va a zero senza toccare cassa e conto PayPal', () => {
  const prima = di().s, d = righe(); d.pagamenti.push({ id: 'chiusura', prenotazione_id: 'p3', viaggio_id: 'v2', importo: -20, tipo: 'Rimborso', stato: 'Registrato', metodo: 'Altro', data_pagamento: OGGI, created_at: OGGI + 'T10:00:00Z', incassato_da_user_id: d.pagamenti[0].incassato_da_user_id });
  const { s } = componi(d, OGGI); assert.equal(R.pagato(s, 'p3'), 0); assert.equal(PP.saldo(s), PP.saldo(prima)); for (const c of ['Nicola', 'Raffaele']) assert.equal(R.cassa(s, c), R.cassa(prima, c));
});
test('operatori: nome di accesso e permessi sono quelli del database', () => {
  const d = righe(); Object.assign(d.operatori_gestionale[0], { ruolo: 'admin', permessi: {} }); Object.assign(d.operatori_gestionale[1], { ruolo: 'operatore', permessi: { cassa: { write: false, delete: false }, flotta: { delete: false } } });
  const { s } = componi(d, OGGI), puo = n => U.AREE.map(a => U.puo(s.ruoli[n], a)); assert.equal(s.ruoli.Nicola.accesso, 'nicola'); assert.deepEqual(puo('Nicola'), U.AREE.map(() => 'tutto'));
  assert.deepEqual(puo('Raffaele'), ['tutto', 'solo vedere', 'tutto', 'tutto, ma non cancellare', 'tutto', 'niente']);
  assert.deepEqual(U.AREE.map(a => U.puo({ ruolo: 'cassa' }, a)), ['solo vedere', 'tutto', 'tutto', 'niente', 'tutto', 'niente']); assert.deepEqual(U.AREE.map(a => U.puo({ ruolo: 'lettura' }, a)), ['solo vedere', 'solo vedere', 'solo vedere', 'solo vedere', 'solo vedere', 'niente']);
  /* ruolo sconosciuto o mancante: il database non fa passare, la pagina non promette niente */
  assert.equal(U.puo({ ruolo: 'boh', permessi: { cassa: { read: true } } }, 'Soldi e cassa'), 'niente'); assert.equal(U.puo(undefined, 'Bus'), 'niente');
});
test('link per pagare: vero, solo per chi deve pagare e con la cifra confermata dal server', async () => {
  const { s } = di(), id = 'p2', resta = R.residuo(s, P(s, id)), t = PO.testoLink(s, id, 'Nicola', PO.linkPaga(id, 'a+b/c')); assert.ok(resta > 0);
  assert.match(t, /https:\/\/www\.delgrossoviaggi\.it\/paga\.html#p2\.a%2Bb%2Fc\n/); assert.doesNotMatch(t, /\[|undefined/);
  assert.equal(PO.noLink(s, id, '2000-01-01'), ''); assert.match(PO.noLink(s, id, '2999-01-01'), /partita/); P(s, id).annullata = true; assert.match(PO.noLink(s, id, '2000-01-01'), /annullata/); P(s, id).annullata = false; P(s, id).totale = R.pagato(s, id); assert.match(PO.noLink(s, id, '2000-01-01'), /già tutto pagato/);
  const via = [], server = (riga, r) => async (v, o) => { via.push([v, o]); return v.startsWith('/rest/') ? riga : r; }, si = { enabled: true, payable: true, importo: resta / 100 }, C = [{ confirmation_token: 'abc' }];
  assert.equal(await codicePaga(id, resta, server(C, si)), 'abc');
  /* si legge e si chiede soltanto: nessun ordine e nessuna registrazione */
  assert.equal(via.length, 2); assert.equal(via[0][1], undefined); assert.deepEqual(JSON.parse(via[1][1].body), { action: 'config', bookingId: id, token: 'abc' });
  await assert.rejects(codicePaga(id, resta + 100, server(C, si)), e => e.cambiata === true); await assert.rejects(codicePaga(id, resta, server([], si)), /non trovata/); await assert.rejects(codicePaga(id, resta, server([{ confirmation_token: null }], si)), /codice/);
  await assert.rejects(codicePaga(id, resta, server(C, { enabled: false })), /non è attivo/); await assert.rejects(codicePaga(id, resta, server(C, { enabled: true, payable: false, message: 'È scaduto.' })), /scaduto/); await assert.rejects(codicePaga(id, resta, async v => { if (v.startsWith('/rest/')) return C; throw new Error('rete'); }), /rete/);
});
