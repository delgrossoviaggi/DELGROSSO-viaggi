/* CLIENTI: chi viaggia con DELGROSSO, le gite fatte, quanto ha pagato, i clienti abituali.
   Si scrive per le gite nuove solo a chi ha detto SÌ (dg_whatsapp_contatti), come nel gestionale attuale;
   a chi ha detto NO mai. Ogni messaggio si apre in WhatsApp: l'operatore preme invia. */
import { S, tripById, tripName, tripStats, myName, busGroup, groupStats, isOnline, stopsOf, normStop, nameKey } from '../data.js';
import { get, getAll, rpc, post, del } from '../api.js';
import { townIndex, towns, paesiBox, townOf } from '../paesi.js';
import { esc, eur, num, r2, today, addDays, daysBetween, fold, phoneDigits, titleCase, plural, dateShort, dayWords, waNumber, telHref, whenIt } from '../util.js';
import { ic, sheet, closeSheet, toast, empty } from '../ui.js';
import { waHref } from '../messaggi.js';
import { newBooking, sharedActions } from '../prenota.js';

const V = { q: '', f: 'tutti', trip: '', mesi: 3, pPeriod: 'anno', paese: '', chi: 'abituali' };
const MESI = [[1, '1 mese'], [3, '3 mesi'], [6, '6 mesi'], [12, '1 anno']];
const D = { list: null, loading: false, error: '', trips: [], wa: new Map(), sent: [], idx: [] };
import { newClientSheet, nuovoClienteActions } from '../nuovocliente.js';
const SITE = 'https://www.delgrossoviaggi.it';
const key9 = t => { const d = phoneDigits(t); return d.length >= 9 ? d.slice(-9) : ''; };
const live = b => !/annull|cancel|eliminat/i.test(String(b.stato || '')) && !b.riserva_aziendale;
export const ABITUALE = 2;

async function load(ctx, force = false) {
  if (D.loading || (D.list && !force)) return;
  D.loading = true; D.error = '';
  try {
    const since = new Date(Date.now() - 365 * 864e5).toISOString();
    const [cl, bk, tr, wa, sent, stops, blk] = await Promise.all([
      get('clienti', { select: 'id,nome,cognome,telefono,email,note,created_at', limit: '5000' }),
      getAll('prenotazioni', { select: 'id,viaggio_id,cliente_id,cliente,cliente_nome,telefono,email,posti,totale,pagato,stato,created_at,riserva_aziendale,fermata_partenza', order: 'created_at.desc,id.asc' }),
      getAll('viaggi', { select: 'id,titolo,destinazione,data_partenza,bis_parent_id,stato' }),
      get('dg_whatsapp_contatti', { select: 'chiave,telefono,nome,consenso,aggiornato_il', limit: '10000' }).catch(() => []),
      get('dg_whatsapp_invii', { select: 'chiave,tipo,viaggio_id,inviato_il', tipo: 'in.(gita,consenso)', inviato_il: 'gte.' + since, limit: '10000' }).catch(() => []),
      getAll('viaggi_fermate', { select: 'id,nome' }).catch(() => []),
      get('dg_clienti_bloccati', { select: 'id,nome,telefono_chiave,email' }).catch(() => [])
    ]);
    D.idx = townIndex((stops || []).map(x => x.nome)); townCache.clear();
    D.trips = tr || []; D.wa = new Map((wa || []).map(x => [x.chiave, x])); D.sent = sent || [];
    const tripOf = id => D.trips.find(t => t.id === id);
    const M = new Map();
    const add = (k, nome, tel) => { if (!M.has(k)) M.set(k, { k, nome: '', tel: '', books: [], rubrica: false }); const c = M.get(k); if (!c.nome && nome) c.nome = nome; if (!c.tel && tel) c.tel = tel; return c; };
    /* una scheda per persona: stesso telefono E stesso nome. Due familiari con lo stesso numero restano due clienti;
       la prenotazione segue il cliente a cui è collegata nel database. */
    const keyOf = (nome, tel) => key9(tel) ? key9(tel) + '|' + nameKey(nome) : 'n:' + nameKey(nome);
    const cid = new Map((cl || []).map(c => [c.id, keyOf([c.nome, c.cognome].filter(Boolean).join(' '), c.telefono)]));
    for (const b of (bk || []).filter(live)) {
      const nome = titleCase(String(b.cliente_nome || b.cliente || '').trim()); if (!nome) continue;
      const k = cid.get(b.cliente_id) || keyOf(nome, b.telefono);
      const t = tripOf(b.viaggio_id);
      add(k, nome, b.telefono).books.push({ ...b, t });
    }
    for (const c of cl || []) {
      const nome = titleCase([c.nome, c.cognome].filter(Boolean).join(' ').trim()); if (!nome) continue;
      const x = add(cid.get(c.id), nome, c.telefono); x.rubrica = true; if (nameKey(nome).length > nameKey(x.nome).length) x.nome = nome;
    }
    D.list = [...M.values()].map(c => {
      const trips = new Set(c.books.map(b => (b.t && (b.t.bis_parent_id || b.t.id)) || b.viaggio_id));
      const sorted = c.books.slice().sort((a, b) => String(b.t && b.t.data_partenza || '').localeCompare(String(a.t && a.t.data_partenza || '')));
      const w = D.wa.get(key9(c.tel));
      const lastDay = (sorted.find(b => b.t && b.t.data_partenza) || {}).t; return { ...c, books: sorted, lastDay: lastDay ? lastDay.data_partenza : '', future: c.books.some(b => b.t && b.t.data_partenza >= today()), gite: trips.size, pagato: r2(c.books.reduce((a, b) => a + num(b.pagato), 0)), deve: r2(c.books.filter(b => b.t && b.t.data_partenza >= today()).reduce((a, b) => a + Math.max(0, num(b.totale) - num(b.pagato)), 0)), last: sorted[0] && sorted[0].t, wa: w ? w.consenso : '' };
    }).sort((a, b) => b.gite - a.gite || a.nome.localeCompare(b.nome, 'it'));
    /* chi ha lo stesso numero: i messaggi e il sì valgono per il telefono, quindi si scrive una volta sola */
    const byTel = new Map(); for (const c of D.list) { const t = key9(c.tel); if (!t) continue; if (!byTel.has(t)) byTel.set(t, []); byTel.get(t).push(c); }
    for (const c of D.list) { c.mates = byTel.get(key9(c.tel)) || [c]; c.block = (key9(c.tel) && (blk || []).find(x => x.telefono_chiave === key9(c.tel))) || null; }
  } catch (e) { D.error = e.message; }
  D.loading = false;
  if (ctx) ctx.render();
}

