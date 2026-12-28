/* REGOLE di viaggi, contabilità, flotta, scadenze, calendario e noleggi. Come regole.js: nessuna schermata, importi in centesimi, ogni operazione restituisce uno stato nuovo. */
import * as R from './regole.js';
const { esegui, importo, metodo, aperta, trova, piuGiorni, giornoDi } = R;
export const USCITE = [...R.CATEGORIE.slice(0, -1), 'Officina', 'Assicurazione', 'Bollo', 'Stipendi', 'Pubblicità', 'Ufficio', 'Altro'], ENTRATE = ['Noleggio', 'Limousine Bus', 'Altro'];
/* ogni quanti mesi si rinnova di solito: è solo il valore proposto, si cambia a mano */
export const TIPI_SCADENZA = { Revisione: 12, Assicurazione: 12, Bollo: 12, Tachigrafo: 24, Estintori: 6, Tagliando: 12, Patente: 60, CQC: 60, Pagamento: 0, Altro: 0 };
const testo = (v, min, msg) => { const t = String(v || '').trim().replace(/\s+/g, ' '); if (t.length < min) throw new Error(msg); return t; };
const data = (v, msg = 'Scegli la data.') => { if (!/^\d{4}-\d\d-\d\d$/.test(v || '')) throw new Error(msg); return v; };
export const piuMesi = (g, n) => { const [a, m, d] = g.split('-').map(Number), x = new Date(Date.UTC(a, m - 1 + n, 1, 12)), ult = new Date(Date.UTC(x.getUTCFullYear(), x.getUTCMonth() + 1, 0, 12)).getUTCDate(); x.setUTCDate(Math.min(d, ult)); return x.toISOString().slice(0, 10); };
export const fineGita = g => g.fine || g.data;
const tocca = (a1, b1, a2, b2) => a1 <= b2 && a2 <= b1;

/* ---------- calendario ---------- */
/* chi occupa un bus in quei giorni: gite, noleggi confermati, officina */
export function impegniMezzo(s, mezzo, da, a, tranne = '') {
  return [...s.gite.filter(g => !g.annullata && g.id !== tranne && g.bus.some(b => b.mezzo === mezzo) && tocca(g.data, fineGita(g), da, a)).map(g => ({ tipo: 'gita', nome: g.nome, id: g.id })),
    ...s.noleggi.filter(n => n.stato === 'confermato' && n.id !== tranne && n.mezzo === mezzo && tocca(n.da, n.a, da, a)).map(n => ({ tipo: 'noleggio', nome: 'Noleggio ' + n.cliente, id: n.id })),
    ...s.fermi.filter(f => f.id !== tranne && f.mezzo === mezzo && tocca(f.da, f.a, da, a)).map(f => ({ tipo: 'officina', nome: f.motivo, id: f.id }))];
}
function mezzoLibero(s, mezzo, da, a, tranne) { const x = impegniMezzo(s, mezzo, da, a, tranne)[0], m = R.mezzoDi(s, { mezzo }); if (x) throw new Error(`${m.nome} è già occupato in quei giorni: ${x.nome}.`); return m; }
/* tutto quello che succede in un giorno, già in ordine */
export const delGiorno = (s, d) => [...s.gite.filter(g => !g.annullata && g.data <= d && fineGita(g) >= d).map(g => ({ tipo: 'gita', id: g.id, nome: g.nome, mezzi: g.bus.map(b => b.mezzo), g })),
  ...s.noleggi.filter(n => n.stato !== 'annullato' && n.da <= d && n.a >= d).map(n => ({ tipo: 'noleggio', id: n.id, nome: n.cliente, mezzi: [n.mezzo], forse: n.stato === 'preventivo', n })),
  ...s.fermi.filter(f => f.da <= d && f.a >= d).map(f => ({ tipo: 'officina', id: f.id, nome: f.motivo, mezzi: [f.mezzo], f })),
  ...s.scadenze.filter(x => x.data === d).map(x => ({ tipo: 'scadenza', id: x.id, nome: titoloScadenza(s, x), mezzi: [], x }))];
