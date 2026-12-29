/* AVVISI SUL TELEFONO, anche a gestionale chiuso. Si usa lo stesso servizio del gestionale vecchio (funzione dg108-avvisi): qui il telefono si iscrive, si spegne e sceglie che cosa ricevere.
   Chi e quando avvisare lo decide il server; push-sw.js mostra la notifica e apre la pagina giusta. */
import { linea } from './scrivi.js';
export const VECCHIO = '/GESTIONALE/nuovo/';
const ua = () => navigator.userAgent || '', chiama = d => linea().funzione('dg108-avvisi', d).then(r => { if (!r?.success) throw new Error(r?.error || 'Gli avvisi adesso non rispondono: riprova tra poco.'); return r; });
export const iphone = () => /iP(hone|ad|od)/.test(ua()) || navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1, daIcona = () => !!globalThis.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;
/* su iPhone gli avvisi esistono solo nell'app aperta dall'icona sulla schermata Home */
export const sipuo = () => 'serviceWorker' in navigator && !!globalThis.PushManager && !!globalThis.Notification && (!iphone() || daIcona());
export const tipo = () => iphone() ? 'iPhone' : /Android/i.test(ua()) ? 'Android' : 'Computer';
const byte = s => { const p = String(s).replace(/-/g, '+').replace(/_/g, '/'); return Uint8Array.from(atob(p + '==='.slice((p.length + 3) % 4)), c => c.charCodeAt(0)); }, stessa = (b, k) => { if (!b) return false; const x = new Uint8Array(b), y = byte(k); return x.length === y.length && x.every((v, i) => v === y[i]); };
const iscrizione = async dove => { const r = await navigator.serviceWorker.getRegistration(dove); return r && new URL(r.scope).pathname === dove ? r.pushManager.getSubscription() : null; };
export const QUI = '/gestionale-zero/', mia = () => iscrizione(QUI), vecchia = () => iscrizione(VECCHIO).catch(() => null);

/* 'no' questo browser non li riceve | 'icona' iPhone senza icona | 'bloccati' | 'spenti' | 'accesi' */
export async function stato(chi = chiama) {
  if (!sipuo()) return { k: iphone() && !daIcona() ? 'icona' : 'no' }; if (Notification.permission === 'denied') return { k: 'bloccati' };
  const s = Notification.permission === 'granted' ? await mia() : null; if (!s) return { k: 'spenti', vecchio: !!await vecchia() };
  const r = await chi({ action: 'stato', endpoint: s.endpoint }); return { k: r.attivo ? 'accesi' : 'spenti', filtro: r.filtro === 'mie' ? 'mie' : 'tutte', sera: r.riepilogo !== false, telefoni: r.telefoni || [] };
}
/* va chiamata dentro il tocco: il telefono fa la domanda solo in quel momento */
export function accendi(chi = chiama) {
  const p = Notification.permission === 'granted' ? Promise.resolve('granted') : Notification.requestPermission();
  return p.then(async p => {
    if (p !== 'granted') throw new Error(p === 'denied' ? 'Gli avvisi sono bloccati nelle impostazioni del telefono.' : 'Non hai dato il permesso agli avvisi.');
    const reg = await navigator.serviceWorker.register(QUI + 'push-sw.js', { scope: QUI }); await navigator.serviceWorker.ready; const { publicKey } = await chi({ action: 'chiave' }); if (!publicKey) throw new Error('Gli avvisi adesso non rispondono: riprova tra poco.');
    let s = await reg.pushManager.getSubscription(); if (s && !stessa(s.options?.applicationServerKey, publicKey)) { await s.unsubscribe().catch(() => 0); s = null; }
    s ||= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: byte(publicKey) }); await chi({ action: 'iscrivi', subscription: s.toJSON(), platform: tipo() });
    /* lo stesso telefono era iscritto dal vecchio: si tengono le sue scelte e di là si spegne, o arriverebbe tutto due volte. Solo dopo che il nuovo è acceso */
    const v = await vecchia(); if (!v) return ''; try { const era = await chi({ action: 'stato', endpoint: v.endpoint }); if (era.attivo) await chi({ action: 'impostazioni', endpoint: s.endpoint, filtro: era.filtro === 'mie' ? 'mie' : 'tutte', riepilogo: era.riepilogo !== false }); await chi({ action: 'togli', endpoint: v.endpoint }); await v.unsubscribe().catch(() => 0); return ''; }
    catch { return 'Potrebbero arrivarti doppi: spegnili dal gestionale vecchio'; }
  });
}
export async function spegni(chi = chiama) { const s = await mia(); if (!s) return; await chi({ action: 'togli', endpoint: s.endpoint }); await s.unsubscribe().catch(() => 0); }
const conMia = async (chi, d) => { const s = await mia(); if (!s) throw new Error('Prima accendi gli avvisi su questo telefono.'); return chi({ ...d, endpoint: s.endpoint }); };
export const scegli = (d, chi = chiama) => conMia(chi, { action: 'impostazioni', ...d }), prova = (chi = chiama) => conMia(chi, { action: 'prova' }), seraOra = (chi = chiama) => conMia(chi, { action: 'sera' });

