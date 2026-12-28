/* SALVATAGGIO VERO, seconda parte (spento): gite, noleggi, flotta, scadenze, guasti, attività. Database finto, nessuna rete. */
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../gestionale-zero/js/regole.js';
import * as M from '../gestionale-zero/js/gestione.js';
import * as U from '../gestionale-zero/js/ufficio.js';
import { cambiaPrezzo } from '../gestionale-zero/js/prezzo.js';
import { componi } from '../gestionale-zero/js/veri.js';
import * as W from '../gestionale-zero/js/scrivi.js';
import { percorso } from '../gestionale-zero/js/scrivi-gestione.js';
import { righe, OGGI } from './gestionale-zero-righe.mjs';

const ORA = OGGI + 'T09:00:00.000Z', BI = 'ad552f9c-ea54-4442-85fa-963e31255675', fra = n => R.piuGiorni(OGGI, n), eq = x => String(x).replace(/^eq\./, '');
function finto(prima = () => {}) {
  const d = { ...righe(), dg_blocchi_flotta: [], noleggi_bus_mezzi: [{ id: 'nm1', noleggio_id: 'n1', flotta_id: BI }] }, log = [], avvisi = { blockers: [], warnings: [] }; let k = 0; d.viaggi_fermate.forEach((f, i) => { f.id = 'f' + i; }); d.flotta.push({ id: 'gt53', titolo: 'GT PROVA', categoria: 'GT', posti: 53, attivo: true }); prima(d);
  const no = m => { throw new Error(W.spiega(m)); }, V = id => d.viaggi.find(v => v.id === id) || no('VIAGGIO_NON_TROVATO'), occupato = (bus, giorno, id) => d.viaggi.some(v => v.id !== id && v.autobus_id === bus && v.data_partenza === giorno && v.stato !== 'Annullato');
  const RPC = {
    dg_save_trip_v15({ p_id, p_data, p_stops, p_site_stops }) { let v = d.viaggi.find(v => v.id === p_id); if (!v) d.viaggi.push(v = { id: p_id }); Object.assign(v, p_data); if (v.autobus_id && occupato(v.autobus_id, v.data_partenza, v.id)) v.autobus_id = null; d.viaggi_fermate = d.viaggi_fermate.filter(f => f.viaggio_id !== p_id || p_stops.includes(f.nome)); p_stops.forEach((nome, i) => { let f = d.viaggi_fermate.find(f => f.viaggio_id === p_id && f.nome === nome); if (!f) d.viaggi_fermate.push(f = { id: 'nf' + ++k, viaggio_id: p_id, nome, attiva: true }); f.ordine = i + 1; f.sul_sito = p_site_stops.includes(nome); }); return v; },
    dg_set_trip_online_state({ p_trip_id, p_action }) { V(p_trip_id).pubblicato = p_action === 'ONLINE' ? 'SI' : 'NO'; },
    dg_open_trip_bis_v1({ p_source_trip_id, p_bus_id, p_publish }) { const v = V(p_source_trip_id), id = 'bis' + ++k, c = occupato(p_bus_id, v.data_partenza); d.viaggi.push({ ...v, id, bis_parent_id: v.id, bis_numero: 2, autobus_id: c ? null : p_bus_id, posti_totali: 53, pubblicato: p_publish ? 'SI' : 'NO' }); return { trip_id: id, bus_conflict: c }; },
    dg_trip_closure_preview_v1: () => structuredClone(avvisi), dg_close_trip_v1({ p_trip_id, p_force }) { if (avvisi.warnings.length && !p_force) no('CONFERMA_ANOMALIE_RICHIESTA'); d.dg_viaggi_chiusure.push({ id: 'ch' + ++k, viaggio_id: p_trip_id }); }, dg_reopen_trip_v1({ p_trip_id }) { d.dg_viaggi_chiusure = d.dg_viaggi_chiusure.filter(c => c.viaggio_id !== p_trip_id); },
    dg26_annulla_viaggio_e_prenotazioni_v1({ p_viaggio_id, p_conferma }) { assert.equal(p_conferma, 'ANNULLA VIAGGIO'); V(p_viaggio_id).stato = 'Annullato'; for (const b of d.prenotazioni) if (b.viaggio_id === p_viaggio_id) b.stato = 'Annullata'; },
    dg_save_rental_v15({ p_id, p_vehicle_ids, p_data }) { let n = d.noleggi_bus.find(n => n.id === p_id), pagato = d.noleggi_bus_pagamenti.filter(p => p.noleggio_id === p_id).length; if (p_data.stato_noleggio === 'Confermato' && !pagato) no('ACCONTO_OBBLIGATORIO_PER_CONFERMA'); if (!n) d.noleggi_bus.push(n = { id: p_id }); Object.assign(n, p_data, { flotta_id: p_vehicle_ids[0] || n.flotta_id || null }); d.noleggi_bus_mezzi = d.noleggi_bus_mezzi.filter(m => m.noleggio_id !== p_id).concat(p_vehicle_ids.map(f => ({ id: 'nm' + ++k, noleggio_id: p_id, flotta_id: f }))); },
    dg_register_rental_payment(x) { d.noleggi_bus_pagamenti.push({ id: 'np' + ++k, noleggio_id: x.p_noleggio_id, tipo: x.p_tipo, importo: x.p_importo, metodo: x.p_metodo, data_pagamento: x.p_data, created_at: ORA, incassato_da_user_id: 'u-nic' }); }
  };
  const L = { leggi: async (t, o) => structuredClone(d[t].filter(r => Object.entries(o).every(([c, v]) => ['select', 'order'].includes(c) || r[c] === eq(v)))), rpc: async (n, x) => { log.push([n, x]); return structuredClone(RPC[n](structuredClone(x))); }, metti: async (t, x) => { log.push(['+' + t, x]); d[t].push({ created_at: ORA, operatore_user_id: 'u-nic', ...x }); }, cambia: async (t, id, x) => { log.push(['~' + t, x]); const r = d[t].find(r => r.id === id); assert.ok(r, id); return Object.assign(r, x); }, togli: async (t, id) => { log.push(['-' + t, id]); const n = d[t].length; d[t] = d[t].filter(r => r.id !== id); assert.equal(d[t].length, n - 1); } };
  const leggi = () => componi(structuredClone(d), OGGI).s;
  return { d, log, avvisi, L, leggi, async fai(...ops) { const P = W.prepara(leggi(), ops, { chi: 'Nicola', ora: ORA, nuovoId: () => 'nuovo' + ++k }); const note = await W.invia(P.passi, L); return { note, atteso: P.s, s: leggi() }; } };
}
const perId = (a, b) => a[0] < b[0] ? -1 : 1;
const vista = s => ({
  gite: s.gite.map(g => [g.id, g.nome, g.data, g.prezzo, g.costi, g.minimo, g.fermate.map(f => [f.nome, f.ora, f.luogo || '', f.prezzo || 0]).sort(perId), g.bus.map(b => b.mezzo), !!g.pagamentoIntero, !!g.chiusa, !!g.annullata, g.online !== false]).sort(perId), pren: s.prenotazioni.map(p => [p.id, p.annullata]).sort(perId),
  nol: s.noleggi.map(n => [n.id, n.cliente, n.tel, n.percorso, n.da, n.a, n.mezzo, n.importo, n.stato, M.incassatoNoleggio(s, n.id)]).sort(perId), fermi: s.fermi.map(f => [f.id, f.mezzo, f.da, f.a, f.motivo]).sort(perId), scad: s.scadenze.map(x => [x.id, x.tipo, x.mezzo || '', x.data, x.ogni, x.importo || 0]).sort(perId),
  guasti: s.guasti.filter(g => !g.risolto).map(g => [g.id, g.mezzo, g.testo, g.grave]).sort(perId), att: s.attivita.filter(a => !a.fatta).map(a => [a.id, a.testo, a.data, a.urgente, a.di || '']).sort(perId), bloc: s.bloccati.map(b => [b.k, b.motivo]).sort(perId), cassa: s.operatori.map(o => R.cassa(s, o))
});
const torna = x => assert.deepEqual(vista(x.s), vista(x.atteso));
const NUOVA = (o = {}) => ({ nome: 'Gaeta', data: fra(40), prezzo: 3000, mezzo: BI, minimo: 40, fermate: [{ nome: 'San Severo', ora: '05:30', luogo: 'Stazione' }, { nome: 'Foggia', ora: '06:00', luogo: '', prezzo: 2500 }], inclusi: [], pagamentoIntero: true, ...o });

