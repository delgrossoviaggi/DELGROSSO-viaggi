/* QUEST'ANNO CONTRO L'ANNO SCORSO. Persone per data della gita, incassi e guadagno per data del movimento.
   Per i mesi che il gestionale non conosce si possono scrivere i totali a mano (`storico`): servono solo a questo confronto, non entrano nei conti. */
import * as R from './regole.js';
import * as M from './gestione.js';
export const MISURE = { persone: 'Persone', entrate: 'Incassi', utile: 'Guadagno' };
const ultimo = (a, m) => new Date(Date.UTC(+a, m, 0)).getUTCDate(), due = n => String(n).padStart(2, '0');
/* i numeri di un mese fino al giorno indicato; `vuoto` se non c'è niente, `mano` se sono stati scritti a mano */
export function meseDi(s, anno, m, fino) {
  const k = `${anno}-${due(m)}`, tutto = ultimo(anno, m), giorno = Math.min(fino || tutto, tutto), p = M.periodo(s, k + '-01', `${k}-${due(giorno)}`), G = s.gite.filter(g => !g.annullata && g.data.startsWith(k) && +g.data.slice(8) <= giorno), h = s.storico?.[k];
  if (!G.length && !p.lista.length) return h ? { persone: h.persone, entrate: h.entrate, utile: h.entrate - h.uscite, gite: 0, mano: true } : { persone: 0, entrate: 0, utile: 0, gite: 0, vuoto: true };
  if (!G.length && h && giorno === tutto) return { persone: h.persone, entrate: p.entrate, utile: p.utile, gite: 0, mano: true };
  return { persone: G.reduce((a, g) => a + R.contoGita(s, g.id).persone, 0), entrate: p.entrate, utile: p.utile, gite: G.length };
}
/* il mese in corso si confronta fino a oggi, anche per l'anno prima. I totali contano solo i mesi conosciuti in tutti e due gli anni */
export function confronto(s, oggi) {
  const a = +oggi.slice(0, 4), mo = +oggi.slice(5, 7), gg = +oggi.slice(8);
  const mesi = Array.from({ length: 12 }, (_, i) => { const m = i + 1, qui = m === mo, ora = m > mo ? null : meseDi(s, a, m, qui ? gg : 0); let prima = meseDi(s, a - 1, m, qui ? gg : 0); return { m, qui, ora, prima, intero: qui && !!prima.mano && gg < ultimo(a, m), vale: !!ora && !ora.vuoto && !prima.vuoto && !(qui && prima.mano && gg < ultimo(a, m)) }; });
  const V = mesi.filter(x => x.vale), tot = k => ({ ora: V.reduce((t, x) => t + x.ora[k], 0), prima: V.reduce((t, x) => t + x.prima[k], 0) });
  return { anno: a, scorso: a - 1, mesi, contati: V.length, tot: { persone: tot('persone'), entrate: tot('entrate'), utile: tot('utile') }, mancano: mesi.filter(x => x.prima.vuoto).map(x => x.m) };
}
/* di quanto si sale o si scende; senza una base positiva la percentuale non ha senso */
export const variazione = (ora, prima) => prima > 0 ? Math.round((ora - prima) / prima * 100) : null;
const intero = (v, che) => { if (!Number.isInteger(v) || v < 0) throw new Error(`Scrivi ${che}.`); return v; };
export const scriviMese = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(d.mese || '')) throw new Error('Scegli il mese.'); n.storico ||= {}; const x = { persone: intero(d.persone, 'quante persone'), entrate: intero(d.entrate, 'quanto hai incassato'), uscite: intero(d.uscite, 'quanto hai speso') };
  if (!x.persone && !x.entrate && !x.uscite) { delete n.storico[d.mese]; return `Tolti i totali di ${d.mese}`; } n.storico[d.mese] = x; return `Totali di ${d.mese} scritti a mano`;
});
/* totali inventati per la prova */
export function provaStorico(s, oggi) {
  if (s.storico) return s; const a = +oggi.slice(0, 4), st = [.55, .8, .6, .9, 1.15, 1.05, .8, .95, 1, 1.05, .9, 1.5]; s.storico = {};
  st.forEach((k, i) => { const m = due(i + 1), p = Math.round(118 * k), e = p * 4100, x = s.storico; x[`${a - 1}-${m}`] = { persone: p, entrate: e, uscite: Math.round(e * .66) }; if (`${a}-${m}` < oggi.slice(0, 7)) { const q = Math.round(p * [1.1, 1.24, .92, 1.18, 1.3, 1.07, 1.12, .95, 1.2, 1.1, 1.16, 1.2][i]); x[`${a}-${m}`] = { persone: q, entrate: q * 4350, uscite: Math.round(q * 4350 * .63) }; } }); return s;
}
