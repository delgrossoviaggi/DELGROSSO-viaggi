/* Avvio del nuovo gestionale DELGROSSO: accesso, menu, indirizzi delle pagine, aggiornamento dati. */
import { restore, authorize, login, logout, auth } from './api.js';
import { S, loadAll, myName } from './data.js';
import { esc } from './util.js';
import { ic, toast, closeSheet } from './ui.js';
import * as oggi from './views/oggi.js';
import * as viaggi from './views/viaggi.js';
import * as viaggio from './views/viaggio.js';
import * as soon from './views/prossimamente.js';

const ROUTES = { oggi, viaggi, viaggio, clienti: soon, soldi: soon, altro: soon };
const NAV = [['oggi', 'Oggi', 'today'], ['viaggi', 'Viaggi', 'bus'], ['clienti', 'Clienti', 'people'], ['soldi', 'Soldi', 'money'], ['altro', 'Altro', 'grid']];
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
const navKey = r => (r === 'viaggio' ? 'viaggi' : r);

const ctx = {
  route: 'oggi', params: {},
  render(opts = {}) { draw(opts); },
  go(hash, { replace = false } = {}) { if (replace) history.replaceState(null, '', hash); else location.hash = hash; route(); }
};

function loginView() {
  return `<main class="login">
    <form class="login-box" id="loginForm" autocomplete="on">
      <div class="brand big"><span class="mark">DG</span><span><b>DELGROSSO</b><small>Gestionale</small></span></div>
      <h1>Entra</h1>
      <label class="field"><span>Nome operatore</span><input name="username" autocomplete="username" autocapitalize="none" required></label>
      <label class="field"><span>Password</span><input name="password" type="password" autocomplete="current-password" required></label>
      ${loginError ? `<p class="err" role="alert">${esc(loginError)}</p>` : ''}
      <button class="btn primary" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Accesso…' : 'Entra'}</button>
      <p class="muted small">Stesso nome e password del gestionale di sempre.</p>
    </form>
  </main>`;
}

function shell(inner) {
  const cur = navKey(ctx.route);
  const link = ([k, l, i]) => `<a href="#/${k}" class="${cur === k ? 'on' : ''}" ${cur === k ? 'aria-current="page"' : ''}>${ic(i)}<span>${l}</span></a>`;
  return `<div class="shell">
    <aside class="side" aria-label="Menu">
      <div class="brand"><span class="mark">DG</span><span><b>DELGROSSO</b><small>Gestionale</small></span></div>
      <nav class="side-nav">${NAV.map(link).join('')}</nav>
      <div class="side-foot">
        <span class="who">${ic('people')} ${esc(myName())}</span>
        <button class="link" data-act="reload">${ic('refresh')} Aggiorna</button>
        <a class="link" href="../semplice/index.html">${ic('old')} Gestionale attuale</a>
        <button class="link" data-act="logout">${ic('out')} Esci</button>
      </div>
    </aside>
    <header class="topbar"><div class="brand"><span class="mark">DG</span><b>DELGROSSO</b></div><button class="icon-btn" data-act="reload" aria-label="Aggiorna">${ic('refresh', S.loading ? 'spin' : '')}</button></header>
    <main id="main" tabindex="-1">${S.error ? `<p class="banner bad" role="alert">${esc(S.error)} <button class="link" data-act="reload">Riprova</button></p>` : ''}${inner}</main>
    <nav class="tabbar" aria-label="Menu">${NAV.map(link).join('')}</nav>
  </div>`;
}

function draw(opts = {}) {
  if (state === 'login') { app.innerHTML = loginView(); return; }
  if (state !== 'ready') { app.innerHTML = '<div class="boot"><span class="mark">DG</span><p>Carico il gestionale…</p></div>'; return; }
  const view = ROUTES[ctx.route];
  const fe = opts.keepFocus || (document.activeElement && document.activeElement.dataset && document.activeElement.dataset.input ? document.activeElement : null);
  const focus = fe ? { k: fe.dataset.input, pos: fe.selectionStart } : null;
  const body = !S.loadedAt && S.loading ? '<div class="boot inline"><p>Carico i dati…</p></div>' : view.render(ctx.params, ctx);
  app.innerHTML = shell(body);
  document.title = (view.title || 'Gestionale') + ' · DELGROSSO';
  if (focus) { const el = app.querySelector(`[data-input="${focus.k}"]`); if (el) { el.focus(); try { el.setSelectionRange(focus.pos, focus.pos); } catch {} } }
}

function route() {
  const { route: r, params } = parseHash();
  const changed = r !== ctx.route || params.id !== ctx.params.id;
  ctx.route = r; ctx.params = params;
  closeSheet();
  draw();
  if (changed) window.scrollTo(0, 0);
}

async function refresh(manual) {
  if (S.loading) return;
  S.loading = true; if (manual) draw();
  await loadAll();
  draw();
  if (manual && !S.error) toast('Dati aggiornati');
}

async function start() {
  auth.onExpired = () => { state = 'login'; loginError = 'Accesso scaduto: entra di nuovo.'; draw(); };
  if (!restore()) { state = 'login'; draw(); return; }
  draw();
  try { await authorize(); } catch (e) { logout(); state = 'login'; loginError = /connessione/i.test(e.message) ? e.message : ''; draw(); return; }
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
document.addEventListener('click', e => {
  const a = e.target.closest('[data-act]'); if (!a) return;
  const act = a.dataset.act;
  if (act === 'closeSheet') { closeSheet(); return; }
  if (act === 'reload') { refresh(true); return; }
  if (act === 'logout') { logout(); state = 'login'; loginError = ''; draw(); return; }
  const fn = ROUTES[ctx.route].actions && ROUTES[ctx.route].actions[act];
  if (fn) { e.preventDefault(); fn(a, ctx, e); }
});
document.addEventListener('input', e => {
  const el = e.target.closest('[data-input]'); if (!el) return;
  const fn = ROUTES[ctx.route].inputs && ROUTES[ctx.route].inputs[el.dataset.input];
  if (fn) fn(el, ctx, e);
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
window.addEventListener('hashchange', () => { if (state === 'ready') route(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && state === 'ready' && Date.now() - S.loadedAt > 60000) refresh(false); });
setInterval(() => { if (document.visibilityState === 'visible' && state === 'ready' && !document.getElementById('sheet') && Date.now() - S.loadedAt > 120000) refresh(false); }, 30000);

start();