test('gita nuova: nasce fuori dal sito, con orari, punti e prezzi per fermata', async () => {
  const f = finto(), x = await f.fai(M.salvaGita, NUOVA(), 'g9'); torna(x); assert.match(x.note, /Non è ancora sul sito/); const v = f.d.viaggi.find(v => v.id === 'g9'); assert.deepEqual([v.pubblicato, v.posti_totali, v.ora_partenza, v.prezzo, v.stato], ['NO', 16, '05:30', 30, 'Programmato']);
  torna(await f.fai(M.sitoGita, { gita: 'g9', si: true })); assert.equal(v.pubblicato, 'SI');
});
test('se il bus è già preso in quel giorno non si invia niente', async () => { const f = finto(); await assert.rejects(f.fai(M.salvaGita, NUOVA({ data: fra(6) }), 'g9'), /occupato|impegnato/i); assert.equal(f.log.length, 0); });
test('modificare una gita non perde quello che il nuovo gestionale non conosce', async () => {
  const f = finto(); await f.fai(M.salvaGita, NUOVA(), 'g9'); const v = f.d.viaggi.find(v => v.id === 'g9'); Object.assign(v, { titolo: `GAETA ${fra(40).split('-').reverse().join('/')}`, descrizione: 'Testo lungo.\nPagamento completo alla prenotazione.', stato: 'Confermato', pubblicato: 'SI', autobus: 'IRIZAR' }); f.d.viaggi_fermate.find(x => x.nome === 'Foggia').nome = 'FOGGIA'; f.d.viaggi_fermate.find(x => x.nome === 'FOGGIA').sul_sito = false;
  const x = await f.fai(M.salvaGita, NUOVA({ id: 'g9', data: fra(41), prezzo: 3500, pagamentoIntero: false, fermate: [{ nome: 'San Severo', ora: '05:00', luogo: 'Villa' }, { nome: 'Foggia', ora: '05:40', luogo: '' }] })); torna(x);
  assert.equal(v.titolo, `GAETA ${fra(41).split('-').reverse().join('/')}`); assert.equal(v.descrizione, 'Testo lungo.'); assert.deepEqual([v.stato, v.pubblicato, v.prezzo, v.ora_partenza], ['Confermato', 'SI', 35, '05:00']); const F = f.d.viaggi_fermate.find(x => x.nome === 'FOGGIA'); assert.deepEqual([F.sul_sito, F.prezzo, F.orario], [false, null, '05:40']);
});
test('una gita con più fermate sulla stessa riga non viene toccata', async () => { const f = finto(), g = R.gitaDi(f.leggi(), 'v1'); await assert.rejects(f.fai(M.salvaGita, { ...NUOVA(), id: 'v1', data: g.data, prezzo: 2000, fermate: g.fermate }), /più fermate/); assert.equal(f.log.length, 0); });
test('prezzo e orari si cambiano su tutti i bus della gita', async () => {
  const f = finto(); torna(await f.fai(cambiaPrezzo, { gita: 'v1', prezzo: 2200 })); assert.deepEqual(f.d.viaggi.slice(0, 2).map(v => v.prezzo), [22, 22]);
  const g = R.gitaDi(f.leggi(), 'v1'), ore = Object.fromEntries(g.fermate.filter(x => x.ora).map(x => [x.nome, x.ora])); torna(await f.fai(U.cambiaOrari, { gita: 'v1', ore: { ...ore, 'San Severo': '05:45' } })); assert.equal(f.d.viaggi_fermate[0].orario, '05:45');
});
test('secondo bus, chiusura con avviso, riapertura e annullamento', async () => {
  const f = finto(); await f.fai(M.salvaGita, NUOVA(), 'g9'); const x = await f.fai(R.aggiungiBus, { gita: 'g9', mezzo: 'gt53' }); torna(x); assert.equal(x.s.gite.find(g => g.id === 'g9').bus.length, 2);
  await assert.rejects(f.fai(M.annullaGita, { gita: 'g9', motivo: 'Neve' }), /8 lettere/); torna(await f.fai(M.annullaGita, { gita: 'g9', motivo: 'Neve sulla strada' })); assert.equal(f.d.viaggi.filter(v => v.stato === 'Annullato').length, 3);
  const c = finto(d => { d.viaggi[3].archiviato_at = null; }); c.avvisi.warnings.push('Un saldo manca.'); await assert.rejects(c.fai(R.chiudiGita, { gita: 'v4' }), /Un saldo manca.*tocca di nuovo/); assert.equal(c.d.dg_viaggi_chiusure.length, 0); torna(await c.fai(R.chiudiGita, { gita: 'v4' })); torna(await c.fai(R.riapriGita, { gita: 'v4', motivo: 'Manca una spesa' }));
  c.avvisi.blockers.push('Non si può.'); await assert.rejects(c.fai(R.chiudiGita, { gita: 'v4' }), /Non si può/);
});
test('noleggi: preventivo, acconto che conferma, saldo e rinuncia', async () => {
  const f = finto(), N = { cliente: 'Scuola Verdi', tel: '555 0111', percorso: 'San Severo, Bari', da: fra(60), a: fra(61), mezzo: 'gt53', importo: 80000 }; await assert.rejects(f.fai(M.salvaNoleggio, { ...N, confermato: true }, 'n8'), /acconto/); torna(await f.fai(M.salvaNoleggio, N, 'n8')); await assert.rejects(f.fai(M.statoNoleggio, { id: 'n8', stato: 'confermato' }), /acconto/);
  f.d.noleggi_bus.at(-1).note = 'Da tenere'; torna(await f.fai(M.incassaNoleggio, { id: 'n8', cent: 20000, metodo: 'Bonifico' })); const n = f.d.noleggi_bus.at(-1); assert.deepEqual([n.stato_noleggio, n.note, n.flotta_id], ['Confermato', 'Da tenere', 'gt53']); torna(await f.fai(M.incassaNoleggio, { id: 'n8', cent: 60000, metodo: 'Contanti' })); assert.deepEqual(f.d.noleggi_bus_pagamenti.slice(-2).map(p => p.tipo), ['Acconto', 'Saldo']);
  await f.fai(M.salvaNoleggio, { ...N, da: fra(70), a: '' }, 'n7'); torna(await f.fai(M.statoNoleggio, { id: 'n7', stato: 'annullato' })); assert.deepEqual(percorso('Lucera'), ['Da definire', 'Lucera']); assert.deepEqual(percorso('Foggia → Roma'), ['Foggia', 'Roma']);
});
test('soste, scadenze, guasti, attività e clienti bloccati', async () => {
  const f = finto(); torna(await f.fai(M.fermaMezzo, { mezzo: 'gt53', da: fra(3), a: fra(5), motivo: 'Freni' }, 'b1')); torna(await f.fai(M.riattivaMezzo, { id: 'b1' }));
  torna(await f.fai(M.nuovaScadenza, { tipo: 'Assicurazione', mezzo: 'gt53', data: fra(15), ogni: 12, importo: 90000 }, 's9')); torna(await f.fai(M.scadenzaFatta, { id: 's9', cent: 90000, metodo: 'Bonifico' })); assert.equal(f.d.economia_movimenti.at(-1).importo, 900); torna(await f.fai(M.togliScadenza, { id: 's9' })); torna(await f.fai(M.scadenzaFatta, { id: 's1' })); assert.ok(f.d.scadenze_gestionale[0].completata_at || f.d.scadenze_gestionale[0].stato === 'aperta');
  torna(await f.fai(U.nuovoGuasto, { mezzo: 'gt53', testo: 'Tergicristallo', grave: true }, 'q1')); torna(await f.fai(U.risolviGuasto, { id: 'q1', come: 'Cambiato' })); assert.equal(f.d.anomalie_gestionale[0].stato, 'Risolta');
  torna(await f.fai(U.nuovaAttivita, { testo: 'Chiamare il museo', data: fra(2), urgente: true, di: 'Raffaele' }, 't1')); torna(await f.fai(U.fattaAttivita, { id: 't1' })); assert.equal(f.d.attivita_gestionale[0].stato, 'completata');
  torna(await f.fai(U.blocca, { nome: 'Prova Blocco', tel: '555 0444 111', motivo: 'Non si presenta' }, 'k1')); torna(await f.fai(U.sblocca, { tel: '555 0444 111' }));
});
test('una fermata scritta solo in una prenotazione non finisce fra quelle del viaggio, e una del secondo bus non si perde', async () => {
  const f = finto(); await f.fai(M.salvaGita, NUOVA(), 'g9'); await f.fai(R.aggiungiBus, { gita: 'g9', mezzo: 'gt53' }); const bis = f.d.viaggi.find(v => v.bis_parent_id === 'g9');
  f.d.viaggi_fermate.push(...['San Severo', 'Foggia', 'Termoli'].map((nome, i) => ({ id: 'bf' + i, viaggio_id: bis.id, nome, ordine: i, attiva: true, sul_sito: true, orario: '05:30' })));
  f.d.prenotazioni.push({ ...f.d.prenotazioni.find(b => !b.riserva_aziendale), id: 'strana', viaggio_id: 'g9', fermata_partenza: 'Bivio Vecchio', stato: 'Confermata', posti: 1, posti_selezionati: '9' });
  const g = R.gitaDi(f.leggi(), 'g9'); assert.ok(g.fermate.some(x => x.nome === 'Bivio Vecchio'));
  await f.fai(M.salvaGita, { ...NUOVA({ prezzo: 3500 }), id: 'g9', fermate: g.fermate.map(x => ({ ...x, prezzo: x.prezzo })) }, '');
  const nomi = id => f.d.viaggi_fermate.filter(x => x.viaggio_id === id).map(x => x.nome).sort(); assert.deepEqual(nomi('g9'), ['Foggia', 'San Severo']); assert.deepEqual(nomi(bis.id), ['Foggia', 'San Severo', 'Termoli']);
});
