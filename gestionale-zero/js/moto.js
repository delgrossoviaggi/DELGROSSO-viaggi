/* ASPETTO E MOVIMENTO: tema chiaro o scuro, segno che scorre nella barra, numeri che salgono, finestre che si chiudono trascinando in giù. */
const CHIAVE = 'dg-zero-tema', H = document.documentElement, media = matchMedia('(prefers-color-scheme: light)'), fermo = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
export const tema = () => { try { return localStorage.getItem(CHIAVE) || 'scuro'; } catch { return 'scuro'; } };
const applica = () => { const t = tema(); H.dataset.tema = t === 'auto' ? media.matches ? 'chiaro' : 'scuro' : t; };
export function cambiaTema(t) { try { localStorage.setItem(CHIAVE, t); } catch {} applica(); }
applica(); media.addEventListener('change', applica);
export const scelteTema = () => `<div class="temi">${[['scuro', 'Scuro'], ['chiaro', 'Chiaro'], ['auto', 'Automatico']].map(([k, t]) => `<button type="button" data-az="tema" data-id="${k}" class="${k}" aria-pressed="${tema() === k}"><i></i>${t}</button>`).join('')}</div>`;
/* il segno sotto la voce scelta della barra in basso */
export function segnaMenu() { const m = document.querySelector('.menu'), b = [...m.querySelectorAll('[aria-current]')].find(x => x.offsetParent); m.style.setProperty('--mw', b ? b.offsetWidth + 'px' : '0px'); if (b) m.style.setProperty('--mx', b.offsetLeft + 'px'); }
addEventListener('resize', segnaMenu);
/* i numeri grandi salgono fino al loro valore; alla fine il testo torna esattamente quello di partenza */
export function sali(dove) {
  if (fermo()) return; for (const el of dove.querySelectorAll('.grande b,.utile b,.kpi b')) { const t = el.textContent, m = t.match(/\d[\d.]*(,\d+)?/); if (!m || el.children.length) continue; const n = parseFloat(m[0].replace(/\./g, '').replace(',', '.')), dec = m[1] ? m[1].length - 1 : 0; if (!n) continue; const i = performance.now(); el.setAttribute('aria-label', t);
    const passo = o => { if (!el.isConnected) return; const k = Math.min(1, (o - i) / 650), v = n * (1 - (1 - k) ** 4); if (k < 1) { el.textContent = t.replace(m[0], v.toLocaleString('it-IT', { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: 'always' })); requestAnimationFrame(passo); } else { el.textContent = t; el.removeAttribute('aria-label'); } }; requestAnimationFrame(passo); }
}
/* finestra dal basso: si prende dalla parte alta e si trascina giù; se il gesto è corto torna al suo posto */
export function trascinabile(D) {
  let y0 = null, d = 0; const via = () => { D.style.transform = ''; D.classList.remove('molla'); };
  D.addEventListener('touchstart', e => { const y = e.touches[0].clientY - D.getBoundingClientRect().top; if (innerWidth >= 900 || y > 46 || D.scrollTop > 0) return; y0 = e.touches[0].clientY; d = 0; D.classList.remove('molla'); }, { passive: true });
  D.addEventListener('touchmove', e => { if (y0 === null) return; d = Math.max(0, e.touches[0].clientY - y0); e.preventDefault(); D.style.transform = `translateY(${d}px)`; }, { passive: false });
  const fine = () => { if (y0 === null) return; y0 = null; if (d < 6) return via(); D.classList.add('molla'); if (d > 110) { D.style.transform = 'translateY(100%)'; setTimeout(() => { D.close(); via(); }, fermo() ? 0 : 220); } else { D.style.transform = 'none'; setTimeout(via, 300); } };
  D.addEventListener('touchend', fine); D.addEventListener('touchcancel', fine);
}
