/* SALVATAGGIO VERO, ACCESO il 28/12/2026 con il sì di Nicola. Traduce le operazioni del nuovo gestionale nelle stesse funzioni e tabelle che usa il gestionale attuale.
   Per spegnerlo basta rimettere ATTIVO a false: da qui non parte più nessuna richiesta e il gestionale torna in sola lettura.
   Regole: una scrittura non si ripete mai da sola; prima di cambiare una prenotazione si rilegge com'è adesso; ciò che non è in SA viene rifiutato prima di inviare qualcosa. */
import * as R from './regole.js';
import * as M from './gestione.js';
import * as U from './ufficio.js';
import * as AT from './attesa.js';
import * as PP from './paypal.js';
import { gestione } from './scrivi-gestione.js';
import { altro } from './scrivi-altro.js';
import { salvataggi } from './preventivi.js';
import { cambiate } from './extra.js';
import { API, CHIAVE, entrato, nomeOperatore, partiFermata } from './veri.js';
export const ATTIVO = true;
/* PROVA: si apre solo da un'anteprima Vercel con ?dati=veri&prova=1 e lascia passare soltanto una prenotazione di nome «Prova Gestionale», senza telefono e senza soldi, e il suo annullamento.
   Chiusa il 28/12/2026: la prova sul database vero è stata fatta senza lasciare traccia */
export const PROVA_APERTA = false;
export const inProva = (l = globalThis.location) => PROVA_APERTA && !ATTIVO && !!l && /^delgrosso-viaggi-[a-z0-9-]+\.vercel\.app$/.test(l.hostname) && new URLSearchParams(l.search).get('prova') === '1';
export const acceso = () => ATTIVO || inProva();
const finta = n => /^prova gestionale$/i.test(String(n || '').trim().replace(/\s+/g, ' '));
export function soloProva(s, ops) {
  const no = t => { throw new Error('Prova del salvataggio: ' + t); }, [op, d] = ops; if (ops.length > 3 || ![R.prenota, R.annulla].includes(op)) no('qui si può solo creare una prenotazione finta senza soldi e poi annullarla.');
  if (op === R.annulla) { if (!finta(R.prenDi(s, d.pren).nome) || R.pagato(s, d.pren)) no('si può annullare solo la prenotazione finta.'); return; }
  if (!finta(d.nome)) no('scrivi come nome «Prova Gestionale».'); if (String(d.tel || '').trim() || d.consenso) no('lascia vuoto il telefono e togli il consenso.'); if (d.posti.length !== 1) no('scegli un solo posto.');
  if (s.prenotazioni.some(p => finta(p.nome) && !p.annullata)) no('c’è già una prenotazione finta: annullala.');
}

