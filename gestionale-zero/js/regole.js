/* REGOLE del nuovo gestionale. Nessuna schermata e nessun database qui dentro: solo regole, provate da tests/gestionale-zero.mjs.
   Gli importi sono sempre in CENTESIMI interi, così i conti tornano al centesimo.
   Ogni operazione riceve lo stato e ne restituisce uno nuovo; se una regola non è rispettata lancia un errore e non cambia niente. */
export const METODI = ['Contanti', 'POS', 'Bonifico'];
/* PayPal non si sceglie a mano: le sue registrazioni arrivano solo dalle operazioni del conto (paypal.js) */
export const METODI_TUTTI = [...METODI, 'PayPal'];
export const CATEGORIE = ['Carburante', 'Pedaggi', 'Parcheggio', 'Autista', 'Ingressi e guide', 'Altro'];

/* ---------- letture ---------- */
export const giornoDi = iso => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Rome' });
export const piuGiorni = (g, n) => { const d = new Date(g + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const giorniTra = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
export const trova = (lista, id, nome) => { const x = lista.find(v => v.id === id); if (!x) throw new Error(nome + ' non trovata.'); return x; };
export const gitaDi = (s, id) => trova(s.gite, id, 'Gita');
export const prenDi = (s, id) => trova(s.prenotazioni, id, 'Prenotazione');
export const attive = (s, gitaId) => s.prenotazioni.filter(p => p.gita === gitaId && !p.annullata);
/* ogni gita ha uno o più bus (il secondo è il BIS); un posto è sempre «bus + numero» */
export const busDi = (g, id) => trova(g.bus, id, 'Corsa del bus');
/* una corsa può avere una piantina sua, diversa da quella del bus */
export const mezzoDi = (s, b) => { const m = trova(s.mezzi, b.mezzo, 'Mezzo'); if (!b.id) return m; const x = b.pianta ? { ...m, ...b.pianta } : m, st = statoDavanti(x, b); return st === 'chiuso' ? { ...x, bloccati: [...new Set([...(x.bloccati || []), x.davanti])] } : st === 'nascosto' ? { ...x, davanti: 0 } : x; };
/* il posto accanto all'autista: 'vendita', 'chiuso' (si vede ma non si vende) o 'nascosto' (non compare). La scelta della gita vince su quella del bus. Senza `b.id` mezzoDi dà il bus com'è, per chi lo modifica */
export const statoDavanti = (m, b) => m.davanti ? b?.fronte || m.fronte || 'vendita' : '';
/* `davanti` è il numero del posto accanto all'autista, fuori dalle file */
export const postiMezzo = m => [...m.file.flat(), m.davanti].filter(n => Number.isInteger(n) && n > 0 && !m.bloccati?.includes(n)).sort((a, b) => a - b);
/* perché un posto non si vende: riservato a DELGROSSO oppure bloccato sulla piantina */
export const fuoriVendita = (s, b, n) => { const r = b.riservati?.find(x => x.n === n); return r ? `riservato${r.nota ? ', ' + r.nota : ''}` : mezzoDi(s, b).bloccati?.includes(n) ? 'non in vendita' : ''; };
export const sulBus = (s, gitaId, bus) => attive(s, gitaId).filter(p => p.bus === bus);
export const occupante = (s, gitaId, bus, posto) => sulBus(s, gitaId, bus).find(p => p.posti.includes(posto)) || null;
export function postiLiberi(s, gitaId, bus, tranne = '') {
  const corsa = busDi(gitaDi(s, gitaId), bus), m = mezzoDi(s, corsa), presi = new Set(sulBus(s, gitaId, bus).filter(p => p.id !== tranne).flatMap(p => p.posti));
  return postiMezzo(m).filter(n => !presi.has(n) && !corsa.riservati?.some(r => r.n === n));
}
export const capienza = (s, g) => g.bus.reduce((a, b) => a + postiMezzo(mezzoDi(s, b)).length - (b.riservati || []).filter(r => postiMezzo(mezzoDi(s, b)).includes(r.n)).length, 0);
/* i posti migliori per stare insieme: si cerca il gruppo più raccolto guardando fila e colonna vere della piantina */
export function vicini(s, gitaId, bus, quanti, tranne = '') {
  const liberi = new Set(postiLiberi(s, gitaId, bus, tranne)); if (!(quanti > 0) || liberi.size < quanti) return [];
  const punti = []; mezzoDi(s, busDi(gitaDi(s, gitaId), bus)).file.forEach((f, r) => f.forEach((n, c) => { if (liberi.has(n)) punti.push({ n, r, c }); }));
  if (punti.length < quanti) { const n = mezzoDi(s, busDi(gitaDi(s, gitaId), bus)).davanti; if (liberi.has(n)) punti.push({ n, r: -1.4, c: 3 }); } // il posto accanto all'autista si propone per ultimo
  let best = null;
  for (const p of punti) {
    const d = q => Math.abs(q.r - p.r) * 2.2 + Math.abs(q.c - p.c), g = [...punti].sort((a, b) => d(a) - d(b) || a.n - b.n).slice(0, quanti);
    const costo = g.reduce((a, q) => a + d(q), 0) + p.r * .12; if (!best || costo < best.costo - 1e-9) best = { costo, g };
  }
  return best.g.map(q => q.n).sort((a, b) => a - b);
}
/* il pagato non è un numero salvato: si ricava sempre dai movimenti, quindi non può essere diverso dalla cassa */
export const pagato = (s, prenId) => s.movimenti.reduce((a, m) => a + (m.pren !== prenId ? 0 : m.tipo === 'incasso' ? m.cent : m.tipo === 'rimborso' ? -m.cent : 0), 0);
/* quanto ha pagato fuori da PayPal: è la sola parte che si può restituire a mano */
export const pagatoAltrove = (s, prenId) => pagato({ movimenti: s.movimenti.filter(m => !m.tx) }, prenId);
export const residuo = (s, p) => p.annullata ? 0 : Math.max(0, p.totale - pagato(s, p.id));
export function statoPag(s, p) { const x = pagato(s, p.id); return x >= p.totale ? 'pagato' : x > 0 ? 'acconto' : 'dapagare'; }
/* senza acconto i posti si possono liberare dopo 2 giorni (1 se la gita chiede il pagamento intero) */
export function scaduta(s, p, oggi) {
  if (p.annullata || p.totale <= 0 || pagato(s, p.id) > 0) return false;
  if (p.gruppo) return !!p.gruppo.entro && oggi > p.gruppo.entro; // un gruppo ha il termine concordato col referente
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
/* quante persone servono per coprire i costi: valgono i costi previsti, o le spese vere se sono già di più */
export function pareggio(s, gitaId) { const g = gitaDi(s, gitaId), c = Math.max(g.costi || 0, contoGita(s, gitaId).spese); return c > 0 ? Math.ceil(c / g.prezzo) : 0; }
/* posti venduti giorno per giorno, dalla prima prenotazione a oggi (o alla partenza); chi ha annullato non conta */
export function andamento(s, gitaId, oggi) {
  const ps = attive(s, gitaId).map(p => [giornoDi(p.creata), p.posti.length]).sort((a, b) => a[0].localeCompare(b[0])); if (!ps.length) return [];
  const g = gitaDi(s, gitaId), fine = g.data < oggi ? g.data : oggi, out = []; let tot = 0, i = 0;
  for (let d = ps[0][0]; d <= fine; d = piuGiorni(d, 1)) { while (i < ps.length && ps[i][0] <= d) tot += ps[i++][1]; out.push({ giorno: d, tot }); }
  return out;
}
export const incassiPerGiorno = (s, da, a) => { const out = []; for (let d = da; d <= a; d = piuGiorni(d, 1)) out.push({ giorno: d, cent: s.movimenti.reduce((t, m) => t + (giornoDi(m.ora) !== d ? 0 : m.tipo === 'incasso' ? m.cent : m.tipo === 'rimborso' ? -m.cent : 0), 0) }); return out; };
/* PREVISIONE: ritmo di vendita delle ultime due settimane (almeno 7 giorni) portato fino alla partenza. È una stima, non una promessa */
export function previsione(s, gitaId, oggi) {
  const g = gitaDi(s, gitaId), cap = capienza(s, g), ps = attive(s, gitaId), ora = ps.reduce((a, p) => a + p.posti.length, 0), manca = Math.max(0, giorniTra(oggi, g.data));
  const prima = ps.map(p => giornoDi(p.creata)).sort()[0], arco = prima ? Math.max(7, Math.min(14, giorniTra(prima, oggi) + 1)) : 0, da = piuGiorni(oggi, 1 - arco);
  const ritmo = arco ? ps.filter(p => giornoDi(p.creata) >= da).reduce((a, p) => a + p.posti.length, 0) / arco : 0, previsti = Math.min(cap, Math.round(ora + ritmo * manca));
  const costi = Math.max(g.costi || 0, contoGita(s, gitaId).spese), stato = ora >= cap ? 'piena' : previsti >= cap * .9 ? 'bene' : 'spingi';
  return { cap, ora, manca, ritmo, previsti, stato, utile: previsti * g.prezzo - costi, vuoti: cap - previsti };
}
/* fine settimana (sabato) senza nessuna gita: occasioni libere */
export function weekendLiberi(s, da, a) {
  const out = []; let d = da; while (new Date(d + 'T12:00:00Z').getUTCDay() !== 6) d = piuGiorni(d, 1);
  for (; d <= a; d = piuGiorni(d, 7)) { const dom = piuGiorni(d, 1); if (!s.gite.some(g => g.data === d || g.data === dom)) out.push(d); } return out;
}
/* conto di una gita immaginaria: persone × prezzo − costi fissi − costo a testa */
export const simula = ({ prezzo, persone, fissi, testa = 0 }) => ({ incasso: prezzo * persone, utile: (prezzo - testa) * persone - fissi, pareggio: prezzo > testa ? Math.ceil(fissi / (prezzo - testa)) : 0 });
export const chiave = (nome, tel) => String(tel || '').replace(/\D/g, '') || String(nome).toLowerCase();
/* a chi si può proporre una gita: solo chi ha detto sì alle novità, ha un telefono e non è già a bordo */
export const pubblico = (s, gitaId) => { const g = new Set(attive(s, gitaId).map(p => chiave(p.nome, p.tel))); return clienti(s).filter(c => c.consenso && c.tel && !g.has(c.k)).sort((a, b) => b.gite - a.gite || a.nome.localeCompare(b.nome, 'it')); };
/* un cliente è il suo numero di telefono; senza numero, il nome */
export function clienti(s) {
  const by = new Map();
  for (const p of s.prenotazioni) { const k = chiave(p.nome, p.tel); if (!by.has(k)) by.set(k, { k, nome: p.nome, tel: p.tel, consenso: !!s.consensi[k]?.si, lista: [], gite: 0, speso: 0, residuo: 0 });
    const c = by.get(k); c.lista.push(p); if (!p.annullata) c.gite++; c.speso += pagato(s, p.id); c.residuo += residuo(s, p); }
  return [...by.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'it'));
}
/* la gita è pronta a partire? quattro controlli chiari */
export function pronta(s, gitaId) {
  const g = gitaDi(s, gitaId), c = contoGita(s, gitaId), ps = attive(s, gitaId), min = g.minimo || 0;
  return [{ k: 'minimo', ok: c.persone >= min, t: c.persone >= min ? 'Minimo raggiunto' : `Mancano ${min - c.persone} persone al minimo` },
    { k: 'saldi', ok: !c.daIncassare, t: c.daIncassare ? `${ps.filter(p => residuo(s, p)).length} saldi da incassare` : 'Tutti hanno pagato' },
    { k: 'telefoni', ok: ps.every(p => p.tel), t: ps.every(p => p.tel) ? 'Tutti raggiungibili' : `${ps.filter(p => !p.tel).length} senza telefono` },
    { k: 'orari', ok: g.fermate.every(f => f.ora), t: g.fermate.every(f => f.ora) ? 'Orari delle fermate completi' : 'Mancano orari alle fermate' }].filter(x => ps.length || !['saldi', 'telefoni'].includes(x.k));
}
/* contanti in mano a un operatore: solo contanti, comprese le consegne tra colleghi. I pagamenti online non passano dalle casse */
export const cassa = (s, op) => s.movimenti.reduce((a, m) => {
  if (m.tipo === 'consegna') return a + (m.a === op ? m.cent : 0) - (m.chi === op ? m.cent : 0);
  if (m.metodo !== 'Contanti' || m.chi !== op || m.tipo === 'annullato') return a;
  return a + (m.tipo === 'incasso' || m.tipo === 'entrata' ? m.cent : -m.cent);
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
  const peso = { rimborso: 0, scaduta: 1, saldo: 2, chiudi: 3 };
  return out.sort((a, b) => peso[a.tipo] - peso[b.tipo] || a.g.data.localeCompare(b.g.data));
}

/* ---------- operazioni ---------- */
export const importo = c => { if (!Number.isInteger(c) || c <= 0) throw new Error('Scrivi un importo valido.'); return c; };
export const metodo = m => { if (!METODI.includes(m)) throw new Error('Scegli come sono stati pagati.'); return m; };
const operatore = (s, o) => { if (!s.operatori.includes(o)) throw new Error('Operatore non riconosciuto.'); return o; };
export const aperta = g => { if (g.chiusa) throw new Error('La gita è chiusa: riaprila per modificarla.'); return g; };
function controllaPosti(s, g, bus, posti, tranne) {
  if (!posti.length) throw new Error('Scegli almeno un posto.');
  if (new Set(posti).size !== posti.length) throw new Error('Un posto è stato scelto due volte.');
  const liberi = new Set(postiLiberi(s, g.id, bus, tranne)), no = posti.filter(n => !liberi.has(n));
  if (no.length) throw new Error('Posto già occupato o inesistente: ' + no.join(', ') + '.');
  return [...posti].sort((a, b) => a - b);
}
/* ctx = { chi, ora, id }: chi lo fa, quando, e un codice unico. Lo stesso codice due volte (doppio tocco) non registra due volte */
export function esegui(s, ctx, testo, fn) {
  operatore(s, ctx.chi);
  if (s.registro.some(r => r.id === ctx.id)) return s;
  const n = structuredClone(s); const t = fn(n);
  n.registro.unshift({ id: ctx.id, ora: ctx.ora, chi: ctx.chi, testo: t || testo });
  return n;
}
/* stesso telefono scritto in modi diversi (+39, spazi): la stessa persona. Senza telefono non si può dire */
export const telKey = t => { const x = String(t || '').replace(/\D/g, '').replace(/^(00)?39(?=\d{9,10}$)/, ''); return x.length >= 6 ? x : ''; };
export const bloccato = (s, tel) => { const k = telKey(tel); return k ? s.bloccati?.find(b => b.k === k) || null : null; };
export const prenota = (s, d, ctx) => esegui(s, ctx, '', n => {
  const g = aperta(gitaDi(n, d.gita)), nome = String(d.nome || '').trim().replace(/\s+/g, ' ');
  if (nome.length < 2) throw new Error('Scrivi il nome del cliente.');
  if (!g.fermate.some(f => f.nome === d.fermata)) throw new Error('Scegli la fermata.');
  const no = bloccato(n, d.tel); if (no) throw new Error(`${no.nome} è tra i clienti bloccati: ${no.motivo}.`);
  const posti = controllaPosti(n, g, d.bus, d.posti), nota = String(d.nota || '').trim().slice(0, 300);
  if (d.consenso) n.consensi[chiave(nome, d.tel)] = { si: true, ora: ctx.ora, chi: ctx.chi };
  n.prenotazioni.push({ id: ctx.id, gita: g.id, bus: d.bus, nome, tel: String(d.tel || '').trim(), fermata: d.fermata, posti, totale: prezzoDi(g, d.fermata) * posti.length, creata: ctx.ora, annullata: false, salito: false, ...(nota ? { nota } : {}) });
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
  if (d.cent > pagatoAltrove(n, p.id)) throw new Error('Ha pagato con PayPal: il rimborso si fa da PayPal, così resta segnato su tutti e due.');
  n.movimenti.push({ id: ctx.id, tipo: 'rimborso', pren: p.id, cent: d.cent, metodo: metodo(d.metodo), chi: ctx.chi, ora: ctx.ora });
  return `Rimborso a ${p.nome}`;
});
export const annulla = (s, d, ctx) => esegui(s, ctx, '', n => {
  const p = prenDi(n, d.pren); aperta(gitaDi(n, p.gita)); if (p.annullata) throw new Error('È già annullata.');
  p.annullata = true; p.trattenuto = !!d.trattieni;
  return `Annullata la prenotazione di ${p.nome}, posti ${p.posti.join(', ')} liberi`;
});
export const consenso = (s, d, ctx) => esegui(s, ctx, '', n => { const c = trova(clienti(n).map(x => ({ ...x, id: x.k })), d.k, 'Scheda cliente'); n.consensi[d.k] = { si: !!d.si, ora: ctx.ora, chi: ctx.chi }; return `${c.nome}: ${d.si ? 'vuole' : 'non vuole'} ricevere le prossime gite`; });
export const cambiaPosti = (s, d, ctx) => esegui(s, ctx, '', n => {
  const p = prenDi(n, d.pren), g = aperta(gitaDi(n, p.gita)); if (p.annullata) throw new Error('La prenotazione è annullata.');
  if (d.posti.length !== p.posti.length) throw new Error(`Scegli ${p.posti.length} posti.`);
  const prima = p.posti, bus = d.bus || p.bus; p.posti = controllaPosti(n, g, bus, d.posti, p.id); p.bus = bus;
  return `${p.nome}: posti da ${prima.join(', ')} a ${p.posti.join(', ')}`;
});
/* il totale proposto quando cambiano persone o fermata: il prezzo della fermata per le persone, mai sotto a quanto ha già pagato. Un prezzo deciso a mano resta finché non cambiano le persone */
export function totaleNuovo(s, prenId, fermata, persone) {
  const p = prenDi(s, prenId), g = gitaDi(s, p.gita), mano = p.totale !== prezzoDi(g, p.fermata) * p.posti.length;
  return persone === p.posti.length && (mano || fermata === p.fermata) ? p.totale : Math.max(pagato(s, p.id), prezzoDi(g, fermata) * persone);
}
/* corregge una prenotazione: nome, telefono, fermata, posti (quindi anche quante persone) e totale. Il pagato non si tocca */
export const modifica = (s, d, ctx) => esegui(s, ctx, '', n => {
  const p = prenDi(n, d.pren), g = aperta(gitaDi(n, p.gita)), era = structuredClone(p), nome = String(d.nome || '').trim().replace(/\s+/g, ' '), tel = String(d.tel || '').trim(); if (p.annullata) throw new Error('La prenotazione è annullata.');
  if (nome.length < 2) throw new Error('Scrivi il nome del cliente.');
  if (d.fermata !== p.fermata && !g.fermate.some(f => f.nome === d.fermata)) throw new Error('Scegli la fermata.');
  const no = telKey(tel) !== telKey(p.tel) && bloccato(n, tel); if (no) throw new Error(`${no.nome} è tra i clienti bloccati: ${no.motivo}.`);
  const posti = controllaPosti(n, g, p.bus, d.posti, p.id); if (!Number.isInteger(d.totale) || d.totale < 0) throw new Error('Scrivi un totale valido.');
  if (p.gruppo && (posti.join() !== [...p.posti].sort((a, b) => a - b).join() || d.totale !== p.totale)) throw new Error('È un gruppo: persone e prezzo si cambiano dalla scheda del gruppo.');
  if (d.totale < pagato(n, p.id)) throw new Error('Ha già pagato di più: registra prima il rimborso, oppure lascia il totale a quanto ha pagato.');
  Object.assign(p, { nome, tel, fermata: d.fermata, posti: p.gruppo ? p.posti : posti, totale: d.totale }); if (posti.length !== era.posti.length) delete p.postiPrima;
  const e = c => `${c / 100} €`, cosa = [nome !== era.nome && `nome da ${era.nome}`, tel !== era.tel && 'telefono', d.fermata !== era.fermata && `fermata da ${era.fermata} a ${d.fermata}`, posti.join() !== [...era.posti].sort((a, b) => a - b).join() && `posti da ${era.posti.join(', ')} a ${posti.join(', ')}`, d.totale !== era.totale && `totale da ${e(era.totale)} a ${e(d.totale)}`].filter(Boolean);
  if (!cosa.length) throw new Error('Non hai cambiato niente.'); return `${nome}: ${cosa.join('; ')}`;
});
/* sposta su un'altra gita: tiene gli stessi posti se liberi, altrimenti sceglie quelli più vicini tra loro; i pagamenti seguono la prenotazione */
export const sposta = (s, d, ctx) => esegui(s, ctx, '', n => {
  const p = prenDi(n, d.pren), da = aperta(gitaDi(n, p.gita)), a = aperta(gitaDi(n, d.gita)); if (p.annullata) throw new Error('La prenotazione è annullata.');
  if (da.id === a.id) throw new Error('È già su questa gita.');
  if (!a.fermate.some(f => f.nome === d.fermata)) throw new Error('Scegli la fermata della nuova gita.');
  const nuovo = p.gruppo ? p.totale : prezzoDi(a, d.fermata) * p.posti.length; // il gruppo tiene il prezzo concordato
  if (nuovo < pagato(n, p.id)) throw new Error('Ha già pagato più del prezzo della nuova gita: registra prima il rimborso.');
  const k = p.posti.length, b = a.bus.find(x => postiLiberi(n, a.id, x.id).length >= k);
  if (!b) throw new Error('Non ci sono abbastanza posti liberi.');
  const lib = postiLiberi(n, a.id, b.id), posti = p.posti.every(x => lib.includes(x)) ? p.posti : vicini(n, a.id, b.id, k);
  for (const m of n.movimenti) if (m.prenRif === p.id) m.gita = a.id;
  Object.assign(p, { gita: a.id, bus: b.id, fermata: d.fermata, posti: [...posti], totale: nuovo, salito: false });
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
  const nome = String(d.nome || '').trim(), fermate = d.fermate.map(f => ({ nome: String(f.nome).trim(), ora: f.ora || '', luogo: f.luogo || '' })).filter(f => f.nome);
  if (nome.length < 2) throw new Error('Scrivi la destinazione.');
  if (!/^\d{4}-\d\d-\d\d$/.test(d.data) || d.data < giornoDi(ctx.ora)) throw new Error('Scegli una data da oggi in poi.');
  if (!fermate.length) throw new Error('Scrivi almeno una fermata.');
  if (new Set(fermate.map(f => f.nome.toLowerCase())).size !== fermate.length) throw new Error('Una fermata è scritta due volte.');
  mezzoDi(n, { mezzo: d.mezzo });
  n.gite.push({ id: ctx.id, nome, data: d.data, prezzo: importo(d.prezzo), costi: d.costi || 0, minimo: d.minimo || 0, fermate, bus: [{ id: 'b1', mezzo: d.mezzo }], pagamentoIntero: !!d.pagamentoIntero, chiusa: false });
  return `Nuova gita: ${nome}`;
});
/* piantina normale: due posti, corridoio, due posti */
export const semplice = n => { const f = []; for (let i = 1; i <= n; i += 4) f.push([0, 1, 'aisle', 2, 3].map(k => k === 'aisle' ? k : i + k <= n ? i + k : 'empty')); return f; };
export const nomeEsterno = (nome, posti) => `Bus esterno${nome ? ' ' + nome : ''}, ${posti} posti`;
/* bus esterno, di un collega: vale solo per quella corsa. La piantina è quella normale oppure copiata da un bus o da una bozza (`come`). I posti vanno sempre da 1 in su e sono tutti in vendita */
export function mezzoEsterno(s, d, id) {
  const nome = String(d.nome || '').replace(/[<>"'`&]/g, ' ').trim().replace(/\s+/g, ' ').slice(0, 60), posti = Number(d.posti); if (nome.length < 2) throw new Error('Scrivi di chi è il bus.'); if (!Number.isInteger(posti) || posti < 1 || posti > 100) throw new Error('Scrivi quanti posti ha il bus, da 1 a 100.');
  let file = semplice(posti); if (d.come) {
    const x = s.mezzi.find(m => m.id === d.come) || s.piante?.find(p => p.id === d.come); if (!x) throw new Error('Piantina non trovata.'); const suoi = x.file.flat().filter(Number.isInteger).sort((a, b) => a - b); if (suoi.length !== posti) throw new Error(`La piantina «${x.nome}» ha ${suoi.length} posti, qui ne hai scritti ${posti}.`);
    file = x.file.map(f => f.map(c => Number.isInteger(c) ? suoi.indexOf(c) + 1 : c));
  }
  return { id, nome: nomeEsterno(nome, posti), breve: 'Esterno', livrea: '', esterno: true, di: nome, file };
}
/* bus BIS: si aggiunge quando il primo è quasi pieno; si toglie solo se è vuoto */
export const aggiungiBus = (s, d, ctx) => esegui(s, ctx, '', n => {
  const g = aperta(gitaDi(n, d.gita)); if (d.esterno) n.mezzi.push(mezzoEsterno(n, d.esterno, 'est-' + ctx.id)); const m = mezzoDi(n, { mezzo: d.esterno ? 'est-' + ctx.id : d.mezzo });
  if (g.bus.some(b => b.mezzo === d.mezzo)) throw new Error('Questo bus è già sulla gita.');
  if (n.gite.some(x => x.id !== g.id && x.data === g.data && x.bus.some(b => b.mezzo === d.mezzo))) throw new Error('Quel giorno il bus è già impegnato.');
  g.bus.push({ id: 'b' + (Math.max(...g.bus.map(b => +b.id.slice(1))) + 1), mezzo: m.id }); return `${m.nome} aggiunto a ${g.nome}`;
});
export const togliBus = (s, d, ctx) => esegui(s, ctx, '', n => {
  const g = aperta(gitaDi(n, d.gita)), b = busDi(g, d.bus);
  if (g.bus.length === 1) throw new Error('La gita deve avere almeno un bus.');
  if (sulBus(n, g.id, b.id).length) throw new Error('Sul bus ci sono ancora prenotazioni: spostale prima.');
  g.bus = g.bus.filter(x => x !== b); return `Tolto un bus da ${g.nome}`;
});
export const inAttesa = (s, d, ctx) => esegui(s, ctx, '', n => {
  const g = aperta(gitaDi(n, d.gita)), nome = String(d.nome || '').trim(), tel = String(d.tel || '').trim();
  if (nome.length < 2) throw new Error('Scrivi il nome.'); if (!tel) throw new Error('Scrivi il telefono, serve per richiamare.');
  if (!(Number.isInteger(d.quanti) && d.quanti > 0)) throw new Error('Quante persone?');
  n.attesa.push({ id: ctx.id, gita: g.id, nome, tel, quanti: d.quanti, ora: ctx.ora }); return `${nome} in lista d’attesa per ${g.nome}`;
});
export const togliAttesa = (s, d, ctx) => esegui(s, ctx, '', n => { const a = trova(n.attesa, d.id, 'Richiesta'); n.attesa = n.attesa.filter(x => x !== a); return `${a.nome} tolto dalla lista d’attesa`; });
export const chiudiGita = (s, d, ctx) => esegui(s, ctx, '', n => { const g = aperta(gitaDi(n, d.gita)); g.chiusa = true; return `Chiusa la gita ${g.nome}`; });
export const riapriGita = (s, d, ctx) => esegui(s, ctx, '', n => {
  const g = gitaDi(n, d.gita), m = String(d.motivo || '').trim(); if (!g.chiusa) throw new Error('La gita è già aperta.');
  if (m.length < 3) throw new Error('Scrivi il motivo.');
  g.chiusa = false; return `Riaperta la gita ${g.nome}: ${m}`;
});
