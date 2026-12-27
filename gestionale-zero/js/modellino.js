/* IL MODELLINO: il pullman in 3D disegnato su un canvas, senza librerie. Asse x = lunghezza (0 davanti), y = larghezza, z = altezza.
   La vista è senza prospettiva: così basta ordinare i pezzi dal più lontano al più vicino e il logo si appoggia alla fiancata con una sola trasformazione. */
const LARGO = 5.9, TESTA = 3.1, CODA = .7, mix = (a, b, k) => a + (b - a) * k;
const rgb = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), tinta = (c, k, a = 1) => `rgba(${c.map(v => Math.round(k <= 1 ? v * k : mix(v, 255, k - 1))).join()},${a})`;
const CORPO = { rossa: '#c5401f', bianca: '#f6f8fc', grigia: '#8b9199' }, FASCIA = { rossa: '#f08a2c', bianca: '#1546b0', grigia: '#e58ab0' };
const tondo = (x0, y0, x1, y1, r, k = 6) => { const p = []; [[x1 - r, y1 - r, 0], [x0 + r, y1 - r, 1], [x0 + r, y0 + r, 2], [x1 - r, y0 + r, 3]].forEach(([cx, cy, q]) => { for (let i = 0; i <= k; i++) { const a = (q + i / k) * Math.PI / 2; p.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]); } }); return p; };
const quadro = (x0, y0, x1, y1) => [[x1, y1], [x0, y1], [x0, y0], [x1, y0]];