const euro = c => Math.round(c) / 100, cent = x => Math.round((Number(x) || 0) * 100), via = x => /annull|cancel|eliminat/i.test(String(x || ''));
const ferma = (t, o) => Object.assign(new Error(t), o);
export const INCERTO = 'Non so se è stato registrato: controlla prima di ripetere.';
const DETTI = { SOLO_AMMINISTRATORI: 'Solo un amministratore può cambiare chi ha incassato.', PAGAMENTO_NON_TROVATO: 'Questo incasso non c’è più: aggiorna.', PAGAMENTO_ANNULLATO: 'Questo incasso è già annullato.', IMPORTO_SUPERIORE_AL_TOTALE: 'Così avrebbe pagato più del totale.', POSTI_ORIGINE_INCOERENTI_NEL_GRUPPO: 'Una prenotazione scelta non ha tutti i posti numerati: sistemala prima.', POSTI_PRENOTAZIONE_OCCUPANTE_INCOERENTI: 'Chi fa cambio non ha tutti i posti numerati: sistemalo prima.', PRENOTAZIONE_TARGET_PARZIALE: 'Nel frattempo i posti sono cambiati: aggiorna e riprova.', SCAMBIO_NON_POSSIBILE: 'Chi fa cambio non ci sta nei posti che si liberano.', PIANTINA_NON_VALIDA: 'La piantina del bus esterno non torna: i posti vanno numerati da 1 in poi.', BUS_TROPPO_PICCOLO: 'Sul bus nuovo non c’è posto per tutti.', BUS_NON_TROVATO_O_NON_ATTIVO: 'Questo bus non è attivo: scegline un altro.', POSTI_NON_VALIDI: 'I posti nuovi non tornano: non ho cambiato niente. Aggiorna e riprova.', POSTI_NON_RICONCILIATI: 'I posti nuovi non tornano: non ho cambiato niente. Aggiorna e riprova.', 'Mezzo assegnato': 'Il bus è già impegnato in quei giorni.', 'Mezzo bloccato': 'Il bus è fermo in quei giorni.', DATI_CAMBIATI: 'Nel frattempo questi dati sono cambiati: ho riletto, ricontrolla.', CASSA_GIA_CHIUSA: 'Oggi hai già contato la cassa: registra questa spesa domani, o con un altro metodo.', QUOTA_INSUFFICIENTE: 'La tua quota su questo pagamento è più bassa: aggiorna.', 'Cassa insufficiente': 'Non ci sono abbastanza contanti in cassa.', POSTI_GIA_OCCUPATI: 'Un posto è appena stato preso: scegline un altro.', POSTO_GIA_PRENOTATO_NON_COMPATIBILE: 'Qualcuno resterebbe senza posto: prima cambiagli posto.', NUMERAZIONE_NON_COMPLETA: 'La piantina deve avere tutti i posti del bus, numerati da 1 in poi.', AUTOBUS_GT_NON_VALIDO: 'La piantina si pubblica solo per i GT da 53 e da 63 posti.', IMPORTO_SUPERIORE_AL_RESIDUO: 'L’importo supera quanto resta da pagare.', RIMBORSO_SUPERIORE_AL_PAGATO: 'Non puoi restituire più di quanto ha pagato.', POSTI_INSUFFICIENTI: 'Non ci sono abbastanza posti liberi su questo viaggio.', DATI_PRENOTAZIONE_NON_VALIDI: 'Mancano il nome o la fermata.', OPERATORE_NON_AUTORIZZATO: 'Operatore non autorizzato.', AUTH_REQUIRED: 'Operatore non autorizzato.', PRENOTAZIONE_NON_TROVATA: 'Prenotazione non trovata: aggiorna.', VIAGGIO_NON_TROVATO: 'Viaggio non trovato: aggiorna.', VIAGGIO_CHIUSO: 'Il viaggio è chiuso.', POSTO_GIA_OCCUPATO: 'Un posto è appena stato preso: scegline un altro.', POSTO_NON_PRENOTABILE_O_BLOCCATO: 'Uno dei posti scelti è bloccato: scegline un altro.', PRENOTAZIONE_ANNULLATA: 'La prenotazione è annullata: si possono fare solo rimborsi.', TOTALE_INFERIORE_AL_PAGATO: 'Ha già pagato più del nuovo totale: registra prima il rimborso.', CLIENTE_BLOCCATO: 'Questo cliente è bloccato.', CAPIENZA_INFERIORE: 'Il bus ha meno posti di quelli già prenotati.', CHECKIN_GIA_EFFETTUATO: 'Qualcuno è già segnato a bordo: togli prima l’appello.', VIAGGIO_CHIUSO_CONTABILMENTE: 'La gita è chiusa: riaprila prima.', RIAPERTURA_RISERVATA_ADMIN: 'Solo un amministratore può riaprire una gita.', NESSUNA_CHIUSURA_ATTIVA: 'Questa gita non risulta chiusa: aggiorna.', ACCONTO_OBBLIGATORIO: 'Per confermare serve un acconto.', MEZZO_OCCUPATO: 'Il mezzo è già impegnato in quei giorni.', MEZZO_BLOCCATO: 'Il mezzo è fermo in quei giorni.', IMPORTO_SUPERA_RESIDUO: 'L’importo supera quanto resta da pagare.', FERMATE_SITO: 'Almeno una fermata deve essere sul sito.' };
export const spiega = m => { const s = String(m || ''), k = Object.keys(DETTI).find(k => s.includes(k)); return k ? DETTI[k] : s.slice(0, 240); };

