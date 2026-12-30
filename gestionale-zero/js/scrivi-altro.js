/* SALVATAGGIO VERO, TERZA PARTE (stesso interruttore, vedi scrivi.js): quote, compensi, conta di cassa, fornitori, controlli del bus, ritorno, posti DELGROSSO, piantine, locandine, archivio, capigruppo.
   Quarto valore = 1: l'operazione vive solo nella tabella in più (js/extra.js); se non c'è un invio proprio, basta quella. */
import * as R from './regole.js';
import * as M from './gestione.js';
import * as U from './ufficio.js';
import * as P from './posti.js';
import * as G from './gruppi.js';
import * as E from './economia.js';
import * as VV from './vivo.js';
import { riparti } from './partenza.js';
import { nomeOperatore } from './veri.js';
import { salvataggi as gruppiWa } from './gruppi-wa.js';
import { salvataggi as correzioni } from './correzioni.js';
import { CONTROLLI, PUBBLICATA, chiaveDoppia } from './extra.js';

/* la piantina come la vuole il database */
export const configurazione = (p, nome) => ({ name: nome, rows: p.file.map((r, i) => ({ label: `Fila ${i + 1}`, rowNumber: i + 1, cells: r.map(c => Number.isInteger(c) ? { id: String(c), type: 'seat', label: String(c), status: p.bloccati.includes(c) ? 'blocked' : 'available' } : { type: c }) })), ...(p.davanti ? { davanti: p.davanti } : {}) });
/* da quali pagamenti prendere la quota da passare: [[pagamento, centesimi]] */
export function daPassare(s, gita, chi, cent) {
  const X = [...s.movimenti.filter(m => m.tipo === 'incasso' && !m.tx && s.prenotazioni.some(p => p.id === m.pren && p.gita === gita)), ...s.movimenti.filter(m => m.tipo === 'entrata' && m.gita === gita && s.passaggi.some(q => q.pag === m.id))], out = []; let resta = cent;
  for (const m of X) { const c = (m.chi === chi ? m.cent : 0) + s.passaggi.filter(q => q.pag === m.id).reduce((a, q) => a + (q.a === chi ? q.cent : 0) - (q.da === chi ? q.cent : 0), 0), t = Math.min(resta, c); if (t > 0) { out.push([m.id, t]); resta -= t; } } return resta ? null : out;
}
export function altro({ ferma, cent, euro, VECCHIA, fresca, adesso, salva, corpo, conferma, fermataVera }) {
  const chiE = async (L, nome) => { const O = (await L.leggi('operatori_gestionale', { select: 'user_id,username,nome,attivo' })).filter(o => o.attivo !== false && nomeOperatore(o) === nome); if (O.length !== 1) throw ferma('Non riconosco l’operatore: fallo dal gestionale attuale.'); return O[0].user_id; };
  const vuoto = p => p.then(() => ''), uuid = () => crypto.randomUUID(), solo = nome => [nome, null, undefined, 1];
  const costo = (s, id) => { const c = s.costi.find(c => c.id === id), f = s.fornitori.find(f => f.id === c.fornitore); return { c, dati: { viaggio_id: c.gita, fornitore_id: f.id === 'altro' ? null : f.id, categoria: s.movimenti.find(m => m.id === c.mov)?.categoria || f.tipo, descrizione: [f.nome, c.nota].filter(Boolean).join(', '), importo_previsto: euro(c.cent) } }; };
  /* la piantina entra nella raccolta e da lì si pubblica: così il database la controlla e tiene la storia */
  async function piantina(L, d, p, nome, chi, copie = []) {
    if (p.davanti) throw ferma('Il posto accanto all’autista nel gestionale attuale non esiste: pubblicare questa piantina cambierebbe i posti del bus. Toglilo o tienila come bozza.');
    const io = await chiE(L, chi), id = uuid(); await L.metti('dg2_layout_library', { id, nome: (PUBBLICATA + nome).slice(0, 100), configurazione: configurazione(p, nome), created_by: io, updated_by: io });
    await (d.gita ? L.rpc('dg28_publish_trip_layout_v1', { p_viaggio_id: d.bus, p_layout_id: id }) : L.rpc('dg28_publish_bus_layout_v1', { p_autobus_id: d.mezzo, p_layout_id: id }));
    /* le gite che nel database hanno una copia della piantina del bus non la seguono da sole */
    let k = 0; for (const c of copie) try { await L.rpc('dg28_publish_trip_layout_v1', { p_viaggio_id: c, p_layout_id: id }); k++; } catch (e) { throw ferma(`Piantina del bus pubblicata, ma ${copie.length - k} gite hanno ancora quella di prima. ${e.message}`, { parziale: true }); }
  }
  const presenza = (L, p, ctx) => L.cambia('prenotazioni', p.id, { checkin_effettuato: p.salito, checked_in_at: p.salito ? ctx.ora : null, checkin_stato: p.salito ? 'PRESENTE' : 'NON_PRESENTE', checkin_operatore: p.salito ? ctx.chi : null });
  const seSale = async (L, { d, prima, dopo, ctx }) => { const p = R.prenDi(dopo, d.pren); if (p.salito !== R.prenDi(prima, d.pren).salito) await presenza(L, p, ctx); };

  return [
    [U.segnaRientro, ['L’appello del ritorno', async (L, { d, dopo, ctx }) => { const p = R.prenDi(dopo, d.pren); if (p.rientrato) await L.metti('dg_rientro_appello', { prenotazione_id: p.id, viaggio_id: p.bus, risalito_at: ctx.ora, operatore: ctx.chi }); else await L.togli('dg_rientro_appello', p.id, 'prenotazione_id'); }]],
    [P.riserva, ['I posti DELGROSSO', (L, { d }) => vuoto(L.rpc('dg_reserve_company_seats', { p_trip_id: d.bus, p_seats: d.posti.map(String), p_note: String(d.nota || '').trim() || null }))]],
    [P.liberaRiservato, ['Il posto', async (L, { d, prima }) => {
      const r = R.busDi(R.gitaDi(prima, d.gita), d.bus).riservati.find(r => r.n === d.posto); if (!r.pren) throw ferma(VECCHIA, { rileggi: true }); const { b, posti } = await adesso(L, { id: r.pren }); if (!b.riserva_aziendale || !posti.map(Number).includes(d.posto)) throw ferma(VECCHIA, { rileggi: true });
      const resta = posti.filter(n => Number(n) !== d.posto); await salva(L, r.pren, corpo(b, resta.length ? { posti: resta.length, totale: 0 } : { stato: 'Annullata' }), resta);
    }]],

    [U.passaQuota, ['Il passaggio di quota', async (L, { d, prima, ctx }) => {
      const X = daPassare(prima, d.gita, ctx.chi, d.cent); if (!X) throw ferma('Non trovo pagamenti tuoi per questa cifra: aggiorna.', { rileggi: true }); const [da, a] = [await chiE(L, ctx.chi), await chiE(L, d.a)]; let k = 0;
      for (const [pag, c] of X) try { await L.rpc('dg_transfer_quote_v61', { p_tipo_origine: 'viaggio', p_pagamento_id: pag, p_da_operatore_user_id: da, p_a_operatore_user_id: a, p_importo: euro(c), p_nota: 'Dal nuovo gestionale', p_request_id: uuid() }); k += c; } catch (e) { throw k ? ferma(`Passati solo ${euro(k).toFixed(2).replace('.', ',')} €. ${e.message}`, { parziale: true }) : e; }
    }]],
    [U.nuovoCompenso, ['Il compenso', (L, { dopo, ctx }) => { const c = dopo.compensi.find(c => c.id === ctx.id); return vuoto(L.metti('dg_compensi_nicola', { id: c.id, data_compenso: c.data, viaggio_id: c.gita || null, descrizione: c.testo, importo_compenso: euro(c.cent) })); }, d => !/nicola/i.test(d.per) ? 'Nel gestionale attuale i compensi sono solo quelli di Nicola.' : String(d.testo || '').trim().length < 4 ? 'Scrivi per che cosa, almeno 4 lettere.' : '']],
    [U.pagaCompenso, ['Il compenso', async (L, { d, dopo, ctx }) => {
      const m = dopo.movimenti.find(m => m.id === ctx.id), r = await L.rpc('dg_transfer_cash_for', { p_from_user_id: await chiE(L, m.chi), p_to_user_id: await chiE(L, m.a), p_amount: euro(m.cent), p_note: 'Compenso: ' + dopo.compensi.find(c => c.id === d.id).testo });
      try { await L.metti('dg_compensi_nicola_liquidazioni', { compenso_id: d.id, trasferimento_id: r.id, importo: euro(m.cent) }); } catch (e) { throw ferma(`I contanti sono passati, ma il compenso non risulta pagato: non ripetere. ${e.message}`, { parziale: true }); }
    }]],
    /* una conta al giorno: rifarla nel gestionale attuale conterebbe due volte i movimenti fra la prima e la seconda */
    [E.contaCassa, ['La conta di cassa', async (L, { d, prima, dopo, ctx }) => {
      const io = await chiE(L, ctx.chi), oggi = R.giornoDi(ctx.ora); if ((await L.leggi('cassa_chiusure', { operatore_user_id: 'eq.' + io, data_chiusura: 'eq.' + oggi, select: 'id' })).length) throw ferma('Oggi hai già contato la cassa: la prossima conta si fa domani.');
      const v = await L.rpc('dg_cash_preview_v2', {}), c = dopo.conte.at(-1); if (cent(v?.saldo_teorico) !== R.cassa(prima, ctx.chi)) throw ferma('I contanti del gestionale attuale e quelli del nuovo non coincidono: guarda «Confronto» prima di contare.', { rileggi: true });
      await L.rpc('dg_close_cash_day_v2', { p_counted: euro(d.contati), p_note: c.diff ? 'Differenza trovata contando, dal nuovo gestionale' : null, p_date: oggi });
    }]],
    [U.nuovoFornitore, ['Il fornitore', (L, { dopo, ctx }) => { const f = dopo.fornitori.find(f => f.id === ctx.id); return vuoto(L.metti('fornitori', { id: f.id, ragione_sociale: f.nome, categoria: f.tipo, telefono: f.tel || null, attivo: true })); }]],
    [U.nuovoCosto, ['Il costo', (L, { dopo, ctx }) => { const { c, dati } = costo(dopo, ctx.id); return vuoto(L.rpc('dg11_salva_costo_viaggio_v1', { p_id: c.id, p_dati: { ...dati, stato: 'Previsto', data_costo: c.entro } })); }, d => d.gita ? '' : 'Scegli la gita: nel gestionale attuale ogni costo è di una gita. Per le altre spese usa «Spesa».']],
    [U.pagaCosto, ['Il pagamento', (L, { d, dopo, ctx }) => { const { dati } = costo(dopo, d.id); return vuoto(L.rpc('dg11_salva_costo_viaggio_v1', { p_id: d.id, p_dati: { ...dati, stato: 'Pagato', metodo: d.metodo, data_costo: R.giornoDi(ctx.ora) } })); }]],
    /* i conti non si cancellano: si scrive la registrazione contraria, legata alla prima */
    [M.annullaMovimento, ['L’annullamento', async (L, { d, ctx }) => {
      const [m] = await L.leggi('economia_movimenti', { id: 'eq.' + d.id, select: '*' }); if (!m) throw ferma('Registrazione non trovata: aggiorna.', { rileggi: true }); if (m.origine !== 'manuale') throw ferma(m.origine === 'dg11_costo_viaggio' ? 'È il pagamento di un fornitore: correggilo dal gestionale attuale.' : 'Questa registrazione è automatica: non si annulla da qui.');
      if (m.operatore_user_id && m.operatore_user_id !== await chiE(L, ctx.chi)) throw ferma('L’ha registrata il collega: deve annullarla dal suo accesso.'); if ((await L.leggi('economia_movimenti', { riferimento: 'eq.' + m.id, origine: 'eq.storno', select: 'id' })).length) throw ferma('È già annullata: ho riletto i dati.', { rileggi: true });
      await L.metti('economia_movimenti', { id: uuid(), tipo: /entrata/i.test(m.tipo) ? 'Uscita' : 'Entrata', categoria: m.categoria, descrizione: ('Annullata: ' + (m.descrizione || m.categoria)).slice(0, 400), importo: m.importo, data_movimento: R.giornoDi(ctx.ora), metodo: m.metodo, viaggio_id: m.viaggio_id, flotta_id: m.flotta_id, origine: 'storno', riferimento: m.id, note: 'Annullata dal nuovo gestionale' });
    }, (d, s) => { const m = s.movimenti.find(m => m.id === d.id); return m?.pren ? 'Un incasso si corregge o si cancella dalla sua scheda.' : m?.noleggio ? 'L’incasso di un noleggio si corregge dal gestionale attuale.' : m?.categoria === 'Differenza di cassa' ? 'Una conta di cassa non si annulla.' : ''; }]],

    [U.salvaControllo, ['Il controllo', async (L, { dopo, ctx }) => { const c = dopo.controlliBus.find(c => c.id === ctx.id), K = Object.keys(CONTROLLI); await L.metti('checklist_mezzi', { id: c.id, flotta_id: c.mezzo, viaggio_id: c.gita || null, data_check: R.giornoDi(ctx.ora), ...Object.fromEntries(K.map(k => [CONTROLLI[k], c.ok.includes(k)])), note: c.note || null, esito: c.ok.length === K.length ? 'OK' : 'Incompleta', created_by: await chiE(L, ctx.chi) }); }]],
    [R.consenso, ['Il consenso', async (L, { d, prima }) => { const c = R.clienti(prima).find(c => c.k === d.k); if (R.telKey(c.tel).length < 9) throw ferma('Manca il telefono completo: scrivilo nella prenotazione.'); await L.rpc('dg_whatsapp_consenso', { p_telefono: c.tel, p_nome: c.nome, p_consenso: d.si ? 'si' : 'no' }); }]],
    ...gruppiWa({ ferma, chiE }),
    ...correzioni({ ferma, cent, euro, chiE, fresca, conferma }),
    [U.doppiaOk, ['Il controllo', async (L, { d, ctx }) => vuoto(L.metti('dg3_anomalie_verifiche', { chiave: chiaveDoppia(d.k), tipo: 'doppia', note: 'Doppia prenotazione controllata: va bene così', stato: 'risolta', created_by: await chiE(L, ctx.chi) }))]],

    [P.pubblica, ['La piantina', (L, { d, prima, ctx }) => vuoto(piantina(L, d, d.pianta, d.gita ? R.gitaDi(prima, d.gita).nome : R.mezzoDi(prima, d).nome, ctx.chi, d.gita ? [] : prima.gite.filter(g => !g.chiusa && !g.annullata && g.data >= R.giornoDi(ctx.ora)).flatMap(g => g.bus.filter(b => b.mezzo === d.mezzo && b.copia).map(b => b.id))))]],
    [P.togliPianta, ['La piantina', (L, { d, prima, ctx }) => { const g = R.gitaDi(prima, d.gita), m = R.mezzoDi(prima, { mezzo: R.busDi(g, d.bus).mezzo }); return vuoto(piantina(L, d, P.pianta(m), g.nome, ctx.chi)); }]],
    [P.salvaBozza, ['La bozza', async (L, { d, prima, dopo, ctx }) => { const x = dopo.piante.find(x => x.nome.toLowerCase() === String(d.nome).trim().replace(/\s+/g, ' ').toLowerCase()), io = await chiE(L, ctx.chi), conf = configurazione(P.pianta(x), x.nome); if (prima.piante.some(y => y.id === x.id)) await L.cambia('dg2_layout_library', x.id, { nome: x.nome, configurazione: conf, updated_by: io, updated_at: ctx.ora }); else await L.metti('dg2_layout_library', { id: x.id, nome: x.nome, configurazione: conf, created_by: io, updated_by: io }); }]],
    [P.togliBozza, ['La bozza', async (L, { d, ctx }) => { await L.cambia('dg2_layout_library', d.id, { attivo: false, updated_by: await chiE(L, ctx.chi), updated_at: ctx.ora }); }]],

    /* la locandina è la stessa che si vede sul sito, su ogni bus della gita */
    [M.allegaLocandina, ['La locandina', async (L, { d, prima, ctx }) => { const g = R.gitaDi(prima, d.gita), url = d.foto ? (await L.carica('locandine', `viaggi/${g.id}/${Date.parse(ctx.ora)}`, d.foto)).pubblico : null; for (const b of g.bus) await L.cambia('viaggi', b.id, { locandina: url }); return g.online ? url ? 'Si vede anche sul sito' : 'Tolta anche dal sito' : ''; }]],
    [P.archivia, ['Il file', async (L, { dopo, ctx }) => { const x = dopo.archivio.find(x => x.id === ctx.id), f = await L.carica('gestionale-documenti', `archivio/${x.id}`, x.dati); await L.metti('documenti_gestionali', { id: x.id, categoria: x.cartella, titolo: x.nome, viaggio_id: x.gita || null, flotta_id: x.mezzo || null, storage_bucket: 'gestionale-documenti', storage_path: f.via, mime_type: f.tipo, dimensione: f.peso }); }, (d, s) => s.mezzi.find(m => m.id === d.mezzo)?.esterno ? 'Il bus esterno non è nella flotta: lascia «Nessuno».' : '']],
    [P.togliFile, ['Il file', async (L, { d, prima }) => { const x = prima.archivio.find(x => x.id === d.id); await L.togli('documenti_gestionali', d.id); try { await L.via(x.via); return ''; } catch { return 'Tolto dall’elenco, ma il file occupa ancora spazio'; } }]],

    /* CAPIGRUPPO: la prenotazione è come le altre; referente, nomi, prezzo concordato e termine stanno nella tabella in più */
    [G.nuovoGruppo, ['Il gruppo', async (L, { dopo, ctx }) => { const p = R.prenDi(dopo, ctx.id); await salva(L, p.id, corpo({ cliente: p.nome, telefono: p.tel, note: p.nota, posti: p.posti.length, totale: euro(p.totale), viaggio_id: p.bus, fermata_partenza: await fermataVera(L, p.gita, p.fermata) }), p.posti); return conferma(L, p.id); }, undefined, 1]],
    [G.cambiaGruppo, ['Il gruppo', async (L, { d, prima, dopo }) => { const p = R.prenDi(dopo, d.pren), { b } = await fresca(L, R.prenDi(prima, d.pren)); await salva(L, p.id, corpo(b, { posti: p.posti.length, totale: euro(p.totale) }), p.posti); return conferma(L, p.id); }, undefined, 1]],
    [G.scriviNomi, ['I nomi', seSale, undefined, 1]], [G.appello, ['L’appello', seSale, undefined, 1]],

    [U.segnaInviato, solo('Il messaggio')], [U.segnaOrari, solo('L’orario')], [riparti, solo('La partenza')], [U.impostaAvviso, solo('La scelta degli avvisi')], [M.sfondoGita, solo('Lo sfondo')], [M.fotoGita, solo('La foto')], [M.finitaGita, solo('L’immagine')], [E.allineaBanca, solo('Il saldo della banca')], [VV.scegliTraguardo, solo('Il traguardo')]
  ];
}
