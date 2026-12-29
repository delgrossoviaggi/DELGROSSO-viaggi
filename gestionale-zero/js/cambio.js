/* CAMBIO BUS: se un bus si ferma, tutti i passeggeri passano su un altro. Chi può tiene il suo posto, i gruppi restano vicini, chi cambia riceve il messaggio. */
import * as R from './regole.js';
import * as M from './gestione.js';
const num = n => Number.isInteger(n) && n > 0;
/* dove sta ogni posto: fila e colonna; quello accanto all'autista sta davanti a tutti */
const dove = m => { const x = new Map(); m.file.forEach((f, r) => f.forEach((n, c) => { if (num(n)) x.set(n, { n, r, c }); })); if (m.davanti) x.set(m.davanti, { n: m.davanti, r: -1.4, c: 3 }); return x; };
const lontano = (a, b) => Math.abs(a.r - b.r) * 2.2 + Math.abs(a.c - b.c);
/* quante volte un gruppo si spezza: zero se ognuno ha un compagno di fianco, oltre il corridoio o nella fila accanto */
export function strappi(m, posti) {
  const D = dove(m), P = posti.map(n => D.get(n)).filter(Boolean); if (P.length < 2) return 0; const dentro = [P[0]], fuori = P.slice(1); let k = 0;
  while (fuori.length) { let b = null; fuori.forEach((q, i) => { for (const p of dentro) { const d = lontano(p, q); if (!b || d < b.d) b = { d, i }; } }); if (b.d > 2.25) k++; dentro.push(...fuori.splice(b.i, 1)); } return k;
}
/* il gruppo di posti più raccolto, il più vicino possibile a dove sedevano prima */
function scegli(liberi, k, fila) {
  let best = null; for (const p of liberi) { const g = liberi.map(q => [q, lontano(p, q)]).sort((a, b) => a[1] - b[1] || a[0].n - b[0].n).slice(0, k), solo = k === 1 && liberi.some(q => q !== p && q.r === p.r && Math.abs(q.c - p.c) === 1) ? 1.5 : 0;
    const costo = g.reduce((a, x) => a + x[1], 0) * 2 + Math.abs(p.r - fila) * .6 + solo + (p.r < 0 ? 6 : 0); if (!best || costo < best.costo - 1e-9) best = { costo, g }; }
  return best.g.map(x => x[0].n).sort((a, b) => a - b);
}
/* che cosa succederebbe passando la corsa `bus` sul mezzo `mezzo`. Non cambia niente */
export function piano(s, { gita, bus, mezzo }) {
  const g = R.gitaDi(s, gita), b = R.busDi(g, bus), prima = R.mezzoDi(s, b), corsa = { ...b, mezzo }; delete corsa.pianta;
  const m = R.mezzoDi(s, corsa), D = dove(m), DP = dove(prima), P = R.sulBus(s, gita, bus), persone = P.reduce((a, p) => a + p.posti.length, 0), tutti = R.postiMezzo(m), ris = (b.riservati || []).map(r => ({ ...r }));
  const base = { m, prima, persone, posti: tutti.length, mancano: Math.max(0, persone + ris.length - tutti.length) }; if (base.mancano) return { ...base, basta: false, nuovi: new Map(), cambiano: [], restano: [], separati: [], riservati: ris };
  const prova = primi => {
    const lib = new Set(tutti), nuovi = new Map(), filaDi = n => DP.get(n)?.r ?? 0, elenco = () => [...lib].map(n => D.get(n));
    const R2 = ris.map(r => ({ ...r })); for (const r of R2) if (lib.has(r.n)) { lib.delete(r.n); r.ok = true; } for (const r of R2) if (!r.ok) { [r.n] = scegli(elenco(), 1, filaDi(r.n)); lib.delete(r.n); } for (const r of R2) delete r.ok;
    const attesa = [], testa = p => Math.min(...p.posti.map(filaDi)), siedi = X => { for (const p of X.sort((a, b) => b.posti.length - a.posti.length || testa(a) - testa(b) || a.id.localeCompare(b.id))) { const v = scegli(elenco(), p.posti.length, testa(p)); v.forEach(n => lib.delete(n)); nuovi.set(p.id, v); } };
    siedi(P.filter(p => primi.has(p.id))); for (const p of P) if (nuovi.has(p.id)) continue; else if (p.posti.every(n => lib.has(n)) && strappi(m, p.posti) <= strappi(prima, p.posti)) { p.posti.forEach(n => lib.delete(n)); nuovi.set(p.id, [...p.posti]); } else attesa.push(p);
    siedi(attesa);
    const separati = P.filter(p => strappi(m, nuovi.get(p.id)) > strappi(prima, p.posti)), uguale = p => p.posti.join() === nuovi.get(p.id).join(); return { nuovi, riservati: R2, separati, cambiano: P.filter(p => !uguale(p)), restano: P.filter(uguale) };
  };
  /* se un gruppo resterebbe diviso si riprova facendolo sedere per primo: così si spostano solo i posti che servono */
  const primi = new Set(), meglio = (a, b) => a.separati.length < b.separati.length || (a.separati.length === b.separati.length && a.cambiano.length < b.cambiano.length); let z = prova(primi), best = z;
  for (let i = 0; i < 8 && z.separati.length; i++) { const n = primi.size; for (const p of z.separati) primi.add(p.id); if (primi.size === n) break; z = prova(primi); if (meglio(z, best)) best = z; }
  if (best.separati.length) { const t = prova(new Set(P.map(p => p.id))); if (meglio(t, best)) best = t; }
  return { ...base, basta: true, ...best };
}
/* i bus con cui si può sostituire: liberi e capienti per primi, poi chi fa cambiare posto a meno persone */
export function possibili(s, { gita, bus }) {
  const g = R.gitaDi(s, gita), b = R.busDi(g, bus); return s.mezzi.filter(m => m.id !== b.mezzo && !m.soloNoleggio && !m.esterno).map(m => {
    const x = g.bus.some(q => q.mezzo === m.id) ? { nome: 'è già su questa gita' } : M.impegniMezzo(s, m.id, g.data, M.fineGita(g), g.id)[0]; return { ...piano(s, { gita, bus, mezzo: m.id }), id: m.id, occupato: x ? x.nome : '' };
  }).sort((a, b) => !!a.occupato - !!b.occupato || a.mancano - b.mancano || a.separati.length - b.separati.length || a.cambiano.length - b.cambiano.length);
}
/* lo stesso conto per un bus esterno, che nella flotta non c'è */
export function pianoEsterno(s, { gita, bus, esterno }, id = 'est-prova') { const n = structuredClone(s), m = R.mezzoEsterno(n, esterno, id); n.mezzi.push(m); return { ...piano(n, { gita, bus, mezzo: id }), id, occupato: '', mezzo: m }; }
export const cambiaBus = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  const g = R.aperta(R.gitaDi(n, d.gita)), b = R.busDi(g, d.bus), x = d.esterno ? pianoEsterno(n, d, 'est-' + ctx.id) : possibili(n, d).find(m => m.id === d.mezzo); if (x?.mezzo) n.mezzi.push(x.mezzo); if (!x) throw new Error('Scegli un altro bus.');
  if (x.occupato) throw new Error(`${x.m.nome} non si può usare: ${x.occupato}.`); if (!x.basta) throw new Error(`Su ${x.m.nome} non c’è posto per tutti: ${x.mancano === 1 ? 'manca 1 posto' : `mancano ${x.mancano} posti`}.`);
  const era = R.trova(n.mezzi, b.mezzo, 'Mezzo').nome; b.mezzo = x.id; delete b.pianta; if (x.riservati.length) b.riservati = x.riservati; b.cambiato = { da: era, ora: ctx.ora };
  for (const p of R.sulBus(n, g.id, b.id)) { const v = x.nuovi.get(p.id); if (p.posti.join() !== v.join()) { p.postiPrima ||= p.posti; p.posti = v; if (p.postiPrima.join() === v.join()) delete p.postiPrima; } if (n.inviati?.[p.id]) delete n.inviati[p.id].bus; }
  return `${g.nome}: da ${era} a ${x.m.nome}, ${x.cambiano.length ? `${x.cambiano.length} prenotazioni cambiano posto` : 'stessi posti per tutti'}`;
});
/* le gite che impediscono di fermare un bus in quei giorni */
export const gitePerFermo = (s, mezzo, da, a) => s.gite.filter(g => !g.annullata && !g.chiusa && g.data <= a && M.fineGita(g) >= da).flatMap(g => g.bus.filter(b => b.mezzo === mezzo).map(b => ({ g, b })));
/* chi va avvisato dopo un cambio: prima chi ha un posto nuovo */
export const daAvvisare = (s, gita) => { const g = R.gitaDi(s, gita); return R.attive(s, gita).filter(p => R.busDi(g, p.bus).cambiato).sort((a, b) => !!b.postiPrima - !!a.postiPrima || a.nome.localeCompare(b.nome, 'it')); };
