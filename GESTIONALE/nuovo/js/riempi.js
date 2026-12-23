/* RIEMPI I POSTI: per una gita con posti liberi (ultimi posti o posti appena liberati) tutto pronto in un pannello:
   l'immagine per lo stato e i gruppi WhatsApp, il testo con il link per prenotare, i messaggi ai clienti con il sì,
   a chi c'era già e «porta un amico» a chi è già prenotato. Ogni messaggio si apre in WhatsApp: l'operatore preme invia. */
import { S, tripById, tripName, busGroup, groupStats, nameOf, active, myName, isOnline, isClosed, phoneKey, sentFor } from './data.js';
import { esc, plural, waNumber, today, addDays } from './util.js';
import { ic, sheet, toast } from './ui.js';
import { waHref, logSent } from './messaggi.js';
import { waitFor } from './attesa.js';
import { drawLastSeats, lastSeatsInfo, longDay, FORMATS } from './poster.js';
import { RAFFAELE, NICOLA } from './data.js';

const SITE = 'https://www.delgrossoviaggi.it';
export const tripLink = t => `${SITE}/viaggio.html?id=${encodeURIComponent((busGroup(t)[0] || t).id)}`;
const F = { id: '', mode: 'ultimi', n: 0, fmt: 'stato', file: null, url: '' };

/* gite dei prossimi giorni con posti liberi, in vendita sul sito */
export function toFill(days = 10) {
  const t0 = today(), end = addDays(t0, days), seen = new Set(), out = [];
  for (const t of S.trips) {
    const m = busGroup(t)[0] || t; if (seen.has(m.id)) continue; seen.add(m.id);
    if (m.data_partenza < t0 || m.data_partenza > end || !isOnline(m) || isClosed(m)) continue;
    const free = groupStats(busGroup(m)).free; if (free > 0) out.push({ t: m, free });
  }
  return out.sort((a, b) => a.t.data_partenza.localeCompare(b.t.data_partenza));
}
export function groupText(t, mode = 'ultimi', n = 0) {
  const x = lastSeatsInfo({ main: t, buses: busGroup(t) }), k = mode === 'liberati' ? (n || x.free) : x.free;
  const head = mode === 'liberati' ? (k === 1 ? 'Si è liberato 1 posto' : `Si sono liberati ${k} posti`) : (k === 1 ? 'Ultimo posto' : `Ultimi ${k} posti`);
  return `🚌 ${head} per «${tripName(t)}», ${longDay(t.data_partenza).toLowerCase()}!\n${x.hour ? 'Partenza ore ' + x.hour + ' da ' : 'Partenza da '}${x.towns.join(', ')}.${x.price ? '\n💶 ' + x.price + ' a persona.' : ''}\nPrenota qui: ${tripLink(t)}\noppure chiama ${RAFFAELE.nome} ${RAFFAELE.tel} (San Severo, Foggia, Apricena) o ${NICOLA.nome} ${NICOLA.tel} (San Nicandro).`;
}
const amicoText = (b, t, free) => `Ciao ${nameOf(b).split(' ')[0]}! Sono ${myName() || 'DELGROSSO Viaggi'} di DELGROSSO Viaggi 🚌\nPer «${tripName(t)}» di ${longDay(t.data_partenza).toLowerCase()} ci sono ancora ${free === 1 ? '1 posto libero' : free + ' posti liberi'}: se un amico o un parente vuole venire con te, può prenotare da qui ${tripLink(t)} oppure scrivermi.\nCi vediamo a bordo!`;

