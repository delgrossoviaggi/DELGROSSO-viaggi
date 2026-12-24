/* Avvio del gestionale DELGROSSO (versione 2027): accesso, barra in basso, tasto «+», indirizzi delle pagine, aggiornamento dati.
   Cinque sezioni (Oggi, Gite, Clienti, Soldi, Altro) e il tasto «+» per le cose di ogni giorno da qualunque pagina. */
import { restore, authorize, login, logout, auth, toWeb, sessionUser } from './api.js';
import { S, loadAll, myName, openCopy } from './data.js';
import { dropCopy } from './copia.js';
import { esc, whenIt } from './util.js';
import { ic, toast, closeSheet } from './ui.js';
import { swoosh } from './components.js';
import * as oggi from './views/oggi.js';
import * as viaggi from './views/viaggi.js';
import * as viaggio from './views/viaggio.js';
import * as soon from './views/prossimamente.js';
import * as soldi from './views/soldi.js';
import * as clienti from './views/clienti.js';
import * as altro from './views/altro.js';
import * as menu from './views/menu.js';
import * as prenotazioni from './views/prenotazioni.js';
import * as pagamenti from './views/pagamenti.js';
import * as contabilita from './views/contabilita.js';
import * as whatsapp from './views/whatsapp.js';
import * as notifiche from './views/notifiche.js';
import * as agenda from './views/agenda.js';
import * as operativo from './views/operativo.js';
import * as documenti from './views/documenti.js';
import * as controllo from './views/controllo.js';
import * as backup from './views/backup.js';
import * as sistema from './views/sistema.js';
import * as piantine from './views/piantine.js';
import * as assistente from './views/assistente.js';
import * as volantino from './views/volantino.js';
import * as weekend from './views/weekend.js';
import * as radar from './views/radar.js';
import * as partenze from './views/partenze.js';
import * as fornitori from './views/fornitori.js';
import * as crm from './views/crm.js';
import * as mezzi from './views/mezzi.js';
import * as sentinella from './views/sentinella.js';
import * as amministrazione from './views/amministrazione.js';
import * as sposta from './views/sposta.js';
import { openSearch } from './cerca.js';
import { globalActions, quickSheet } from './rapide.js';
import { todoCount } from './views/oggi.js';

const ROUTES = { oggi, viaggi, viaggio, clienti, soldi, altro, menu, prenotazioni, pagamenti, contabilita, whatsapp, notifiche, agenda, operativo, documenti, controllo, backup, impostazioni: sistema, centropro: sistema, piantine, assistente, volantino, weekend, radar, partenze, fornitori, crm, mezzi, sentinella, amministrazione, sposta };
/* aspetto: si prova dal menu dell'operatore, resta salvato su questo telefono o computer */
const TEMI = [['viva', 'Livrea viva'], ['livrea', 'Livrea'], ['chiara', 'Chiara'], ['scura', 'Scura'], ['foto', 'Foto']];
const tema = () => document.documentElement.dataset.tema || 'viva';
function setTema(k) {
  if (!TEMI.some(t => t[0] === k)) k = 'viva';
  document.documentElement.dataset.tema = k;
  try { localStorage.setItem('dg-nuovo-tema', k); } catch {}
  const m = document.querySelector('meta[name=theme-color]'); if (m) m.content = k === 'chiara' ? '#ffffff' : '#0B1B3F';
}
setTema(new URLSearchParams(location.search).get('tema') || (() => { try { return localStorage.getItem('dg-nuovo-tema'); } catch { return null; } })() || 'viva');
const NAV = [['oggi', 'Oggi', 'today'], ['viaggi', 'Gite', 'bus'], ['clienti', 'Clienti', 'people'], ['soldi', 'Soldi', 'money'], ['menu', 'Altro', 'grid']];
const app = document.getElementById('app');
let state = 'boot', loginError = '', busy = false;

function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [path, qs] = h.split('?');
  const parts = path.split('/').filter(Boolean);
  const params = Object.fromEntries(new URLSearchParams(qs || ''));
  let route = parts[0] || 'oggi';
  if (route === 'viaggio') params.id = parts[1];
  if (!ROUTES[route]) route = 'oggi';
  return { route, params };
}
/* le pagine aperte dal Menu tengono acceso «Menu» */
const navKey = r => r === 'viaggio' || r === 'sposta' || r === 'prenotazioni' ? 'viaggi' : ['crm', 'radar'].includes(r) ? 'clienti' : ['pagamenti', 'contabilita', 'fornitori'].includes(r) ? 'soldi' : ROUTES[r] && !['oggi', 'viaggi', 'clienti', 'soldi'].includes(r) ? 'menu' : r;

