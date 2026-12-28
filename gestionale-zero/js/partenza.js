/* MODALITÀ PARTENZA: la mattina della gita. Fermate in ordine di orario, chi manca, minuti alla prossima. */
import * as R from './regole.js';
import { aBordo } from './gruppi.js';
const quanti = xs => xs.reduce((a, p) => a + p.posti.length, 0), min = o => { const [h, m] = o.split(':').map(Number); return h * 60 + m; };
/* le gite che si possono far partire: aperte, da oggi in poi, la più vicina per prima */
export const partibili = (s, oggi) => s.gite.filter(g => !g.chiusa && !g.annullata && (g.fine || g.data) >= oggi).sort((a, b) => a.data.localeCompare(b.data));
/* minuti dalla mezzanotte del giorno di partenza. Se gli orari coprono più di 12 ore la partenza è a cavallo della mezzanotte: quelli del mattino sono del giorno dopo */
export function tappe(s, gitaId) {
  const F = R.perFermata(s, gitaId).map(f => ({ ...f, t: f.ora ? min(f.ora) : null })), T = F.filter(f => f.t !== null).map(f => f.t), notte = T.length > 1 && Math.max(...T) - Math.min(...T) > 720;
  if (notte) for (const f of F) if (f.t !== null && f.t < 720) f.t += 1440;
  const via = R.gitaDi(s, gitaId).partiti || {};
  return F.sort((a, b) => (a.t ?? 9e9) - (b.t ?? 9e9)).map(f => { const su = f.lista.filter(p => p.salito); return { ...f, persone: quanti(f.lista), salite: f.lista.reduce((a, p) => a + aBordo(p), 0), mancano: f.lista.filter(p => !p.salito), su, partito: via[f.nome] || '' }; });
}
/* la fermata dove si è adesso: la prima da cui il bus non è ancora ripartito, saltando quelle dove non sale nessuno */
export const fermataOra = T => { const i = T.findIndex(f => !f.partito && f.lista.length); return i < 0 ? T.length : i; };
const ROMA = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
/* secondi che mancano all'orario della fermata, sull'orologio italiano. Negativo: siamo in ritardo */
export function secondi(g, tappa, adesso) {
  if (tappa.t === null) return null; const p = Object.fromEntries(ROMA.formatToParts(new Date(adesso)).map(x => [x.type, x.value]));
  return (R.giorniTra(`${p.year}-${p.month}-${p.day}`, g.data) * 1440 + tappa.t) * 60 - (+p.hour * 3600 + +p.minute * 60 + +p.second);
}
/* «8 min», «1 h 20», «tra 2 giorni», «ritardo 5 min» */
export function conta(sec) {
  if (sec === null) return { n: '–', t: 'orario da decidere', tardi: false }; const m = sec >= 0 ? Math.ceil(sec / 60) : Math.floor(-sec / 60), h = Math.floor(m / 60);
  if (sec < 0) return m > 720 ? { n: '–', t: 'orario già passato', tardi: false } : m < 1 ? { n: 'Ora', t: 'è l’orario della fermata', tardi: false } : { n: h ? `${h} h ${m % 60}` : `${m} min`, t: 'di ritardo', tardi: true };
  if (m >= 2880) return { n: `${Math.round(m / 1440)} giorni`, t: 'alla fermata', tardi: false }; return { n: h > 9 ? `${h} ore` : h ? `${h} h${m % 60 ? ' ' + m % 60 : ''}` : `${m} min`, t: 'alla fermata', tardi: false };
}
/* il bus riparte da una fermata; toccando di nuovo si torna indietro */
export const riparti = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  const g = R.aperta(R.gitaDi(n, d.gita)), f = g.fermate.find(x => x.nome === d.fermata); if (!f) throw new Error('Fermata non trovata.'); g.partiti ||= {};
  if (d.torna) { delete g.partiti[f.nome]; return `${g.nome}: tornati alla fermata di ${f.nome}`; }
  const m = R.attive(n, g.id).filter(p => p.fermata === f.nome && !p.salito); g.partiti[f.nome] = ctx.ora; return `${g.nome}: ripartiti da ${f.nome}${m.length ? `, non saliti: ${m.map(p => p.nome).join(', ')}` : ''}`;
});