/* ---------- linea: una richiesta alla volta, mai ripetuta ---------- */
export function linea({ fetch: f = (...a) => globalThis.fetch(...a), token = entrato, attesa = 20000 } = {}) {
  async function manda(via, metodo, corpo, tipo = 'application/json', volte = corpo instanceof Blob ? 6 : 1) {
    const scrive = metodo !== 'GET', t = await token();
    if (scrive && globalThis.navigator?.onLine === false) throw ferma('Sei senza linea: non è stato registrato niente.', { rete: true });
    const c = new AbortController(), o = setTimeout(() => c.abort(), attesa * volte); let r, d = null;
    try { r = await f(API + via, { method: metodo, signal: c.signal, cache: 'no-store', headers: { apikey: CHIAVE, Accept: 'application/json', Authorization: 'Bearer ' + t, ...(corpo ? { 'Content-Type': tipo } : {}), ...(scrive && via.startsWith('/rest/') && !via.includes('/rpc/') ? { Prefer: 'return=representation' } : {}) }, ...(corpo ? { body: corpo instanceof Blob ? corpo : JSON.stringify(corpo) } : {}) }); const x = await r.text(); try { d = x ? JSON.parse(x) : null; } catch { d = null; } }
    catch { throw scrive ? ferma(INCERTO, { incerto: true, rete: true }) : ferma('Nessuna connessione, o linea lenta: non è stato registrato niente.', { rete: true }); } finally { clearTimeout(o); }
    if (r.ok) return d; const detto = d?.message || d?.error;
    if (r.status >= 500 && !detto) throw scrive ? ferma(INCERTO, { incerto: true, rete: true }) : ferma('Il server non risponde: non è stato registrato niente.', { rete: true });
    throw ferma(spiega(detto) || 'Errore ' + r.status, { fuori: r.status === 401 });
  }
  const q = o => '?' + new URLSearchParams(o);
  /* un file: data URL → deposito. Restituisce dove sta */
  const carica = async (deposito, dove, dati) => { const [t, x] = dati.split(','), tipo = t.slice(5).split(';')[0], b = new Blob([Uint8Array.from(atob(x), c => c.charCodeAt(0))], { type: tipo }), via = `${dove}.${{ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' }[tipo]}`; await manda(`/storage/v1/object/${deposito}/${via}`, 'POST', b, tipo); return { via, tipo, peso: b.size, pubblico: `${API}/storage/v1/object/public/${deposito}/${via}` }; };
  return { carica, via: x => manda('/storage/v1/object/' + x, 'DELETE'), togli: async (tab, id, col = 'id') => { const x = await manda(`/rest/v1/${tab}${q({ [col]: 'eq.' + id })}`, 'DELETE'); if (!x?.length) throw ferma('Non c’era più: aggiorna.'); }, leggi: (tab, o) => manda(`/rest/v1/${tab}${q(o)}`, 'GET'), rpc: (nome, d) => manda('/rest/v1/rpc/' + nome, 'POST', d), funzione: (nome, d) => manda('/functions/v1/' + nome, 'POST', d, undefined, 3), metti: (tab, d) => manda('/rest/v1/' + tab, 'POST', d), cambia: async (tab, id, d, col = 'id') => { const x = await manda(`/rest/v1/${tab}${q({ [col]: 'eq.' + id })}`, 'PATCH', d); if (!x?.length) throw ferma('Non è stato modificato niente: aggiorna e riprova.'); return x[0]; } };
}