const ctx = {
  route: 'oggi', params: {},
  render(opts = {}) { draw(opts); },
  refresh() { return refresh(false); },
  go(hash, { replace = false } = {}) { if (replace) history.replaceState(null, '', hash); else location.hash = hash; route(); }
};

function loginView() {
  return `<main class="login">
    <div class="login-art" aria-hidden="true">${swoosh('draw')}<img src="img/logo-bianco.png" alt=""></div>
    <form class="login-box" id="loginForm" autocomplete="on">
      <img class="login-logo" src="img/logo-blu.png" alt="DELGROSSO Viaggi">
      <h1>Gestionale</h1>
      <p class="muted">Entra con il tuo nome operatore.</p>
      <label class="field"><span>Nome operatore</span><input name="username" autocomplete="username" autocapitalize="none" required></label>
      <label class="field"><span>Password</span><input name="password" type="password" autocomplete="current-password" required></label>
      ${loginError ? `<p class="err" role="alert">${esc(loginError)}</p>` : ''}
      <button class="btn primary" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Accesso in corso' : 'Entra'}</button>
      <a class="login-alt" href="../index.html">Usa la versione web</a>
    </form>
  </main>`;
}

/* cosa non va, in parole semplici: senza linea, dati vecchi, un pezzo mancante */
function notices() {
  const again = '<button class="link" data-act="reload">Riprova</button>';
  if (S.offline) return `<p class="banner warn-b" role="alert"><span>${S.loadedAt ? `<b>Sei senza collegamento.</b> Vedi i dati salvati ${esc(whenIt(S.loadedAt))}: puoi consultarli, ma non registrare. Riprovo da solo.` : `<b>Collegamento non riuscito.</b> ${esc(S.error)}`} ${again}</span></p>`;
  if (S.error) return `<p class="banner bad" role="alert">${esc(S.error)} ${again}</p>`;
  if (S.partial.length) return `<p class="banner warn-b" role="status"><span>Non sono riuscito ad aggiornare: ${esc(S.partial.join(', '))}. ${again}</span></p>`;
  return '';
}

function shell(inner) {
  const cur = navKey(ctx.route);
  let n = 0; try { n = S.loadedAt ? todoCount() : 0; } catch { n = 0; }
  const link = ([k, l, i]) => `<a href="#/${k}" class="${cur === k ? 'on' : ''}" ${cur === k ? 'aria-current="page"' : ''}>${ic(i)}<span>${l}</span>${k === 'oggi' && n ? `<i class="nav-badge" aria-label="${n} cose da fare">${n > 9 ? '9+' : n}</i>` : ''}</a>`;
  return `<div class="shell">
    <header class="appbar">
      <div class="appbar-in">
        <a class="logo" href="#/oggi" aria-label="DELGROSSO Viaggi, vai a Oggi"><img class="logo-w" src="img/logo-bianco.png" alt="DELGROSSO Viaggi"><img class="logo-b" src="img/logo-blu.png" alt=""></a>
        <nav class="topnav" aria-label="Menu">${NAV.map(link).join('')}</nav>
        <div class="appbar-tools">
          <button class="icon-btn" data-act="cerca" aria-label="Cerca in tutto il gestionale" title="Cerca (tasto /)">${ic('search')}</button>
          <button class="icon-btn" data-act="reload" aria-label="Aggiorna i dati">${ic('refresh', S.loading ? 'spin' : '')}</button>
          <details class="usermenu"><summary aria-label="Menu operatore"><span class="avatar">${esc((myName() || '?').slice(0, 1).toUpperCase())}</span><span class="uname">${esc(myName())}</span></summary>
            <div class="usermenu-box">
              <p class="um-title">Aspetto</p>
              <div class="um-temi">${TEMI.map(([k, l]) => `<button class="${tema() === k ? 'on' : ''}" aria-pressed="${tema() === k}" data-act="tema" data-v="${k}"><i class="sw sw-${k}"></i>${l}</button>`).join('')}</div>
              <button data-act="toWeb">${ic('old')} Versione web</button><button data-act="logout">${ic('out')} Esci</button></div>
          </details>
        </div>
      </div>
    </header>
    <main id="main" tabindex="-1">${notices()}${inner}</main>
    <nav class="tabbar" aria-label="Menu">${NAV.map(link).join('')}</nav>
    <button class="fab" data-act="fab" aria-label="Cosa devi fare? Prenota, incassa, spesa, contanti, gita nuova" title="Cosa devi fare? (tasto N)">${ic('plus')}<span>Nuovo</span></button>
  </div>`;
}

