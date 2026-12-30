/* CORREZIONI: un incasso scritto male (importo, metodo, giorno, chi l'ha preso) e i gruppi che passano da un bus all'altro della stessa gita.
   Il conto dei posti è lo stesso della funzione del database `dg_reseat_bookings_multibus_v2`: chi si vede qui è chi si troverà là. Nessuna rete, nessuna schermata. */
import * as R from './regole.js';
const crescenti = xs => [...xs].sort((a, b) => a - b), perId = (a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0, eur = c => (c / 100).toLocaleString('it-IT', { minimumFractionDigits: c % 100 ? 2 : 0, maximumFractionDigits: 2 }) + ' €';

/* ---------- incassi e rimborsi già scritti ---------- */
export const pagamenti = (s, pren) => s.movimenti.filter(m => m.pren === pren && ['incasso', 'rimborso'].includes(m.tipo)).sort((a, b) => a.ora.localeCompare(b.ora));
const giorno = m => m.giorno || R.giornoDi(m.ora);
const conSegno = m => m.tipo === 'incasso' ? m.cent : -m.cent;
/* perché non si può toccare. Vuoto = si può */
export function fermo(s, m) {
  if (m.tx || m.metodo === 'PayPal') return 'I pagamenti PayPal li scrive PayPal: qui non si correggono.';
  if (!(m.pren && ['incasso', 'rimborso'].includes(m.tipo)) && !m.noleggio) return 'Questa registrazione non è un incasso.';
  return s.passaggi?.some(q => q.pag === m.id) ? 'Su questo incasso c’è già un passaggio di quota tra colleghi: correggilo dal gestionale vecchio.' : '';
}
/* se dopo quell'incasso la cassa è stata contata e c'era una differenza, forse l'errore era proprio questo */
export const contataDopo = (s, m, chi = m.chi) => s.movimenti.some(x => x.categoria === 'Differenza di cassa' && x.tipo !== 'annullato' && x.chi === chi && x.ora > m.ora);
function controlla(n, p, senza, valore) {
  const netto = R.pagato(n, p.id) - conSegno(senza) + valore;
  if (netto < 0) throw new Error('Così risulterebbe restituito più di quanto ha pagato: guarda prima il rimborso.');
  if (p.totale > 0 && netto > p.totale) throw new Error(`Così avrebbe pagato ${eur(netto)}, più del totale di ${eur(p.totale)}.`);
}
const mov = (n, id) => { const m = n.movimenti.find(m => m.id === id); if (!m) throw new Error('Registrazione non trovata: aggiorna.'); const no = fermo(n, m); if (no) throw new Error(no); return m; };
export const correggi = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  const m = mov(n, d.mov), era = { ...m }, p = m.pren && R.prenDi(n, m.pren), cosa = [];
  if (!n.operatori.includes(d.chi)) throw new Error('Scegli chi ha preso i soldi.');
  if (p) {
    R.importo(d.cent); if (d.metodo !== m.metodo) R.metodo(d.metodo); if (d.giorno !== giorno(m) && (!/^\d{4}-\d\d-\d\d$/.test(d.giorno || '') || d.giorno > R.giornoDi(ctx.ora))) throw new Error('Il giorno non può essere dopo oggi.');
    if (d.cent !== m.cent) controlla(n, p, m, conSegno({ ...m, cent: d.cent }));
    if (d.cent !== m.cent) cosa.push(`da ${eur(m.cent)} a ${eur(d.cent)}`); if (d.metodo !== m.metodo) cosa.push(`da ${m.metodo} a ${d.metodo}`); if (d.giorno !== giorno(m)) cosa.push('giorno');
    Object.assign(m, { cent: d.cent, metodo: d.metodo, giorno: d.giorno });
  }
  if (d.chi !== m.chi) { cosa.push(`preso da ${d.chi}, non da ${era.chi || 'nessuno'}`); m.chi = d.chi; }
  if (!cosa.length) throw new Error('Non hai cambiato niente.');
  return `Corretto ${m.tipo === 'rimborso' ? 'il rimborso a' : 'l’incasso di'} ${p ? p.nome : m.nota || 'un noleggio'}: ${cosa.join('; ')}`;
});
export const cancella = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  const m = mov(n, d.mov), t = String(d.motivo || '').trim(); if (!m.pren) throw new Error('L’incasso di un noleggio non si cancella da qui.'); if (t.length < 3) throw new Error('Scrivi il motivo.');
  const p = R.prenDi(n, m.pren); controlla(n, p, m, 0); n.movimenti = n.movimenti.filter(x => x !== m);
  return `Cancellato ${m.tipo === 'rimborso' ? 'il rimborso a' : 'l’incasso di'} ${p.nome}, ${eur(m.cent)}: ${t}`;
});