export function fillSheet(id, mode = 'ultimi', n = 0) {
  const t = tripById(id); if (!t) return;
  const m = busGroup(t)[0] || t, g = busGroup(m), free = groupStats(g).free, w = waitFor(g);
  Object.assign(F, { id: m.id, mode, n });
  sheet(`<p class="nb-trip"><b>${esc(tripName(m))}</b> ${esc(longDay(m.data_partenza).toLowerCase())}: ${free > 0 ? `<b>${plural(free, 'posto libero', 'posti liberi')}</b>` : 'nessun posto libero'}${mode === 'liberati' && n ? `, di cui ${plural(n, 'appena liberato', 'appena liberati')}` : ''}.</p>
    ${w.length ? `<p class="note">${ic('clock')} <span>In lista d’attesa ci ${w.length === 1 ? 'è 1 richiesta' : 'sono ' + w.length + ' richieste'}: avvisa prima loro dalla scheda della gita, «Passeggeri».</span></p>` : ''}
    <div class="fill-grid">
      <button class="mg" data-act="fillImg">${ic('doc')}<span>Immagine «${mode === 'liberati' ? 'posti liberati' : 'ultimi posti'}» per stato e gruppi</span></button>
      <button class="mg" data-act="fillText">${ic('chat')}<span>Testo con il link per i gruppi</span></button>
      <a class="mg" href="#/clienti?avvisa=${m.id}&chi=tutti">${ic('people')}<span>Messaggio ai clienti con il sì</span></a>
      <a class="mg" href="#/clienti?avvisa=${m.id}">${ic('people')}<span>A chi c’era già</span></a>
      <button class="mg" data-act="fillAmico">${ic('chat')}<span>Porta un amico: a chi è già prenotato</span></button>
      <button class="mg" data-act="fillLink">${ic('globe')}<span>Copia il link per prenotare</span></button>
    </div>
    <p class="muted small">Nessun cliente risponde al «sì» ai messaggi? Raccoglilo da Clienti, «Raccogli il sì».</p>`, { title: mode === 'liberati' ? 'Riempi i posti liberati' : 'Riempi i posti', wide: true });
}

