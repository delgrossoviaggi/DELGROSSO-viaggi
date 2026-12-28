/* SIMULATORE DI PREZZO. Chi ha già prenotato tiene il suo prezzo: il prezzo nuovo vale solo per i posti ancora da vendere. */
import * as R from './regole.js';
import * as E from './economia.js';
/* da dove si parte: quello che è già venduto e i costi della gita. Senza gita si parte da zero */
export function base(s, id, oggi) {
  if (!id) return { venduti: 0, gia: 0, costi: 0, cap: Math.max(1, ...s.mezzi.filter(m => !m.soloNoleggio && !m.esterno).map(m => R.postiMezzo(m).length)), prezzo: 4000, minimo: 40 };
  const g = R.gitaDi(s, id), q = E.quadroGita(s, id, oggi); return { venduti: q.persone, gia: q.ricavi, costi: q.costi, cap: R.capienza(s, g), prezzo: g.prezzo, minimo: g.minimo || 0 };
}
/* b = base, d = { prezzo, persone, costi, testa }: costi fissi del viaggio e costo per ogni persona (ingressi, pranzo) */
export function conto(b, d) {
  const persone = Math.max(b.venduti, d.persone), nuovi = persone - b.venduti, incasso = b.gia + nuovi * d.prezzo, utile = incasso - d.costi - d.testa * persone;
  const manca = d.costi + d.testa * b.venduti - b.gia, resa = d.prezzo - d.testa; return { persone, nuovi, incasso, utile, margine: incasso > 0 ? utile / incasso : 0, pareggio: manca <= 0 ? b.venduti : resa > 0 ? b.venduti + Math.ceil(manca / resa) : Infinity };
}
/* il prezzo, all'euro sopra, che lascia almeno `voglio` con quelle persone. Zero se non c'è più niente da vendere */
export function prezzoPer(b, d, voglio) { const { persone, nuovi } = conto(b, d); return nuovi > 0 ? Math.max(0, Math.ceil((voglio + d.costi + d.testa * persone - b.gia) / nuovi / 100 - 1e-9) * 100) : 0; }
export const cambiaPrezzo = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  const g = R.aperta(R.gitaDi(n, d.gita)); if (!Number.isInteger(d.prezzo) || d.prezzo <= 0) throw new Error('Scrivi il prezzo.'); if (d.prezzo === g.prezzo) throw new Error('Il prezzo è già questo.');
  const era = g.prezzo; g.prezzo = d.prezzo; return `${g.nome}: prezzo da ${era / 100} a ${d.prezzo / 100} € per chi prenota da adesso`;
});
