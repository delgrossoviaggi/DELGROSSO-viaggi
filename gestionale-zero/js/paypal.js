/* PAYPAL. `s.pp.conto` è l'estratto del conto PayPal: nella prova è finto, con i dati veri lo compone veri.js da incassi, commissioni e rimborsi letti da PayPal (funzione dg114-paypal-conti). `s.movimenti` è la contabilità.
   Ogni transazione dell'estratto diventa registrazioni collegate (campo tx): l'incasso intero, la commissione come spesa, il rimborso.
   Commissioni e importi si leggono sempre da PayPal, non si calcolano. I due lati si confrontano in `quadratura`. */
import * as R from './regole.js';
import * as M from './gestione.js';
export const VOCE = 'Commissioni PayPal', FONTI = { card: 'Carta', paypal: 'Conto PayPal', applepay: 'Apple Pay', googlepay: 'Google Pay' }, GIORNI_RIMBORSO = 180;
const somma = (xs, f) => xs.reduce((a, x) => a + f(x), 0), fatta = t => t.stato === 'COMPLETATO';
export const conto = s => s.pp?.conto || [];
export const txDi = (s, id) => { const t = conto(s).find(t => t.id === id); if (!t) throw new Error('Operazione PayPal non trovata.'); return t; };
export const netto = t => t.tipo === 'incasso' ? t.lordo - t.comm : -t.lordo - t.comm;
export const saldo = s => (s.pp?.partenza || 0) + somma(conto(s).filter(fatta), netto);
export const rimborsato = (s, id) => somma(conto(s).filter(t => t.tipo === 'rimborso' && t.rif === id && t.stato !== 'FALLITO'), t => t.lordo);
export const incassiDi = (s, pren) => conto(s).filter(t => t.tipo === 'incasso' && fatta(t) && t.pren === pren);
export const rimborsabile = (s, pren) => somma(incassiDi(s, pren), t => t.lordo - rimborsato(s, t.id));
const letta = (s, t) => s.movimenti.some(m => m.id === t.id);
export const daLeggere = s => conto(s).filter(t => fatta(t) && !letta(s, t));

/* porta nella contabilità le operazioni nuove. L'id di PayPal fa da chiave: rileggere due volte non registra due volte */
function leggi(n) {
  const nuove = daLeggere(n).sort((a, b) => a.ora.localeCompare(b.ora));
  for (const t of nuove) {
    const capo = t.rif ? conto(n).find(x => x.id === t.rif) : t, p = n.prenotazioni.find(p => p.id === capo?.pren), base = { metodo: 'PayPal', tx: t.id, giorno: R.giornoDi(t.ora), chi: 'PayPal', ora: t.ora };
    const v = t.tipo === 'bonifico' ? { tipo: 'trasferimento', nota: 'Da PayPal alla banca' } : t.tipo === 'pagamento' ? { tipo: 'spesa', categoria: 'Altro', nota: t.nome, daVedere: true }
      : p ? { tipo: t.tipo, pren: p.id } : { tipo: t.tipo === 'incasso' ? 'entrata' : 'spesa', categoria: 'Altro', nota: t.nome, daVedere: true };
    n.movimenti.push({ id: t.id, ...v, cent: t.lordo, ...base });
    if (t.comm) n.movimenti.push({ id: t.id + ':c', tipo: 'spesa', categoria: VOCE, cent: t.comm, nota: `Commissione su ${t.nome}`, ...(p ? { gita: p.gita, prenRif: p.id } : {}), ...base });
  }
  return nuove.length;
}
export const aggiorna = (s, d, ctx) => R.esegui(s, ctx, '', n => { const k = leggi(n); return `Letto il conto PayPal: ${k === 1 ? '1 operazione nuova' : k + ' operazioni nuove'}`; });
/* che cosa era un pagamento uscito da PayPal */
export const classifica = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  const m = n.movimenti.find(m => m.id === d.id && m.tx); if (!m || !['spesa', 'entrata'].includes(m.tipo)) throw new Error('Registrazione non trovata.');
  if (!(m.tipo === 'entrata' ? M.ENTRATE : M.USCITE).includes(d.categoria)) throw new Error('Scegli la voce.');
  if (d.gita) R.gitaDi(n, d.gita); if (d.mezzo) R.mezzoDi(n, d);
  m.categoria = d.categoria; delete m.daVedere; for (const k of ['gita', 'mezzo']) d[k] ? m[k] = d[k] : delete m[k]; return `PayPal, ${m.nota}: ${d.categoria}`;
});

