/* SENTINELLA: controlla che i dati siano sani (soldi, posti, gite annullate), lo stato dell'accesso
   e il registro di chi ha fatto cosa. Come «Sentinella» della versione web: solo lettura, non cambia niente. */
import { S, tripById, tripName, active, nameOf, seatsOf, residuo } from '../data.js';
import { get, rpc, auth } from '../api.js';
import { esc, num, eur, today, dateShort, whenIt, plural, titleCase } from '../util.js';
import { ic, empty } from '../ui.js';

const D = { log: null, sec: null, canc: [], loading: false, error: '' };
const V = { more: 0 };
async function load(ctx, force = false) {
  if (D.loading || (D.log && !force)) return;
  D.loading = true; D.error = '';
  const [log, sec] = await Promise.all([
    get('audit_log_gestionale', { select: 'id,created_at,user_id,azione,entita,entita_id,descrizione', or: '(azione.neq.MODIFICA,entita.neq.economia_movimenti)', order: 'created_at.desc', limit: '400' }).catch(e => { D.error = e.message; return []; }),
    rpc('dg_security_status', {}).catch(() => null)
  ]);
  /* gite annullate (non stanno tra le partenze): ci sono ancora prenotazioni attive? */
  try {
    const ct = await get('viaggi', { select: 'id,titolo,destinazione,data_partenza,stato', stato: 'ilike.*annull*', data_partenza: 'gte.' + today(), limit: '100' }) || [];
    const bs = ct.length ? await get('prenotazioni', { select: 'id,viaggio_id,cliente,cliente_nome,posti,totale,pagato,stato,riserva_aziendale', viaggio_id: 'in.(' + ct.map(t => t.id).join(',') + ')', limit: '2000' }) || [] : [];
    D.canc = bs.filter(b => active(b) && !b.riserva_aziendale).map(b => ({ b, t: ct.find(t => t.id === b.viaggio_id) })).filter(x => x.t);
  } catch { D.canc = []; }
  D.log = log || []; D.sec = Array.isArray(sec) ? sec[0] : sec; D.loading = false; if (ctx) ctx.render();
}
/* nomi delle azioni come le capisce chiunque */
const WORDS = [[/CREA_VIAGGIO/, 'Nuova gita'], [/SALVA_VIAGGIO/, 'Gita modificata'], [/ANNULLA_VIAGGIO/, 'Gita annullata'], [/CHIUSURA_VIAGGIO/, 'Gita chiusa'], [/APRI_BIS/, 'Aperto il secondo bus'], [/STATO_ONLINE/, 'Gita messa o tolta dal sito'], [/AUTOBUS_STATO/, 'Bus della gita cambiato'],
  [/CANCELLA_PRENOTAZIONE/, 'Prenotazione annullata'], [/MODIFICA_PRENOTAZIONE/, 'Prenotazione modificata'], [/TRASFERIMENTO_PRENOTAZIONE/, 'Prenotazione spostata su un’altra gita'], [/SPOSTAMENTO_POSTI/, 'Posti cambiati'], [/RISERVA_POSTI/, 'Posti tenuti per DELGROSSO'], [/ACCOPP/, 'Prenotazioni unite in un gruppo'], [/NONCASH/, 'Prenotazione chiusa senza contanti'],
  [/DELETE_PAYMENT/, 'Pagamento cancellato'], [/UPDATE_PAYMENT/, 'Pagamento modificato'], [/incassatore/i, 'Cambiato chi ha incassato'], [/CHIUSURA_CASSA/, 'Cassa chiusa'], [/RETTIFICA_DATA_TRASF/, 'Data di un passaggio di soldi corretta'], [/TARDIVA_TRASF/, 'Passaggio di soldi segnato dopo'], [/TRASFERIMENTO_CASSA/, 'Passaggio di soldi tra operatori'],
  [/SAVE_RENTAL|NOLEGG/, 'Noleggio salvato'], [/^CREA$/, 'Nuovo movimento'], [/^ELIMINA$/, 'Movimento cancellato'], [/^MODIFICA$/, 'Movimento modificato']];
const ENT = { economia_movimenti: 'Economia', viaggi: 'Gite', prenotazioni: 'Prenotazioni', pagamenti: 'Pagamenti', cassa_chiusure: 'Cassa', cassa_trasferimenti: 'Cassa', noleggi_bus: 'Noleggi' };
const what = x => (WORDS.find(([r]) => r.test(x.azione || '')) || [0, cap((x.azione || '').replace(/^DG\d*_?/, '').replace(/_/g, ' ').toLowerCase())])[1];
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const who = id => { const o = (auth.all || []).find(x => x.user_id === id); return o ? titleCase(o.nome || o.username) : id ? 'Operatore' : 'Sistema'; };

