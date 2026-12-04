/* LIVREA VIVA: il bus DELGROSSO visto di lato, la meta disegnata a tratto blu, il cielo dell'ora di partenza.
   I finestrini accesi sono i posti venduti: bus tutto acceso = sold out. */
import { esc, num } from './util.js';

/* ora → cielo: alba fino alle 8, giorno fino alle 17, poi sera */
export function skyOf(time) {
  const h = Number(String(time || '').split(':')[0]);
  if (!Number.isFinite(h) || String(time || '') === '') return 'giorno';
  return h < 8 ? 'alba' : h < 17 ? 'giorno' : 'sera';
}
export const skyNow = () => skyOf(new Date().toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' }));

/* profili delle mete, disegnati a tratto come i monumenti sulla fiancata del bus (base y=100) */
const SKY = {
  napoli: `<path d="M0 100 H18 V88 H30 V82 H44 V88 H54 V100"/><path d="M66 100 V86 A11 11 0 0 1 88 86 V100"/><path d="M77 75 V70"/>
    <path d="M110 100 L160 52 L170 58 L178 50 L236 100"/><path d="M168 46 C164 38 172 34 168 26 M176 42 C174 36 180 32 178 26" class="fumo"/>
    <path d="M250 100 V90 H262 V84 H276 V90 H290 V100"/><path d="M306 100 V80 M300 86 Q306 74 314 80 M306 80 Q312 70 320 76"/>`,
  alberobello: [40, 82, 124, 176, 222, 268, 312].map((x, i) => { const h = i % 2 ? 26 : 32; return `<path d="M${x - 15} 100 V${100 - 12} H${x + 15} V100"/><path d="M${x - 17} ${88} L${x} ${88 - h} L${x + 17} ${88}"/><circle cx="${x}" cy="${88 - h - 4}" r="2.4"/>`; }).join(''),
  larino: `<path d="M0 100 Q50 84 96 94"/><path d="M110 100 V58 L140 40 L170 58 V100"/><circle cx="140" cy="66" r="9"/><path d="M134 100 V86 A6 6 0 0 1 146 86 V100"/>
    <path d="M182 100 V36 L190 26 L198 36 V100"/><path d="M186 48 H194 M186 62 H194"/><path d="M212 100 V82 H232 V76 H252 V100"/><path d="M262 100 Q310 82 360 94"/>`,
  roma: `<path d="M60 100 V62 Q150 46 240 62 V100"/>${[78, 104, 130, 156, 182, 208].map(x => `<path d="M${x} 100 V86 A8 8 0 0 1 ${x + 16} 86 V100 M${x} 76 A8 6 0 0 1 ${x + 16} 76"/>`).join('')}`,
  assisi: `<path d="M0 100 Q90 70 180 76 T360 86"/><path d="M120 76 V60 L150 46 L180 60 V76"/><circle cx="150" cy="64" r="6"/><path d="M196 74 V44 H210 V74"/>`,
  generico: `<path d="M0 98 Q70 78 140 90 T280 84 T360 92"/><path d="M96 100 V82 H118 V76 H136 V100"/><path d="M150 100 V54 L158 44 L166 54 V100"/><path d="M180 100 V80 H210 V100"/><path d="M224 100 V86 H246 V100"/>`
};
export function skylineKey(dest) {
  const d = String(dest || '').toLowerCase();
  if (/napol|spacca|vesuv|pompe|sorrent/.test(d)) return 'napoli';
  if (/alberobell|locoroton|trull|valle d.itria/.test(d)) return 'alberobello';
  if (/larino|campobasso|molise/.test(d)) return 'larino';
  if (/roma|vatican/.test(d)) return 'roma';
  if (/assisi|cascia|umbri/.test(d)) return 'assisi';
  return 'generico';
}

/* assi del bus: i GT da 63/64 posti (Irizar FW e GS) hanno tre assi, una ruota davanti e due dietro;
   i GT da 53/54 posti e i bus più piccoli ne hanno due */
export const axlesFor = seats => Number(seats) >= 60 ? 3 : 2;

/* il bus di lato, muso a destra: 11 finestrini, la porta davanti all'asse anteriore */
export function coach({ pax = 0, cap = 0, w = 320, label = true, axles = axlesFor(cap) } = {}) {
  const n = 11, pct = cap ? Math.min(1, pax / cap) : 0;
  const lit = pct >= 1 ? n : pax > 0 ? Math.max(1, Math.round(pct * n)) : 0;
  const wins = Array.from({ length: n }, (_, i) => `<rect class="win${i < lit ? ' on' : ''}" x="${20 + i * 21.5}" y="19" width="17" height="23" rx="3"/>`).join('');
  const wheels = [...(axles === 3 ? [78, 104] : [92]), 240]
    .map(x => `<circle class="wheel" cx="${x}" cy="80" r="10"/><circle class="hub" cx="${x}" cy="80" r="4"/>`).join('');
  return `<svg class="coach" viewBox="0 0 320 96" width="${w}" role="img" aria-label="${pax} posti venduti su ${cap}">
    <path class="body" d="M8 24 Q8 10 24 10 H270 Q298 10 309 32 L314 68 Q315 80 303 80 H16 Q8 80 8 72 Z"/>
    <path class="glass" d="M275 15 Q296 15 304 34 L307 50 H281 Z"/>
    ${wins}
    <rect class="door" x="258" y="46" width="15" height="30" rx="2"/>
    <path class="riccio" d="M120 78 C 166 72, 212 58, 256 30"/>
    ${label ? '<text class="brand" x="22" y="64">DEL GROSSO</text>' : ''}
    ${wheels}
  </svg>`;
}

/* la scena intera: cielo dell'ora, sole o luna, la meta, la strada, il bus */
export function scene({ dest = '', time = '', pax = 0, cap = 0, cls = '', axles } = {}) {
  const sky = skyOf(time), key = skylineKey(dest);
  const astro = sky === 'sera' ? '<circle class="luna" cx="300" cy="30" r="11"/><circle class="luna-ombra" cx="306" cy="26" r="10"/>'
    : sky === 'alba' ? '<circle class="sole" cx="64" cy="98" r="22"/>' : '<circle class="sole" cx="306" cy="28" r="13"/>';
  return `<div class="scene ${sky} ${cls}">
    <svg class="scene-sky" viewBox="0 0 360 150" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      ${astro}
      <g class="skyline" transform="translate(0 22)">${SKY[key]}</g>
      <rect class="road" x="0" y="122" width="360" height="28"/><path class="lane" d="M0 138 H360"/>
    </svg>
    <div class="scene-bus">${coach({ pax, cap, w: 300, axles: axles || axlesFor(cap) })}</div>
  </div>`;
}

/* foto del bus della flotta (prima foto della galleria), ridimensionata da Cloudinary */
export function photoUrl(fleetRow, w = 480, h = 300) {
  const g = fleetRow && Array.isArray(fleetRow.foto_gallery) ? fleetRow.foto_gallery : [];
  const u = String(g[0] || '');
  if (!/^https:\/\/res\.cloudinary\.com\//.test(u)) return '';
  return u.replace('/upload/', `/upload/c_fill,g_auto,w_${w},h_${h},q_auto,f_auto/`);
}
export const photoTag = (url, alt, cls = '') => url ? `<img class="busphoto ${cls}" src="${esc(url)}" alt="${esc(alt)}" loading="lazy" onerror="this.remove()">` : '';
export { num };
