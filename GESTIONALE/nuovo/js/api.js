/* Collegamento al database (lo stesso del gestionale attuale) e sessione dell'operatore.
   Accesso con nome e password tramite la funzione dg2-operator-login, come oggi.
   La sessione di questo gestionale è separata da quella del «semplice». */
import { num } from './util.js';

export const API = 'https://chkuayhbmitdmzmmvona.supabase.co';
export const KEY = 'sb_publishable_H29K1BV5ZE1rT8xo0PIzVA_wF6zC7je';
const STORE = 'dg-nuovo-session';

let session = null;
let refreshing = null;
export const auth = { me: null, operators: [], all: [], onExpired: () => {}, onLogout: () => {} };

function save(s) {
  session = { ...s, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + num(s.expires_in || 3600) };
  try { localStorage.setItem(STORE, JSON.stringify(session)); } catch {}
  mirrorToWeb();
}
/* passaggio alla versione web senza rifare l'accesso: la versione web tiene l'accesso in sessionStorage 'dg_auth'.
   Quando questo gestionale rinnova l'accesso aggiorna anche quello della versione web (stesso utente, stessa finestra). */
const WEB_KEY = 'dg_auth';
function mirrorToWeb() {
  try { const w = JSON.parse(sessionStorage.getItem(WEB_KEY) || 'null'); if (session && w && w.user && session.user && w.user.id === session.user.id) sessionStorage.setItem(WEB_KEY, JSON.stringify(session)); } catch {}
}
/* passa alla versione web; target = pagina della versione web da aprire subito (es. 'economia', 'suite:piantine') */
export async function toWeb(target = '') {
  try { await ensureToken(900); } catch {}
  try {
    if (session && session.access_token && session.refresh_token && session.user && session.user.id) { sessionStorage.setItem(WEB_KEY, JSON.stringify(session)); sessionStorage.setItem('dg_login', '1'); }
    if (target) sessionStorage.setItem('dg_open', target); else sessionStorage.removeItem('dg_open');
  } catch {}
  location.href = new URL('../index.html' + (/^[a-z0-9-]+$/.test(target) ? '#' + target : ''), location.href).href;
}
export function logout() {
  session = null; auth.me = null;
  try { localStorage.removeItem(STORE); } catch {}
  auth.onLogout();
}
export const sessionUser = () => (session && session.user && session.user.id) || '';
export function restore() {
  try { session = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch { session = null; }
  return !!(session && session.refresh_token);
}

const MESSAGES = {
  IMPORTO_SUPERIORE_AL_RESIDUO: 'L’importo supera quanto resta da pagare.',
  IMPORTO_NON_VALIDO: 'Importo non valido.',
  POSTI_INSUFFICIENTI: 'Non ci sono abbastanza posti liberi su questo viaggio.',
  DATI_PRENOTAZIONE_NON_VALIDI: 'Mancano dati della prenotazione (nome o fermata).',
  OPERATORE_NON_AUTORIZZATO: 'Operatore non autorizzato.',
  PRENOTAZIONE_NON_TROVATA: 'Prenotazione non trovata: aggiorna.',
  VIAGGIO_NON_TROVATO: 'Viaggio non trovato: aggiorna.',
  VIAGGIO_CHIUSO: 'Il viaggio è chiuso.',
  OPERAZIONE_NON_AUTORIZZATA: 'Operazione non autorizzata.',
  FERMATA_SITO_OBBLIGATORIA: 'Almeno una fermata deve essere «Sul sito».',
  FERMATE_SITO_NON_VALIDE: 'Le fermate sono cambiate: riapri e salva di nuovo.',
  SCAMBIO_NON_POSSIBILE: 'Lo scambio non è possibile: l’altro gruppo è più grande dei posti che si liberano.',
  PRENOTAZIONE_TARGET_PARZIALE: 'Per scambiare con un altro gruppo devi prendere tutti i suoi posti.',
  POSTO_NON_PRENOTABILE_O_BLOCCATO: 'Uno dei posti scelti è bloccato: scegline un altro.',
  POSTI_ORIGINE_INCOERENTI_NEL_GRUPPO: 'I posti di questa prenotazione non tornano: aggiorna e riprova.',
  POSTI_PRENOTAZIONE_OCCUPANTE_INCOERENTI: 'I posti dell’altro gruppo non tornano: aggiorna e riprova.'
};
export function friendly(m) {
  const s = String(m || '');
  for (const k in MESSAGES) if (s.includes(k)) return MESSAGES[k];
  if (/POSTI_.*OCCUPAT/i.test(s)) return 'Uno o più posti sono già occupati: scegline altri.';
  return s.slice(0, 240);
}

/* Linea ballerina o server che si riavvia: le LETTURE si riprovano da sole (3 volte in tutto).
   Le scritture (incassi, prenotazioni, consegne) non si ripetono mai da sole: si rischierebbe di registrarle due volte. */
const wait = ms => new Promise(ok => setTimeout(ok, ms));
const fail = (msg, extra) => Object.assign(new Error(msg), extra);
async function raw(path, opt = {}, withAuth = true) {
  const read = !opt.method || opt.method === 'GET' || opt.retry === true;
  for (let n = 0; ; n++) {
    try { return await once(path, opt, withAuth); }
    catch (e) { if (!read || !e.net || e.stop || n >= 2) throw e; await wait(n ? 1800 : 600); }
  }
}
async function once(path, opt, withAuth) {
  const headers = { apikey: KEY, Accept: 'application/json', ...(opt.headers || {}) };
  if (withAuth) { await ensureToken(); headers.Authorization = 'Bearer ' + session.access_token; }
  if (isWrite(opt) && navigator.onLine === false) throw fail('Sei senza linea: non è stato registrato niente. Riprova quando torna.', { net: true });
  const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), opt.timeout || 20000);
  let res;
  try { res = await fetch(API + path, { method: opt.method, body: opt.body, headers, signal: ctl.signal, cache: 'no-store' }); }
  catch (e) { clearTimeout(tm); throw netError(e, opt); }
  let text = '';
  try { text = await res.text(); } catch (e) { throw netError(e, opt); } finally { clearTimeout(tm); }
  let data = null;
  if (text) { try { data = JSON.parse(text); } catch { data = text; } }
  if (!res.ok) {
    if (res.status === 429) throw fail('Troppe richieste insieme: aspetta un minuto e riprova.', { net: true, stop: true });
    /* se il server ha risposto con un motivo, vale quello (l'operazione non è stata fatta); altrimenti non si sa */
    const told = data && typeof data === 'object' && (data.message || data.error);
    if (res.status >= 500 && !(told && isWrite(opt))) throw fail(isWrite(opt) ? UNSURE : 'Il server non risponde: riprova tra poco.', { net: true });
    if (res.status === 401 && withAuth) { logout(); auth.onExpired(); throw fail('Accesso scaduto: entra di nuovo.', { auth: true }); }
    throw new Error(friendly(data && (data.message || data.error_description || data.msg || data.error) || ('Errore ' + res.status)));
  }
  return data;
}

