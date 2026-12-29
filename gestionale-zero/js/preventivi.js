/* RICHIESTE DI PREVENTIVO: quelle che arrivano dal sito e quelle scritte in ufficio (tabella «preventivi»). Non occupano bus e non toccano i conti: per quelli ci sono i noleggi.
   Qui ci sono le regole, la lettura della riga e il salvataggio; le pagine stanno in preventivi-pagine.js. */
import * as R from './regole.js';
export const STATI = ['Nuovo', 'In Lavorazione', 'Inviato', 'Accettato', 'Rifiutato', 'Annullato'], SERVIZI = ['Gran Turismo', 'Limousine Bus', 'NCC / Mercedes V250D', 'Navetta Eventi', 'Viaggio di Gruppo'], CHIUSI = ['Accettato', 'Rifiutato', 'Annullato', 'Convertito'];
const riga = (v, min, msg) => { const t = String(v || '').trim().replace(/\s+/g, ' '); if (t.length < min) throw new Error(msg); return t; };
export const chiE = q => [q.nome, q.cognome].filter(Boolean).join(' ') || q.azienda || 'Richiesta', aperto = q => !CHIUSI.includes(q.stato), tratta = q => [q.da, q.a].filter(Boolean).join(', ');
/* prima chi aspetta ancora una risposta, poi le più recenti */
export const elenco = s => [...(s.preventivi || [])].sort((a, b) => (b.stato === 'Nuovo') - (a.stato === 'Nuovo') || b.ora.localeCompare(a.ora));
export const salva = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  const era = d.id ? R.trova(n.preventivi, d.id, 'Preventivo') : null, persone = Math.floor(Number(d.persone)), importo = Number(d.importo) || 0;
  const x = { nome: riga(d.nome, 2, 'Scrivi il nome.'), cognome: riga(d.cognome, 0), azienda: riga(d.azienda, 0), tel: riga(d.tel, 5, 'Scrivi il telefono.'), email: riga(d.email, 0), servizio: d.servizio, da: riga(d.da, 0), a: riga(d.a, 2, 'Scrivi la destinazione.'), giorno: d.giorno || '', persone, importo, dettagli: String(d.dettagli || '').replace(/\r\n?/g, '\n').trim().slice(0, 3000) };
  if (!SERVIZI.includes(x.servizio) && x.servizio !== era?.servizio) throw new Error('Scegli il servizio.'); if (x.giorno && !/^\d{4}-\d\d-\d\d$/.test(x.giorno)) throw new Error('La data non è valida.');
  if (!(persone >= 1 && persone <= 9999)) throw new Error('Scrivi quante persone sono.'); if (!Number.isInteger(importo) || importo < 0) throw new Error('Scrivi un importo valido.');
  if (era) Object.assign(era, x); else n.preventivi.push({ id: ctx.id, numero: '', ...x, messaggio: '', stato: 'Nuovo', sito: false, ora: ctx.ora }); return `Preventivo per ${chiE(x)}`;
});
export const segna = (s, d, ctx) => R.esegui(s, ctx, '', n => { const q = R.trova(n.preventivi, d.id, 'Preventivo'); if (!STATI.includes(d.stato)) throw new Error('Stato non valido.'); if (q.stato === 'Convertito') throw new Error('È già diventato una prenotazione.'); q.stato = d.stato; return `Preventivo per ${chiE(q)}: ${d.stato.toLowerCase()}`; });
/* il PDF lo fa il server: gli dà il numero definitivo e ne tiene una copia. Senza prezzo non parte; senza offerta nemmeno, perché il server al suo posto metterebbe il messaggio scritto dal cliente */
export const SENZA = 'Prima scrivi la tua offerta: è il testo che il cliente legge nel PDF.';
export const emetti = (s, d, ctx) => R.esegui(s, ctx, '', n => { const q = R.trova(n.preventivi, d.id, 'Preventivo'); if (!q.importo) throw new Error('Prima scrivi l’importo: tocca «Prepara».'); if (!q.dettagli) throw new Error(SENZA); return `PDF del preventivo per ${chiE(q)}`; });
export const testo = (q, chi, giorno) => `Buongiorno ${(q.nome || chiE(q)).split(' ')[0]}, le mando il preventivo${q.numero ? ' ' + q.numero : ''} per ${q.a || 'il servizio richiesto'}${giorno ? ' del ' + giorno : ''}. Resto a disposizione per qualsiasi domanda.\n${chi}, DELGROSSO Viaggi`;

