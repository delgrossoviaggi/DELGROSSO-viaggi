/* GRUPPI WHATSAPP DELLE GITE. Il gruppo si crea in WhatsApp; qui si tiene il link d'invito di ogni bus e si vede chi l'ha già ricevuto.
   Da qui non parte niente da solo: si apre WhatsApp con il testo pronto e preme invia chi è al gestionale. Il link si manda solo a chi ha detto sì. */
import * as R from './regole.js';
const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`;
/* il link copiato da WhatsApp spesso ha testo intorno o parametri in fondo: si tiene solo l'invito */
export function linkGruppo(t) { const m = String(t || '').match(/https:\/\/chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9_-]{8,})/); if (!m) throw new Error('Incolla il link d’invito del gruppo: comincia con https://chat.whatsapp.com/'); return 'https://chat.whatsapp.com/' + m[1]; }
/* numero per WhatsApp, con il prefisso: '' se manca qualcosa. Un numero estero vale solo se scritto con + o 00 */
export function numero(t) {
  const raw = String(t || '').trim(); let d = raw.replace(/\D/g, ''); const estero = raw.startsWith('+') || d.startsWith('00'); if (d.startsWith('00')) d = d.slice(2);
  if (!estero) { if (/^3\d{9}$/.test(d) || /^0\d{8,10}$/.test(d)) d = '39' + d; else if (!/^39\d{9,12}$/.test(d)) return ''; } return /^[1-9]\d{8,14}$/.test(d) ? d : '';
}
export const nomeCorsa = (g, bus) => g.bus.length > 1 ? `bus ${g.bus.findIndex(b => b.id === bus) + 1}` : '';
/* invitato davvero: ha detto sì per questo bus, e il link non è cambiato dopo */
const quando = x => Date.parse(x) || 0;
export const statoInvito = (g, p) => { const i = R.busDi(g, p.bus).invito; return !p.invitoGruppo || !i ? '' : quando(p.invitoGruppo) >= quando(i.ora) ? 'fatto' : 'vecchio'; };
/* una riga per numero: chi ha prenotato due volte, o su due bus, riceve un messaggio solo */
export function rubrica(s, gita, bus = '') {
  const g = R.gitaDi(s, gita), by = new Map(), senza = [];
  for (const p of R.attive(s, gita).filter(p => !bus || p.bus === bus)) { const n = numero(p.tel); if (!n) { senza.push(p); continue; } if (!by.has(n)) by.set(n, { n, nomi: [], pren: [], posti: 0 }); const x = by.get(n); if (!x.nomi.includes(p.nome)) x.nomi.push(p.nome); x.pren.push(p); x.posti += p.posti.length; }
  const persone = [...by.values()].map(x => { const corse = g.bus.filter(b => x.pren.some(p => p.bus === b.id)), con = corse.filter(b => b.invito), st = x.pren.filter(p => R.busDi(g, p.bus).invito).map(p => statoInvito(g, p)); return { ...x, corse, link: con.map(b => ({ bus: b.id, url: b.invito.link })), manca: corse.filter(b => !b.invito), stato: st.length && st.every(v => v === 'fatto') ? 'fatto' : st.includes('vecchio') ? 'vecchio' : '' }; });
  return { persone: persone.sort((a, b) => (a.stato === 'fatto') - (b.stato === 'fatto') || a.nomi[0].localeCompare(b.nomi[0], 'it')), senza };
}
export function testo(s, gita, n, chi) {
  const g = R.gitaDi(s, gita), x = rubrica(s, gita).persone.find(x => x.n === n); if (!x) throw new Error('Persona non trovata: aggiorna.'); if (!x.link.length) throw new Error('Prima salva il link del gruppo.');
  const uno = new Set(x.link.map(l => l.url)).size === 1, di = uno && x.link.length === 1 && nomeCorsa(g, x.link[0].bus), giorno = new Date(g.data + 'T12:00:00Z').toLocaleDateString('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' });
  return `Ciao ${x.nomi[0].split(' ')[0]}! Sono ${chi} di DELGROSSO Viaggi.\nQuesto è il gruppo WhatsApp${di ? ' del ' + di : ''} della gita «${g.nome}» di ${giorno}: qui trovi orari, fermate e aggiornamenti.\nEntra da qui:\n${uno ? x.link[0].url : x.link.map(l => `Bus ${g.bus.findIndex(b => b.id === l.bus) + 1}: ${l.url}`).join('\n')}`;
}
export const salvaLink = (s, d, ctx) => R.esegui(s, ctx, '', n => { const g = R.aperta(R.gitaDi(n, d.gita)), v = Object.entries(d.link).filter(([, t]) => String(t || '').trim()).map(([bus, t]) => [R.busDi(g, bus), linkGruppo(t)]).filter(([b, l]) => b.invito?.link !== l); if (!v.length) throw new Error('Non c’è un link nuovo da salvare.'); for (const [b, link] of v) b.invito = { link, ora: ctx.ora }; return `${g.nome}: ${v.length === 1 ? 'salvato il link del gruppo' : `salvati ${v.length} link dei gruppi`}`; });
/* ha detto sì e si è aperto WhatsApp: vale per tutte le sue prenotazioni in questa gita che hanno già un link */
export const segnaInvito = (s, d, ctx) => R.esegui(s, ctx, '', n => { const g = R.gitaDi(n, d.gita), x = rubrica(n, d.gita).persone.find(x => x.n === d.n); if (!x?.link.length) throw new Error('Prima salva il link del gruppo.'); for (const p of x.pren) if (R.busDi(g, p.bus).invito) R.prenDi(n, p.id).invitoGruppo = ctx.ora; return `${x.nomi[0]}, aperto l’invito al gruppo di ${g.nome}`; });
/* contatti per la rubrica del telefono, per chi preferisce aggiungerli a mano */
const vEsc = x => String(x || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([;,])/g, '\\$1');
export function vcf(s, gita, persone) { const g = R.gitaDi(s, gita), d = g.data.split('-').reverse().join('/'); return persone.map(x => { const nome = vEsc(`DG ${d} ${x.nomi.join(' / ')}`); return ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + nome, `N:${nome};;;;`, 'TEL;TYPE=CELL:+' + x.n, 'NOTE:' + vEsc([`${g.nome} ${d}`, x.corse.map(b => nomeCorsa(g, b.id)).filter(Boolean).join(', '), pl(x.posti, 'posto', 'posti')].filter(Boolean).join(' | ')), 'END:VCARD'].join('\r\n'); }).join('\r\n') + '\r\n'; }

/* ---------- dal database e verso il database ---------- */
export function daRighe(s, link, sì) {
  const L = new Map(), G = new Map((sì || []).filter(r => !r.revoked_at).map(r => [r.booking_id, r])); for (const r of link || []) try { L.set(r.trip_id, { link: linkGruppo(r.invite_url), ora: r.updated_at }); } catch { /* un link scritto male non si usa */ }
  for (const g of s.gite) for (const b of g.bus) if (L.has(b.id)) b.invito = L.get(b.id); for (const p of s.prenotazioni) if (G.get(p.id)?.trip_id === p.bus) p.invitoGruppo = G.get(p.id).accepted_at;
}
export function salvataggi({ ferma, chiE }) {
  const LINK = 'dg_whatsapp_trip_invites_v61', SI = 'dg_trip_group_consents_v65';
  return [
    [salvaLink, ['Il link del gruppo', async (L, { d, prima, dopo, ctx }) => {
      const era = R.gitaDi(prima, d.gita), ora = R.gitaDi(dopo, d.gita), nuovi = ora.bus.filter(b => b.invito && b.invito.link !== R.busDi(era, b.id).invito?.link), io = await chiE(L, ctx.chi), gia = new Map(); for (const b of nuovi) { const [r] = await L.leggi(LINK, { trip_id: 'eq.' + b.id, select: 'trip_id,invite_url' }); if ((r?.invite_url || '') !== (R.busDi(era, b.id).invito?.link || '')) throw ferma('Nel frattempo il link è stato cambiato: ho riletto i dati, ricontrolla.', { rileggi: true }); gia.set(b.id, !!r); }
      for (const b of nuovi) { const v = { invite_url: b.invito.link, updated_by: io, updated_at: ctx.ora }; if (gia.get(b.id)) await L.cambia(LINK, b.id, v, 'trip_id'); else await L.metti(LINK, { trip_id: b.id, ...v }); } return '';
    }]],
    [segnaInvito, ['L’invito', async (L, { d, dopo, ctx }) => {
      const io = await chiE(L, ctx.chi); for (const p of R.attive(dopo, d.gita).filter(p => p.invitoGruppo === ctx.ora)) { const [r] = await L.leggi(SI, { booking_id: 'eq.' + p.id, select: 'booking_id' }), v = { trip_id: p.bus, accepted_at: ctx.ora, consent_source: 'operatore, gestionale nuovo', revoked_at: null, recorded_by: io }; if (r) await L.cambia(SI, p.id, v, 'booking_id'); else await L.metti(SI, { booking_id: p.id, ...v }); } return '';
    }]]
  ];
}
