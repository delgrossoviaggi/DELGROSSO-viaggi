/* VOLANTINO DEL MESE: tutte le gite del mese in una sola immagine, col solo logo ufficiale: con le locandine dei viaggi oppure a elenco. Si disegna qui, senza rete. */
import * as R from './regole.js';
import * as M from './gestione.js';
import { FORMATI } from './locandina.js';
export function disegnaMese(tela, s, mese, formato, { logo, oggi = '' }) {
  const { w, h } = FORMATI[formato], c = tela.getContext('2d'), G = s.gite.filter(g => !g.annullata && g.data >= oggi && g.data.startsWith(mese)).sort((a, b) => a.data.localeCompare(b.data)).slice(0, formato === 'storia' ? 9 : 6), f = (n, p) => { c.font = `${p} ${n}px Archivo, Arial, sans-serif`; }, d = (g, o) => new Date(g + 'T12:00:00Z').toLocaleDateString('it-IT', { timeZone: 'UTC', ...o });
  tela.width = w; tela.height = h; const sf = c.createLinearGradient(0, 0, 0, h); sf.addColorStop(0, '#141a24'); sf.addColorStop(1, '#0a0c10'); c.fillStyle = sf; c.fillRect(0, 0, w, h); c.fillStyle = '#ff6a3d'; c.fillRect(0, 0, w, 14);
  const alto = formato === 'storia' ? 200 : 60, lw = 330, lh = logo.width ? lw * logo.height / logo.width : 0; if (lh) c.drawImage(logo, 70, alto, lw, lh);
  const t = d(mese + '-01', { month: 'long' }); c.fillStyle = '#fff'; f(112, 900); c.fillText('Le gite di', 70, alto + lh + 130); c.fillStyle = '#ff6a3d'; c.fillText(t, 70, alto + lh + 245);
  const y0 = alto + lh + 310, basso = formato === 'storia' ? 300 : 120, passo = Math.min(190, (h - y0 - basso) / Math.max(1, G.length));
  G.forEach((g, i) => { const y = y0 + i * passo, a = passo - 20, liberi = M.momento(s, g.id); c.fillStyle = '#ffffff12'; c.beginPath(); c.roundRect(70, y, w - 140, a, 26); c.fill(); c.fillStyle = '#ff6a3d'; f(Math.min(76, a * .5), 900); c.textAlign = 'center'; c.fillText(d(g.data, { day: 'numeric' }), 150, y + a * .55); c.fillStyle = '#b9c0cc'; f(26, 600); c.fillText(d(g.data, { weekday: 'short' }), 150, y + a * .82); c.textAlign = 'left'; c.fillStyle = '#fff'; let n = Math.min(46, a * .32); f(n, 800); while (c.measureText(g.nome).width > w - 560 && n > 24) f(--n, 800); c.fillText(g.nome, 240, y + a * .47); c.fillStyle = '#b9c0cc'; f(27, 500); c.fillText(liberi.t || 'Prenotazioni aperte', 240, y + a * .78); c.textAlign = 'right'; c.fillStyle = '#fff'; f(54, 900); const min = Math.min(...g.fermate.map(x => R.prezzoDi(g, x.nome))); c.fillText((min / 100).toLocaleString('it-IT') + ' €', w - 105, y + a * .62); c.textAlign = 'left'; });
  c.fillStyle = '#fff'; f(38, 750); c.fillText('Prenota su delgrossoviaggi.it', 70, h - basso + 55); if (G.some(g => g.finta)) { c.fillStyle = '#ffc04a'; c.textAlign = 'right'; f(26, 700); c.fillText('Gite di prova', w - 70, h - basso + 55); c.textAlign = 'left'; }
  return tela;
}