async function imgSheet() {
  const t = tripById(F.id); if (!t) return;
  sheet(`<div class="seg small fill-fmt" role="group" aria-label="Formato">${['stato', 'gruppi'].map(k => `<button class="${F.fmt === k ? 'on' : ''}" aria-pressed="${F.fmt === k}" data-act="fillFmt" data-v="${k}">${esc(FORMATS[k].label)}</button>`).join('')}</div>
    <div class="fill-prev" id="fillPrev"><p class="muted">Preparo l’immagine…</p></div>
    <div class="vl-acts">${navigator.share ? `<button class="btn wa" data-act="fillShare" disabled>${ic('chat')} Manda su WhatsApp</button>` : ''}
      <button class="btn ${navigator.share ? 'ghost' : 'primary'}" data-act="fillDown" disabled>${ic('down')} Scarica l’immagine</button>
      <button class="btn ghost" data-act="fillBack">${ic('back')} Indietro</button></div>`, { title: 'Immagine per WhatsApp' });
  try {
    const cv = document.createElement('canvas');
    await drawLastSeats(cv, F.fmt, lastSeatsInfo({ main: t, buses: busGroup(t) }), F.mode, F.n);
    const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
    if (F.url) URL.revokeObjectURL(F.url);
    F.file = new File([blob], `DELGROSSO_${F.mode === 'liberati' ? 'posti_liberati' : 'ultimi_posti'}_${t.data_partenza}.png`, { type: 'image/png' });
    F.url = URL.createObjectURL(blob);
    const p = document.getElementById('fillPrev'); if (!p) return;
    p.innerHTML = `<img src="${F.url}" alt="Anteprima dell’immagine per ${esc(tripName(t))}">`;
    document.querySelectorAll('#sheet [data-act=fillShare], #sheet [data-act=fillDown]').forEach(b => { b.disabled = false; });
  } catch (e) { const p = document.getElementById('fillPrev'); if (p) p.innerHTML = `<p class="err">${esc(e.message)}</p>`; }
}
function amicoSheet() {
  const t = tripById(F.id); if (!t) return;
  const g = busGroup(t), ids = new Set(g.map(x => x.id)), free = groupStats(g).free, seen = new Set();
  const list = S.bookings.filter(b => ids.has(b.viaggio_id) && active(b) && !b.riserva_aziendale && /^\d{11,15}$/.test(waNumber(b.telefono)))
    .filter(b => { const k = phoneKey(b.telefono); if (!k || seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'it'));
  const done = list.filter(b => sentFor('gita', b.id)).length;
  sheet(`<p class="muted">Chi viene già è il miglior passaparola: un messaggio a ognuno, con il link per prenotare. ${done ? `Già scritto a ${done} su ${list.length}.` : ''}</p>
    ${list.length ? `<div class="msg-list">${list.map(b => { const s = sentFor('gita', b.id); return `<div class="msg-row${s ? ' done' : ''}"><div class="mr-who"><b>${esc(nameOf(b))}</b><small>${plural(Number(b.posti) || 1, 'posto', 'posti')}${s ? ', ✓ scritto' : ''}</small></div>
      <a class="btn wa small" href="${esc(waHref(b.telefono, amicoText(b, t, free)))}" target="_blank" rel="noopener" data-act="fillAmicoGo" data-id="${b.id}">${ic('chat')} ${s ? 'Di nuovo' : 'Invia'}</a></div>`; }).join('')}</div>` : '<p>Nessun passeggero con un cellulare valido su questa gita.</p>'}
    <button class="btn ghost" data-act="fillBack">${ic('back')} Indietro</button>`, { title: 'Porta un amico', wide: true });
}
const copy = (text, ok) => {
  if (navigator.clipboard && navigator.clipboard.writeText) return navigator.clipboard.writeText(text).then(() => toast(ok), () => toast('Non riesco a copiare: tieni premuto sul testo e copialo.', true));
  toast('Non riesco a copiare: tieni premuto sul testo e copialo.', true);
};
export const fillActions = {
  riempi(el) { return fillSheet(el.dataset.id, el.dataset.mode || 'ultimi', Number(el.dataset.n) || 0); },
  fillBack() { fillSheet(F.id, F.mode, F.n); },
  fillImg() { imgSheet(); },
  fillFmt(el) { F.fmt = el.dataset.v; imgSheet(); },
  fillShare() {
    if (!F.file) return;
    const t = tripById(F.id), text = t ? groupText(t, F.mode, F.n) : '';
    if (navigator.canShare && !navigator.canShare({ files: [F.file] })) return fillActions.fillDown();
    Promise.resolve(navigator.share({ files: [F.file], text })).catch(e => { if (!e || e.name !== 'AbortError') toast('Condivisione non riuscita: scarica l’immagine e mandala a mano.', true); });
  },
  fillDown() { if (!F.file) return; const a = document.createElement('a'); a.href = F.url; a.download = F.file.name; document.body.appendChild(a); a.click(); a.remove(); },
  fillText() {
    const t = tripById(F.id); if (!t) return;
    const text = groupText(t, F.mode, F.n);
    sheet(`<p class="muted">Da incollare nei gruppi WhatsApp, su Facebook o nello stato, insieme all’immagine.</p><div class="fill-text">${esc(text).replace(/\n/g, '<br>')}</div>
      <div class="vl-acts"><button class="btn primary" data-act="fillCopy">${ic('doc')} Copia il testo</button>${navigator.share ? `<button class="btn ghost" data-act="fillShareText">${ic('chat')} Condividi</button>` : ''}<button class="btn ghost" data-act="fillBack">${ic('back')} Indietro</button></div>`, { title: 'Testo per i gruppi' });
  },
  fillCopy() { const t = tripById(F.id); if (t) copy(groupText(t, F.mode, F.n), 'Testo copiato: incollalo nel gruppo.'); },
  fillShareText() { const t = tripById(F.id); if (t) Promise.resolve(navigator.share({ text: groupText(t, F.mode, F.n) })).catch(() => {}); },
  fillLink() { const t = tripById(F.id); if (t) copy(tripLink(t), 'Link copiato: chi lo apre vede la gita e prenota.'); },
  fillAmico() { amicoSheet(); },
  fillAmicoGo(el) {
    const b = S.bookings.find(x => x.id === el.dataset.id); if (!b) return;
    window.open(el.href, '_blank', 'noopener');
    logSent('gita', b); setTimeout(amicoSheet, 400);
  }
};
