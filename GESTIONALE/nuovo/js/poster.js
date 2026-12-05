/* VOLANTINO DEL MESE: un'immagine con tutte le gite del mese, da mandare nei gruppi WhatsApp o nello stato.
   Disegnata nel telefono (canvas), con il logo ufficiale DELGROSSO in alto e i numeri da chiamare in basso
   (San Severo, Foggia, Apricena, Lesina → Raffaele; San Nicandro Garganico → Nicola, come sul sito).
   Stile «tabellone delle partenze»: blu DELGROSSO, date su tasselli oro, prezzo a destra. */
import { S, tripGroups, groupStats, tripName, siteStopsOf, isOnline, isClosed, RAFFAELE, NICOLA } from './data.js';
import { eur, num, hhmm, today, cap } from './util.js';

export const FORMATS = {
  gruppi: { w: 1080, h: 1350, label: 'Per i gruppi', sub: 'Si legge bene in chat' },
  stato: { w: 1080, h: 1920, label: 'Per lo stato', sub: 'A tutto schermo' },
  a4: { w: 1240, h: 1754, label: 'Da stampare', sub: 'Foglio A4 o PDF' }
};
const C = { navy: '#0B2545', board: '#0E2C52', line: '#24466F', gold: '#E2A32B', ink: '#0B2545', soft: '#B9C9DC', white: '#FFFFFF', coral: '#FF9A7A', muted: '#5B6B7E' };
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const GIORNI = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
export const monthName = ym => MESI[Number(ym.slice(5, 7)) - 1] || '';
const dow = iso => GIORNI[new Date(iso + 'T12:00:00Z').getUTCDay()];

/* le gite in vendita da oggi in poi, raggruppate per mese (le gite con più bus contano una volta) */
export function monthsWithTrips() {
  const t0 = today(), set = new Set(S.trips.filter(t => t.data_partenza >= t0 && isOnline(t) && !isClosed(t)).map(t => t.data_partenza.slice(0, 7)));
  return [...set].sort();
}
export function tripsOf(ym) {
  const t0 = today();
  return tripGroups(S.trips.filter(t => t.data_partenza.slice(0, 7) === ym && t.data_partenza >= t0 && isOnline(t) && !isClosed(t)))
    .sort((a, b) => a.main.data_partenza.localeCompare(b.main.data_partenza) || String(a.main.ora_partenza || '').localeCompare(String(b.main.ora_partenza || '')))
    .map(g => { const st = groupStats(g.buses); return { id: g.main.id, g, t: g.main, free: st.free, full: st.free <= 0 || g.buses.every(t => t.sold_out_manual === true) }; });
}
const shortStop = s => String(s || '').replace(/\s*g\.?\s*co\b\.?/i, '').replace(/\s+/g, ' ').trim();
function townsOf(x) {
  const seen = new Set(), out = [];
  for (const t of x.g.buses) for (const s of siteStopsOf(t)) { const n = shortStop(s.nome), k = n.toLowerCase(); if (n && !seen.has(k)) { seen.add(k); out.push(n); } }
  return out;
}
function startTime(x) {
  const first = siteStopsOf(x.t)[0], v = (first && first.orario) || x.t.ora_partenza, h = Number(String(v || '').slice(0, 2));
  return h >= 3 ? hhmm(v) : '';
}
export const priceOf = t => num(t.prezzo) > 0 ? eur(t.prezzo) : '';

/* testo da mandare insieme all'immagine */
export function posterText(ym, list) {
  const lines = list.map(x => `▪️ ${cap(GIORNI_LUNGHI[new Date(x.t.data_partenza + 'T12:00:00Z').getUTCDay()])} ${Number(x.t.data_partenza.slice(8, 10))}: ${tripName(x.t)}${priceOf(x.t) ? ', ' + priceOf(x.t) : ''}${x.full ? ' (completo, lista d’attesa)' : x.free <= 5 ? ' (ultimi posti)' : ''}`);
  return `🚌 Le gite di ${monthName(ym)} con DELGROSSO Viaggi\n\n${lines.join('\n')}\n\nPer prenotare:\nSan Severo, Foggia, Apricena: ${RAFFAELE.nome} ${RAFFAELE.tel}\nSan Nicandro Garganico: ${NICOLA.nome} ${NICOLA.tel}\nwww.delgrossoviaggi.it`;
}
const GIORNI_LUNGHI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];

