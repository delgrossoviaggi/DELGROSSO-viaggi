/* PRENOTAZIONE DAL MESSAGGIO WHATSAPP: incolli il messaggio del cliente e nome, telefono, persone,
   gita e fermata si compilano da soli. Poi si apre la solita prenotazione da controllare e salvare. */
import { S, tripName, tripStats, busGroup, groupStats, stopsOf, normStop, isClosed } from './data.js';
import { esc, num, fold, today, addDays, dateShort, plural, titleCase, phoneDigits } from './util.js';
import { ic, sheet, toast } from './ui.js';
import { newBooking } from './prenota.js';

const NUM = { un: 1, uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, undici: 11, dodici: 12 };
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const GIORNI = ['domenica', 'lunedi', 'martedi', 'mercoledi', 'giovedi', 'venerdi', 'sabato'];
const STOP_WORDS = new Set(['io', 'qui', 'ancora', 'interessato', 'interessata', 'disponibile', 'lo', 'al', 'alla', 'da', 'dal', 'ciao', 'buongiorno', 'buonasera', 'salve', 'sono', 'vorrei', 'volevo', 'prenotare', 'posti', 'posto', 'persone', 'per', 'grazie', 'gita', 'il', 'la', 'di', 'del', 'della', 'a', 'e', 'con', 'mio', 'mia', 'nome', 'domenica', 'sabato', 'napoli', 'numero', 'telefono', 'cell', 'cellulare']);
const plain = s => fold(s).replace(/[^a-z0-9/ ]/g, ' ').replace(/\s+/g, ' ').trim();

