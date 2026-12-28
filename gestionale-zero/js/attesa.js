/* LISTA D'ATTESA: chi aspetta, in ordine di richiesta. Quando si libera un posto dice a chi tocca e prepara il messaggio. L'invio lo fa la persona. */
import * as R from './regole.js';
export const ORE = 24;
/* il posto va al primo della fila che ci sta. Chi è stato avvisato lo tiene per 24 ore, poi si passa al successivo */
export function fila(s, gitaId, adesso = Date.now()) {
  const g = R.gitaDi(s, gitaId), lib = g.bus.map(b => ({ id: b.id, n: R.postiLiberi(s, g.id, b.id).length })), X = s.attesa.filter(a => a.gita === gitaId).sort((a, b) => a.ora.localeCompare(b.ora)).map((a, i) => ({ ...a, posto: i + 1, scaduto: !!a.avvisato && adesso - Date.parse(a.avvisato) > ORE * 36e5 }));
  if (g.chiusa || g.annullata) return X.map(a => ({ ...a, tocca: false, bus: '' }));
  const dai = a => { const b = lib.filter(b => b.n >= a.quanti).sort((x, y) => x.n - y.n)[0]; if (b) b.n -= a.quanti; a.tocca = !!b; a.bus = b?.id || ''; };
  for (const a of X) if (a.avvisato && !a.scaduto) dai(a); for (const a of X) if (!a.avvisato) dai(a); for (const a of X) if (a.scaduto) dai(a); return X;
}
/* tutte le gite aperte con qualcuno che aspetta */
export const tutte = (s, oggi, adesso) => s.gite.filter(g => !g.chiusa && !g.annullata && g.data >= oggi && s.attesa.some(a => a.gita === g.id)).sort((a, b) => a.data.localeCompare(b.data)).map(g => ({ g, fila: fila(s, g.id, adesso) }));
export const daAvvisare = (s, oggi, adesso) => tutte(s, oggi, adesso).flatMap(x => x.fila.filter(a => a.tocca && !a.avvisato).map(a => ({ ...a, g: x.g })));
/* chi può salire adesso e prima no: serve a proporre il messaggio appena un posto si libera */
export function liberati(prima, dopo, oggi) { if (!dopo.attesa.length) return []; const era = new Set(daAvvisare(prima, oggi).map(a => a.id)), c = new Set(prima.attesa.map(a => a.id)); return daAvvisare(dopo, oggi).filter(a => c.has(a.id) && !era.has(a.id)); }
export const segnaAvvisato = (s, d, ctx) => R.esegui(s, ctx, '', n => { const a = R.trova(n.attesa, d.id, 'Richiesta'); a.avvisato = ctx.ora; return `Lista d’attesa: avvisato ${a.nome}`; });
export function testo(s, id, chi) {
  const a = R.trova(s.attesa, id, 'Richiesta'), g = R.gitaDi(s, a.gita), P = [...new Set(g.fermate.map(f => R.prezzoDi(g, f.nome)))].sort((x, y) => x - y), eu = c => (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', minimumFractionDigits: c % 100 ? 2 : 0 });
  return `Ciao ${a.nome.split(' ')[0]}! Sono ${chi} di DELGROSSO Viaggi.\n${a.quanti === 1 ? 'Si è liberato il posto' : `Si sono liberati i ${a.quanti} posti`} che aspettavi per «${g.nome}» di ${new Date(g.data + 'T12:00:00Z').toLocaleDateString('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })}${P.length === 1 ? `, ${eu(P[0])} a persona` : `, da ${eu(P[0])} a persona`}.\nTe ${a.quanti === 1 ? 'lo' : 'li'} tengo per ${ORE} ore: rispondi «sì» e ti confermo la prenotazione. Poi passo a chi aspetta dopo di te.`;
}
