/* MAPPA DEL GIORNO DELLA GITA: le fermate sulla mappa, con orario, punto d'incontro e quante persone salgono.
   Mappa OpenStreetMap (Leaflet); le fermate si cercano per nome una volta sola e restano salvate sul telefono.
   C'è anche il percorso da aprire in Google Maps. */
import { busGroup, bookingsOf, stopsOf, stopIndex, tripName } from './data.js';
import { destOf } from './components.js';
import { esc, num, hhmm, plural, titleCase } from './util.js';
import { ic, sheet, toast } from './ui.js';

let leaflet = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (leaflet) return leaflet;
  leaflet = new Promise((ok, ko) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css'; document.head.appendChild(css);
    const s = document.createElement('script'); s.src = 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js';
    s.onload = () => ok(window.L); s.onerror = () => { leaflet = null; ko(new Error('Mappa non disponibile: controlla la connessione.')); };
    document.head.appendChild(s);
  });
  return leaflet;
}
/* I paesi delle nostre gite: così la mappa funziona sempre, anche se il servizio di ricerca dei luoghi non risponde. */
const PLACES = {
  'san severo': [41.6894, 15.3797], 'apricena': [41.7864, 15.4436], 'san nicandro garganico': [41.8378, 15.5672], 'lesina': [41.8628, 15.354], 'poggio imperiale': [41.825, 15.3667],
  'lesina poggio imperiale': [41.8445, 15.36], 'foggia': [41.4622, 15.5446], 'termoli': [42.0003, 14.995], 'san marco in lamis': [41.7117, 15.6383], 'san giovanni rotondo': [41.7064, 15.7275],
  'torremaggiore': [41.6886, 15.2936], 'lucera': [41.5058, 15.3353], 'manfredonia': [41.6306, 15.9178], 'monte sant angelo': [41.7072, 15.9617], 'vieste': [41.8817, 16.1767],
  'peschici': [41.9447, 16.0156], 'rodi garganico': [41.9283, 15.8842], 'chieuti': [41.8453, 15.1672], 'serracapriola': [41.8086, 15.1611], 'cerignola': [41.2656, 15.8936],
  'napoli': [40.8518, 14.2681], 'spaccanapoli': [40.8485, 14.2559], 'larino': [41.8022, 14.9108], 'alberobello': [40.7847, 17.2381], 'locorotondo': [40.7547, 17.3264],
  'martina franca': [40.7056, 17.3369], 'cisternino': [40.7419, 17.425], 'ostuni': [40.729, 17.577], 'polignano a mare': [40.995, 17.2186], 'castellana grotte': [40.8869, 17.1661],
  'bari': [41.1171, 16.8719], 'barletta': [41.3197, 16.2836], 'trani': [41.2777, 16.417], 'matera': [40.6664, 16.6043], 'lecce': [40.3515, 18.175], 'taranto': [40.4644, 17.247],
  'assisi': [43.0707, 12.6196], 'cascia': [42.7181, 13.0136], 'roccaporena': [42.7203, 12.9614], 'san marino': [43.9356, 12.4473], 'gradara': [43.9406, 12.7708],
  'roma': [41.9028, 12.4964], 'pompei': [40.7462, 14.4989], 'pietrelcina': [41.1997, 14.8436], 'campobasso': [41.5603, 14.6627], 'pescara': [42.4618, 14.2161],
  'caserta': [41.0742, 14.3328], 'salerno': [40.6824, 14.7681], 'amalfi': [40.634, 14.6027], 'positano': [40.6281, 14.485], 'ravello': [40.6492, 14.6117], 'sorrento': [40.6263, 14.3758],
  'benevento': [41.1298, 14.7826], 'avellino': [40.9146, 14.7906], 'montevergine': [40.9361, 14.7275], 'paestum': [40.4199, 15.005], 'loreto': [43.4407, 13.61],
  'lanciano': [42.2306, 14.3889], 'vasto': [42.1121, 14.708], 'roccaraso': [41.8475, 14.0786], 'sulmona': [42.0478, 13.9264], 'scanno': [41.9036, 13.8806], 'agnone': [41.8106, 14.3767],
  'l aquila': [42.3498, 13.3995], 'montecassino': [41.4903, 13.8139], 'gaeta': [41.2136, 13.5703], 'rimini': [44.0678, 12.5695], 'gubbio': [43.3519, 12.5772], 'perugia': [43.1107, 12.3908],
  'orvieto': [42.7183, 12.1107], 'greccio': [42.5228, 12.7642], 'firenze': [43.7696, 11.2558], 'siena': [43.3188, 11.3308], 'pisa': [43.7228, 10.4017], 'bologna': [44.4949, 11.3426],
  'verona': [45.4384, 10.9916], 'venezia': [45.4408, 12.3155]
};
const fold = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\bg\.?\s*co\b/g, 'garganico').replace(/\([^)]*\)/g, ' ').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
function lev(a, b) {
  const d = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { let prev = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = t; } }
  return d[b.length];
}
const KEYS = Object.keys(PLACES).sort((a, b) => b.length - a.length);
function known(name) {
  const k = fold(name); if (!k) return null;
  if (PLACES[k]) return PLACES[k];
  for (const key of KEYS) if (k.length > 4 && lev(k, key) <= (key.length > 10 ? 2 : 1)) return PLACES[key]; /* «Locorotonrdo», «San Giovani Rotondo» */
  for (const key of KEYS) if (k.startsWith(key + ' ')) return PLACES[key]; /* «San Severo stazione FS» */
  const parts = String(name).split(/\s*(?:&|\||,|\s-\s|\s-|-\s|\se\s)\s*/i).filter(Boolean);
  if (parts.length > 1) for (const p of parts) { const v = known(p); if (v) return v; }
  return null;
}
export const placesOf = s => String(s || '').replace(/\([^)]*\)/g, ' ').split(/\s*(?:&|\||,|-|\se\s)\s*/i).map(x => x.trim()).filter(Boolean);
const CACHE = 'dg-nuovo-geo';
const full = n => String(n || '').replace(/\bG\.?\s*co\b/i, 'Garganico');
const cache = () => { try { return JSON.parse(localStorage.getItem(CACHE) || '{}'); } catch { return {}; } };
/* ricerca su internet, solo per i posti che non conosco: OpenStreetMap e, se non risponde, Photon.
   Salvo solo le risposte vere, non gli errori di rete, così la volta dopo riprova. */
