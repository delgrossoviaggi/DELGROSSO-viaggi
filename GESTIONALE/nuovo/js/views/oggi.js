/* OGGI: prima le cose da fare adesso (in ordine di urgenza, ognuna con il pulsante per farla), poi la prossima partenza,
   le corse in programma e le ultime prenotazioni. Il numero sull'icona «Oggi» in basso conta le cose urgenti. */
import { S, tripGroups, groupStats, tripName, isOnline, isSoldOut, hasBus, accontoScaduto, tripById, nameOf, myName, residuo, busNo, needsBus, paceWords, allDoubles, doubleOk, accontoInScadenza, isClosed, sentFor } from '../data.js';
import { esc, eur, num, today, addDays, dateShort, plural, cap, whenIt } from '../util.js';
import { ic, empty } from '../ui.js';
import { swoosh, rideRow, nextTicket } from '../components.js';
import { skyNow } from '../livrea.js';
import { reminderText, scadenzaText, waHref, logSent } from '../messaggi.js';
import { firstTime, stateOf, destOf } from '../components.js';
import { waitFor } from '../attesa.js';
import { waitName } from '../data.js';
import { dueSoon, scadState, fleetName } from './altro.js';
import { messageSheet } from '../messaggio.js';
import { get } from '../api.js';
import { ppProblems } from '../data.js';
import { sharedActions } from '../prenota.js';
import { svincolaActions } from '../svincola.js';
import { toFill, fillActions } from '../riempi.js';
import { A as AV, ensureChecked, avvisiActions, dismissed, isIOS } from '../avvisi.js';

