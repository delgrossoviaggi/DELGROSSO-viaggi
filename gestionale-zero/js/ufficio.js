/* UFFICIO: notifiche, cose da fare, semaforo delle partenze, guasti e controllo del bus, quote e compensi, fornitori, messaggi, numeri.
   Sono le funzioni di ogni giorno del gestionale attuale, con le stesse regole, scritte su dati propri. */
import * as R from './regole.js';
import * as M from './gestione.js';
import * as E from './economia.js';
import * as PP from './paypal.js';
import { chiE, tratta } from './preventivi.js';
const somma = (xs, f) => xs.reduce((a, x) => a + f(x), 0), pulito = v => String(v || '').trim().replace(/\s+/g, ' '), serve = (v, n, msg) => { const t = pulito(v); if (t.length < n) throw new Error(msg); return t; }, giornoOk = v => { if (!/^\d{4}-\d\d-\d\d$/.test(v || '')) throw new Error('Scegli la data.'); return v; };
const eu = c => (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always', minimumFractionDigits: c % 100 ? 2 : 0 }), pl = (n, a, b) => `${n} ${n === 1 ? a : b}`, corta = d => new Date(d + 'T12:00:00Z').toLocaleDateString('it-IT', { timeZone: 'UTC', day: 'numeric', month: 'short' }), lunga = d => new Date(d + 'T12:00:00Z').toLocaleDateString('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
/* un dato salvato prima che esistessero queste pagine riceve gli archivi vuoti */
export function completa(s) { for (const k of ['attivita', 'guasti', 'controlliBus', 'passaggi', 'compensi', 'fornitori', 'costi', 'piante', 'archivio', 'bloccati', 'preventivi']) s[k] ||= []; s.doppieOk ||= {}; s.lette ||= {}; s.inviati ||= {}; s.avvisi ||= { prenotazioni: true, pagamenti: true, posti: true, scadenze: true, lavori: true }; return s; }

/* ---------- notifiche ---------- */
export const TIPI_AVVISO = { prenotazioni: 'Chi prenota', pagamenti: 'Chi paga e rimborsi', posti: 'Posti liberi per chi è in attesa', scadenze: 'Scadenze e guasti dei bus', lavori: 'Preventivi e attività' };
/* non è un archivio a parte: ogni avviso nasce dal dato vero, quindi sparisce se la cosa è risolta. Si salva solo che cosa è stato letto */
/* io = chi sta guardando: quello che ha registrato lui non è una novità, quello del collega sì. Del collega si guardano gli ultimi 3 giorni */
export function notifiche(s, oggi, io = '') {
  const out = [], metti = (tipo, id, ora, t, d, az, rif, grave) => { if (s.avvisi[tipo] !== false) out.push({ tipo, id, ora, t, d, az, rif, grave: !!grave, letta: !!s.lette[id] }); }, mattina = oggi + 'T06:00:00Z', gita = id => R.gitaDi(s, id);
  const da = new Date(Date.parse(mattina) - 3 * 864e5).toISOString(), autore = new Map(s.registro.map(r => [r.id, r.chi]));
  for (const p of s.prenotazioni) { const sito = p.fonte === 'sito', chi = autore.get(p.id); if (!sito && (!chi || chi === io || p.creata < da)) continue; metti('prenotazioni', 'p:' + p.id, p.creata, `${p.nome} ha prenotato`, `${gita(p.gita).nome}, ${corta(gita(p.gita).data)}, ${pl(p.posti.length, 'posto', 'posti')}, ${eu(p.totale)}. ${sito ? 'Dal sito' : 'Inserita da ' + chi}`, 'passeggero', p.id); }
  for (const m of s.movimenti) if (!m.tx && m.pren && (m.tipo === 'incasso' || m.tipo === 'rimborso') && m.chi !== io && autore.has(m.id) && m.ora >= da) { const p = R.prenDi(s, m.pren), r = R.residuo(s, p); metti('pagamenti', 'm:' + m.id, m.ora, m.tipo === 'incasso' ? `${p.nome} ha pagato ${eu(m.cent)}` : `Rimborsati ${eu(m.cent)} a ${p.nome}`, `${m.metodo}, registrato da ${m.chi}. ${gita(p.gita).nome}${m.tipo === 'incasso' ? r ? `, restano ${eu(r)}` : ', tutto pagato' : ''}`, 'passeggero', p.id); }
  for (const t of PP.conto(s)) { if (t.tipo === 'incasso' && t.stato === 'COMPLETATO') metti('pagamenti', 't:' + t.id, t.ora, `${t.nome} ha pagato ${eu(t.lordo)}`, `${t.pren && s.prenotazioni.some(p => p.id === t.pren) ? gita(R.prenDi(s, t.pren).gita).nome + '. ' : ''}${PP.FONTI[t.fonte] || 'PayPal'}, commissione ${eu(t.comm)}, netto ${eu(PP.netto(t))}`, 'ppTx', t.id); if (t.tipo === 'incasso' && t.stato === 'IN_ATTESA') metti('pagamenti', 'w:' + t.id, t.ora, `Pagamento di ${t.nome} in attesa`, `${eu(t.lordo)}: PayPal lo sta controllando, i soldi non sono ancora arrivati`, 'ppTx', t.id); if (t.tipo === 'rimborso') metti('pagamenti', 't:' + t.id, t.ora, `Rimborsati ${eu(t.lordo)} a ${t.nome}`, t.da ? `Fatto da ${t.da}, dal gestionale` : 'Fatto direttamente su PayPal', 'ppTx', t.id); }
  for (const a of s.attesa) { const g = s.gite.find(g => g.id === a.gita); if (!g || g.chiusa || g.data < oggi) continue; const b = Math.max(...g.bus.map(b => R.postiLiberi(s, g.id, b.id).length)); if (b >= a.quanti) metti('posti', 'a:' + a.id, a.ora, `C’è posto per ${a.nome}`, `${g.nome}, ${corta(g.data)}: aspetta ${pl(a.quanti, 'posto', 'posti')}, liberi ${b}`, 'gita', g.id); }
  for (const x of M.scadenze(s, oggi)) if (x.stato !== 'lontana' || x.rischio) metti('scadenze', `s:${x.id}:${x.data}:${x.stato}`, x.stato === 'scaduta' ? x.data + 'T06:00:00Z' : mattina, x.titolo, x.giorni < 0 ? `Scaduta da ${pl(-x.giorni, 'giorno', 'giorni')}` : x.giorni ? `Scade tra ${pl(x.giorni, 'giorno', 'giorni')}${x.rischio ? `, prima di ${x.rischio.nome}` : ''}` : 'Scade oggi', 'scadenza', x.id, x.giorni < 0);
  for (const g of s.guasti) if (!g.risolto) metti('scadenze', 'g:' + g.id, g.ora, `${R.mezzoDi(s, g).nome}: ${g.testo}`, g.grave ? 'Guasto grave: il bus non deve partire' : 'Problema da sistemare', 'guasto', g.id, g.grave);
  for (const n of s.noleggi) if (n.fonte === 'sito' && n.stato === 'preventivo') metti('lavori', 'n:' + n.id, n.chiesto, `${n.cliente} chiede un preventivo`, `${n.percorso}, ${corta(n.da)}`, 'noleggio', n.id);
  for (const q of s.preventivi || []) if (q.sito && q.stato === 'Nuovo') metti('lavori', 'q:' + q.id, q.ora, `${chiE(q)} chiede un preventivo`, [tratta(q), q.giorno && corta(q.giorno), pl(q.persone, 'persona', 'persone')].filter(Boolean).join(', '), 'preventivo', q.id);
  for (const a of s.attivita) if (!a.fatta && a.data <= oggi) metti('lavori', `c:${a.id}:${a.data}`, a.data + 'T06:00:00Z', a.testo, a.data < oggi ? `Doveva essere fatta il ${corta(a.data)}` : 'Da fare oggi', 'attivita', a.id, a.urgente);
  return out.sort((a, b) => a.letta - b.letta || b.ora.localeCompare(a.ora));
}
/* segnare letto non è un'operazione: niente registro, niente annulla */
export const segnaLette = (s, ids) => { const n = structuredClone(s); for (const i of ids) n.lette[i] = 1; return n; };
export const impostaAvviso = (s, d, ctx) => R.esegui(s, ctx, '', n => { if (!TIPI_AVVISO[d.tipo]) throw new Error('Avviso non valido.'); n.avvisi[d.tipo] = !!d.si; return `Avvisi, ${TIPI_AVVISO[d.tipo].toLowerCase()}: ${d.si ? 'accesi' : 'spenti'}`; });

/* ---------- note, clienti bloccati, doppie prenotazioni, fine settimana ---------- */
export const scriviNota = (s, d, ctx) => R.esegui(s, ctx, '', n => { const p = R.prenDi(n, d.pren), t = String(d.nota || '').trim().slice(0, 300); if (t) p.nota = t; else delete p.nota; return `${p.nome}: ${t ? 'nota scritta' : 'nota tolta'}`; });
export const blocca = (s, d, ctx) => R.esegui(s, ctx, '', n => { const k = R.telKey(d.tel), m = String(d.motivo || '').trim(); if (!k) throw new Error('Senza telefono non si può bloccare.'); if (m.length < 3) throw new Error('Scrivi il motivo.'); if (R.bloccato(n, d.tel)) throw new Error('È già bloccato.'); n.bloccati.push({ k, nome: d.nome, motivo: m, ora: ctx.ora, chi: ctx.chi }); return `Bloccato ${d.nome}: ${m}`; });
export const sblocca = (s, d, ctx) => R.esegui(s, ctx, '', n => { const b = R.bloccato(n, d.tel); if (!b) throw new Error('Non è bloccato.'); n.bloccati = n.bloccati.filter(x => x !== b); return `Sbloccato ${b.nome}`; });
/* lo stesso telefono con più prenotazioni attive sulla stessa gita. «Va bene così» vale finché non se ne aggiunge un'altra */
export function doppie(s, oggi) { const out = []; for (const g of s.gite) { if (g.annullata || g.chiusa || g.data < oggi) continue; const by = new Map(); for (const p of R.attive(s, g.id)) { const k = R.telKey(p.tel); if (k) by.set(k, [...(by.get(k) || []), p]); } for (const ps of by.values()) { const k = ps.map(p => p.id).sort().join(','); if (ps.length > 1 && !s.doppieOk[k]) out.push({ g, ps, k }); } } return out; }
export const doppiaOk = (s, d, ctx) => R.esegui(s, ctx, '', n => { n.doppieOk[d.k] = ctx.ora; return 'Doppia prenotazione controllata: va bene così'; });
/* i prossimi fine settimana e le feste, con quello che c'è; per i vuoti le gite già fatte che hanno reso di più, ognuna proposta una volta sola */
export function fineSettimana(s, oggi, quanti = 12) {
  const giro = classifica(s, oggi).filter(x => x.finita && x.utile > 0 && x.persone), nomi = new Set(), buone = giro.filter(x => !nomi.has(x.g.nome) && nomi.add(x.g.nome)), out = []; let d = oggi, k = 0;
  while (out.length < quanti) { const w = new Date(d + 'T12:00:00Z').getUTCDay(), f = M.festa(d); if (w === 6 || f) { const fine = w === 6 ? R.piuGiorni(d, 1) : d, qui = s.gite.filter(g => !g.annullata && g.data <= fine && M.fineGita(g) >= d); if (!(w === 0 && out.at(-1)?.fine === d)) out.push({ da: d, fine, festa: f || M.festa(fine), gite: qui, idea: qui.length || !buone.length ? null : buone[k++] || null }); } d = R.piuGiorni(d, 1); }
  return out;
}

/* chi si può invitare su una gita: ha detto sì alle novità, ha il telefono, non è bloccato e non è già a bordo. Prima chi viaggia di più */
export function daInvitare(s, gita) { const su = new Set(R.attive(s, gita).map(p => R.telKey(p.tel)).filter(Boolean)); return R.clienti(s).filter(c => { const k = R.telKey(c.tel); return k && c.consenso && !su.has(k) && !R.bloccato(s, c.tel); }).sort((a, b) => b.gite - a.gite || a.nome.localeCompare(b.nome, 'it')); }
export function testoPosti(s, gita, nome = '') { const g = R.gitaDi(s, gita), n = g.bus.reduce((t, b) => t + R.postiLiberi(s, gita, b.id).length, 0), da = Math.min(...g.fermate.map(f => R.prezzoDi(g, f.nome))); return `${nome ? `Ciao ${nome.split(' ')[0]}! ` : ''}${g.nome}, ${new Date(g.data + 'T12:00:00Z').toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })}: ${n === 1 ? 'è rimasto 1 posto' : `ci sono ancora ${n} posti`}. ${new Set(g.fermate.map(f => R.prezzoDi(g, f.nome))).size > 1 ? 'Da ' : ''}${(da / 100).toLocaleString('it-IT', { minimumFractionDigits: da % 100 ? 2 : 0 })} € a persona, si parte da ${g.fermate.map(f => f.nome).join(', ')}. Per prenotare rispondi qui. DELGROSSO Viaggi`; }

/* ---------- attività ---------- */
export const nuovaAttivita = (s, d, ctx) => R.esegui(s, ctx, '', n => { const t = serve(d.testo, 3, 'Scrivi che cosa c’è da fare.'); n.attivita.push({ id: ctx.id, testo: t, data: giornoOk(d.data), urgente: !!d.urgente, di: s.operatori.includes(d.di) ? d.di : '', fatta: '', chi: ctx.chi }); return `Da fare: ${t}`; });
export const fattaAttivita = (s, d, ctx) => R.esegui(s, ctx, '', n => { const a = n.attivita.find(x => x.id === d.id); if (!a) throw new Error('Attività non trovata.'); a.fatta = a.fatta ? '' : ctx.ora; return `${a.testo}: ${a.fatta ? 'fatta' : 'riaperta'}`; });

/* ---------- bus: guasti e controllo prima di partire ---------- */
export const CONTROLLO = { luci: 'Luci', gomme: 'Gomme', aria: 'Aria condizionata', porte: 'Porte', bagagliaio: 'Bagagliaio', estintore: 'Estintore', documenti: 'Documenti a bordo', pulizia: 'Pulizia', carburante: 'Carburante' };
export const nuovoGuasto = (s, d, ctx) => R.esegui(s, ctx, '', n => { const m = R.mezzoDi(n, d), t = serve(d.testo, 3, 'Scrivi che cosa non va.'); n.guasti.push({ id: ctx.id, mezzo: m.id, testo: t, grave: !!d.grave, ora: ctx.ora, chi: ctx.chi, risolto: '' }); return `${m.nome}, guasto: ${t}`; });
export const risolviGuasto = (s, d, ctx) => R.esegui(s, ctx, '', n => { const g = n.guasti.find(x => x.id === d.id); if (!g) throw new Error('Guasto non trovato.'); if (g.risolto) throw new Error('È già risolto.'); g.risolto = ctx.ora; g.come = pulito(d.come); return `${R.mezzoDi(n, g).nome}, risolto: ${g.testo}`; });
export const salvaControllo = (s, d, ctx) => R.esegui(s, ctx, '', n => { const m = R.mezzoDi(n, d), ok = Object.keys(CONTROLLO).filter(k => d.ok.includes(k)); if (d.gita) R.gitaDi(n, d.gita); n.controlliBus = n.controlliBus.filter(c => !(d.gita && c.gita === d.gita && c.mezzo === m.id)); n.controlliBus.push({ id: ctx.id, mezzo: m.id, gita: d.gita || '', ok, note: pulito(d.note), ora: ctx.ora, chi: ctx.chi }); return `Controllo di ${m.nome}: ${ok.length} su ${Object.keys(CONTROLLO).length} a posto`; });
export const mancaControllo = c => Object.keys(CONTROLLO).filter(k => !c.ok.includes(k)).map(k => CONTROLLO[k]);

/* ---------- partenze ---------- */
/* rosso da sistemare subito, giallo da sistemare, verde tutto a posto; ogni voce dice perché */
export function semaforo(s, g, oggi) {
  const ps = R.attive(s, g.id), d = R.giorniTra(oggi, g.data), rosso = [], giallo = [], c = R.contoGita(s, g.id), k = xs => pl(xs.length, 'cliente', 'clienti');
  for (const b of g.bus) { const f = s.guasti.filter(x => x.mezzo === b.mezzo && !x.risolto), nome = R.mezzoDi(s, b).nome; for (const x of f) (x.grave ? rosso : giallo).push(`${nome}: ${x.testo.toLowerCase()}`); if (d <= 1) { const v = s.controlliBus.find(x => x.gita === g.id && x.mezzo === b.mezzo); if (!v) rosso.push(`${nome}: controllo del bus da fare`); else if (mancaControllo(v).length) rosso.push(`${nome}, da vedere: ${mancaControllo(v).join(', ').toLowerCase()}`); } }
  for (const x of M.scadenze(s, oggi)) if (x.data < M.fineGita(g) && g.bus.some(b => b.mezzo === x.mezzo)) rosso.push(`${x.titolo}: scade prima della partenza`);
  const senza = ps.filter(p => p.totale > 0 && !R.pagato(s, p.id)); if (senza.length) (d <= 2 ? rosso : giallo).push(`${k(senza)} senza acconto`);
  if (c.daIncassare) giallo.push(`${eu(c.daIncassare)} da incassare`); const tel = ps.filter(p => !p.tel); if (tel.length) giallo.push(`${k(tel)} senza telefono`);
  const pro = ps.filter(p => p.tel && !s.inviati[p.id]?.promemoria); if (d <= 3 && pro.length) (d <= 1 ? rosso : giallo).push(`${k(pro)} senza promemoria`); if (g.minimo && c.persone < g.minimo) giallo.push(`${c.persone} iscritti su un minimo di ${g.minimo}`);
  return { giorni: d, persone: c.persone, rosso, giallo, colore: rosso.length ? 'rosso' : giallo.length ? 'giallo' : 'verde', senzaPromemoria: pro };
}
export const partenze = (s, oggi, giorni = 7) => s.gite.filter(g => !g.annullata && !g.chiusa && g.data >= oggi && g.data <= R.piuGiorni(oggi, giorni)).sort((a, b) => a.data.localeCompare(b.data)).map(g => ({ g, ...semaforo(s, g, oggi) }));
export const segnaRientro = (s, d, ctx) => R.esegui(s, ctx, '', n => { const p = R.prenDi(n, d.pren); R.aperta(R.gitaDi(n, p.gita)); if (p.annullata) throw new Error('La prenotazione è annullata.'); p.rientrato = !p.rientrato; return `${p.nome}: ${p.rientrato ? 'presente al ritorno' : 'non ancora risalito'}`; });
/* percorso su Google Maps: fermate in ordine, arrivo alla destinazione */
export const percorso = g => { const q = g.fermate.map(f => f.nome + (f.luogo ? ', ' + f.luogo : '')), v = q.slice(1, 9); return `https://www.google.com/maps/dir/?api=1&travelmode=driving&origin=${encodeURIComponent(q[0])}&destination=${encodeURIComponent(g.nome.split(/[,(]/)[0])}${v.length ? '&waypoints=' + encodeURIComponent(v.join('|')) : ''}`; };

/* ---------- messaggi già scritti: si apre WhatsApp e l'operatore preme invia ---------- */
export const MESSAGGI = { promemoria: 'Promemoria della partenza', sollecito: 'Acconto o saldo', orario: 'Cambio di orario', bus: 'Cambio di bus', invito: 'Prossime gite' };
const primo = n => n.split(' ')[0], ilGiorno = d => { const n = +d.slice(8); return `${n === 8 || n === 11 || n === 1 ? (n === 1 ? 'del 1°' : 'dell’' + n) : 'del ' + n} ${new Date(d + 'T12:00:00Z').toLocaleDateString('it-IT', { timeZone: 'UTC', month: 'long' })}`; };
export function messaggio(s, tipo, prenId, chi) {
  const p = R.prenDi(s, prenId), g = R.gitaDi(s, p.gita), f = g.fermate.find(x => x.nome === p.fermata), r = R.residuo(s, p), pg = R.pagato(s, p.id), testa = `Ciao ${primo(p.nome)}! Sono ${chi} di DELGROSSO Viaggi.`, posti = `${pl(p.posti.length, 'posto', 'posti')} (${p.posti.join(', ')})`, orario = `${p.fermata}${f?.luogo ? ', ' + f.luogo : ''}${f?.ora ? ' alle ' + f.ora : ''}`;
  if (tipo === 'promemoria') return `${testa}\nTi ricordo la gita «${g.nome}» di ${lunga(g.data)}.\nRitrovo: ${orario}. Hai ${posti}.${r ? `\nResta da saldare ${eu(r)}.` : ''}\nArriva qualche minuto prima. Buon viaggio!`;
  if (tipo === 'orario') return `${testa}\nPer la gita «${g.nome}» di ${lunga(g.data)} cambia l’orario.\nNuovo ritrovo: ${orario}. I tuoi posti restano gli stessi.\nRispondi «ok» per conferma. Grazie!`;
  if (tipo === 'bus') return `${testa}\nPer la gita «${g.nome}» di ${lunga(g.data)} cambia l’autobus: si viaggia su ${(m => m.esterno ? `un altro autobus da ${R.postiMezzo(m).length} posti` : m.nome)(R.trova(s.mezzi, R.busDi(g, p.bus).mezzo, 'Mezzo'))}.\n${p.postiPrima ? `${p.posti.length === 1 ? 'Il tuo nuovo posto è il' : 'I tuoi nuovi posti sono'} ${p.posti.join(', ')} (prima ${p.postiPrima.join(', ')}).` : p.posti.length === 1 ? `Il tuo posto resta il ${p.posti[0]}.` : `I tuoi posti restano ${p.posti.join(', ')}.`}\nRitrovo e orario non cambiano: ${orario}. Grazie!`;
  if (pg > 0) return `${testa}\nTi ricordo il saldo per la gita «${g.nome}» ${ilGiorno(g.data)}: restano ${eu(r)} (totale ${eu(p.totale)}, hai già versato ${eu(pg)}).\nGrazie e a presto!`;
  return `${testa}\nTi scrivo per la prenotazione della gita «${g.nome}» ${ilGiorno(g.data)}: ${posti}, totale ${eu(p.totale)}.\n${g.pagamentoIntero ? 'Il posto si blocca solo con il pagamento intero: finché non arriva può essere dato ad altri.' : 'Manca ancora l’acconto: senza acconto, dopo 2 giorni dalla prenotazione i posti vengono liberati.'}\nGrazie!`;
}
export const segnaInviato = (s, d, ctx) => R.esegui(s, ctx, '', n => { const p = R.prenDi(n, d.pren); if (!MESSAGGI[d.tipo]) throw new Error('Messaggio non valido.'); (n.inviati[p.id] ||= {})[d.tipo] = ctx.ora; return `${MESSAGGI[d.tipo]}, aperto WhatsApp per ${p.nome}`; });
/* ---------- orari delle fermate ---------- */
/* '05:30' più 15 minuti; oltre la mezzanotte riparte da zero */
export const spostaOra = (ora, min) => { const [h, m] = ora.split(':').map(Number), t = ((h * 60 + m + min) % 1440 + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`; };
export const minutiTra = (a, b) => { const f = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; }; return f(b) - f(a); };
/* chi sale dove l'orario è cambiato va avvisato di nuovo */
const daAvvisare = (n, g, nomi) => { g.orari = [...new Set([...(g.orari || []), ...nomi])]; for (const p of R.attive(n, g.id)) if (nomi.includes(p.fermata) && n.inviati[p.id]) delete n.inviati[p.id].orario; };
export const segnaOrari = (s, d, ctx) => R.esegui(s, ctx, '', n => { const g = R.aperta(R.gitaDi(n, d.gita)); daAvvisare(n, g, d.fermate); return `${g.nome}, orario cambiato: ${d.fermate.join(', ')}`; });
export const cambiaOrari = (s, d, ctx) => R.esegui(s, ctx, '', n => { const g = R.aperta(R.gitaDi(n, d.gita)), nomi = []; for (const f of g.fermate) { const o = d.ore[f.nome]; if (o === undefined || o === (f.ora || '')) continue; if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(o)) throw new Error(`Scrivi l’ora di ${f.nome}.`); f.ora = o; nomi.push(f.nome); } if (!nomi.length) throw new Error('Gli orari sono gli stessi di prima.'); g.fermate.sort((a, b) => (a.ora || '99').localeCompare(b.ora || '99')); daAvvisare(n, g, nomi); return `${g.nome}, nuovi orari: ${g.fermate.filter(f => nomi.includes(f.nome)).map(f => `${f.nome} ${f.ora}`).join(', ')}`; });
export const perOrario = (s, gita) => { const g = R.gitaDi(s, gita); return R.attive(s, gita).filter(p => (g.orari || []).includes(p.fermata)); };

/* ---------- riepilogo della sera ---------- */
export function sera(s, oggi) {
  const domani = R.piuGiorni(oggi, 1), P = M.periodo(s, oggi, oggi), nuove = s.prenotazioni.filter(p => !p.annullata && R.giornoDi(p.creata) === oggi).sort((a, b) => b.creata.localeCompare(a.creata)), hanno = new Map(), G = s.gite.filter(g => !g.annullata);
  for (const m of P.lista) if (M.segno(m) > 0 && m.pren) { const p = R.prenDi(s, m.pren), x = hanno.get(p.id) || { p, cent: 0, metodi: new Set() }; x.cent += m.cent; x.metodi.add(m.metodo); hanno.set(p.id, x); }
  return { nuove, persone: somma(nuove, p => p.posti.length), pagano: [...hanno.values()], entrate: P.entrate, uscite: P.uscite, domani: { gite: G.filter(g => g.data === domani), inGiro: G.filter(g => g.data < domani && M.fineGita(g) >= domani), noleggi: s.noleggi.filter(n => n.stato !== 'preventivo' && n.stato !== 'annullato' && n.da <= domani && n.a >= domani), scadenze: s.scadenze.filter(x => x.data === domani), attivita: s.attivita.filter(a => !a.fatta && a.data <= domani) }, resta: s.attivita.filter(a => !a.fatta && a.data <= oggi).length };
}
/* da mandare al collega: numeri e gite, nessun nome di cliente */
export function testoSera(s, oggi) { const x = sera(s, oggi), d = x.domani; return `Riepilogo di ${lunga(oggi)}\n${x.nuove.length ? `${pl(x.nuove.length, 'prenotazione nuova', 'prenotazioni nuove')}, ${pl(x.persone, 'persona', 'persone')}` : 'Nessuna prenotazione nuova'}\nEntrati ${eu(x.entrate)}, usciti ${eu(x.uscite)}\nDomani: ${[...d.gite.map(g => `${g.nome} (${R.contoGita(s, g.id).persone} persone, prima fermata ${g.fermate[0]?.ora || 'da decidere'})`), ...d.noleggi.map(() => 'un noleggio'), ...(d.attivita.length ? [pl(d.attivita.length, 'cosa da fare', 'cose da fare')] : [])].join(', ') || 'niente in programma'}`; }

export const liberaScaduti = (s, d, ctx) => R.esegui(s, ctx, '', n => { const oggi = R.giornoDi(ctx.ora), xs = d.ids.map(id => R.prenDi(n, id)); if (!xs.length) throw new Error('Scegli almeno una prenotazione.'); for (const p of xs) { if (!R.scaduta(n, p, oggi)) throw new Error(`${p.nome} nel frattempo ha pagato o non è più in ritardo.`); p.annullata = true; p.trattenuto = false; p.liberata = true; } return `Liberati ${pl(somma(xs, p => p.posti.length), 'posto', 'posti')} senza acconto: ${xs.map(p => p.nome).join(', ')}`; });

/* ---------- quote e compensi ---------- */
/* quota = incassi di ciascuno sulla gita, più o meno i passaggi, meno i rimborsi (prima dalla quota di chi ha restituito).
   I pagamenti online stanno sul conto PayPal: non sono di nessuno dei due e restano a parte. Passare una quota non sposta contanti */
export function quoteGita(s, gitaId) {
  const q = Object.fromEntries(s.operatori.map(o => [o, 0])); let online = 0;
  for (const p of s.prenotazioni.filter(p => p.gita === gitaId)) { const v = Object.fromEntries(s.operatori.map(o => [o, 0])), ms = s.movimenti.filter(m => m.pren === p.id); for (const m of ms) { if (m.tx) online += M.segno(m) * m.cent; else if (m.tipo === 'incasso') v[m.chi] += m.cent; }
    for (const m of ms) if (m.tipo === 'rimborso' && !m.tx) { let c = m.cent; for (const o of [m.chi, ...s.operatori.filter(o => o !== m.chi)]) { const t = Math.min(c, v[o]); v[o] -= t; c -= t; } } for (const o of s.operatori) q[o] += v[o]; }
  for (const x of s.passaggi) if (x.gita === gitaId) { q[x.da] -= x.cent; q[x.a] += x.cent; } return { q, online };
}
export const quoteAnno = (s, anno) => { const righe = s.gite.filter(g => g.data.startsWith(anno)).map(g => ({ g, ...quoteGita(s, g.id) })).filter(r => r.online || Object.values(r.q).some(Boolean)).sort((a, b) => b.g.data.localeCompare(a.g.data)); return { righe, tot: Object.fromEntries(s.operatori.map(o => [o, somma(righe, r => r.q[o])])), online: somma(righe, r => r.online) }; };
export const passaQuota = (s, d, ctx) => R.esegui(s, ctx, '', n => { const g = R.gitaDi(n, d.gita); if (!n.operatori.includes(d.a) || d.a === ctx.chi) throw new Error('Scegli il collega.'); if (R.importo(d.cent) > quoteGita(n, g.id).q[ctx.chi]) throw new Error('La tua quota su questa gita è più bassa.'); n.passaggi.push({ id: ctx.id, gita: g.id, da: ctx.chi, a: d.a, cent: d.cent, ora: ctx.ora }); return `Quota passata a ${d.a}, ${g.nome}`; });
export const compensoAvuto = (s, c) => somma(s.movimenti.filter(m => m.compenso === c.id && m.tipo === 'consegna'), m => m.cent);
export const nuovoCompenso = (s, d, ctx) => R.esegui(s, ctx, '', n => { if (!n.operatori.includes(d.per)) throw new Error('Scegli a chi spetta.'); const t = serve(d.testo, 3, 'Scrivi per che cosa.'); if (d.gita) R.gitaDi(n, d.gita); n.compensi.push({ id: ctx.id, per: d.per, testo: t, cent: R.importo(d.cent), data: giornoOk(d.data), gita: d.gita || '' }); return `Compenso di ${d.per}: ${t}`; });
export const pagaCompenso = (s, d, ctx) => R.esegui(s, ctx, '', n => { const c = n.compensi.find(x => x.id === d.id); if (!c) throw new Error('Compenso non trovato.'); const resta = c.cent - compensoAvuto(n, c), da = n.operatori.find(o => o !== c.per); if (resta <= 0) throw new Error('Compenso già pagato.'); if (R.cassa(n, da) < resta) throw new Error(`${da} non ha abbastanza contanti in cassa.`); n.movimenti.push({ id: ctx.id, tipo: 'consegna', compenso: c.id, cent: resta, metodo: 'Contanti', chi: da, a: c.per, ora: ctx.ora, scrittoDa: ctx.chi }); return `Compenso pagato a ${c.per}: ${c.testo}`; });

/* ---------- fornitori ---------- */
export const TIPI_FORNITORE = ['Ristorante', 'Hotel', 'Guida', 'Ingressi', 'Autista', 'Officina', 'Altro'];
const VOCE_FORN = { Guida: 'Ingressi e guide', Ingressi: 'Ingressi e guide', Autista: 'Autista', Officina: 'Officina' };
export const nuovoFornitore = (s, d, ctx) => R.esegui(s, ctx, '', n => { const t = serve(d.nome, 2, 'Scrivi il nome.'); if (!TIPI_FORNITORE.includes(d.tipo)) throw new Error('Scegli il tipo.'); if (n.fornitori.some(f => f.nome.toLowerCase() === t.toLowerCase())) throw new Error('C’è già.'); n.fornitori.push({ id: ctx.id, nome: t, tipo: d.tipo, tel: pulito(d.tel) }); return `Nuovo fornitore: ${t}`; });
export const nuovoCosto = (s, d, ctx) => R.esegui(s, ctx, '', n => { const f = n.fornitori.find(x => x.id === d.fornitore); if (!f) throw new Error('Scegli il fornitore.'); if (d.gita) R.aperta(R.gitaDi(n, d.gita)); n.costi.push({ id: ctx.id, fornitore: f.id, gita: d.gita || '', cent: R.importo(d.cent), entro: giornoOk(d.entro), nota: pulito(d.nota), pagato: '' }); return `Da pagare a ${f.nome}`; });
export const pagaCosto = (s, d, ctx) => R.esegui(s, ctx, '', n => { const c = n.costi.find(x => x.id === d.id); if (!c) throw new Error('Costo non trovato.'); if (c.pagato) throw new Error('È già pagato.'); const f = n.fornitori.find(x => x.id === c.fornitore), v = VOCE_FORN[f.tipo] || 'Altro'; c.pagato = ctx.ora; c.mov = ctx.id; n.movimenti.push({ id: ctx.id, tipo: 'spesa', categoria: M.USCITE.includes(v) ? v : 'Altro', cent: c.cent, metodo: R.metodo(d.metodo), nota: f.nome + (c.nota ? ', ' + c.nota : ''), fornitore: f.id, ...(c.gita ? { gita: c.gita } : {}), giorno: R.giornoDi(ctx.ora), chi: ctx.chi, ora: ctx.ora }); return `Pagato ${f.nome}`; });
/* se la spesa viene annullata nei conti, il costo torna da pagare */
export const daPagare = (s, c) => !c.pagato || s.movimenti.find(m => m.id === c.mov)?.tipo === 'annullato';

/* ---------- numeri ---------- */
export const classifica = (s, oggi) => s.gite.filter(g => !g.annullata).map(g => { const q = E.quadroGita(s, g.id, oggi), cap = R.capienza(s, g); return { g, utile: q.utile, margine: q.margine, persone: q.persone, piena: cap ? q.persone / cap : 0, finita: q.finita }; }).sort((a, b) => b.utile - a.utile);
export function paesi(s) { const by = new Map(); for (const p of s.prenotazioni) if (!p.annullata) { const r = by.get(p.fermata) || { nome: p.fermata, persone: 0, prenotazioni: 0, cent: 0 }; r.persone += p.posti.length; r.prenotazioni++; r.cent += p.totale; by.set(p.fermata, r); } return [...by.values()].sort((a, b) => b.persone - a.persone); }
/* ha viaggiato, non ha gite in programma e ha detto sì alle novità */
export const daRiconquistare = (s, oggi) => R.clienti(s).filter(c => c.consenso && c.tel).map(c => { const d = c.lista.filter(p => !p.annullata).map(p => R.gitaDi(s, p.gita).data).sort(); return { ...c, ultima: d.at(-1) || '' }; }).filter(c => c.ultima && c.ultima < oggi).sort((a, b) => a.ultima.localeCompare(b.ultima));
export const senzaRisposta = s => R.clienti(s).filter(c => c.tel && !s.consensi[c.k]);
export const invito = (s, c, chi, oggi) => { const g = s.gite.filter(g => !g.annullata && !g.chiusa && g.data > oggi && !c.lista.some(p => p.gita === g.id)).sort((a, b) => a.data.localeCompare(b.data)).slice(0, 3); return `Ciao ${primo(c.nome)}! Sono ${chi} di DELGROSSO Viaggi.\nEcco le prossime gite:\n${g.map(g => `${g.nome}, ${lunga(g.data)}, ${eu(g.prezzo)}`).join('\n')}\nSe ti interessa rispondimi qui. Se non vuoi più ricevere le gite, scrivimi NO.`; };
export function anno(s, a, oggi) { const mesi = Array.from({ length: 12 }, (_, i) => { const m = `${a}-${String(i + 1).padStart(2, '0')}`, p = M.periodo(s, m + '-01', m + '-31'); return { mese: m, entrate: p.entrate, uscite: p.uscite, utile: p.utile, commissioni: PP.riepilogo(s, m + '-01', m + '-31').commissioni }; }), p = M.periodo(s, a + '-01-01', a + '-12-31'); return { mesi, ...p, compensi: somma(s.compensi.filter(c => c.data.startsWith(a)), c => c.cent), futuro: a > oggi.slice(0, 4) }; }

/* ---------- operatori ---------- */
export const AREE = ['Gite e prenotazioni', 'Soldi e cassa', 'Clienti', 'Bus', 'Documenti', 'Amministrazione'];
/* le stesse regole di dg_private.has_permission nel database: qui si leggono soltanto, a decidere è il database */
const MODULI = ['operazioni', 'cassa', 'crm', 'flotta', 'documenti', 'admin'], SCRIVE = { operatore: ['operazioni', 'cassa', 'flotta', 'crm', 'documenti'], cassa: ['cassa', 'crm', 'documenti'] }, LEGGE = { operatore: SCRIVE.operatore, cassa: ['operazioni', ...SCRIVE.cassa], lettura: MODULI.filter(m => m !== 'admin') };
export const RUOLI = { admin: 'Amministratore', operatore: 'Operatore', cassa: 'Cassa', lettura: 'Sola lettura' };
export function puo(o, area) {
  if (!RUOLI[o?.ruolo]) return 'niente';
  const m = MODULI[AREE.indexOf(area)], si = a => { const x = o.permessi?.[m]?.[a]; return x != null ? String(x) === 'true' : o.ruolo === 'admin' || !!(a === 'read' ? LEGGE : SCRIVE)[o.ruolo]?.includes(m); }, [r, w, d] = ['read', 'write', 'delete'].map(si);
  return r && w && d ? 'tutto' : !r && !w && !d ? 'niente' : r && !w && !d ? 'solo vedere' : r && w ? 'tutto, ma non cancellare' : 'in parte';
}

/* ---------- esportazione ---------- */
export function archivio(s, k) {
  const d = v => (v || '').slice(0, 10).split('-').reverse().join('/'), e = c => (c / 100).toFixed(2).replace('.', ','), righe = { prenotazioni: () => [['Gita', 'Data gita', 'Cliente', 'Telefono', 'Fermata', 'Posti', 'Totale', 'Pagato', 'Resta', 'Stato', 'Arrivata da'], ...s.prenotazioni.map(p => { const g = R.gitaDi(s, p.gita); return [g.nome, d(g.data), p.nome, p.tel, p.fermata, p.posti.join(' '), e(p.totale), e(R.pagato(s, p.id)), e(R.residuo(s, p)), p.annullata ? 'Annullata' : 'Attiva', p.fonte === 'sito' ? 'Sito' : 'Ufficio']; })],
    clienti: () => [['Cliente', 'Telefono', 'Gite', 'Speso', 'Deve', 'Vuole le novità'], ...R.clienti(s).map(c => [c.nome, c.tel, c.gite, e(c.speso), e(c.residuo), c.consenso ? 'Sì' : 'No'])],
    gite: () => [['Gita', 'Data', 'Prezzo', 'Persone', 'Venduto', 'Incassato', 'Spese', 'Stato'], ...s.gite.map(g => { const c = R.contoGita(s, g.id); return [g.nome, d(g.data), e(g.prezzo), c.persone, e(somma(R.attive(s, g.id), p => p.totale)), e(c.incassato), e(c.spese), g.annullata ? 'Annullata' : g.chiusa ? 'Chiusa' : 'Aperta']; })] }[k]();
  return righe.map(r => r.map(M.cella).join(';')).join('\r\n');
}

/* ---------- dati finti per provare ---------- */
export function provaUfficio(s, oggi) {
  if (s.ufficioProva) return completa(s); const n = completa(structuredClone(s)), g = k => R.piuGiorni(oggi, k), o = (k, h) => g(k) + `T${h}:00Z`; n.ufficioProva = true;
  for (const t of PP.conto(n)) if (t.pren) { const p = n.prenotazioni.find(p => p.id === t.pren); if (p) p.fonte = 'sito'; } for (const m of n.scadenze.slice(4)) n.lette[`s:${m.id}:${m.data}:lontana`] = 1;
  n.attivita.push({ id: 'at1', testo: 'Richiamare la scuola per Matera', data: g(0), urgente: true, di: 'Nicola', fatta: '', chi: 'Nicola' }, { id: 'at2', testo: 'Confermare il parcheggio a Napoli', data: g(1), urgente: false, di: 'Raffaele', fatta: '', chi: 'Nicola' }, { id: 'at3', testo: 'Ordinare le locandine di Venezia', data: g(6), urgente: false, di: '', fatta: '', chi: 'Raffaele' });
  n.guasti.push({ id: 'gu1', mezzo: 'bianco', testo: 'Tergicristallo destro da cambiare', grave: false, ora: o(-2, '17:40'), chi: 'Raffaele', risolto: '' });
  n.preventivi.push({ id: 'qsito', numero: 'PRE-PROVA', nome: 'Associazione', cognome: 'di prova', azienda: '', tel: '555 0188', email: '', servizio: 'Gran Turismo', da: 'Apricena', a: 'Roma', giorno: g(30), persone: 48, messaggio: 'Vorremmo partire la mattina presto e tornare in serata.', importo: 0, dettagli: '', stato: 'Nuovo', sito: true, ora: o(-1, '11:25') });
  n.fornitori.push({ id: 'fo1', nome: 'Ristorante di prova', tipo: 'Ristorante', tel: '555 0181' }, { id: 'fo2', nome: 'Guida di prova', tipo: 'Guida', tel: '555 0182' }); n.costi.push({ id: 'co1', fornitore: 'fo2', gita: 'napoli', cent: 12000, entro: g(2), nota: 'Visita guidata', pagato: '' }, { id: 'co2', fornitore: 'fo1', gita: 'roma', cent: 24000, entro: g(9), nota: 'Acconto pranzo', pagato: '' });
  n.compensi.push({ id: 'cm1', per: 'Nicola', testo: 'Accompagnamento a Salerno', cent: 5000, data: g(-3), gita: 'salerno' });
  for (const x of doppie(completa(n), oggi).slice(1)) n.doppieOk[x.k] = o(-1, '09:00');
  return n;
}
/* una prenotazione che arriva dal sito già pagata: per vedere tutto il giro, dalla notifica ai conti */
/* d.paga === false: prenota e basta, il pagamento arriva dopo */
export const simulaSito = (s, d, ctx) => { const oggi = R.giornoDi(ctx.ora), g = s.gite.filter(g => !g.chiusa && g.data > oggi && g.bus.some(b => R.postiLiberi(s, g.id, b.id).length >= 2)).sort((a, b) => a.data.localeCompare(b.data))[0]; if (!g) throw new Error('Non ci sono gite con due posti liberi.'); const b = g.bus.find(b => R.postiLiberi(s, g.id, b.id).length >= 2), nomi = ['Giulia Prova', 'Matteo Esempio', 'Irene Prova', 'Tommaso Esempio'], k = s.prenotazioni.filter(p => p.fonte === 'sito').length, nome = nomi[k % nomi.length];
  let n = R.prenota(s, { gita: g.id, bus: b.id, nome, tel: '555 02' + String(10 + k), fermata: g.fermate[0].nome, posti: R.vicini(s, g.id, b.id, 2), consenso: true }, ctx); n = structuredClone(n); const p = R.prenDi(n, ctx.id); p.fonte = 'sito'; if (d.paga !== false) n.pp.conto.push(PP.incassoFinto(p, ctx.ora, ['card', 'paypal', 'applepay', 'googlepay'][PP.conto(s).length % 4])); n.registro[0].testo = `Dal sito: ${n.registro[0].testo}`; n.registro[0].chi = 'Sito'; return d.paga === false ? n : PP.aggiorna(n, {}, { ...ctx, id: ctx.id + ':pp' }); };
/* chi pagherebbe adesso dal link: prima chi ha prenotato dal sito, dal più recente */
export const chiPaga = (s, oggi) => s.prenotazioni.filter(p => !p.annullata && !gitaPassata(s, p, oggi) && R.residuo(s, p) > 0 && !PP.conto(s).some(t => t.pren === p.id && t.stato === 'IN_ATTESA')).sort((a, b) => (b.fonte === 'sito') - (a.fonte === 'sito') || b.creata.localeCompare(a.creata))[0];
const gitaPassata = (s, p, oggi) => { const g = R.gitaDi(s, p.gita); return g.chiusa || g.annullata || g.data < oggi; };
