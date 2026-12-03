/* CALCOLATORE DELLA GITA: scrivi i costi, ti dice il prezzo minimo e quanti passeggeri servono per non perderci.
   I costi fissi (bus, autista, pedaggi…) si dividono tra i passeggeri; quelli a persona (ingressi, pranzo) no.
   Si può partire dai costi segnati in una gita già fatta. I numeri restano salvati su questo telefono o computer. */
import { esc, eur, num, r2, dateShort, plural } from './util.js';
import { ic, toast } from './ui.js';
import { H, loadStorico, pastTrips } from './storico.js';

const FISSI = [['gasolio', 'Gasolio'], ['pedaggi', 'Pedaggi'], ['autista', 'Autista'], ['parcheggi', 'Parcheggi e permessi bus'], ['guida', 'Guida'], ['compenso', 'Compenso collaboratore'], ['altro', 'Altre spese']];
const PERS = [['ingressi', 'Ingressi e biglietti'], ['pranzo', 'Pranzo incluso']];
const DEF = { posti: 53, prezzo: 20, min: 40, f: {}, p: {}, from: '' };
const STORE = 'dg-nuovo-calc';
export const C = (() => { try { return { ...DEF, ...JSON.parse(localStorage.getItem(STORE) || '{}') }; } catch { return { ...DEF }; } })();
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(C)); } catch {} };

/* i conti, separati dalla pagina così si provano da soli */
export function calc(c = C) {
  const F = r2(FISSI.reduce((a, [k]) => a + num(c.f[k]), 0)), V = r2(PERS.reduce((a, [k]) => a + num(c.p[k]), 0));
  const posti = Math.max(0, Math.floor(num(c.posti))), prezzo = num(c.prezzo), min = Math.max(0, Math.floor(num(c.min))), margin = r2(prezzo - V);
  const be = margin > 0 ? Math.ceil(F / margin - 1e-9) : Infinity;
  const gain = n => r2(n * margin - F);
  const priceFor = n => n > 0 ? Math.ceil((F / n + V) * 100) / 100 : 0;
  const levels = [...new Set([min, Math.round(posti * 0.75), posti].filter(n => n > 0 && n <= posti))].sort((a, b) => a - b);
  return { F, V, posti, prezzo, min, margin, be, gain, priceFor, levels, tot: r2(F + V * posti) };
}

function result() {
  const r = calc();
  if (!r.posti) return '<p class="muted">Scrivi quanti posti ha il bus.</p>';
  if (!r.F && !r.V) return '<p class="muted">Scrivi almeno un costo: gasolio, autista, pedaggi…</p>';
  const ok = r.be <= r.posti, bePct = ok ? Math.min(100, Math.max(0, r.be / r.posti * 100)) : 100;
  return `<div class="calc-big">
      <div><small>Prezzo minimo con il bus pieno</small><b>${eur(r.priceFor(r.posti))}</b><span>a persona, per ${plural(r.posti, 'posto', 'posti')}</span></div>
      ${r.min ? `<div><small>Prezzo minimo con ${r.min} passeggeri</small><b>${eur(r.priceFor(r.min))}</b><span>il vostro minimo per partire</span></div>` : ''}
      <div class="${ok ? '' : 'bad'}"><small>A ${eur(r.prezzo)} a persona</small><b>${r.margin <= 0 ? 'sempre in perdita' : ok ? plural(r.be, 'passeggero', 'passeggeri') : 'non basta'}</b><span>${r.margin <= 0 ? 'il prezzo non copre nemmeno ingressi e pranzo' : ok ? 'servono per non perderci' : 'nemmeno con il bus pieno si copre la spesa'}</span></div>
    </div>
    <div class="be-bar" aria-hidden="true"><i class="loss" style="--w:${bePct}%"></i><i class="win" style="--w:${100 - bePct}%"></i>${ok ? `<span class="be-mark" style="--x:${bePct}%">${r.be}</span>` : ''}</div>
    <div class="be-legend"><span>0</span><span>${ok ? 'sotto ' + r.be + ' passeggeri ci perdete, sopra ci guadagnate' : 'in perdita fino al bus pieno'}</span><span>${r.posti}</span></div>
    <table class="tbl calc-tbl"><thead><tr><th>Passeggeri</th><th>Incasso</th><th>Costi</th><th>Guadagno</th></tr></thead><tbody>
      ${r.levels.map(n => `<tr><td><b>${n}</b>${n === r.posti ? '<small>bus pieno</small>' : n === r.min ? '<small>il minimo</small>' : ''}</td><td>${eur(n * r.prezzo)}</td><td>${eur(r.F + r.V * n)}</td><td class="${r.gain(n) < 0 ? 'neg' : ''}"><b>${eur(r.gain(n))}</b></td></tr>`).join('')}
    </tbody></table>
    <p class="muted small">Costi fissi ${eur(r.F)}${r.V ? `, più ${eur(r.V)} a persona` : ''}.</p>`;
}