/* ---------- la prenotazione com'è adesso nel database ---------- */
const VECCHIA = 'Nel frattempo questa prenotazione è cambiata: ho riletto i dati, ricontrolla.';
async function adesso(L, p) {
  const [b] = await L.leggi('prenotazioni', { id: 'eq.' + p.id, select: '*' }); if (!b) throw ferma('Prenotazione non trovata: aggiorna.', { rileggi: true });
  const righe = await L.leggi('prenotazione_posti', { prenotazione_id: 'eq.' + p.id, select: 'posto' }), posti = (righe.length ? righe.map(x => String(x.posto).trim()) : String(b.posti_selezionati || '').split(/[,;\s]+/)).filter(Boolean); return { b, posti };
}
const uguali = (x, y) => [...new Set(x.map(Number))].sort((a, b) => a - b).join() === [...y].sort((a, b) => a - b).join();
async function fresca(L, p) {
  const x = await adesso(L, p); if (x.b.viaggio_id !== p.bus || via(x.b.stato) !== p.annullata || cent(x.b.totale) !== p.totale || !uguali(x.posti, p.posti)) throw ferma(VECCHIA, { rileggi: true });
  if (Number(x.b.posti) !== p.posti.length) throw ferma(`Ha ${x.b.posti} persone ma ${p.posti.length} posti numerati: sistemala prima dal gestionale attuale.`); return x;
}
const corpo = (b, o = {}) => { const nome = (b.cliente || b.cliente_nome || '').trim(); return { viaggio_id: b.viaggio_id, fermata_partenza: b.fermata_partenza || 'Non indicata', giorni_acconto: Number(b.giorni_acconto) || 2, cliente: nome, cliente_nome: nome, telefono: b.telefono || null, email: b.email || null, posti: Number(b.posti), totale: Number(b.totale), stato: b.stato || 'In attesa acconto', note: b.note || null, ...o }; };
/* il nome della fermata come è scritto nel viaggio: il prezzo per fermata del database si aggancia a quello */
async function fermataVera(L, viaggio, nome) { const F = await L.leggi('viaggi_fermate', { viaggio_id: 'eq.' + viaggio, select: 'nome,attiva', order: 'ordine.asc' }); for (const f of F) if (f.attiva !== false) for (const x of partiFermata(f.nome)) if (x.nome === nome) return x.sola ? f.nome : x.scritta; return nome; }
const salva = (L, id, dati, posti) => L.rpc('dg_save_booking_v13', { p_id: id, p_seats: posti.map(String), p_data: dati });
const totale = (r, atteso) => r && r.totale != null && cent(r.totale) !== atteso ? `Attenzione: il totale salvato è ${euro(cent(r.totale)).toFixed(2).replace('.', ',')} €` : '';
/* la conferma in PDF si può rifare quando si vuole: se non riesce la prenotazione resta valida */
const conferma = async (L, id) => { try { await L.rpc('dg_generate_confirmation', { p_booking_id: id }); return ''; } catch { return 'La conferma in PDF è da rifare'; } };
const unisci = (...x) => x.filter(Boolean).join('. ');
const pren = (s, id) => R.prenDi(s, id), oggiDi = c => R.giornoDi(c.ora);