/* ---------- disegno ---------- */
let LOGO = null;
function logo() {
  if (LOGO) return LOGO;
  LOGO = new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { LOGO = null; ko(new Error('Il logo non si carica: controlla la connessione e riprova.')); }; i.src = '../assets/delgrosso-logo-pdf-ufficiale.jpg'; });
  return LOGO;
}
async function fonts() {
  if (!document.fonts || !document.fonts.load) return;
  try { await Promise.race([Promise.all(['800 60px Archivo', '700 30px Archivo', '500 30px Archivo'].map(f => document.fonts.load(f))), new Promise(r => setTimeout(r, 2500))]); } catch {}
}
const F = (w, px, stretch = '') => `${w} ${stretch ? stretch + ' ' : ''}${Math.round(px)}px Archivo, "Arial Narrow", Arial, sans-serif`;
function setFont(ctx, w, px, stretch) {
  if ('fontStretch' in ctx) { ctx.fontStretch = stretch || 'normal'; ctx.font = F(w, px); } else ctx.font = F(w, px);
}
function fit(ctx, text, maxW, lines) {
  const words = String(text).split(/\s+/).filter(Boolean), out = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? cur + ' ' + w : w;
    if (ctx.measureText(next).width <= maxW || !cur) cur = next; else { out.push(cur); cur = w; }
  }
  if (cur) out.push(cur);
  if (out.length > lines) { out.length = lines; let last = out[lines - 1]; while (last.length > 1 && ctx.measureText(last + '…').width > maxW) last = last.slice(0, -1); out[lines - 1] = last.replace(/[\s,]+$/, '') + '…'; }
  return out.map(l => { let s = l; while (s.length > 1 && ctx.measureText(s).width > maxW) s = s.slice(0, -1); return s === l ? l : s + '…'; });
}
function round(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }

export async function drawPoster(canvas, fmt, ym, list) {
  const { w: W, h: H } = FORMATS[fmt] || FORMATS.gruppi, u = W / 1080;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const [img] = await Promise.all([logo(), fonts()]);
  const tall = H / W > 1.5, n = Math.max(1, list.length), M = 60 * u;
  /* misure: con tante gite testata, titolo e piede si stringono per lasciare posto alle righe */
  const lay = c => ({ headH: (tall ? 330 : 250) * u * (c ? 0.66 : 1), footH: (tall ? 330 : 280) * u * (c ? 0.8 : 1), hl: (tall ? 86 : 74) * u * (c ? 0.8 : 1), gap: (tall ? 120 : 96) * u * (c ? 0.72 : 1) });
  const roomOf = L => H - L.footH - 30 * u - (L.headH + 12 * u + L.gap + 76 * u);
  let L = lay(false);
  if (roomOf(L) / n < 112 * u) L = lay(true);
  const room = roomOf(L), R = Math.max(62 * u, Math.min((tall ? 210 : 176) * u, room / n)), k = Math.min(1.12, R / (150 * u));
  /* testata bianca con il logo ufficiale */
  ctx.fillStyle = C.white; ctx.fillRect(0, 0, W, H);
  const lh = L.headH - 56 * u * (L.headH / ((tall ? 330 : 250) * u)), lw = lh * img.naturalWidth / img.naturalHeight;
  ctx.drawImage(img, (W - lw) / 2, (L.headH - lh) / 2, lw, lh);
  ctx.fillStyle = C.gold; ctx.fillRect(0, L.headH, W, 12 * u);
  /* tabellone */
  const footY = H - L.footH, boardY = L.headH + 12 * u;
  ctx.fillStyle = C.navy; ctx.fillRect(0, boardY, W, footY - boardY);
  let y = boardY + L.gap;
  ctx.fillStyle = C.white; ctx.textBaseline = 'alphabetic'; ctx.textAlign = 'left';
  const head = 'Le gite di ' + monthName(ym);
  let hs = L.hl; setFont(ctx, 800, hs, 'expanded');
  while (ctx.measureText(head).width > W - 2 * M && hs > 40) { hs -= 2; setFont(ctx, 800, hs, 'expanded'); }
  ctx.fillText(head, M, y);
  y += 44 * u;
  setFont(ctx, 600, 25 * u); ctx.fillStyle = C.soft;
  const colDate = M, colText = M + 158 * u, colPrice = W - M;
  ctx.fillText('Data', colDate, y); ctx.fillText('Gita e partenza', colText, y);
  ctx.textAlign = 'right'; ctx.fillText('A persona', colPrice, y); ctx.textAlign = 'left';
  y += 18 * u;
  ctx.fillStyle = C.line; ctx.fillRect(M, y, W - 2 * M, 2 * u);
  y += 14 * u;
  if (!list.length) { setFont(ctx, 600, 36 * u); ctx.fillStyle = C.soft; ctx.fillText('Nessuna gita scelta per questo mese.', M, y + 80 * u); }
  list.forEach((x, i) => {
    const top = y + i * R, tileH = R - Math.min(22, R * 0.16 / u) * u, tileW = 128 * u, mid = top + 4 * u + tileH / 2;
    /* tassello della data */
    round(ctx, colDate, top + 4 * u, tileW, tileH, 14 * u); ctx.fillStyle = x.full ? '#8EA3BC' : C.gold; ctx.fill();
    ctx.fillStyle = C.navy; ctx.textAlign = 'center';
    const dsz = Math.min(70, Math.max(34, 62 * k)) * u, wsz = Math.min(28, Math.max(18, 26 * k)) * u, gapD = Math.max(2 * u, (tileH - dsz * 0.74 - wsz * 0.74) / 3);
    setFont(ctx, 700, wsz); ctx.fillText(dow(x.t.data_partenza), colDate + tileW / 2, top + 4 * u + gapD + wsz * 0.74);
    setFont(ctx, 800, dsz); ctx.fillText(String(Number(x.t.data_partenza.slice(8, 10))), colDate + tileW / 2, top + 4 * u + tileH - gapD);
    /* prezzo (in alto) e posti (in basso), allineati a destra */
    const price = priceOf(x.t), psz = Math.min(60, Math.max(34, 52 * k)) * u, tsz = Math.min(26, Math.max(19, 23 * k)) * u;
    const tag = x.full ? 'Completo' : x.free <= 5 ? (x.free === 1 ? 'Ultimo posto' : `Ultimi ${x.free} posti`) : '';
    ctx.textAlign = 'right';
    setFont(ctx, 800, psz); const priceW = price ? ctx.measureText(price).width : 0;
    setFont(ctx, 700, tsz); const tagW = tag ? ctx.measureText(tag).width : 0;
    /* nome della gita e partenza */
    const ns = Math.min(50, Math.max(28, 44 * k)) * u, ds = Math.min(27, Math.max(18, 24 * k)) * u;
    setFont(ctx, 800, ns, 'condensed');
    const nameLines = fit(ctx, tripName(x.t), colPrice - priceW - 28 * u - colText, R > 140 * u ? 2 : 1);
    const blockH = nameLines.length * ns * 1.08 + ds * 1.55, y0 = mid - blockH / 2;
    if (price) { setFont(ctx, 800, psz); ctx.fillStyle = x.full ? '#8EA3BC' : C.gold; ctx.fillText(price, colPrice, y0 + ns * 0.86); }
    if (tag) { setFont(ctx, 700, tsz); ctx.fillStyle = x.full ? C.coral : C.white; ctx.fillText(tag, colPrice, y0 + blockH - ds * 0.18); }
    ctx.textAlign = 'left';
    setFont(ctx, 800, ns, 'condensed'); ctx.fillStyle = x.full ? '#C9D5E3' : C.white;
    let ty = y0 + ns * 0.86;
    nameLines.forEach(l => { ctx.fillText(l, colText, ty); ty += ns * 1.08; });
    const hour = startTime(x), towns = townsOf(x);
    setFont(ctx, 500, ds); ctx.fillStyle = C.soft;
    const det = fit(ctx, (hour ? 'Ore ' + hour + ' da ' : 'Da ') + (towns.join(', ') || 'le nostre fermate'), colPrice - colText - (tag ? tagW + 28 * u : 0), 1)[0];
    ctx.fillText(det, colText, y0 + blockH - ds * 0.18);
    if (i < list.length - 1) { ctx.fillStyle = C.line; ctx.fillRect(colText, top + R - Math.min(9, R * 0.06 / u) * u, W - M - colText, 1.5 * u); }
  });
  footer(ctx, W, H, u, M, footY, L.footH, tall);
  return canvas;
}