export function calcTab(ctx) {
  if (!H.list && !H.loading && !H.error) loadStorico(ctx);
  const done = pastTrips().filter(x => !x.noSpese || x.comp);
  const field = (grp, k, l) => `<label class="field">${l}<input type="number" inputmode="decimal" min="0" step="0.01" data-input="calc" data-k="${grp}.${k}" value="${esc(C[grp][k] || '')}" placeholder="0"></label>`;
  return `<div class="calc">
    <section class="card calc-in">
      <div class="sec-row"><h3>La gita</h3><button class="btn ghost small" data-act="calcReset">Azzera</button></div>
      <label class="field">Parti da una gita fatta (facoltativo)<select data-input="calcFrom"><option value="">${H.list ? (done.length ? 'Scegli una gita con le spese segnate' : 'Nessuna gita con le spese segnate') : 'Carico le gite fatte…'}</option>${done.map(x => `<option value="${x.id}" ${C.from === x.id ? 'selected' : ''}>${esc(dateShort(x.date))}, ${esc(x.name)} (${x.pax} passeggeri)</option>`).join('')}</select></label>
      <div class="row3"><label class="field">Posti del bus<input type="number" inputmode="numeric" min="1" step="1" data-input="calc" data-k="posti" value="${esc(C.posti)}"></label>
        <label class="field">Prezzo a persona (€)<input type="number" inputmode="decimal" min="0" step="0.5" data-input="calc" data-k="prezzo" value="${esc(C.prezzo)}"></label>
        <label class="field">Minimo per partire<input type="number" inputmode="numeric" min="0" step="1" data-input="calc" data-k="min" value="${esc(C.min)}"></label></div>
      <h4>Costi della gita, in tutto (€)</h4>
      <div class="row2">${FISSI.map(([k, l]) => field('f', k, l)).join('')}</div>
      <h4>Costi a persona (€)</h4>
      <div class="row2">${PERS.map(([k, l]) => field('p', k, l)).join('')}</div>
    </section>
    <section class="card calc-out" aria-live="polite"><h3>Il risultato</h3><div id="calcOut">${result()}</div></section>
  </div>`;
}
const redraw = () => { const o = document.getElementById('calcOut'); if (o) o.innerHTML = result(); };

/* dalla gita fatta: le spese per categoria; ingressi e pranzo divisi per i passeggeri */
function fromTrip(id, ctx) {
  const x = pastTrips().find(t => t.id === id); if (!x) return;
  const c = x.byCat, per = v => x.pax ? r2(v / x.pax) : 0, f = {}, p = {};
  for (const [cat, v] of Object.entries(c)) {
    if (/carbur|gasol/i.test(cat)) f.gasolio = r2((f.gasolio || 0) + v);
    else if (/pedagg/i.test(cat)) f.pedaggi = r2((f.pedaggi || 0) + v);
    else if (/autista/i.test(cat)) f.autista = r2((f.autista || 0) + v);
    else if (/parchegg|ztl|permess/i.test(cat)) f.parcheggi = r2((f.parcheggi || 0) + v);
    else if (/ingress|guid/i.test(cat)) p.ingressi = r2((p.ingressi || 0) + per(v));
    else if (/pranz/i.test(cat)) p.pranzo = r2((p.pranzo || 0) + per(v));
    else if (/compens/i.test(cat)) f.compenso = r2((f.compenso || 0) + v);
    else f.altro = r2((f.altro || 0) + v);
  }
  if (x.comp) f.compenso = r2((f.compenso || 0) + x.comp);
  Object.assign(C, { f, p, posti: x.cap || C.posti, prezzo: x.prezzo || C.prezzo, from: id }); save(); ctx.render();
  toast('Costi copiati da ' + x.name + ': cambiali per la gita nuova');
}
export const calcActions = {
  calcReset(el, ctx) { Object.assign(C, { ...DEF, f: {}, p: {} }); save(); ctx.render(); }
};
export const calcInputs = {
  calc(el) {
    const [a, b] = el.dataset.k.split('.');
    if (b) C[a] = { ...C[a], [b]: el.value }; else C[a] = el.value;
    save(); redraw();
  },
  calcFrom(el, ctx) { if (el.value) fromTrip(el.value, ctx); else { C.from = ''; save(); } }
};