async function paga(L, { d, prima, ctx }, rimborso) {
  const p = pren(prima, d.pren), { b } = await adesso(L, p); if (cent(b.pagato) !== R.pagato(prima, p.id) || cent(b.totale) !== p.totale) throw ferma(VECCHIA, { rileggi: true });
  await L.rpc('dg_register_payment', { p_booking_id: p.id, p_tipo: rimborso ? 'Rimborso' : !cent(b.pagato) && d.cent < p.totale ? 'Acconto' : 'Saldo', p_importo: euro(d.cent), p_metodo: d.metodo, p_data: oggiDi(ctx), p_note: 'Registrato dal nuovo gestionale' });
}
async function trasferisci(L, { d, prima, dopo }) {
  const era = pren(prima, d.pren), p = pren(dopo, d.pren), { b } = await fresca(L, era), f = p.fermata === era.fermata && p.gita === era.gita ? b.fermata_partenza : await fermataVera(L, p.gita, p.fermata);
  const r = await salva(L, p.id, corpo(b, { viaggio_id: p.bus, fermata_partenza: f, totale: euro(p.totale) }), p.posti); let n = '';
  if (era.salito && !p.salito) try { await L.cambia('prenotazioni', p.id, { checkin_effettuato: false, checked_in_at: null, checkin_stato: 'NON_PRESENTE', checkin_operatore: null }); } catch { n = 'Risulta ancora salito: controlla l’appello'; }
  return unisci(totale(r, p.totale), n, await conferma(L, p.id));
}
const disdici = async (L, prima, id) => { const { b } = await fresca(L, pren(prima, id)); await salva(L, id, corpo(b, { stato: 'Annullata' }), []); };
async function conto(L, { dopo, ctx }) {
  const m = dopo.movimenti.find(x => x.id === ctx.id);
  await L.metti('economia_movimenti', { id: m.id, tipo: m.tipo === 'entrata' ? 'Entrata' : 'Uscita', categoria: m.categoria, descrizione: m.nota || m.categoria, importo: euro(m.cent), data_movimento: m.giorno || oggiDi(ctx), metodo: m.metodo, viaggio_id: m.gita || null, flotta_id: m.mezzo || null, origine: 'manuale', note: 'Registrata dal nuovo gestionale' + (m.iva ? `, IVA ${m.iva}% compresa` : '') });
}