/* RIMBORSO TOTALE: restituisce al cliente tutto quanto ha pagato con PayPal. Prima si controlla, poi si chiede a PayPal, poi si registra ciò che PayPal ha fatto */
export function preparaRimborso(s, pren, oggi) {
  const p = R.prenDi(s, pren), q = incassiDi(s, pren).filter(t => t.lordo > rimborsato(s, t.id)), cent = rimborsabile(s, pren), perso = somma(q, t => t.comm), disp = saldo(s);
  const no = !cent ? (incassiDi(s, pren).length ? 'È già stato rimborsato tutto.' : 'Questo cliente non ha pagato con PayPal.') : q.some(t => R.giorniTra(R.giornoDi(t.ora), oggi) > GIORNI_RIMBORSO) ? `Sono passati più di ${GIORNI_RIMBORSO} giorni: PayPal non accetta più il rimborso. Restituisci con un bonifico.` : !s.pp?.vero && disp < cent ? 'Il saldo PayPal non basta per questo rimborso.' : '';
  return { p, incassi: q, cent, perso, prima: disp, dopo: disp - cent, no, altro: R.pagatoAltrove(s, pren) };
}
export const rimborsaTutto = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  leggi(n); const x = preparaRimborso(n, d.pren, R.giornoDi(ctx.ora)), p = x.p; if (x.no) throw new Error(x.no);
  if (d.cent !== undefined && d.cent !== x.cent) throw new Error('L’importo è cambiato mentre confermavi. Riapri il rimborso.');
  for (const t of x.incassi) n.pp.conto.push({ id: 'R-' + t.id, tipo: 'rimborso', stato: 'COMPLETATO', rif: t.id, lordo: t.lordo - rimborsato(n, t.id), comm: 0, ora: ctx.ora, nome: t.nome, fonte: t.fonte, da: ctx.chi });
  leggi(n); if (d.annulla && !p.annullata) { R.aperta(R.gitaDi(n, p.gita)); p.annullata = true; p.trattenuto = false; }
  if (p.annullata && !R.pagato(n, p.id)) p.trattenuto = false;
  return `Rimborso totale PayPal a ${p.nome}`;
});

/* numeri di un periodo, come li mostra l'estratto */
export function riepilogo(s, da, a) {
  const q = conto(s).filter(t => fatta(t) && R.giornoDi(t.ora) >= da && R.giornoDi(t.ora) <= a), di = k => somma(q.filter(t => t.tipo === k), t => t.lordo);
  return { quante: q.length, incassi: di('incasso'), commissioni: somma(q, t => t.comm), rimborsi: di('rimborso'), pagamenti: di('pagamento'), bonifici: di('bonifico'), netto: somma(q, netto) };
}
/* LE SOMME DIVISE PER VIAGGIO, da sempre. Ogni operazione sta in un gruppo solo, quindi i gruppi sommati danno `saldo`. Il rimborso segue il viaggio del suo incasso; ciò che non è di una gita finisce nel gruppo senza `gita` */
export function perViaggio(s) {
  const K = new Map(conto(s).map(t => [t.id, t])), P = new Map(s.prenotazioni.map(p => [p.id, p])), mov = new Map(s.movimenti.filter(m => m.tx && m.gita).map(m => [m.tx, m.gita])), G = new Map();
  const gitaDi = t => { const capo = K.get(t.rif) || t; return P.get(capo.pren || t.pren)?.gita || mov.get(capo.id) || mov.get(t.id) || ''; };
  for (const t of conto(s)) {
    const id = gitaDi(t), g = G.get(id) || { gita: s.gite.find(g => g.id === id), incassi: 0, commissioni: 0, rimborsi: 0, uscite: 0, attesa: 0, netto: 0, quanti: 0, tx: [] }; G.set(id, g); g.tx.push(t);
    if (!fatta(t)) { if (t.stato === 'IN_ATTESA' && t.tipo === 'incasso') g.attesa += t.lordo; continue; }
    g[{ incasso: 'incassi', rimborso: 'rimborsi' }[t.tipo] || 'uscite'] += t.lordo; g.commissioni += t.comm; g.netto += netto(t); if (t.tipo === 'incasso') g.quanti++;
  }
  for (const g of G.values()) g.tx.sort((a, b) => b.ora.localeCompare(a.ora));
  return [...G.values()].sort((a, b) => !a.gita - !b.gita || (b.gita?.data || '').localeCompare(a.gita?.data || ''));
}
export function viaggiExcel(s) {
  const e = c => (c / 100).toFixed(2).replace('.', ','), L = perViaggio(s), T = k => somma(L, g => g[k]), riga = (nome, data, g) => [nome, data].map(M.cella).join(';') + `;${g.quanti};${e(g.incassi)};${e(-g.commissioni)};${e(-g.rimborsi)};${e(-g.uscite)};${e(g.netto)}`;
  return ['Viaggio;Data;Pagamenti;Incassato;Commissioni;Rimborsi;Altre uscite;Netto', ...L.map(g => riga(g.gita?.nome || 'Senza viaggio', g.gita ? g.gita.data.split('-').reverse().join('/') : '', g)), riga('Totale', '', Object.fromEntries(['quanti', 'incassi', 'commissioni', 'rimborsi', 'uscite', 'netto'].map(k => [k, T(k)])))].join('\r\n');
}
/* i due lati devono dire la stessa cosa, operazione per operazione e nel totale */
export function quadratura(s) {
  const mancano = daLeggere(s), diverse = [], K = new Map(conto(s).map(t => [t.id, t])), mov = s.movimenti.filter(m => m.tx), lato = m => (m.tipo === 'trasferimento' ? -1 : M.segno(m)) * m.cent;
  for (const t of conto(s)) if (fatta(t) && !mancano.includes(t) && somma(mov.filter(m => m.tx === t.id), lato) !== netto(t)) diverse.push(t);
  const orfane = mov.filter(m => !K.has(m.tx)), registrato = (s.pp?.partenza || 0) + somma(mov, lato), attesa = conto(s).filter(t => t.stato === 'IN_ATTESA'), vero = saldo(s);
  const attive = s.prenotazioni.filter(p => !p.annullata && incassiDi(s, p.id).length && !rimborsabile(s, p.id) && !R.pagato(s, p.id) && !mancano.some(t => K.get(t.rif)?.pren === p.id));
  return { mancano, diverse, orfane, attesa, attive, registrato, saldo: vero, daVedere: s.movimenti.filter(m => m.daVedere && M.segno(m)), torna: !mancano.length && !diverse.length && !orfane.length && registrato === vero };
}
/* estratto per Excel, con il saldo dopo ogni operazione */
export function estratto(s, da, a) {
  let k = s.pp?.partenza || 0; const e = c => (c / 100).toFixed(2).replace('.', ','), N = { incasso: 'Incasso', rimborso: 'Rimborso', pagamento: 'Pagamento', bonifico: 'Trasferimento in banca' }, righe = [];
  for (const t of conto(s).filter(fatta).sort((x, y) => x.ora.localeCompare(y.ora))) { k += netto(t); const g = R.giornoDi(t.ora); if (g < da || g > a) continue; const capo = t.rif ? conto(s).find(x => x.id === t.rif) : t, p = s.prenotazioni.find(p => p.id === capo?.pren); righe.push([g.split('-').reverse().join('/'), N[t.tipo], t.nome, p ? R.gitaDi(s, p.gita).nome : '', FONTI[t.fonte] || '', t.id, t.rif || ''].map(M.cella).join(';') + `;${e(t.tipo === 'incasso' ? t.lordo : -t.lordo)};${e(-t.comm)};${e(netto(t))};${e(k)}`); }
  return ['Data;Tipo;Nome;Gita;Pagato con;Codice PayPal;Rimborso di;Lordo;Commissione;Netto;Saldo', ...righe].join('\r\n');
}

