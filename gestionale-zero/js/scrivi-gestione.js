/* SALVATAGGIO VERO, SECONDA PARTE (stesso interruttore della prima, vedi scrivi.js): gite, noleggi, flotta, scadenze, guasti e cose da fare. */
import * as R from './regole.js';
import * as M from './gestione.js';
import * as U from './ufficio.js';
import { cambiaPrezzo } from './prezzo.js';
import { partiFermata, piantina } from './veri.js';
import { cambiaBus } from './cambio.js';
import { configurazione } from './scrivi-altro.js';
import { INCLUSI } from './extra.js';

const INTERO = 'Pagamento completo alla prenotazione.', RINTERO = /\s*pagamento\s+(?:intero\s+|completo\s+)?alla\s+prenotazione\.?|\s*pagamento\s+intero\.?/ig, ora5 = x => String(x || '').slice(0, 5), unisci = (...x) => x.filter(Boolean).join('. ');
/* percorso scritto in una riga: «San Severo, Bari» diventa partenza e destinazione */
export const percorso = t => { const x = String(t).split(/\s*[,→]\s*|\s+[-–]\s+/).filter(Boolean); return x.length > 1 ? [x[0], x.slice(1).join(', ')] : ['Da definire', x[0]]; };
/* la piantina del bus esterno come la vuole il database; il nome lo vedono solo gli operatori */
const esterna = m => configurazione({ file: m.file, bloccati: [] }, m.di), pari = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function gestione({ ferma, cent, euro, VECCHIA, conto }) {
  const viaggio = async (L, id, g) => { const [v] = await L.leggi('viaggi', { id: 'eq.' + id, select: '*' }); if (!v || g && (v.data_partenza !== g.data || cent(v.prezzo) !== g.prezzo)) throw ferma(VECCHIA, { rileggi: true }); return v; };
  const fermate = (L, id) => L.leggi('viaggi_fermate', { viaggio_id: 'eq.' + id, select: '*', order: 'ordine.asc' }).then(F => F.filter(f => f.attiva !== false));
  const corpo = (v, o) => ({ titolo: v.titolo, destinazione: v.destinazione, data_partenza: v.data_partenza, ora_partenza: v.ora_partenza || null, prezzo: Number(v.prezzo), posti_totali: v.posti_totali, autobus_id: v.autobus_id || null, autobus: v.autobus || null, descrizione: v.descrizione || null, pubblicato: v.pubblicato || 'NO', stato: v.stato || 'Programmato', minimo_partecipanti: v.minimo_partecipanti || 40, ...o });
  const bus = async (L, id) => { const [f] = await L.leggi('flotta', { id: 'eq.' + id, select: 'id,titolo,marca,modello,posti' }); if (!f) throw ferma('Bus non trovato: aggiorna.'); return { autobus_id: f.id, autobus: f.titolo || [f.marca, f.modello].filter(Boolean).join(' '), posti_totali: Number(f.posti) }; };
  /* salva il viaggio con le sue fermate. Un bus già impegnato viene tolto dal database senza errore: qui si dice */
  async function salvaViaggio(L, id, dati, F) {
    const r = await L.rpc('dg_save_trip_v15', { p_id: id, p_data: dati, p_stops: F.map(f => f.scritta), p_site_stops: F.filter(f => f.sito).map(f => f.scritta) }), note = [];
    if (dati.autobus_id && r && r.autobus_id !== dati.autobus_id) note.push('Il bus risulta già impegnato: la gita è salvata senza bus');
    try { const ora = await fermate(L, id); for (const f of F) { const x = ora.find(x => x.nome === f.scritta), p = f.prezzo ? euro(f.prezzo) : null; if (x && (ora5(x.orario) !== f.ora || (x.punto_incontro || '') !== f.punto || cent(x.prezzo) !== (f.prezzo || 0))) await L.cambia('viaggi_fermate', x.id, { orario: f.ora || null, punto_incontro: f.punto || null, prezzo: p }); } }
    catch { note.push('Controlla orari e prezzi delle fermate: qualcuno potrebbe non essere salvato'); }
    return note.join('. ');
  }
  /* con la tabella in più (js/extra.js) queste cose si salvano a parte */
  const nonSalvati = (g, era, extra) => { if (extra) return g.fine && g.fine !== g.data && g.fine !== era?.fine ? 'Nel gestionale attuale il bus risulta impegnato solo il primo giorno' : ''; const x = [g.fine && g.fine !== g.data && g.fine !== era?.fine ? 'ritorno in un altro giorno' : '', g.rientro && g.rientro !== era?.rientro ? 'ora di rientro' : '', g.foto && g.foto !== era?.foto ? 'foto' : '', g.inclusi.join() !== (era?.inclusi || INCLUSI).join() ? 'quello che è compreso' : ''].filter(Boolean); return x.length ? `Non si salva ancora: ${x.join(', ')}` : ''; };
  const primaOra = F => F.map(f => ora5(f.ora ?? f.orario)).filter(Boolean).sort()[0] || null;
  const costo = async (L, id, c, era) => { if (c === era) return ''; try { await L.cambia('viaggi', id, { costo_totale: euro(c) }); return ''; } catch { return 'I costi previsti sono da riscrivere'; } };

  async function gita(L, { d, prima, dopo, ctx }) {
    if (!d.id) {
      const g = R.gitaDi(dopo, ctx.id), F = g.fermate.map(f => ({ scritta: f.nome, sito: true, ora: f.ora, punto: f.luogo, prezzo: f.prezzo }));
      const n = await salvaViaggio(L, g.id, { titolo: g.nome, destinazione: g.nome, data_partenza: g.data, ora_partenza: primaOra(g.fermate), prezzo: euro(g.prezzo), ...await bus(L, d.mezzo), descrizione: unisci(g.inclusi.length ? 'Comprende: ' + g.inclusi.join(', ') : '', g.pagamentoIntero ? INTERO.slice(0, -1) : '') || null, pubblicato: 'NO', stato: 'Programmato', minimo_partecipanti: g.minimo || 40 }, F);
      return unisci('Non è ancora sul sito', n, await costo(L, g.id, g.costi, 0), nonSalvati(g, null, dopo.extra));
    }
    const era = R.gitaDi(prima, d.id), g = R.gitaDi(dopo, d.id), note = [], lette = []; for (const b of era.bus) lette.push([b, await viaggio(L, b.id, b.id === era.id ? era : null), await fermate(L, b.id)]);
    const vere = new Set(lette[0][2].flatMap(f => partiFermata(f.nome).map(x => x.nome))); if (lette.some(([, , X]) => X.some(f => partiFermata(f.nome).length > 1))) throw ferma('In questa gita una riga contiene più fermate: modificala dal gestionale attuale.');
    for (const [b, v, X] of lette) {
      /* una fermata scritta solo in una prenotazione si vede nella gita ma nel viaggio non c'è: non va aggiunta, o finirebbe sul sito. Una che c'è solo sul secondo bus resta lì */
      const finte = new Set(vere.size ? era.fermate.filter(f => !vere.has(f.nome)).map(f => f.nome) : []), F = g.fermate.filter(f => !finte.has(f.nome) || X.some(x => partiFermata(x.nome)[0]?.nome === f.nome)).map(f => { const x = X.find(x => partiFermata(x.nome)[0]?.nome === f.nome); return { scritta: x?.nome || f.nome, sito: x ? x.sul_sito !== false : true, ora: f.ora, punto: f.luogo, prezzo: f.prezzo }; }); for (const x of X) { const n = partiFermata(x.nome)[0]?.nome; if (!era.fermate.some(f => f.nome === n)) F.push({ scritta: x.nome, sito: x.sul_sito !== false, ora: ora5(x.orario), punto: x.punto_incontro || '', prezzo: cent(x.prezzo) || undefined }); }
      const o = { data_partenza: g.data, prezzo: euro(g.prezzo), minimo_partecipanti: g.minimo || v.minimo_partecipanti || 40 };
      if (g.nome !== era.nome) { o.titolo = b.id === era.id ? g.nome : `${g.nome} — BIS · BUS ${v.bis_numero || 2}`; o.destinazione = g.nome; }
      /* il titolo del gestionale attuale spesso porta la data: se cambia, cambia anche lì */
      if (!o.titolo && g.data !== era.data) o.titolo = v.titolo.replace(era.data.split('-').reverse().join('/'), g.data.split('-').reverse().join('/'));
      if (!v.ora_partenza || ora5(v.ora_partenza) === primaOra(X)) o.ora_partenza = primaOra(g.fermate);
      if (g.pagamentoIntero !== era.pagamentoIntero) o.descrizione = g.pagamentoIntero ? `${v.descrizione ? v.descrizione.trim() + '\n' : ''}${INTERO}` : String(v.descrizione || '').replace(RINTERO, '').trim() || null;
      if (b.id === era.id && d.mezzo !== b.mezzo) Object.assign(o, await bus(L, d.mezzo));
      try { note.push(await salvaViaggio(L, b.id, corpo(v, o), F)); } catch (e) { throw b.id === era.id ? e : ferma(`Il primo bus è salvato, il secondo no: ${e.message}`, { parziale: true }); }
    }
    return unisci(...new Set(note), await costo(L, g.id, g.costi, era.costi), nonSalvati(g, era, dopo.extra));
  }
  /* CAMBIO BUS: bus e posti in una richiesta sola (dg_cambia_bus_v1): nel database cambia tutto o niente.
     Se la risposta non arriva si rilegge, per dire che cosa è successo davvero */
  async function sostituisci(L, { d, prima, dopo }) {
    const era = R.gitaDi(prima, d.gita), b = R.busDi(era, d.bus), ora = R.busDi(R.gitaDi(dopo, d.gita), d.bus), v = await viaggio(L, b.id, b.id === era.id ? era : null), num = X => X.map(Number).sort((x, y) => x - y), testo = X => num(X).map(String);
    const siedono = async () => { const x = {}; for (const r of await L.leggi('prenotazione_posti', { viaggio_id: 'eq.' + b.id, select: 'prenotazione_id,posto' })) (x[r.prenotazione_id] ||= []).push(String(r.posto).trim()); return x; }, adesso = await siedono(), nuovi = {};
    /* un bus tolto dalla flotta qui risulta «da assegnare»: si può sostituire lo stesso */ if (b.mezzo !== v.autobus_id && !b.mezzo.startsWith('est-')) throw ferma(VECCHIA, { rileggi: true });
    for (const p of R.sulBus(prima, era.id, b.id)) { if (num(adesso[p.id] || []).join() !== num(p.posti).join()) throw ferma('Nel frattempo i posti sono cambiati: ho riletto i dati, riprova.', { rileggi: true }); const q = R.prenDi(dopo, p.id).posti; if (num(q).join() !== num(p.posti).join()) nuovi[p.id] = testo(q); }
    /* i posti DELGROSSO: una prenotazione può tenerne più di uno */
    const ris = {}; (b.riservati || []).forEach((r, i) => { if (r.pren) (ris[r.pren] ||= []).push(ora.riservati[i].n); }); for (const [id, q] of Object.entries(ris)) if (num(q).join() !== num(adesso[id] || []).join()) nuovi[id] = testo(q);
    const chiede = { p_trip_id: b.id, p_bus_prima: v.autobus_id || null, p_prima: adesso, p_posti: nuovi }, conf = d.esterno && esterna(R.trova(dopo.mezzi, ora.mezzo, 'Mezzo'));
    try { await (conf ? L.rpc('dg_bus_esterno_v1', { ...chiede, p_configurazione: conf }) : L.rpc('dg_cambia_bus_v1', { ...chiede, p_bus_id: d.mezzo })); }
    catch (e) {
      if (!e.incerto) throw e; let x, s, est; try { [x] = await L.leggi('viaggi', { id: 'eq.' + b.id, select: 'id,autobus_id' }); s = await siedono(); if (conf) [est] = await L.leggi('dg3_autobus_esterni_viaggio', { viaggio_id: 'eq.' + b.id, select: 'viaggio_id,configurazione' }); } catch { throw e; }
      if ((conf ? x && !x.autobus_id && est?.configurazione?.name === conf.name && pari(piantina(est.configurazione), piantina(conf)) : x?.autobus_id === d.mezzo) && Object.entries({ ...adesso, ...nuovi }).every(([id, q]) => num(s[id] || []).join() === num(q).join())) return '';
      throw ferma('La linea è caduta e il cambio non risulta fatto: bus e posti sono quelli di prima. Aspetta un minuto, aggiorna e riprova.', { incerto: true, rete: true });
    }
  }
  const forzate = new Set();
  const daChiudere = async (L, g) => { const P = []; for (const b of g.bus) P.push(await L.rpc('dg_trip_closure_preview_v1', { p_trip_id: b.id })); return P; };

  const noleggio = async (L, id) => { const [n] = await L.leggi('noleggi_bus', { id: 'eq.' + id, select: '*' }); if (!n) throw ferma('Noleggio non trovato: aggiorna.', { rileggi: true }); const X = await L.leggi('noleggi_bus_mezzi', { noleggio_id: 'eq.' + id, select: 'flotta_id' }); return { n, mezzi: X.length ? X.map(x => x.flotta_id) : n.flotta_id ? [n.flotta_id] : [] }; };
  const statoNol = (L, { n, mezzi }, stato) => L.rpc('dg_save_rental_v15', { p_id: n.id, p_vehicle_ids: stato === 'Annullato' ? [] : mezzi, p_data: { id_noleggio: n.id_noleggio || null, referente: n.referente || null, azienda: n.azienda || null, telefono: n.telefono || null, email: n.email || null, tratta_partenza: n.tratta_partenza, tratta_destinazione: n.tratta_destinazione, data_partenza: n.data_partenza, ora_partenza: n.ora_partenza || null, data_ritorno: n.data_ritorno || null, passeggeri: n.passeggeri || 1, servizio_tipo: n.servizio_tipo || 'Andata e ritorno', prezzo_concordato: Number(n.prezzo_concordato) || 0, stato_noleggio: stato, note: n.note || null } });
  const scad = (s, id) => R.trova(s.scadenze, id, 'Scadenza'), vuoto = p => p.then(() => '');

  return [
    [M.salvaGita, ['La gita', gita]],
    [cambiaPrezzo, ['Il prezzo', async (L, { d, prima }) => { const g = R.gitaDi(prima, d.gita), V = []; for (const b of g.bus) V.push([b, await viaggio(L, b.id, b.id === g.id ? g : null)]); for (const [b] of V) await L.cambia('viaggi', b.id, { prezzo: euro(d.prezzo) }); }]],
    [U.cambiaOrari, ['Gli orari', async (L, { d, prima }) => {
      const g = R.gitaDi(prima, d.gita), X = []; for (const b of g.bus) X.push([await viaggio(L, b.id), await fermate(L, b.id)]);
      for (const [v, F] of X) { const era = primaOra(F); for (const f of F) { const P = partiFermata(f.nome); if (P.slice(1).some(p => d.ore[p.nome] && d.ore[p.nome] !== (g.fermate.find(x => x.nome === p.nome)?.ora || ''))) throw ferma(`${P[1].nome} è scritta insieme a ${P[0].nome}: cambia l’orario dal gestionale attuale.`); const o = d.ore[P[0]?.nome]; if (o && o !== ora5(f.orario)) { await L.cambia('viaggi_fermate', f.id, { orario: o }); f.orario = o; } } const nuova = primaOra(F); if (nuova && nuova !== ora5(v.ora_partenza) && (!v.ora_partenza || ora5(v.ora_partenza) === era)) await L.cambia('viaggi', v.id, { ora_partenza: nuova }); }
    }]],
    [M.sitoGita, ['Il sito', async (L, { d, prima }) => { for (const b of R.gitaDi(prima, d.gita).bus) await L.rpc('dg_set_trip_online_state', { p_trip_id: b.id, p_action: d.si ? 'ONLINE' : 'OFFLINE' }); }]],
    [R.aggiungiBus, ['Il secondo bus', async (L, { d, prima, dopo, ctx }) => { const g = R.gitaDi(prima, d.gita), v = await viaggio(L, g.id); if (d.esterno) { await L.rpc('dg_bis_esterno_v1', { p_trip_id: g.id, p_nuovo_id: ctx.id, p_configurazione: esterna(R.trova(dopo.mezzi, 'est-' + ctx.id, 'Mezzo')), p_publish: /si/i.test(v.pubblicato || '') }); return ''; } const r = await L.rpc('dg_open_trip_bis_v1', { p_source_trip_id: g.id, p_bus_id: d.mezzo, p_publish: /si/i.test(v.pubblicato || '') }); return r?.bus_conflict ? 'Il bus risulta già impegnato: il secondo è aperto senza bus' : ''; }]],
    [R.togliBus, ['Il secondo bus', async (L, { d }) => { const X = (await L.leggi('prenotazioni', { viaggio_id: 'eq.' + d.bus, select: 'id,stato' })).filter(b => !/annull|cancel/i.test(b.stato || '')); if (X.length) throw ferma('Nel frattempo qualcuno ha prenotato su questo bus: ho riletto i dati.', { rileggi: true }); await L.rpc('dg26_annulla_viaggio_e_prenotazioni_v1', { p_viaggio_id: d.bus, p_motivo: 'Secondo bus tolto dalla gita', p_conferma: 'ANNULLA VIAGGIO' }); }, (d, s) => d.bus === d.gita ? 'Il primo bus non si toglie: usa «Cambia bus».' : R.busDi(R.gitaDi(s, d.gita), d.bus).riservati?.length ? 'Su questo bus ci sono posti DELGROSSO: prima liberali.' : '']],
    [cambiaBus, ['Il cambio di bus', sostituisci]],
    /* le cose che non tornano si leggono prima; al secondo tocco si chiude lo stesso, come nel gestionale attuale */
    [R.chiudiGita, ['La chiusura', async (L, { d, prima }) => {
      const g = R.gitaDi(prima, d.gita), P = await daChiudere(L, g), no = P.flatMap(p => p.blockers || []), forse = [...new Set(P.flatMap(p => p.warnings || []))]; if (no.length) throw ferma(no[0]);
      if (forse.length && !forzate.has(g.id)) { forzate.add(g.id); throw ferma(`${forse.join(' ')} Per chiuderla lo stesso tocca di nuovo «Chiudi».`); }
      for (const [i, b] of g.bus.entries()) if (!P[i].already_closed) await L.rpc('dg_close_trip_v1', { p_trip_id: b.id, p_note: 'Chiusa dal nuovo gestionale', p_force: forse.length > 0 }); forzate.delete(g.id);
    }]],
    [R.riapriGita, ['La riapertura', async (L, { d, prima }) => { for (const b of R.gitaDi(prima, d.gita).bus) await L.rpc('dg_reopen_trip_v1', { p_trip_id: b.id, p_reason: d.motivo.trim() }); }]],
    [M.annullaGita, ['L’annullamento', async (L, { d, prima }) => { const g = R.gitaDi(prima, d.gita); for (const b of [...g.bus].reverse()) await L.rpc('dg26_annulla_viaggio_e_prenotazioni_v1', { p_viaggio_id: b.id, p_motivo: d.motivo.trim(), p_conferma: 'ANNULLA VIAGGIO' }); }, d => String(d.motivo || '').trim().length < 8 ? 'Scrivi il motivo per esteso, almeno 8 lettere.' : '']],

    [M.salvaNoleggio, ['Il preventivo', async (L, { dopo, ctx }) => { const n = R.trova(dopo.noleggi, ctx.id, 'Noleggio'), [da, a] = percorso(n.percorso); await statoNol(L, { n: { id: n.id, azienda: n.cliente, telefono: n.tel, tratta_partenza: da, tratta_destinazione: a, data_partenza: n.da, data_ritorno: n.a !== n.da ? n.a : null, prezzo_concordato: euro(n.importo) }, mezzi: [n.mezzo] }, 'Richiesto'); }, d => d.confermato ? 'Salvalo come preventivo: si conferma da solo quando registri l’acconto.' : '']],
    [M.statoNoleggio, ['Il noleggio', async (L, { d }) => { await statoNol(L, await noleggio(L, d.id), d.stato === 'annullato' ? 'Annullato' : 'Confermato'); }, (d, s) => d.stato === 'confermato' && !M.incassatoNoleggio(s, d.id) ? 'Per confermare registra l’acconto.' : '']],
    [M.incassaNoleggio, ['L’incasso', async (L, { d, prima, ctx }) => {
      const era = R.trova(prima.noleggi, d.id, 'Noleggio'), x = await noleggio(L, d.id); if (cent(x.n.prezzo_concordato) !== era.importo) throw ferma(VECCHIA, { rileggi: true }); const gia = M.incassatoNoleggio(prima, d.id);
      await L.rpc('dg_register_rental_payment', { p_noleggio_id: d.id, p_tipo: !gia && d.cent < era.importo ? 'Acconto' : 'Saldo', p_importo: euro(d.cent), p_metodo: d.metodo, p_data: R.giornoDi(ctx.ora), p_note: 'Registrato dal nuovo gestionale' });
      if (era.stato === 'preventivo') try { await statoNol(L, x, 'Confermato'); } catch (e) { throw ferma(`L’incasso è salvato, ma il noleggio non è confermato: ${e.message}`, { parziale: true }); }
    }]],

    [M.fermaMezzo, ['La sosta', (L, { dopo, ctx }) => { const f = R.trova(dopo.fermi, ctx.id, 'Sosta'); return vuoto(L.metti('dg_blocchi_flotta', { id: f.id, flotta_id: f.mezzo, data_inizio: f.da, data_fine: f.a, motivo: f.motivo })); }]],
    [M.riattivaMezzo, ['La sosta', (L, { d }) => vuoto(L.togli('dg_blocchi_flotta', d.id))]],
    [M.nuovaScadenza, ['La scadenza', (L, { dopo, ctx }) => { const x = scad(dopo, ctx.id); return vuoto(L.metti('scadenze_gestionale', { id: x.id, titolo: x.nota || x.tipo, tipo: x.tipo, stato: 'aperta', data_scadenza: x.data, descrizione: x.ogni ? `Si ripete ogni ${x.ogni} mesi` : null, importo: x.importo ? euro(x.importo) : null, ...(x.mezzo ? { riferimento_tipo: 'flotta', riferimento_id: x.mezzo } : {}) })); }]],
    [M.scadenzaFatta, ['La scadenza', async (L, x) => {
      const era = scad(x.prima, x.d.id), y = x.dopo.scadenze.find(y => y.id === era.id); await L.cambia('scadenze_gestionale', era.id, y ? { data_scadenza: y.data } : { stato: 'completata', completata_at: x.ctx.ora });
      if (x.d.cent) try { await conto(L, x); } catch (e) { throw ferma(`La scadenza è segnata, la spesa no: ${e.message}`, { parziale: true }); }
    }]],
    [M.togliScadenza, ['La scadenza', (L, { d }) => vuoto(L.cambia('scadenze_gestionale', d.id, { stato: 'annullata' }))]],

    [U.nuovoGuasto, ['Il guasto', (L, { dopo, ctx }) => { const g = dopo.guasti.find(g => g.id === ctx.id); return vuoto(L.metti('anomalie_gestionale', { id: g.id, flotta_id: g.mezzo, titolo: g.testo, priorita: g.grave ? 'Alta' : 'Media', stato: 'Aperta' })); }]],
    [U.risolviGuasto, ['Il guasto', (L, { d, dopo, ctx }) => vuoto(L.cambia('anomalie_gestionale', d.id, { stato: 'Risolta', data_risoluzione: R.giornoDi(ctx.ora), note: dopo.guasti.find(g => g.id === d.id).come || null }))]],
    [U.nuovaAttivita, ['L’attività', (L, { dopo, ctx }) => { const a = dopo.attivita.find(a => a.id === ctx.id); return vuoto(L.metti('attivita_gestionale', { id: a.id, titolo: a.testo, stato: 'aperta', priorita: a.urgente ? 'alta' : 'normale', scadenza: a.data, assegnata_a: a.di || null })); }]],
    [U.fattaAttivita, ['L’attività', (L, { d, dopo, ctx }) => { const f = dopo.attivita.find(a => a.id === d.id).fatta; return vuoto(L.cambia('attivita_gestionale', d.id, { stato: f ? 'completata' : 'aperta', completata_at: f ? ctx.ora : null })); }]],
    [U.blocca, ['Il blocco', (L, { d, ctx }) => vuoto(L.metti('dg_clienti_bloccati', { id: ctx.id, nome: d.nome, telefono: d.tel, motivo: d.motivo.trim() }))]],
    [U.sblocca, ['Lo sblocco', async (L, { d }) => { const k = R.telKey(d.tel), X = (await L.leggi('dg_clienti_bloccati', { select: 'id,telefono' })).filter(b => R.telKey(b.telefono) === k); if (!X.length) throw ferma('Non risulta bloccato: aggiorna.', { rileggi: true }); for (const b of X) await L.togli('dg_clienti_bloccati', b.id); }]]
  ];
}