const oncePerTel = list => { const seen = new Set(); return list.filter(c => { const t = key9(c.tel); if (!t) return true; if (seen.has(t)) return false; seen.add(t); return true; }); };
/* clienti da riconquistare: hanno viaggiato, ma non da un po' e non hanno gite prenotate */
const lost = c => !c.block && c.gite > 0 && !c.mates.some(x => x.future) && c.lastDay && c.lastDay < addDays(today(), -Math.round(V.mesi * 30.4));
/* il paese del cliente: quello da cui sale più spesso */
const townCache = new Map();
function townOfClient(c) {
  if (townCache.has(c.k)) return townCache.get(c.k);
  const n = new Map(); for (const b of c.books) { const t = townOf(b.fermata_partenza, D.idx); if (t.known) n.set(t.name, (n.get(t.name) || 0) + 1); }
  const top = [...n].sort((a, b) => b[1] - a[1])[0], v = top ? top[0] : '';
  townCache.set(c.k, v); return v;
}
/* «chi c'era già»: è venuto a una gita con la stessa destinazione e non ha ancora prenotato quella scelta */
const NOT_DEST = new Set(['gita', 'gite', 'mercatini', 'mercatino', 'tour', 'viaggio', 'visita', 'escursione']);
export const destKey = t => (fold(String(t && (t.destinazione || t.titolo) || '')).split(/[^a-z]+/).filter(x => x.length >= 4 && !NOT_DEST.has(x))[0]) || '';
function similar(c) {
  const t = tripById(V.trip); if (!t) return null;
  const key = destKey(t), ids = new Set(busGroup(t).map(x => x.id)); if (!key) return null;
  if (c.mates.some(x => x.books.some(b => ids.has(b.viaggio_id)))) return null;
  return c.books.find(b => b.t && !ids.has(b.t.id) && destKey(b.t) === key) || null;
}
const target = c => !c.block && c.wa === 'si' && waNumber(c.tel) && (V.chi === 'simili' ? !!similar(c) : V.chi === 'tutti' ? c.gite >= 1 : c.gite >= ABITUALE) && (!V.paese || townOfClient(c) === V.paese);
const match = c => {
  if (V.f === 'abituali' && c.gite < ABITUALE) return false;
  if (V.f === 'persi' && !lost(c)) return false;
  if (V.f === 'si' && c.wa !== 'si') return false;
  if (V.f === 'chiedi' && !askable(c)) return false;
  if (V.f === 'devono' && !(c.deve > 0)) return false;
  const q = fold(V.q).trim(); if (!q) return true;
  const d = q.replace(/\D/g, '');
  return (d.length >= 4 && phoneDigits(c.tel).includes(d)) || fold(c.nome).includes(q);
};
const badge = c => c.block ? '<span class="chip none">bloccato</span>' : `${c.gite >= ABITUALE ? '<span class="chip ok">abituale</span>' : ''}${c.wa === 'si' ? '<span class="chip wa-si">sì WhatsApp</span>' : c.wa === 'no' ? '<span class="chip">no messaggi</span>' : ''}`;

