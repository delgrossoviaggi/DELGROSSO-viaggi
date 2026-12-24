/* VOLANTINO DEL MESE (Menu, «Messaggi e notifiche»): un'immagine con tutte le gite del mese
   per i gruppi e lo stato di WhatsApp, oppure da stampare in PDF. Si scelgono il mese, il formato e le gite. */
import { tripName } from '../data.js';
import { esc, plural, dateShort } from '../util.js';
import { ic, toast } from '../ui.js';
import { FORMATS, monthsWithTrips, tripsOf, monthName, drawPoster, posterText, jpegPdf, priceOf } from '../poster.js';

const V = { ym: '', fmt: 'gruppi', off: new Set(), seen: '', png: null, gen: 0, text: '' };
const fileName = (ym, ext) => `DELGROSSO_gite_${monthName(ym)}_${ym.slice(0, 4)}.${ext}`;
const TOO_MANY = { gruppi: 8, stato: 12, a4: 11 };

function current() {
  const months = monthsWithTrips();
  if (!months.includes(V.ym)) V.ym = months[0] || '';
  const all = V.ym ? tripsOf(V.ym) : [];
  if (V.seen !== V.ym) { V.seen = V.ym; V.off = new Set(all.filter(x => x.full).map(x => x.id)); }
  return { months, all, list: all.filter(x => !V.off.has(x.id)) };
}

async function paint() {
  const gen = ++V.gen, cv = document.getElementById('vlCanvas'); if (!cv) return;
  const { list } = current();
  V.png = null; V.text = posterText(V.ym, list);
  const st = document.getElementById('vlState'); if (st) st.textContent = 'Preparo l’immagine…';
  try {
    await drawPoster(cv, V.fmt, V.ym, list);
    if (gen !== V.gen) return;
    cv.toBlob(b => { if (gen !== V.gen || !b) return; V.png = new File([b], fileName(V.ym, 'png'), { type: 'image/png' }); const s = document.getElementById('vlState'); if (s) s.textContent = ''; document.querySelectorAll('[data-need-img]').forEach(x => { x.disabled = false; }); }, 'image/png');
  } catch (e) { if (st) st.textContent = e.message; }
}

