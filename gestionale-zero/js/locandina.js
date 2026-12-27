/* LOCANDINE: il gestionale disegna da solo post (1080×1350) e storia (1080×1920) partendo dai dati della gita, da una fotografia vera del posto e dalla foto vera del bus.
   Nessuna immagine generata: bus, strada, ombra e riflessi vengono dalla stessa foto, i posti rimasti sono quelli veri. Gli sfondi sono in js/sfondi.js. */
import * as R from './regole.js';
import * as M from './gestione.js';
import { SCENE } from './scene.js';
export const FORMATI = { post: { w: 1080, h: 1350, t: 'Post' }, storia: { w: 1080, h: 1920, t: 'Storia' } };
const F = (peso, px, largo = 'expanded') => `${peso} ${largo} ${px}px Archivo, Arial, sans-serif`;
const GIALLO = '#ffd23f', BLU = '#0a1230';
/* una foto larga quanto la locandina, appoggiata in basso; se sopra non arriva, il cielo si allunga */
function appoggia(c, im, w, giu) { const k = Math.max(w / im.width, giu * .62 / im.height), l = im.width * k, a = im.height * k, y = giu - a; if (y > 0) c.drawImage(im, 0, 0, im.width, Math.max(1, im.height * .02), (w - l) / 2, 0, l, y + 2); c.drawImage(im, (w - l) / 2, y, l, a); }
const velo = (c, y1, y2, w, da, a) => { const g = c.createLinearGradient(0, y1, 0, y2); g.addColorStop(0, da); g.addColorStop(1, a); c.fillStyle = g; c.fillRect(0, Math.min(y1, y2), w, Math.abs(y2 - y1)); };
/* spezza il titolo in al massimo tre righe e trova il corpo più grande che ci sta */
function titolo(c, t, w, altezza) { const p = t.split(' '); let meglio = null; const prova = r => { let px = 230; c.font = F(900, 100); const m = Math.max(...r.map(x => c.measureText(x).width)) / 100; px = Math.min(px, w / m, altezza / (r.length * .98)); if (!meglio || px > meglio.px) meglio = { px, r }; }; prova([t]); for (let i = 1; i < p.length; i++) { prova([p.slice(0, i).join(' '), p.slice(i).join(' ')]); for (let j = i + 1; j < p.length; j++) prova([p.slice(0, i).join(' '), p.slice(i, j).join(' '), p.slice(j).join(' ')]); } return meglio; }
function scrivi(c, t, x, y, w, px, peso, largo, righe = 1) { const p = String(t).split(' '); for (; px > 14; px -= 1) { c.font = F(peso, px, largo); const out = []; let r = ''; for (const q of p) { const n = r ? r + ' ' + q : q; if (c.measureText(n).width > w && r) { out.push(r); r = q; } else r = n; } out.push(r); if (out.length <= righe && out.every(o => c.measureText(o).width <= w)) { out.forEach((o, i) => c.fillText(o, x, y + i * px * 1.16)); return y + (out.length - 1) * px * 1.16; } } return y; }

const foglio = (w, h) => { const t = document.createElement('canvas'); t.width = w; t.height = h; return t; };
/* luce del posto sul bus e sulla strada: li moltiplica per un colore, senza toccare i contorni */
function illumina(im, col) { if (!col) return im; const t = foglio(im.width, im.height), q = t.getContext('2d'); q.drawImage(im, 0, 0); q.globalCompositeOperation = 'multiply'; q.fillStyle = col; q.fillRect(0, 0, t.width, t.height); q.globalCompositeOperation = 'destination-in'; q.drawImage(im, 0, 0); return t; }
let grana; function pellicola(c, w, h) { if (!grana) { grana = foglio(256, 256); const q = grana.getContext('2d'), d = q.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = 128 + (Math.random() + Math.random() - 1) * 90; d.data[i + 3] = 255; } q.putImageData(d, 0, 0); } c.save(); c.globalCompositeOperation = 'overlay'; c.globalAlpha = .13; c.fillStyle = c.createPattern(grana, 'repeat'); c.fillRect(0, 0, w, h); c.restore(); }
/* LA SCENA, senza scritte: posto dietro, strada e bus davanti, poi la stessa luce e la stessa grana su tutto, come in un solo scatto.
   im = { sfondo | foto, a, soloA, b }; bus = { a, b } da scene.js; giu = dove finisce la fotografia */
