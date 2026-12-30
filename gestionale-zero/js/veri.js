/* DATI VERI, SOLA LETTURA. Entra con la funzione di accesso del gestionale attuale e legge le stesse tabelle.
   In questo file non esiste nessuna chiamata che scriva, modifichi o cancelli: le sole richieste non di lettura sono l'accesso e il suo rinnovo.
   Nel browser restano la sessione e che cosa è stato letto: nomi, telefoni e importi stanno solo in memoria. */
import * as R from './regole.js';
import * as M from './gestione.js';
import * as PP from './paypal.js';
import { completa, doppie, TIPI_FORNITORE } from './ufficio.js';
import { CARTELLE } from './posti.js';
import { daRiga } from './preventivi.js';
import { daRighe } from './gruppi-wa.js';
import { applica, chiaveDoppia, CONTROLLI, PUBBLICATA } from './extra.js';
export const API = 'https://chkuayhbmitdmzmmvona.supabase.co', CHIAVE = 'sb_publishable_H29K1BV5ZE1rT8xo0PIzVA_wF6zC7je', KS = 'dg-zero-sessione', KL = 'dg-zero-lette-vere';

/* ---------- collegamento ---------- */
let ses = null, rinnovo = null;
const tieni = x => { ses = x; try { x ? localStorage.setItem(KS, JSON.stringify(x)) : localStorage.removeItem(KS); } catch {} };
async function chiedi(via, o = {}, token = '') {
  const c = new AbortController(), t = setTimeout(() => c.abort(), 25000); let r, d;
  try { r = await fetch(API + via, { ...o, signal: c.signal, cache: 'no-store', headers: { apikey: CHIAVE, Accept: 'application/json', ...(o.body ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: 'Bearer ' + token } : {}) } }); d = await (o.file && r.ok ? r.blob() : r.json()).catch(() => null); }
  catch { throw Object.assign(new Error('Nessuna connessione, o linea lenta. Riprova.'), { rete: true }); } finally { clearTimeout(t); }
  if (!r.ok) throw Object.assign(new Error(r.status === 429 ? 'Troppi tentativi: aspetta un minuto.' : r.status >= 500 ? 'Il server non risponde. Riprova tra poco.' : d?.error || d?.message || 'Errore ' + r.status), { stato: r.status, rete: r.status >= 500 || r.status === 429 }); return d;
}
const accetta = d => { if (!d?.access_token || !d.refresh_token) throw new Error('Nome o password non corretti.'); tieni({ access_token: d.access_token, refresh_token: d.refresh_token, user: { id: d.user?.id || ses?.user?.id }, scade: Date.now() + (d.expires_in || 3600) * 1000 }); };
async function token() {
  if (!ses) throw Object.assign(new Error('Accesso richiesto.'), { fuori: true }); if (ses.scade > Date.now() + 9e4) return ses.access_token;
  rinnovo ||= chiedi('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: JSON.stringify({ refresh_token: ses.refresh_token }) }).then(accetta, e => { if (!e.rete) { tieni(null); e.fuori = true; } throw e; }).finally(() => { rinnovo = null; });
  await rinnovo; return ses.access_token;
}
const leggi = async (via, o) => { try { return await chiedi(via, o, await token()); } catch (e) { if (e.stato === 401) { tieni(null); e.fuori = true; } throw e; } };
/* per js/scrivi.js: la chiave della sessione, rinnovata se serve */
export const entrato = () => token();
/* che cosa dice PayPal, adesso, di una prenotazione: funzione del gestionale attuale che legge soltanto. Se non risponde c'è un errore, mai un esito indovinato */
export const attesta = async id => { const r = await leggi('/functions/v1/dg-paypal', { method: 'POST', body: JSON.stringify({ action: 'attesta', bookingId: id }) }); if (!r?.success || !Array.isArray(r.ordini)) throw new Error(r?.error || 'PayPal non risponde: riprova.'); return r; };
/* il link per pagare di una prenotazione: si legge il suo codice e si chiede al server se si può pagare e quanto. Non crea ordini, non registra niente */
export async function codicePaga(id, atteso, chiama = leggi) {
  const [b] = await chiama('/rest/v1/prenotazioni?' + new URLSearchParams({ select: 'confirmation_token', id: 'eq.' + id, limit: '1' })) || [], codice = b?.confirmation_token;
  if (!b) throw new Error('Prenotazione non trovata: aggiorna i dati.'); if (!codice) throw new Error('Questa prenotazione non ha ancora il codice per pagare online: apri «Conferma in PDF» nel gestionale di adesso e riprova.');
  const r = await chiama('/functions/v1/dg-paypal', { method: 'POST', body: JSON.stringify({ action: 'config', bookingId: id, token: codice }) });
  if (!r?.enabled) throw new Error('Il pagamento online adesso non è attivo.'); if (!r.payable) throw new Error(r.message || 'Per questa prenotazione non si può pagare online.');
  if (Math.round(Number(r.importo) * 100) !== atteso) throw Object.assign(new Error('Nel frattempo l’importo è cambiato: ho riletto i dati, riapri la prenotazione.'), { cambiata: true });
  return codice;
}
/* un file dell'archivio: è privato, si apre solo con l'accesso */
export const documento = async via => { const b = await leggi(via, { file: true }); if (!b?.size) throw new Error('File non trovato.'); return b; };
/* tutte le righe, a pagine da 1000 */
async function tutte(tab, q) { const out = []; for (let k = 0; ; k += 1000) { const r = await leggi(`/rest/v1/${tab}?${new URLSearchParams({ order: 'id.asc', ...q, limit: '1000', offset: String(k) })}`); out.push(...r); if (r.length < 1000) return out; } }

/* solo le colonne che servono. `forse`: se non si legge la pagina va avanti lo stesso e lo dice */
const TABELLE = {
  operatori_gestionale: { select: 'user_id,username,nome,attivo,ruolo,permessi', order: 'user_id.asc' }, flotta: { select: 'id,titolo,marca,modello,categoria,posti,attivo' },
  viaggi: { select: 'id,titolo,destinazione,luogo_partenza,descrizione,data_partenza,ora_partenza,prezzo,stato,posti_totali,autobus_id,bis_parent_id,bis_numero,minimo_partecipanti,costo_totale,archiviato_at,pubblicato,locandina' },
  viaggi_fermate: { select: 'id,viaggio_id,nome,orario,punto_incontro,ordine,attiva,prezzo' },
  prenotazioni: { select: 'id,viaggio_id,cliente,cliente_nome,telefono,posti,totale,pagato,stato,posti_selezionati,fermata_partenza,created_at,checkin_effettuato,checkin_stato,riserva_aziendale,request_id,note' },
  prenotazione_posti: { select: 'id,prenotazione_id,viaggio_id,posto' },
  pagamenti: { select: 'id,prenotazione_id,viaggio_id,cliente,importo,tipo,stato,metodo,metodo_pagamento,data_pagamento,created_at,incassato_da_user_id,receipt_number' },
  economia_movimenti: { select: 'id,tipo,categoria,descrizione,importo,data_movimento,metodo,viaggio_id,flotta_id,pagamento_id,noleggio_pagamento_id,origine,riferimento,note,created_at,operatore_user_id' },
  cassa_trasferimenti: { select: 'id,da_operatore_user_id,a_operatore_user_id,importo,stato,note,created_at' }, cassa_chiusure: { select: 'id,operatore_user_id,data_chiusura,saldo_teorico,contanti_contati,differenza,created_at' },
  noleggi_bus: { select: 'id,referente,azienda,telefono,tratta_partenza,tratta_destinazione,data_partenza,data_ritorno,prezzo_concordato,stato_noleggio,flotta_id,created_at' }, noleggi_bus_pagamenti: { select: 'id,noleggio_id,tipo,importo,metodo,data_pagamento,created_at,incassato_da_user_id,receipt_number' },
  dg28_bus_layouts: { select: 'autobus_id,configurazione', order: 'autobus_id.asc', forse: 1 }, dg28_trip_layouts: { select: 'viaggio_id,autobus_id,configurazione', order: 'viaggio_id.asc', forse: 1 }, dg3_autobus_esterni_viaggio: { select: 'viaggio_id,posti_totali,configurazione', attivo: 'eq.true', order: 'viaggio_id.asc', forse: 1 },
  dg_viaggi_chiusure: { select: 'id,viaggio_id', stato_chiusura: 'eq.CHIUSA', forse: 1 }, dg_quote_transfers_v61: { select: 'id,tipo_origine,pagamento_id,da_operatore_user_id,a_operatore_user_id,importo,created_at', forse: 1 },
  dg_compensi_nicola: { select: 'id,data_compenso,viaggio_id,descrizione,importo_compenso', forse: 1 }, dg_compensi_nicola_liquidazioni: { select: 'id,compenso_id,trasferimento_id', forse: 1 },
  lista_attesa: { select: 'id,viaggio_id,nome,cognome,telefono,posti,created_at,contattato_at', stato: 'eq.In attesa', forse: 1 }, scadenze_gestionale: { select: 'id,titolo,descrizione,tipo,stato,data_scadenza,riferimento_tipo,riferimento_id,importo', forse: 1 },
  dg_clienti_bloccati: { select: 'id,nome,telefono,motivo,creato_il', forse: 1 }, dg_blocchi_flotta: { select: 'id,flotta_id,data_inizio,data_fine,motivo', forse: 1 }, attivita_gestionale: { select: 'id,titolo,assegnata_a,stato,priorita,scadenza,created_at', forse: 1 }, anomalie_gestionale: { select: 'id,flotta_id,titolo,priorita,stato,created_at', forse: 1 }, paypal_ordini: { select: 'order_id,prenotazione_id,cliente,importo,ambiente,stato,capture_id,pagamento_id,fonte,created_at,pagato_at', order: 'order_id.asc', forse: 1 }, dg114_paypal_rimborsi: { select: 'refund_id,capture_id,pagamento_id,importo,stato,chiesto_da_nome,quando', order: 'refund_id.asc', forse: 1 },
  dg_whatsapp_contatti: { select: 'chiave,telefono,consenso,aggiornato_il', order: 'chiave.asc', forse: 1 }, dg_rientro_appello: { select: 'prenotazione_id', order: 'prenotazione_id.asc', forse: 1 }, fornitori: { select: 'id,ragione_sociale,categoria,telefono', attivo: 'eq.true', forse: 1 }, dg11_costi_viaggio: { select: 'id,viaggio_id,fornitore_id,descrizione,importo_previsto,stato,data_costo,movimento_id,updated_at', forse: 1 },
  checklist_mezzi: { select: 'id,flotta_id,viaggio_id,luci,pneumatici,climatizzazione,porte,bagagliaio,estintore,documentazione,pulizia,carburante,note,created_by,created_at', forse: 1 }, dg3_anomalie_verifiche: { select: 'id,chiave,updated_at', tipo: 'eq.doppia', stato: 'eq.risolta', forse: 1 },
  dg2_layout_library: { select: 'id,nome,configurazione,updated_at', attivo: 'eq.true', forse: 1 }, documenti_gestionali: { select: 'id,categoria,titolo,viaggio_id,flotta_id,storage_bucket,storage_path,mime_type,created_by,created_at', forse: 1 },
  dg_whatsapp_trip_invites_v61: { select: 'trip_id,invite_url,updated_at', order: 'trip_id.asc', forse: 1 }, dg_trip_group_consents_v65: { select: 'booking_id,trip_id,accepted_at,revoked_at', order: 'booking_id.asc', forse: 1 },
  preventivi: { select: 'id,numero_preventivo,nome,cognome,azienda,telefono,email,origine,servizio,servizio_richiesto,luogo_partenza,partenza,destinazione,data_partenza,data_viaggio,numero_passeggeri,passeggeri,messaggio,note_cliente,importo_preventivo,importo,dettagli_offerta,stato,created_at,updated_at', forse: 1 },
  /* tabella nuova (supabase/patches/dg_zero_extra_20261228.sql): finché non c'è, quello che sta lì non si può salvare */
  dg_zero_extra: { select: 'chiave,valore,versione', order: 'chiave.asc', forse: 1, nuova: 1 }
};
export async function scarica() {
  const manca = [], k = Object.keys(TABELLE), d = await Promise.all(k.map(t => { const { forse, nuova, ...q } = TABELLE[t]; return tutte(t, q).catch(e => { if (!forse || e.fuori || e.rete) throw e; if (nuova) return null; manca.push(t); return []; }); }));
  const righe = Object.fromEntries(k.map((t, i) => [t, d[i]])); righe.manca = manca; righe.io = ses.user.id;
  /* il saldo di cassa calcolato dal database, per il confronto (funzione che legge soltanto) */
  righe.cassaDb = await leggi('/rest/v1/rpc/dg_cash_preview_v2', { method: 'POST', body: '{}' }).catch(() => null); return righe;
}

/* ---------- dal database allo stato del nuovo gestionale: nessuna rete, si prova da solo ---------- */
/* i testi arrivano anche dai clienti del sito: qui si toglie tutto ciò che un browser potrebbe leggere come codice */
export const pulisci = x => String(x ?? '').replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/</g, '‹').replace(/>/g, '›').replace(/"/g, '”').replace(/[`']/g, '’').replace(/&(?=[#a-z0-9])/gi, '& ').replace(/\s+/g, ' ').trim();
const PICCOLE = new Set('di da del della dei delle e a al alla in per la le il lo con su sulla'.split(' ')), num = x => Number(x) || 0, cent = x => Math.round(num(x) * 100);
export const bello = x => pulisci(x).replace(/\bg\.?\s*co\b\.?/i, 'Garganico').toLowerCase().split(' ').map((w, i) => i && PICCOLE.has(w) ? w : w.replace(/(^|[’(\-])\p{L}/gu, c => c.toUpperCase())).join(' ');
const titolo = v => bello(String(v.titolo || v.destinazione || 'Gita').replace(/\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}/g, ' ').replace(/[—–]\s*BIS.*$/i, ' ').replace(/[\s\-–—·&]+$/, '')), via = x => /annull|cancel|eliminat/i.test(String(x || '')), nullo = p => /annull|storn|bozza/i.test(String(p.stato || ''));
const chiaro = x => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\bg\.?\s*co\b/g, 'garganico').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
const spezza = n => /\s-|-\s|\|/.test(String(n || '')) ? String(n).split(/\s*\|\s*|\s*-\s*/).map(x => x.trim()).filter(Boolean) : [String(n || '').trim()].filter(Boolean);
export const nomeOperatore = o => bello(o.nome || o.username).split(' ')[0];
/* una riga può contenere più fermate: come si leggono qui e come sono scritte nel database */
export const partiFermata = nome => { const X = spezza(nome); return X.map(x => ({ nome: bello(x), scritta: x, sola: X.length === 1 })); };
const METODO = x => /contant/i.test(x || '') ? 'Contanti' : /paypal/i.test(x || '') ? 'PayPal' : /pos|carta/i.test(x || '') ? 'POS' : /bonif/i.test(x || '') ? 'Bonifico' : /^altro$/i.test(x || '') ? 'Non indicato' : 'Contanti';
export function piantina(conf) {
  const file = [], bloccati = []; for (const r of conf?.rows || []) file.push((r.cells || []).slice(0, 5).map(c => { if (c.type !== 'seat') return ['aisle', 'door', 'wc', 'table'].includes(c.type) ? c.type : 'empty'; const n = parseInt(c.label || c.id, 10); if (!(n > 0)) return 'empty'; if (c.status && c.status !== 'available') bloccati.push(n); return n; }));
  return file.length ? { file, ...(num(conf.davanti) ? { davanti: num(conf.davanti) } : {}), ...(bloccati.length ? { bloccati } : {}) } : null;
}
/* i bus veri e la loro foto: riconosciuti dal codice della flotta */
const LIVREE = { '36b63883-d331-499c-8a32-78757ff0c556': ['rossa', 'GT 63 rosso', 'Rosso'], 'ad552f9c-ea54-4442-85fa-963e31255675': ['bianca', 'GT 63 bianco', 'Bianco'], 'ff4fc293-8b0d-41c6-a375-d39f34648bf8': ['grigia', 'GT 53', 'GT 53'], 'a302b7a7-3ef4-49ff-949b-984831b3df81': ['limo', 'Limousine Bus', 'Limousine'] };

