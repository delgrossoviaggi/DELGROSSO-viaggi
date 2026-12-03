/* LISTA D'ATTESA: chi chiede un posto su una gita piena. Vale per tutta la gita (anche con i bus BIS).
   Quando si libera un posto il messaggio WhatsApp per il primo in lista è già pronto.
   Stessa tabella del gestionale attuale (lista_attesa): «In attesa», «Convertita», «Annullata». */
import { S, busGroup, groupStats, tripName, stopsOf, waitName, myName } from './data.js';
import { post, patch } from './api.js';
import { esc, num, plural, whenIt, dayWords, phoneDigits, waNumber } from './util.js';
import { ic, sheet, closeSheet, toast } from './ui.js';
import { waHref } from './messaggi.js';

export const waitFor = group => S.wait.filter(w => group.some(t => t.id === w.viaggio_id));
const first = w => waitName(w).split(' ')[0];

export function waitText(w, t, free) {
  const n = num(w.posti);
  return `Ciao ${first(w)}! Buone notizie: per «${tripName(t)}» di ${dayWords(t.data_partenza)} ${free > 1 ? 'si sono liberati dei posti' : 'si è liberato un posto'} 🚌\nTi interessa ancora${n > 1 ? ` per ${n} persone` : ''}? Rispondimi qui e te lo tengo da parte.\n${myName() ? myName() + ', ' : ''}DELGROSSO Viaggi`;
}

/* riquadro in cima ai passeggeri: compare se la gita è piena o se c'è qualcuno in lista */
export function waitBanner(t) {
  const g = busGroup(t), list = waitFor(g), free = groupStats(g).free;
  if (!list.length && free > 0) return '';
  const pax = list.reduce((a, w) => a + num(w.posti), 0), hot = list.length > 0 && free > 0;
  const title = list.length ? `Lista d'attesa: ${plural(list.length, 'richiesta', 'richieste')} per ${plural(pax, 'posto', 'posti')}` : 'Gita piena: metti in lista chi chiede un posto';
  const sub = hot ? `${free > 1 ? `Si sono liberati ${free} posti` : 'Si è liberato un posto'}: avvisa ${waitName(list[0])}, prima in lista` : list.length ? 'Appena si libera un posto lo vedi qui, con il messaggio pronto' : 'Quando si libera un posto, il messaggio WhatsApp è già pronto';
  return `<button class="wait-banner${hot ? ' hot' : ''}" data-act="attesa">${ic(hot ? 'alert' : 'clock')}<span><b>${esc(title)}</b><small>${esc(sub)}</small></span>${ic('next', 'go')}</button>`;
}

export function waitSheet(t) {
  const g = busGroup(t), m = g[0] || t, list = waitFor(g), free = groupStats(g).free, stops = stopsOf(m);
  const row = (w, i) => {
    const fits = free >= num(w.posti), wa = waNumber(w.telefono) ? waHref(w.telefono, waitText(w, m, free)) : '';
    return `<li class="wait-row${fits ? ' fits' : ''}">
      <span class="wait-no">${i + 1}</span>
      <div class="wait-who"><b>${esc(waitName(w))}</b>
        <small>${plural(num(w.posti), 'persona', 'persone')}${w.fermata_partenza ? ', da ' + esc(w.fermata_partenza) : ''}, in lista ${esc(whenIt(w.created_at))}</small>
        ${w.note ? `<small>${esc(w.note)}</small>` : ''}
        ${w.contattato_at ? `<small class="sent">✓ avvisato ${esc(whenIt(w.contattato_at))}</small>` : ''}</div>
      <div class="wait-acts">${wa ? `<a class="btn ${free > 0 ? 'wa' : 'ghost'} small" href="${esc(wa)}" target="_blank" rel="noopener" data-log="attesa" data-id="${w.id}">${ic('chat')} Avvisa</a>` : '<span class="chip">senza numero</span>'}
        <button class="btn ghost small" data-act="attesaTogli" data-id="${w.id}" aria-label="Togli ${esc(waitName(w))} dalla lista">Togli</button></div>
    </li>`;
  };
  sheet(`<p class="muted">Per tutta la gita${g.length > 1 ? `, tutti i ${g.length} bus` : ''}. Posti liberi adesso: <b>${free}</b>. Il primo della lista è chi ha chiesto prima.</p>
    ${list.length ? `<ol class="wait-list">${list.map(row).join('')}</ol>` : ''}
    <details class="wait-add"${list.length ? '' : ' open'}><summary>${ic('plus')} Aggiungi in lista</summary>
      <label class="field">Nome e cognome<input id="waName" autocomplete="off"></label>
      <label class="field">Telefono<input id="waTel" type="tel" inputmode="tel" autocomplete="off"></label>
      <div class="row2"><label class="field">Persone<input id="waPax" type="number" min="1" max="20" value="1" inputmode="numeric"></label>
      <label class="field">Fermata<select id="waStop"><option value="">Da decidere</option>${stops.map(s => `<option>${esc(s.nome)}</option>`).join('')}</select></label></div>
      <label class="field">Nota (facoltativa)<input id="waNote" autocomplete="off"></label>
      <button class="btn primary" data-act="attesaSalva" data-t="${m.id}">Metti in lista</button>
    </details>`, { title: "Lista d'attesa, " + tripName(m) });
}