export function render(params, ctx) {
  if (!D.list && !D.error) { load(ctx); return `<div class="page"><header class="page-head"><h1>Clienti</h1></header><div class="boot inline"><p>Carico i clienti</p></div></div>`; }
  if (D.error) return `<div class="page"><header class="page-head"><h1>Clienti</h1></header>${empty('Clienti non disponibili', D.error)}<button class="btn ghost" data-act="cliReload">${ic('refresh')} Riprova</button></div>`;
  if (params && params.f && V.fHash !== location.hash) { V.fHash = location.hash; if (['tutti', 'abituali', 'si', 'chiedi', 'devono', 'persi', 'paesi'].includes(params.f)) V.f = params.f; }
  if (params && params.k && V.kHash !== location.hash) { V.kHash = location.hash; setTimeout(() => clientSheet(params.k), 0); }
  if (params && params.b && V.bHash !== location.hash) { V.bHash = location.hash; const c = D.list.find(x => x.books.some(b => b.id === params.b)); if (c) setTimeout(() => clientSheet(c.k), 0); }
  if (params && params.avvisa && V.aHash !== location.hash) { V.aHash = location.hash; V.trip = params.avvisa; V.chi = ['tutti', 'abituali', 'simili'].includes(params.chi) ? params.chi : 'simili'; V.paese = ''; setTimeout(() => avvisaSheet(V.trip), 0); }
  const all = D.list, list = all.filter(match), ab = all.filter(c => c.gite >= ABITUALE), si = all.filter(c => c.wa === 'si');
  const wa = new Map(all.map(c => [c.k, c.wa])), books = all.flatMap(c => c.books.map(b => ({ ...b, k: c.k })));
  const counts = { tutti: all.length, abituali: ab.length, si: si.length, chiedi: oncePerTel(all.filter(askable)).length, devono: all.filter(c => c.deve > 0).length, persi: oncePerTel(all.filter(lost)).length, paesi: towns(books, D.idx, V.pPeriod).list.filter(x => x.known).length };
  const up = S.trips.filter(t => t.data_partenza >= today() && !t.bis_parent_id && tripStats(t).free > 0);
  return `<div class="page clienti">
    <header class="page-head"><div><h1>Clienti</h1><p>${plural(all.length, 'cliente', 'clienti')}, ${plural(ab.length, 'abituale', 'abituali')} (almeno ${ABITUALE} gite)</p></div><div class="head-acts"><button class="btn primary" data-act="cliNew">${ic('plus')} Nuovo cliente</button></div></header>
    <ul class="link-grid cli-links"><li><a href="#/crm"><b>Cose da fare e lista d’attesa</b><small>Richiamare, preventivi, chi aspetta un posto</small>${ic('next', 'go')}</a></li><li><a href="#/radar"><b>Cerca in tutte le prenotazioni</b><small>Anche gite passate e annullate</small>${ic('next', 'go')}</a></li></ul>
        <div class="toolbar"><label class="search">${ic('search')}<input type="search" data-input="q" value="${esc(V.q)}" placeholder="Nome o telefono" aria-label="Cerca cliente"></label></div>
    <div class="filters" role="group" aria-label="Filtra clienti">${[['tutti', 'Tutti'], ['abituali', 'Abituali'], ['si', 'Sì su WhatsApp'], ['chiedi', 'Raccogli il sì'], ['devono', 'Devono pagare'], ['persi', 'Da riconquistare'], ['paesi', 'Da dove vengono']].map(([k, l]) => `<button class="${V.f === k ? 'on' : ''}" aria-pressed="${V.f === k}" data-act="cliF" data-v="${k}">${l} <small>${counts[k]}</small></button>`).join('')}</div>
    <details class="card avvisa" id="avvisaCard" ${V.trip ? 'open' : ''}><summary><h3>${ic('chat')} Avvisa i clienti di una gita</h3>${ic('next', 'mchev')}</summary>
      <div><p class="muted">Scegli la gita e, se vuoi, un paese: si apre l'elenco di chi ha detto sì ai messaggi, ognuno con il suo WhatsApp pronto.</p></div>
      <div class="avvisa-row"><select data-input="trip" aria-label="Gita da annunciare"><option value="">Scegli la gita</option>${up.map(t => `<option value="${t.id}" ${V.trip === t.id ? 'selected' : ''}>${esc(dateShort(t.data_partenza))}, ${esc(tripName(t))}</option>`).join('')}</select>
      <select data-input="paese" aria-label="Paese"><option value="">Tutti i paesi</option>${towns(all.flatMap(c => c.books.map(b => ({ ...b, k: c.k }))), D.idx, 'tutto').list.filter(x => x.known).map(x => `<option ${V.paese === x.name ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></div>
      <div class="avvisa-row"><div class="seg small" role="group" aria-label="A chi"><button class="${V.chi === 'abituali' ? 'on' : ''}" aria-pressed="${V.chi === 'abituali'}" data-act="cliChi" data-v="abituali">Solo abituali</button><button class="${V.chi === 'tutti' ? 'on' : ''}" aria-pressed="${V.chi === 'tutti'}" data-act="cliChi" data-v="tutti">Tutti con il sì</button><button class="${V.chi === 'simili' ? 'on' : ''}" aria-pressed="${V.chi === 'simili'}" data-act="cliChi" data-v="simili">Chi c’era già</button></div>
      <button class="btn primary" data-act="avvisa" ${V.trip ? '' : 'disabled'}>${ic('chat')} Prepara i messaggi (${oncePerTel(all.filter(target)).length})</button></div>
    </details>

    ${V.f === 'paesi' ? paesiBox(books, D.idx, V, k => wa.get(k)) : V.f === 'persi' ? persiBox(oncePerTel(list)) : V.f === 'chiedi' ? askBox(oncePerTel(list), all) : list.length ? `<ul class="cli-list">${list.slice(0, 300).map(c => `<li><button class="cli" data-act="cli" data-k="${esc(c.k)}">
      <span class="avatar">${esc(c.nome.charAt(0))}</span>
      <span class="cli-who"><b>${esc(c.nome)}</b><small>${c.gite ? plural(c.gite, 'gita', 'gite') + (c.last ? ', ultima ' + esc(tripName(c.last)) + ' ' + esc(dateShort(c.last.data_partenza)) : '') : 'nessuna gita ancora'}</small><span class="cli-badges">${badge(c)}</span></span>
      <span class="cli-money">${c.deve > 0 ? `<b class="due">${eur(c.deve)}</b><small>da pagare</small>` : c.pagato ? `<b>${eur(c.pagato)}</b><small>pagati</small>` : ''}</span>
    </button></li>`).join('')}</ul>` : empty('Nessun cliente con questo filtro')}
  </div>`;
}
export const title = 'Clienti';

/* ---------- RACCOGLI IL SÌ: chi ha viaggiato con voi e non ha ancora detto sì o no ai messaggi delle gite ---------- */
const askable = c => !c.block && c.wa !== 'si' && c.wa !== 'no' && c.gite >= 1 && /^\d{11,15}$/.test(waNumber(c.tel));
const asked = c => D.sent.find(x => x.chiave === key9(c.tel) && x.tipo === 'consenso');
const askText = c => `Ciao ${c.nome.split(' ')[0]}! Sono ${myName() || 'DELGROSSO Viaggi'} di DELGROSSO Viaggi 🚌\nGrazie per aver viaggiato con noi! Ti va di ricevere qui su WhatsApp le nostre prossime gite? Ti scriviamo solo quando c’è una gita nuova o si liberano dei posti.\nRispondi SÌ per riceverle, oppure NO e non ti scriviamo più per le gite.`;
function askBox(list, all) {
  const si = all.filter(c => c.wa === 'si').length, tot = all.filter(c => c.gite >= 1).length;
  const rows = list.slice().sort((a, b) => (!!asked(a) - !!asked(b)) || b.gite - a.gite || String(b.lastDay).localeCompare(String(a.lastDay)));
  return `<section class="card persi">
    <div><h3>Raccogli il sì</h3><p class="muted">${si} clienti su ${tot} hanno detto sì ai messaggi delle gite. Scrivi a questi: quando rispondono, tocca «Sì» o «No». Con il sì li trovi in «Avvisa i clienti», «Chi c’era già» e «Riempi i posti».</p></div>
    ${rows.length ? `<div class="msg-list">${rows.slice(0, 200).map(c => { const a = asked(c); return `<div class="msg-row ask-row${a ? ' done' : ''}"><button class="mr-who link-who" data-act="cli" data-k="${esc(c.k)}"><b>${esc(c.nome)}</b><small>${plural(c.gite, 'gita', 'gite')}${c.last ? ', l’ultima ' + esc(tripName(c.last)) : ''}</small>${a ? `<small class="sent">✓ chiesto ${esc(whenIt(a.inviato_il))}</small>` : ''}</button>
      <div class="ask-acts"><a class="btn wa small" href="${esc(waHref(c.tel, askText(c)))}" target="_blank" rel="noopener" data-log="consenso" data-k="${esc(c.k)}">${ic('chat')} ${a ? 'Di nuovo' : 'Chiedi'}</a><button class="btn ghost small" data-act="cliAsk" data-k="${esc(c.k)}" data-v="si">Sì</button><button class="btn ghost small" data-act="cliAsk" data-k="${esc(c.k)}" data-v="no">No</button></div></div>`; }).join('')}</div>`
      : empty('Tutti hanno già risposto', 'Ogni cliente con un cellulare ha già detto sì o no ai messaggi delle gite.')}
  </section>`;
}

/* ---------- da riconquistare: un messaggio con le prossime gite, solo a chi ha detto sì ---------- */
const offers = () => S.trips.filter(t => !t.bis_parent_id && t.data_partenza > today() && isOnline(t) && groupStats(busGroup(t)).free > 0).slice(0, 3);
const ago = d => { const n = daysBetween(d, today()); return n < 45 ? plural(n, 'giorno', 'giorni') + ' fa' : n < 365 ? plural(Math.round(n / 30.4), 'mese', 'mesi') + ' fa' : 'più di un anno fa'; };
const backText = (c, trips) => `Ciao ${c.nome.split(' ')[0]}! Sono ${myName() || 'DELGROSSO Viaggi'} di DELGROSSO Viaggi 🚌\nÈ da un po' che non viaggiamo insieme${c.last ? ', l’ultima volta per ' + tripName(c.last) : ''}. Ecco le prossime gite:\n${trips.map(t => `📍 ${tripName(t)}, ${dayWords(t.data_partenza)}, ${eur(t.prezzo)} a persona`).join('\n')}\n\nInfo e prenotazioni: ${SITE}\n\nSe non vuoi più ricevere questi messaggi rispondi STOP.`;
const wroteBack = c => D.sent.find(x => x.chiave === key9(c.tel) && x.tipo === 'gita' && !x.viaggio_id && daysBetween(String(x.inviato_il).slice(0, 10), today()) <= 30);
function persiBox(list) {
  const trips = offers(), si = list.filter(c => c.wa === 'si' && /^\d{11,15}$/.test(waNumber(c.tel)));
  return `<section class="card persi">
    <div class="sec-row"><div><h3>Clienti da riconquistare</h3><p class="muted">Non viaggiano con voi da più di ${MESI.find(m => m[0] === V.mesi)[1]} e non hanno gite prenotate.</p></div>
      <div class="seg small" role="group" aria-label="Da quanto tempo">${MESI.map(([m, l]) => `<button class="${V.mesi === m ? 'on' : ''}" aria-pressed="${V.mesi === m}" data-act="cliMesi" data-v="${m}">${l}</button>`).join('')}</div></div>
    ${trips.length ? `<p class="note">Il messaggio propone ${trips.length === 1 ? 'la prossima gita in vendita' : 'le prossime ' + trips.length + ' gite in vendita'}: ${trips.map(t => esc(tripName(t)) + ' ' + esc(dateShort(t.data_partenza))).join(', ')}. Lo mandi solo a chi ha detto sì ai messaggi.</p>` : '<p class="note warn-n">Non ci sono gite in vendita sul sito da proporre: quando ne metti una, qui compaiono i messaggi pronti.</p>'}
    ${list.length ? `<div class="msg-list">${list.map(c => { const w = wroteBack(c), ok = trips.length && c.wa === 'si' && /^\d{11,15}$/.test(waNumber(c.tel));
      return `<div class="msg-row${w ? ' done' : ''}"><button class="mr-who link-who" data-act="cli" data-k="${esc(c.k)}"><b>${esc(c.nome)}</b><small>${plural(c.gite, 'gita', 'gite')}, l’ultima ${c.last ? esc(tripName(c.last)) + ' ' : ''}${esc(ago(c.lastDay))}</small>${w ? `<small class="sent">✓ scritto ${esc(whenIt(w.inviato_il))}</small>` : ''}</button>
        ${ok ? `<a class="btn wa small" href="${esc(waHref(c.tel, backText(c, trips)))}" target="_blank" rel="noopener" data-log="riconquista" data-k="${esc(c.k)}">${ic('chat')} ${w ? 'Di nuovo' : 'Invia'}</a>` : `<span class="chip">${c.wa === 'no' ? 'no messaggi' : c.wa === 'si' ? 'senza cellulare' : 'non ha detto sì'}</span>`}</div>`; }).join('')}</div>
      ${si.length < list.length ? `<p class="muted small">A chi non ha detto sì non si scrive per le gite: se lo senti, chiediglielo e segnalo nella sua scheda.</p>` : ''}`
      : empty('Nessun cliente da riconquistare', 'Tutti quelli che hanno viaggiato con voi lo hanno fatto da poco o hanno già una gita prenotata.')}
  </section>`;
}

function clientSheet(k) {
  const c = D.list && D.list.find(x => x.k === k); if (!c) return;
  const wa = waNumber(c.tel), up = S.trips.filter(t => t.data_partenza >= today() && tripStats(t).free > 0);
  sheet(`<div class="cli-head"><span class="avatar big">${esc(c.nome.charAt(0))}</span><div><b>${esc(c.nome)}</b><small>${esc(c.tel || 'senza telefono')}</small><span class="cli-badges">${badge(c)}</span></div></div>
    <div class="row2">${c.tel ? `<a class="btn ghost" href="${esc(telHref(c.tel))}">${ic('phone')} Chiama</a>` : ''}${/^\d{11,15}$/.test(wa) ? `<a class="btn ghost" href="https://wa.me/${wa}" target="_blank" rel="noopener">${ic('chat')} WhatsApp</a>` : ''}</div>
    <div class="fine-nums cli-nums"><div><small>Gite</small><b>${c.gite}</b></div><div><small>Pagato</small><b>${eur(c.pagato)}</b></div><div><small>Da pagare</small><b class="${c.deve > 0 ? 'neg' : ''}">${eur(c.deve)}</b></div></div>
    ${c.block ? `<p class="banner warn-b"><span><b>Cliente bloccato</b>: non può prenotare, né dal sito né dal gestionale, e non riceve i messaggi delle gite.</span></p>` : ''}
    ${!c.block && key9(c.tel) ? `<section class="cli-wa"><b>Messaggi delle gite nuove su WhatsApp</b><small>${c.wa === 'si' ? 'Ha detto sì.' : c.wa === 'no' ? 'Ha detto no: non scrivergli per le gite.' : 'Non l’ha ancora detto: chiediglielo prima di segnarlo.'}</small>
      <div class="seg"><button class="${c.wa === 'si' ? 'on' : ''}" data-act="cliWa" data-k="${esc(c.k)}" data-v="si" aria-pressed="${c.wa === 'si'}">Ha detto sì</button><button class="${c.wa === 'no' ? 'on' : ''}" data-act="cliWa" data-k="${esc(c.k)}" data-v="no" aria-pressed="${c.wa === 'no'}">Ha detto no</button></div></section>` : ''}
    ${up.length && !c.block ? `<details class="wait-add"><summary>${ic('plus')} Nuova prenotazione per ${esc(c.nome.split(' ')[0])}</summary><div class="chips">${up.map(t => `<button class="chip pick" data-act="cliBook" data-k="${esc(c.k)}" data-t="${t.id}">${esc(dateShort(t.data_partenza))}, ${esc(tripName(t))}${busGroup(t).length > 1 ? ' bus ' + (num(t.bis_numero) || 1) : ''}</button>`).join('')}</div></details>` : ''}
    <h3 class="cli-h">Gite</h3>
    ${c.books.length ? `<ul class="cli-trips">${c.books.map(b => { const r = Math.max(0, r2(num(b.totale) - num(b.pagato))), here = b.t && tripById(b.t.id);
      return `<li>${here ? `<a href="#/viaggio/${b.t.id}?tab=passeggeri">` : '<div>'}<span class="ct-date">${b.t ? esc(dateShort(b.t.data_partenza)) : ''}</span><span class="ct-name"><b>${esc(b.t ? tripName(b.t) : 'Gita')}</b><small>${plural(num(b.posti), 'persona', 'persone')}, ${eur(b.totale)}</small></span><span class="chip ${r > 0 ? (num(b.pagato) > 0 ? 'part' : 'none') : 'ok'}">${r > 0 ? 'deve ' + eur(r) : 'pagato'}</span>${here ? '</a>' : '</div>'}</li>`; }).join('')}</ul>` : '<p class="muted">Nessuna gita ancora.</p>'}
    ${key9(c.tel) ? `<button class="btn ghost wide-btn" data-act="${c.block ? 'cliSblocca' : 'cliBlocca'}" data-k="${esc(c.k)}">${c.block ? 'Sblocca il cliente' : 'Blocca il cliente'}</button>` : ''}`, { title: 'Cliente' });
}

function avvisaSheet(tid) {
  const t = tripById(tid); if (!t) return;
  const st = tripStats(t), who = myName() || 'DELGROSSO Viaggi';
  const stopHere = V.paese ? (stopsOf(t).find(x => { const a = normStop(x.nome), b = normStop(V.paese); return a === b || a.startsWith(b) || b.startsWith(a); }) || {}).nome || '' : '';
  const list = oncePerTel(D.list.filter(target));
  const others = D.list.filter(c => (V.chi === 'simili' ? !!similar(c) : V.chi === 'tutti' ? c.gite >= 1 : c.gite >= ABITUALE) && (!V.paese || townOfClient(c) === V.paese) && c.wa !== 'si' && c.wa !== 'no').length;
  const text = c => `Ciao ${c.nome.split(' ')[0]}! Sono ${who} di DELGROSSO Viaggi 🚌\n${V.chi === 'simili' && similar(c) ? 'Ti scrivo perché hai già fatto con noi «' + tripName(similar(c).t) + '»' : c.gite >= ABITUALE ? 'Ti scrivo tra i primi perché hai già viaggiato con noi' : 'Ti scrivo perché hai già viaggiato con noi'}:\n📍 ${tripName(t)}, ${dayWords(t.data_partenza)}\n💶 ${eur(t.prezzo)} a persona, ancora ${st.free === 1 ? '1 posto libero' : st.free + ' posti liberi'}${stopHere ? '\n🚏 Si parte anche da ' + stopHere : ''}\n\nInfo e prenotazioni: ${SITE}/viaggio.html?id=${t.id}\n\nSe non vuoi più ricevere questi messaggi rispondi STOP.`;
  const sentAt = c => D.sent.find(x => x.chiave === key9(c.tel) && x.viaggio_id === t.id);
  sheet(`<p class="muted">${V.chi === 'simili' ? 'I clienti già venuti a gite per ' + esc(destKey(t).replace(/^./, x => x.toUpperCase())) + ', che non hanno ancora prenotato questa,' : V.chi === 'tutti' ? 'I clienti' : 'I clienti abituali'}${V.paese ? ' di ' + esc(V.paese) : ''} che hanno detto sì ai messaggi.${others ? ` Altri ${others} non l’hanno ancora detto: chiediglielo e segnalo nella loro scheda.` : ''}</p>
    ${list.length ? `<div class="msg-list">${list.map(c => { const s = sentAt(c); return `<div class="msg-row${s ? ' done' : ''}"><div class="mr-who"><b>${esc(c.nome)}</b><small>${V.chi === 'simili' && similar(c) ? 'già a ' + esc(tripName(similar(c).t)) + ', ' + esc(dateShort(similar(c).t.data_partenza)) : plural(c.gite, 'gita', 'gite')}</small>${s ? `<small class="sent">✓ avvisato ${esc(whenIt(s.inviato_il))}</small>` : ''}</div>
      <a class="btn wa small" href="${esc(waHref(c.tel, text(c)))}" target="_blank" rel="noopener" data-log="gita" data-k="${esc(c.k)}">${ic('chat')} ${s ? 'Di nuovo' : 'Invia'}</a></div>`; }).join('')}</div>`
      : V.chi === 'simili' ? empty('Nessuno con il sì tra chi c’era già', 'Chi è già venuto a questa meta non ha ancora detto sì ai messaggi, oppure ha già prenotato questa gita.') : empty(V.chi === 'tutti' ? 'Nessun cliente con il sì' : 'Nessun abituale con il sì', 'Quando un cliente ti dice che vuole ricevere le gite, segnalo nella sua scheda: comparirà qui.')}`, { title: 'Avvisa: ' + tripName(t) });
}

export function log(el, ctx) {
  const c = D.list && D.list.find(x => x.k === el.dataset.k); if (!c) return;
  if (el.dataset.log === 'riconquista') {
    D.sent.unshift({ chiave: key9(c.tel), tipo: 'gita', viaggio_id: null, inviato_il: new Date().toISOString() });
    rpc('dg_whatsapp_registra_messaggio', { p_telefono: c.tel, p_tipo: 'gita', p_viaggio_id: null, p_prenotazione_id: null }).catch(() => {});
    setTimeout(() => ctx.render(), 600); return;
  }
  if (el.dataset.log === 'consenso') {
    D.sent.unshift({ chiave: key9(c.tel), tipo: 'consenso', viaggio_id: null, inviato_il: new Date().toISOString() });
    rpc('dg_whatsapp_registra_messaggio', { p_telefono: c.tel, p_tipo: 'consenso', p_viaggio_id: null, p_prenotazione_id: null }).catch(() => {});
    setTimeout(() => ctx.render(), 600); return;
  }
  if (el.dataset.log !== 'gita') return;
  D.sent.unshift({ chiave: key9(c.tel), tipo: 'gita', viaggio_id: V.trip, inviato_il: new Date().toISOString() });
  rpc('dg_whatsapp_registra_messaggio', { p_telefono: c.tel, p_tipo: 'gita', p_viaggio_id: V.trip, p_prenotazione_id: null }).catch(() => {});
  setTimeout(() => { if (document.getElementById('sheet')) avvisaSheet(V.trip); }, 600);
}
export const actions = {
  ...nuovoClienteActions,
  cliNew(el, ctx) { newClientSheet(() => load(ctx, true)); },
  ...sharedActions,
  cli(el) { clientSheet(el.dataset.k); },
  cliF(el, ctx) { V.f = el.dataset.v; ctx.render(); },
  cliMesi(el, ctx) { V.mesi = Number(el.dataset.v); ctx.render(); },
  cliPPer(el, ctx) { V.pPeriod = el.dataset.v; ctx.render(); },
  cliChi(el, ctx) { V.chi = el.dataset.v; ctx.render(); },
  cliTown(el, ctx) { V.paese = el.dataset.v; V.chi = 'tutti'; ctx.render(); setTimeout(() => { const c = document.getElementById('avvisaCard'); if (c) c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 50); },
  cliReload(el, ctx) { D.error = ''; load(ctx, true); },
  avvisa() { if (V.trip) avvisaSheet(V.trip); },
  cliBook(el) { const c = D.list.find(x => x.k === el.dataset.k); if (c) newBooking(el.dataset.t, { nome: c.nome, tel: c.tel }); },
  async cliBlocca(el, ctx) {
    const c = D.list.find(x => x.k === el.dataset.k); if (!c) return;
    if (!confirm('Bloccare ' + c.nome + '? Con questo numero non si potrà più prenotare, né dal sito né dal gestionale. Le gite già fatte restano nello storico.')) return;
    const mail = (c.books.find(b => b.email) || {}).email || null; el.disabled = true;
    try { await post('dg_clienti_bloccati', { nome: c.nome, telefono: c.tel, email: mail }); closeSheet(); toast(c.nome + ': bloccato'); await load(ctx, true); }
    catch (e) { el.disabled = false; toast(e.message, true); }
  },
  async cliSblocca(el, ctx) {
    const c = D.list.find(x => x.k === el.dataset.k); if (!c || !c.block) return;
    if (!confirm('Sbloccare ' + c.nome + '? Potrà di nuovo prenotare.')) return;
    el.disabled = true;
    try { await del('dg_clienti_bloccati', { id: 'eq.' + c.block.id }); closeSheet(); toast(c.nome + ': può di nuovo prenotare'); await load(ctx, true); }
    catch (e) { el.disabled = false; toast(e.message, true); }
  },
  async cliAsk(el, ctx) {
    const c = D.list.find(x => x.k === el.dataset.k); if (!c) return;
    el.disabled = true;
    try { await rpc('dg_whatsapp_consenso', { p_telefono: c.tel, p_nome: c.nome, p_consenso: el.dataset.v }); c.mates.forEach(x => { x.wa = el.dataset.v; }); toast(el.dataset.v === 'si' ? c.nome + ': sì ai messaggi delle gite' : c.nome + ': niente messaggi delle gite'); ctx.render(); }
    catch (e) { el.disabled = false; toast(e.message, true); }
  },
  async cliWa(el, ctx) {
    const c = D.list.find(x => x.k === el.dataset.k); if (!c) return;
    try {
      await rpc('dg_whatsapp_consenso', { p_telefono: c.tel, p_nome: c.nome, p_consenso: el.dataset.v });
      c.mates.forEach(x => { x.wa = el.dataset.v; }); toast(el.dataset.v === 'si' ? c.nome + ': sì ai messaggi delle gite' : c.nome + ': niente messaggi delle gite');
      clientSheet(c.k); ctx.render();
    } catch (e) { toast(e.message, true); }
  }
};
export const inputs = {
  q(el, ctx) { V.q = el.value; ctx.render({ keepFocus: el }); },
  trip(el, ctx) { V.trip = el.value; ctx.render(); },
  paese(el, ctx) { V.paese = el.value; ctx.render(); }
};
export const refreshClienti = ctx => load(ctx, true);
/* per la ricerca da ogni pagina */
export async function ensureClienti() { if (!D.list) await load(null); return D.list || []; }
