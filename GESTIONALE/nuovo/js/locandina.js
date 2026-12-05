/* LOCANDINA PER WHATSAPP: un'immagine verticale (1080x1920, giusta per lo stato) fatta dai dati della gita.
   Solo il logo ufficiale DELGROSSO, i colori della livrea, la foto del bus se c'è.
   Si crea qui nel telefono o nel computer: niente server, niente dati che escono. */
import { busGroup, groupStats, tripName, siteStopsOf, fleetOf } from './data.js';
import { esc, eur, num, hhmm, dateLong } from './util.js';
import { ic, sheet, toast } from './ui.js';
import { photoUrl } from './livrea.js';

const W = 1080, H = 1920;
const NOTTE = '#0B1B3F', BLU = '#1747A6', AMBRA = '#F5A623', CIELO = '#B9C8E4', BIANCO = '#FFFFFF';
const TEL = '366 212 7916';
const P = { url: '', file: null, text: '' };

const loadImg = (src, cors) => new Promise(res => { const i = new Image(); if (cors) i.crossOrigin = 'anonymous'; i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
function setFont(ctx, weight, size, italic = false, wide = false) {
  ctx.font = `${italic ? 'italic ' : ''}${weight} ${size}px Archivo, system-ui, sans-serif`;
  if ('fontStretch' in ctx) ctx.fontStretch = wide ? 'expanded' : 'normal';
}
function lines(ctx, text, max) {
  const out = []; let cur = '';
  for (const w of String(text).split(/\s+/)) { const t = cur ? cur + ' ' + w : w; if (ctx.measureText(t).width <= max || !cur) cur = t; else { out.push(cur); cur = w; } }
  if (cur) out.push(cur); return out;
}
function round(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

async function draw(t) {
  const g = busGroup(t), m = g[0] || t, st = groupStats(g), stops = siteStopsOf(m).slice(0, 5);
  try { await Promise.all([document.fonts.load('italic 800 120px Archivo'), document.fonts.load('600 48px Archivo'), document.fonts.load('800 48px Archivo')]); } catch {}
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = NOTTE; c.fillRect(0, 0, W, H);
  /* il ricciolo ambra della livrea */
  c.strokeStyle = AMBRA; c.lineWidth = 26; c.lineCap = 'round';
  c.beginPath(); c.moveTo(-60, H - 300); c.bezierCurveTo(300, H - 330, 700, H - 420, W + 80, H - 620); c.stroke();
  /* logo ufficiale */
  const logo = await loadImg('img/logo-bianco.png');
  if (logo) { const lw = 640, lh = lw * logo.height / logo.width; c.drawImage(logo, (W - lw) / 2, 120, lw, lh); }
  /* data e titolo */
  let y = 380;
  c.fillStyle = CIELO; c.textAlign = 'left'; setFont(c, 600, 50);
  c.fillText(dateLong(m.data_partenza), 90, y);
  y += 40; c.fillStyle = BIANCO; setFont(c, 800, 128, true, true);
  let tl = lines(c, tripName(m), W - 180);
  if (tl.length > 3) { setFont(c, 800, 100, true, true); tl = lines(c, tripName(m), W - 180).slice(0, 4); }
  const lh = tl.length > 3 ? 108 : 134;
  for (const l of tl) { y += lh; c.fillText(l, 90, y); }
  /* prezzo e posti */
  y += 70;
  if (num(m.prezzo) > 0) {
    setFont(c, 800, 58); const txt = eur(m.prezzo) + ' a persona', tw = c.measureText(txt).width;
    c.fillStyle = AMBRA; round(c, 90, y, tw + 80, 104, 52); c.fill();
    c.fillStyle = NOTTE; c.fillText(txt, 130, y + 72); y += 104;
  }
  if (st.free > 0 && st.free <= 12) { y += 70; c.fillStyle = AMBRA; setFont(c, 700, 46); c.fillText(st.free === 1 ? 'Ultimo posto disponibile' : 'Ultimi ' + st.free + ' posti disponibili', 90, y); }
  /* partenze: pallini come sugli orari dei bus */
  if (stops.length) {
    y += 90; c.fillStyle = CIELO; setFont(c, 600, 40); c.fillText('Partenze', 90, y); y += 24;
    const top = y + 30;
    c.strokeStyle = 'rgba(185,200,228,.45)'; c.lineWidth = 6; c.beginPath(); c.moveTo(112, top + 10); c.lineTo(112, top + 10 + (stops.length - 1) * 78); c.stroke();
    stops.forEach((s, i) => {
      const yy = top + i * 78;
      c.fillStyle = NOTTE; c.strokeStyle = BIANCO; c.lineWidth = 6; c.beginPath(); c.arc(112, yy + 10, 14, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = BIANCO; setFont(c, 700, 46); c.fillText(s.nome, 156, yy + 26);
      const h = hhmm(s.orario); if (h) { setFont(c, 800, 46, true, true); c.fillStyle = AMBRA; const w = c.measureText(h).width; c.fillText(h, W - 90 - w, yy + 26); }
    });
    y = top + (stops.length - 1) * 78 + 40;
  }
  /* foto del bus della gita, se c'è */
  const url = photoUrl(fleetOf(m), 1000, 560);
  const foto = url ? await loadImg(url, true) : null;
  const bottom = H - 300;
  if (foto && bottom - y > 360) {
    const fh = Math.min(520, bottom - y - 60), fy = bottom - fh;
    c.save(); round(c, 90, fy, W - 180, fh, 40); c.clip();
    const k = Math.max((W - 180) / foto.width, fh / foto.height), dw = foto.width * k, dh = foto.height * k;
    c.drawImage(foto, 90 + (W - 180 - dw) / 2, fy + (fh - dh) / 2, dw, dh); c.restore();
  }
  /* come prenotare */
  c.fillStyle = BLU; c.fillRect(0, H - 250, W, 250);
  c.fillStyle = AMBRA; c.fillRect(0, H - 250, W, 10);
  c.fillStyle = BIANCO; c.textAlign = 'center'; setFont(c, 600, 44); c.fillText('Prenota su WhatsApp', W / 2, H - 160);
  setFont(c, 800, 84, true, true); c.fillText(TEL, W / 2, H - 70);
  c.textAlign = 'left';
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  if (!blob) throw new Error('Locandina non creata: riprova.');
  return { blob, m };
}

export async function posterSheet(t) {
  sheet(`<div class="pdf-wait" role="status"><span class="spin" aria-hidden="true"></span><p>Preparo la locandina</p></div>`, { title: 'Locandina per WhatsApp' });
  try {
    const { blob, m } = await draw(t);
    if (!document.getElementById('sheet')) return;
    if (P.url) URL.revokeObjectURL(P.url);
    const name = 'Locandina_' + tripName(m).replace(/[^A-Za-z0-9]+/g, '_').replace(/^_|_$/g, '') + '_' + m.data_partenza + '.png';
    P.url = URL.createObjectURL(blob); P.file = new File([blob], name, { type: 'image/png' });
    P.text = `«${tripName(m)}», ${dateLong(m.data_partenza).toLowerCase()}${num(m.prezzo) > 0 ? ', ' + eur(m.prezzo) + ' a persona' : ''}. Prenota su WhatsApp al ${TEL} o su delgrossoviaggi.it`;
    const can = !!(navigator.canShare && navigator.canShare({ files: [P.file] }));
    sheet(`<div class="poster-prev"><img src="${P.url}" alt="Locandina di ${esc(tripName(m))}"></div>
      ${can ? `<button class="btn wa" data-act="posterShare">${ic('chat')} Condividi su WhatsApp</button><p class="muted small">Scegli WhatsApp: puoi metterla nello stato o mandarla a un gruppo.</p>` : ''}
      <button class="btn ${can ? 'ghost' : 'primary'}" data-act="posterDown">${ic('down')} Scarica l'immagine</button>
      <details class="wa-preview"><summary>Testo da mettere sotto</summary><p>${esc(P.text)}</p></details>`, { title: 'Locandina per WhatsApp' });
  } catch (e) { toast(e.message, true); }
}
export function posterShare() {
  if (!P.file) return;
  Promise.resolve(navigator.share({ files: [P.file], text: P.text })).catch(e => { if (!e || e.name !== 'AbortError') toast('Condivisione non riuscita: scarica l’immagine e mandala a mano.', true); });
}
export function posterDown() {
  if (!P.file) return;
  const a = document.createElement('a'); a.href = P.url; a.download = P.file.name; document.body.appendChild(a); a.click(); a.remove();
}