async function geocode(q) {
  const c = cache(); if (c[q] !== undefined) return c[q];
  let v, answered = false;
  try {
    const x = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=it&accept-language=it&q=' + encodeURIComponent(q));
    if (x.ok) { const r = await x.json(); answered = true; v = r && r[0] ? [Number(r[0].lat), Number(r[0].lon)] : null; }
    await new Promise(z => setTimeout(z, 1100)); /* al massimo una ricerca al secondo, come chiede OpenStreetMap */
  } catch {}
  if (!v) {
    try {
      const x = await fetch('https://photon.komoot.io/api/?limit=1&lang=it&bbox=6.6,35.5,18.6,47.1&q=' + encodeURIComponent(q));
      if (x.ok) { const r = await x.json(), f = r && r.features && r.features[0]; answered = true; if (f) v = [Number(f.geometry.coordinates[1]), Number(f.geometry.coordinates[0])]; }
    } catch {}
  }
  if (answered) { c[q] = v || null; try { localStorage.setItem(CACHE, JSON.stringify(c)); } catch {} }
  return v || null;
}
async function where(name, place) {
  if (place) { const v = await geocode(`${place}, ${full(name)}, Italia`); if (v) return v; } /* il punto d'incontro preciso, se si trova */
  return known(name) || await geocode(`${full(name)}, Italia`);
}
const gname = n => full(String(n || '').split(/\s*&\s*/)[0]);
export function routeUrl(t) {
  const stops = stopsOf(t), dests = placesOf(destOf(t)), dest = dests.length ? dests[dests.length - 1] : destOf(t);
  const pt = s => (s.luogo ? s.luogo + ', ' : '') + gname(s.nome);
  if (!stops.length) return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(dest);
  const way = stops.slice(1).map(pt).concat(dests.slice(0, -1));
  return 'https://www.google.com/maps/dir/?api=1&origin=' + encodeURIComponent(pt(stops[0])) + '&destination=' + encodeURIComponent(dest) + (way.length ? '&waypoints=' + encodeURIComponent(way.join('|')) : '') + '&travelmode=driving';
}
export async function mapSheet(t) {
  const g = busGroup(t), m = g[0] || t, stops = stopsOf(m), all = g.flatMap(x => bookingsOf(x.id)).filter(b => !b.riserva_aziendale);
  const pax = stops.map((s, i) => all.filter(b => stopIndex(b, m) === i).reduce((a, b) => a + num(b.posti), 0));
  sheet(`<div class="map-box" id="dgMap"><p class="muted">Carico la mappa…</p></div>
    <ol class="map-stops">${stops.map((s, i) => `<li><span class="stop-no">${i + 1}</span><span><b>${esc(s.nome)}${hhmm(s.orario) ? ' · ' + esc(hhmm(s.orario)) : ''}</b><small>${s.luogo ? esc(s.luogo) + ', ' : ''}${plural(pax[i], 'persona sale', 'persone salgono')} qui</small></span></li>`).join('')}<li class="dest"><span class="stop-no">${ic('pin')}</span><span><b>${esc(destOf(m))}</b><small>arrivo</small></span></li></ol>
    ${g.length > 1 ? `<p class="muted small">Le persone sono contate su tutti i ${g.length} bus della gita.</p>` : ''}
    <a class="btn primary" href="${esc(routeUrl(m))}" target="_blank" rel="noopener">${ic('pin')} Apri il percorso in Google Maps</a>`, { title: 'Mappa, ' + tripName(m), wide: true });
  try {
    const L = await loadLeaflet(), box = document.getElementById('dgMap'); if (!box) return;
    box.innerHTML = '';
    const map = L.map(box, { scrollWheelZoom: false, attributionControl: true }).setView([41.6, 15.4], 8);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap' }).addTo(map);
    const pts = [];
    for (let i = 0; i < stops.length; i++) {
      const s = stops[i], p = await where(s.nome, s.luogo); if (!document.getElementById('dgMap')) return;
      if (!p) continue; pts.push(p);
      L.marker(p, { icon: L.divIcon({ className: 'dg-pin', html: `<span>${i + 1}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] }) })
        .addTo(map).bindPopup(`<b>${esc(s.nome)}${hhmm(s.orario) ? ' ore ' + esc(hhmm(s.orario)) : ''}</b><br>${s.luogo ? esc(s.luogo) + '<br>' : ''}${plural(pax[i], 'persona', 'persone')}`);
      map.fitBounds(L.latLngBounds(pts).pad(.3), { maxZoom: 12 });
    }
    for (const dn of placesOf(destOf(m)).length ? placesOf(destOf(m)) : [destOf(m)]) {
      const d = await where(dn); if (!document.getElementById('dgMap')) return;
      if (d) { pts.push(d); L.marker(d, { icon: L.divIcon({ className: 'dg-pin dest', html: '<span>★</span>', iconSize: [30, 30], iconAnchor: [15, 15] }) }).addTo(map).bindPopup('<b>' + esc(titleCase(dn)) + '</b>'); }
    }
    if (pts.length > 1) { L.polyline(pts, { color: '#F5A623', weight: 4, dashArray: '6 8' }).addTo(map); map.fitBounds(L.latLngBounds(pts).pad(.2)); }
    else if (pts.length) map.setView(pts[0], 11);
    else box.insertAdjacentHTML('beforeend', '<p class="map-miss">Non ho trovato le fermate sulla mappa: usa il percorso in Google Maps.</p>');
  } catch (e) { const box = document.getElementById('dgMap'); if (box) box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
}
