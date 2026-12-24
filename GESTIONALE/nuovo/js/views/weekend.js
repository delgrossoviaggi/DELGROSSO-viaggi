/* WEEKEND SCOPERTI: i prossimi mesi fine settimana per fine settimana, con i festivi e i ponti,
   e quali hanno già una gita. Su un weekend vuoto: «Ripeti una gita» con la data già scelta. */
import { S, tripName, isOnline } from '../data.js';
import { esc, today, addDays, plural } from '../util.js';
import { ic, sheet } from '../ui.js';
import { repeatSheet, tripForm, tripActions } from '../gestviaggio.js';

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const GG = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
const V = { mesi: 6, solo: true };
const dow = iso => new Date(iso + 'T12:00:00Z').getUTCDay();
const dayN = iso => Number(iso.slice(8, 10));
const mon = iso => MESI[Number(iso.slice(5, 7)) - 1];

/* Pasqua (calendario gregoriano) */
function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mm = Math.floor((h + l - 7 * m + 114) / 31), dd = ((h + l - 7 * m + 114) % 31) + 1;
  return `${y}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`;
}
export function holidays(y) {
  const p = (m, d) => `${y}-${m}-${d}`, e = easter(y);
  return { [p('01', '01')]: 'Capodanno', [p('01', '06')]: 'Epifania', [e]: 'Pasqua', [addDays(e, 1)]: 'Pasquetta', [p('04', '25')]: 'Liberazione', [p('05', '01')]: 'Festa del lavoro',
    [p('06', '02')]: 'Festa della Repubblica', [p('08', '15')]: 'Ferragosto', [p('11', '01')]: 'Ognissanti', [p('12', '08')]: 'Immacolata', [p('12', '25')]: 'Natale', [p('12', '26')]: 'Santo Stefano' };
}
/* i fine settimana (sabato e domenica) e i festivi infrasettimanali con l'eventuale ponte */
export function slots(from, months) {
  const end = addDays(from, Math.round(months * 30.5)), H = { ...holidays(+from.slice(0, 4)), ...holidays(+from.slice(0, 4) + 1) };
  const out = [], seen = new Set();
  for (let d = from; d <= end; d = addDays(d, 1)) {
    const w = dow(d);
    if (w === 6 || (w === 0 && !seen.has(addDays(d, -1)))) {
      const sat = w === 6 ? d : addDays(d, -1), days = [sat, addDays(sat, 1)].filter(x => x >= from);
      days.forEach(x => seen.add(x));
      out.push({ kind: 'we', days, fest: days.filter(x => H[x]).map(x => H[x]) });
    } else if (H[d] && w !== 0 && w !== 6) {
      const ponte = w === 2 ? addDays(d, -1) : w === 4 ? addDays(d, 1) : '';
      out.push({ kind: 'fest', days: [d], fest: [H[d]], ponte });
    }
  }
  return out;
}
const tripsOn = d => S.trips.filter(t => t.data_partenza === d && !t.bis_parent_id);
const label = s => s.kind === 'we'
  ? (s.days.length === 2 ? `Sab ${dayN(s.days[0])}${mon(s.days[0]) !== mon(s.days[1]) ? ' ' + mon(s.days[0]) : ''} e dom ${dayN(s.days[1])} ${mon(s.days[1])}` : `${GG[dow(s.days[0])].replace(/^./, c => c.toUpperCase())} ${dayN(s.days[0])} ${mon(s.days[0])}`)
  : `${GG[dow(s.days[0])].replace(/^./, c => c.toUpperCase())} ${dayN(s.days[0])} ${mon(s.days[0])}`;

