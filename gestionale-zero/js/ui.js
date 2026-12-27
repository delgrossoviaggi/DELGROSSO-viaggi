/* MOVIMENTO E FINESTRE. Niente dati qui: solo come le cose compaiono, cambiano e si trascinano. */
export const $ = q => document.querySelector(q);
const calmo = matchMedia('(prefers-reduced-motion: reduce)');

/* aggiorna la pagina toccando solo quello che è cambiato: così colori, barre e numeri si animano e la pagina non salta */
function attributi(a, b) {
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && name !== 'open') a.removeAttribute(name);
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.type === 'checkbox' || a.type === 'radio') a.checked = b.hasAttribute('checked');
}
function pezza(a, b) {
  if (a.nodeType !== 1) { if (a.data !== b.data) a.data = b.data; return; }
  const da = a.dataset.n, na = b.dataset.n; attributi(a, b); if (a === document.activeElement && a.tagName === 'INPUT' && a.type !== 'checkbox') return;
  const chiavi = new Map([...a.children].filter(x => x.dataset.key).map(x => [x.dataset.key, x])); let cur = a.firstChild;
  for (const n of [...b.childNodes]) {
    const k = n.nodeType === 1 && n.dataset.key;
    const m = k ? chiavi.get(k) : cur && cur.nodeName === n.nodeName && !(cur.nodeType === 1 && cur.dataset.key) ? cur : null;
    if (m) { if (m === cur) cur = cur.nextSibling; else a.insertBefore(m, cur); pezza(m, n); } else a.insertBefore(n, cur);
  }
  while (cur) { const x = cur.nextSibling; cur.remove(); cur = x; }
  if (na !== undefined && da !== undefined && da !== na) conta(a, +da, +na);
}
export const euro = c => (c / 100).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', useGrouping: 'always', minimumFractionDigits: c % 100 ? 2 : 0 });
function conta(el, da, a) {
  if (calmo.matches) return; const f = el.dataset.f === 'eur' ? x => euro(a % 100 || da % 100 ? Math.round(x) : Math.round(x / 100) * 100) : x => String(Math.round(x)), t0 = performance.now(), giro = el.giro = {};
  const passo = t => { if (el.giro !== giro) return; const p = Math.min(1, (t - t0) / 550), e = 1 - (1 - p) ** 3; el.textContent = f(da + (a - da) * e); if (p < 1) requestAnimationFrame(passo); }; requestAnimationFrame(passo);
}
export function aggiorna(el, html) { const n = el.cloneNode(false); n.innerHTML = html; pezza(el, n); }
/* cambio pagina: la foto del bus vola dalla scheda alla testata, dove il browser lo permette */
export function cambiaPagina(fn, verso) {
  document.documentElement.dataset.verso = verso; if (!document.startViewTransition || calmo.matches) return fn();
  const t = document.startViewTransition(fn); t.ready.catch(() => {}); t.finished.catch(() => {});
}

/* finestra dal basso: si chiude trascinandola giù, toccando fuori o con Esc */
const d = $('#foglio');
export function apriFoglio(html) {
  const era = d.open && !d.classList.contains('via'); d.classList.remove('via'); d.style.transform = '';
  d.innerHTML = `<div class="presa" tabindex="-1" autofocus><i></i></div><div class="dentro ${era ? 'cambio' : ''}">${html}</div>`; if (!d.open) d.showModal(); d.scrollTop = 0;
}
export function chiudiFoglio() {
  if (!d.open || d.classList.contains('via')) return; d.classList.add('via'); d.style.transform = '';
  setTimeout(() => { if (d.classList.contains('via')) { d.close(); d.classList.remove('via'); } }, calmo.matches ? 0 : 230);
}
d.addEventListener('cancel', e => { e.preventDefault(); chiudiFoglio(); });
d.addEventListener('click', e => { if (e.target === d) chiudiFoglio(); });
let y0 = null, dy = 0;
d.addEventListener('pointerdown', e => { if (!e.target.closest('.presa')) return; y0 = e.clientY; dy = 0; d.setPointerCapture(e.pointerId); d.style.transition = 'none'; });
d.addEventListener('pointermove', e => { if (y0 === null) return; dy = Math.max(0, e.clientY - y0); d.style.transform = `translateY(${dy}px)`; });
const lascia = () => { if (y0 === null) return; y0 = null; d.style.transition = ''; if (dy > 90) chiudiFoglio(); else d.style.transform = ''; };
d.addEventListener('pointerup', lascia); d.addEventListener('pointercancel', lascia);

let timer;
export function avvisa(t, male) { const a = $('#avviso'); a.textContent = t; a.className = male ? 'su male' : 'su'; clearTimeout(timer); timer = setTimeout(() => a.className = '', 2300); }

/* grafici: il dito o il mouse sceglie il giorno e la riga sopra dice il valore */
function leggi(e) {
  const g = e.target.closest?.('[data-serie]'); if (!g) return; const v = JSON.parse(g.dataset.serie), r = g.getBoundingClientRect(), n = v.length;
  const linea = g.classList.contains('curva'), x = (e.clientX - r.left) / r.width, i = Math.max(0, Math.min(n - 1, linea ? Math.round(x * (n - 1)) : Math.floor(x * n)));
  g.parentElement.querySelector('.lettura').textContent = v[i][0]; g.style.setProperty('--x', (linea ? n < 2 ? 100 : i / (n - 1) * 100 : 0) + '%'); g.style.setProperty('--y', v[i][1] + '%'); g.classList.add('letto');
  g.querySelectorAll('i').forEach((b, k) => b.classList.toggle('on', k === i));
}
document.addEventListener('pointermove', leggi); document.addEventListener('pointerdown', leggi);
