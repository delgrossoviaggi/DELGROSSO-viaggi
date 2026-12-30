/* RICEVUTE. Un documento dice «incassato» solo se i soldi sono davvero arrivati: per PayPal lo dice PayPal nel momento in cui si crea, non il gestionale.
   `r` è la risposta dell'azione «attesta» (sola lettura): { letto, ordini: [{ ordine, creato, stato, metodo, carta, incassi, rimborsi }] }. Nessuna rete qui. */
import * as R from './regole.js';
import * as PP from './paypal.js';
export const PRESO = /^(COMPLETED|REFUNDED|PARTIALLY_REFUNDED)$/;
/* codici di rifiuto delle carte, detti in parole semplici */
const CODICI = { '0500': 'la banca non ha autorizzato', '1330': 'carta non valida', '5100': 'rifiuto generico della banca', '5110': 'codice CVV errato', '00N7': 'codice CVV errato', '5120': 'fondi insufficienti', '5400': 'carta scaduta', '5650': 'la banca chiedeva la conferma del titolare', '9500': 'rifiutata per sicurezza', '9520': 'carta segnalata persa o rubata' };
const cent = x => Math.round((Number(x) || 0) * 100), somma = (xs, f) => xs.reduce((a, x) => a + f(x), 0), eur = c => (c / 100).toLocaleString('it-IT', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: 'always' }) + ' €';
const ore = v => v ? new Date(v).toLocaleString('it-IT', { timeZone: 'Europe/Rome', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-', giorno = g => g.split('-').reverse().join('/');
export const incassi = r => r.ordini.flatMap(o => (o.incassi || []).map(c => ({ ...c, o }))), rimborsi = r => r.ordini.flatMap(o => o.rimborsi || []);
const via = o => (PP.FONTI[o.metodo] || 'PayPal') + (o.carta ? `, ${o.carta.replace(/ (\d{4})$/, ' che finisce con $1')}` : '');

/* che cosa dice PayPal di una prenotazione, in una parola */
export function esito(r) {
  const I = incassi(r), presi = I.filter(c => PRESO.test(c.stato)), preso = somma(presi, c => cent(c.importo)), tutti = presi.length && presi.every(c => c.stato === 'REFUNDED');
  const reso = tutti ? preso : Math.min(preso, somma(rimborsi(r).filter(x => x.stato === 'COMPLETED'), x => cent(x.importo))), base = { preso, reso, comm: somma(presi, c => cent(c.commissione)), verifica: I.some(c => c.stato === 'PENDING') };
  if (preso && reso >= preso) return { ...base, k: 'reso', t: 'Incassato e poi rimborsato', d: `PayPal ha incassato ${eur(preso)} e li ha restituiti tutti.` };
  if (preso) return { ...base, k: 'si', t: 'Incassato', d: `PayPal ha incassato ${eur(preso)}${reso ? `, di cui ${eur(reso)} restituiti` : ''}.` };
  if (base.verifica) return { ...base, k: 'attesa', t: 'In verifica, non ancora incassato', d: 'PayPal sta ancora controllando il pagamento: i soldi non sono arrivati.' };
  const no = I.filter(c => /DECLINED|FAILED/.test(c.stato)).at(-1); if (no) return { ...base, k: 'no', t: 'Non incassato', d: `Pagamento rifiutato: ${CODICI[no.codice] || 'motivo non indicato'}.` };
  return { ...base, k: 'no', t: 'Non incassato', d: r.ordini.length ? 'Il cliente ha aperto il pagamento ma non l’ha completato.' : 'Nessun pagamento online avviato per questa prenotazione.' };
}
/* PayPal e gestionale a confronto, su una prenotazione */
export function confronta(s, pren, r) {
  const E = esito(r), scritto = somma(s.movimenti.filter(m => m.pren === pren && m.metodo === 'PayPal'), m => m.tipo === 'incasso' ? m.cent : m.tipo === 'rimborso' ? -m.cent : 0), vero = E.preso - E.reso;
  if (vero === scritto) return { ok: true, vero, scritto, E, t: E.t };
  if (!r.ordini.length) return { ok: false, amano: true, vero, scritto, E, t: `Segnati a mano ${eur(scritto)}: PayPal non ha un ordine collegato, controlla sul conto` };
  return { ok: false, vero, scritto, E, t: vero > scritto ? `Su PayPal ci sono ${eur(vero - scritto)} che nel gestionale mancano` : E.reso ? `Su PayPal risultano restituiti ${eur(scritto - vero)} non segnati nel gestionale` : `Nel gestionale ci sono ${eur(scritto - vero)} che PayPal non ha incassato` };
}
/* la registrazione PayPal corrisponde a un incasso confermato? */
export const incassoDi = (s, m, r) => { const t = PP.conto(s).find(t => t.id === m.tx || t.id === m.id), I = incassi(r).filter(c => PRESO.test(c.stato)); return I.find(c => c.id === (t?.cap || m.tx || m.id)) || (t?.cap ? null : I.filter(c => cent(c.importo) === m.cent).length === 1 ? I.find(c => cent(c.importo) === m.cent) : null); };

const BASE = (s, p) => { const g = R.gitaDi(s, p.gita); return [['Cliente', p.nome], ['Gita', `${g.nome}, ${giorno(g.data)}`], ...(p.posti.length ? [['Posti', p.posti.join(', ')]] : [])]; };
const NOTA = (s, x) => [x, 'Documento interno, non è una fattura.', ...(s.gite.some(g => g.finta) ? ['Documento di prova: dati inventati.'] : [])];
/* RICEVUTA di un pagamento o di un rimborso. Per PayPal serve `r`; se PayPal non conferma si ottiene un errore, mai un documento */
export function ricevuta(s, m, r) {
  const pp = m.metodo === 'PayPal', reso = m.tipo === 'rimborso' || m.tipo === 'spesa', quando = giorno(m.giorno || R.giornoDi(m.ora)); let conferma = [], nota = `Registrato da ${m.chi || 'DELGROSSO'} il ${ore(m.ora)}.`;
  if (pp) {
    if (!r) throw new Error('Prima serve la risposta di PayPal.');
    if (reso) { const E = esito(r); if (E.reso < m.cent) throw new Error('PayPal non conferma questo rimborso: la ricevuta non si può fare.'); conferma = [['Restituito con', 'PayPal']]; }
    else { const c = incassoDi(s, m, r); if (!c) throw new Error(r.ordini.length ? 'PayPal non conferma questo incasso: la ricevuta non si può fare.' : 'Questo pagamento è stato segnato a mano: PayPal non ha un ordine collegato. Controllalo sul conto.'); if (cent(c.importo) !== m.cent) throw new Error(`PayPal dice ${eur(cent(c.importo))}, il gestionale ${eur(m.cent)}: la ricevuta non si può fare.`); conferma = [['Pagato con', via(c.o)], ['Codice PayPal', c.id], ...(c.stato !== 'COMPLETED' ? [['Attenzione', c.stato === 'REFUNDED' ? 'poi rimborsato per intero' : 'poi rimborsato in parte']] : [])]; }
    nota = `Confermato da PayPal il ${ore(r.letto)}.`;
  }
  const p = m.pren && R.prenDi(s, m.pren), n = m.noleggio && s.noleggi.find(n => n.id === m.noleggio);
  return { nome: reso ? 'ricevuta-rimborso.pdf' : 'ricevuta-pagamento.pdf', titolo: reso ? 'Ricevuta di rimborso' : 'Ricevuta di pagamento', sotto: p ? p.nome : n ? n.cliente : '', k: reso ? 'reso' : 'si', fascia: `${reso ? 'RESTITUITI' : 'INCASSATI'} ${eur(m.cent)}`,
    righe: [...(m.num ? [['Ricevuta numero', m.num]] : []), ...(p ? BASE(s, p) : n ? [['Cliente', n.cliente], ['Noleggio', `${n.percorso}, ${giorno(n.da)}`]] : []), [reso ? 'Restituito il' : 'Pagato il', quando], ...(conferma.length ? conferma : [[reso ? 'Restituito con' : 'Pagato con', m.metodo]]), ...(p && !p.annullata ? [['Totale prenotazione', eur(p.totale)], ['Resta da pagare', eur(R.residuo(s, p))]] : [])], note: NOTA(s, nota) };
}
/* PAGATO O NON PAGATO: la situazione di una prenotazione, qualunque sia il metodo. `r` manca quando PayPal non c'entra */
export function situazione(s, id, r) {
  const p = R.prenDi(s, id), M = s.movimenti.filter(m => m.pren === id && ['incasso', 'rimborso'].includes(m.tipo)), altri = somma(M.filter(m => m.metodo !== 'PayPal'), m => m.tipo === 'incasso' ? m.cent : -m.cent), E = r ? esito(r) : null;
  const pp = r ? r.ordini.length ? E.preso - E.reso : 0 : 0, netto = altri + pp, resta = p.annullata ? 0 : Math.max(0, p.totale - netto), mano = r && !r.ordini.length && M.some(m => m.metodo === 'PayPal'); if (mano) throw new Error('C’è un pagamento PayPal segnato a mano, senza un ordine collegato: controllalo sul conto prima di fare il documento.');
  if (!r && M.some(m => m.metodo === 'PayPal')) throw new Error('Prima serve la risposta di PayPal.');
  const resi = netto <= 0 && (M.some(m => m.tipo === 'rimborso') || E?.reso), k = resi ? 'reso' : netto > 0 ? resta ? 'parte' : 'si' : E?.k === 'attesa' ? 'attesa' : 'no';
  const fascia = { reso: 'INCASSATO E POI RIMBORSATO', si: `INCASSATI ${eur(netto)}`, parte: `INCASSATI ${eur(netto)}, MANCANO ${eur(resta)}`, attesa: 'IN VERIFICA, NON ANCORA INCASSATO', no: 'NON INCASSATO' }[k], righe = [...BASE(s, p), ['Totale prenotazione', eur(p.totale)], ['Resta da pagare', p.annullata ? 'prenotazione annullata' : eur(resta)]];
  for (const m of M.filter(m => m.metodo !== 'PayPal').sort((a, b) => a.ora.localeCompare(b.ora))) righe.push([m.tipo === 'incasso' ? 'Incassato' : 'Restituito', `${eur(m.cent)}, ${m.metodo}, ${giorno(m.giorno || R.giornoDi(m.ora))}`]);
  for (const o of r?.ordini || []) {
    for (const c of o.incassi || []) righe.push(PRESO.test(c.stato) ? ['PayPal, incassato', `${eur(cent(c.importo))}, ${via(o)}, ${ore(c.data)}`] : c.stato === 'PENDING' ? ['PayPal, in verifica', `${eur(cent(c.importo))}, ${ore(c.data)}`] : ['PayPal, rifiutato', `${ore(c.data)}, ${CODICI[c.codice] || 'motivo non indicato'}`], ['Codice PayPal', c.id]);
    for (const x of o.rimborsi || []) righe.push([x.stato === 'COMPLETED' ? 'PayPal, restituito' : 'PayPal, rimborso in corso', `${eur(cent(x.importo))}, ${ore(x.data)}`]);
    if (!(o.incassi || []).length) righe.push(['PayPal, non completato', `aperto il ${ore(o.creato)}, nessun incasso`]);
  }
  return { nome: { si: 'pagato', parte: 'pagato-in-parte', no: 'non-pagato', attesa: 'in-verifica', reso: 'rimborsato' }[k] + '.pdf', titolo: 'Situazione del pagamento', sotto: p.nome, k, fascia, righe, note: NOTA(s, r ? `Letto da PayPal il ${ore(r.letto)}.` : 'Pagamenti registrati da DELGROSSO.') };
}

/* CHI TENERE D'OCCHIO: prima i pagamenti aperti, poi i più recenti. Un esito già sicuro si ricontrolla ogni ora, uno aperto a ogni giro */
export const seguite = s => { const X = new Map(), metti = (id, ora) => id && s.prenotazioni.some(p => p.id === id) && (X.get(id) || '') < ora && X.set(id, ora); for (const t of PP.conto(s)) if (t.tipo === 'incasso') metti(t.pren, t.ora); for (const t of s.pp?.tentativi || []) metti(t.pren, t.ora); return [...X].sort((a, b) => b[1].localeCompare(a[1])).map(x => x[0]); };
export function daControllare(s, letti, adesso, quante = 12) {
  const vecchio = id => { const l = letti.get(id); return !l ? Infinity : adesso - l.quando; }, aperta = id => { const l = letti.get(id); return l ? !l.x.ok || l.x.E.k === 'attesa' : PP.conto(s).some(t => t.pren === id && t.stato === 'IN_ATTESA'); };
  return seguite(s).filter(id => vecchio(id) > (aperta(id) ? 2 : 60) * 6e4).sort((a, b) => aperta(b) - aperta(a)).slice(0, quante);
}
/* risposta finta, con la stessa forma di quella vera, per la pagina di prova */
export function attestaProva(s, id, adesso) {
  const O = PP.conto(s).filter(t => t.tipo === 'incasso' && t.pren === id).map(t => { const reso = PP.rimborsato(s, t.id); return { ordine: 'ORD-' + t.id, creato: t.ora, stato: 'COMPLETED', metodo: t.fonte, carta: '', incassi: [{ id: t.id, stato: t.stato === 'IN_ATTESA' ? 'PENDING' : reso >= t.lordo ? 'REFUNDED' : 'COMPLETED', importo: t.lordo / 100, data: t.ora, commissione: t.comm / 100 }], rimborsi: PP.conto(s).filter(x => x.tipo === 'rimborso' && x.rif === t.id).map(x => ({ id: x.id, stato: 'COMPLETED', importo: x.lordo / 100, data: x.ora })) }; });
  for (const t of (s.pp?.tentativi || []).filter(t => t.pren === id)) O.push({ ordine: t.id, creato: t.ora, stato: t.codice ? 'COMPLETED' : 'CREATED', metodo: t.fonte, carta: '', incassi: t.codice ? [{ id: t.id, stato: 'DECLINED', importo: t.lordo / 100, data: t.ora, codice: t.codice }] : [], rimborsi: [] });
  return { success: true, letto: adesso, ordini: O.sort((a, b) => a.creato.localeCompare(b.creato)) };
}
