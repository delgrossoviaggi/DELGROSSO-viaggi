/* CAPIGRUPPO: scuole, parrocchie, associazioni. Un gruppo è una prenotazione sola, con un referente, un prezzo concordato, i posti gratis e i nomi.
   Così posti, incassi, conti, cambio bus e appello funzionano come per tutti gli altri. */
import * as R from './regole.js';
export const TIPI = ['Scuola', 'Parrocchia', 'Associazione', 'Azienda', 'Amici e famiglie'];
const pulito = (v, n = 80) => String(v || '').trim().replace(/\s+/g, ' ').slice(0, n), intero = (v, min, che) => { if (!Number.isInteger(v) || v < min) throw new Error(che); return v; };
export const totaleGruppo = (quanti, prezzo, gratis) => Math.max(0, quanti - gratis) * prezzo;
export const gruppi = s => s.prenotazioni.filter(p => p.gruppo && !p.annullata).sort((a, b) => R.gitaDi(s, a.gita).data.localeCompare(R.gitaDi(s, b.gita).data) || a.nome.localeCompare(b.nome, 'it'));
const controlla = d => { intero(d.quanti, 2, 'Un gruppo ha almeno 2 persone.'); intero(d.prezzo, 0, 'Scrivi il prezzo a persona.'); intero(d.gratis, 0, 'Quanti posti gratis?'); if (d.gratis >= d.quanti) throw new Error('I posti gratis devono essere meno delle persone.'); if (d.entro && !/^\d{4}-\d\d-\d\d$/.test(d.entro)) throw new Error('Data non valida.'); };
export function nuovoGruppo(s, d, ctx) {
  controlla(d); const g = R.gitaDi(s, d.gita), referente = pulito(d.referente), tel = pulito(d.tel, 20); if (referente.length < 2) throw new Error('Scrivi il nome del referente.'); if (!R.telKey(tel)) throw new Error('Scrivi il telefono del referente.');
  const bus = d.bus || g.bus.map(b => [b.id, R.postiLiberi(s, g.id, b.id).length]).filter(x => x[1] >= d.quanti).sort((a, b) => a[1] - b[1])[0]?.[0]; if (!bus) throw new Error(`Nessun bus di questa gita ha ${d.quanti} posti liberi: dividi il gruppo o aggiungi un bus.`);
  const posti = R.vicini(s, g.id, bus, d.quanti); if (!posti.length) throw new Error(`Su questo bus non ci sono ${d.quanti} posti liberi.`); if (s.registro.some(r => r.id === ctx.id)) return s;
  const n = R.prenota(s, { gita: g.id, bus, nome: pulito(d.nome), tel, fermata: d.fermata, posti, nota: d.nota }, ctx), p = R.prenDi(n, ctx.id); p.totale = totaleGruppo(d.quanti, d.prezzo, d.gratis);
  p.gruppo = { tipo: TIPI.includes(d.tipo) ? d.tipo : TIPI[2], referente, prezzo: d.prezzo, gratis: d.gratis, entro: d.entro || '', nomi: [], su: [] }; n.registro[0].testo = `Gruppo ${p.nome}, ${g.nome}: ${d.quanti} posti`; return n;
}
/* persone, prezzo, posti gratis e termine. Se il gruppo cresce i posti nuovi si cercano accanto agli altri, se cala si liberano gli ultimi */
export const cambiaGruppo = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  controlla(d); const p = R.prenDi(n, d.pren), g = R.aperta(R.gitaDi(n, p.gita)); if (p.annullata || !p.gruppo) throw new Error('Gruppo non trovato.'); const tot = totaleGruppo(d.quanti, d.prezzo, d.gratis), pg = R.pagato(n, p.id); if (tot < pg) throw new Error('Il gruppo ha già pagato di più: registra prima il rimborso.');
  if (d.quanti > p.posti.length) { const piu = d.quanti - p.posti.length, lib = R.postiLiberi(n, g.id, p.bus); if (lib.length < piu) throw new Error(`Su questo bus restano ${lib.length} posti liberi, ne servono ${piu}.`); p.posti = [...p.posti, ...accanto(n, g, p, lib, piu)]; }
  else if (d.quanti < p.posti.length) { if (p.gruppo.nomi.slice(d.quanti).some(Boolean)) throw new Error('Prima togli i nomi di chi non viene più.'); p.posti = p.posti.slice(0, d.quanti); p.gruppo.su = p.gruppo.su.filter(i => i < d.quanti); }
  Object.assign(p.gruppo, { prezzo: d.prezzo, gratis: d.gratis, entro: d.entro || '' }); p.totale = tot; p.salito = p.gruppo.su.length === p.posti.length; return `Gruppo ${p.nome}: ${d.quanti} persone, totale ${tot / 100} €`;
});
function accanto(s, g, p, lib, k) { const m = R.mezzoDi(s, R.busDi(g, p.bus)), D = new Map(); m.file.forEach((f, r) => f.forEach((n, c) => D.set(n, [r, c]))); if (m.davanti) D.set(m.davanti, [-1.4, 3]); const mio = p.posti.map(n => D.get(n)).filter(Boolean), d = n => Math.min(...mio.map(q => Math.abs(q[0] - D.get(n)[0]) * 2.2 + Math.abs(q[1] - D.get(n)[1]))); return [...lib].sort((a, b) => d(a) - d(b) || a - b).slice(0, k); }
/* un nome per riga: il primo siede nel primo posto, e così via */
export const scriviNomi = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  const p = R.prenDi(n, d.pren); R.aperta(R.gitaDi(n, p.gita)); if (!p.gruppo || p.annullata) throw new Error('Gruppo non trovato.'); const nomi = String(d.testo || '').split(/[\n;]+/).map(x => pulito(x.replace(/^\s*\d+\s*[.)\-]\s*/, ''))).filter(Boolean); if (nomi.length > p.posti.length) throw new Error(`Hai scritto ${nomi.length} nomi per ${p.posti.length} posti.`);
  const era = p.gruppo.nomi, su = new Set(p.gruppo.su.map(i => era[i]).filter(Boolean)); if (JSON.stringify(era) !== JSON.stringify(nomi)) p.gruppo.su = nomi.map((x, i) => su.has(x) ? i : -1).filter(i => i >= 0); p.gruppo.nomi = nomi; p.salito = p.gruppo.su.length === p.posti.length; return `Gruppo ${p.nome}: ${nomi.length} nomi su ${p.posti.length}`;
});
/* appello persona per persona; `tutti` li segna in un colpo */
export const appello = (s, d, ctx) => R.esegui(s, ctx, '', n => {
  const p = R.prenDi(n, d.pren); R.aperta(R.gitaDi(n, p.gita)); if (!p.gruppo || p.annullata) throw new Error('Gruppo non trovato.'); const G = p.gruppo, su = new Set(p.salito ? p.posti.map((_, i) => i) : G.su);
  if (d.tutti) { if (su.size === p.posti.length) su.clear(); else p.posti.forEach((_, i) => su.add(i)); } else { if (!(d.i >= 0 && d.i < p.posti.length)) throw new Error('Persona non trovata.'); su.has(d.i) ? su.delete(d.i) : su.add(d.i); }
  G.su = [...su].sort((a, b) => a - b); p.salito = su.size === p.posti.length; return `Gruppo ${p.nome}: ${su.size} a bordo su ${p.posti.length}`;
});
export const aBordo = p => p.salito ? p.posti.length : p.gruppo ? p.gruppo.su.length : 0;
export const sulBusOra = p => new Set(p.salito ? p.posti.map((_, i) => i) : p.gruppo?.su || []);
const eu = c => (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always', minimumFractionDigits: c % 100 ? 2 : 0 }), giorno = d => new Date(d + 'T12:00:00Z').toLocaleDateString('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
export function testoGruppo(s, id, chi) {
  const p = R.prenDi(s, id), G = p.gruppo, g = R.gitaDi(s, p.gita), f = g.fermate.find(x => x.nome === p.fermata), r = R.residuo(s, p), pg = R.pagato(s, id), manca = p.posti.length - G.nomi.length;
  return `Ciao ${G.referente.split(' ')[0]}! Sono ${chi} di DELGROSSO Viaggi.\nRiepilogo per «${p.nome}», gita «${g.nome}» di ${giorno(g.data)}:\n- ${p.posti.length} posti${G.gratis ? `, di cui ${G.gratis} gratis` : ''}, a ${eu(G.prezzo)} a persona\n- totale ${eu(p.totale)}${pg ? `, versati ${eu(pg)}` : ''}${r ? `, restano ${eu(r)}` : ': tutto pagato'}${r && G.entro ? ` entro ${giorno(G.entro)}` : ''}\n- ritrovo ${p.fermata}${f?.luogo ? ', ' + f.luogo : ''}${f?.ora ? ' alle ' + f.ora : ''}${manca > 0 ? `\nMi mancano ancora ${manca === 1 ? '1 nome' : manca + ' nomi'}: me li mandi qui, uno per riga?` : ''}\nGrazie!`;
}