/* ---------- dalla riga del database ---------- */
export function daRiga(r, { pulisci, bello, cent }) {
  const piu = t => String(t ?? '').split(/\r?\n/).map(pulisci).join('\n').trim(), sito = String(r.origine || '').toLowerCase() === 'sito';
  return { id: r.id, numero: pulisci(r.numero_preventivo), nome: bello(r.nome), cognome: bello(r.cognome), azienda: pulisci(r.azienda), tel: pulisci(r.telefono), email: pulisci(r.email), servizio: pulisci(r.servizio || r.servizio_richiesto) || SERVIZI[0], da: bello(r.luogo_partenza || r.partenza), a: bello(r.destinazione), giorno: String(r.data_partenza || r.data_viaggio || '').slice(0, 10), persone: Number(r.numero_passeggeri || r.passeggeri) || 1, messaggio: piu(r.messaggio || r.note_cliente), importo: cent(r.importo_preventivo || r.importo), dettagli: piu(r.dettagli_offerta), stato: [...STATI, 'Convertito'].includes(r.stato) ? r.stato : 'Nuovo', sito, ora: r.created_at || '', agg: r.updated_at || '' };
}

/* ---------- salvataggio vero (stesso interruttore, vedi scrivi.js) ---------- */
export function salvataggi({ ferma, euro }) {
  /* si scrive solo se nessuno l'ha cambiato intanto, e solo ciò che è diverso: toccare un dato dell'offerta annulla il PDF già fatto */
  const fresco = async (L, q) => { const [r] = await L.leggi('preventivi', { id: 'eq.' + q.id, select: 'id,updated_at' }); if (!r || (r.updated_at || '') !== q.agg) throw ferma('Nel frattempo questo preventivo è cambiato: ho riletto i dati, ricontrolla.', { rileggi: true }); };
  const CAMPI = { nome: q => ({ nome: q.nome }), cognome: q => ({ cognome: q.cognome || null }), azienda: q => ({ azienda: q.azienda || null }), tel: q => ({ telefono: q.tel }), email: q => ({ email: q.email || null }), servizio: q => ({ servizio: q.servizio, servizio_richiesto: q.servizio }), da: q => ({ luogo_partenza: q.da || null, partenza: q.da || null }), a: q => ({ destinazione: q.a }), giorno: q => ({ data_partenza: q.giorno || null, data_viaggio: q.giorno || null }), persone: q => ({ numero_passeggeri: q.persone, passeggeri: q.persone }), importo: q => ({ importo_preventivo: euro(q.importo), importo: euro(q.importo) }), dettagli: q => ({ dettagli_offerta: q.dettagli || null }) };
  const trova = (s, id) => R.trova(s.preventivi, id, 'Preventivo'), firma = ctx => ({ operatore: ctx.chi, data_modifica: ctx.ora });
  return [
    [salva, ['Il preventivo', async (L, { d, prima, dopo, ctx }) => {
      const q = trova(dopo, d.id || ctx.id), era = d.id ? trova(prima, d.id) : null, o = Object.assign({}, ...Object.entries(CAMPI).filter(([k]) => !era || era[k] !== q[k]).map(([, f]) => f(q)));
      if (!era) { await L.metti('preventivi', { id: q.id, origine: 'gestionale', stato: q.stato, ...o, ...firma(ctx) }); return ''; } if (!Object.keys(o).length) return ''; await fresco(L, era); await L.cambia('preventivi', q.id, { ...o, ...firma(ctx) }); return '';
    }]],
    [segna, ['Lo stato del preventivo', async (L, { d, prima, ctx }) => { await fresco(L, trova(prima, d.id)); await L.cambia('preventivi', d.id, { stato: d.stato, ...firma(ctx) }); return ''; }]],
    /* l'indirizzo del PDF vale mezz'ora e torna a chi l'ha chiesto dentro d */
    [emetti, ['Il PDF', async (L, { d, prima }) => { await fresco(L, trova(prima, d.id)); const r = await L.funzione('professional-quotes', { action: 'generate', id: d.id }); if (!r?.success || !/^https:\/\//.test(r.signedUrl || '')) throw ferma(r?.error || 'Il PDF non è pronto: riprova.', { rileggi: true }); d.url = r.signedUrl; d.numero = String(r.number || ''); return ''; }]]
  ];
}
