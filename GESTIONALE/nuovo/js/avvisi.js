/* AVVISI SUL TELEFONO: appena qualcuno prenota dal sito arriva una notifica, anche con il gestionale chiuso.
   Il telefono si iscrive una volta (Impostazioni o Oggi). Su iPhone funziona solo dall'icona sulla schermata Home.
   Il servizio (push-sw.js) mostra solo gli avvisi: non salva pagine, il gestionale si carica sempre dalla rete. */
import { fn } from './api.js';
import { toast } from './ui.js';

const ua = () => navigator.userAgent || '';
export const isIOS = () => /iP(hone|ad|od)/.test(ua()) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
/* su iPhone gli avvisi esistono solo nell'app aperta dall'icona della schermata Home */
export const supported = () => 'serviceWorker' in navigator && !!window.PushManager && !!window.Notification && (!isIOS() || standalone());
const platform = () => isIOS() ? 'iPhone' : /Android/i.test(ua()) ? 'Android' : 'Computer';
const unb64u = s => { const p = String(s).replace(/-/g, '+').replace(/_/g, '/'), b = atob(p + '==='.slice((p.length + 3) % 4)); return Uint8Array.from(b, c => c.charCodeAt(0)); };
const same = (buf, key) => { if (!buf) return false; const a = new Uint8Array(buf), b = unb64u(key); return a.length === b.length && a.every((x, i) => x === b[i]); };

export const A = { state: null, busy: false, msg: '' };
async function registration() { return navigator.serviceWorker.getRegistration('./'); }
export async function currentSub() {
  if (!supported()) return null;
  try { const reg = await registration(); return reg ? await reg.pushManager.getSubscription() : null; } catch { return null; }
}
/* come stanno gli avvisi su questo telefono: 'nonsupportato' | 'home' (iPhone: serve l'icona) | 'bloccati' | 'spenti' | 'attivi' */
export async function checkState() {
  if (!supported()) A.state = isIOS() && !standalone() ? 'home' : 'nonsupportato';
  else if (Notification.permission === 'denied') A.state = 'bloccati';
  else {
    const sub = Notification.permission === 'granted' ? await currentSub() : null;
    let on = false;
    if (sub) { try { const r = await fn('dg108-avvisi', { action: 'stato', endpoint: sub.endpoint }); on = !!(r && r.attivo); } catch { on = true; } }
    A.state = on ? 'attivi' : 'spenti';
  }
  return A.state;
}
/* da chiamare dentro il tocco del pulsante: il permesso va chiesto subito */
export function askAndEnable() {
  if (!supported()) return Promise.reject(new Error(isIOS() ? 'Su iPhone apri il gestionale dall’icona sulla schermata Home.' : 'Questo browser non riceve avvisi.'));
  const perm = Notification.permission === 'granted' ? Promise.resolve('granted') : Notification.requestPermission();
  return perm.then(p => {
    if (p !== 'granted') { A.state = p === 'denied' ? 'bloccati' : 'spenti'; throw new Error(p === 'denied' ? 'Gli avvisi sono bloccati nelle impostazioni del telefono.' : 'Non hai dato il permesso agli avvisi.'); }
    return enable();
  });
}
async function enable() {
  const reg = await navigator.serviceWorker.register('push-sw.js', { scope: './' });
  await navigator.serviceWorker.ready;
  const k = await fn('dg108-avvisi', { action: 'chiave' });
  if (!k || !k.publicKey) throw new Error('Avvisi non disponibili: riprova tra poco.');
  let sub = await reg.pushManager.getSubscription();
  if (sub && !same(sub.options && sub.options.applicationServerKey, k.publicKey)) { try { await sub.unsubscribe(); } catch {} sub = null; }
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: unb64u(k.publicKey) });
  await fn('dg108-avvisi', { action: 'iscrivi', subscription: sub.toJSON(), platform: platform() });
  A.state = 'attivi';
}
export async function disable() {
  const sub = await currentSub();
  if (sub) { try { await fn('dg108-avvisi', { action: 'togli', endpoint: sub.endpoint }); } finally { try { await sub.unsubscribe(); } catch {} } }
  A.state = 'spenti';
}
export async function test() {
  const sub = await currentSub(); if (!sub) throw new Error('Prima attiva gli avvisi su questo telefono.');
  const r = await fn('dg108-avvisi', { action: 'prova', endpoint: sub.endpoint });
  if (!r || !r.success) throw new Error((r && r.error) || 'L’avviso di prova non è partito.');
}