/* le settimane del mese, da lunedì a domenica, compresi i giorni di bordo */
export function settimane(mese) { const primo = mese + '-01', g = (new Date(primo + 'T12:00:00Z').getUTCDay() + 6) % 7, out = []; let d = piuGiorni(primo, -g); do { out.push(Array.from({ length: 7 }, (_, i) => piuGiorni(d, i))); d = piuGiorni(d, 7); } while (d.slice(0, 7) === mese); return out; }
export function pasqua(y) { const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = b >> 2, e = b % 4, g = Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3), h = (19 * a + b - d - g + 15) % 30, l = (32 + 2 * e + 2 * (c >> 2) - h - c % 4) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114; return `${y}-0${Math.floor(n / 31)}-${String(n % 31 + 1).padStart(2, '0')}`; }
const FESTE = { '01-01': 'Capodanno', '01-06': 'Epifania', '04-25': 'Liberazione', '05-01': 'Festa del lavoro', '06-02': 'Festa della Repubblica', '08-15': 'Ferragosto', '10-04': 'San Francesco', '11-01': 'Ognissanti', '12-08': 'Immacolata', '12-25': 'Natale', '12-26': 'Santo Stefano' };
export const festa = d => { const p = pasqua(+d.slice(0, 4)); return d === p ? 'Pasqua' : d === piuGiorni(p, 1) ? 'Pasquetta' : FESTE[d.slice(5)] || ''; };
/* sabati, domeniche e feste senza nessuna uscita: giorni buoni per una nuova gita */
export const giorniLiberi = (s, da, a) => { const out = []; for (let d = da; d <= a; d = piuGiorni(d, 1)) { const w = new Date(d + 'T12:00:00Z').getUTCDay(); if ((w === 0 || w === 6 || festa(d)) && !delGiorno(s, d).some(x => x.tipo === 'gita' || x.tipo === 'noleggio')) out.push(d); } return out; };