export const title = 'Weekend scoperti';
export function render() {
  const t0 = today(), list = slots(t0, V.mesi).map(s => ({ ...s, trips: s.days.flatMap(tripsOn) }));
  const we = list.filter(s => s.kind === 'we'), empty = list.filter(s => !s.trips.length);
  const show = V.solo ? empty : list;
  const months = [];
  for (const s of show) { const k = s.days[0].slice(0, 7); let m = months.find(x => x.k === k); if (!m) months.push(m = { k, items: [] }); m.items.push(s); }
  return `<div class="page weekend">
    <a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>Weekend scoperti</h1><p>Nei prossimi ${V.mesi} mesi: ${plural(we.length, 'fine settimana', 'fine settimana')}, ${we.filter(s => !s.trips.length).length} ancora senza gita, più i festivi e i ponti.</p></div></header>
    <div class="toolbar wk-tools">
      <div class="seg small" role="group" aria-label="Quali"><button class="${V.solo ? 'on' : ''}" aria-pressed="${V.solo}" data-act="wkSolo" data-v="1">Senza gita <small>${empty.length}</small></button><button class="${!V.solo ? 'on' : ''}" aria-pressed="${!V.solo}" data-act="wkSolo" data-v="0">Tutti</button></div>
      <div class="seg small" role="group" aria-label="Quanti mesi">${[3, 6, 12].map(n => `<button class="${V.mesi === n ? 'on' : ''}" aria-pressed="${V.mesi === n}" data-act="wkMesi" data-v="${n}">${n} mesi</button>`).join('')}</div>
    </div>
    ${months.length ? months.map(m => `<section class="card wk-month"><h3>${esc(mon(m.k + '-01').replace(/^./, c => c.toUpperCase()))} ${m.k.slice(0, 4)}</h3><ul class="wk-list">${m.items.map(s => `<li class="${s.trips.length ? 'full' : 'gap'}${s.kind === 'fest' ? ' fest' : ''}">
        <div class="wk-when"><b>${esc(label(s))}</b>${s.fest.length ? `<small class="wk-fest">${esc(s.fest.join(', '))}${s.ponte ? `, ponte ${GG[dow(s.ponte)]} ${dayN(s.ponte)}` : ''}</small>` : ''}</div>
        <div class="wk-what">${s.trips.length ? s.trips.map(t => `<a class="chip ${isOnline(t) ? 'ok' : ''}" href="#/viaggio/${t.id}">${esc(tripName(t))}${s.days.length > 1 ? ' ' + (dow(t.data_partenza) === 6 ? 'sab' : 'dom') : ''}${isOnline(t) ? '' : ', nascosta'}</a>`).join('') : `<span class="wk-none">Nessuna gita</span><button class="btn ghost small" data-act="wkRep" data-d="${s.days.join(',')}">${ic('plus')} Ripeti una gita</button>`}</div>
      </li>`).join('')}</ul></section>`).join('') : `<section class="card"><p>${ic('check')} Tutti i fine settimana dei prossimi ${V.mesi} mesi hanno già una gita.</p></section>`}
  </div>`;
}
/* scelta della gita da ripetere e del giorno */
const P = { days: [], day: '' };
function sources() {
  const seen = new Set(), out = [];
  for (const t of S.trips.filter(t => !t.bis_parent_id).slice().sort((a, b) => b.data_partenza.localeCompare(a.data_partenza))) {
    const k = tripName(t).toLowerCase().replace(/[^a-z]+/g, ' ').trim();
    if (seen.has(k)) continue; seen.add(k); out.push(t);
  }
  return out.slice(0, 12);
}
function pick() {
  sheet(`${P.days.length > 1 ? `<span class="field-l">Giorno</span><div class="chips">${P.days.map(d => `<button class="chip pick ${P.day === d ? 'on' : ''}" aria-pressed="${P.day === d}" data-act="wkDay" data-v="${d}">${esc(GG[dow(d)].replace(/^./, c => c.toUpperCase()) + ' ' + dayN(d) + ' ' + mon(d))}</button>`).join('')}</div>` : ''}
    <span class="field-l">Quale gita ripeti?</span>
    <ul class="wk-src">${sources().map(t => `<li><button data-act="wkSrc" data-id="${t.id}"><b>${esc(tripName(t))}</b><small>ultima ${esc(dayN(t.data_partenza) + ' ' + mon(t.data_partenza))}, ${esc(String(Number(t.prezzo) || 0))} €</small>${ic('next', 'go')}</button></li>`).join('')}</ul>
    <button class="btn ghost" data-act="wkNew">${ic('plus')} È una gita nuova</button>`, { title: 'Ripeti una gita' });
}
export const actions = {
  ...tripActions(() => null),
  wkSolo(el, ctx) { V.solo = el.dataset.v === '1'; ctx.render(); },
  wkMesi(el, ctx) { V.mesi = Number(el.dataset.v); ctx.render(); },
  wkRep(el) { P.days = el.dataset.d.split(','); P.day = P.days.find(d => dow(d) === 0) || P.days[0]; pick(); },
  wkDay(el) { P.day = el.dataset.v; pick(); },
  wkSrc(el) { const t = S.trips.find(x => x.id === el.dataset.id); if (t) repeatSheet(t, P.day); },
  wkNew() { tripForm(''); setTimeout(() => { const d = document.getElementById('tfData'); if (d) d.value = P.day; }, 0); }
};
