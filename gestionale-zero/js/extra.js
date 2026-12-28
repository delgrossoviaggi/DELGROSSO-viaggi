/* QUELLO CHE NEL DATABASE ATTUALE NON HA UN POSTO: capigruppo, ritorno in un altro giorno, messaggi già mandati, avvisi, traguardo, saldo della banca.
   Sta in una tabella sola, `dg_zero_extra`: una chiave per gita (g:), corsa (b:), prenotazione (p:) e una per le impostazioni (imp). Qui nessuna rete.
   `proietta` dice che cosa andrebbe scritto per uno stato, `applica` rimette dentro quello che è stato letto. */
export const PUBBLICATA = 'Pubblicata: ';
/* le voci del controllo del bus, come si chiamano nel database */
export const CONTROLLI = { luci: 'luci', gomme: 'pneumatici', aria: 'climatizzazione', porte: 'porte', bagagliaio: 'bagagliaio', estintore: 'estintore', documenti: 'documentazione', pulizia: 'pulizia', carburante: 'carburante' };
export const chiaveDoppia = k => 'doppia:' + k.split(',').map(x => x.slice(0, 8)).join('-');
export const INCLUSI = ['Viaggio in autobus GT'];

const GITA = ['fine', 'rientro', 'foto', 'sfondo', 'finita', 'finitaAutore', 'orari', 'allegataDati', 'partiti'], PREN = ['gruppo', 'trattenuto', 'postiPrima'], CORSA = ['cambiato'], IMP = ['traguardo', 'banca', 'bancaIl'];
const prendi = (o, campi) => Object.fromEntries(campi.filter(k => o?.[k] && !(typeof o[k] === 'object' && !Object.keys(o[k]).length)).map(k => [k, o[k]]));
/* sempre le stesse chiavi nello stesso ordine: due valori uguali si scrivono uguali, comunque li restituisca il database */
const fermo = x => Array.isArray(x) ? x.map(fermo) : x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().filter(k => x[k] !== undefined).map(k => [k, fermo(x[k])])) : x;
export function proietta(s) {
  const m = new Map(), metti = (k, v) => { if (Object.keys(v).length) m.set(k, fermo(v)); };
  for (const g of s.gite) { const x = prendi(g, GITA); if (x.fine === g.data) delete x.fine; if (g.inclusi && g.inclusi.join('|') !== INCLUSI.join('|')) x.inclusi = g.inclusi; metti('g:' + g.id, x); for (const b of g.bus) metti('b:' + b.id, prendi(b, CORSA)); }
  for (const p of s.prenotazioni) { const x = prendi(p, PREN), i = s.inviati?.[p.id]; if (i && Object.keys(i).length) x.inviati = i; metti('p:' + p.id, x); }
  const spenti = Object.keys(s.avvisi || {}).filter(k => s.avvisi[k] === false); metti('imp', { ...prendi(s.imp, IMP), ...(spenti.length ? { spenti } : {}) }); return m;
}
/* che cosa è cambiato fra due stati: [{chiave, valore}]. Una chiave che non serve più diventa vuota */
export function cambiate(prima, dopo) { const a = proietta(prima), b = proietta(dopo), out = []; for (const k of new Set([...a.keys(), ...b.keys()])) { const x = b.get(k) || {}; if (JSON.stringify(a.get(k) || {}) !== JSON.stringify(x)) out.push({ chiave: k, valore: x }); } return out; }
/* righe = null: la tabella non c'è ancora. s.extra resta null e chi scrive lo dice */
const IMMAGINE = /^(https:\/\/[a-z0-9]+\.supabase\.co\/storage\/[^\s"'<>\\()]+|data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+)$/;
/* anche questi testi finiscono nelle pagine: si ripuliscono come gli altri, e le immagini valgono solo dal nostro deposito */
const sano = (x, pulisci, k = '') => typeof x === 'string' ? k === 'foto' || k === 'finita' ? IMMAGINE.test(x) ? x : '' : k === 'allegataDati' ? x : pulisci(x) : Array.isArray(x) ? x.map(y => sano(y, pulisci)) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, y]) => [pulisci(k), sano(y, pulisci, k)])) : x;
export function applica(s, righe, pulisci = x => x) {
  if (!righe) { s.extra = null; return s; } const V = new Map(righe.map(r => [r.chiave, sano(r.valore || {}, pulisci)])); s.extra = Object.fromEntries(righe.map(r => [r.chiave, r.versione])); s.imp ||= {};
  for (const g of s.gite) { const x = V.get('g:' + g.id); if (x) { Object.assign(g, prendi(x, GITA)); if (Array.isArray(x.inclusi)) g.inclusi = x.inclusi; if (g.fine && g.fine < g.data) delete g.fine; } for (const b of g.bus) Object.assign(b, prendi(V.get('b:' + b.id), CORSA)); }
  for (const p of s.prenotazioni) { const x = V.get('p:' + p.id); if (!x) continue; Object.assign(p, prendi(x, PREN)); if (x.inviati) s.inviati[p.id] = { ...x.inviati }; /* i posti possono essere cambiati dal gestionale attuale: nomi e appello non vanno oltre */ if (p.gruppo) { p.gruppo.nomi = (p.gruppo.nomi || []).slice(0, p.posti.length); p.gruppo.su = p.salito ? p.posti.map((_, i) => i) : (p.gruppo.su || []).filter(i => i < p.posti.length); } }
  const i = V.get('imp') || {}; Object.assign(s.imp, prendi(i, IMP)); for (const k of i.spenti || []) s.avvisi[k] = false; return s;
}
