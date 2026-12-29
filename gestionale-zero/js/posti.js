/* PIANTINE, POSTI RISERVATI, PAGAMENTO DEL CLIENTE, ARCHIVIO. Una piantina è una lista di file da cinque caselle, dal lato autista a quello della porta:
   un numero è un posto, le altre parole dicono che cos'è la casella. Vale per il bus, oppure per una sola gita (campo `pianta` della corsa). */
import * as R from './regole.js';
import * as PP from './paypal.js';
export const CASELLE = { posto: 'Posto', aisle: 'Corridoio', empty: 'Vuoto', door: 'Porta', wc: 'WC', table: 'Tavolo' }, MAX_FILE = 18;
const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`, nome = v => String(v || '').trim().replace(/\s+/g, ' '), num = Number.isInteger;
export const pianta = m => structuredClone({ file: m.file, davanti: m.davanti || 0, bloccati: m.bloccati || [] });
const posti = x => [...x.file.flat(), x.davanti].filter(n => num(n) && n > 0);
/* da davanti a dietro, fila per fila; il posto accanto all'autista prende l'ultimo numero */
export function rinumera(x) { let n = 0; const cambia = new Map(), v = c => { cambia.set(c, ++n); return n; }, file = x.file.map(r => r.map(c => num(c) ? v(c) : c)), davanti = x.davanti ? v(x.davanti) : 0; return { file, davanti, bloccati: x.bloccati.map(b => cambia.get(b)).filter(Boolean).sort((a, b) => a - b) }; }
export function verifica(x) {
  if (!Array.isArray(x.file) || !x.file.length) throw new Error('La piantina è vuota.'); if (x.file.length > MAX_FILE) throw new Error(`Al massimo ${MAX_FILE} file.`);
  if (x.file.some(r => r.length !== 5 || r.some(c => !num(c) && !(c in CASELLE)))) throw new Error('Ogni fila deve avere cinque caselle.');
  const p = posti(x), doppi = p.filter((n, i) => p.indexOf(n) !== i); if (!p.length) throw new Error('Serve almeno un posto.'); if (doppi.length) throw new Error(`Il posto ${doppi[0]} c’è due volte.`);
  const manca = Array.from({ length: p.length }, (_, i) => i + 1).find(n => !p.includes(n)); if (manca) throw new Error(`Manca il numero ${manca}: tocca «Rinumera» o correggi i numeri.`);
  if (x.bloccati.some(b => !p.includes(b))) throw new Error('È bloccato un posto che non c’è.'); return x;
}
const dove = x => { const m = new Map(); x.file.forEach((r, i) => r.forEach((c, j) => { if (num(c)) m.set(c, `${i}:${j}`); })); if (x.davanti) m.set(x.davanti, 'davanti'); return m; };
/* le corse aperte che userebbero questa piantina */
const corse = (s, d) => s.gite.filter(g => !g.chiusa && (!d.gita || g.id === d.gita)).flatMap(g => g.bus.filter(b => d.gita ? b.id === d.bus : b.mezzo === d.mezzo && !b.pianta).map(b => ({ g, b })));
/* che cosa succede a chi ha già prenotato: chi resterebbe senza posto blocca la pubblicazione, chi si ritrova spostato va avvisato */
export function effetti(s, d) {
  const nuovi = dove(d.pianta), ok = new Set(posti(d.pianta).filter(n => !d.pianta.bloccati.includes(n))), senza = [], spostati = [];
  for (const { g, b } of corse(s, d)) { const vecchi = dove(pianta(R.mezzoDi(s, b))); for (const p of R.sulBus(s, g.id, b.id)) { const via = p.posti.filter(n => !ok.has(n)), mossi = p.posti.filter(n => ok.has(n) && nuovi.get(n) !== vecchi.get(n)); if (via.length) senza.push({ p, g, posti: via }); if (mossi.length) spostati.push({ p, g, posti: mossi }); } for (const r of b.riservati || []) if (!ok.has(r.n)) senza.push({ p: { nome: 'Riservato DELGROSSO' }, g, posti: [r.n] }); }
  return { senza, spostati, corse: corse(s, d).length, posti: ok.size };
}
export const salvaBozza = (s, d, ctx) => R.esegui(s, ctx, '', n => { const t = nome(d.nome); if (t.length < 2) throw new Error('Dai un nome alla bozza.'); const gia = n.piante.find(x => x.nome.toLowerCase() === t.toLowerCase()), v = { ...structuredClone(d.pianta), nome: t, ora: ctx.ora, chi: ctx.chi }; if (gia) Object.assign(gia, v); else n.piante.push({ id: ctx.id, ...v }); return `Bozza della piantina: ${t}`; });
export const togliBozza = (s, d, ctx) => R.esegui(s, ctx, '', n => { const x = n.piante.find(x => x.id === d.id); if (!x) throw new Error('Bozza non trovata.'); n.piante = n.piante.filter(y => y !== x); return `Tolta la bozza ${x.nome}`; });
export const pubblica = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  verifica(d.pianta); const e = effetti(n, d); if (e.senza.length) { const x = e.senza[0]; throw new Error(`${x.p.nome} resterebbe senza ${x.posti.length === 1 ? 'il posto' : 'i posti'} ${x.posti.join(', ')} (${x.g.nome}). Prima cambia posto a chi è prenotato.`); }
  const v = structuredClone(d.pianta); if (d.gita) { const g = R.aperta(R.gitaDi(n, d.gita)), b = R.busDi(g, d.bus); b.pianta = v; return `Piantina solo per ${g.nome}: ${pl(e.posti, 'posto', 'posti')}`; }
  const m = R.mezzoDi(n, { mezzo: d.mezzo }); Object.assign(m, v); if (!v.davanti) m.davanti = undefined; return `Piantina di ${m.nome}: ${pl(e.posti, 'posto', 'posti')}`;
});
export const togliPianta = (s, d, ctx) => R.esegui(s, ctx, '', n => { const g = R.aperta(R.gitaDi(n, d.gita)), b = R.busDi(g, d.bus); if (!b.pianta) throw new Error('Questa gita usa già la piantina del bus.'); const e = effetti(n, { gita: g.id, bus: b.id, pianta: pianta(R.mezzoDi(n, { mezzo: b.mezzo })) }); if (e.senza.length) throw new Error(`${e.senza[0].p.nome} ha un posto che sulla piantina del bus non c’è.`); delete b.pianta; return `${g.nome}: torna la piantina del bus`; });

/* ---------- posto accanto all'autista ---------- */
export const FRONTE = { vendita: ['In vendita', 'I clienti lo possono prenotare'], chiuso: ['Chiuso', 'Si vede sulla piantina, ma non si prenota'], nascosto: ['Nascosto', 'Non compare: il bus conta un posto in meno'] };
export const fronte = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  if (d.stato && !FRONTE[d.stato]) throw new Error('Scelta non valida.'); const oggi = R.giornoDi(ctx.ora), sua = (g, b) => { const m = R.trova(n.mezzi, b.mezzo, 'Mezzo'); return b.pianta ? { ...m, ...b.pianta } : m; }, chi = (g, b, posto) => R.occupante(n, g.id, b.id, posto)?.nome || (b.riservati?.some(r => r.n === posto) ? 'DELGROSSO' : '');
  if (d.gita) { const g = R.aperta(R.gitaDi(n, d.gita)), b = R.busDi(g, d.bus), m = sua(g, b); if (!m.davanti) throw new Error('Su questo bus non c’è un posto accanto all’autista.'); const nuovo = d.stato || m.fronte || 'vendita', c = chi(g, b, m.davanti); if (nuovo !== 'vendita' && c) throw new Error(`Il posto ${m.davanti} è già di ${c}: prima cambiagli posto.`); if (d.stato) b.fronte = d.stato; else delete b.fronte; return `${g.nome}, posto accanto all’autista: ${FRONTE[nuovo][0].toLowerCase()}`; }
  const m = R.mezzoDi(n, { mezzo: d.mezzo }), era = m.fronte || 'vendita'; if (!m.davanti) throw new Error('Su questo bus non c’è un posto accanto all’autista.'); if (!d.stato) throw new Error('Scelta non valida.');
  /* le gite finite, e quelle dove il posto è già di qualcuno, restano com'erano */
  let ferme = 0; for (const g of n.gite) for (const b of g.bus) if (b.mezzo === m.id && !b.fronte) { const x = sua(g, b); if (!x.davanti) continue; const presa = d.stato !== 'vendita' && chi(g, b, x.davanti); if (g.chiusa || g.annullata || g.data < oggi || presa) { b.fronte = era; if (presa && !g.chiusa && !g.annullata && g.data >= oggi) ferme++; } }
  m.fronte = d.stato; return `${m.nome}, posto accanto all’autista: ${FRONTE[d.stato][0].toLowerCase()}${ferme ? `. ${pl(ferme, 'gita resta', 'gite restano')} com’era: il posto è già preso` : ''}`;
});

/* ---------- posti riservati ---------- */
export const riserva = (s, d, ctx) => R.esegui(s, ctx, '', n => { const g = R.aperta(R.gitaDi(n, d.gita)), b = R.busDi(g, d.bus), lib = new Set(R.postiLiberi(n, g.id, b.id)), v = [...new Set(d.posti)].sort((a, b) => a - b); if (!v.length) throw new Error('Tocca i posti da riservare.'); const no = v.filter(x => !lib.has(x)); if (no.length) throw new Error(`Non è libero: ${no.join(', ')}.`); b.riservati = [...(b.riservati || []), ...v.map(x => ({ n: x, nota: nome(d.nota) }))]; return `${g.nome}, riservati a DELGROSSO: ${v.join(', ')}`; });
export const liberaRiservato = (s, d, ctx) => R.esegui(s, ctx, '', n => { const g = R.aperta(R.gitaDi(n, d.gita)), b = R.busDi(g, d.bus); if (!(b.riservati || []).some(r => r.n === d.posto)) throw new Error('Il posto non è riservato.'); b.riservati = b.riservati.filter(r => r.n !== d.posto); return `${g.nome}, il posto ${d.posto} torna in vendita`; });

/* ---------- pagamento del cliente dal link ---------- */
/* paga tutto quello che resta: la cifra la decide il gestionale, mai la pagina */
export const pagaOnline = (s, d, ctx) => { const p = R.prenDi(s, d.pren), r = R.residuo(s, p); if (!PP.FONTI[d.fonte]) throw new Error('Scegli come pagare.'); if (s.registro.some(x => x.id === ctx.id)) return s; if (p.annullata) throw new Error('La prenotazione è annullata.'); if (!r) throw new Error('È già tutto pagato.'); if (PP.conto(s).some(t => t.pren === p.id && t.stato === 'IN_ATTESA')) throw new Error('C’è già un pagamento in attesa: aspetta che PayPal lo confermi.');
  const n = structuredClone(s); n.pp.conto.push({ ...PP.incassoFinto(p, ctx.ora, d.fonte), id: 'PROVA-L' + ctx.id.slice(0, 8), lordo: r, comm: PP.commProva(r) }); return PP.aggiorna(n, {}, ctx); };
/* il codice nel link apre solo quella prenotazione; quanto si paga lo decide il server */
export const linkPaga = (id, codice) => `https://www.delgrossoviaggi.it/paga.html#${encodeURIComponent(id)}.${encodeURIComponent(codice)}`;
export const LINK_ESEMPIO = 'https://www.delgrossoviaggi.it/paga.html#esempio';
/* si può mandare? '' se sì, altrimenti il motivo */
export function noLink(s, prenId, oggi) { const p = R.prenDi(s, prenId), g = R.gitaDi(s, p.gita); return p.annullata || g.annullata ? 'La prenotazione è annullata.' : !R.residuo(s, p) ? 'È già tutto pagato.' : g.data < oggi ? 'La gita è già partita: online non si può più pagare.' : ''; }
export const testoLink = (s, prenId, chi, link) => { const p = R.prenDi(s, prenId), g = R.gitaDi(s, p.gita), e = (R.residuo(s, p) / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR' }); return `Ciao ${p.nome.split(' ')[0]}! Sono ${chi} di DELGROSSO Viaggi.\nPer la gita «${g.nome}» di ${new Date(g.data + 'T12:00:00Z').toLocaleDateString('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })}: ${pl(p.posti.length, 'posto', 'posti')} (${p.posti.join(', ')}), da pagare ${e}.\nPuoi pagare online con carta (anche prepagata), PayPal, Apple Pay o Google Pay da qui:\n${link}\nAppena paghi ricevi la conferma. Grazie!`; };

/* ---------- archivio dei file ---------- */
export const CARTELLE = ['Fatture', 'Scontrini', 'Documenti dei bus', 'Contratti', 'Altro'];
export const archivia = (s, d, ctx) => R.esegui(s, ctx, '', n => { const t = nome(d.nome); if (t.length < 2) throw new Error('Dai un nome al file.'); if (!CARTELLE.includes(d.cartella)) throw new Error('Scegli la cartella.'); if (!/^data:(image\/(jpeg|png|webp)|application\/pdf);base64,/.test(d.dati || '')) throw new Error('Vanno bene foto e PDF.'); if (d.dati.length > 1.6e6) throw new Error('Il file è troppo grande per la prova: massimo circa 1 MB.'); if (d.gita) R.gitaDi(n, d.gita); if (d.mezzo) R.mezzoDi(n, d); n.archivio.push({ id: ctx.id, nome: t, cartella: d.cartella, gita: d.gita || '', mezzo: d.mezzo || '', dati: d.dati, ora: ctx.ora, chi: ctx.chi }); return `Archiviato: ${t}`; });
export const togliFile = (s, d, ctx) => R.esegui(s, ctx, '', n => { const x = n.archivio.find(x => x.id === d.id); if (!x) throw new Error('File non trovato.'); n.archivio = n.archivio.filter(y => y !== x); return `Tolto dall’archivio: ${x.nome}`; });