export const title = 'Volantino del mese';
export function render() {
  const { months, all, list } = current();
  setTimeout(paint, 0);
  if (!V.ym) return `<div class="page volantino"><a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>Volantino del mese</h1><p>Nessuna gita in vendita da oggi in poi: metti online una gita e torna qui.</p></div></header></div>`;
  const f = FORMATS[V.fmt], many = list.length > TOO_MANY[V.fmt];
  return `<div class="page volantino">
    <a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>Volantino del mese</h1><p>Tutte le gite del mese in un’immagine, per i gruppi e lo stato di WhatsApp</p></div></header>
    <div class="vl-grid">
      <section class="card vl-ctl"><h3>Mese</h3><div class="chips">${months.map(m => `<button class="chip pick ${m === V.ym ? 'on' : ''}" aria-pressed="${m === V.ym}" data-act="vlMese" data-v="${m}">${esc(monthName(m).replace(/^./, c => c.toUpperCase()))} ${m.slice(0, 4)}</button>`).join('')}</div>
          <h3 class="vl-h">Formato</h3><div class="vl-fmt" role="group" aria-label="Formato">${Object.entries(FORMATS).map(([k, x]) => `<button class="${k === V.fmt ? 'on' : ''}" aria-pressed="${k === V.fmt}" data-act="vlFmt" data-v="${k}"><b>${esc(x.label)}</b><small>${esc(x.sub)}</small></button>`).join('')}</div></section>
      <section class="card vl-list"><h3>Gite sul volantino <small class="muted">${list.length} di ${all.length}</small></h3>
          <ul class="vl-trips">${all.map(x => `<li><label class="check"><input type="checkbox" data-act="vlGita" data-id="${x.id}" ${V.off.has(x.id) ? '' : 'checked'}><span><b>${esc(tripName(x.t))}</b><small>${esc(dateShort(x.t.data_partenza))}${priceOf(x.t) ? ', ' + esc(priceOf(x.t)) : ''}, ${x.full ? 'completo' : plural(x.free, 'posto libero', 'posti liberi')}</small></span></label></li>`).join('')}</ul>
          ${all.some(x => x.full) ? '<p class="muted small">Le gite complete partono tolte: se vuoi mostrarle (con la scritta «Completo») spuntale.</p>' : ''}
          ${many ? `<p class="err">Sono tante gite per un’immagine: le scritte vengono piccole. Togline qualcuna o scegli «Per lo stato».</p>` : ''}</section>
      <div class="vl-prev">
        <div class="vl-frame" style="aspect-ratio:${f.w}/${f.h};width:min(100%,calc(72vh * ${(f.w / f.h).toFixed(4)}))"><canvas id="vlCanvas" width="${f.w}" height="${f.h}" role="img" aria-label="Anteprima del volantino delle gite di ${esc(monthName(V.ym))}"></canvas></div>
        <p class="muted small" id="vlState" role="status"></p>
        <div class="vl-acts">
          ${navigator.share ? `<button class="btn wa" data-act="vlShare" data-need-img disabled>${ic('chat')} Manda su WhatsApp</button>` : ''}
          <button class="btn ${navigator.share ? 'ghost' : 'primary'}" data-act="vlPng" data-need-img disabled>${ic('down')} Scarica l’immagine</button>
          <button class="btn ghost" data-act="vlPdf">${ic('doc')} PDF da stampare</button>
          <button class="btn ghost" data-act="vlCopy">${ic('doc')} Copia il testo</button>
        </div>
        <p class="muted small">${navigator.share ? 'Si apre il menu del telefono: scegli WhatsApp, poi il gruppo o «Il mio stato». Il testo con l’elenco delle gite va insieme all’immagine.' : 'Dal computer: scarica l’immagine e trascinala nella chat di WhatsApp Web; il testo lo incolli con «Copia il testo».'}</p>
        <details class="wa-preview"><summary>Vedi il testo del messaggio</summary><p>${esc(posterText(V.ym, list)).replace(/\n/g, '<br>')}</p></details>
      </div>
    </div>
  </div>`;
}
const download = (blob, name) => { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000); };
export const actions = {
  vlMese(el, ctx) { V.ym = el.dataset.v; ctx.render(); },
  vlFmt(el, ctx) { V.fmt = el.dataset.v; ctx.render(); },
  vlGita(el, ctx) { const id = el.dataset.id; if (el.checked) V.off.delete(id); else V.off.add(id); ctx.render(); },
  vlShare() {
    if (!V.png) return toast('L’immagine non è ancora pronta: un attimo.', true);
    const data = { files: [V.png], text: V.text };
    if (navigator.canShare && !navigator.canShare({ files: [V.png] })) { download(V.png, V.png.name); return toast('Questo telefono non manda immagini da qui: l’ho scaricata, allegala in WhatsApp.'); }
    Promise.resolve(navigator.share(data)).catch(e => { if (!e || e.name !== 'AbortError') toast('Condivisione non riuscita: scarica l’immagine e mandala a mano.', true); });
  },
  vlPng() { if (!V.png) return toast('L’immagine non è ancora pronta: un attimo.', true); download(V.png, V.png.name); },
  async vlPdf(el) {
    el.disabled = true;
    try {
      const cv = document.createElement('canvas'), { list } = current();
      await drawPoster(cv, 'a4', V.ym, list);
      const b = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.92));
      const pdf = jpegPdf(new Uint8Array(await b.arrayBuffer()), cv.width, cv.height, 'DELGROSSO gite di ' + monthName(V.ym));
      download(pdf, fileName(V.ym, 'pdf'));
    } catch (e) { toast(e.message, true); }
    el.disabled = false;
  },
  vlCopy() {
    const t = V.text || posterText(V.ym, current().list);
    const ok = () => toast('Testo copiato: incollalo in WhatsApp.');
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, () => toast('Non riesco a copiare: apri «Vedi il testo del messaggio» e copialo a mano.', true));
    else toast('Apri «Vedi il testo del messaggio» e copialo a mano.', true);
  }
};