export async function addWait(t) {
  const v = id => (document.getElementById(id) || {}).value || '';
  const nome = v('waName').trim().replace(/\s+/g, ' '), tel = v('waTel').trim(), posti = Math.round(num(v('waPax'))), fermata = v('waStop'), note = v('waNote').trim();
  if (nome.length < 2) return toast('Scrivi nome e cognome.', true);
  if (phoneDigits(tel).length < 9) return toast('Scrivi un numero di telefono valido.', true);
  if (!(posti >= 1 && posti <= 20)) return toast('Le persone vanno da 1 a 20.', true);
  const g = busGroup(t);
  if (waitFor(g).some(w => phoneDigits(w.telefono).slice(-9) === phoneDigits(tel).slice(-9))) return toast('Questo numero è già in lista per questa gita.', true);
  try {
    const r = await post('lista_attesa', { viaggio_id: (g[0] || t).id, nome, telefono: tel, posti, fermata_partenza: fermata || null, note: note || null, stato: 'In attesa', priorita: 0 });
    if (!Array.isArray(r) || !r[0]) throw new Error('Non salvato: aggiorna e riprova.');
    S.wait.push(r[0]); toast(nome + ' è in lista d’attesa'); waitSheet(t);
  } catch (e) { toast(e.message, true); }
}

export function askRemove(id) {
  const w = S.wait.find(x => x.id === id); if (!w) return;
  sheet(`<p>Perché togli <b>${esc(waitName(w))}</b> dalla lista?</p>
    <button class="btn primary" data-act="attesaEsito" data-id="${w.id}" data-v="Convertita">Ha prenotato</button>
    <button class="btn ghost" data-act="attesaEsito" data-id="${w.id}" data-v="Annullata">Non gli interessa più</button>
    <button class="btn ghost" data-act="attesa">Lascialo in lista</button>`, { title: 'Togli dalla lista' });
}
export async function removeWait(id, stato, t) {
  const w = S.wait.find(x => x.id === id); if (!w) return;
  try {
    await patch('lista_attesa', { id: 'eq.' + id }, { stato, updated_at: new Date().toISOString() });
    S.wait = S.wait.filter(x => x.id !== id);
    toast(stato === 'Convertita' ? 'Segnato come prenotato' : 'Tolto dalla lista'); waitSheet(t);
  } catch (e) { toast(e.message, true); }
}
/* «Avvisa»: WhatsApp si apre normalmente, qui si segna l'ora dell'avviso (lo vede anche l'altro operatore) */
export function markContacted(id, t) {
  const w = S.wait.find(x => x.id === id); if (!w) return;
  const at = new Date().toISOString(); w.contattato_at = at;
  patch('lista_attesa', { id: 'eq.' + id }, { contattato_at: at, updated_at: at }).catch(() => {});
  setTimeout(() => { if (document.getElementById('sheet') && t) waitSheet(t); }, 600);
}