/* dove porta un avviso toccato: «apri-prenotazione-ID» e simili. Restituisce che cosa aprire, o null se non c'è */
export function meta(s, k) {
  const [, che, id] = /^apri-(prenotazione|gita|preventivo)-([0-9a-z-]+)$/i.exec(k) || []; if (!che) return { vai: k };
  if (che === 'preventivo') return s.preventivi.some(q => q.id === id) ? { az: 'preventivo', id } : null; if (che === 'prenotazione') return s.prenotazioni.some(p => p.id === id) ? { az: 'passeggero', id } : null;
  const g = s.gite.find(g => g.id === id || g.bus.some(b => b.id === id)); return g ? { az: 'gita', id: g.id } : null;
}

/* ---------- riquadro in Impostazioni ---------- */
export function telefono({ A, bott, esc }) {
  let x = null, legge = false, occupato = false;
  const dentro = () => {
    if (!x) return '<p class="nota">Controllo questo telefono…</p>'; if (x.errore) return `<p class="no">${esc(x.errore)}</p><div class="fila">${bott('avRiprova', 'Riprova')}</div>`;
    if (x.k === 'no') return '<p class="nota">Questo browser non riceve avvisi. Aprilo con Chrome su Android, o dall’icona sulla schermata Home su iPhone.</p>';
    if (x.k === 'icona') return '<p>Su iPhone gli avvisi arrivano solo dall’icona di questo gestionale.</p><ol style="padding-left:22px;margin:8px 0;line-height:1.5"><li>In Safari tocca Condividi, poi «Aggiungi alla schermata Home».</li><li>Apri DELGROSSO dalla nuova icona ed entra.</li><li>Torna in Impostazioni e accendi gli avvisi.</li></ol><p class="nota">L’icona che hai già apre il gestionale vecchio: ne serve una nuova.</p>';
    if (x.k === 'bloccati') return '<p>Gli avvisi sono bloccati su questo telefono.</p><p class="nota">iPhone: Impostazioni, Notifiche, DELGROSSO, «Consenti notifiche». Android: tieni premuta l’icona, Info app, Notifiche. Poi torna qui.</p>';
    if (x.k === 'spenti') return `<p>Prenotazioni, pagamenti, lista d’attesa e preventivi dal sito, anche a gestionale chiuso. Alle 20 il riepilogo della giornata.</p>${x.vecchio ? '<p class="nota">Qui sono accesi dal gestionale vecchio: accendendoli dal nuovo, di là si spengono da soli.</p>' : ''}<div class="fila">${bott('avSi', 'Accendi gli avvisi', 'acc', occupato ? 'disabled' : '')}</div>`;
    const altri = x.telefoni.filter(t => !t.questo), doppio = altri.some(t => t.tipo === tipo() && String(t.chi || '').toLowerCase().split(' ')[0] === A.chi.toLowerCase().split(' ')[0]);
    return `<p class="ok">Accesi su questo telefono.</p>${doppio ? `<p class="notap">Risulta acceso anche un altro ${tipo()} tuo. Se è questo stesso telefono nel gestionale vecchio, gli avvisi arrivano doppi: spegnili di là, in Impostazioni.</p>` : ''}
    <h3>Di quali fermate</h3><div class="fila seg">${[['tutte', 'Tutte'], ['mie', 'Solo le mie']].map(([k, t]) => bott('avFermate', t, '', `data-id="${k}" aria-pressed="${x.filtro === k}"`)).join('')}</div><p class="nota">Raffaele: San Severo, Foggia, Apricena, Lesina. Nicola: San Nicandro. Le altre arrivano a tutti e due, i preventivi sempre.</p>
    <div class="el"><button data-az="avSera" role="switch" aria-checked="${x.sera}"><span><b>Riepilogo delle 20</b><small>Oggi, incassi e partenze di domani</small></span><span class="leva"></span></button></div>
    <div class="fila">${bott('avProva', 'Manda una prova')}${bott('avOra', 'Riepilogo adesso')}${bott('avNo', 'Spegni qui', 'via')}</div>${altri.length ? `<p class="nota">Accesi anche su: ${altri.map(t => esc(`${t.chi || 'operatore'}, ${t.tipo || 'telefono'}`)).join('; ')}.</p>` : ''}`;
  };
  const disegna = () => { const e = document.querySelector('#avTel'); if (e) e.innerHTML = dentro(); };
  const leggi = async () => { if (legge) return; legge = true; try { x = await stato(); } catch (e) { x = { errore: e.message }; } finally { legge = false; disegna(); } };
  const fa = async (f, msg) => { if (occupato) return; occupato = true; document.querySelectorAll('#avTel button').forEach(b => { b.disabled = true; }); try { const n = await f(); A.avviso([msg, typeof n === 'string' ? n : ''].filter(Boolean).join('. ')); } catch (e) { A.avviso(e.message); } finally { occupato = false; await leggi(); } };
  return {
    pannello: () => `<div id="avTel">${dentro()}</div>`, dopo: () => { if (document.querySelector('#avTel')) leggi(); },
    AZ: { avRiprova: () => { x = null; disegna(); leggi(); }, avSi: () => fa(() => accendi(), 'Avvisi accesi su questo telefono'), avNo: () => fa(() => spegni(), 'Avvisi spenti su questo telefono'), avProva: () => fa(() => prova(), 'Prova mandata: arriva tra pochi secondi'), avOra: () => fa(() => seraOra(), 'Riepilogo mandato: arriva tra pochi secondi'), avFermate: d => fa(() => scegli({ filtro: d.id }), d.id === 'mie' ? 'Ti arrivano solo le tue fermate' : 'Ti arrivano tutte le fermate'), avSera: () => { const v = !x.sera; fa(() => scegli({ riepilogo: v }), v ? 'Riepilogo acceso' : 'Riepilogo spento'); } }
  };
}
