/* ECONOMIA: previsto e speso, guadagno di ogni gita, conta di cassa, IVA, soldi in arrivo e controlli automatici.
   Tutto si ricava dalle registrazioni: nessun totale è scritto a mano, quindi non può essere diverso dai movimenti. */
import * as R from './regole.js';
import * as M from './gestione.js';
import * as PP from './paypal.js';
export const IVA = [4, 5, 10, 22];
/* IVA contenuta in un importo che la comprende già */
export const scorpora = (cent, aliquota) => Math.round(cent * aliquota / (100 + aliquota));
const somma = (xs, f) => xs.reduce((a, x) => a + f(x), 0);
/* il conto completo di una gita. A viaggio finito vale lo speso vero; prima, per ogni voce, il più alto tra previsto e speso */
export function quadroGita(s, id, oggi) {
  const g = R.gitaDi(s, id), c = R.contoGita(s, id), finita = M.fineGita(g) < oggi, speso = {}, trattenuto = somma(s.prenotazioni.filter(p => p.gita === id && p.annullata && p.trattenuto), p => R.pagato(s, p.id)), daRendere = somma(s.prenotazioni.filter(p => p.gita === id && p.annullata && !p.trattenuto), p => R.pagato(s, p.id)), altre = somma(s.movimenti.filter(m => m.tipo === 'entrata' && m.gita === id), m => m.cent);
  for (const m of s.movimenti) if (m.tipo === 'spesa' && m.gita === id) speso[m.categoria] = (speso[m.categoria] || 0) + m.cent;
  const voci = [...new Set([...Object.keys(g.previsti || {}), ...Object.keys(speso)])].map(voce => { const p = g.previsti?.[voce] || 0, q = speso[voce] || 0; return { voce, previsto: p, speso: q, vale: finita ? q || p : Math.max(p, q) }; });
  const venduto = somma(R.attive(s, id), p => p.totale), ricavi = venduto + trattenuto + altre, costi = somma(voci, v => v.vale), utile = ricavi - costi;
  return { persone: c.persone, venduto, trattenuto, altre, ricavi, incassato: c.incassato - daRendere + altre, daIncassare: c.daIncassare, daRendere, previsto: somma(voci, v => v.previsto), speso: c.spese, costi, utile, margine: ricavi > 0 ? utile / ricavi : 0, aTesta: c.persone ? Math.round(costi / c.persone) : 0, voci, finita };
}
/* prezzo che lascia il margine voluto: costi divisi per persone e per (1 − margine), arrotondato all'euro sopra */
export const prezzoConsigliato = (costi, persone, margine) => costi > 0 && persone > 0 && margine < 1 ? Math.ceil(costi / persone / (1 - margine) / 100 - 1e-9) * 100 : 0;
export const perMetodo = (s, da, a) => R.METODI_TUTTI.map(m => { const q = M.periodo(s, da, a).lista.filter(x => x.metodo === m); return { metodo: m, entrate: somma(q.filter(x => M.segno(x) > 0), x => x.cent), uscite: somma(q.filter(x => M.segno(x) < 0), x => x.cent) }; });
export function ivaPeriodo(s, da, a) { const by = new Map(); for (const m of M.periodo(s, da, a).lista) if (m.iva) { const k = `${M.segno(m)}:${m.iva}`, r = by.get(k) || { segno: M.segno(m), aliquota: m.iva, totale: 0, iva: 0 }; r.totale += m.cent; r.iva += scorpora(m.cent, m.iva); by.set(k, r); } return [...by.values()].sort((x, y) => y.segno - x.segno || x.aliquota - y.aliquota); }
/* banca: POS e bonifici registrati, più i trasferimenti da PayPal. Il punto di partenza si scrive una volta, guardando l'estratto conto */
export const banca = s => (s.imp?.banca || 0) + somma(s.movimenti, m => m.tipo === 'trasferimento' ? m.cent : ['POS', 'Bonifico'].includes(m.metodo) ? M.segno(m) * m.cent : 0);
export const allineaBanca = (s, d, ctx) => R.esegui(s, ctx, '', n => { if (!Number.isInteger(d.saldo)) throw new Error('Scrivi il saldo della banca.'); n.imp.banca = (n.imp.banca || 0) + d.saldo - banca(n); n.imp.bancaIl = R.giornoDi(ctx.ora); return 'Saldo della banca allineato all’estratto conto'; });
/* dove sono i soldi adesso, conto per conto */
export function doveSono(s) { const contanti = s.operatori.map(o => ({ chi: o, cent: R.cassa(s, o) })), b = banca(s), p = PP.saldo(s); return { contanti, banca: b, paypal: p, totale: somma(contanti, x => x.cent) + b + p }; }
/* conta di cassa: si scrivono i contanti veri; la differenza diventa una registrazione, così il conto riparte giusto */
export const contaCassa = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  if (!Number.isInteger(d.contati) || d.contati < 0) throw new Error('Scrivi quanti contanti hai contato.'); const atteso = R.cassa(n, ctx.chi), diff = d.contati - atteso;
  if (diff) n.movimenti.push({ id: ctx.id, tipo: diff > 0 ? 'entrata' : 'spesa', categoria: 'Differenza di cassa', cent: Math.abs(diff), metodo: 'Contanti', nota: 'Conta di cassa', giorno: R.giornoDi(ctx.ora), chi: ctx.chi, ora: ctx.ora });
  (n.conte ||= []).push({ id: ctx.id, chi: ctx.chi, ora: ctx.ora, atteso, contati: d.contati, diff }); return `Conta di cassa: ${diff ? `differenza ${(diff / 100).toFixed(2).replace('.', ',')} €` : 'tutto giusto'}`;
});
/* soldi certi in arrivo e in uscita da oggi: saldi, noleggi confermati, costi di viaggio non ancora pagati, scadenze con importo. Non prevede vendite nuove */
export function soldiInArrivo(s, oggi, giorni = 60) {
  const fine = R.piuGiorni(oggi, giorni), E = [], metti = (data, t, cent, az, id) => { if (cent && data <= fine) E.push({ data: data < oggi ? oggi : data, t, cent, az, id }); };
  for (const g of s.gite) { if (g.annullata || g.chiusa) continue; metti(g.data, `Saldi ${g.nome}`, R.contoGita(s, g.id).daIncassare, 'gita', g.id); const q = quadroGita(s, g.id, oggi); metti(g.data, `Costi ${g.nome}`, -somma(q.voci, v => q.finita && v.speso ? 0 : Math.max(0, v.previsto - v.speso)), 'gita', g.id); }
  for (const p of s.prenotazioni) if (p.annullata && !p.trattenuto) metti(oggi, `Rimborso ${p.nome}`, -R.pagato(s, p.id), 'passeggero', p.id);
  for (const n of s.noleggi) metti(n.da, `Noleggio ${n.cliente}`, M.residuoNoleggio(s, n), 'noleggio', n.id); for (const x of s.scadenze) metti(x.data, M.titoloScadenza(s, x), -(x.importo || 0), 'scadenza', x.id);
  E.sort((a, b) => a.data.localeCompare(b.data) || b.cent - a.cent); let saldo = 0; for (const e of E) e.saldo = saldo += e.cent; return { eventi: E, entrano: somma(E, e => Math.max(0, e.cent)), escono: somma(E, e => Math.max(0, -e.cent)), saldo };
}
/* controlli automatici: errori veri prima, poi cose da ricontrollare */
export function controlli(s, oggi) {
  const out = [], eu = c => (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always', minimumFractionDigits: c % 100 ? 2 : 0 }), metti = (grave, t, d, az, id) => out.push({ grave, t, d, az, id });
  for (const p of s.prenotazioni) { const x = R.pagato(s, p.id); if (x < 0 || (!p.annullata && x > p.totale)) metti(true, p.nome, `Pagato ${eu(x)} su un totale di ${eu(p.totale)}`, 'passeggero', p.id); }
  for (const o of s.operatori) { const c = R.cassa(s, o); if (c < 0) metti(true, `Contanti di ${o}`, `Risultano ${eu(c)}: manca un incasso o una consegna`, 'conti', ''); }
  const Q = PP.quadratura(s);
  if (Q.mancano.length) metti(false, 'PayPal', `${Q.mancano.length === 1 ? '1 operazione nuova' : Q.mancano.length + ' operazioni nuove'} da portare nei conti`, 'paginaPaypal', '');
  if (Q.diverse.length || Q.orfane.length || (!Q.mancano.length && Q.registrato !== Q.saldo)) metti(true, 'PayPal non torna', `Il conto PayPal dice ${eu(Q.saldo)}, i conti ${eu(Q.registrato)}`, 'paginaPaypal', '');
  for (const p of Q.attive) metti(true, p.nome, 'Rimborsato su PayPal, ma la prenotazione è ancora attiva', 'passeggero', p.id);
  for (const m of Q.daVedere) metti(false, m.nota, `PayPal, ${eu(m.cent)}: scegli che cosa era`, 'ppTx', m.tx);
  const visti = new Map(); for (const m of s.movimenti) { if (!M.segno(m) || m.tx) continue; const k = [m.tipo, m.cent, m.metodo, m.pren || m.noleggio || m.categoria, m.gita || '', m.mezzo || '', M.giornoMov(m)].join('|'); if (visti.has(k)) metti(false, 'Forse registrato due volte', `${M.descrivi(s, m).titolo}, ${eu(m.cent)}, stesso giorno`, 'movimento', m.id); visti.set(k, 1); }
  for (const g of s.gite) { if (g.annullata) continue; const q = quadroGita(s, g.id, oggi);
    if (q.finita) { const via = q.voci.filter(v => v.previsto && !v.speso).map(v => v.voce.toLowerCase()); if (via.length) metti(false, g.nome, `Gita finita, mancano le spese: ${via.join(', ')}`, 'gita', g.id); if (q.daIncassare) metti(false, g.nome, `Gita finita, restano ${eu(q.daIncassare)} da incassare`, 'gita', g.id); }
    for (const v of q.voci) if (v.previsto && v.speso > v.previsto * 1.1) metti(false, g.nome, `${v.voce}: spesi ${eu(v.speso)} contro ${eu(v.previsto)} previsti`, 'gita', g.id);
    if (!g.chiusa && !q.finita && g.minimo && g.costi > g.minimo * g.prezzo) metti(false, g.nome, `Con il minimo di ${g.minimo} persone si perdono ${eu(g.costi - g.minimo * g.prezzo)}`, 'gita', g.id); }
  return { esito: out.sort((a, b) => b.grave - a.grave), registrazioni: s.movimenti.filter(M.segno).length };
}
