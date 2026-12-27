/* DATI FINTI. Nessun collegamento al database vero: qui tutto resta nel browser di chi prova.
   Quando il gestionale sarà pronto, questo file verrà sostituito dal collegamento a Supabase. */
import * as R from './regole.js';
export const OPERATORI = ['Nicola', 'Raffaele'];
const NOMI = 'Marta Esempio,Luca Prova,Famiglia Finta,Sara Modello,Piero Campione,Gruppo Demo,Elena Saggio,Dario Esempio,Rita Prova,Ugo Finto,Carla Modello,Nino Campione,Ada Saggio,Leo Demo,Gina Esempio,Aldo Prova'.split(',');
export function crea(oggi) {
  let s = { operatori: OPERATORI, gite: [], prenotazioni: [], movimenti: [], registro: [] }, k = 0;
  const F = [{ nome: 'San Severo' }, { nome: 'Apricena' }, { nome: 'Foggia' }];
  const G = (id, nome, g, prezzo, posti, extra = {}) => s.gite.push({ id, nome, data: R.piuGiorni(oggi, g), prezzo, posti, fermate: F.map(f => ({ ...f })), pagamentoIntero: false, chiusa: false, ...extra });
  G('g1', 'Napoli e San Gregorio', 2, 3500, 53); G('g2', 'Roma, giornata libera', 9, 5000, 53, { fermate: [...F, { nome: 'San Giovanni Rotondo', prezzo: 6000 }] });
  G('g3', 'Campitello sulla neve', 16, 3000, 57, { pagamentoIntero: true }); G('g4', 'Mercatini di Salerno', -2, 3000, 53);
  const ora = g => R.piuGiorni(oggi, g) + 'T09:00:00Z', op = () => OPERATORI[k % 2], ctx = g => ({ id: 'd' + (++k), chi: op(), ora: ora(g) });
  const metti = (gita, quante, giorni) => {
    for (let i = 0; i < quante; i++) {
      const n = [2, 4, 1, 3, 2, 5][i % 6], g = R.gitaDi(s, gita), c = ctx(-giorni - (i % 3));
      s = R.prenota(s, { gita, nome: NOMI[(i + k) % NOMI.length], tel: '555 01' + String(10 + i), fermata: g.fermate[i % g.fermate.length].nome, posti: R.postiLiberi(s, gita).slice(i % 4 === 3 ? 1 : 0).slice(0, n) }, c);
      const p = R.prenDi(s, c.id), quota = gita === 'g4' || i % 4 < 2 ? p.totale : i % 4 === 2 ? Math.round(p.totale / 200) * 100 : 0;
      if (quota) s = R.incassa(s, { pren: p.id, cent: quota, metodo: R.METODI[i % 5 === 0 ? 1 : 0] }, ctx(-giorni));
    }
  };
  metti('g1', 14, 4); metti('g2', 8, 1); metti('g3', 4, 0); metti('g4', 11, 9);
  s = R.spesa(s, { gita: 'g4', categoria: 'Carburante', cent: 21000, metodo: 'POS' }, ctx(-2));
  s = R.spesa(s, { gita: 'g4', categoria: 'Parcheggio', cent: 4500, metodo: 'Contanti' }, ctx(-2));
  const a = R.attive(s, 'g2')[1]; s = R.annulla(s, { pren: a.id }, ctx(0));
  return s;
}
const K = 'dg-zero-demo-1';
export function apri(oggi) { try { const x = JSON.parse(localStorage.getItem(K)); if (x && x.oggi === oggi) return x.s; } catch {} return crea(oggi); }
export function salva(oggi, s) { try { localStorage.setItem(K, JSON.stringify({ oggi, s })); } catch {} }