function footer(ctx, W, H, u, M, footY, footH, tall) {
  const f = footH / ((tall ? 330 : 280) * u);
  ctx.fillStyle = C.white; ctx.fillRect(0, footY, W, footH);
  ctx.fillStyle = C.gold; ctx.fillRect(0, footY, W, 12 * u);
  let fy = footY + (tall ? 92 : 74) * u * f;
  ctx.fillStyle = C.ink; setFont(ctx, 800, 36 * u * Math.max(0.85, f), 'expanded'); ctx.fillText('Per prenotare chiama', M, fy);
  setFont(ctx, 700, 25 * u); ctx.fillStyle = C.muted; ctx.textAlign = 'right'; ctx.fillText('www.delgrossoviaggi.it', W - M, fy); ctx.textAlign = 'left';
  const colW = (W - 2 * M) / 2, people = [['San Severo, Foggia, Apricena, Lesina', RAFFAELE], ['San Nicandro Garganico', NICOLA]];
  fy += (tall ? 76 : 60) * u * f;
  people.forEach(([where, p], i) => {
    const x = M + i * colW;
    setFont(ctx, 600, 23 * u); ctx.fillStyle = C.muted; ctx.fillText(fit(ctx, where, colW - 20 * u, 1)[0], x, fy);
    setFont(ctx, 800, 44 * u * Math.max(0.85, f)); ctx.fillStyle = C.ink; ctx.fillText(p.nome, x, fy + 52 * u * f);
    setFont(ctx, 700, 40 * u * Math.max(0.85, f)); ctx.fillText(p.tel, x, fy + 100 * u * f);
  });
}

