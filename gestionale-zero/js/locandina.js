/* LOCANDINE: il gestionale disegna da solo post (1080×1350) e storia (1080×1920) partendo dai dati della gita, da una fotografia vera del posto e dalla foto vera del bus.
   Nessuna immagine generata: il bus è appoggiato sulla strada con la sua ombra, i posti rimasti sono quelli veri. Gli sfondi sono in js/sfondi.js. */
import * as R from './regole.js';
import * as M from './gestione.js';
export const FORMATI = { post: { w: 1080, h: 1350, t: 'Post' }, storia: { w: 1080, h: 1920, t: 'Storia' } };
const F = (peso, px, largo = 'expanded') => `${peso} ${largo} ${px}px Archivo, Arial, sans-serif`;
const GIALLO = '#ffd23f', BLU = '#0a1230', FARI = { rossa: [[71.5, 83], [92.6, 81]], bianca: [[37, 81], [8.8, 78]], grigia: [[80, 76.5], [92.2, 72.5]], limo: [[96.5, 73]] };
const alone = (c, x, y, r, col, a = 1) => { const g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, col); g.addColorStop(1, 'transparent'); c.save(); c.globalAlpha = a; c.globalCompositeOperation = 'screen'; c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); c.restore(); };
function copri(c, im, w, h) { const k = Math.max(w / im.width, h / im.height); c.drawImage(im, (w - im.width * k) / 2, (h - im.height * k) * .4, im.width * k, im.height * k); }
const velo = (c, y1, y2, w, da, a) => { const g = c.createLinearGradient(0, y1, 0, y2); g.addColorStop(0, da); g.addColorStop(1, a); c.fillStyle = g; c.fillRect(0, Math.min(y1, y2), w, Math.abs(y2 - y1)); };
/* spezza il titolo in al massimo tre righe e trova il corpo più grande che ci sta */
function titolo(c, t, w, altezza) { const p = t.split(' '); let meglio = null; const prova = r => { let px = 230; c.font = F(900, 100); const m = Math.max(...r.map(x => c.measureText(x).width)) / 100; px = Math.min(px, w / m, altezza / (r.length * .98)); if (!meglio || px > meglio.px) meglio = { px, r }; }; prova([t]); for (let i = 1; i < p.length; i++) { prova([p.slice(0, i).join(' '), p.slice(i).join(' ')]); for (let j = i + 1; j < p.length; j++) prova([p.slice(0, i).join(' '), p.slice(i, j).join(' '), p.slice(j).join(' ')]); } return meglio; }
function scrivi(c, t, x, y, w, px, peso, largo, righe = 1) { const p = String(t).split(' '); for (; px > 14; px -= 1) { c.font = F(peso, px, largo); const out = []; let r = ''; for (const q of p) { const n = r ? r + ' ' + q : q; if (c.measureText(n).width > w && r) { out.push(r); r = q; } else r = n; } out.push(r); if (out.length <= righe && out.every(o => c.measureText(o).width <= w)) { out.forEach((o, i) => c.fillText(o, x, y + i * px * 1.16)); return y + (out.length - 1) * px * 1.16; } } return y; }