/* una scrittura interrotta a metà può essere arrivata lo stesso: prima di ripeterla si controlla */
const UNSURE = 'Non so se è stato registrato: aggiorna e controlla prima di ripetere.';
const isWrite = opt => !!opt.method && opt.method !== 'GET' && opt.retry !== true;
const netError = (e, opt) => fail(isWrite(opt) ? UNSURE : e.name === 'AbortError' ? 'Connessione lenta: riprova tra poco.' : 'Nessuna connessione internet.', { net: true });

async function ensureToken(margin = 90) {
  if (!session || !session.refresh_token) throw new Error('Accesso richiesto.');
  if (num(session.expires_at) * 1000 > Date.now() + margin * 1000) return;
  /* un'altra finestra può averlo già rinnovato: si prende quello, invece di chiedere di entrare di nuovo */
  try { const o = JSON.parse(localStorage.getItem(STORE) || 'null'); if (o && o.user && session.user && o.user.id === session.user.id && num(o.expires_at) > num(session.expires_at)) { session = o; if (num(session.expires_at) * 1000 > Date.now() + margin * 1000) return; } } catch {}
  if (refreshing) return refreshing;
  refreshing = (async () => {
    let next;
    try { next = await raw('/auth/v1/token?grant_type=refresh_token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: session.refresh_token }), retry: true }, false); }
    catch (e) { if (!e.net) { logout(); auth.onExpired(); throw fail('Accesso scaduto: entra di nuovo.', { auth: true }); } throw e; }
    if (!next || !next.access_token || (session.user && next.user && next.user.id !== session.user.id)) throw new Error('Sessione non valida.');
    save(next);
  })();
  try { await refreshing; } finally { refreshing = null; }
}

export const get = (table, params) => raw('/rest/v1/' + table + '?' + new URLSearchParams(params).toString());
/* tutte le righe, a pagine da 1000: il database ne dà al massimo 1000 per volta */
export async function getAll(table, params, max = 50000) {
  const out = [];
  for (let off = 0; off < max; off += 1000) {
    const rows = await get(table, { order: 'id.asc', ...params, limit: '1000', offset: String(off) });
    out.push(...(rows || [])); if (!rows || rows.length < 1000) break;
  }
  return out;
}
export const patch = (table, filter, row) => raw('/rest/v1/' + table + '?' + new URLSearchParams(filter).toString(), { method: 'PATCH', headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' }, body: JSON.stringify(row) });
export const post = (table, row, prefer = 'return=representation') => raw('/rest/v1/' + table, { method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: prefer }, body: JSON.stringify(row) });
export const del = (table, filter) => raw('/rest/v1/' + table + '?' + new URLSearchParams(filter).toString(), { method: 'DELETE', headers: { Prefer: 'return=representation' } });
/* file nello storage (foto degli scontrini) */
/* indirizzo temporaneo (10 minuti) per aprire un file privato dello storage */
export async function signed(bucket, path, sec = 600) {
  const r = await raw('/storage/v1/object/sign/' + bucket + '/' + String(path).split('/').map(encodeURIComponent).join('/'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expiresIn: sec }) });
  const u = r && (r.signedURL || r.signedUrl); if (!u) throw new Error('File non disponibile.');
  return API + '/storage/v1' + (u.startsWith('/') ? u : '/' + u);
}
export const upload = (bucket, path, file) => raw('/storage/v1/object/' + bucket + '/' + path.split('/').map(encodeURIComponent).join('/'), { method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'false' }, body: file, timeout: 90000 });
/* funzioni del server (PDF con il logo ufficiale) */
export const fn = (name, body) => raw('/functions/v1/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}), timeout: 45000 });
export const rpc = (name, args) => raw('/rest/v1/rpc/' + name, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args || {}), retry: READ_RPC.has(name) });

/* funzioni del database che leggono soltanto: si possono riprovare senza rischi */
const READ_RPC = new Set(['is_gestionale_admin', 'dg_cash_preview_v2', 'dg_cash_preview_for']);

export async function login(username, password) {
  const data = await raw('/functions/v1/dg2-operator-login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }), retry: true }, false);
  if (!data || !data.access_token) throw new Error('Nome o password non corretti.');
  save(data);
  try { await authorize(); } catch (e) { logout(); throw e; }
}

export async function authorize() {
  const ok = await rpc('is_gestionale_admin', {});
  if (ok !== true) throw new Error('Questo account non è un operatore del gestionale.');
  const uidNow = session.user && session.user.id;
  const rows = await get('operatori_gestionale', { select: 'user_id,username,nome,attivo,ruolo' });
  const uid = uidNow;
  auth.me = (rows || []).find(o => o.user_id === uid && o.attivo === true) || null;
  if (!auth.me) throw new Error('Operatore non attivo.');
  auth.all = rows || [];
  auth.operators = (rows || []).filter(o => o.attivo === true);
}