export function modellino(tela, { logo, tocca, gira }) {
  const g = tela.getContext('2d'), calmo = matchMedia('(prefers-reduced-motion:reduce)').matches;
  let bus = [], yaw = 0, pit = .8, vy = 0, W = 1, H = 1, S = 1, ox = 0, oy = 0, raf = 0, scelto = null, tetto = 1, entra = 1, vivo = true, cy, sy, cp, sp;
  const pr = (x, y, z) => { const X = x * cy - y * sy, Y = x * sy + y * cy; return [ox + X * S, oy + (Y * sp - z * cp) * S]; };
  const prof = (x, y, z = 0) => (x * sy + y * cy) * cp + z * sp;
  const forma = (ps, fill, linea) => { g.beginPath(); ps.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } if (linea) { g.strokeStyle = linea; g.stroke(); } };
  /* luce da davanti a sinistra; il giro dei punti è sempre antiorario, quindi la normale esce verso l'esterno */
  const lati = (base, z0, z1, col, a = 1, quali = 1) => base.forEach((p, i) => { const q = base[(i + 1) % base.length], nx = q[1] - p[1], ny = p[0] - q[0], l = Math.hypot(nx, ny); if (l < 1e-6) return; const Y = (nx * sy + ny * cy) / l; if (Y * quali <= 0) return; const X = (nx * cy - ny * sy) / l;
    const f = tinta(col, .78 + .16 * Math.abs(Y) - .15 * X, a); g.lineWidth = .7; forma([pr(p[0], p[1], z0), pr(q[0], q[1], z0), pr(q[0], q[1], z1), pr(p[0], p[1], z1)], f, a === 1 ? f : null); });
  const sopra = (base, z, col, k = 1, a = 1) => forma(base.map(p => pr(p[0], p[1], z)), tinta(col, k, a));
  const scatola = (b, z0, z1, col, a) => { lati(b, z0, z1, col, a); sopra(b, z1, col, 1.12, a); };

  function monta(lista) {
    const n = lista.length; bus = lista.map((b, i) => { const L = TESTA + b.file.length + CODA, oy = (i - (n - 1) / 2) * (LARGO + 1.5), x0 = -L / 2, posti = [];
      b.file.forEach((f, r) => f.forEach((v, c) => { if (Number.isInteger(v)) posti.push({ n: v, bus: b.id, x: x0 + TESTA + r, y: oy + (c - 2) * 1.04, h: 0, th: 0, col: [255, 255, 255], tcol: [255, 255, 255], a: 1, ta: 1, rit: r * 22 }); }));
      return { ...b, L, oy, x0, x1: x0 + L, posti, corpo: tondo(x0, oy - LARGO / 2, x0 + L, oy + LARGO / 2, 1), dentro: tondo(x0 + .16, oy - LARGO / 2 + .16, x0 + L - .16, oy + LARGO / 2 - .16, .86) }; });
    scelto = null; entra = calmo ? 0 : 1; tetto = calmo ? 0 : 1; { yaw = W > 700 ? .42 : 1.02; pit = W > 700 ? .82 : .86; vy = 0; } avvia();
  }
  /* stile(posto) → { col, su, a }: colore, quanto si alza, trasparenza */
  function vesti(fn, subito) { bus.forEach(b => b.posti.forEach(p => { const s = fn(p); p.tcol = rgb(s.col); p.th = s.su; p.ta = s.a ?? 1; p.via = performance.now() + (calmo || subito ? 0 : p.rit); if (calmo) { p.h = p.th; p.col = [...p.tcol]; p.a = p.ta; } })); avvia(); }

  function disegna() {
    cy = Math.cos(yaw); sy = Math.sin(yaw); cp = Math.cos(pit); sp = Math.sin(pit); ox = oy = 0; S = 1; let a = 1e9, b = -1e9, c = 1e9, d = -1e9;
    for (const k of bus) for (const x of [k.x0, k.x1]) for (const y of [k.oy - LARGO / 2, k.oy + LARGO / 2]) for (const z of [-1.9, 2.4]) { const p = pr(x, y, z); a = Math.min(a, p[0]); b = Math.max(b, p[0]); c = Math.min(c, p[1]); d = Math.max(d, p[1]); }
    S = Math.min((W - 30) / (b - a), (H - 24) / (d - c)); const corsa = entra * entra * 26; ox = W / 2 - (a + b) / 2 * S + cy * corsa * S; oy = H / 2 - (c + d) / 2 * S + sy * sp * corsa * S;
    g.clearRect(0, 0, W, H); g.lineJoin = 'round'; for (const k of [...bus].sort((m, n) => prof(0, m.oy) - prof(0, n.oy))) pullman(k);
  }
  function pullman(b) {
    const col = rgb(CORPO[b.livrea]), fa = rgb(FASCIA[b.livrea]), Y0 = b.oy - LARGO / 2, Y1 = b.oy + LARGO / 2, vicino = cy > 0 ? Y1 : Y0;
    for (let i = 5; i > 0; i--) sopra(tondo(b.x0 - i * .16, Y0 - i * .16, b.x1 + i * .16, Y1 + i * .16, 1.2), -1.95, [10, 20, 40], 1, .055);
    lati(b.corpo, -1.5, .1, col);
    /* fianco visibile: ruote, fascia, logo */
    for (const x of b.assi === 2 ? [b.x0 + 3.1, b.x1 - 4.2] : [b.x0 + 3.1, b.x1 - 5.1, b.x1 - 3.7]) for (const [r, f] of [[.82, tinta([24, 26, 30], 1)], [.42, tinta([205, 210, 216], 1)]]) forma(Array.from({ length: 28 }, (_, i) => { const t = i / 14 * Math.PI; return pr(x + Math.cos(t) * r, vicino, -1.16 + Math.sin(t) * r); }), f);
    if (Math.abs(cy) > .12) { const da = b.x0 + 4.5, al = b.x1 - 6.5, lu = Math.min(al - da, 6.6), alt = lu * logo.height / logo.width, m = (da + al) / 2, x = cy > 0 ? m - lu / 2 : m + lu / 2, v = cy > 0 ? 1 : -1;
      if (b.livrea === 'bianca') forma([[m - lu / 2 - .5, -1.42], [m + lu / 2 + .5, -1.42], [m + lu / 2 + .5, .06], [m - lu / 2 - .5, .06]].map(p => pr(p[0], vicino, p[1])), tinta(fa, .95));
      if (logo.width) { const o = pr(x, vicino, -.68 + alt / 2), u = pr(x + v * lu, vicino, -.68 + alt / 2), w = pr(x, vicino, -.68 - alt / 2); g.save(); g.transform((u[0] - o[0]) / logo.width, (u[1] - o[1]) / logo.width, (w[0] - o[0]) / logo.height, (w[1] - o[1]) / logo.height, o[0], o[1]); g.drawImage(logo, 0, 0); g.restore(); } }
    sopra(b.corpo, .1, col, .96); sopra(b.dentro, .1, [66, 72, 82]); sopra(quadro(b.x0 + 2.4, b.oy - .42, b.x1 - 1.4, b.oy + .42), .1, [88, 95, 107]);
    lati(b.corpo, .1, .85, col, 1, -1); lati(b.corpo, .85, 1.9, [150, 180, 205], .28, -1);
    /* posto guida, poi i sedili dal più lontano */
    const pezzi = [{ x: b.x0 + 1.75, y: b.oy - 1.6, g: 1 }, { x: b.x0 + .75, y: b.oy, c: 1 }, ...b.posti].sort((m, n) => prof(m.x, m.y) - prof(n.x, n.y));
    for (const p of pezzi) {
      if (p.c) { scatola(quadro(p.x - .3, p.y - 2.3, p.x + .3, p.y + 2.3), .1, .75, [38, 42, 50]); continue; }
      const h = .1 + (p.h || 0), co = p.g ? [30, 33, 39] : p.col, al = p.g ? 1 : p.a, k = p === scelto ? .06 : 0;
      if (h > .3) lati(quadro(p.x - .3, p.y - .3, p.x + .3, p.y + .3), .1, h, co, al * .35);
      const seduta = () => scatola(quadro(p.x - .4 - k, p.y - .44 - k, p.x + .3, p.y + .44 + k), h, h + .42, co, al), schiena = () => scatola(quadro(p.x + .22, p.y - .44 - k, p.x + .42 + k, p.y + .44 + k), h, h + 1.12 + k, co, al);
      if (sy > 0) { seduta(); schiena(); } else { schiena(); seduta(); }
      if (!p.g) p.sch = pr(p.x, p.y, h + .75);
    }
    lati(b.corpo, .1, .55, col, .95); lati(b.corpo, .55, 1.9, [190, 214, 235], .13); g.lineWidth = Math.max(1.5, S * .1); forma(b.corpo.map(p => pr(p[0], p[1], 1.9)), null, tinta(col, .92, .9));
    if (tetto > .01) { const z = 1.9 + (1 - tetto) * 5, al = Math.min(1, tetto * 1.3); lati(b.corpo, z, z + .45, col, al); sopra(b.corpo, z + .45, col, 1.06, al); if (tetto > .97) { lati(b.corpo, .55, 1.9, [28, 36, 46], .94); } sopra(quadro(b.x0 + 4, b.oy - 1.2, b.x0 + 7.4, b.oy + 1.2), z + .46, col, .86, al); sopra(quadro(b.x1 - 6, b.oy - 1, b.x1 - 3.6, b.oy + 1), z + .46, fa, 1, al); }
  }
  function passo(t) {
    raf = 0; if (!vivo || !tela.isConnected) return; let ancora = false;
    if (entra > .001) { entra *= .9; ancora = true; } else entra = 0;
    if (entra < .02 && tetto > 0) { tetto = Math.max(0, tetto - .028); ancora = true; }
    if (!dito && Math.abs(vy) > .0004) { yaw += vy; vy *= .94; ancora = true; gira?.(); }
    if (tetto < .75) bus.forEach(b => b.posti.forEach(p => { if (t < (p.via || 0)) { ancora = true; return; } const d = p.th - p.h; if (Math.abs(d) > .004 || Math.abs(p.ta - p.a) > .01 || Math.abs(p.tcol[0] - p.col[0]) + Math.abs(p.tcol[1] - p.col[1]) + Math.abs(p.tcol[2] - p.col[2]) > 2) { p.h += d * .16; p.a = mix(p.a, p.ta, .16); p.col = p.col.map((v, i) => mix(v, p.tcol[i], .2)); ancora = true; } else { p.h = p.th; p.a = p.ta; p.col = [...p.tcol]; } })); 
    disegna(); if (scelto) tocca(scelto, scelto.sch); if (ancora || dito) avvia();
  }
  function avvia() { if (!raf && vivo) raf = requestAnimationFrame(passo); }
  let dito = null;
  tela.onpointerdown = e => { dito = { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY }; vy = 0; tela.setPointerCapture(e.pointerId); avvia(); };
  tela.onpointermove = e => { if (!dito) return; const dx = e.clientX - dito.x, dy = e.clientY - dito.y; dito.x = e.clientX; dito.y = e.clientY; if (Math.hypot(e.clientX - dito.x0, e.clientY - dito.y0) > 7) dito.mosso = true; if (dito.mosso) { vy = -dx * .008; yaw += vy; pit = Math.max(.42, Math.min(1.35, pit + dy * .005)); } };
  tela.onpointercancel = () => { dito = null; };
  tela.onpointerup = e => { const d = dito; dito = null; if (!d) return; avvia(); if (d.mosso) return; vy = 0; const r = tela.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; let m = null, md = Math.max(22, S * .9); bus.forEach(b => b.posti.forEach(p => { const q = Math.hypot(p.sch[0] - x, p.sch[1] - y); if (q < md) { md = q; m = p; } })); scelto = m; if (!m) tocca(null); };
  const misura = new ResizeObserver(() => { const r = tela.getBoundingClientRect(), k = Math.min(2, devicePixelRatio || 1); if (!r.width) return; W = r.width; H = r.height; tela.width = W * k; tela.height = H * k; g.setTransform(k, 0, 0, k, 0, 0); if (bus.length) { disegna(); avvia(); } }); misura.observe(tela);
  { const r = tela.getBoundingClientRect(); W = r.width; H = r.height; }
  logo.addEventListener('load', avvia);
  return { monta, vesti, ruota: d => { vy = d * .06; avvia(); }, libera: () => { scelto = null; tocca(null); avvia(); }, chiudi: () => { vivo = false; misura.disconnect(); cancelAnimationFrame(raf); }, posto: n => bus[0].posti.find(p => p.n === n)?.sch };
}