/* ---------- gruppi tra i bus della stessa gita ---------- */
/* i posti che si possono scegliere sul bus di arrivo: liberi, oppure occupati da chi farebbe cambio. I posti DELGROSSO restano fuori */
export function postiArrivo(s, gita, bus) {
  const b = R.busDi(R.gitaDi(s, gita), bus), ris = new Set((b.riservati || []).map(r => r.n)); return R.postiMezzo(R.mezzoDi(s, b)).filter(n => !ris.has(n)).map(n => ({ n, di: R.occupante(s, gita, bus, n) }));
}
/* che cosa succederebbe. Non cambia niente; se non si può lancia il motivo */
export function pianoGruppo(s, { gita, pren, a, posti }) {
  const g = R.gitaDi(s, gita); R.busDi(g, a); const P = [...new Set(pren || [])].map(id => R.prenDi(s, id)).sort(perId); if (!P.length) throw new Error('Scegli chi spostare.');
  if (P.some(p => p.annullata)) throw new Error('Una prenotazione scelta è annullata.'); if (P.some(p => p.gita !== gita || p.bus !== P[0].bus)) throw new Error('Scegli persone dello stesso bus.');
  const da = P[0].bus; if (da === a) throw new Error('Sono già su questo bus.');
  const persone = P.reduce((k, p) => k + p.posti.length, 0), scelti = crescenti(new Set(posti)), arrivo = new Map(postiArrivo(s, gita, a).map(x => [x.n, x.di])), no = scelti.filter(n => !arrivo.has(n));
  if (no.length) throw new Error(`Posto non disponibile: ${no.join(', ')}.`); if (scelti.length !== persone) throw new Error(`Scegli ${persone === 1 ? '1 posto' : `${persone} posti`}: adesso sono ${scelti.length}.`);
  const V = [...new Set(scelti.map(n => arrivo.get(n)).filter(Boolean))].sort(perId); for (const v of V) if (v.posti.some(n => !scelti.includes(n))) throw new Error(`${v.nome} ha i posti ${v.posti.join(', ')}: si sceglie tutto o niente.`);
  const liberati = crescenti(P.flatMap(p => p.posti)), nuovi = new Map(), assegna = (L, da) => { let k = 0; for (const p of L) { nuovi.set(p.id, da.slice(k, k + p.posti.length)); k += p.posti.length; } }; assegna(P, scelti); assegna(V, liberati);
  return { g, da, a, persone, vanno: P, vengono: V, nuovi };
}
export const spostaGruppo = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  R.aperta(R.gitaDi(n, d.gita)); const x = pianoGruppo(n, d), nome = b => { const i = x.g.bus.findIndex(q => q.id === b); return `Bus ${i + 1}`; };
  for (const p of x.vanno) Object.assign(R.prenDi(n, p.id), { bus: x.a, posti: x.nuovi.get(p.id) }); for (const p of x.vengono) Object.assign(R.prenDi(n, p.id), { bus: x.da, posti: x.nuovi.get(p.id) });
  return `${x.g.nome}: ${x.vanno.map(p => p.nome).join(', ')} su ${nome(x.a)}${x.vengono.length ? `, in cambio ${x.vengono.map(p => p.nome).join(', ')} su ${nome(x.da)}` : ''}`;
});

/* ---------- verso il database: le stesse funzioni del gestionale vecchio ---------- */
export function salvataggi({ ferma, cent, euro, chiE, fresca, conferma }) {
  const CAMBIATO = 'Nel frattempo questo incasso è cambiato: ho riletto i dati, ricontrolla.', altro = () => { throw ferma(CAMBIATO, { rileggi: true }); };
  /* com'è adesso: se un collega l'ha già toccato non si scrive niente */
  async function adesso(L, m) {
    const tab = m.noleggio ? 'noleggi_bus_pagamenti' : 'pagamenti', [r] = await L.leggi(tab, { id: 'eq.' + m.id, select: '*' }); if (!r || Math.abs(cent(r.importo)) !== m.cent || (r.data_pagamento && r.data_pagamento !== giorno(m))) altro(); return r;
  }
  return [
    [correggi, ['La correzione', async (L, { d, prima, dopo }) => {
      const era = prima.movimenti.find(m => m.id === d.mov), m = dopo.movimenti.find(m => m.id === d.mov), r = await adesso(L, era), io = era.chi ? await chiE(L, era.chi) : null; if ((r.incassato_da_user_id || null) !== io) altro();
      const soldi = m.pren && (m.cent !== era.cent || m.metodo !== era.metodo || giorno(m) !== giorno(era)), nuovo = m.chi !== era.chi ? await chiE(L, m.chi) : null;
      if (soldi) await L.rpc('dg_update_payment_v14', { p_payment_id: m.id, p_booking_id: m.pren, p_tipo: m.tipo === 'rimborso' ? 'Rimborso' : /^acconto$/i.test(r.tipo || '') ? 'Acconto' : 'Saldo', p_importo: euro(m.cent), p_metodo: m.metodo === era.metodo ? r.metodo_pagamento || r.metodo || m.metodo : m.metodo, p_data: m.giorno, p_note: r.note || null });
      if (nuovo) try { await L.rpc('dg_change_payment_collector', { p_kind: m.noleggio ? 'rental' : 'trip', p_payment_id: m.id, p_user_id: nuovo, p_reason: 'Corretto dal nuovo gestionale' }); }
        catch (e) { if (!soldi) throw e; throw ferma(`Importo, metodo e giorno sono corretti. Chi ha preso i soldi no: ${e.message}`, { parziale: true, fuori: e.fuori, rileggi: true }); }
      return '';
    }]],
    [cancella, ['La cancellazione', async (L, { d, prima }) => { await adesso(L, prima.movimenti.find(m => m.id === d.mov)); await L.rpc('dg_delete_payment', { p_payment_id: d.mov, p_reason: String(d.motivo).trim().slice(0, 300) }); return ''; }]],
    [spostaGruppo, ['Lo spostamento', async (L, { d, prima }) => {
      const x = pianoGruppo(prima, d), tutti = [...x.vanno, ...x.vengono]; for (const p of tutti) await fresca(L, p);
      await L.rpc('dg_reseat_bookings_multibus_v2', { p_booking_ids: x.vanno.map(p => p.id), p_target_trip_id: x.a, p_target_seats: crescenti(new Set(d.posti)).map(String) });
      const note = []; for (const p of tutti) if (await conferma(L, p.id)) note.push(p.nome); return note.length ? `La conferma in PDF è da rifare per ${note.join(', ')}` : '';
    }]]
  ];
}
