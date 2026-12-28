/* DATI FINTI. Nessun collegamento al database vero: tutto resta nel browser di chi prova. Persone, numeri e importi sono inventati.
   Le piantine sono i modelli GT53 e GT63 già usati dal sito. Quando il gestionale sarà pronto, questo file verrà sostituito dal collegamento ai dati veri. */
import * as R from './regole.js';
import * as M from './gestione.js';
import { prova } from './paypal.js';
import { provaUfficio } from './ufficio.js';
import { provaStorico } from './anni.js';
import { nuovoGruppo, scriviNomi } from './gruppi.js';
export const OPERATORI = ['Nicola', 'Raffaele'];
const file = (prima, resto) => { const out = []; let n = 1; const f = k => Array.from({ length: k }, () => out.push([n++, n++, 'aisle', n++, n++])); f(7); out.push([n++, n++, 'empty', 'empty', 'door']); if (prima) out.push([n++, n++, 'empty', 'empty', 'empty']); f(resto); out.push([n++, n++, n++, n++, n++]); return out; };
export const MEZZI = [
  { id: 'rosso', nome: 'GT 63 rosso', breve: 'Rosso', livrea: 'rossa', km: 412300, foto: 'img/rosso.jpg', davanti: 64, file: file(false, 7) },
  { id: 'bianco', nome: 'GT 63 bianco', breve: 'Bianco', livrea: 'bianca', km: 388750, foto: 'img/bianco.jpg', davanti: 64, file: file(false, 7) },
  { id: 'gt53', nome: 'GT 53', breve: 'GT 53', livrea: 'grigia', assi: 2, km: 736900, foto: 'img/bus-grigio.webp', file: file(true, 4) },
  { id: 'limo', nome: 'Limousine Bus', breve: 'Limousine', livrea: 'limo', soloNoleggio: true, postiDichiarati: 30, km: 201400, foto: 'img/bus-limo.webp', file: [] }
];
const NOMI = 'Marta Colasante,Luca Ferrante,Sara Montuori,Piero Lombardi,Elena Rinaldi,Dario Santoro,Rita Palmieri,Ugo Marchetti,Carla Benedetti,Nino Caputo,Ada Fontana,Leo Martelli,Gina Orlando,Aldo Pellegrini,Teresa Villani,Mimmo Grieco,Ilaria Sforza,Rocco De Santis,Bianca Moretti,Franco Leone,Nadia Costa,Vito Gentile,Lucia Serra,Paolo Riva,Dora Bassi,Enzo Greco'.split(',');
export function crea(oggi) {
  let s = { operatori: OPERATORI, mezzi: structuredClone(MEZZI), autisti: [{ id: 'a1', nome: 'Autista di prova 1' }, { id: 'a2', nome: 'Autista di prova 2' }], noleggi: [], scadenze: [], fermi: [], imp: { kmLitro: 3.3, gasolio: 170 }, gite: [], prenotazioni: [], movimenti: [], attesa: [], consensi: {}, registro: [] }, k = 0;
  const F = [['San Severo', '05:30', 'Stazione'], ['Apricena', '05:50', 'Villa comunale'], ['San Nicandro', '06:10', 'Piazza centrale'], ['Foggia', '06:45', 'Casello autostradale']];
  const G = (id, nome, g, prezzo, mezzi, costi, extra = {}) => s.gite.push({ id, nome, data: R.piuGiorni(oggi, g), prezzo, costi, minimo: 40, fermate: F.map(([nome, ora, luogo]) => ({ nome, ora, luogo })), bus: mezzi.map((m, i) => ({ id: 'b' + (i + 1), mezzo: m })), pagamentoIntero: false, chiusa: false, finta: true, previsti: { Carburante: Math.round(costi * .5), Pedaggi: Math.round(costi * .15), Autista: costi - Math.round(costi * .5) - Math.round(costi * .15) }, inclusi: ['Viaggio in autobus GT', 'Colazione a bordo'], autista: mezzi[0] === 'bianco' ? 'a2' : 'a1', ...extra });
  G('napoli', 'Napoli e San Gregorio', 2, 3500, ['rosso'], 118000);
  G('roma', 'Roma, giornata libera', 9, 5000, ['bianco'], 152000);
  G('neve', 'Campitello sulla neve', 16, 3000, ['rosso', 'bianco'], 172000, { pagamentoIntero: true });
  G('venezia', 'Carnevale di Venezia', 41, 9500, ['gt53'], 310000);
  G('salerno', 'Luci d’artista a Salerno', -3, 3000, ['bianco'], 98000);
  s.gite[1].fermate.push({ nome: 'San Giovanni Rotondo', ora: '05:10', luogo: 'Ospedale', prezzo: 6000 });
  const ora = (g, h) => R.piuGiorni(oggi, g) + `T0${h % 9}:${String(h * 7 % 60).padStart(2, '0')}:00Z`, ctx = (g, chi) => ({ id: 'd' + (++k), chi: chi || OPERATORI[k % 3 ? 0 : 1], ora: ora(g, k) });
  /* lascia ogni tanto un posto vuoto, come succede davvero */
  const metti = (gita, bus, quante, giorni, stato) => { for (let i = 0; i < quante; i++) {
    const lib = R.postiLiberi(s, gita, bus), n = Math.min([2, 4, 1, 3, 2, 5, 2, 3][(i * 5 + quante) % 8], lib.length); if (!n) break;
    const g = R.gitaDi(s, gita), st = stato(i), quando = st === 0 && i % 7 ? -(i % 2)  : -Math.max(0, Math.round(giorni * (1 - i / quante))), c = ctx(g.pagamentoIntero && !st ? 0 : quando), j = (i * 3 + k) % NOMI.length;
    s = R.prenota(s, { gita, bus, nome: NOMI[j], consenso: j % 3 !== 1, tel: gita === 'napoli' && i === 5 ? '' : '555 01' + String(10 + j), fermata: g.fermate[(i * 3 + n) % g.fermate.length].nome, posti: i % 5 === 4 && lib.length > n + 2 ? lib.slice(1, n + 1) : R.vicini(s, gita, bus, n) }, c);
    const p = R.prenDi(s, c.id), q = st === 2 ? p.totale : st === 1 ? 1000 * n : 0;
    if (q) s = R.incassa(s, { pren: p.id, cent: q, metodo: ['Contanti', 'Contanti', 'POS', 'Bonifico'][i % 4] }, ctx(quando));
  } };
  metti('napoli', 'b1', 20, 24, i => i % 7 === 6 ? 0 : i % 5 === 3 ? 1 : 2); metti('roma', 'b1', 13, 16, i => i % 6 === 5 ? 0 : i % 3 === 1 ? 1 : 2);
  metti('neve', 'b1', 22, 12, i => i % 11 === 10 ? 0 : 2); metti('neve', 'b2', 5, 3, () => 2); metti('venezia', 'b1', 5, 9, i => i % 2 ? 1 : 2); metti('salerno', 'b1', 17, 28, () => 2);
  const sp = (gita, categoria, cent, metodo, g) => { s = R.spesa(s, { gita, categoria, cent, metodo }, ctx(g)); };
  sp('salerno', 'Carburante', 38000, 'POS', -3); sp('salerno', 'Pedaggi', 11200, 'POS', -3); sp('salerno', 'Autista', 15000, 'Contanti', -3); sp('salerno', 'Parcheggio', 6000, 'Contanti', -3); sp('napoli', 'Parcheggio', 7000, 'Contanti', -1);
  s = R.annulla(s, { pren: R.attive(s, 'roma')[2].id }, ctx(0));
  s = R.inAttesa(s, { gita: 'neve', nome: 'Silvia Donati', tel: '555 0190', quanti: 3 }, ctx(-1)); s = R.inAttesa(s, { gita: 'napoli', nome: 'Oreste Bruni', tel: '555 0191', quanti: 2 }, ctx(0));
  const c = Math.floor(R.cassa(s, 'Raffaele') / 20000) * 10000; if (c > 0) s = R.consegna(s, { a: 'Nicola', cent: c }, ctx(0, 'Raffaele'));
  /* contabilità, flotta e scadenze di prova */
  const mv = (tipo, categoria, cent, metodo, g, o = {}) => { s = M.registra(s, { tipo, categoria, cent, metodo, giorno: R.piuGiorni(oggi, g), ...o }, ctx(g)); };
  for (const [g, e, u] of [[-152, 410000, 268000], [-121, 655000, 371000], [-92, 520000, 402000], [-61, 388000, 291000], [-33, 742000, 455000]]) { mv('entrata', 'Noleggio', Math.round(e * .7), 'Bonifico', g, { nota: 'Noleggi del mese' }); mv('entrata', 'Limousine Bus', Math.round(e * .3), 'Bonifico', g - 2, { nota: 'Feste ed eventi' }); mv('spesa', 'Carburante', Math.round(u * .55), 'POS', g, { nota: 'Rifornimenti del mese' }); mv('spesa', 'Stipendi', Math.round(u * .45), 'Bonifico', g - 1); }
  mv('spesa', 'Officina', 46000, 'Bonifico', -6, { mezzo: 'rosso', nota: 'Pastiglie freni', iva: 22 }); mv('spesa', 'Pubblicità', 6000, 'POS', -5, { nota: 'Volantini', iva: 22 }); mv('spesa', 'Ufficio', 4500, 'POS', -8);
  const nl = (cliente, percorso, mezzo, da, a, importo, confermato, g) => { const c = ctx(g); s = M.salvaNoleggio(s, { cliente, tel: '555 0170', percorso, mezzo, da: R.piuGiorni(oggi, da), a: R.piuGiorni(oggi, a), importo, confermato }, c); return c.id; };
  const n1 = nl('Scuola di prova', 'San Severo, Matera', 'gt53', 11, 11, 95000, true, -9); s = M.incassaNoleggio(s, { id: n1, cent: 30000, metodo: 'Bonifico' }, ctx(-4)); nl('Festa di prova', 'Giro serale, San Severo', 'limo', 5, 5, 60000, true, -3); nl('Società sportiva di prova', 'San Severo, Pescara', 'bianco', 22, 23, 140000, false, -1);
  const sc = (tipo, g, ogni, o) => { s = M.nuovaScadenza(s, { tipo, data: R.piuGiorni(oggi, g), ogni, ...o }, ctx(-9)); };
  sc('Estintori', -4, 6, { mezzo: 'rosso' }); sc('Revisione', 7, 12, { mezzo: 'bianco' }); sc('Pagamento', 12, 0, { nota: 'Saldo hotel di prova', importo: 45000 }); sc('Assicurazione', 26, 12, { mezzo: 'rosso', importo: 180000 }); sc('Tachigrafo', 48, 24, { mezzo: 'gt53' }); sc('CQC', 63, 60, { autista: 'a2' }); sc('Revisione', 118, 12, { mezzo: 'rosso' }); sc('Bollo', 95, 12, { mezzo: 'gt53' }); sc('Revisione', 171, 12, { mezzo: 'limo' });
  s = M.fermaMezzo(s, { mezzo: 'gt53', da: R.piuGiorni(oggi, 3), a: R.piuGiorni(oggi, 5), motivo: 'Tagliando in officina' }, ctx(-1));
  return provaVendita(provaStorico(provaUfficio(prova(s, oggi), oggi), oggi), oggi);
}
/* un gruppo e una fila d'attesa inventati */
function provaVendita(s, oggi) {
  if (s.venditaProva) return s; let n = structuredClone(s); n.venditaProva = true; const c = (id, k) => ({ id, chi: 'Nicola', ora: R.piuGiorni(oggi, -k) + 'T10:00:00Z' });
  try { n = nuovoGruppo(n, { gita: 'venezia', nome: 'Scuola di prova', tipo: 'Scuola', referente: 'Paola Esempio', tel: '555 0190', quanti: 20, gratis: 2, prezzo: 8000, entro: R.piuGiorni(oggi, 20), fermata: 'Foggia' }, c('gruppo1', 6)); n = R.incassa(n, { pren: 'gruppo1', cent: 40000, metodo: 'Bonifico' }, c('gruppo1a', 4)); n = scriviNomi(n, { pren: 'gruppo1', testo: 'Alice Prova\nBruno Prova\nCarla Prova\nDiego Prova\nElena Prova\nFabio Prova' }, c('gruppo1n', 3)); } catch { /* la prova di chi ha già cambiato tutto resta com'è */ }
  for (const [id, nome, quanti, k] of [['att1', 'Rita Attesa', 12, 3], ['att2', 'Sandro Attesa', 2, 2]]) if (n.gite.some(g => g.id === 'napoli' && !g.chiusa)) n = R.inAttesa(n, { gita: 'napoli', nome, tel: '555 019' + quanti % 9, quanti }, c(id, k)); return n;
}
const K = 'dg-zero-demo-5';
export function apri(oggi) { try { const x = JSON.parse(localStorage.getItem(K)); if (x?.s?.noleggi) { for (const m of x.s.mezzi) m.davanti ??= MEZZI.find(z => z.id === m.id)?.davanti; return provaVendita(provaStorico(provaUfficio(prova(x.s, oggi), oggi), oggi), oggi); } } catch {} return crea(oggi); }
export function salva(oggi, s) { try { localStorage.setItem(K, JSON.stringify({ oggi, s })); return true; } catch { return false; } }
export const azzera = () => { try { localStorage.removeItem(K); } catch {} };
