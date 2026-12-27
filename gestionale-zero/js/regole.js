/* REGOLE del nuovo gestionale. Nessuna schermata e nessun database qui dentro: solo regole, provate da tests/gestionale-zero.mjs.
   Gli importi sono sempre in CENTESIMI interi, così i conti tornano al centesimo.
   Ogni operazione riceve lo stato e ne restituisce uno nuovo; se una regola non è rispettata lancia un errore e non cambia niente. */
export const METODI = ['Contanti', 'POS', 'Bonifico'];
export const CATEGORIE = ['Carburante', 'Pedaggi', 'Parcheggio', 'Autista', 'Ingressi e guide', 'Altro'];

/* ---------- letture ---------- */
export const giornoDi = iso => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
export const piuGiorni = (g, n) => { const d = new Date(g + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const giorniTra = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const trova = (lista, id, nome) => { const x = lista.find(v => v.id === id); if (!x) throw new Error(nome + ' non trovata.'); return x; };
export const gitaDi = (s, id) => trova(s.gite, id, 'Gita');
export const prenDi = (s, id) => trova(s.prenotazioni, id, 'Prenotazione');
export const attive = (s, gitaId) => s.prenotazioni.filter(p => p.gita === gitaId && !p.annullata);
export const occupante = (s, gitaId, posto) => attive(s, gitaId).find(p => p.posti.includes(posto)) || null;
export function postiLiberi(s, gitaId, tranne = '') {
  const g = gitaDi(s, gitaId), presi = new Set(attive(s, gitaId).filter(p => p.id !== tranne).flatMap(p => p.posti));
  return Array.from({ length: g.posti }, (_, i) => i + 1).filter(n => !presi.has(n));
}
/* il pagato non è un numero salvato: si ricava sempre dai movimenti, quindi non può essere diverso dalla cassa */
export const pagato = (s, prenId) => s.movimenti.reduce((a, m) => a + (m.pren !== prenId ? 0 : m.tipo === 'incasso' ? m.cent : m.tipo === 'rimborso' ? -m.cent : 0), 0);
export const residuo = (s, p) => p.annullata ? 0 : Math.max(0, p.totale - pagato(s, p.id));
export function statoPag(s, p) { const x = pagato(s, p.id); return x >= p.totale ? 'pagato' : x > 0 ? 'acconto' : 'dapagare'; }
/* senza acconto i posti si possono liberare dopo 2 giorni (1 se la gita chiede il pagamento intero) */
export function scaduta(s, p, oggi) {
  if (p.annullata || p.totale <= 0 || pagato(s, p.id) > 0) return false;
  const g = gitaDi(s, p.gita), d = giorniTra(giornoDi(p.creata), oggi);
  return g.pagamentoIntero ? d >= 1 : d > 2;
}
export const prezzoDi = (g, fermata) => { const f = g.fermate.find(x => x.nome === fermata); return f && f.prezzo != null ? f.prezzo : g.prezzo; };
export function contoGita(s, gitaId) {
  const ps = attive(s, gitaId), ids = new Set(s.prenotazioni.filter(p => p.gita === gitaId).map(p => p.id));
  const somma = f => s.movimenti.filter(f).reduce((a, m) => a + m.cent, 0);
  const incassato = somma(m => m.tipo === 'incasso' && ids.has(m.pren)) - somma(m => m.tipo === 'rimborso' && ids.has(m.pren));
  const spese = somma(m => m.tipo === 'spesa' && m.gita === gitaId);
  return { persone: ps.reduce((a, p) => a + p.posti.length, 0), incassato, spese, margine: incassato - spese, daIncassare: ps.reduce((a, p) => a + residuo(s, p), 0) };
}
/* contanti in mano a un operatore: solo contanti, comprese le consegne tra colleghi. I pagamenti online non passano dalle casse */
export const cassa = (s, op) => s.movimenti.reduce((a, m) => {
  if (m.tipo === 'consegna') return a + (m.a === op ? m.cent : 0) - (m.chi === op ? m.cent : 0);
  if (m.metodo !== 'Contanti' || m.chi !== op) return a;
  return a + (m.tipo === 'incasso' ? m.cent : -m.cent);
}, 0);
export const perFermata = (s, gitaId) => gitaDi(s, gitaId).fermate.map(f => ({ ...f, lista: attive(s, gitaId).filter(p => p.fermata === f.nome) }));
export function daFare(s, oggi) {
  const out = [];
  for (const p of s.prenotazioni) {
    const g = gitaDi(s, p.gita), k = giorniTra(oggi, g.data);
    if (p.annullata) { if (pagato(s, p.id) > 0 && !p.trattenuto) out.push({ tipo: 'rimborso', p, g, cent: pagato(s, p.id) }); continue; }
    if (g.chiusa || k < 0) continue;
    if (scaduta(s, p, oggi)) out.push({ tipo: 'scaduta', p, g, cent: residuo(s, p) });
    else if (k <= 3 && residuo(s, p) > 0) out.push({ tipo: 'saldo', p, g, cent: residuo(s, p) });
  }
  for (const g of s.gite) if (!g.chiusa && g.data < oggi) out.push({ tipo: 'chiudi', g });
  return out;
}

/* ---------- operazioni ---------- */
const importo = c => { if (!Number.isInteger(c) || c <= 0) throw new Error('Scrivi un importo valido.'); return c; };
const metodo = m => { if (!METODI.includes(m)) throw new Error('Scegli come sono stati pagati.'); return m; };
const operatore = (s, o) => { if (!s.operatori.includes(o)) throw new Error('Operatore non riconosciuto.'); return o; };
const aperta = g => { if (g.chiusa) throw new Error('La gita è chiusa: riaprila per modificarla.'); return g; };
function controllaPosti(s, g, posti, tranne) {
  if (!posti.length) throw new Error('Scegli almeno un posto.');
  if (new Set(posti).size !== posti.length) throw new Error('Un posto è stato scelto due volte.');
  const liberi = new Set(postiLiberi(s, g.id, tranne)), no = posti.filter(n => !liberi.has(n));
  if (no.length) throw new Error('Posto già occupato o inesistente: ' + no.join(', ') + '.');
  return [...posti].sort((a, b) => a - b);
}
/* ctx = { chi, ora, id }: chi lo fa, quando, e un codice unico. Lo stesso codice due volte (doppio tocco) non registra due volte */
function esegui(s, ctx, testo, fn) {
  operatore(s, ctx.chi);
  if (s.registro.some(r => r.id === ctx.id)) return s;
  const n = structuredClone(s); const t = fn(n);
  n.registro.unshift({ id: ctx.id, ora: ctx.ora, chi: ctx.chi, testo: t || testo });
  return n;
}
export const prenota = (s, d, ctx) => esegui(s, ctx, '', n => {
  const g = aperta(gitaDi(n, d.gita)), nome = String(d.nome || '').trim().replace(/\s+/g, ' ');
  if (nome.length < 2) throw new Error('Scrivi il nome del cliente.');
  if (!g.fermate.some(f => f.nome === d.fermata)) throw new Error('Scegli la fermata.');
  const posti = controllaPosti(n, g, d.posti);
  n.prenotazioni.push({ id: ctx.id, gita: g.id, nome, tel: String(d.tel || '').trim(), fermata: d.fermata, posti, totale: prezzoDi(g, d.fermata) * posti.length, creata: ctx.ora, annullata: false, salito: false });
  return `Prenotazione di ${nome}, ${g.nome}, posti ${posti.join(', ')}`;
});
export const incassa = (s, d, ctx) => esegui(s, ctx, '', n => {
  const p = prenDi(n, d.pren); if (p.annullata) throw new Error('La prenotazione è annullata.');
  if (importo(d.cent) > residuo(n, p)) throw new Error('L’importo supera quanto resta da pagare.');
  n.movimenti.push({ id: ctx.id, tipo: 'incasso', pren: p.id, cent: d.cent, metodo: metodo(d.metodo), chi: ctx.chi, ora: ctx.ora });
  return `Incasso da ${p.nome}`;
});
export const rimborsa = (s, d, ctx) => esegui(s, ctx, '', n => {
  const p = prenDi(n, d.pren);
  if (importo(d.cent) > pagato(n, p.id)) throw new Error('Non puoi restituire più di quanto ha pagato.');
  n.movimenti.push({ id: ctx.id, tipo: 'rimborso', pren: p.id, cent: d.cent, metodo: metodo(d.metodo), chi: ctx.chi, ora: ctx.ora });
  return `Rimborso a ${p.nome}`;
});
export const annulla = (s, d, ctx) => esegui(s, ctx, '', n => {
  const p = prenDi(n, d.pren); aperta(gitaDi(n, p.gita)); if (p.annullata) throw new Error('È già annullata.');
  p.annullata = true; p.trattenuto = !!d.trattieni;
  return `Annullata la prenotazione di ${p.nome}, posti ${p.posti.join(', ')} liberi`;
});
export const cambiaPosti = (s, d, ctx) => esegui(s, ctx, '', n => {
  const p = prenDi(n, d.pren), g = aperta(gitaDi(n, p.gita)); if (p.annullata) throw new Error('La prenotazione è annullata.');
  if (d.posti.length !== p.posti.length) throw new Error(`Scegli ${p.posti.length} posti.`);
  const prima = p.posti; p.posti = controllaPosti(n, g, d.posti, p.id);
  return `${p.nome}: posti da ${prima.join(', ')} a ${p.posti.join(', ')}`;
});
/* sposta su un'altra gita: tiene gli stessi posti se liberi, altrimenti i primi vicini; i pagamenti seguono la prenotazione */
export const sposta = (s, d, ctx) => esegui(s, ctx, '', n => {
  const p = prenDi(n, d.pren), da = aperta(gitaDi(n, p.gita)), a = aperta(gitaDi(n, d.gita)); if (p.annullata) throw new Error('La prenotazione è annullata.');
  if (da.id === a.id) throw new Error('È già su questa gita.');
  if (!a.fermate.some(f => f.nome === d.fermata)) throw new Error('Scegli la fermata della nuova gita.');
  const nuovo = prezzoDi(a, d.fermata) * p.posti.length;
  if (nuovo < pagato(n, p.id)) throw new Error('Ha già pagato più del prezzo della nuova gita: registra prima il rimborso.');
  const lib = postiLiberi(n, a.id), k = p.posti.length;
  if (lib.length < k) throw new Error('Non ci sono abbastanza posti liberi.');
  let posti = p.posti.every(x => lib.includes(x)) ? p.posti : lib.slice(0, k);
  if (posti !== p.posti) for (let i = 0; i + k <= lib.length; i++) if (lib[i + k - 1] - lib[i] === k - 1) { posti = lib.slice(i, i + k); break; }
  Object.assign(p, { gita: a.id, fermata: d.fermata, posti: [...posti], totale: nuovo, salito: false });
  return `${p.nome} spostato da ${da.nome} a ${a.nome}, posti ${posti.join(', ')}`;
});
export const segnaSalito = (s, d, ctx) => esegui(s, ctx, '', n => { const p = prenDi(n, d.pren); aperta(gitaDi(n, p.gita)); if (p.annullata) throw new Error('La prenotazione è annullata.'); p.salito = !p.salito; return `${p.nome}: ${p.salito ? 'salito' : 'non ancora salito'}`; });
export const spesa = (s, d, ctx) => esegui(s, ctx, '', n => {
  const g = aperta(gitaDi(n, d.gita)); if (!CATEGORIE.includes(d.categoria)) throw new Error('Scegli il tipo di spesa.');
  n.movimenti.push({ id: ctx.id, tipo: 'spesa', gita: g.id, categoria: d.categoria, cent: importo(d.cent), metodo: metodo(d.metodo), chi: ctx.chi, ora: ctx.ora });
  return `Spesa ${d.categoria.toLowerCase()}, ${g.nome}`;
});
export const consegna = (s, d, ctx) => esegui(s, ctx, '', n => {
  operatore(n, d.a); if (d.a === ctx.chi) throw new Error('Scegli il collega.');
  if (importo(d.cent) > cassa(n, ctx.chi)) throw new Error('Non hai così tanti contanti in cassa.');
  n.movimenti.push({ id: ctx.id, tipo: 'consegna', cent: d.cent, metodo: 'Contanti', chi: ctx.chi, a: d.a, ora: ctx.ora });
  return `Contanti consegnati a ${d.a}`;
});
export const nuovaGita = (s, d, ctx) => esegui(s, ctx, '', n => {
  const nome = String(d.nome || '').trim(), fermate = d.fermate.map(f => String(f).trim()).filter(Boolean);
  if (nome.length < 2) throw new Error('Scrivi la destinazione.');
  if (!/^\d{4}-\d\d-\d\d$/.test(d.data) || d.data < giornoDi(ctx.ora)) throw new Error('Scegli una data da oggi in poi.');
  if (!fermate.length) throw new Error('Scrivi almeno una fermata.');
  if (!(Number.isInteger(d.posti) && d.posti > 0 && d.posti <= 90)) throw new Error('Numero di posti non valido.');
  n.gite.push({ id: ctx.id, nome, data: d.data, prezzo: importo(d.prezzo), posti: d.posti, fermate: [...new Set(fermate)].map(f => ({ nome: f })), pagamentoIntero: !!d.pagamentoIntero, chiusa: false });
  return `Nuova gita: ${nome}`;
});
export const chiudiGita = (s, d, ctx) => esegui(s, ctx, '', n => { const g = aperta(gitaDi(n, d.gita)); g.chiusa = true; return `Chiusa la gita ${g.nome}`; });
export const riapriGita = (s, d, ctx) => esegui(s, ctx, '', n => {
  const g = gitaDi(n, d.gita), m = String(d.motivo || '').trim(); if (!g.chiusa) throw new Error('La gita è già aperta.');
  if (m.length < 3) throw new Error('Scrivi il motivo.');
  g.chiusa = false; return `Riaperta la gita ${g.nome}: ${m}`;
});