function draw(opts = {}) {
  if (state === 'login') { app.innerHTML = loginView(); return; }
  if (state !== 'ready') { app.innerHTML = '<div class="boot"><img src="img/logo-bianco.png" alt="DELGROSSO Viaggi"><p>Carico il gestionale</p></div>'; return; }
  const view = ROUTES[ctx.route];
  const fe = opts.keepFocus || (document.activeElement && document.activeElement.dataset && document.activeElement.dataset.input ? document.activeElement : null);
  const focus = fe ? { k: fe.dataset.input, dk: fe.dataset.k || '', pos: fe.selectionStart } : null;
  let body;
  /* una pagina che va in errore non lascia lo schermo bianco: si vede il messaggio e il menu resta */
  try { body = !S.loadedAt && !S.error ? '<div class="boot inline"><p>Carico i dati</p></div>' : !S.loadedAt ? '' : view.render(ctx.params, ctx); }
  catch (e) { console.error(e); body = '<section class="card"><h2>Questa pagina non si è aperta</h2><p>I tuoi dati sono al sicuro. Tocca «Riprova»; se succede ancora, usa un’altra voce del menu.</p><div class="todo-acts"><button class="btn primary" data-act="reload">Riprova</button><a class="btn ghost" href="#/oggi">Vai a Oggi</a></div></section>'; }
  app.innerHTML = shell(body);
  document.title = (view.title || 'Gestionale') + ' · DELGROSSO';
  if (focus) { const el = app.querySelector(`[data-input="${focus.k}"]${focus.dk ? `[data-k="${focus.dk}"]` : ''}`); if (el) { el.focus(); try { el.setSelectionRange(focus.pos, focus.pos); } catch {} } }
}

function route() {
  const { route: r, params } = parseHash();
  const changed = r !== ctx.route || params.id !== ctx.params.id;
  ctx.route = r; ctx.params = params;
  closeSheet();
  draw();
  if (changed) window.scrollTo(0, 0);
}

/* se si chiede un aggiornamento mentre ce n'è già uno (es. appena registrato un incasso) se ne fa subito un altro:
   prima andava perso e si vedevano i dati di prima */
let running = null, again = false;
/* aggiornamento automatico: se non è cambiato niente la pagina non si ridisegna (niente scatti) */
const stamp = () => { try { return JSON.stringify([S.trips, S.bookings, S.seats, S.stops, S.cash, S.sent, S.wait, S.back, S.paysToday, S.closesToday, S.fleet, S.scad, S.tripLayouts, S.pp, S.error, S.partial, S.offline]); } catch { return ''; } };
async function refresh(manual, quiet) {
  if (running) { again = true; return running; }
  running = (async () => {
    const before = quiet ? stamp() : ''; let asked = false;
    S.loading = true; if (manual) draw();
    do { again = false; await loadAll(); asked = asked || again; } while (again && !S.offline);
    if (!quiet || asked || S.offline || before !== stamp()) draw();
    if (manual && !S.error && !S.partial.length) toast('Dati aggiornati');
  })();
  try { await running; } finally { running = null; S.loading = false; }
}
/* aggiornamento automatico: mai mentre si scrive, si sceglie o c'è un pannello aperto */
const working = () => { const a = document.activeElement; return !!document.getElementById('sheet') || !!(a && a.closest && a.closest('#app input:not([data-input]), #app textarea, #app select')); };
const auto = max => { if (document.visibilityState === 'visible' && state === 'ready' && !working() && Date.now() - (S.offline ? lastTry : S.loadedAt) > max) { lastTry = Date.now(); if (auth.me) refresh(false, true); else start(); } };
let lastTry = 0;