/* PDF da stampare: una pagina A4 con l'immagine (JPEG) */
export function jpegPdf(jpg, w, h, title) {
  const PW = 595.28, PH = 841.89, m = 18, s = Math.min((PW - 2 * m) / w, (PH - 2 * m) / h), iw = w * s, ih = h * s, x = (PW - iw) / 2, y = (PH - ih) / 2;
  const enc = t => new TextEncoder().encode(t), parts = [], offs = [];
  let len = 0;
  const push = b => { parts.push(b); len += b.length; };
  const obj = (id, head, bin) => { offs[id] = len; push(enc(id + ' 0 obj\n' + head)); if (bin) { push(bin); push(enc('\nendstream')); } push(enc('\nendobj\n')); };
  const draw = `q ${iw.toFixed(2)} 0 0 ${ih.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im1 Do Q`;
  push(enc('%PDF-1.4\n'));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im1 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`, jpg);
  obj(5, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  obj(6, `<< /Title (${String(title).replace(/[^A-Za-z0-9 _-]/g, '')}) /Producer (DELGROSSO Gestionale) >>`);
  const xref = len;
  push(enc(`xref\n0 7\n0000000000 65535 f \n${offs.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`));
  return new Blob(parts, { type: 'application/pdf' });
}

/* ---------- ULTIMI POSTI: una gita sola, per lo stato e i gruppi WhatsApp ---------- */
export function lastSeatsInfo(g) {
  const t = g.main, st = groupStats(g.buses);
  return { t, g, free: st.free, towns: townsOf({ g, t }), hour: startTime({ t }), price: priceOf(t) };
}
const GG = ['Domenica', 'Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato'];
export const longDay = iso => `${GG[new Date(iso + 'T12:00:00Z').getUTCDay()]} ${Number(iso.slice(8, 10))} ${MESI[Number(iso.slice(5, 7)) - 1]}`;
export async function drawLastSeats(canvas, fmt, x, mode = 'ultimi', n = 0) {
  const { w: W, h: H } = FORMATS[fmt] || FORMATS.gruppi, u = W / 1080, tall = H / W > 1.5, M = 64 * u;
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  const [img] = await Promise.all([logo(), fonts()]);
  ctx.fillStyle = C.white; ctx.fillRect(0, 0, W, H);
  const headH = (tall ? 330 : 250) * u, lh = headH - 56 * u, lw = lh * img.naturalWidth / img.naturalHeight;
  ctx.drawImage(img, (W - lw) / 2, (headH - lh) / 2, lw, lh);
  ctx.fillStyle = C.gold; ctx.fillRect(0, headH, W, 12 * u);
  const footH = (tall ? 330 : 280) * u, footY = H - footH;
  ctx.fillStyle = C.navy; ctx.fillRect(0, headH + 12 * u, W, footY - headH - 12 * u);
  /* la gita: nome, giorno, partenza */
  const k = mode === 'liberati' ? (n || x.free) : x.free, boardTop = headH + 12 * u;
  let y = boardTop + (tall ? 130 : 96) * u;
  ctx.textAlign = 'left'; ctx.fillStyle = C.white;
  let ts = (tall ? 84 : 72) * u; setFont(ctx, 800, ts, 'condensed');
  const nl = fit(ctx, tripName(x.t), W - 2 * M, 2);
  nl.forEach(l => { ctx.fillText(l, M, y); y += ts * 1.08; });
  y += (tall ? 8 : 0) * u;
  setFont(ctx, 700, (tall ? 48 : 40) * u); ctx.fillStyle = C.gold; ctx.fillText(longDay(x.t.data_partenza), M, y);
  y += (tall ? 60 : 50) * u;
  setFont(ctx, 500, (tall ? 34 : 29) * u); ctx.fillStyle = C.soft;
  for (const l of fit(ctx, (x.hour ? 'Partenza ore ' + x.hour + ' da ' : 'Partenza da ') + (x.towns.join(', ') || 'le nostre fermate'), W - 2 * M, 2)) { ctx.fillText(l, M, y); y += (tall ? 46 : 40) * u; }
  /* il prezzo in basso, in un tassello oro */
  const ph = (tall ? 150 : 120) * u, py = footY - ph - (tall ? 70 : 40) * u;
  if (x.price) {
    setFont(ctx, 800, (tall ? 84 : 68) * u); const pw = ctx.measureText(x.price).width;
    setFont(ctx, 700, (tall ? 30 : 25) * u); const sw = ctx.measureText('a persona').width;
    round(ctx, M, py, Math.max(pw, sw) + 64 * u, ph, 18 * u); ctx.fillStyle = C.gold; ctx.fill();
    ctx.fillStyle = C.navy; setFont(ctx, 800, (tall ? 84 : 68) * u); ctx.fillText(x.price, M + 32 * u, py + ph * 0.6);
    setFont(ctx, 700, (tall ? 30 : 25) * u); ctx.fillText('a persona', M + 32 * u, py + ph * 0.86);
  }
  /* al centro il numero dei posti, grande */
  const top = y + (tall ? 30 : 10) * u, bottom = (x.price ? py : footY) - (tall ? 40 : 24) * u, room = bottom - top;
  const num = String(k), size = Math.max(120 * u, Math.min((tall ? 460 : 330) * u, room * 0.95));
  setFont(ctx, 800, size); const nw = ctx.measureText(num).width;
  const base = top + room / 2 + size * 0.36;
  ctx.fillStyle = C.gold; ctx.fillText(num, M - size * 0.04, base);
  const lab = mode === 'liberati' ? (k === 1 ? ['posto appena', 'liberato'] : ['posti appena', 'liberati']) : (k === 1 ? ['ultimo', 'posto'] : ['ultimi', 'posti']);
  const ls = Math.min((tall ? 92 : 74) * u, size * 0.3); setFont(ctx, 800, ls, 'expanded'); ctx.fillStyle = C.white;
  const lx = M + nw + 28 * u, maxL = W - M - lx;
  let lsz = ls; while (Math.max(...lab.map(l => ctx.measureText(l).width)) > maxL && lsz > 28 * u) { lsz -= 2; setFont(ctx, 800, lsz, 'expanded'); }
  ctx.fillText(lab[0], lx, base - size * 0.36 - lsz * 0.15);
  ctx.fillText(lab[1], lx, base - size * 0.36 + lsz * 1.0);
  footer(ctx, W, H, u, M, footY, footH, tall);
  return canvas;
}