/* ---------- CON LE LOCANDINE ---------- */
export const POSTI = { post: 6, storia: 9 };
const gg = (x, o) => new Date(x + 'T12:00:00Z').toLocaleDateString('it-IT', { timeZone: 'UTC', ...o });
/* una carta per locandina: la stessa immagine per più date diventa una carta sola, «3 e 10 gennaio» */
export function carte(s, mese, oggi) {
  const M1 = new Map(); for (const g of s.gite.filter(g => !g.annullata && g.data >= oggi && g.data.startsWith(mese)).sort((a, b) => a.data.localeCompare(b.data))) { const k = g.allegata ? 'l:' + g.allegata : 'g:' + g.id; M1.has(k) ? M1.get(k).gite.push(g) : M1.set(k, { gite: [g] }); }
  return [...M1.values()].map(({ gite }) => {
    const P = gite.flatMap(g => g.fermate.length ? g.fermate.map(f => R.prezzoDi(g, f.nome)) : [g.prezzo]), m = gite.map(g => M.momento(s, g.id)), giorni = [...new Set(gite.map(g => gg(g.data, { day: 'numeric' })))], cent = Math.min(...P);
    const quando = gite.length === 1 && gite[0].fine && gite[0].fine !== gite[0].data ? `${gg(gite[0].data, gite[0].fine.slice(0, 7) === mese ? { day: 'numeric' } : { day: 'numeric', month: 'long' })} - ${gg(gite[0].fine, { day: 'numeric', month: 'long' })}` : `${giorni.length > 1 ? `${giorni.slice(0, -1).join(', ')} e ${giorni.at(-1)}` : `${gg(gite[0].data, { weekday: 'short' })} ${giorni[0]}`} ${gg(gite[0].data, { month: 'long' })}`;
    return { id: gite[0].id, gite, nome: gite[0].nome, quando, cent, prezzo: `${Math.max(...P) > cent ? 'da ' : ''}${(cent / 100).toLocaleString('it-IT', { minimumFractionDigits: cent % 100 ? 2 : 0 })} €`, stato: m.every(x => x.k === 'completo') ? 'Completo' : gite.length === 1 ? m[0].t : '', allegata: gite[0].allegata || '', finta: gite.some(g => g.finta) };
  });
}
/* la griglia che fa venire le locandine più grandi: n carte da 4:5 con la loro fascia sotto */
export function griglia(n, w, h, spazio = 28) {
  let x = null; for (let col = 1; col <= n; col++) { const rig = Math.ceil(n / col), cw = (w - spazio * (col - 1)) / col, ch = (h - spazio * (rig - 1)) / rig, l = Math.min(cw, ch / (1.25 + .2)); if (!x || l > x.l + 1) x = { col, rig, l }; }
  if (!x) return []; /* se avanza spazio sopra e sotto, la fascia cresce e prende anche il nome della gita */ const agg = Math.min(x.l * .32, Math.max(0, (h - (x.rig - 1) * spazio) / x.rig - x.l * 1.45)), fascia = x.l * .2 + (agg > x.l * .1 ? agg : 0), a = x.l * 1.25 + fascia, alto = x.rig * a + (x.rig - 1) * spazio, y0 = (h - alto) / 2;
  return Array.from({ length: n }, (_, i) => { const r = Math.floor(i / x.col), q = r === x.rig - 1 ? n - r * x.col : x.col, larga = q * x.l + (q - 1) * spazio; return { x: (w - larga) / 2 + (i % x.col) * (x.l + spazio), y: y0 + r * (a + spazio), l: x.l, foto: x.l * 1.25, fascia, nome: fascia > x.l * .29 }; });
}
export function disegnaLocandine(tela, mese, formato, C, { logo }) {
  const { w, h } = FORMATI[formato], c = tela.getContext('2d'), st = formato === 'storia', f = (n, p) => { c.font = `${p} ${n}px Archivo, Arial, sans-serif`; }, stretto = (t, l, n, p) => { f(n, p); while (c.measureText(t).width > l && n > 12) f(--n, p); return n; };
  tela.width = w; tela.height = h; c.fillStyle = '#0a1230'; c.fillRect(0, 0, w, h);
  /* sfondo: le stesse locandine rimpicciolite e riallargate, così i colori sono i loro */
  const B = C.filter(x => x.im?.width); if (B.length) { const t = document.createElement('canvas'); t.width = 12; t.height = 15; const q = t.getContext('2d'); B.forEach((x, i) => q.drawImage(x.im, 0, 0, x.im.width, x.im.height, i * 12 / B.length, 0, 12 / B.length + 1, 15)); c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high'; c.drawImage(t, 1, 1, 10, 13, 0, 0, w, h); }
  const vl = c.createLinearGradient(0, 0, 0, h); vl.addColorStop(0, '#070d24d9'); vl.addColorStop(.45, '#070d2470'); vl.addColorStop(1, '#070d24d9'); c.fillStyle = vl; c.fillRect(0, 0, w, h);
  const alto = st ? 200 : 48, lw = 300, lh = logo.width ? lw * logo.height / logo.width : 0; if (lh) c.drawImage(logo, 60, alto, lw, lh);
  const t = gg(mese + '-01', { month: 'long' }), yt = alto + Math.max(lh, 90); c.textAlign = 'right'; c.fillStyle = '#fff'; f(38, 750); c.fillText('Le gite di', w - 60, alto + 34); c.fillStyle = '#ffd23f'; stretto(t, w - 60 - lw - 100, 92, 900); c.fillText(t[0].toUpperCase() + t.slice(1), w - 60, alto + 116); c.textAlign = 'left';
  const su = Math.max(yt, alto + 116) + 36, piede = 104, giu = st ? 1660 : h; // nelle storie sotto ci sono i comandi del telefono
  griglia(C.length, w - 80, giu - piede - 30 - su).forEach((q, i) => {
    const k = C[i], x = q.x + 40, y = su + q.y, r = q.l * .035, tutta = q.foto + q.fascia; c.save(); c.shadowColor = '#0009'; c.shadowBlur = 34; c.shadowOffsetY = 12; c.fillStyle = '#fff'; c.beginPath(); c.roundRect(x, y, q.l, tutta, r); c.fill(); c.restore();
    c.save(); c.beginPath(); c.roundRect(x, y, q.l, tutta, r); c.clip(); c.fillStyle = '#0a1230'; c.fillRect(x, y, q.l, q.foto);
    if (k.im?.width) { const { width: a, height: b } = k.im, pieno = Math.max(q.l / a, q.foto / b), z = Math.min(q.l / a, q.foto / b); if (pieno > z * 1.02) { c.globalAlpha = .45; c.drawImage(k.im, x + (q.l - a * pieno) / 2, y + (q.foto - b * pieno) / 2, a * pieno, b * pieno); c.globalAlpha = 1; } c.drawImage(k.im, x + (q.l - a * z) / 2, y + (q.foto - b * z) / 2, a * z, b * z); }
    else { c.fillStyle = '#fff'; c.textAlign = 'center'; stretto(k.nome, q.l * .86, q.l * .11, 900); c.fillText(k.nome, x + q.l / 2, y + q.foto / 2); c.textAlign = 'left'; }
    /* la fascia: nome (se c'è posto), giorni e stato a sinistra, prezzo a destra */
    const m = q.l * .05, u = q.l * .2, yn = y + q.foto + (q.nome ? (q.fascia - u) * .5 : 0), yf = y + q.foto + q.fascia - u - (q.nome ? q.l * .02 : 0); if (q.nome) { c.fillStyle = '#0a1230'; const lg = q.l - m * 2, pa = k.nome.split(/ [–-] | /), un = stretto(k.nome, lg, q.l * .095, 900); if (un > q.l * .072 || pa.length < 2) c.fillText(k.nome, x + m, yn + un * .5);
      else { const due = / [–-] /.test(k.nome) ? k.nome.split(/ [–-] (.*)/).slice(0, 2) : pa.reduce((b, _, i) => { const a = [pa.slice(0, i).join(' '), pa.slice(i).join(' ')], l = Math.max(...a.map(z => z.length)); return i && l < b.l ? { a, l } : b; }, { l: 1e9 }).a, n = Math.min(...due.map(z => stretto(z, lg, q.l * .085, 900))); f(n, 900); due.forEach((z, i) => c.fillText(z, x + m, yn + q.l * .015 + (i ? n * .95 : -n * .15))); } }
    c.fillStyle = '#c42d1f'; c.textAlign = 'right'; const np = stretto(k.prezzo, q.l * .42, q.l * (q.nome ? .13 : .1), 900), lp = c.measureText(k.prezzo).width; c.fillText(k.prezzo, x + q.l - m, yf + u * .5 + np * .36); c.textAlign = 'left';
    c.fillStyle = '#0a1230'; const L = q.l - m * 3 - lp, due = !!k.stato, n1 = stretto(k.quando, L, q.l * .07, 800); c.fillText(k.quando, x + m, yf + (due ? u * .45 : u * .5 + n1 * .36)); if (due) { c.fillStyle = '#c42d1f'; stretto(k.stato, L, q.l * .05, 750); c.fillText(k.stato, x + m, yf + u * .8); } c.restore();
  });
  const yp = giu - piede; c.fillStyle = '#ffd23f'; c.fillRect(0, yp, w, piede); c.fillStyle = '#0a1230'; f(44, 900); c.fillText('WhatsApp 320 881 5899', 60, yp + 67); c.textAlign = 'right'; f(33, 700); c.fillText('www.delgrossoviaggi.it', w - 60, yp + 64); c.textAlign = 'left';
  if (C.some(x => x.finta)) { c.fillStyle = '#ffd23f'; f(24, 700); c.fillText('Gite di prova', 60, su - 14); }
  return tela;
}
export const testoMese = (mese, C) => `Le gite di ${gg(mese + '-01', { month: 'long' })} con DELGROSSO Viaggi\n\n${C.map(x => `${x.nome}\n${x.quando}, ${x.prezzo} a persona${x.stato ? `. ${x.stato}` : ''}`).join('\n\n')}\n\nPrenota su www.delgrossoviaggi.it o su WhatsApp al 320 881 5899`;