async function start() {
  auth.onExpired = () => { state = 'login'; loginError = 'Accesso scaduto: entra di nuovo.'; draw(); };
  auth.onLogout = () => { dropCopy(); };
  if (!restore()) { state = 'login'; draw(); return; }
  draw();
  try { await authorize(); } catch (e) {
    if (state === 'login') return;
    /* manca la linea: l'accesso resta valido, si apre la copia salvata e si riprova da soli */
    if (e.net) { S.error = e.message; S.offline = true; lastTry = Date.now(); if (!S.loadedAt) await openCopy(sessionUser()); state = 'ready'; route(); return; }
    logout(); state = 'login'; loginError = ''; draw(); return;
  }
  state = 'ready'; route(); await refresh(false);
}

/* ---- eventi ---- */
document.addEventListener('submit', async e => {
  if (e.target.id !== 'loginForm') return;
  e.preventDefault();
  const f = new FormData(e.target);
  busy = true; loginError = ''; draw();
  try { await login(String(f.get('username') || '').trim(), String(f.get('password') || '')); state = 'ready'; busy = false; route(); await refresh(false); }
  catch (err) { busy = false; loginError = err.message; draw(); }
});
/* toccando un avviso con il gestionale già aperto: si va alla prenotazione */
if ('serviceWorker' in navigator) navigator.serviceWorker.addEventListener('message', e => { const u = e.data && e.data.dgGo; if (u && typeof u === 'string' && u.startsWith(location.origin)) location.href = u; });
/* un'operazione alla volta: il doppio tocco mentre si sta registrando non la fa partire due volte, e un errore si vede sempre */
const GLOBAL = globalActions((what, c) => { if (what === 'gita') { c.go('#/viaggi'); setTimeout(() => viaggi.actions.nuovoViaggio(null, c), 60); } });
const doing = new Set();
async function act1(a, act, fn, e) {
  const k = act + '|' + (a.dataset.id || '') + '|' + (a.dataset.v || '');
  if (doing.has(k)) return;
  try { const r = fn(a, ctx, e); if (r && typeof r.then === 'function') { doing.add(k); await r; } }
  catch (err) { console.error(err); toast(err && err.message && err.message.length < 160 ? err.message : 'Operazione non riuscita: riprova.', true); }
  finally { doing.delete(k); }
}
document.addEventListener('click', e => {
  /* link WhatsApp: si apre normalmente, la pagina registra che il messaggio è stato aperto */
  const lg = e.target.closest('a[data-log]');
  if (lg) { const f = ROUTES[ctx.route].log; if (f) f(lg, ctx); return; }
  const a = e.target.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act;
  if (act === 'closeSheet') { closeSheet(); return; }
  if (act === 'reload') { if (auth.me) refresh(true); else start(); return; }
  if (act === 'cerca') { openSearch(); return; }
  if (act === 'tema') { setTema(a.dataset.v); draw(); toast('Aspetto: ' + a.textContent.trim()); return; }
  if (act === 'logout') { logout(); state = 'login'; loginError = ''; draw(); return; }
  if (act === 'toWeb') { toWeb(); return; }
  const fn = (ROUTES[ctx.route].actions && ROUTES[ctx.route].actions[act]) || GLOBAL[act];
  if (fn) { e.preventDefault(); act1(a, act, fn, e); }
});
document.addEventListener('input', e => {
  const el = e.target.closest('[data-input]'); if (!el) return;
  const fn = ROUTES[ctx.route].inputs && ROUTES[ctx.route].inputs[el.dataset.input];
  if (fn) fn(el, ctx, e);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') { closeSheet(); return; }
  /* «/» o Ctrl+K: cerca, se non si sta già scrivendo */
  const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable]');
  if (state === 'ready' && ((e.key === '/' && !typing) || ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k'))) { e.preventDefault(); openSearch(); return; }
  /* sul computer: «n» apre il tasto «+», i numeri da 1 a 5 le sezioni */
  if (state === 'ready' && !typing && !e.ctrlKey && !e.metaKey && !e.altKey && !document.getElementById('sheet')) {
    if (e.key === 'n' || e.key === 'N') { e.preventDefault(); quickSheet(); return; }
    const k = Number(e.key); if (k >= 1 && k <= NAV.length) { e.preventDefault(); ctx.go('#/' + NAV[k - 1][0]); }
  }
});
window.addEventListener('hashchange', () => { if (state === 'ready') route(); });
document.addEventListener('visibilitychange', () => auto(60000));
window.addEventListener('online', () => { if (S.offline) auto(0); });
setInterval(() => auto(S.offline ? 20000 : 120000), 10000);

start();
