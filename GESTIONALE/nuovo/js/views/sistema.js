/* IMPOSTAZIONI e CENTRO PRO, come nella versione web.
   Impostazioni: chi è entrato, collegamento al database, aggiornamento dati, aspetto, telefono.
   Centro Pro: i numeri dell'attività in una pagina sola (partenze, incassi, redditività per gita, clienti migliori, bus). */
import { S, tripName, tripGroups, groupStats, myName } from '../data.js';
import { auth, rpc } from '../api.js';
import { esc, eur, num, r2, today, addDays, dateShort, titleCase, plural, whenIt } from '../util.js';
import { ic, sheet, closeSheet, toast } from '../ui.js';
import { ACC, loadAcc } from '../conti.js';
import { fleetName, scadState } from './altro.js';
import { avvisiCard, avvisiActions, ensureChecked } from '../avvisi.js';

const VERSION = 'Gestionale nuovo · 4 dicembre 2026, sera';
const P = { ping: '', busy: false };
/* diagnostica di questo telefono o computer (come «Diagnostica» della versione web) */
const DG = { info: null };
async function diag(ctx) {
  if (DG.info) return; DG.info = { busy: true };
  const i = { online: navigator.onLine, app: !!(window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true, keys: 0, caches: 0, used: 0, sw: 0 };
  try { i.keys = Object.keys(localStorage).filter(k => k !== 'dg-nuovo-session').length; } catch {}
  try { if (window.caches) i.caches = (await caches.keys()).length; } catch {}
  try { if (navigator.storage && navigator.storage.estimate) i.used = (await navigator.storage.estimate()).usage || 0; } catch {}
  try { if (navigator.serviceWorker) i.sw = (await navigator.serviceWorker.getRegistrations()).length; } catch {}
  DG.info = i; ctx.render();
}
const mb = n => n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
function diagCard(ctx) {
  diag(ctx); const i = DG.info || {};
  return `<section class="card"><h3>Questo telefono o computer</h3>${i.busy ? '<p class="muted">Controllo…</p>' : `<dl class="kv"><dt>Internet</dt><dd>${i.online ? 'collegato' : '<b class="neg">non collegato</b>'}</dd><dt>Aperto come app</dt><dd>${i.app ? 'sì' : 'no, dal browser'}</dd><dt>Dati salvati qui</dt><dd>${i.used ? mb(i.used) : '—'}${i.keys ? ', ' + plural(i.keys, 'preferenza', 'preferenze') : ''}${i.caches ? ', ' + plural(i.caches, 'copia di pagine', 'copie di pagine') : ''}</dd><dt>Browser</dt><dd>${esc(/iPhone|iPad/.test(navigator.userAgent) ? 'iPhone o iPad' : /Android/.test(navigator.userAgent) ? 'Android' : /Mac/.test(navigator.userAgent) ? 'Mac' : /Windows/.test(navigator.userAgent) ? 'Windows' : 'altro')}, ${esc(/Edg\//.test(navigator.userAgent) ? 'Edge' : /CriOS|Chrome/.test(navigator.userAgent) ? 'Chrome' : /Safari/.test(navigator.userAgent) ? 'Safari' : /Firefox/.test(navigator.userAgent) ? 'Firefox' : 'altro')}</dd></dl>`}
    <button class="btn ghost" data-act="sClean">${ic('refresh')} Pulisci i dati salvati qui</button>
    <p class="muted small">Se qualcosa si vede male o non si aggiorna: toglie preferenze e pagine salvate su questo telefono o computer e ricarica. Resti dentro, i dati del gestionale non si toccano.</p></section>`;
}
const isRef = p => /rimbors/i.test(String(p.tipo || ''));
const val = p => isRef(p) ? -Math.abs(num(p.importo)) : Math.abs(num(p.importo));
const auto = e => /^(automatico|migrazione)/i.test(String(e.origine || '')) || !!e.pagamento_id;

function impostazioni(ctx) {
  const me = auth.me || {};
  ensureChecked(ctx);
  return `<div class="page sistema">
    <a class="back-menu" href="#/menu">${ic('back')} Menu</a>
    <header class="page-head"><div><h1>Impostazioni</h1><p>Accesso, collegamento ai dati, aspetto e telefono</p></div></header>
    <div class="set-grid">
      <section class="card"><h3>Chi è entrato</h3><dl class="kv"><dt>Operatore</dt><dd>${esc(titleCase(me.nome || me.username || ''))}</dd><dt>Nome di accesso</dt><dd>${esc(me.username || '')}</dd><dt>Ruolo</dt><dd>${esc(me.ruolo || 'operatore')}</dd><dt>Operatori attivi</dt><dd>${esc(auth.operators.map(o => titleCase(o.nome || o.username)).join(', '))}</dd></dl>
        <button class="btn ghost" data-act="logout">${ic('out')} Esci da questo telefono o computer</button></section>
      <section class="card"><h3>Collegamento ai dati</h3><dl class="kv"><dt>Database</dt><dd>DELGROSSO (Supabase)</dd><dt>Dati aggiornati</dt><dd>${S.loadedAt ? esc(whenIt(new Date(S.loadedAt).toISOString())) : '—'}</dd><dt>Prova</dt><dd id="pingOut">${esc(P.ping || 'non ancora fatta')}</dd></dl>
        <div class="row2"><button class="btn ghost" data-act="sPing" ${P.busy ? 'disabled' : ''}>${ic('check')} Prova il collegamento</button><button class="btn ghost" data-act="reload">${ic('refresh')} Aggiorna tutti i dati</button></div>
        <p class="muted small">I dati si aggiornano da soli ogni due minuti mentre il gestionale è aperto.</p></section>
      <section class="card"><h3>Aspetto</h3><p class="muted">Si cambia anche dal menu con l’iniziale, in alto a destra. Resta salvato su questo telefono o computer.</p>
        <div class="um-temi">${[['viva', 'Livrea viva'], ['livrea', 'Livrea'], ['chiara', 'Chiara'], ['scura', 'Scura'], ['foto', 'Foto']].map(([k, l]) => `<button class="${(document.documentElement.dataset.tema || 'viva') === k ? 'on' : ''}" data-act="tema" data-v="${k}"><i class="sw sw-${k}"></i>${l}</button>`).join('')}</div></section>
      ${avvisiCard(ic, esc)}
      ${diagCard(ctx)}
      <section class="card"><h3>Sul telefono come un’app</h3><p>iPhone: apri il gestionale in Safari, tocca Condividi e poi «Aggiungi alla schermata Home».</p><p>Android: apri il gestionale in Chrome, menu con i tre puntini, «Installa app» o «Aggiungi a schermata Home».</p>
        <p class="muted small">Se avevi già l’icona del gestionale di prima, cancellala e aggiungi questa.</p></section>
      <section class="card"><h3>Altro</h3><p><a class="link" href="../../admin.html">Admin del sito</a>: foto della home, flotta del sito, news ed eventi.</p><p class="muted small">${esc(VERSION)}</p></section>
    </div>
  </div>`;
}

function centroPro(ctx) {
  if (!ACC.data && !ACC.loading) loadAcc(ctx);
  const t0 = today(), fut = tripGroups(S.trips.filter(t => t.data_partenza >= t0)), st = fut.reduce((a, g) => { const s = groupStats(g.buses); return { pax: a.pax + s.pax, cap: a.cap + s.cap, res: a.res + s.res }; }, { pax: 0, cap: 0, res: 0 });
  const A = ACC.data, mese = t0.slice(0, 7);
  const kpi = (l, v, s = '') => `<div class="ct-stat"><small>${esc(l)}</small><b>${v}</b>${s ? `<span>${esc(s)}</span>` : ''}</div>`;
  let incMese = '—', trips = '<p class="muted">Carico…</p>', top = '<p class="muted">Carico…</p>';
  if (A) {
    const day = p => String(p.data_pagamento || p.created_at || '').slice(0, 10);
    incMese = eur(r2(A.pays.filter(p => day(p).startsWith(mese)).reduce((a, p) => a + val(p), 0)));
    const tOf = id => A.trips.find(t => t.id === id), by = new Map();
    for (const p of A.pays) { const t = tOf(p.viaggio_id); if (!t) continue; const k = t.bis_parent_id || t.id; const x = by.get(k) || { e: 0, u: 0 }; x.e += val(p); by.set(k, x); }
    for (const e of A.eco.filter(e => !auto(e) && /uscita/i.test(e.tipo) && e.viaggio_id)) { const t = tOf(e.viaggio_id); if (!t) continue; const k = t.bis_parent_id || t.id; const x = by.get(k) || { e: 0, u: 0 }; x.u += Math.abs(num(e.importo)); by.set(k, x); }
    const list = [...by].map(([k, v]) => ({ t: tOf(k), e: r2(v.e), u: r2(v.u), r: r2(v.e - v.u) })).filter(x => x.t && x.t.data_partenza >= addDays(t0, -120)).sort((a, b) => String(b.t.data_partenza).localeCompare(String(a.t.data_partenza))).slice(0, 15);
    trips = list.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Gita</th><th>Incassi</th><th>Spese</th><th>Risultato</th></tr></thead><tbody>${list.map(x => `<tr><td><a href="#/viaggio/${x.t.id}?tab=conti"><b>${esc(titleCase(x.t.titolo || x.t.destinazione || 'Gita'))}</b></a><small>${esc(dateShort(x.t.data_partenza))}</small></td><td>${eur(x.e)}</td><td>${eur(x.u)}</td><td class="${x.r < 0 ? 'due' : ''}"><b>${eur(x.r)}</b></td></tr>`).join('')}</tbody></table></div><p class="muted small">Spese segnate nei Conti di ogni gita. Il dettaglio di tutto l’anno è in Soldi, Contabilità.</p>` : '<p class="muted">Nessun dato.</p>';
    const cli = new Map(); for (const p of A.pays.filter(p => !isRef(p))) { const k = titleCase(p.cliente || ''); if (!k) continue; const x = cli.get(k) || { n: 0, s: 0, trips: new Set() }; x.s += Math.abs(num(p.importo)); x.trips.add(p.viaggio_id); cli.set(k, x); }
    const best = [...cli].map(([k, v]) => ({ k, s: r2(v.s), g: v.trips.size })).sort((a, b) => b.s - a.s).slice(0, 10);
    top = best.length ? `<ol class="top-list">${best.map(x => `<li><a href="#/clienti"><b>${esc(x.k)}</b><small>${plural(x.g, 'gita', 'gite')}</small></a><span>${eur(x.s)}</span></li>`).join('')}</ol>` : '<p class="muted">Nessun dato.</p>';
  }
  const fleet = S.fleet.map(f => { const xs = S.scad.filter(x => x.flotta_id === f.id).sort((a, b) => a.data.localeCompare(b.data)), n = xs[0]; return `<li><a href="#/altro?tab=bus"><span><b>${esc(fleetName(f))}</b><small>${f.posti ? f.posti + ' posti' : ''}${f.targa ? ', ' + esc(f.targa) : ''}</small></span>${n ? `<span class="chip ${scadState(n).k}">${esc(n.tipo)}: ${esc(scadState(n).t)}</span>` : '<span class="chip">nessuna scadenza</span>'}${ic('next')}</a></li>`; }).join('');
  return `<div class="page centropro">
    <a class="back-menu" href="#/menu">${ic('back')} Menu</a>
    <header class="page-head"><div><h1>Centro Pro</h1><p>L’attività in una pagina: partenze, incassi, redditività, clienti e bus</p></div></header>
    <section class="ct-stats">${kpi('Partenze in programma', String(fut.length))}${kpi('Posti venduti', st.pax + '/' + st.cap, st.cap ? Math.round(st.pax / st.cap * 100) + '% pieni' : '')}${kpi('Da incassare', eur(st.res), 'sulle partenze in programma')}${kpi('Incassato questo mese', incMese)}${kpi('Prenotazioni attive', String(S.bookings.length))}${kpi('Operatore', esc(myName() || '—'))}</section>
    <div class="pro-grid">
      <section class="card"><h3>Redditività delle ultime gite</h3>${trips}</section>
      <section class="card"><h3>Clienti che hanno speso di più</h3>${top}</section>
      <section class="card op-card"><header><h3>Bus</h3><a class="link" href="#/altro?tab=bus">Gestione flotta</a></header><ul class="op-list">${fleet || '<li>Nessun bus</li>'}</ul></section>
      <section class="card op-card"><header><h3>Da controllare</h3><a class="link" href="#/controllo">Controllo</a></header><ul class="op-list">
        <li><a href="#/prenotazioni?f=scaduti"><span><b>Senza acconto da più di 2 giorni</b></span>${ic('next')}</a></li>
        <li><a href="#/agenda?p=scaduti"><span><b>Attività e scadenze scadute</b></span>${ic('next')}</a></li>
        <li><a href="#/notifiche?f=nuove"><span><b>Notifiche da leggere</b></span>${ic('next')}</a></li></ul></section>
    </div>
  </div>`;
}

export function render(params, ctx) { return ctx.route === 'centropro' ? centroPro(ctx) : impostazioni(ctx); }
export const title = 'Sistema';
export const actions = {
  ...avvisiActions,
  sClean() {
    sheet(`<p>Tolgo da questo telefono o computer le preferenze (aspetto, gruppi del menu aperti, posti preferiti) e le pagine salvate, poi ricarico. Resti dentro con il tuo accesso; prenotazioni, soldi e clienti non si toccano.</p>
      <button class="btn primary" data-act="sCleanOk">Pulisci e ricarica</button>`, { title: 'Pulisci i dati salvati' });
  },
  async sCleanOk(el) {
    el.disabled = true;
    try { for (const k of Object.keys(localStorage)) if (k !== 'dg-nuovo-session') localStorage.removeItem(k); } catch {}
    try { if (window.caches) for (const k of await caches.keys()) await caches.delete(k); } catch {}
    closeSheet(); toast('Pulito, ricarico…');
    setTimeout(() => location.reload(), 500);
  },
  async sPing(el, ctx) {
    P.busy = true; P.ping = 'provo…'; ctx.render();
    const t = performance.now();
    try { const ok = await rpc('is_gestionale_admin', {}); P.ping = ok === true ? `collegato, risposta in ${Math.round(performance.now() - t)} ms` : 'collegato, ma l’accesso non è da operatore'; }
    catch (e) { P.ping = 'non raggiungibile: ' + e.message; }
    P.busy = false; ctx.render();
  }
};
