/* RIGHE E CALCOLI DELLA VERSIONE WEB. Nessun conto nuovo: legge le stesse regole dell'app, così i numeri sono sempre uguali nelle due versioni. */
import * as R from './regole.js';
import * as M from './gestione.js';
export const righeGite = (s, oggi) => s.gite.map(g => { const c = R.contoGita(s, g.id), posti = R.capienza(s, g); return { id: g.id, g, nome: g.nome, data: g.data, bus: g.bus.map(b => R.mezzoDi(s, b).breve).join(' + '), persone: c.persone, posti, pieno: posti ? c.persone / posti : 0, minimo: g.minimo || 0, incassato: c.incassato, daIncassare: c.daIncassare, spese: c.spese, margine: c.margine, stato: g.annullata ? 'Annullata' : g.chiusa ? 'Chiusa' : M.fineGita(g) < oggi ? 'Da chiudere' : 'In programma' }; });
export const righePren = s => s.prenotazioni.map(p => { const g = R.gitaDi(s, p.gita), pagato = R.pagato(s, p.id), resta = p.annullata ? 0 : R.residuo(s, p); return { id: p.id, p, g, nome: p.nome, tel: p.tel || '', gita: g.nome, data: g.data, fermata: p.fermata, posti: [...p.posti], quanti: p.posti.length, totale: p.totale, pagato, resta, creata: p.creata, stato: p.annullata ? 'annullata' : R.statoPag(s, p) }; });
/* prima nota: ogni riga porta il saldo dopo quella registrazione; il saldo parte da tutto quello che è venuto prima del periodo */
export function primaNota(s, da, a) {
  const tutti = s.movimenti.filter(m => M.segno(m)).map((m, i) => ({ m, i, giorno: M.giornoMov(m) })).sort((x, y) => x.giorno.localeCompare(y.giorno) || x.m.ora.localeCompare(y.m.ora) || x.i - y.i); let saldo = 0, inizio = 0; const righe = [];
  for (const { m, giorno } of tutti) { if (giorno > a) break; const v = M.segno(m) * m.cent; saldo += v; if (giorno < da) { inizio = saldo; continue; } const d = M.descrivi(s, m); righe.push({ id: m.id, m, giorno, titolo: d.titolo, sotto: d.sotto, voce: d.voce, metodo: m.metodo, chi: m.chi, entrata: v > 0 ? v : 0, uscita: v < 0 ? -v : 0, saldo }); }
  return { inizio, fine: righe.length ? righe.at(-1).saldo : inizio, righe };
}
export const ordina = (righe, val, verso = 1) => [...righe].sort((a, b) => { const x = val(a), y = val(b); return verso * (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'it', { numeric: true })); });
export const euroCsv = c => (c / 100).toFixed(2).replace('.', ',');
export const csv = (colonne, righe) => [colonne.map(c => M.cella(c.t)).join(';'), ...righe.map(r => colonne.map(c => c.soldi ? euroCsv(c.v(r)) : M.cella(c.csv ? c.csv(r) : c.v(r))).join(';'))].join('\r\n');
/* impegni di ogni bus come barre: da che giorno a che giorno, tagliate sul periodo che si guarda */
export function planning(s, da, giorni) {
  const fine = R.piuGiorni(da, giorni - 1); return s.mezzi.filter(m => !m.esterno || s.gite.some(g => g.data >= da && g.data <= fine && g.bus.some(b => b.mezzo === m.id))).map(m => { const v = [...s.gite.filter(g => !g.annullata && g.bus.some(b => b.mezzo === m.id)).map(g => ({ tipo: 'gita', id: g.id, nome: g.nome, da: g.data, a: M.fineGita(g) })), ...s.noleggi.filter(n => n.mezzo === m.id && n.stato !== 'annullato').map(n => ({ tipo: n.stato === 'confermato' ? 'noleggio' : 'preventivo', id: n.id, nome: n.cliente, da: n.da, a: n.a })), ...s.fermi.filter(f => f.mezzo === m.id).map(f => ({ tipo: 'sosta', id: f.id, nome: f.motivo, da: f.da, a: f.a }))].filter(x => x.da <= fine && x.a >= da).sort((a, b) => a.da.localeCompare(b.da));
    const piste = []; for (const x of v) { let i = piste.findIndex(f => f < x.da); if (i < 0) i = piste.length; piste[i] = x.a; x.pista = i; x.col = Math.max(0, R.giorniTra(da, x.da)); x.lung = Math.min(giorni, R.giorniTra(da, x.a) + 1) - x.col; } /* giorni liberi dopo la barra: il nome può allungarsi fin lì */
    for (const x of v) { const dopo = v.filter(y => y.pista === x.pista && y.col > x.col).map(y => y.col); x.spazio = Math.min(giorni, ...dopo) - x.col - x.lung; }
    return { m, voci: v, piste: Math.max(1, piste.length) }; });
}
/* spostare un posto trascinandolo: se quello nuovo è occupato i due si scambiano, in un colpo solo */
export const muoviPosto = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  const g = R.aperta(R.gitaDi(n, d.gita)), b = R.busDi(g, d.bus), p = R.occupante(n, g.id, b.id, d.da), q = R.occupante(n, g.id, b.id, d.a); if (!p) throw new Error(`Il posto ${d.da} è libero.`); if (d.da === d.a || q === p) throw new Error('È già un posto della stessa prenotazione.');
  if (!R.postiMezzo(R.mezzoDi(n, b)).includes(d.a) || R.fuoriVendita(n, b, d.a)) throw new Error(`Il posto ${d.a} non si può usare.`); const cambia = (x, da, a) => { x.posti = x.posti.map(v => v === da ? a : v).sort((u, v) => u - v); }; cambia(p, d.da, d.a); if (q) cambia(q, d.a, d.da);
  return q ? `${g.nome}: scambio tra ${p.nome} (${d.a}) e ${q.nome} (${d.da})` : `${g.nome}: ${p.nome} dal posto ${d.da} al ${d.a}`;
});
