/* VOLANTINO DEL MESE: tutte le gite del mese in una sola immagine, col solo logo ufficiale. Si disegna qui, senza rete. */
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