/* pulsanti, uguali in Oggi e in Impostazioni */
const NO = 'dg-nuovo-avvisi-no';
export const dismissed = () => { try { return localStorage.getItem(NO) === '1'; } catch { return false; } };
export function ensureChecked(ctx) { if (A.state === null && !A.checking) { A.checking = true; checkState().catch(() => { A.state = 'spenti'; }).finally(() => { A.checking = false; ctx.render(); }); } }
export const avvisiActions = {
  avOn(el, ctx) {
    A.busy = true; A.msg = ''; el.disabled = true; el.textContent = 'Attivo…';
    askAndEnable().then(() => { toast('Avvisi attivi su questo telefono.'); return test().catch(() => {}); })
      .catch(e => { A.msg = e.message; toast(e.message, true); })
      .finally(() => { A.busy = false; ctx.render(); });
  },
  avOff(el, ctx) { el.disabled = true; disable().then(() => toast('Avvisi spenti su questo telefono.')).catch(e => toast(e.message, true)).finally(() => ctx.render()); },
  avTest(el) { el.disabled = true; test().then(() => toast('Avviso di prova mandato: arriva tra pochi secondi.')).catch(e => toast(e.message, true)).finally(() => { el.disabled = false; }); },
  avNo(el, ctx) { try { localStorage.setItem(NO, '1'); } catch {} ctx.render(); }
};
/* riquadro con lo stato e i pulsanti */
export function avvisiCard(ic, esc) {
  const s = A.state;
  const body = s === null ? '<p class="muted">Controllo…</p>'
    : s === 'attivi' ? `<p class="av-on">${ic('check')} Attivi su questo telefono: a ogni prenotazione dal sito ti arriva una notifica, anche con il gestionale chiuso.</p>
      <div class="row2"><button class="btn ghost" data-act="avTest">Avviso di prova</button><button class="btn ghost" data-act="avOff">Spegni</button></div>`
    : s === 'spenti' ? `<p>Ti arriva una notifica appena qualcuno prenota dal sito, anche con il gestionale chiuso. Toccando la notifica si apre la prenotazione.</p>
      <button class="btn primary" data-act="avOn" ${A.busy ? 'disabled' : ''}>${ic('alert')} Attiva gli avvisi su questo telefono</button>`
    : s === 'home' ? `<p>Su iPhone gli avvisi arrivano solo dall’icona del gestionale sulla schermata Home.</p><ol class="av-steps"><li>In Safari tocca Condividi, poi «Aggiungi alla schermata Home».</li><li>Apri DELGROSSO dall’icona e accedi.</li><li>Torna qui e tocca «Attiva gli avvisi».</li></ol>`
    : s === 'bloccati' ? `<p>Gli avvisi sono bloccati per il gestionale.</p><p class="muted small">iPhone: Impostazioni, Notifiche, DELGROSSO, «Consenti notifiche». Android: tieni premuta l’icona, Info app, Notifiche. Poi torna qui.</p>`
    : '<p>Questo browser non riceve avvisi. Attivali dal telefono: Chrome su Android, o l’icona sulla schermata Home su iPhone.</p>';
  return `<section class="card" id="avvisi"><h3>Avvisi sul telefono</h3>${body}${A.msg && s !== 'attivi' ? `<p class="err">${esc(A.msg)}</p>` : ''}</section>`;
}
