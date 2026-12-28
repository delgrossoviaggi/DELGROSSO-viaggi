/* COSE CHE SI MUOVONO: cartoline con le foto vere dei posti, tabellone delle partenze a palette, traguardo del mese, coriandoli. */
import * as R from './regole.js';
import * as M from './gestione.js';
import { sfondoDi } from './sfondi.js';
const fermo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const fotoPosto = g => { const f = sfondoDi(g, M.tema(g.nome)); return { grande: `sfondi/${f.id}.webp`, mini: `sfondi/mini-${f.id}.webp`, autore: f.autore, preciso: f.preciso }; };

/* ---------- tabellone ---------- */
/* solo quello che può leggere chiunque entri in ufficio: niente nomi e niente soldi */
export function righeTabellone(s, oggi, quante = 8) {
  return s.gite.filter(g => !g.annullata && !g.chiusa && g.data >= oggi).sort((a, b) => a.data.localeCompare(b.data)).slice(0, quante).map(g => {
    const liberi = g.bus.reduce((t, b) => t + R.postiLiberi(s, g.id, b.id).length, 0), giorni = R.giorniTra(oggi, g.data);
    return { id: g.id, nome: g.nome, data: g.data, ora: g.fermate.map(f => f.ora).filter(Boolean).sort()[0] || '', liberi, stato: !liberi ? 'COMPLETO' : giorni === 0 ? 'SI PARTE' : liberi <= 10 ? 'ULTIMI POSTI' : 'APERTO' };
  });
}
const maiuscolo = t => t.toUpperCase().replace(/[’‘]/g, "'");
/* il nome accorciato a parole intere, così sul tabellone non resta mai una parola a metà */
export function corto(nome, n) { let t = maiuscolo(nome); if (t.length <= n) return t; t = t.split(/,| E | SULLA | SUL /)[0].trim(); while (t.length > n && t.includes(' ')) t = t.slice(0, t.lastIndexOf(' ')); return t.replace(/ (DI|DEL|DELLA|A|AL|IN|LA|IL)$/, '').slice(0, n); }
export const palette = (t, n) => `<span class="pal" aria-hidden="true">${maiuscolo(String(t)).padEnd(n).slice(0, n).split('').map(c => `<i data-c="${c === '"' ? '&quot;' : c === '&' ? '&amp;' : c}"></i>`).join('')}</span>`;
const LETTERE = 'ABCDEFGHILMNOPRSTUVZ0123456789';
/* ogni paletta gira qualche volta e si ferma sulla sua lettera; la lettera giusta c'è comunque anche senza movimento */
export function gira(dove) {
  const P = [...dove.querySelectorAll('.pal i')]; if (fermo()) return P.forEach(i => { i.textContent = i.dataset.c; });
  const giri = P.map((_, k) => 4 + k % 14 + Math.floor(Math.random() * 5)); let n = 0;
  const t = setInterval(() => { let vive = 0; P.forEach((i, k) => { if (n > giri[k]) return; vive++; i.textContent = n === giri[k] || i.dataset.c === ' ' ? i.dataset.c : LETTERE[(k * 7 + n * 5) % LETTERE.length]; i.classList.toggle('su', n % 2 === 0 && n < giri[k]); }); n++; if (!vive || !dove.isConnected) clearInterval(t); }, 55);
}

/* ---------- traguardo del mese ---------- */
/* se non è scelto a mano, il traguardo è battere il mese migliore degli ultimi sei */
export function traguardo(s, oggi) {
  const v = M.mesi(s, oggi.slice(0, 7), 7), ora = v.at(-1), prima = v.slice(0, -1), meglio = prima.reduce((a, x) => x.utile > a.utile ? x : a, prima[0]), scelto = s.imp?.traguardo || 0, meta = scelto || Math.max(0, meglio.utile);
  return { fatto: ora.utile, meta, scelto: !!scelto, mese: meglio.mese, quota: meta ? Math.max(0, ora.utile / meta) : 0, manca: Math.max(0, meta - ora.utile) };
}
export const scegliTraguardo = (s, d, ctx) => R.esegui(s, ctx, '', n => { if (!Number.isInteger(d.cent) || d.cent < 0) throw new Error('Scrivi un importo.'); n.imp ||= {}; if (d.cent) n.imp.traguardo = d.cent; else delete n.imp.traguardo; return d.cent ? 'Nuovo traguardo del mese' : 'Traguardo del mese: battere il mese migliore'; });
export const anello = q => { const r = 52, c = 2 * Math.PI * r; return `<svg class="anello" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="${r}"/><circle class="pieno" cx="60" cy="60" r="${r}" style="--c:${c.toFixed(1)};--d:${(c * (1 - Math.min(1, q))).toFixed(1)}"/></svg>`; };

/* ---------- festa ---------- */
/* che cosa è appena successo di bello: un bus che si riempie o una gita che arriva al minimo */
export function daFesteggiare(era, ora) {
  for (const g of ora.gite) { const p = era.gite.find(x => x.id === g.id); if (!p || g.annullata || g.chiusa) continue; const c = (s, x) => R.contoGita(s, x.id).persone, a = c(era, p), b = c(ora, g); if (b <= a) continue; const cap = R.capienza(ora, g); if (cap && b >= cap) return `${g.nome}: tutto pieno!`; if (g.minimo && a < g.minimo && b >= g.minimo) return `${g.nome}: minimo raggiunto, si parte!`; }
  return '';
}
export function festa(testo) {
  const box = document.createElement('div'); box.className = 'festa'; box.setAttribute('role', 'status'); box.textContent = testo; (document.querySelector('dialog[open]') || document.body).append(box); setTimeout(() => box.remove(), 3600); if (fermo()) return;
  const c = document.createElement('canvas'), k = Math.min(2, devicePixelRatio || 1), W = innerWidth, H = innerHeight; c.className = 'coriandoli'; c.width = W * k; c.height = H * k; box.before(c); const x = c.getContext('2d'); x.scale(k, k);
  const col = ['#ff6b35', '#ffd23f', '#3fd0a0', '#ffffff', '#6aa8ff'], P = Array.from({ length: 110 }, (_, i) => ({ x: W / 2 + (Math.random() - .5) * 120, y: H * .42, vx: (Math.random() - .5) * 15, vy: -6 - Math.random() * 11, a: Math.random() * 6, g: (Math.random() - .5) * .4, c: col[i % 5], l: 6 + Math.random() * 6 })), da = performance.now();
  const passo = o => { const t = o - da; x.clearRect(0, 0, W, H); if (t > 2600 || !c.isConnected) return c.remove(); x.globalAlpha = Math.min(1, (2600 - t) / 700); for (const p of P) { p.vy += .36; p.vx *= .985; p.x += p.vx; p.y += p.vy; p.a += p.g; x.save(); x.translate(p.x, p.y); x.rotate(p.a); x.fillStyle = p.c; x.fillRect(-p.l / 2, -p.l / 4, p.l, p.l / 2); x.restore(); } requestAnimationFrame(passo); }; requestAnimationFrame(passo);
}
