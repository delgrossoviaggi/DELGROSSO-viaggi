/* PARLA CON IL GESTIONALE. Usa il riconoscimento vocale del telefono o del browser, gratis. La voce la trascrivono Apple o Google, a seconda del dispositivo:
   qui arriva solo il testo. Dove non c'è, o il microfono è bloccato, resta la dettatura della tastiera. */
const Riconosci = globalThis.SpeechRecognition || globalThis.webkitSpeechRecognition;
export const haVoce = !!Riconosci;
let viva = null;
export const ferma = () => { viva?.stop(); };
/* durante: testo provvisorio; fine: testo definitivo; no: perché non ha funzionato */
export function ascolta({ durante, fine, no }) {
  if (viva) return viva.stop(); if (!Riconosci) return no('assente');
  const r = viva = new Riconosci(); let testo = '', errore = ''; r.lang = 'it-IT'; r.interimResults = true; r.continuous = false; r.maxAlternatives = 1;
  r.onresult = e => { testo = [...e.results].map(x => x[0].transcript).join(' ').replace(/\s+/g, ' ').trim(); durante(testo); };
  r.onerror = e => { errore = e.error; }; r.onend = () => { viva = null; errore && !testo ? no({ 'not-allowed': 'bloccato', 'service-not-allowed': 'bloccato', 'audio-capture': 'bloccato', network: 'rete', aborted: 'fermato' }[errore] || 'silenzio') : testo ? fine(testo) : no('silenzio'); };
  try { r.start(); } catch { viva = null; no('bloccato'); }
}
export const PERCHE = { assente: 'Qui il microfono del gestionale non c’è. Tocca il microfono della tastiera e detta: funziona allo stesso modo.', bloccato: 'Il microfono è bloccato. Tocca il microfono della tastiera e detta, oppure dai il permesso nelle impostazioni del browser.', rete: 'Per capire la voce serve internet. Puoi scrivere la frase.', silenzio: 'Non ho sentito niente. Riprova più vicino al telefono.', fermato: '' };
