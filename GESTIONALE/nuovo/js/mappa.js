/* MAPPA DEL GIORNO DELLA GITA: le fermate sulla mappa, con orario, punto d'incontro e quante persone salgono.
   Mappa OpenStreetMap (Leaflet); le fermate si cercano per nome una volta sola e restano salvate sul telefono.
   C'è anche il percorso da aprire in Google Maps. */
import { busGroup, bookingsOf, stopsOf, stopIndex, tripName } from './data.js';
import { destOf } from './components.js';
import { esc, num, hhmm, plural } from './util.js';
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
const CACHE = 'dg-nuovo-geo';
const full = n => String(n || '').replace(/\bG\.?\s*co\b/i, 'Garganico');
const cache = () => { try { return JSON.parse(localStorage.getItem(CACHE) || '{}'); } catch { return {}; } };
async function geocode(q) {
  const c = cache(); if (c[q] !== undefined) return c[q];
  const r = await fetch('https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=it&accept-language=it&q=' + encodeURIComponent(q)).then(x => x.ok ? x.json() : []).catch(() => []);
  const v = r && r[0] ? [Number(r[0].lat), Number(r[0].lon)] : null;
  c[q] = v; try { localStorage.setItem(CACHE, JSON.stringify(c)); } catch {}
  await new Promise(x => setTimeout(x, 1100)); /* al massimo una ricerca al secondo, come chiede OpenStreetMap */
  return v;
}
async function where(name, place) {
  const tries = [place && `${place}, ${full(name)}, Italia`, `${full(name)}, Italia`].filter(Boolean);
  for (const q of tries) { const v = await geocode(q); if (v) return v; }
  return null;
}
export function routeUrl(t) {
  const stops = stopsOf(t), dest = destOf(t);
  const pt = s => (s.luogo ? s.luogo + ', ' : '') + full(s.nome);
  if (!stops.length) return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(dest);
  return 'https://www.google.com/maps/dir/?api=1&origin=' + encodeURIComponent(pt(stops[0])) + '&destination=' + encodeURIComponent(dest) + (stops.length > 1 ? '&waypoints=' + encodeURIComponent(stops.slice(1).map(pt).join('|')) : '') + '&travelmode=driving';
}
export async function mapSheet(t) {
  const g = busGroup(t), m = g[0] || t, stops = stopsOf(m), all = g.flatMap(x => bookingsOf(x.id)).filter(b => !b.riserva_aziendale);
  const pax = stops.map((s, i) => all.filter(b => stopIndex(b, m) === i).reduce((a, b) => a + num(b.posti), 0));
  sheet(`<div class="map-box" id="dgMap"><p class="muted">Carico la mappa…</p></div>
    <ol class="map-stops">${stops.map((s, i) => `<li><span class="stop-no">${i + 1}</span><span><b>${esc(s.nome)}${hhmm(s.orario) ? ' · ' + esc(hhmm(s.orario)) : ''}</b><small>${s.luogo ? esc(s.luogo) + ', ' : ''}${plural(pax[i], 'persona sale', 'persone salgono')} qui</small></span></li>`).join('')}<li class="dest"><span class="stop-no">${ic('pin')}</span><span><b>${esc(destOf(m))}</b><small>arrivo</small></span></li></ol>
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
    const d = await where(destOf(m)); if (!document.getElementById('dgMap')) return;
    if (d) { pts.push(d); L.marker(d, { icon: L.divIcon({ className: 'dg-pin dest', html: '<span>★</span>', iconSize: [30, 30], iconAnchor: [15, 15] }) }).addTo(map).bindPopup('<b>' + esc(destOf(m)) + '</b>'); }
    if (pts.length > 1) { L.polyline(pts, { color: '#F5A623', weight: 4, dashArray: '6 8' }).addTo(map); map.fitBounds(L.latLngBounds(pts).pad(.2)); }
    else if (pts.length) map.setView(pts[0], 11);
    else box.insertAdjacentHTML('beforeend', '<p class="map-miss">Non ho trovato le fermate sulla mappa: usa il percorso in Google Maps.</p>');
  } catch (e) { const box = document.getElementById('dgMap'); if (box) box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
}