/* il bus nella luce della scena: di notte si scurisce e accende i fari */
function busInScena(c, b, x, y, lar, notte) {
  const k = lar / b.w, al = b.h * k, P = 60 * k; if (b.ombra?.width) c.drawImage(b.ombra, x - P, y, lar + P * 2, al + P);
  if (!notte) return c.drawImage(b.im, x, y, lar, al);
  const t = document.createElement('canvas'); t.width = Math.round(lar); t.height = Math.round(al); const q = t.getContext('2d'); q.drawImage(b.im, 0, 0, t.width, t.height); q.globalCompositeOperation = 'source-atop'; q.fillStyle = '#0d143a'; q.globalAlpha = .4; q.fillRect(0, 0, t.width, t.height); c.drawImage(t, x, y, lar, al);
  for (const [fx, fy] of FARI[b.livrea] || []) { alone(c, x + lar * fx / 100, y + al * fy / 100, lar * .16, '#ffe9bd', .85); alone(c, x + lar * fx / 100, y + al * fy / 100, lar * .045, '#ffffff', 1); }
}
/* im = { logo, sfondo, foto, bus:{ [idMezzo]: {im, ombra, w, h, livrea} } }; posto = scheda dello sfondo. Lo sfondo è alto 1510 con la strada a 1300. */
export function disegna(tela, s, gitaId, { formato = 'post', stile = 'scena', im, posto }) {
  const { w, h } = FORMATI[formato], g = R.gitaDi(s, gitaId), st = formato === 'storia', c = tela.getContext('2d'); tela.width = w; tela.height = h; c.textBaseline = 'alphabetic';
  const acc = GIALLO, m = M.momento(s, gitaId), pr = M.prezzi(g), top = st ? 250 : 54, X = 60, L = w - X * 2, righe = Math.min(3, pr.length), hr = righe > 2 ? 74 : righe > 1 ? 86 : 142, base = st ? 1660 : h, HC = 104, incl = g.inclusi?.length ? 62 : 0, pann = base - HC - incl - hr * righe - 26, foto = stile === 'foto' && im.foto?.width, vera = !foto && im.sfondo?.width, notte = vera && posto?.notte;
  const bus = g.bus.map(b => im.bus[b.mezzo]).filter(b => b?.im.width).slice(0, 2), oz = pann - 195;
  if (foto) copri(c, im.foto, w, pann); else if (vera) c.drawImage(im.sfondo, 0, oz - 1300); else { velo(c, 0, oz, w, '#1d4f8f', '#cfe2f2'); velo(c, oz, h, w, '#6d7076', '#4c4f55'); }
  /* logo ufficiale, stato, titolo e data */
  const LL = 460, hl = LL * im.logo.height / (im.logo.width || 1), D = x => new Date(x + 'T12:00:00Z'), f = (x, o) => D(x).toLocaleDateString('it-IT', { timeZone: 'UTC', ...o }), yt = top + hl + (st ? 46 : 32), t = titolo(c, g.nome, L, bus.length ? (st ? 330 : 205) : (st ? 460 : 360)), yd = yt + t.px * (.76 + (t.r.length - 1) * .98) + 70;
  const mv = Math.round(yd * .7); velo(c, 0, mv, w, '#050b22cc', '#050b2299'); velo(c, mv, Math.round(yd + 120), w, '#050b2299', '#050b2200');
  if (im.logo.width) c.drawImage(im.logo, X, top, LL, hl);
  c.textAlign = 'right'; if (m.t) { c.font = F(900, 46); const l = c.measureText(m.t).width; c.fillStyle = '#e8352e'; c.fillRect(w - X - l - 44, top + 4, l + 44, 74); c.fillStyle = '#fff'; c.fillText(m.t, w - X - 22, top + 57); } else { c.fillStyle = '#fff'; scrivi(c, 'Prenotazioni aperte', w - X, top + 54, 400, 32, 650, 'expanded'); } c.textAlign = 'left';
  c.fillStyle = '#fff'; c.font = F(900, t.px); if ('letterSpacing' in c) c.letterSpacing = -t.px * .03 + 'px'; t.r.forEach((r, i) => c.fillText(r, X - t.px * .04, yt + t.px * (.76 + i * .98))); if ('letterSpacing' in c) c.letterSpacing = '0px';
  c.save(); c.shadowColor = '#050b22'; c.shadowBlur = 16; c.fillStyle = acc; scrivi(c, g.fine ? `${f(g.data, { day: 'numeric', month: g.data.slice(0, 7) === g.fine.slice(0, 7) ? undefined : 'long' })} - ${f(g.fine, { day: 'numeric', month: 'long', year: 'numeric' })}` : f(g.data, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }), X, yd, L, 54, 800, 'semi-expanded'); c.restore();
  /* il bus vero, con le ruote sulla strada e il posto che resta visibile */
  const due = bus.length > 1, dx = posto?.bus !== 'sx', maxAl = st ? 560 : 420; bus.slice().reverse().forEach((b, i, l) => { const primo = i === l.length - 1, k = primo ? 1 : .8, lar = Math.min((due ? .66 : .78) * w, maxAl * b.w / b.h) * k, al = lar * b.h / b.w, y = pann - (primo ? 26 : 92) - al; busInScena(c, b, dx === primo ? w - lar - 18 : 18, y, lar, notte); });
  if (vera && posto) { c.save(); c.font = F(500, 17, 'normal'); c.fillStyle = '#fff'; c.shadowColor = '#000'; c.shadowBlur = 6; c.globalAlpha = .9; c.textAlign = dx ? 'left' : 'right'; c.fillText(`Foto: ${posto.autore}, CC BY 2.0, adattata`, dx ? 16 : w - 16, pann - 12); c.restore(); }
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