/* ---------- che cosa si può salvare: [che cos'è, invio, controllo prima di inviare] ---------- */
const SA = new Map([
  [R.prenota, ['La prenotazione', async (L, { d, dopo, ctx }) => {
    const p = pren(dopo, ctx.id), r = await salva(L, p.id, corpo({ cliente: p.nome, telefono: p.tel, note: p.nota, posti: p.posti.length, totale: euro(p.totale), viaggio_id: p.bus, fermata_partenza: await fermataVera(L, p.gita, p.fermata) }), p.posti); let n = '';
    if (d.consenso && R.telKey(p.tel).length >= 9) try { await L.rpc('dg_whatsapp_consenso', { p_telefono: p.tel, p_nome: p.nome, p_consenso: 'si' }); } catch { n = 'Il consenso a WhatsApp è da rifare'; }
    return unisci(totale(r, p.totale), n, await conferma(L, p.id));
  }]],
  [R.incassa, ['L’incasso', (L, x) => paga(L, x, false)]],
  [R.rimborsa, ['Il rimborso', (L, x) => paga(L, x, true)]],
  /* soldi veri: la cifra la ricontrolla la funzione su PayPal, il rimborso entra nei conti solo quando PayPal lo conferma */
  [PP.rimborsaTutto, ['Il rimborso PayPal', async (L, { d, prima }) => {
    let r; try { r = await L.funzione('dg114-paypal-conti', { action: 'rimborsa', bookingId: d.pren, cent: d.cent }); } catch (e) { throw Object.assign(e, { rileggi: true }); } if (!r?.success) throw ferma(r?.error || INCERTO, { rileggi: true });
    if (d.annulla && !pren(prima, d.pren).annullata) try { await disdici(L, prima, d.pren); } catch (e) { throw ferma(`Il rimborso è fatto. La prenotazione non è stata annullata: ${e.message}`, { parziale: true, fuori: e.fuori }); }
    return r.attesa ? 'PayPal lo sta completando: entra nei conti appena è finito' : '';
  }, d => d.cent > 0 ? '' : 'Riapri il rimborso: manca l’importo.']],
  [PP.aggiorna, ['La lettura di PayPal', async L => { const r = await L.funzione('dg114-paypal-conti', { action: 'aggiorna' }); if (!r?.success) throw ferma(r?.error || 'PayPal non risponde.'); return r.problemi ? 'Alcuni pagamenti non si leggono: guarda «In contatto con PayPal»' : ''; }]],
  [R.annulla, ['L’annullamento', (L, x) => disdici(L, x.prima, x.d.pren), (d, s) => d.trattieni && !s.extra ? 'Annullare tenendo i soldi non si salva ancora sui dati veri: annulla senza la spunta.' : '']],
  [U.liberaScaduti, ['L’annullamento', async (L, x) => { let k = 0; for (const id of x.d.ids) try { await disdici(L, x.prima, id); k++; } catch (e) { throw k ? ferma(`${k} annullate su ${x.d.ids.length}. ${e.message}`, { parziale: true }) : e; } }]],
  [R.cambiaPosti, ['Il cambio di posto', trasferisci]],
  [R.sposta, ['Lo spostamento', trasferisci]],
  /* si scrive solo quello che è cambiato: il resto resta com'è scritto nel database */
  [R.modifica, ['La modifica', async (L, { d, prima, dopo }) => {
    const era = pren(prima, d.pren), p = pren(dopo, d.pren), { b } = await fresca(L, era), o = { posti: p.posti.length, totale: euro(p.totale) };
    if (p.nome !== era.nome) o.cliente = o.cliente_nome = p.nome; if (p.tel !== era.tel) o.telefono = p.tel || null; if (p.fermata !== era.fermata) o.fermata_partenza = await fermataVera(L, p.gita, p.fermata);
    const r = await salva(L, p.id, corpo(b, o), p.posti); return unisci(totale(r, p.totale), await conferma(L, p.id));
  }]],
  [U.scriviNota, ['La nota', async (L, { d, prima, dopo }) => { const { b, posti } = await fresca(L, pren(prima, d.pren)); await salva(L, d.pren, corpo(b, { note: pren(dopo, d.pren).nota || null }), posti); }]],
  [R.segnaSalito, ['L’appello', async (L, { d, dopo, ctx }) => { const su = pren(dopo, d.pren).salito; await L.cambia('prenotazioni', d.pren, { checkin_effettuato: su, checked_in_at: su ? ctx.ora : null, checkin_stato: su ? 'PRESENTE' : 'NON_PRESENTE', checkin_operatore: su ? ctx.chi : null }); }]],
  [M.registra, ['La registrazione', conto, (d, s) => s.mezzi.find(m => m.id === d.mezzo)?.esterno ? 'Il bus esterno non è nella flotta: togli il bus e scrivilo nella descrizione.' : '']],
  [R.spesa, ['La spesa', conto]],
  [R.consegna, ['La consegna', async (L, { d }) => { const O = (await L.leggi('operatori_gestionale', { select: 'user_id,username,nome,attivo' })).filter(o => o.attivo !== false && nomeOperatore(o) === d.a); if (O.length !== 1) throw ferma('Non riconosco il collega: fai la consegna dal gestionale attuale.'); await L.rpc('dg_transfer_cash', { p_to_user_id: O[0].user_id, p_amount: euro(d.cent), p_note: 'Registrata dal nuovo gestionale' }); }]],
  [R.inAttesa, ['La richiesta', async (L, { dopo, ctx }) => { const a = dopo.attesa.find(a => a.id === ctx.id); await L.metti('lista_attesa', { id: a.id, viaggio_id: a.gita, nome: a.nome, telefono: a.tel, posti: a.quanti, stato: 'In attesa', priorita: 0 }); }]],
  [R.togliAttesa, ['La lista d’attesa', (L, { d, ctx, nuova }) => L.cambia('lista_attesa', d.id, { stato: nuova ? 'Convertita' : 'Annullata', ...(nuova ? { convertita_prenotazione_id: nuova } : {}), updated_at: ctx.ora }).then(() => '')]],
  [AT.segnaAvvisato, ['L’avviso', (L, { d, ctx }) => L.cambia('lista_attesa', d.id, { contattato_at: ctx.ora, updated_at: ctx.ora }).then(() => '')]],
  ...salvataggi({ ferma, euro }),
  ...gestione({ ferma, cent, euro, VECCHIA, conto }),
  ...altro({ ferma, cent, euro, VECCHIA, fresca, adesso, salva, corpo, conferma, fermataVera })
]);
export const siSalva = op => SA.has(op);
/* l'appello si tocca in fretta: si vede subito e si invia dietro, uno alla volta */
export const veloce = ops => ops.length <= 3 && [R.segnaSalito, U.segnaRientro].includes(ops[0]);