export function scena(c, w, giu, { im, posto, bus, foto }) {
  const A = bus && im.a?.width && SCENE[bus.a], y0 = A ? giu - A.giu - 62 : 0, linea = A ? y0 + A.linea : giu - 150, luce = bus?.a === 'limo-g' && posto?.notte && !foto ? '#7078a0' : !foto && posto?.luce;
  c.save(); c.beginPath(); c.rect(0, 0, w, giu); c.clip();
  if (foto) appoggia(c, foto, w, A ? linea + 40 : giu); else if (im.sfondo?.width) c.drawImage(im.sfondo, 0, linea - 1292); else velo(c, 0, giu, w, '#1d4f8f', '#cfe2f2');
  if (A) {
    const neb = c.createLinearGradient(0, linea - 150, 0, linea + 40), n = posto?.notte && !foto; neb.addColorStop(0, n ? '#0b102800' : '#e8eef500'); neb.addColorStop(1, n ? '#0b102866' : '#e8eef54d'); c.fillStyle = neb; c.fillRect(0, linea - 150, w, 190); // aria fra il posto e la strada
    c.drawImage(illumina(im.a, luce), 0, y0);
    const B = bus.b && im.b?.width && SCENE[bus.b]; if (B) { const k = .5, dx = bus.a.startsWith('bianco'); c.drawImage(illumina(im.b, luce), dx ? w - 1080 * k + 14 : -14, y0 + A.oriz - B.oriz * k, 1080 * k, im.b.height * k); if (im.soloA?.width) c.drawImage(illumina(im.soloA, luce), 0, y0); }
    const terra = c.createLinearGradient(0, giu - 130, 0, giu); terra.addColorStop(0, '#0000'); terra.addColorStop(1, '#0007'); c.fillStyle = terra; c.fillRect(0, giu - 130, w, 130);
  }
  c.globalCompositeOperation = 'soft-light'; const g = c.createRadialGradient(w * .55, linea - 80, 120, w * .5, linea, w * .95); g.addColorStop(0, posto?.notte ? '#ffcf8a66' : '#fff0d255'); g.addColorStop(1, '#0a143066'); c.fillStyle = g; c.fillRect(0, 0, w, giu); c.restore(); pellicola(c, w, giu);
}
/* im = { logo, sfondo, foto, finita, a, soloA, b }; stile: scena | foto (tua foto dietro al bus) | finita (immagine già completa di bus). pulita = solo la scena, senza scritte. */
export function disegna(tela, s, gitaId, { formato = 'post', stile = 'scena', im, posto, bus, pulita = false }) {
  const { w, h } = FORMATI[formato], g = R.gitaDi(s, gitaId), st = formato === 'storia', c = tela.getContext('2d'); tela.width = w; tela.height = h; c.textBaseline = 'alphabetic';
  const acc = GIALLO, m = M.momento(s, gitaId), pr = M.prezzi(g), top = st ? 250 : 54, X = 60, L = w - X * 2, righe = Math.min(3, pr.length), hr = righe > 2 ? 74 : righe > 1 ? 86 : 142, base = st ? 1660 : h, HC = 104, incl = g.inclusi?.length ? 62 : 0, pann = base - HC - incl - hr * righe - 26, finita = stile === 'finita' && im.finita?.width, foto = stile === 'foto' && im.foto?.width, vera = !foto && !finita && im.sfondo?.width;
  if (pulita) tela.height = pann; if (finita) appoggia(c, im.finita, w, pann); else scena(c, w, pann, { im, posto, bus, foto: foto ? im.foto : null }); if (pulita) return tela;
  /* logo ufficiale, stato, titolo e data */
  const LL = 460, hl = LL * im.logo.height / (im.logo.width || 1), D = x => new Date(x + 'T12:00:00Z'), f = (x, o) => D(x).toLocaleDateString('it-IT', { timeZone: 'UTC', ...o }), yt = top + hl + (st ? 46 : 32), t = titolo(c, g.nome, L, st ? 330 : 190), yd = yt + t.px * (.76 + (t.r.length - 1) * .98) + 70;
  const mv = Math.round(yd * .7); velo(c, 0, mv, w, '#050b22cc', '#050b2299'); velo(c, mv, Math.round(yd + 120), w, '#050b2299', '#050b2200');
  if (im.logo.width) c.drawImage(im.logo, X, top, LL, hl);
  c.textAlign = 'right'; if (m.t) { c.font = F(900, 46); const l = c.measureText(m.t).width; c.fillStyle = '#e8352e'; c.fillRect(w - X - l - 44, top + 4, l + 44, 74); c.fillStyle = '#fff'; c.fillText(m.t, w - X - 22, top + 57); } else { c.fillStyle = '#fff'; scrivi(c, 'Prenotazioni aperte', w - X, top + 54, 400, 32, 650, 'expanded'); } c.textAlign = 'left';
  c.fillStyle = '#fff'; c.font = F(900, t.px); if ('letterSpacing' in c) c.letterSpacing = -t.px * .03 + 'px'; t.r.forEach((r, i) => c.fillText(r, X - t.px * .04, yt + t.px * (.76 + i * .98))); if ('letterSpacing' in c) c.letterSpacing = '0px';
  c.save(); c.shadowColor = '#050b22'; c.shadowBlur = 16; c.fillStyle = acc; scrivi(c, g.fine ? `${f(g.data, { day: 'numeric', month: g.data.slice(0, 7) === g.fine.slice(0, 7) ? undefined : 'long' })} - ${f(g.fine, { day: 'numeric', month: 'long', year: 'numeric' })}` : f(g.data, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), X, yd, L, 54, 800, 'semi-expanded'); c.restore();
  const autore = finita ? g.finitaAutore : vera && posto?.autore; if (autore) { c.save(); c.font = F(500, 17, 'normal'); c.fillStyle = '#fff'; c.shadowColor = '#000'; c.shadowBlur = 6; c.globalAlpha = .9; c.fillText(`Foto: ${autore}, CC BY 2.0, adattata`, 16, pann - 12); c.restore(); }
  /* prezzi, compreso, contatti */
  c.fillStyle = BLU; c.fillRect(0, pann, w, base - pann); let y = pann + 16;
  pr.slice(0, 3).forEach((p, i) => { const px = righe > 1 ? hr * .72 : 112, euro = (p.cent / 100).toLocaleString('it-IT', { minimumFractionDigits: p.cent % 100 ? 2 : 0 }) + ' €'; c.fillStyle = i ? '#fff' : acc; c.font = F(900, px); const lp = Math.max(c.measureText(euro).width, righe > 1 ? 250 : 0); c.fillText(euro, X - 4, y + hr * .5 + px * .36); const nomi = 'da ' + p.fermate.map(q => q.nome).join(', '), xx = X + lp + 34, lx = w - X - xx; c.fillStyle = '#fff'; scrivi(c, 'a persona', xx, y + (righe > 1 ? hr * .4 : 44), 400, righe > 1 ? 25 : 34, 750, 'normal'); c.fillStyle = '#d3daee'; scrivi(c, nomi, xx, y + (righe > 1 ? hr * .4 + 32 : 86), lx, righe > 1 ? 28 : 34, 500, 'normal', righe > 1 ? 1 : 2); y += hr; });
  if (incl) { c.fillStyle = '#ffffff33'; c.fillRect(X, y + 4, L, 2); c.fillStyle = '#fff'; scrivi(c, 'Compreso: ' + g.inclusi.join(', ').toLowerCase().replace(/ gt\b/g, ' GT'), X, y + 46, L, 31, 600, 'normal'); }
  const yc = base - HC; c.fillStyle = acc; c.fillRect(0, yc, w, HC); c.fillStyle = BLU; scrivi(c, m.k === 'completo' ? 'Lista d’attesa: 320 881 5899' : 'WhatsApp 320 881 5899', X, yc + 67, 590, 46, 900, 'semi-expanded'); c.textAlign = 'right'; scrivi(c, 'www.delgrossoviaggi.it', w - X, yc + 65, 350, 33, 700, 'normal'); c.textAlign = 'left';
  if (st) { c.fillStyle = BLU; c.fillRect(0, base, w, h - base); c.fillStyle = '#c9d2ea'; if (g.minimo) scrivi(c, `Partenza garantita con almeno ${g.minimo} persone`, X, base + 66, L, 32, 550, 'normal'); }
  if (g.finta) { c.save(); c.translate(w / 2, h * .5); c.rotate(-.42); c.textAlign = 'center'; c.globalAlpha = .3; c.fillStyle = '#fff'; c.font = F(900, 112); c.fillText('GITA DI PROVA', 0, 40); c.restore(); }
  return tela;
}
export const jpeg = tela => new Promise((ok, no) => tela.toBlob(b => b ? ok(b) : no(new Error('Immagine non riuscita.')), 'image/jpeg', .93));
