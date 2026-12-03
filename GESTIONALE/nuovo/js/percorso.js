/* PERCORSO IN GOOGLE MAPS: le fermate nell'ordine e l'arrivo, da aprire sul telefono. */
import { stopsOf } from './data.js';
import { destOf } from './components.js';

const full = n => String(n || '').replace(/\bG\.?\s*co\b/i, 'Garganico');
const gname = n => full(String(n || '').split(/\s*&\s*/)[0]); /* «Lesina & Poggio Imperiale»: Google cerca Lesina */
const placesOf = s => String(s || '').replace(/\([^)]*\)/g, ' ').split(/\s*(?:&|\||,|-|\se\s)\s*/i).map(x => x.trim()).filter(Boolean);
export function routeUrl(t) {
  const stops = stopsOf(t), dests = placesOf(destOf(t)), dest = dests.length ? dests[dests.length - 1] : destOf(t);
  const pt = s => (s.luogo ? s.luogo + ', ' : '') + gname(s.nome);
  if (!stops.length) return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(dest);
  const way = stops.slice(1).map(pt).concat(dests.slice(0, -1));
  return 'https://www.google.com/maps/dir/?api=1&origin=' + encodeURIComponent(pt(stops[0])) + '&destination=' + encodeURIComponent(dest) + (way.length ? '&waypoints=' + encodeURIComponent(way.join('|')) : '') + '&travelmode=driving';
}