/* ---------- viaggi ---------- */
export const costiPrevisti = p => Object.values(p || {}).reduce((a, c) => a + (c || 0), 0);
export const stimaCarburante = (km, imp) => Math.round(km / imp.kmLitro * imp.gasolio);
/* crea una gita o ne modifica una: le prenotazioni già fatte tengono prezzo e posti */
export const salvaGita = (s, d, ctx) => esegui(s, ctx, '', n => {
  const nome = testo(d.nome, 2, 'Scrivi la destinazione.'), gia = d.id ? aperta(R.gitaDi(n, d.id)) : null; data(d.data);
  if (d.data < giornoDi(ctx.ora) && (!gia || gia.data !== d.data)) throw new Error('Scegli una data da oggi in poi.');
  const fine = d.fine && d.fine !== d.data ? data(d.fine) : ''; if (fine && fine < d.data) throw new Error('Il ritorno è prima della partenza.');
  const fermate = d.fermate.map(f => ({ nome: String(f.nome || '').trim(), ora: f.ora || '', luogo: String(f.luogo || '').trim(), ...(f.prezzo ? { prezzo: importo(f.prezzo) } : {}) })).filter(f => f.nome);
  if (!fermate.length) throw new Error('Scrivi almeno una fermata.');
  if (new Set(fermate.map(f => f.nome.toLowerCase())).size !== fermate.length) throw new Error('Una fermata è scritta due volte.');
  fermate.sort((a, b) => (a.ora || '99').localeCompare(b.ora || '99'));
  const m = mezzoLibero(n, d.mezzo, d.data, fine || d.data, d.id); if (m.soloNoleggio) throw new Error(`${m.nome} si usa solo per i noleggi.`);
  const campi = { nome, data: d.data, fine, rientro: d.rientro || '', prezzo: importo(d.prezzo), previsti: d.previsti || {}, costi: costiPrevisti(d.previsti), minimo: d.minimo || 0, fermate, inclusi: (d.inclusi || []).map(x => String(x).trim()).filter(Boolean), autista: d.autista || '', pagamentoIntero: !!d.pagamentoIntero, foto: d.foto ?? gia?.foto ?? '' };
  if (!gia) { n.gite.push({ id: ctx.id, ...campi, bus: [{ id: 'b1', mezzo: d.mezzo }], chiusa: false, online: false }); return `Nuova gita: ${nome}`; }
  const ps = R.attive(n, gia.id), via = ps.find(p => !fermate.some(f => f.nome === p.fermata)); if (via) throw new Error(`Alla fermata ${via.fermata} c’è già ${via.nome}: non si può togliere.`);
  for (const b of gia.bus.slice(1)) mezzoLibero(n, b.mezzo, d.data, fine || d.data, d.id);
  if (gia.bus.slice(1).some(b => b.mezzo === d.mezzo)) throw new Error('Questo bus è già sulla gita.');
  const cambia = gia.bus[0].mezzo !== d.mezzo, posti = new Set(R.postiMezzo(m)); if (cambia && R.sulBus(n, gia.id, gia.bus[0].id).some(p => p.posti.some(x => !posti.has(x)))) throw new Error(`Su ${m.nome} mancano posti già prenotati.`);
  Object.assign(gia, campi); gia.bus[0].mezzo = d.mezzo; if (cambia) { delete gia.bus[0].pianta; delete gia.bus[0].riservati; } return `Modificata la gita ${nome}`;
});
/* sul sito o nascosta: una gita nuova parte nascosta, così prima si controlla */
export const sitoGita = (s, d, ctx) => esegui(s, ctx, '', n => { const g = aperta(R.gitaDi(n, d.gita)); g.online = !!d.si; return `${g.nome}: ${d.si ? 'adesso è sul sito' : 'tolta dal sito'}`; });
/* locandina già pronta, usata così com'è: ricorda i dati della gita di quel momento, per avvisare se poi cambiano */
export const allegaLocandina = (s, d, ctx) => esegui(s, ctx, '', n => { const g = R.gitaDi(n, d.gita); g.allegata = d.foto || ''; g.allegataDati = d.foto ? testoPost(n, g.id) : ''; return d.foto ? `Locandina allegata, ${g.nome}` : `Locandina allegata tolta, ${g.nome}`; });
export const allegataSuperata = (s, gitaId) => { const g = R.gitaDi(s, gitaId); return !!g.allegata && g.allegataDati !== testoPost(s, gitaId); };
export const finitaGita = (s, d, ctx) => esegui(s, ctx, '', n => { const g = R.gitaDi(n, d.gita); g.finita = d.foto || ''; g.finitaAutore = d.autore || ''; return `Immagine rifinita, ${g.nome}`; });
export const sfondoGita = (s, d, ctx) => esegui(s, ctx, '', n => { const g = R.gitaDi(n, d.gita); g.sfondo = d.sfondo || ''; return `Sfondo della locandina, ${g.nome}`; });
export const fotoGita = (s, d, ctx) => esegui(s, ctx, '', n => { const g = R.gitaDi(n, d.gita); g.foto = d.foto || ''; return `Foto della locandina, ${g.nome}`; });
/* la gita non parte: posti liberati e, per chi ha già pagato, compare il rimborso da fare */
export const annullaGita = (s, d, ctx) => esegui(s, ctx, '', n => { const g = aperta(R.gitaDi(n, d.gita)), m = testo(d.motivo, 3, 'Scrivi il motivo.'); for (const p of R.attive(n, g.id)) { p.annullata = true; p.trattenuto = false; } g.annullata = true; g.chiusa = true; return `Annullata la gita ${g.nome}: ${m}`; });