/* prova le operazioni sui dati letti (le stesse regole della versione di prova) e prepara che cosa inviare. Se una non si può salvare non parte niente */
export function prepara(s, ops, { chi, ora, nuovoId }) {
  const passi = [], inizio = s; let n = s, nuova = '', vuole = '';
  for (let i = 0; i < ops.length; i += 3) {
    const [op, d] = [ops[i], ops[i + 1]], x = SA.get(op); if (!x) throw new Error('Questa parte non salva ancora sui dati veri: per ora falla dal gestionale attuale.');
    const no = x[2]?.(d, n); if (no) throw new Error(no); const ctx = { id: ops[i + 2] || nuovoId(), chi, ora }, prima = n; n = op(n, d, ctx); if (op === R.prenota) nuova = ctx.id; if (x[3]) vuole = x[0]; if (x[1]) passi.push({ nome: x[0], fa: x[1], x: { d, prima, dopo: n, ctx, nuova } });
  }
  /* quello che non ha un posto nel database attuale va nella tabella in più, tutto insieme e per ultimo */
  const E = cambiate(inizio, n); if (E.length && !s.extra) { if (vuole) throw new Error('Questa parte ha bisogno della tabella nuova, che non è ancora stata creata.'); }
  else if (E.length) passi.push({ nome: passi.length ? 'I dettagli della scheda' : vuole || 'I dettagli', x: {}, fa: async L => { for (const r of E) for (const k of ['foto', 'finita']) if (/^data:/.test(r.valore[k] || '')) r.valore = { ...r.valore, [k]: (await L.carica('locandine', `viaggi/${r.chiave.slice(2)}/${k}-${Date.parse(ora)}`, r.valore[k])).pubblico }; await L.rpc('dg_zero_salva_v1', { p_righe: E.map(r => ({ ...r, versione: s.extra[r.chiave] || 0 })) }); } });
  return { s: n, passi };
}
/* l'appello si può rimandare senza danni: dice «è salito» o «non è salito», non aggiunge niente. In una zona senza linea aspetta e riprova finché passa.
   Se il primo invio era arrivato senza risposta, il secondo trova già tutto a posto: per il ritorno il database risponde «c'è già» o «non c'era più» */
export async function inviaAppello(passi, L, attesa) {
  for (let k = 0; ; k++) try { return await invia(passi, L); } catch (e) { if (k && /duplicate key|Non c’era più/.test(e.message)) return ''; if (!e.rete) throw e; await attesa(k); }
}
/* invia in ordine. Restituisce le avvertenze. Se si ferma dopo aver già salvato qualcosa lo dice, così nessuno ripete tutto da capo */
export async function invia(passi, L) {
  const fatti = [], note = [];
  for (const p of passi) try { const n = await p.fa(L, p.x); if (n) note.push(n); fatti.push(p.nome); }
    catch (e) { throw fatti.length ? ferma(`${fatti.join(' e ')}: salvato. ${p.nome}: ${e.incerto ? '' : 'non salvato. '}${e.message}`, { parziale: true, fuori: e.fuori }) : e; }
  return note.join('. ');
}