/* pagamento finto di una prenotazione del sito */
export const commProva = cent => Math.round(cent * .012) + 35;
export const incassoFinto = (p, ora, fonte) => ({ id: 'PROVA-' + p.id, tipo: 'incasso', stato: 'COMPLETATO', pren: p.id, lordo: p.totale, comm: commProva(p.totale), ora, nome: p.nome, fonte });
/* conto PayPal finto, costruito sulle prenotazioni di prova. Commissione d'esempio: 1,20% + 0,35 € */
const unTentativo = s => { if (s.pp.tentativi) return s; const n = structuredClone(s), p = n.prenotazioni.find(p => !p.annullata && R.residuo(n, p) > 0 && !conto(n).some(t => t.pren === p.id)); n.pp.tentativi = p ? [{ id: 'PROVA-NO-1', pren: p.id, lordo: R.residuo(n, p), ora: p.creata, fonte: 'card', codice: '5120' }] : []; return n; };
export function prova(s, oggi) {
  if (s.pp) return unTentativo(s); const n = structuredClone(s), T = [], alle = (g, h) => R.piuGiorni(oggi, g) + `T${h}:00Z`; n.pp = { partenza: 25000, conto: T, prova: true };
  const Q = n.prenotazioni.filter(p => R.residuo(n, p) > 0 && !R.gitaDi(n, p.gita).chiusa && R.gitaDi(n, p.gita).data > oggi).slice(-6), ore = ['08:12', '10:40', '13:05', '15:31', '17:20', '18:02'], F = ['card', 'paypal', 'applepay', 'card', 'googlepay', 'card'];
  Q.forEach((p, i) => { const l = R.residuo(n, p), g = Math.max(i - 6, R.giorniTra(oggi, R.giornoDi(p.creata))), attesa = i === 5; T.push({ id: `PROVA-${1001 + i * 37}`, tipo: 'incasso', stato: attesa ? 'IN_ATTESA' : 'COMPLETATO', pren: p.id, lordo: l, comm: attesa ? 0 : commProva(l), ora: alle(Math.min(g, -1), ore[i]), nome: p.nome, fonte: F[i] }); });
  T.push({ id: 'PROVA-2210', tipo: 'pagamento', stato: 'COMPLETATO', lordo: 4000, comm: 0, ora: alle(-3, '09:15'), nome: 'Stamperia di prova' }, { id: 'PROVA-2380', tipo: 'bonifico', stato: 'COMPLETATO', lordo: 10000, comm: 0, ora: alle(-2, '07:30'), nome: 'Conto in banca' });
  leggi(n); if (T[2]?.tipo === 'incasso') T.push({ id: 'PROVA-2901', tipo: 'rimborso', stato: 'COMPLETATO', rif: T[2].id, lordo: T[2].lordo, comm: 0, ora: alle(-1, '19:10'), nome: T[2].nome, fonte: T[2].fonte });
  return unTentativo(n);
}