/* ---------- contabilità ---------- */
export const giornoMov = m => m.giorno || giornoDi(m.ora);
const SEGNO = { incasso: 1, entrata: 1, rimborso: -1, spesa: -1 };
export const segno = m => SEGNO[m.tipo] || 0;
export function descrivi(s, m) {
  if (m.pren) { const p = R.prenDi(s, m.pren); return { titolo: p.nome, sotto: R.gitaDi(s, p.gita).nome, voce: m.tipo === 'rimborso' ? 'Rimborsi' : 'Gite' }; }
  if (m.tipo === 'consegna') return { titolo: `Da ${m.chi} a ${m.a}`, sotto: 'Consegna contanti', voce: 'Consegna' };
  const n = m.noleggio && s.noleggi.find(x => x.id === m.noleggio), g = m.gita && s.gite.find(x => x.id === m.gita), z = m.mezzo && s.mezzi.find(x => x.id === m.mezzo);
  return { titolo: m.nota || n?.cliente || m.categoria, sotto: [m.nota || n ? m.categoria : '', g?.nome, z?.nome].filter(Boolean).join(', ') || 'Spesa generale', voce: m.categoria };
}
/* entrate e uscite di un periodo, con il dettaglio per voce. Le consegne tra colleghi non sono né entrate né uscite */
export function periodo(s, da, a) {
  const lista = s.movimenti.filter(m => segno(m) && giornoMov(m) >= da && giornoMov(m) <= a).sort((x, y) => giornoMov(y).localeCompare(giornoMov(x)) || y.ora.localeCompare(x.ora)), voci = {}; let entrate = 0, uscite = 0;
  for (const m of lista) { const v = descrivi(s, m).voce, k = segno(m); if (k > 0) entrate += m.cent; else uscite += m.cent; (voci[(k > 0 ? 'E:' : 'U:') + v] ||= { voce: v, segno: k, cent: 0 }).cent += m.cent; }
  return { lista, entrate, uscite, utile: entrate - uscite, voci: Object.values(voci).sort((x, y) => y.cent - x.cent) };
}
export const mesi = (s, mese, quanti) => Array.from({ length: quanti }, (_, i) => { const m = piuMesi(mese + '-01', i - quanti + 1).slice(0, 7), p = periodo(s, m + '-01', m + '-31'); return { mese: m, entrate: p.entrate, uscite: p.uscite, utile: p.utile }; });
const giornoContabile = (d, ctx) => { const g = d.giorno || giornoDi(ctx.ora); data(g); if (g > giornoDi(ctx.ora)) throw new Error('La data è nel futuro.'); return g; };
export const registra = (s, d, ctx) => esegui(s, ctx, '', n => {
  const entra = d.tipo === 'entrata'; if (!(entra ? ENTRATE : USCITE).includes(d.categoria)) throw new Error('Scegli la voce.');
  if (d.gita) aperta(R.gitaDi(n, d.gita)); if (d.mezzo) R.mezzoDi(n, d);
  n.movimenti.push({ id: ctx.id, tipo: entra ? 'entrata' : 'spesa', categoria: d.categoria, cent: importo(d.cent), metodo: metodo(d.metodo), nota: String(d.nota || '').trim(), ...(d.gita ? { gita: d.gita } : {}), ...(d.mezzo ? { mezzo: d.mezzo } : {}), giorno: giornoContabile(d, ctx), ...([4, 5, 10, 22].includes(+d.iva) ? { iva: +d.iva } : {}), chi: ctx.chi, ora: ctx.ora });
  return `${entra ? 'Entrata' : 'Spesa'} ${d.categoria.toLowerCase()}`;
});
/* un errore non si cancella: il movimento resta nel registro come annullato e non conta più */
export const annullaMovimento = (s, d, ctx) => esegui(s, ctx, '', n => { const m = trova(n.movimenti, d.id, 'Registrazione'); if (m.tipo === 'annullato') throw new Error('È già annullata.'); if (m.tx) throw new Error('Viene dal conto PayPal: non si annulla a mano. Se serve, fai il rimborso.'); if (m.tipo === 'consegna') throw new Error('Per correggere una consegna, registra la consegna al contrario.'); m.era = m.tipo; m.tipo = 'annullato'; return `Annullata la registrazione: ${descrivi(s, trova(s.movimenti, d.id, 'Registrazione')).titolo}`; });
export const contoGite = s => s.gite.filter(g => !g.annullata).map(g => ({ g, ...R.contoGita(s, g.id), costi: Math.max(g.costi || 0, R.contoGita(s, g.id).spese) })).sort((a, b) => b.g.data.localeCompare(a.g.data));
/* una casella per Excel: virgolette dove servono, e un testo che inizia come una formula resta testo */
export const cella = v => { let t = String(v ?? ''); if (/^[=+\-@\t]/.test(t)) t = "'" + t; return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
/* foglio per il commercialista: punto e virgola e virgola decimale, come lo vuole Excel in italiano */
export const csv = (s, da, a) => ['Data;Tipo;Voce;Descrizione;Riferimento;Pagamento;Operatore;IVA %;Importo', ...periodo(s, da, a).lista.slice().reverse().map(m => { const x = descrivi(s, m); return [giornoMov(m).split('-').reverse().join('/'), segno(m) > 0 ? 'Entrata' : 'Uscita', x.voce, x.titolo, x.sotto, m.metodo, m.chi, m.iva || ''].map(cella).join(';') + ';' + (segno(m) * m.cent / 100).toFixed(2).replace('.', ','); })].join('\r\n');

/* ---------- noleggi ---------- */
export const incassatoNoleggio = (s, id) => s.movimenti.reduce((a, m) => a + (m.noleggio === id ? segno(m) * m.cent : 0), 0);
export const residuoNoleggio = (s, n) => n.stato === 'confermato' ? Math.max(0, n.importo - incassatoNoleggio(s, n.id)) : 0;
export const salvaNoleggio = (s, d, ctx) => esegui(s, ctx, '', n => {
  const x = { cliente: testo(d.cliente, 2, 'Scrivi il cliente.'), tel: String(d.tel || '').trim(), percorso: testo(d.percorso, 2, 'Scrivi il percorso.'), da: data(d.da), a: data(d.a || d.da), mezzo: R.mezzoDi(n, d).id, importo: importo(d.importo) }; if (x.a < x.da) throw new Error('Il ritorno è prima della partenza.');
  if (d.confermato) mezzoLibero(n, x.mezzo, x.da, x.a, ''); n.noleggi.push({ id: ctx.id, ...x, stato: d.confermato ? 'confermato' : 'preventivo' }); return `${d.confermato ? 'Noleggio' : 'Preventivo'} per ${x.cliente}`;
});
export const statoNoleggio = (s, d, ctx) => esegui(s, ctx, '', n => { const x = trova(n.noleggi, d.id, 'Noleggio'); if (!['confermato', 'annullato'].includes(d.stato)) throw new Error('Stato non valido.'); if (d.stato === 'confermato') mezzoLibero(n, x.mezzo, x.da, x.a, x.id); if (d.stato === 'annullato' && incassatoNoleggio(n, x.id) > 0) throw new Error('Ha già pagato: annulla prima l’incasso nei conti.'); x.stato = d.stato; return `Noleggio ${x.cliente}: ${d.stato}`; });
export const incassaNoleggio = (s, d, ctx) => esegui(s, ctx, '', n => { const x = trova(n.noleggi, d.id, 'Noleggio'), forse = x.stato === 'preventivo'; if (importo(d.cent) > (forse ? x.importo - incassatoNoleggio(n, x.id) : residuoNoleggio(n, x))) throw new Error('L’importo supera quanto resta da pagare.'); n.movimenti.push({ id: ctx.id, tipo: 'entrata', categoria: R.mezzoDi(n, x).soloNoleggio ? 'Limousine Bus' : 'Noleggio', noleggio: x.id, cent: d.cent, metodo: metodo(d.metodo), giorno: giornoDi(ctx.ora), chi: ctx.chi, ora: ctx.ora }); if (forse) { mezzoLibero(n, x.mezzo, x.da, x.a, x.id); x.stato = 'confermato'; } return `${forse ? 'Acconto e conferma del' : 'Incasso'} noleggio ${forse ? 'di' : 'da'} ${x.cliente}`; });

/* ---------- flotta e scadenze ---------- */
export const diChi = (s, x) => x.mezzo ? R.mezzoDi(s, x).nome : x.autista ? trova(s.autisti, x.autista, 'Persona').nome : 'Azienda';
export const titoloScadenza = (s, x) => `${x.tipo === 'Altro' || x.tipo === 'Pagamento' ? x.nota || x.tipo : x.tipo}, ${diChi(s, x)}`;
/* la prima gita o il primo noleggio che partirebbe con il documento già scaduto */
export function rischio(s, x, oggi) {
  if (!x.mezzo && !x.autista) return null;
  const v = [...s.gite.filter(g => !g.chiusa && fineGita(g) >= oggi && fineGita(g) > x.data && (x.mezzo ? g.bus.some(b => b.mezzo === x.mezzo) : g.autista === x.autista)).map(g => ({ nome: g.nome, data: g.data })), ...s.noleggi.filter(n => n.stato === 'confermato' && x.mezzo && n.mezzo === x.mezzo && n.a >= oggi && n.a > x.data).map(n => ({ nome: 'noleggio ' + n.cliente, data: n.da }))];
  return v.sort((a, b) => a.data.localeCompare(b.data))[0] || null;
}
export const scadenze = (s, oggi) => s.scadenze.map(x => { const g = R.giorniTra(oggi, x.data); return { ...x, giorni: g, titolo: titoloScadenza(s, x), stato: g < 0 ? 'scaduta' : g <= 30 ? 'vicina' : 'lontana', rischio: rischio(s, x, oggi) }; }).sort((a, b) => a.data.localeCompare(b.data));
export const nuovaScadenza = (s, d, ctx) => esegui(s, ctx, '', n => { if (!(d.tipo in TIPI_SCADENZA)) throw new Error('Scegli il tipo di scadenza.'); if (['Altro', 'Pagamento'].includes(d.tipo)) testo(d.nota, 2, 'Scrivi di che cosa si tratta.'); const x = { id: ctx.id, tipo: d.tipo, ...(d.mezzo ? { mezzo: d.mezzo } : d.autista ? { autista: d.autista } : {}), data: data(d.data), ogni: d.ogni || 0, nota: String(d.nota || '').trim(), ...(d.importo ? { importo: importo(d.importo) } : {}), storico: [] }; const t = titoloScadenza(n, x); n.scadenze.push(x); return `Nuova scadenza: ${t}`; });
/* fatta: se si ripete passa da sola alla data dopo, altrimenti esce dall'elenco. Il costo, se scritto, va nei conti */
export const scadenzaFatta = (s, d, ctx) => esegui(s, ctx, '', n => {
  const x = trova(n.scadenze, d.id, 'Scadenza'), t = titoloScadenza(n, x), oggi = giornoDi(ctx.ora);
  if (d.cent) n.movimenti.push({ id: ctx.id, tipo: 'spesa', categoria: USCITE.includes(x.tipo) ? x.tipo : x.mezzo ? 'Officina' : 'Altro', cent: importo(d.cent), metodo: metodo(d.metodo), nota: t, ...(x.mezzo ? { mezzo: x.mezzo } : {}), giorno: oggi, chi: ctx.chi, ora: ctx.ora });
  if (x.ogni) { const base = x.data; x.data = d.prossima ? data(d.prossima) : piuMesi(base, x.ogni); if (x.data <= base) throw new Error('La nuova scadenza deve essere dopo quella di prima.'); x.storico.push({ era: base, fatta: oggi, cent: d.cent || 0 }); } else n.scadenze = n.scadenze.filter(y => y !== x);
  return `Fatta: ${t}`;
});
export const togliScadenza = (s, d, ctx) => esegui(s, ctx, '', n => { const x = trova(n.scadenze, d.id, 'Scadenza'); n.scadenze = n.scadenze.filter(y => y !== x); return `Tolta la scadenza ${titoloScadenza(s, x)}`; });
export const fermaMezzo = (s, d, ctx) => esegui(s, ctx, '', n => { const da = data(d.da), a = data(d.a || d.da), motivo = testo(d.motivo, 3, 'Scrivi il motivo.'); if (a < da) throw new Error('La fine è prima dell’inizio.'); const m = mezzoLibero(n, d.mezzo, da, a, ''); n.fermi.push({ id: ctx.id, mezzo: d.mezzo, da, a, motivo }); return `${m.nome} fermo: ${motivo}`; });
export const riattivaMezzo = (s, d, ctx) => esegui(s, ctx, '', n => { const f = trova(n.fermi, d.id, 'Sosta'); n.fermi = n.fermi.filter(x => x !== f); return `${R.mezzoDi(n, f).nome} di nuovo disponibile`; });
export const segnaKm = (s, d, ctx) => esegui(s, ctx, '', n => { const m = R.mezzoDi(n, d); if (!Number.isInteger(d.km) || d.km < (m.km || 0)) throw new Error('I km non possono diminuire.'); m.km = d.km; return `${m.nome}: ${d.km} km`; });
export const consumi = (s, d, ctx) => esegui(s, ctx, '', n => { if (!(d.kmLitro > .5 && d.kmLitro < 20)) throw new Error('Scrivi quanti km fa con un litro, per esempio 3,3.'); n.imp = { kmLitro: d.kmLitro, gasolio: importo(d.gasolio) }; return 'Aggiornati consumo e prezzo del gasolio'; });
export function schedaMezzo(s, id, oggi) {
  const anno = oggi.slice(0, 4), uscite = [...s.gite.filter(g => !g.annullata && g.bus.some(b => b.mezzo === id)).map(g => ({ nome: g.nome, data: g.data, fine: fineGita(g), gita: g.id })), ...s.noleggi.filter(n => n.stato === 'confermato' && n.mezzo === id).map(n => ({ nome: 'Noleggio ' + n.cliente, data: n.da, fine: n.a }))].sort((a, b) => a.data.localeCompare(b.data));
  return { prossima: uscite.find(u => u.fine >= oggi) || null, uscite: uscite.filter(u => u.data.startsWith(anno)).length, spese: s.movimenti.filter(m => m.tipo === 'spesa' && m.mezzo === id && giornoMov(m).startsWith(anno)).reduce((a, m) => a + m.cent, 0), fermo: s.fermi.find(f => f.mezzo === id && f.a >= oggi) || null, scadenze: scadenze(s, oggi).filter(x => x.mezzo === id) };
}
/* tutto quello che aspetta una decisione, in un numero solo */
export const daSbrigare = (s, oggi) => ({ clienti: R.daFare(s, oggi), scadenze: scadenze(s, oggi).filter(x => x.stato !== 'lontana' || x.rischio), noleggi: s.noleggi.filter(n => residuoNoleggio(s, n) > 0 && R.giorniTra(oggi, n.da) <= 7) });

/* ---------- testi delle locandine ---------- */
export function momento(s, gitaId) { const g = R.gitaDi(s, gitaId), liberi = R.capienza(s, g) - R.contoGita(s, gitaId).persone; return liberi <= 0 ? { k: 'completo', t: 'Completo', liberi } : liberi <= 10 ? { k: 'ultimi', t: liberi === 1 ? 'Ultimo posto' : `Ultimi ${liberi} posti`, liberi } : { k: 'annuncio', t: '', liberi }; }
/* fermate raggruppate per prezzo, dal più basso */
export const prezzi = g => { const by = new Map(); for (const f of g.fermate) { const p = R.prezzoDi(g, f.nome); by.set(p, [...(by.get(p) || []), f]); } return [...by].sort((a, b) => a[0] - b[0]).map(([cent, fermate]) => ({ cent, fermate })); };
const eu = c => (c / 100).toLocaleString('it-IT', { minimumFractionDigits: c % 100 ? 2 : 0 }) + ' €', giornoLungo = d => new Date(d + 'T12:00:00Z').toLocaleDateString('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export function testoPost(s, gitaId) {
  const g = R.gitaDi(s, gitaId), m = momento(s, gitaId), tag = g.nome.normalize('NFD').replace(/[^A-Za-z ]/g, '').split(' ').filter(w => w.length > 3).slice(0, 2).map(w => '#' + w.toLowerCase());
  return [m.k === 'completo' ? `${g.nome}: il bus è completo.` : m.k === 'ultimi' ? `${g.nome}: ${m.liberi === 1 ? 'resta 1 posto' : `restano ${m.liberi} posti`}.` : `${g.nome}, si parte ${giornoLungo(g.data)}.`, m.k === 'annuncio' ? '' : `Partenza ${giornoLungo(g.data)}.`, g.fine ? `Ritorno ${giornoLungo(g.fine)}.` : '', '',
    ...prezzi(g).map(p => `${eu(p.cent)} a persona da ${p.fermate.map(f => f.nome).join(', ')}`), '', 'Orari di partenza', ...g.fermate.map(f => `${f.ora || 'Orario da comunicare'} ${f.nome}${f.luogo ? ', ' + f.luogo : ''}`), '', g.inclusi?.length ? 'Compreso: ' + g.inclusi.join(', ') + '.' : '', g.minimo ? `Partenza garantita con almeno ${g.minimo} persone.` : '', g.pagamentoIntero ? 'Pagamento alla prenotazione.' : 'Il posto si blocca con un acconto.', '', m.k === 'completo' ? 'Per la lista d’attesa scrivi su WhatsApp al 320 881 5899.' : 'Prenota su WhatsApp al 320 881 5899 o su www.delgrossoviaggi.it', '', ['#delgrossoviaggi', '#gite', '#pullman', '#sansevero', ...tag].join(' ')].join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
export const TEMI = { neve: /neve|sci|campitello|roccaraso|montagna|alpi|dolomit/i, natale: /natal|luci|presepi|gregorio|mercatin/i, carnevale: /carneval|viareggio|putignano/i, mare: /mare|spiaggi|isola|isole|tremiti|costa|amalfi|gargano|vieste|gallipoli/i, citta: /roma|napoli|milano|firenze|bologna|torino|bari|matera|palermo|pisa|verona|venezia|musical|concerto|stadio/i };
export const tema = nome => Object.keys(TEMI).find(k => TEMI[k].test(nome)) || 'colline';