/* le parti pure: si provano da sole */
export function readMessage(text, trips = S.trips, t0 = today()) {
  let raw = String(text || '').replace(/\r/g, '');
  const out = { nome: '', tel: '', pax: 0, tid: '', cands: [], stop: '', why: {} };
  /* messaggio copiato da WhatsApp: «[20:15, 3/12/2026] Maria Rossi: testo» */
  const head = raw.match(/^\s*\[[^\]]{4,30}\]\s*([^:\n]{2,40}):\s*/);
  if (head) { const who = head[1].trim(); if (/\d{6,}/.test(who.replace(/\D/g, ''))) out.tel = who; else out.nome = who; raw = raw.slice(head[0].length); }
  const lower = fold(raw);
  /* telefono */
  if (!out.tel) { const m = raw.match(/(?:\+|00)?(?:39[\s.-]?)?3\d{2}[\s.-]?\d{3}[\s.-]?\d{3,4}|0\d{1,3}[\s.-]?\d{5,8}/); if (m) out.tel = m[0].trim(); }
  out.tel = out.tel ? (phoneDigits(out.tel).replace(/^(00)?39(?=3\d{8,9}$)/, '')) : '';
  /* persone */
  const w = '(\\d{1,2}|' + Object.keys(NUM).join('|') + ')';
  const pm = lower.match(new RegExp(w + '\\s*(?:posti|posto|persone|persona|pers\\b|biglietti|biglietto|adulti)')) || lower.match(new RegExp('(?:per|siamo|in)\\s+' + w + '\\b(?!\\s*(?:/|gennaio|febbraio|marzo|aprile|maggio|giugno|luglio|agosto|settembre|ottobre|novembre|dicembre))'));
  if (pm) out.pax = num(pm[1]) || NUM[pm[1]] || 0;
  const kids = lower.match(new RegExp(w + '\\s*bambin'));
  if (kids && pm && !/bambin/.test(pm[0])) out.pax += num(kids[1]) || NUM[kids[1]] || 0;
  if (/\bio e mi[ao] (moglie|marito|figli[oa]|sorella|fratello|madre|padre|mamma|papa|amic[ao])\b/.test(lower) && !out.pax) out.pax = 2;
  /* nome */
  if (!out.nome) {
    const nm = raw.match(/(?:sono|mi chiamo|a nome(?: di)?|nome\s*[:=]?)\s+([A-ZÀ-Üa-zà-ü'][a-zà-ü']+(?:\s+[A-ZÀ-Üa-zà-ü'][a-zà-ü']+){0,2})/i);
    const take = nm ? nm[1].split(/\s+/).filter((x, i, a) => !a.slice(0, i + 1).some(y => STOP_WORDS.has(fold(y)))).join(' ') : '';
    if (take) out.nome = take;
    const near = raw.match(/([A-ZÀ-Ü][a-zà-ü']+\s+[A-ZÀ-Ü][a-zà-ü']+)[\s,:-]*(?:\+|00)?(?:39[\s.-]?)?3\d{2}[\s.-]?\d{3}/);
    if (!out.nome && near && !STOP_WORDS.has(fold(near[1].split(' ')[0]))) out.nome = near[1];
    if (!out.nome) { const line = raw.split('\n').map(s => s.trim()).find(s => /^[A-ZÀ-Ü][a-zà-ü']+(\s+[A-ZÀ-Ü][a-zà-ü']+){1,2}$/.test(s) && !STOP_WORDS.has(fold(s.split(' ')[0]))); if (line) out.nome = line; }
  }
  out.nome = titleCase(String(out.nome).replace(/\s+/g, ' ').trim());
  /* gita: data scritta (20/12, 20 dicembre, il 20, domenica) e parole della destinazione */
  const days = new Set();
  for (const m of lower.matchAll(/\b(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?\b/g)) days.add(+m[2] * 100 + +m[1]);
  for (const m of lower.matchAll(new RegExp('\\b(\\d{1,2})\\s+(' + MESI.join('|') + ')', 'g'))) days.add((MESI.indexOf(m[2]) + 1) * 100 + +m[1]);
  const dayOnly = [...lower.replace(/ì/g, 'i').matchAll(/(?:\b(?:il|del|di|lunedi|martedi|mercoledi|giovedi|venerdi|sabato|domenica)\s+|\b(?:dell|l)['’ ]\s*)(\d{1,2})\b(?!\s*(?:posti|posto|persone|[\/.-]))/g)].map(m => +m[1]);
  const wd = GIORNI.findIndex(g => new RegExp('\\b' + g.replace('i$', '') + '[iì]?\\b').test(lower.replace(/ì/g, 'i')));
  const words = new Set(plain(raw).split(' ').filter(x => x.length >= 4));
  const open = trips.filter(t => !t.bis_parent_id && t.data_partenza >= t0 && !isClosed(t));
  const score = t => {
    const d = new Date(t.data_partenza + 'T12:00:00Z'), md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
    let s = 0;
    if (days.has(md)) s += 10; else if (dayOnly.includes(d.getUTCDate())) s += 6;
    if (wd >= 0 && d.getUTCDay() === wd) s += 3;
    const tw = plain(tripName(t) + ' ' + (t.destinazione || '')).split(' ').filter(x => x.length >= 4);
    if (tw.some(x => words.has(x))) s += 5;
    return s;
  };
  const ranked = open.map(t => ({ t, s: score(t) })).filter(x => x.s > 0).sort((a, b) => b.s - a.s || String(a.t.data_partenza).localeCompare(String(b.t.data_partenza)));
  out.cands = ranked.slice(0, 4).map(x => x.t.id);
  if (ranked.length && (ranked.length === 1 || ranked[0].s > ranked[1].s)) out.tid = ranked[0].t.id;
  /* fermata della gita scelta */
  out.stop = stopFor(raw, out.tid, trips);
  return out;
}
export function stopFor(text, tid, trips = S.trips) {
  const t = trips.find(x => x.id === tid); if (!t) return '';
  const f = ' ' + normStop(text) + ' ';
  let best = '', at = Infinity;
  for (const s of stopsOf(t)) {
    const k = normStop(s.nome); if (!k) continue;
    /* «san nicandro» vale per «San Nicandro G.co», «lesina» o «poggio» per «Lesina & Poggio Imperiale» */
    const alts = [k, k.replace(/ garganico\b/, ''), ...(/ /.test(k) && /lesina|poggio/.test(k) ? k.split(' ').filter(x => x.length > 4) : [])];
    for (const a of alts) { const p = f.indexOf(' ' + a + ' '); if (p >= 0 && p < at) { at = p; best = s.nome; } }
  }
  return best;
}

const R = { text: '', tid: '' };
function view() {
  const r = readMessage(R.text), tid = R.tid || r.tid, t = S.trips.find(x => x.id === tid);
  const stop = tid ? stopFor(R.text, tid) : '';
  const cands = [...new Set([...(R.tid ? [R.tid] : []), ...r.cands])].map(id => S.trips.find(x => x.id === id)).filter(Boolean);
  const others = S.trips.filter(x => !x.bis_parent_id && x.data_partenza >= today() && !cands.includes(x)).slice(0, 8);
  const line = (l, v, hint) => `<li class="${v ? 'ok' : ''}"><span class="rd-k">${l}</span><span class="rd-v">${v ? esc(v) : `<em>${hint}</em>`}</span></li>`;
  const free = t ? groupStats(busGroup(t)).free : 0;
  return `<ul class="rd-list">
      ${line('Nome', r.nome, 'non trovato, lo scrivi dopo')}
      ${line('Telefono', r.tel, 'non trovato, lo scrivi dopo')}
      ${line('Persone', r.pax ? plural(r.pax, 'persona', 'persone') : '', 'non scritto: 1, poi lo cambi')}
      ${line('Gita', t ? tripName(t) + ', ' + dateShort(t.data_partenza) : '', cands.length > 1 ? 'scegli qui sotto' : 'scegli qui sotto')}
      ${line('Fermata', stop, 'non trovata, la scegli dopo')}
    </ul>
    <span class="field-l">${t ? 'Gita giusta?' : 'Quale gita?'}</span>
    <div class="chips rd-trips">${[...cands, ...others].slice(0, 8).map(x => `<button class="chip pick ${x.id === tid ? 'on' : ''}" data-rd="${x.id}" aria-pressed="${x.id === tid}">${esc(dateShort(x.data_partenza))}, ${esc(tripName(x))}</button>`).join('')}</div>
    ${t && free <= 0 ? '<p class="note warn-n">Questa gita è piena: mettilo in lista d’attesa dalla gita.</p>' : ''}
    ${t && r.pax > free && free > 0 ? `<p class="note warn-n">Chiede ${r.pax} posti ma ne restano ${free}.</p>` : ''}
    <button class="btn primary" id="rdGo" ${t && free > 0 ? '' : 'disabled'}>${ic('next')} Continua con la prenotazione</button>`;
}
function draw() { const o = document.getElementById('rdOut'); if (o) o.innerHTML = view(); }

export function messageSheet(tid = '') {
  R.tid = tid; R.text = '';
  sheet(`<p class="muted">Copia il messaggio del cliente da WhatsApp e incollalo qui: il gestionale trova nome, telefono, persone, gita e fermata. Poi controlli e salvi.</p>
    <label class="field">Messaggio<textarea id="rdText" rows="5" placeholder="Es. «Buongiorno, sono Maria Rossi, vorrei 2 posti per Napoli il 20 dicembre da San Severo. 347 123 4567»"></textarea></label>
    ${navigator.clipboard && navigator.clipboard.readText ? `<button class="btn ghost small" id="rdPaste">${ic('doc')} Incolla dagli appunti</button>` : ''}
    <div id="rdOut">${view()}</div>`, { title: 'Prenota da un messaggio', wide: true });
  const ta = document.getElementById('rdText');
  ta.addEventListener('input', () => { R.text = ta.value; draw(); });
  const p = document.getElementById('rdPaste');
  if (p) p.onclick = async () => { try { const v = await navigator.clipboard.readText(); if (v) { ta.value = v; R.text = v; draw(); } } catch { toast('Tieni premuto nel riquadro e scegli «Incolla».', true); } };
  document.getElementById('rdOut').addEventListener('click', e => {
    const c = e.target.closest('[data-rd]'); if (c) { R.tid = c.dataset.rd; draw(); return; }
    if (e.target.closest('#rdGo')) {
      const r = readMessage(R.text), tid = R.tid || r.tid; if (!tid) return;
      /* sul bus con più posti liberi della gita */
      const bus = busGroup(S.trips.find(x => x.id === tid)).slice().sort((a, b) => tripStats(b).free - tripStats(a).free)[0];
      newBooking(bus.id, { nome: r.nome, tel: r.tel, pax: r.pax || 1, stop: stopFor(R.text, tid), note: '' });
    }
  });
  ta.focus();
}