export function componi(d, oggi, lette = {}) {
  const op = new Map(d.operatori_gestionale.filter(o => o.attivo !== false).map(o => [o.user_id, nomeOperatore(o)])), chi = id => op.get(id) || '', note = [];
  const s = completa({ operatori: [...op.values()].sort(), ruoli: Object.fromEntries(d.operatori_gestionale.filter(o => o.attivo !== false).map(o => [nomeOperatore(o), { accesso: pulisci(o.username), ruolo: o.ruolo || '', permessi: o.permessi || {} }])), mezzi: [], noleggi: [], scadenze: [], fermi: [], imp: {}, gite: [], prenotazioni: [], movimenti: [], attesa: [], consensi: {}, registro: [], pp: { vero: true, partenza: 0, conto: [] }, lette });
  const lay = new Map(d.dg28_bus_layouts.map(x => [x.autobus_id, piantina(x.configurazione)])), layV = new Map(d.dg28_trip_layouts.map(x => [x.viaggio_id, x])), est = new Map(d.dg3_autobus_esterni_viaggio.map(x => [x.viaggio_id, x]));
  for (const f of d.flotta) { if (f.attivo === false) continue; const [livrea, nome, breve] = LIVREE[f.id] || ['', bello(f.titolo || `${f.marca} ${f.modello}`), bello(f.titolo || f.modello)], gt = /gt/i.test(f.categoria || ''); s.mezzi.push({ id: f.id, nome, breve, livrea, ...(gt ? {} : { soloNoleggio: true, postiDichiarati: num(f.posti) }), ...(gt ? lay.get(f.id) || { file: R.semplice(num(f.posti)) } : { file: [] }) }); }
  const mezzi = new Set(s.mezzi.map(m => m.id)), chiuse = new Set(d.dg_viaggi_chiusure.map(x => x.viaggio_id)), gitaDi = new Map(), corse = new Map(), tolti = new Set();

  /* gite: il bus BIS sta nella stessa gita */
  const V = new Map(d.viaggi.map(v => [v.id, v])), radice = v => V.has(v.bis_parent_id) ? v.bis_parent_id : v.id, gruppi = new Map(); for (const v of d.viaggi) { const r = radice(v); gruppi.set(r, [...(gruppi.get(r) || []), v]); }
  for (const [id, vs] of gruppi) {
    vs.sort((a, b) => (b.id === id) - (a.id === id) || num(a.bis_numero) - num(b.bis_numero)); const v = V.get(id), fer = [];
    for (const f of d.viaggi_fermate.filter(f => f.viaggio_id === id && f.attiva !== false).sort((a, b) => num(a.ordine) - num(b.ordine))) spezza(f.nome).forEach((n, k) => { const nome = bello(n); if (!fer.some(x => x.nome === nome)) fer.push({ nome, ora: k ? '' : String(f.orario || '').slice(0, 5), luogo: k ? '' : pulisci(f.punto_incontro), ...(f.prezzo != null && f.prezzo !== '' ? { prezzo: cent(f.prezzo) } : {}) }); });
    if (!fer.length) for (const n of spezza(v.luogo_partenza || 'San Severo')) fer.push({ nome: bello(n), ora: String(v.ora_partenza || '').slice(0, 5), luogo: '' });
    /* un secondo bus tolto non si vede più, purché non ci sia nessuno */
    const vivi = vs.filter(x => { if (x.id === id || !via(x.stato) || via(v.stato) || d.prenotazioni.some(b => b.viaggio_id === x.id && !via(b.stato))) return true; gitaDi.set(x.id, id); tolti.add(x.id); return false; });
    const bus = vivi.map(x => { const lv = layV.get(x.id); let mezzo = mezzi.has(x.autobus_id) ? x.autobus_id : '', p = lv && (!lv.autobus_id || !mezzo || lv.autobus_id === mezzo) ? piantina(lv.configurazione) : null; if (!mezzo) { mezzo = 'est-' + x.id; const e = est.get(x.id), n = num(e?.posti_totali || x.posti_totali); s.mezzi.push({ id: mezzo, nome: e ? R.nomeEsterno(pulisci(e.configurazione?.name), n) : 'Bus da assegnare', breve: e ? 'Esterno' : 'Da assegnare', livrea: '', esterno: true, ...(piantina(e?.configurazione) || p || { file: R.semplice(n) }) }); p = null; } corse.set(x.id, x); gitaDi.set(x.id, id); return { id: x.id, mezzo, ...(!p ? {} : JSON.stringify(p) !== JSON.stringify(lay.get(x.autobus_id)) ? { pianta: p } : { copia: true }) }; });
    const annullata = via(v.stato), previsti = num(v.costo_totale) ? { Altro: cent(v.costo_totale) } : {};
    s.gite.push({ id, nome: titolo(v), data: v.data_partenza, prezzo: cent(v.prezzo), costi: cent(v.costo_totale), previsti, minimo: num(v.minimo_partecipanti) || 40, fermate: fer, bus, pagamentoIntero: /pagamento\s+(?:intero\s+|completo\s+)?alla\s+prenotazione|pagamento\s+intero/i.test(v.descrizione || ''), chiusa: annullata || !!v.archiviato_at || chiuse.has(id) || /chius/i.test(v.stato || ''), ...(annullata ? { annullata: true } : {}), inclusi: ['Viaggio in autobus GT'], online: /^si$/i.test(v.pubblicato || ''), ...(/^https:\/\/[^\s"'<>\\]+$/.test(v.locandina || '') ? { allegata: v.locandina } : {}) });
  }
  const G = new Map(s.gite.map(g => [g.id, g]));

  /* prenotazioni: i posti sono quelli assegnati; se manca un numero si dice, non si inventa */
  const posti = new Map(); for (const x of d.prenotazione_posti) posti.set(x.prenotazione_id, [...(posti.get(x.prenotazione_id) || []), num(x.posto)]);
  for (const b of d.prenotazioni) {
    const g = G.get(gitaDi.get(b.viaggio_id)); if (!g) continue; const annullata = via(b.stato), nome = bello(b.cliente_nome || b.cliente) || 'Cliente', ps = [...new Set(posti.get(b.id) || String(b.posti_selezionati || '').split(/[,;\s]+/).map(num))].filter(n => n > 0).sort((x, y) => x - y);
    if (b.riserva_aziendale) { if (!annullata) { const c = g.bus.find(x => x.id === b.viaggio_id); (c.riservati ||= []).push(...ps.map(n => ({ n, nota: /^Posti riservati gratuitamente/.test(b.note || '') ? '' : pulisci(b.note) || nome, pren: b.id }))); } continue; }
    if (!annullata && ps.length !== num(b.posti)) note.push(`${nome}, ${g.nome}: ${num(b.posti)} persone ma ${ps.length} posti numerati`);
    const k = chiaro(b.fermata_partenza), f = g.fermate.map(x => [x.nome, chiaro(x.nome)]).filter(([, n]) => n && k && (k.includes(n) || n.includes(k))).sort((x, y) => (y[1] === k) - (x[1] === k) || k.indexOf(x[1]) - k.indexOf(y[1]) || y[1].length - x[1].length)[0]?.[0]; let fermata = f || bello(b.fermata_partenza) || g.fermate[0].nome;
    if (!f && !g.fermate.some(x => x.nome === fermata)) g.fermate.push({ nome: fermata, ora: '', luogo: '' });
    s.prenotazioni.push({ id: b.id, gita: g.id, bus: tolti.has(b.viaggio_id) ? g.id : b.viaggio_id, nome, tel: pulisci(b.telefono), fermata, posti: ps, totale: cent(b.totale), creata: b.created_at, annullata, salito: b.checkin_effettuato === true || /^\s*presente/i.test(b.checkin_stato || ''), ...(b.request_id ? { fonte: 'sito' } : {}), ...(pulisci(b.note) ? { nota: pulisci(b.note) } : {}) });
    if (b.request_id) s.registro.push({ id: b.id, ora: b.created_at, chi: 'Sito', testo: `Dal sito: prenotazione di ${nome}, ${g.nome}` });
  }
  const P = new Map(s.prenotazioni.map(p => [p.id, p])), ordini = new Map(d.paypal_ordini.filter(o => o.ambiente !== 'sandbox').map(o => [o.pagamento_id || o.order_id, o])), pagGita = new Map();
  const incassoCap = new Map(d.paypal_ordini.filter(o => o.capture_id && o.pagamento_id).map(o => [o.capture_id, o])), resi = d.dg114_paypal_rimborsi || [], resoPag = new Map(resi.filter(r => r.pagamento_id).map(r => [r.pagamento_id, r]));

  /* soldi: ogni pagamento, movimento, consegna e chiusura diventa una registrazione sola */
  const mov = (id, x) => s.movimenti.push({ id, ...x });
  for (const m of d.pagamenti) {
    if (nullo(m) || !num(m.importo)) continue; const p = P.get(m.prenotazione_id), rimb = num(m.importo) < 0 || /rimbors/i.test(m.tipo || ''), c = Math.abs(cent(m.importo)), metodo = METODO(m.metodo || m.metodo_pagamento), pp = metodo === 'PayPal', io = pp ? 'PayPal' : chi(m.incassato_da_user_id), gita = p?.gita || gitaDi.get(m.viaggio_id), o = ordini.get(m.id), reso = resoPag.get(m.id), nome = p?.nome || bello(m.cliente) || 'Cliente'; pagGita.set(m.id, gita);
    mov(m.id, { ...(p ? { tipo: rimb ? 'rimborso' : 'incasso', pren: p.id } : { tipo: rimb ? 'spesa' : 'entrata', categoria: 'Altro', nota: `${nome}, prenotazione non più in elenco`, ...(gita ? { gita } : {}) }), cent: c, metodo, giorno: m.data_pagamento || R.giornoDi(m.created_at), chi: io, ora: m.created_at, ...(pp ? { tx: m.id } : {}), ...(m.receipt_number ? { num: pulisci(m.receipt_number) } : {}) });
    if (pp) s.pp.conto.push({ id: m.id, tipo: rimb ? 'rimborso' : 'incasso', stato: 'COMPLETATO', pren: p?.id, lordo: c, comm: 0, ora: o?.pagato_at || m.created_at, nome, fonte: o?.fonte || incassoCap.get(reso?.capture_id)?.fonte || 'paypal', ...(o?.capture_id ? { cap: o.capture_id } : {}), ...(reso && incassoCap.has(reso.capture_id) ? { rif: incassoCap.get(reso.capture_id).pagamento_id, cap: reso.refund_id, da: pulisci(reso.chiesto_da_nome) } : {}) }); else if (io) s.registro.push({ id: m.id, ora: m.created_at, chi: io, testo: `${rimb ? 'Rimborso a' : 'Incasso da'} ${nome}` });
  }
  for (const o of ordini.values()) if (o.stato === 'IN_ATTESA' && P.has(o.prenotazione_id)) s.pp.conto.push({ id: o.order_id, tipo: 'incasso', stato: 'IN_ATTESA', pren: o.prenotazione_id, lordo: cent(o.importo), comm: 0, ora: o.created_at, nome: P.get(o.prenotazione_id).nome, fonte: o.fonte || 'paypal' });
  /* rimborsi che PayPal ha preso in carico ma non ha ancora completato: non sono nei conti */
  for (const r of resi) { const o = r.stato === 'PENDING' && incassoCap.get(r.capture_id); if (o) s.pp.conto.push({ id: r.refund_id, tipo: 'rimborso', stato: 'IN_ATTESA', rif: o.pagamento_id, pren: o.prenotazione_id, lordo: cent(r.importo), comm: 0, ora: r.quando, nome: P.get(o.prenotazione_id)?.nome || 'Cliente', fonte: o.fonte || 'paypal', da: pulisci(r.chiesto_da_nome) }); }
  /* pagamenti online aperti e mai arrivati: servono per dire «non incassato» */
  s.pp.tentativi = [...ordini.values()].filter(o => !['PAGATO', 'IN_ATTESA'].includes(o.stato) && P.has(o.prenotazione_id)).map(o => ({ id: o.order_id, pren: o.prenotazione_id, lordo: cent(o.importo), ora: o.created_at, fonte: o.fonte || 'paypal' }));
  /* una registrazione annullata resta nel database con la sua contraria: qui si vedono come una sola, annullata */
  const storni = new Set(d.economia_movimenti.filter(m => m.origine === 'storno' && m.riferimento).map(m => m.riferimento)), storno = m => m.origine === 'storno' && m.riferimento && d.economia_movimenti.some(x => x.id === m.riferimento);
  const VOCI = { pedaggi: 'Pedaggi', parcheggio: 'Parcheggio', carburante: 'Carburante', 'compenso autista': 'Autista' };
  /* commissioni lette da PayPal (dg114): spesa della gita, legata al suo incasso o al suo rimborso */
  const txCap = new Map(s.pp.conto.filter(t => t.cap).map(t => [t.cap, t]));
  for (const m of d.economia_movimenti) if (m.origine === 'paypal_commissione' && num(m.importo)) { const t = txCap.get(m.riferimento), c = Math.abs(cent(m.importo)), resa = /entrata/i.test(m.tipo || ''), gita = gitaDi.get(m.viaggio_id); if (t) t.comm += resa ? -c : c; mov(m.id, { tipo: resa ? 'entrata' : 'spesa', categoria: PP.VOCE, cent: c, metodo: 'PayPal', nota: pulisci(m.descrizione), ...(gita ? { gita } : {}), ...(t ? { tx: t.id } : {}), giorno: m.data_movimento || R.giornoDi(m.created_at), chi: 'PayPal', ora: m.created_at }); }
  for (const m of d.economia_movimenti) { if (m.origine === 'paypal_commissione' || m.pagamento_id || m.noleggio_pagamento_id || /^(automatico|migrazione_pagamenti)/i.test(m.origine || '') || !num(m.importo) || storno(m)) continue; const entra = /entrata/i.test(m.tipo || ''), v = VOCI[String(m.categoria || '').toLowerCase()] || (entra ? M.ENTRATE : M.USCITE).find(x => x.toLowerCase() === String(m.categoria || '').toLowerCase()) || 'Altro', gita = gitaDi.get(m.viaggio_id), c = Math.abs(cent(m.importo));
    /* senza metodo non si sa da dove sono usciti: valgono nei conti, non nella cassa di qualcuno */
    mov(m.id, { ...(storni.has(m.id) ? { tipo: 'annullato', era: entra ? 'entrata' : 'spesa' } : { tipo: entra ? 'entrata' : 'spesa' }), categoria: v, cent: c, metodo: m.metodo ? METODO(m.metodo) : 'Non indicato', nota: [v === 'Altro' ? bello(m.categoria) : '', pulisci(m.descrizione)].filter(Boolean).join(': '), ...(gita ? { gita } : {}), ...(mezzi.has(m.flotta_id) ? { mezzo: m.flotta_id } : {}), giorno: m.data_movimento || R.giornoDi(m.created_at), chi: chi(m.operatore_user_id), ora: m.created_at }); }
  const nol = d.noleggi_bus_pagamenti, N = new Map();
  for (const n of d.noleggi_bus) { const mezzo = mezzi.has(n.flotta_id) ? n.flotta_id : s.mezzi.find(m => !m.esterno)?.id; if (!mezzo || !n.data_partenza) continue; const st = n.stato_noleggio || '', x = { id: n.id, cliente: bello(n.azienda || n.referente) || 'Cliente', tel: pulisci(n.telefono), percorso: [n.tratta_partenza, n.tratta_destinazione].filter(Boolean).map(bello).join(', ') || 'Percorso da scrivere', da: n.data_partenza, a: n.data_ritorno && n.data_ritorno >= n.data_partenza ? n.data_ritorno : n.data_partenza, mezzo, importo: cent(n.prezzo_concordato), stato: via(st) ? 'annullato' : /confermat|complet|conclus/i.test(st) ? 'confermato' : 'preventivo' }; N.set(n.id, x); s.noleggi.push(x); }
  for (const m of nol) { if (!num(m.importo)) continue; const n = N.get(m.noleggio_id), rimb = /rimbors/i.test(m.tipo || '') || num(m.importo) < 0; mov(m.id, { tipo: rimb ? 'spesa' : 'entrata', categoria: 'Noleggio', ...(n ? { noleggio: n.id } : {}), nota: n?.cliente || '', cent: Math.abs(cent(m.importo)), metodo: METODO(m.metodo), giorno: m.data_pagamento || R.giornoDi(m.created_at), chi: chi(m.incassato_da_user_id), ora: m.created_at, ...(m.receipt_number ? { num: pulisci(m.receipt_number) } : {}) }); }
  const liq = new Map(d.dg_compensi_nicola_liquidazioni.map(x => [x.trasferimento_id, x.compenso_id]));
  for (const t of d.cassa_trasferimenti) if (t.stato === 'Confermato' && chi(t.da_operatore_user_id) && chi(t.a_operatore_user_id)) mov(t.id, { tipo: 'consegna', cent: Math.abs(cent(t.importo)), metodo: 'Contanti', chi: chi(t.da_operatore_user_id), a: chi(t.a_operatore_user_id), nota: pulisci(t.note), ora: t.created_at, ...(liq.has(t.id) ? { compenso: liq.get(t.id) } : {}) });
  /* conta di cassa con una differenza: da lì il conto riparte dai contanti contati */
  for (const c of d.cassa_chiusure) if (cent(c.differenza) && chi(c.operatore_user_id)) mov(c.id, { tipo: num(c.differenza) > 0 ? 'entrata' : 'spesa', categoria: 'Differenza di cassa', cent: Math.abs(cent(c.differenza)), metodo: 'Contanti', nota: 'Conta di cassa', giorno: c.data_chiusura, chi: chi(c.operatore_user_id), ora: c.created_at });
  s.movimenti.sort((a, b) => a.ora.localeCompare(b.ora)); s.registro.sort((a, b) => b.ora.localeCompare(a.ora));

  for (const q of d.dg_quote_transfers_v61) if (pagGita.get(q.pagamento_id) && chi(q.da_operatore_user_id) && chi(q.a_operatore_user_id)) s.passaggi.push({ id: q.id, gita: pagGita.get(q.pagamento_id), da: chi(q.da_operatore_user_id), a: chi(q.a_operatore_user_id), cent: cent(q.importo), ora: q.created_at, pag: q.pagamento_id });
  const nicola = s.operatori.find(o => /nicola/i.test(o)); if (nicola) for (const c of d.dg_compensi_nicola) s.compensi.push({ id: c.id, per: nicola, testo: pulisci(c.descrizione) || 'Compenso', cent: cent(c.importo_compenso), data: c.data_compenso, gita: gitaDi.get(c.viaggio_id) || '' });
  for (const a of d.lista_attesa) if (gitaDi.has(a.viaggio_id)) s.attesa.push({ id: a.id, gita: gitaDi.get(a.viaggio_id), nome: bello(`${a.nome || ''} ${a.cognome || ''}`) || 'Cliente', tel: pulisci(a.telefono), quanti: num(a.posti) || 1, ora: a.created_at, ...(a.contattato_at ? { avvisato: a.contattato_at } : {}) });
  daRighe(s, d.dg_whatsapp_trip_invites_v61, d.dg_trip_group_consents_v65);
  for (const r of d.preventivi || []) s.preventivi.push(daRiga(r, { pulisci, bello, cent }));
  for (const x of d.scadenze_gestionale) if (x.data_scadenza && !/complet|chius|annull/i.test(x.stato || '')) { const tipo = Object.keys(M.TIPI_SCADENZA).find(t => t.toLowerCase() === String(x.tipo || '').toLowerCase()) || 'Altro'; s.scadenze.push({ id: x.id, tipo, ...(x.riferimento_tipo === 'flotta' && mezzi.has(x.riferimento_id) ? { mezzo: x.riferimento_id } : {}), data: x.data_scadenza, ogni: num(/ogni (\d+) mesi/.exec(x.descrizione || '')?.[1]), nota: pulisci(x.titolo) || 'Scadenza', ...(cent(x.importo) > 0 ? { importo: cent(x.importo) } : {}), storico: [] }); }
  for (const b of d.dg_clienti_bloccati) { const k = R.telKey(b.telefono); if (k) s.bloccati.push({ k, nome: bello(b.nome) || 'Cliente', motivo: pulisci(b.motivo) || 'senza motivo', ora: b.creato_il, chi: '' }); }
  for (const a of d.attivita_gestionale) if (!/complet|chius|annull/i.test(a.stato || '')) s.attivita.push({ id: a.id, testo: pulisci(a.titolo) || 'Attività', data: a.scadenza || R.giornoDi(a.created_at), urgente: /alta|urgent/i.test(a.priorita || ''), di: s.operatori.find(o => o === bello(a.assegnata_a).split(' ')[0]) || '', fatta: '', chi: '' });
  for (const f of d.dg_blocchi_flotta || []) if (mezzi.has(f.flotta_id)) s.fermi.push({ id: f.id, mezzo: f.flotta_id, da: f.data_inizio, a: f.data_fine, motivo: pulisci(f.motivo) || 'Fermo' });
  for (const a of d.anomalie_gestionale) if (mezzi.has(a.flotta_id) && !/risolt|chius|annull/i.test(a.stato || '')) s.guasti.push({ id: a.id, mezzo: a.flotta_id, testo: pulisci(a.titolo) || 'Guasto', grave: /alta|critic|urgent/i.test(a.priorita || ''), ora: a.created_at, chi: '', risolto: '' });
  for (const x of d.dg_whatsapp_contatti || []) { const k = R.telKey(x.telefono || x.chiave); if (k && /^(si|no)$/.test(x.consenso || '')) s.consensi[k] = { si: x.consenso === 'si', ora: x.aggiornato_il }; }
  for (const x of d.dg_rientro_appello || []) if (P.has(x.prenotazione_id)) P.get(x.prenotazione_id).rientrato = true;
  for (const f of d.fornitori || []) s.fornitori.push({ id: f.id, nome: pulisci(f.ragione_sociale) || 'Fornitore', tipo: TIPI_FORNITORE.find(t => t.toLowerCase() === String(f.categoria || '').toLowerCase()) || 'Altro', tel: pulisci(f.telefono) });
  for (const c of d.dg11_costi_viaggio || []) { if (via(c.stato)) continue; let f = s.fornitori.find(f => f.id === c.fornitore_id); if (!f) { f = s.fornitori.find(f => f.id === 'altro'); if (!f) s.fornitori.push(f = { id: 'altro', nome: 'Fornitore non indicato', tipo: 'Altro', tel: '' }); } const t = pulisci(c.descrizione); s.costi.push({ id: c.id, fornitore: f.id, gita: gitaDi.get(c.viaggio_id) || '', cent: cent(c.importo_previsto), entro: c.data_costo || oggi, nota: t === f.nome ? '' : t.startsWith(f.nome + ', ') ? t.slice(f.nome.length + 2) : t, pagato: c.stato === 'Pagato' ? c.updated_at || c.data_costo : '', ...(c.movimento_id ? { mov: c.movimento_id } : {}) }); }
  for (const c of [...d.checklist_mezzi || []].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))) if (mezzi.has(c.flotta_id)) { const gita = gitaDi.get(c.viaggio_id) || ''; if (gita) s.controlliBus = s.controlliBus.filter(x => !(x.gita === gita && x.mezzo === c.flotta_id)); s.controlliBus.push({ id: c.id, mezzo: c.flotta_id, gita, ok: Object.keys(CONTROLLI).filter(k => c[CONTROLLI[k]] === true), note: pulisci(c.note), ora: c.created_at, chi: chi(c.created_by) }); }
  const viste = new Map((d.dg3_anomalie_verifiche || []).map(x => [x.chiave, x.updated_at])); for (const x of doppie(s, oggi)) if (viste.has(chiaveDoppia(x.k))) s.doppieOk[x.k] = viste.get(chiaveDoppia(x.k));
  for (const x of d.dg2_layout_library || []) { const p = String(x.nome).startsWith(PUBBLICATA) ? null : piantina(x.configurazione); if (p) s.piante.push({ id: x.id, nome: pulisci(x.nome), davanti: 0, bloccati: [], ...p, ora: x.updated_at, chi: '' }); }
  for (const x of d.documenti_gestionali || []) if (x.storage_path) s.archivio.push({ id: x.id, nome: pulisci(x.titolo) || 'File', cartella: CARTELLE.includes(x.categoria) ? x.categoria : 'Altro', gita: gitaDi.get(x.viaggio_id) || '', mezzo: mezzi.has(x.flotta_id) ? x.flotta_id : '', dati: '', tipo: /^[a-z]+\/[\w.+-]+$/.test(x.mime_type || '') ? x.mime_type : '', via: `${x.storage_bucket || 'gestionale-documenti'}/${x.storage_path}`, ora: x.created_at, chi: chi(x.created_by) });
  applica(s, d.dg_zero_extra, pulisci);
  /* regola di Nicola (28/12/2026): se la gita si è fatta, chi ha disdetto o non è venuto perde quanto ha pagato; si rende solo se la gita non parte */
  for (const p of s.prenotazioni) if (p.annullata && !p.trattenuto) { const g = R.gitaDi(s, p.gita); if (!g.annullata && M.fineGita(g) < oggi && R.pagato(s, p.id) > 0) p.trattenuto = true; }
  return { s, chi: chi(d.io), confronto: confronta(s, d, { gitaDi, chi, note }) };
}

/* CONFRONTO: a sinistra i numeri scritti nel gestionale attuale (persone, pagato, totale, cassa del database), a destra quelli che il nuovo ricava da posti e registrazioni */
function confronta(s, d, { gitaDi, chi, note }) {
  const righe = [], buone = d.prenotazioni.filter(b => !via(b.stato) && !b.riserva_aziendale), som = (xs, f) => xs.reduce((a, x) => a + f(x), 0), metti = (t, d, voce, prima, dopo, soldi) => righe.push({ t, d, voce, prima, dopo, soldi: !!soldi, ok: prima === dopo });
  for (const g of [...s.gite].sort((a, b) => b.data.localeCompare(a.data))) { const b = buone.filter(b => gitaDi.get(b.viaggio_id) === g.id), a = R.attive(s, g.id); metti(g.nome, g.data, 'Persone', som(b, x => num(x.posti)), som(a, p => p.posti.length)); metti(g.nome, g.data, 'Incassato', som(b, x => cent(x.pagato)), som(a, p => R.pagato(s, p.id)), 1); metti(g.nome, g.data, 'Da incassare', som(b, x => Math.max(0, cent(x.totale) - cent(x.pagato))), som(a, p => R.residuo(s, p)), 1); }
  const E = d.economia_movimenti, seg = m => /entrata/i.test(m.tipo || '') ? 1 : -1; metti('Tutti i conti', '', 'Entrate meno uscite', som(E, m => seg(m) * Math.abs(cent(m.importo))), som(s.movimenti.filter(m => m.categoria !== 'Differenza di cassa'), m => ['incasso', 'entrata'].includes(m.tipo) ? m.cent : ['rimborso', 'spesa'].includes(m.tipo) ? -m.cent : 0), 1);
  if (d.cassaDb?.saldo_teorico != null) metti(`Contanti di ${chi(d.io)}`, '', 'Cassa', cent(d.cassaDb.saldo_teorico) + som(d.cassa_chiusure.filter(c => c.operatore_user_id === d.io && c.data_chiusura === R.giornoDi(new Date().toISOString())), c => cent(c.differenza)), R.cassa(s, chi(d.io)), 1);
  const senza = s.pp.conto.filter(t => t.tipo === 'incasso' && t.stato === 'COMPLETATO' && t.cap && !t.comm).length; if (senza) note.push(`${senza === 1 ? 'Un incasso PayPal' : senza + ' incassi PayPal'} senza commissione: si legge da sola in pochi minuti`);
  return { righe, note: [...note, ...(d.manca || []).map(t => `Non ho potuto leggere: ${t}`)], quando: new Date().toISOString() };
}

/* ---------- accesso e aggiornamento ---------- */
export const letteVere = () => { try { return JSON.parse(localStorage.getItem(KL)) || {}; } catch { return {}; } };
/* è cambiato qualcosa? Otto domande da una riga invece di rileggere tutto: ogni minuto, da ogni telefono, la lettura intera consumerebbe il traffico gratuito di Supabase */
const SPIE = { prenotazioni: 'updated_at', pagamenti: 'updated_at', economia_movimenti: 'updated_at', viaggi: 'updated_at', paypal_ordini: 'updated_at', lista_attesa: 'updated_at', preventivi: 'updated_at', cassa_trasferimenti: 'created_at', noleggi_bus_pagamenti: 'created_at', dg_rientro_appello: 'risalito_at' };
export const spia = async () => (await Promise.all(Object.entries(SPIE).map(([t, c]) => leggi(`/rest/v1/${t}?select=${c}&order=${c}.desc.nullslast&limit=1`).then(r => r?.[0]?.[c] || '', e => { if (e.fuori || e.rete) throw e; return ''; })))).join();
export const datiVeri = l => { const q = new URLSearchParams(l.search).get('dati'); return q === 'veri' || q !== 'prova' && /^(www\.)?delgrossoviaggi\.it$/.test(l.hostname); };
export const salvaLette = l => { try { localStorage.setItem(KL, JSON.stringify(l)); } catch {} };
export const carica = async oggi => { const x = componi(await scarica(), oggi, letteVere()); if (!x.chi) throw Object.assign(new Error('Questo accesso non è di un operatore attivo.'), { fuori: true }); if (!x.s.gite.length) throw new Error('Non ci sono gite da leggere.'); return x; };
export const esci = () => { tieni(null); location.reload(); };
/* mostra l'accesso finché non si entra e i dati non sono arrivati */
export function entra(el, oggi, salva) {
  try { ses = JSON.parse(localStorage.getItem(KS)); } catch {}
  return new Promise(ok => {
    const fine = x => { el.hidden = true; el.innerHTML = ''; document.body.classList.remove('fuori'); ok(x); };
    document.body.classList.add('fuori'); el.hidden = false;
    el.innerHTML = '<div class="ac-foto"><img src="img/bus-rosso.webp" alt=""></div><form><img src="img/logo.png" alt="DELGROSSO Viaggi"><h1>Gestionale</h1><p class="ac-dice">Entra con il nome e la password che usi già.</p><label>Nome operatore<input name="nome" autocapitalize="none" autocomplete="username" required></label><label>Password<input name="pw" type="password" autocomplete="current-password" required></label><p class="err" role="alert"></p><button class="bt acc">Entra</button><p class="ac-nota">' + (salva ? salva === 'prova' ? 'Prova del salvataggio: si può registrare solo una prenotazione finta di nome <b>Prova Gestionale</b>, senza telefono e senza soldi, e poi annullarla.' : 'Dati veri: quello che registri qui viene salvato.' : 'Dati veri in <b>sola lettura</b>: qui si guarda e basta, non si può modificare niente.') + '</p></form>';
    const f = el.querySelector('form'), b = f.querySelector('button'), prova = async prima => { b.disabled = true; b.textContent = 'Leggo i dati…'; f.querySelector('.err').textContent = ''; try { await prima?.(); fine(await carica(oggi)); } catch (e) { if (e.fuori) tieni(null); f.querySelector('.err').textContent = e.message; b.disabled = false; b.textContent = ses ? 'Riprova' : 'Entra'; for (const i of f.querySelectorAll('input')) i.required = !ses; } };
    f.onsubmit = e => { e.preventDefault(); const nome = f.nome.value.trim(), password = f.pw.value; prova(nome && password ? async () => { accetta(await chiedi('/functions/v1/dg2-operator-login', { method: 'POST', body: JSON.stringify({ username: nome, password }) })); f.pw.value = ''; } : null); };
    if (ses) prova();
  });
}