function checks() {
  const t0 = today(), fut = S.bookings.filter(b => active(b)).map(b => ({ b, t: tripById(b.viaggio_id) })).filter(x => x.t && x.t.data_partenza >= t0);
  const over = fut.filter(x => num(x.b.pagato) > num(x.b.totale) + 0.01 && !x.b.riserva_aziendale);
  const neg = fut.filter(x => num(x.b.pagato) < 0 || num(x.b.totale) < 0);
  const noPax = fut.filter(x => num(x.b.posti) <= 0);
  const onCancelled = D.canc;
  const seatClash = [];
  for (const t of S.trips.filter(t => t.data_partenza >= t0)) {
    const seen = new Map();
    for (const b of S.bookings.filter(b => b.viaggio_id === t.id && active(b))) for (const s of seatsOf(b)) { if (seen.has(s) && seen.get(s) !== b.id) seatClash.push({ t, s, a: S.bookings.find(x => x.id === seen.get(s)), b }); else seen.set(s, b.id); }
  }
  return [
    ['Stesso posto a due persone', seatClash, x => `${tripName(x.t)} ${dateShort(x.t.data_partenza)}: posto ${x.s} a ${nameOf(x.a)} e ${nameOf(x.b)}`, x => `#/viaggio/${x.t.id}?tab=piantina`],
    ['Hanno pagato più del totale', over, x => `${nameOf(x.b)}, ${tripName(x.t)}: pagato ${eur(x.b.pagato)} su ${eur(x.b.totale)}`, x => `#/viaggio/${x.t.id}?tab=passeggeri&b=${x.b.id}`],
    ['Importi negativi', neg, x => `${nameOf(x.b)}, ${tripName(x.t)}`, x => `#/viaggio/${x.t.id}?tab=passeggeri&b=${x.b.id}`],
    ['Prenotazioni senza persone', noPax, x => `${nameOf(x.b)}, ${tripName(x.t)}`, x => `#/viaggio/${x.t.id}?tab=passeggeri&b=${x.b.id}`],
    ['Prenotazioni ancora attive su gite annullate', onCancelled, x => `${nameOf(x.b)}, ${tripName(x.t)} ${dateShort(x.t.data_partenza)}${num(x.b.pagato) > 0 ? ', ha pagato ' + eur(x.b.pagato) + ': da rimborsare o spostare' : ''}`, x => `#/radar?q=${encodeURIComponent(nameOf(x.b))}`]
  ];
}
export const title = 'Sentinella';
export function render(params, ctx) {
  if (!D.log && !D.loading) load(ctx);
  const cs = checks(), bad = cs.filter(c => c[1].length).length, s = D.sec;
  const log = (D.log || []), shown = log.slice(0, 80 + V.more);
  let day = '';
  return `<div class="page sentinella">
    <a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>Sentinella</h1><p>${bad ? plural(bad, 'controllo da guardare', 'controlli da guardare') : 'Dati in ordine'}: soldi, posti, accesso e chi ha fatto cosa</p></div>
      <button class="btn ghost" data-act="seReload">${ic('refresh')} Ricontrolla</button></header>
    <section class="card"><h3>Controlli sui dati</h3><ul class="chk-list">${cs.map(([t, xs, f, href]) => `<li class="${xs.length ? 'bad' : 'ok'}"><details ${xs.length && xs.length < 6 ? 'open' : ''}><summary><span class="chip ${xs.length ? 'none' : 'ok'}">${xs.length || ic('check')}</span><b>${esc(t)}</b></summary>${xs.length ? `<ul>${xs.slice(0, 40).map(x => `<li><a href="${href(x)}">${esc(f(x))}</a></li>`).join('')}</ul>` : ''}</details></li>`).join('')}</ul>
      <p class="muted small">Gli altri controlli (posti non assegnati, numeri mancanti, gite senza bus o sotto il minimo) sono in <a class="link" href="#/controllo">Controllo</a>.</p></section>
    <section class="card"><h3>Accesso</h3>${s ? `<div class="se-sec"><div><small>Operatore</small><b>${esc(titleCase(s.operator_name || (auth.me && auth.me.nome) || ''))}</b></div><div><small>Ruolo</small><b>${esc(s.operator_role === 'admin' ? 'amministratore' : s.operator_role || '')}</b></div><div><small>Entrato</small><b>${esc(s.session_created_at ? whenIt(s.session_created_at) : '—')}</b></div><div><small>Verifica in due passaggi</small><b>${s.aal === 'aal2' ? 'attiva' : 'non attiva'}</b></div></div>${s.mfa_recommended && s.aal !== 'aal2' ? '<p class="muted small">Consigliata più avanti: un codice dal telefono oltre alla password. Le password restano quelle di adesso.</p>' : ''}` : '<p class="muted">Stato dell’accesso non disponibile.</p>'}</section>
    <section class="card"><header class="sec-row"><h3>Chi ha fatto cosa</h3><small class="muted">ultime ${log.length} operazioni</small></header>
      ${D.error ? `<p class="err">${esc(D.error)}</p>` : !D.log ? '<p class="muted">Carico…</p>' : shown.length ? `<ul class="se-log">${shown.map(x => { const d = String(x.created_at).slice(0, 10), h = d !== day ? `<li class="se-day">${esc(dateShort(d))}</li>` : ''; day = d; const t = x.entita === 'viaggi' && x.entita_id ? tripById(x.entita_id) : null;
        return `${h}<li><span class="se-time">${esc(new Date(x.created_at).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' }))}</span><span class="se-what"><b>${esc(what(x))}</b><small>${esc(who(x.user_id))}${ENT[x.entita] ? ', ' + ENT[x.entita] : ''}${t ? ', ' + esc(tripName(t)) : ''}${x.descrizione ? ': ' + esc(String(x.descrizione).slice(0, 120)) : ''}</small></span></li>`; }).join('')}</ul>
        ${log.length > shown.length ? `<button class="btn ghost" data-act="seMore">Mostra altre</button>` : ''}` : empty('Nessuna operazione registrata')}</section>
  </div>`;
}
export const actions = {
  seReload(el, ctx) { load(ctx, true); },
  seMore(el, ctx) { V.more += 120; ctx.render(); }
};