const dm = x => { const m = String(x || '').match(/^\d{4}-(\d{2})-(\d{2})/); return m ? m[2] + '/' + m[1] : '?'; };
const SP = { key: '', with: null };
function speseCheck(groups, ctx) {
  const ids = groups.flatMap(g => g.buses.map(t => t.id)), key = ids.join(',') + '|' + S.loadedAt;
  if (SP.key === key) return;
  SP.key = key;
  get('economia_movimenti', { select: 'viaggio_id', viaggio_id: 'in.(' + ids.join(',') + ')', tipo: 'ilike.uscit*', limit: '1000' })
    .then(r => { SP.with = new Set((r || []).map(x => x.viaggio_id)); ctx.render(); }).catch(() => { SP.with = null; });
}
function build(ctx) {
  const t0 = today(), hour = Number(new Date().toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit' }));
  const hello = hour < 13 ? 'Buongiorno' : hour < 18 ? 'Buon pomeriggio' : 'Buonasera';
  const future = S.trips.filter(t => t.data_partenza >= t0);
  const groups = tripGroups(future);

  const scaduti = S.bookings.filter(b => { const t = tripById(b.viaggio_id); return t && t.data_partenza >= t0 && accontoScaduto(b); })
    .sort((a, b) => accontoScaduto(b) - accontoScaduto(a));
  const week = groups.filter(g => g.main.data_partenza <= addDays(t0, 7)).map(g => ({ g, st: groupStats(g.buses) })).filter(x => x.st.res > 0);
  const noBus = future.filter(t => !hasBus(t) && isOnline(t));
  const cash = S.cash && !S.cash.error && S.cash.saldo_teorico != null ? num(S.cash.saldo_teorico) : null;
  const onSale = future.filter(t => isOnline(t) && !isSoldOut(t)).reduce((a, t) => a + groupStats([t]).free, 0);
  const due = groups.reduce((a, g) => a + groupStats(g.buses).res, 0);

  const item = (href, title, lines, wa = '', id = '') => `<li class="${wa ? 'with-wa' : ''}"><a href="${href}"><b>${esc(title)}</b><span class="li-sub">${lines.map(l => `<span>${esc(l)}</span>`).join('')}</span>${ic('next', 'go')}</a>${wa ? `<a class="li-wa" href="${esc(wa)}" target="_blank" rel="noopener" data-log="sollecito" data-id="${id}" aria-label="Scrivi su WhatsApp a ${esc(title)}">${ic('chat')}</a>` : ''}</li>`;
  const todo = [];
  if (scaduti.length) todo.push(`<section class="todo warn">
    <header><span class="badge">${ic('clock')}</span><div><h3>${plural(scaduti.length, 'prenotazione non pagata', 'prenotazioni non pagate')} oltre il termine</h3><p>Per regola i posti si possono svincolare: chiama il cliente o libera i posti.</p></div></header>
    <ul>${scaduti.slice(0, 5).map(b => { const t = tripById(b.viaggio_id); return item(`#/viaggio/${t.id}?tab=passeggeri&f=scaduti`, nameOf(b), [tripName(t) + ' ' + dateShort(t.data_partenza), plural(num(b.posti), 'posto', 'posti'), 'da ' + accontoScaduto(b) + ' giorni'], waHref(b.telefono, reminderText(b)), b.id); }).join('')}</ul>
    ${scaduti.length > 5 ? `<p class="more">e altre ${scaduti.length - 5}</p>` : ''}
    <div class="todo-acts"><button class="btn ghost small" data-act="svincola">${ic('seat')} Libera i posti (${plural(scaduti.reduce((a, b) => a + num(b.posti), 0), 'posto', 'posti')})</button></div></section>`);
  /* gite dei prossimi 10 giorni con posti liberi: immagine, testo e messaggi pronti */
  const fill = toFill(10);
  if (fill.length) todo.push(`<section class="todo">
    <header><span class="badge">${ic('seat')}</span><div><h3>Posti da riempire</h3><p>Gite dei prossimi 10 giorni con posti liberi: immagine per lo stato, testo per i gruppi e messaggi pronti.</p></div></header>
    <ul>${fill.map(({ t, free }) => `<li><button class="li-btn" data-act="riempi" data-id="${t.id}"><b>${esc(tripName(t) + ' ' + dateShort(t.data_partenza))}</b><span class="li-sub"><span>${plural(free, 'posto libero', 'posti liberi')}</span></span>${ic('next', 'go')}</button></li>`).join('')}</ul></section>`);
  /* acconti che scadono oggi o domani: si scrive prima che i posti si liberino */
  const inScad = S.bookings.filter(b => { const t = tripById(b.viaggio_id); return t && t.data_partenza >= t0 && accontoInScadenza(b) >= 0; })
    .sort((a, b) => accontoInScadenza(a) - accontoInScadenza(b) || String(a.created_at).localeCompare(String(b.created_at)));
  if (inScad.length) todo.push(`<section class="todo warn">
    <header><span class="badge">${ic('clock')}</span><div><h3>${plural(inScad.length, 'acconto in scadenza', 'acconti in scadenza')}</h3><p>Scrivi adesso, prima che i posti si liberino: il messaggio è pronto.</p></div></header>
    <ul>${inScad.slice(0, 6).map(b => { const t = tripById(b.viaggio_id), l = accontoInScadenza(b), sent = sentFor('sollecito', b.id); return item(`#/viaggio/${t.id}?tab=passeggeri&b=${b.id}`, nameOf(b), [tripName(t) + ' ' + dateShort(t.data_partenza), plural(num(b.posti), 'posto', 'posti'), l === 0 ? 'scade oggi' : 'scade domani'].concat(sent ? ['✓ scritto'] : []), waHref(b.telefono, scadenzaText(b, l)), b.id); }).join('')}</ul>
    ${inScad.length > 6 ? `<p class="more">e altri ${inScad.length - 6}</p>` : ''}</section>`);
  if (week.length) todo.push(`<section class="todo">
    <header><span class="badge">${ic('money')}</span><div><h3>Saldi delle partenze dei prossimi 7 giorni</h3><p>${eur(week.reduce((a, x) => a + x.st.res, 0))} ancora da incassare</p></div></header>
    <ul>${week.map(({ g, st }) => { const n = g.buses.flatMap(t => S.bookings.filter(b => b.viaggio_id === t.id && residuo(b) > 0 && !b.riserva_aziendale && !/annull/i.test(b.stato || ''))).length; return item(`#/viaggio/${g.main.id}?tab=passeggeri&f=dapagare`, tripName(g.main) + ' ' + dateShort(g.main.data_partenza), [eur(st.res), plural(n, 'cliente', 'clienti')]); }).join('')}</ul></section>`);
  const waitHot = groups.map(g => ({ g, w: waitFor(g.buses), free: groupStats(g.buses).free })).filter(x => x.w.length && x.free > 0);
  const closeDue = hour >= 19 && S.cash && S.cash.success && !S.cash.today_closed && num(S.cash.saldo_teorico) > 0;
  if (closeDue) todo.unshift(`<section class="todo now">
    <header><span class="badge">${ic('money')}</span><div><h3>Chiudi la cassa di stasera</h3><p>Dovresti avere ${eur(S.cash.saldo_teorico)} in contanti: contali e scrivi la cifra.</p></div></header>
    <ul>${item('#/soldi', 'Chiusura della sera', ['Contanti, incassi di oggi e ricevute'])}</ul></section>`);
  if (waitHot.length) todo.push(`<section class="todo warn">
    <header><span class="badge">${ic('alert')}</span><div><h3>Posti liberi per chi è in lista d'attesa</h3><p>Il messaggio WhatsApp per il primo in lista è già pronto.</p></div></header>
    <ul>${waitHot.map(({ g, w, free }) => item(`#/viaggio/${g.main.id}?tab=passeggeri`, tripName(g.main) + ' ' + dateShort(g.main.data_partenza), [plural(free, 'posto libero', 'posti liberi'), 'primo in lista: ' + waitName(w[0])])).join('')}</ul></section>`);
  /* domani si parte: promemoria ancora da mandare */
  const tomorrow = addDays(t0, 1);
  const prom = groups.filter(g => g.main.data_partenza === tomorrow).map(g => { const bs = g.buses.flatMap(t => S.bookings.filter(b => b.viaggio_id === t.id && !b.riserva_aziendale && !/annull/i.test(b.stato || ''))); return { g, tot: bs.length, todo: bs.filter(b => !S.sent.some(x => x.tipo === 'promemoria' && x.prenotazione_id === b.id)).length }; }).filter(x => x.todo > 0);
  if (prom.length) todo.unshift(`<section class="todo now">
    <header><span class="badge">${ic('chat')}</span><div><h3>Domani si parte: manda i promemoria</h3><p>Fermata, orario e posti a ogni passeggero, già scritti.</p></div></header>
    <ul>${prom.map(({ g, tot, todo: n }) => item(`#/viaggio/${g.main.id}?tab=partenza`, tripName(g.main), [n + ' su ' + tot + ' ancora da mandare'])).join('')}</ul></section>`);
  /* gite che vanno forte: conviene aprire un altro bus prima che si riempia */
  const hot = groups.map(g => ({ g, n: needsBus(g.buses) })).filter(x => x.n);
  if (hot.length) todo.unshift(`<section class="todo hot">
    <header><span class="badge">${ic('bus')}</span><div><h3>Apri un altro bus</h3><p>Queste gite vanno forte: apri il bus in più prima di dire di no a qualcuno.</p></div></header>
    <ul>${hot.map(({ g, n }) => item(`#/viaggio/${g.main.id}?tab=gita`, tripName(g.main) + ' ' + dateShort(g.main.data_partenza) + ': apri il bus ' + n.next, [paceWords(n)])).join('')}</ul></section>`);
  /* gite con pochi iscritti rispetto al minimo */
  const low = groups.filter(g => g.main.data_partenza > t0 && g.main.data_partenza <= addDays(t0, 21) && num(g.main.minimo_partecipanti) > 0).map(g => ({ g, pax: groupStats(g.buses).pax, min: num(g.main.minimo_partecipanti) })).filter(x => x.pax < x.min);
  if (low.length) todo.push(`<section class="todo warn">
    <header><span class="badge">${ic('people')}</span><div><h3>Gite sotto il numero minimo</h3><p>Mancano iscritti nelle prossime 3 settimane: valuta un annuncio ai clienti.</p></div></header>
    <ul>${low.map(({ g, pax, min }) => item(`#/viaggio/${g.main.id}?tab=passeggeri`, tripName(g.main) + ' ' + dateShort(g.main.data_partenza), [pax + ' iscritti su un minimo di ' + min])).join('')}</ul></section>`);
  /* gite appena fatte senza spese segnate: senza spese il guadagno della gita non è giusto */
  const recent = tripGroups(S.trips.filter(t => t.data_partenza < t0 && t.data_partenza >= addDays(t0, -3) && !isClosed(t))).filter(g => g.buses.some(t => S.bookings.some(b => b.viaggio_id === t.id)));
  if (ctx && recent.length) speseCheck(recent, ctx);
  const noSpese = recent.filter(g => SP.with && !g.buses.some(t => SP.with.has(t.id)));
  if (noSpese.length) todo.push(`<section class="todo">
    <header><span class="badge">${ic('money')}</span><div><h3>Segna le spese delle ultime gite</h3><p>Pedaggi, parcheggio, pranzo dell’autista, gasolio: così il guadagno della gita è quello vero.</p></div></header>
    <ul>${noSpese.map(g => item(`#/viaggio/${g.main.id}?tab=conti`, tripName(g.main) + ' ' + dateShort(g.main.data_partenza), ['nessuna spesa segnata'])).join('')}</ul></section>`);
  /* avvisi sul telefono: proposta una volta, solo sui telefoni */
  const phone = isIOS() || /Android/i.test(navigator.userAgent || '');
  if (phone && ctx && !dismissed()) ensureChecked(ctx);
  if (phone && !dismissed() && (AV.state === 'spenti' || AV.state === 'home')) todo.push(`<section class="todo av-todo">
    <header><span class="badge">${ic('alert')}</span><div><h3>Avvisi sul telefono</h3><p>${AV.state === 'home' ? 'Su iPhone arrivano dall’icona sulla schermata Home: in Impostazioni trovi come fare.' : 'Ti arriva una notifica appena qualcuno prenota dal sito, anche con il gestionale chiuso.'}</p></div></header>
    <div class="todo-acts">${AV.state === 'home' ? `<a class="btn primary small" href="#/impostazioni">Come si fa</a>` : `<button class="btn primary small" data-act="avOn">Attiva gli avvisi</button>`}<button class="btn ghost small" data-act="avNo">Non ora</button></div></section>`);
  /* stesso numero, stessa gita: può essere un doppione */
  const dup = allDoubles(groups);
  if (dup.length) todo.push(`<section class="todo warn">
    <header><span class="badge">${ic('people')}</span><div><h3>${dup.length === 1 ? 'Una prenotazione doppia?' : dup.length + ' prenotazioni doppie?'}</h3><p>Stesso numero di telefono, stessa gita: se è un doppione annullane una, se ha solo aggiunto persone tocca «Va bene».</p></div></header>
    <ul>${dup.slice(0, 6).map(d => `<li class="with-ok"><a href="#/viaggio/${d.g.main.id}?tab=passeggeri&f=doppie"><b>${esc(tripName(d.g.main) + ' ' + dateShort(d.g.main.data_partenza))}</b><span class="li-sub">${d.list.map(b => `<span>${esc(nameOf(b))}, ${plural(num(b.posti), 'posto', 'posti')}, prenotata il ${esc(dm(b.created_at))}</span>`).join('')}</span>${ic('next', 'go')}</a><button class="li-ok" data-act="dupOk" data-k="${esc(d.key)}">${ic('check')}<span>Va bene</span></button></li>`).join('')}</ul>
    ${dup.length > 6 ? `<p class="more">e altre ${dup.length - 6}: le trovi in Menu, Controllo</p>` : ''}</section>`);
  /* pagamenti online da controllare: incassati su PayPal ma non registrati, o rimasti a metà */
  const ppBad = ppProblems();
  if (ppBad.length) todo.unshift(`<section class="todo hot">
    <header><span class="badge">${ic('globe')}</span><div><h3>${ppBad.length === 1 ? 'Un pagamento online da controllare' : ppBad.length + ' pagamenti online da controllare'}</h3><p>${eur(ppBad.reduce((a, o) => a + num(o.importo), 0))} su PayPal non risultano registrati sulla prenotazione: tocca «Controlla i pagamenti online».</p></div></header>
    <ul>${item('#/soldi?tab=conti', 'Pagamenti online', ['Soldi, Conti: controlla e, se serve, rimborsa da PayPal'])}</ul></section>`);
  const scad = dueSoon();
  if (scad.length) todo.push(`<section class="todo warn">
    <header><span class="badge">${ic('bus')}</span><div><h3>Scadenze dei bus</h3><p>Assicurazioni, revisioni e bolli da rinnovare entro 30 giorni.</p></div></header>
    <ul>${scad.slice(0, 6).map(x => item('#/altro', x.tipo + ' ' + fleetName(S.fleet.find(f => f.id === x.flotta_id)), [scadState(x).t])).join('')}</ul></section>`);
  if (noBus.length) todo.push(`<section class="todo warn">
    <header><span class="badge">${ic('bus')}</span><div><h3>${plural(noBus.length, 'viaggio in vendita', 'viaggi in vendita')} senza autobus</h3><p>Assegna il bus per avere la piantina giusta.</p></div></header>
    <ul>${noBus.map(t => item(`#/viaggio/${t.id}?tab=gita`, tripName(t) + (busNo(t) > 1 ? ' bus ' + busNo(t) : ''), [dateShort(t.data_partenza)])).join('')}</ul></section>`);

  /* pagamenti online di oggi (PayPal): arrivano sul conto, non nei contanti */
  const online = (S.paysToday || []).filter(p => /paypal/i.test(String(p.metodo || p.metodo_pagamento || '') + ' ' + String(p.incassato_da || '')));
  const waitingOnline = S.bookings.filter(b => /in attesa di pagamento online/i.test(String(b.stato || ''))).length;
  return { todo, hello, cash, due, onSale, groups, online, waitingOnline };
}
/* quante cose urgenti ci sono (il numero sull'icona «Oggi»): acconti scaduti o in scadenza, promemoria, cassa, doppioni, bus */
export function todoCount() { return build(null).todo.filter(h => /class="todo (warn|hot|now)/.test(h)).length; }

export function render(params, ctx) {
  const { todo, hello, cash, due, onSale, groups, online, waitingOnline } = build(ctx);
  const urgent = todo.filter(h => /class="todo (warn|hot|now)/.test(h)), rest = todo.filter(h => !/class="todo (warn|hot|now)/.test(h));
  const fact = (href, label, value, cls = '') => `<a class="hf ${cls}" href="${href}"><small>${label}</small><b>${value}</b></a>`;
  return `<div class="page oggi">
    <section class="hero sky-${skyNow()}">
      ${swoosh('draw')}
      <div class="hero-in">
        <p class="hero-date">${esc(cap(new Date().toLocaleDateString('it-IT', { timeZone: 'Europe/Rome', weekday: 'long', day: 'numeric', month: 'long' })))}</p>
        <h1>${hello}${myName() ? ', ' + esc(myName()) : ''}</h1>
        <div class="hero-facts">
          ${fact('#/soldi?tab=cassa', 'Contanti nella tua cassa', cash == null ? '—' : eur(cash), cash != null && cash < 0 ? 'neg' : '')}
          ${fact('#/prenotazioni?f=dapagare', 'Da incassare sulle partenze', eur(due))}
          ${fact('#/soldi?tab=conti', 'Pagati online oggi', online.length ? eur(online.reduce((a, p) => a + num(p.importo), 0)) : '0 €')}
          ${fact('#/viaggi', 'Posti in vendita sul sito', String(onSale))}
        </div>
        ${waitingOnline ? `<p class="hero-note">${ic('clock')} ${plural(waitingOnline, 'prenotazione dal sito aspetta', 'prenotazioni dal sito aspettano')} il pagamento online: se non pagano entro 2 ore si annullano da sole. Conviene sentirli.</p>` : ''}
      </div>
    </section>
    <div class="oggi-grid">
      <section class="col-todo" aria-labelledby="todoH">
        <h2 class="sec first" id="todoH">Da fare adesso${urgent.length ? ` <span class="sec-n">${urgent.length}</span>` : ''}</h2>
        ${urgent.join('') || `<div class="all-ok">${ic('check')}<div><b>Niente di urgente</b><span>Nessun acconto scaduto, nessun promemoria da mandare, tutti i viaggi hanno il bus.</span></div></div>`}
        ${rest.length ? `<h2 class="sec">Quando hai un momento</h2>${rest.join('')}` : ''}
      </section>
      <div class="col-rides">
        ${groups[0] ? `<h2 class="sec first">Prossima partenza</h2>${nextTicket(groups[0])}` : ''}
        <div class="sec-row"><h2 class="sec">Partenze in programma</h2><div class="seg small" role="group" aria-label="Vista"><button class="${V.view === 'corse' ? 'on' : ''}" aria-pressed="${V.view === 'corse'}" data-act="vista" data-v="corse">Corse</button><button class="${V.view === 'tabellone' ? 'on' : ''}" aria-pressed="${V.view === 'tabellone'}" data-act="vista" data-v="tabellone">Tabellone</button></div></div>
        ${V.view === 'tabellone' ? flapBoard(groups.slice(0, 8)) : `<div class="rides">${groups.slice(1, 7).map(g => rideRow(g)).join('') || (groups[0] ? '' : empty('Nessuna partenza in programma.'))}</div>`}
        <a class="sec-link more-link" href="#/viaggi">Tutte le gite ${ic('next')}</a>
        ${lastBookings()}
      </div>
    </div>
  </div>`;
}
export const title = 'Oggi';

/* stato del pagamento in una parola: chi prenota dal sito paga online, chi prenota da voi può dare un acconto */
const payChip = b => residuo(b) <= 0 ? '<span class="chip ok">pagato</span>' : /in attesa di pagamento online/i.test(String(b.stato || '')) ? '<span class="chip part">aspetta il pagamento online</span>' : num(b.pagato) > 0 ? '<span class="chip part">acconto</span>' : '<span class="chip none">da pagare</span>';
/* ultime prenotazioni arrivate (dal sito o dal gestionale), come «Ultime prenotazioni» della Scrivania web */
function lastBookings() {
  const t0 = today(), xs = S.bookings.filter(b => !/annull|cancel|eliminat/i.test(String(b.stato || '')) && !b.riserva_aziendale && b.created_at).map(b => ({ b, t: tripById(b.viaggio_id) })).filter(x => x.t && x.t.data_partenza >= t0)
    .sort((a, b) => String(b.b.created_at).localeCompare(String(a.b.created_at))).slice(0, 6);
  if (!xs.length) return '';
  return `<div class="sec-row"><h2 class="sec">Ultime prenotazioni</h2><a class="link" href="#/prenotazioni?f=nuove">Tutte</a></div>
    <ul class="last-bk">${xs.map(({ b, t }) => `<li><a href="#/viaggio/${t.id}?tab=passeggeri&b=${b.id}"><span class="lb-who"><b>${esc(nameOf(b))}</b><small>${esc(tripName(t))} ${esc(dateShort(t.data_partenza))}, ${plural(num(b.posti), 'posto', 'posti')}</small></span><span class="lb-when"><small>${esc(whenIt(b.created_at))}</small>${payChip(b)}</span></a></li>`).join('')}</ul>`;
}

/* tabellone a palette, come nelle stazioni: le lettere girano una volta all'apertura */
const V = { view: (() => { try { return localStorage.getItem('dg-nuovo-vista') || 'corse'; } catch { return 'corse'; } })() };
const flaps = (txt, n, cls = '') => { const s = String(txt || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').slice(0, n).padEnd(n, ' ');
  return `<span class="flaps ${cls}" aria-hidden="true">${[...s].map((c, i) => `<span class="fl" style="--d:${(i * 37 + n * 11) % 520}ms">${c === ' ' ? '&nbsp;' : esc(c)}</span>`).join('')}</span>`; };
function flapBoard(groups) {
  const rows = groups.map(g => { const m = g.main, st = groupStats(g.buses), s = stateOf(g.buses), p = dateShort(m.data_partenza).replace(/\./g, ''), tm = String(firstTime(m) || '').padStart(5, ' ');
    return `<a class="flap-row" href="#/viaggio/${m.id}" aria-label="${esc(tripName(m))}, ${esc(dateShort(m.data_partenza))}, ore ${esc(firstTime(m))}, ${st.pax} su ${st.cap}, ${esc(s.t)}">
      <span class="fw">${flaps(p, 9, 'f-date')}${flaps(tm, 5, 'f-time')}${flaps(tripName(m), 18, 'f-dest')}${flaps(st.pax + '/' + st.cap, 7, 'f-seats')}${flaps(s.t, 10, 'f-state ' + s.k)}</span>
      <span class="fn">${flaps(p.slice(-5), 5, 'f-date')}${flaps(tm, 5, 'f-time')}<i class="f-dot ${s.k}"></i>${flaps(destOf(m), 11, 'f-dest')}</span>
    </a>`; }).join('');
  return `<div class="flapboard"><div class="flap-head" aria-hidden="true"><span>Giorno</span><span>Ora</span><span>Destinazione</span><span>Posti</span><span>Stato</span></div>${rows || '<p class="board-empty">Nessuna partenza.</p>'}</div>`;
}
export const actions = {
  ...sharedActions,
  ...svincolaActions,
  ...avvisiActions,
  ...fillActions,
  daMsg() { messageSheet(); },
  dupOk(el, ctx) { doubleOk(el.dataset.k); ctx.render(); },
  vista(el, ctx) { V.view = el.dataset.v; try { localStorage.setItem('dg-nuovo-vista', V.view); } catch {} ctx.render(); }
};
export function log(el, ctx) {
  const b = S.bookings.find(x => x.id === el.dataset.id); if (b) logSent(el.dataset.log, b);
}
