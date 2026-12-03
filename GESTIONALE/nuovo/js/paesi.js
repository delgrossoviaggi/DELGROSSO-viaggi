/* DA DOVE VENGONO I CLIENTI: passeggeri e clienti per paese di partenza, e dove vanno.
   Il paese si ricava dalla fermata scritta nella prenotazione, anche quando ha aggiunte
   («San Severo - FERMATA BAR FIAT» è San Severo). Serve a capire dove fare pubblicità
   e se conviene aggiungere una fermata. */
import { normStop, splitStops } from './data.js';
import { esc, num, today, addDays, titleCase, plural } from './util.js';
import { empty } from './ui.js';

/* i paesi della zona, con il nome scritto bene; le fermate delle gite si aggiungono da sole */
const BASE = ['San Severo', 'Apricena', 'San Nicandro Garganico', 'Lesina & Poggio Imperiale', 'Lesina', 'Poggio Imperiale', 'Foggia', 'Termoli',
  'San Marco in Lamis', 'San Giovanni Rotondo', 'Torremaggiore', 'Lucera', 'Chieuti', 'Serracapriola', 'San Paolo di Civitate', 'Rodi Garganico',
  'Cagnano Varano', 'Carpino', 'Ischitella', 'Vico del Gargano', 'Manfredonia', 'Cerignola', 'Sannicandro di Bari', 'Larino', 'Campomarino'];

export function townIndex(stopNames) {
  const m = new Map();
  for (const n of BASE) m.set(normStop(n), n);
  for (const raw of stopNames) for (const n of splitStops(raw)) { const k = normStop(n); if (k.length >= 3 && !m.has(k)) m.set(k, titleCase(n)); }
  return [...m].map(([k, name]) => ({ k, name })).sort((a, b) => b.k.length - a.k.length);
}
/* il paese è quello scritto per primo; a pari posizione vince il nome più lungo («Lesina & Poggio Imperiale» prima di «Lesina») */
export function townOf(fermata, idx) {
  const f = ' ' + normStop(fermata) + ' ';
  if (!f.trim()) return { name: 'Fermata non indicata', known: false };
  let best = null, at = Infinity;
  for (const t of idx) { const p = f.indexOf(' ' + t.k + ' '); if (p >= 0 && p < at) { at = p; best = t; } }
  if (best) return { name: best.name, known: true };
  const first = String(fermata).split(/\s*[-(,|]\s*/)[0].trim();
  return { name: titleCase(first || fermata), known: false };
}
const destName = t => titleCase(String(t && (t.destinazione || t.titolo) || 'Gita').replace(/\(\s*[A-Za-z]{2}\s*\)/g, ' ').replace(/\s*[-–—]?\s*\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}.*$/, '').replace(/\s+/g, ' ').trim());

/* conti per paese; books: le prenotazioni dei clienti con la gita (b.t) e la chiave del cliente (b.k) */
export function towns(books, idx, period = 'anno', waOf = () => '') {
  const from = period === 'anno' ? addDays(today(), -365) : '';
  const list = books.filter(b => b.t && !b.riserva_aziendale && !/riserva|aziendal/i.test(String(b.fermata_partenza || '')) && (!from || String(b.t.data_partenza) >= from));
  const M = new Map();
  for (const b of list) {
    const t = townOf(b.fermata_partenza, idx);
    if (!M.has(t.name)) M.set(t.name, { name: t.name, known: t.known, pax: 0, books: 0, cli: new Map(), dest: new Map() });
    const x = M.get(t.name), p = num(b.posti) || 1, d = destName(b.t);
    x.pax += p; x.books++;
    const c = x.cli.get(b.k) || { trips: new Set() }; c.trips.add(b.t.bis_parent_id || b.t.id); x.cli.set(b.k, c);
    x.dest.set(d, (x.dest.get(d) || 0) + p);
  }
  const tot = [...M.values()].reduce((a, x) => a + x.pax, 0);
  return { tot, list: [...M.values()].map(x => ({
    name: x.name, known: x.known, pax: x.pax, books: x.books, share: tot ? x.pax / tot : 0, clienti: x.cli.size,
    abituali: [...x.cli.values()].filter(c => c.trips.size >= 2).length, si: [...x.cli.keys()].filter(k => waOf(k) === 'si').length,
    dest: [...x.dest].sort((a, b) => b[1] - a[1]).slice(0, 2).map(d => d[0])
  })).sort((a, b) => b.pax - a.pax) };
}

const pct = x => x > 0 && x < 0.005 ? 'meno dell’1%' : Math.round(x * 100) + '%';
export function paesiBox(books, idx, V, waOf) {
  const { tot, list } = towns(books, idx, V.pPeriod, waOf);
  const seg = `<div class="seg small" role="group" aria-label="Periodo"><button class="${V.pPeriod === 'anno' ? 'on' : ''}" aria-pressed="${V.pPeriod === 'anno'}" data-act="cliPPer" data-v="anno">Ultimi 12 mesi</button><button class="${V.pPeriod === 'tutto' ? 'on' : ''}" aria-pressed="${V.pPeriod === 'tutto'}" data-act="cliPPer" data-v="tutto">Sempre</button></div>`;
  if (!list.length) return `<section class="card paesi"><div class="sec-row"><h3>Da dove vengono i clienti</h3>${seg}</div>${empty('Ancora nessuna prenotazione', 'Quando ci sono prenotazioni con la fermata, qui vedi da quale paese arrivano.')}</section>`;
  const known = list.filter(x => x.known), other = list.filter(x => !x.known && x.name !== 'Fermata non indicata'), none = list.find(x => x.name === 'Fermata non indicata');
  const top = known[0], next = known.slice(1, 3);
  const max = Math.max(...list.map(x => x.pax));
  const row = x => `<li class="town${x.known ? '' : ' unk'}">
      <div class="t-head"><b>${esc(x.name)}</b><span><b>${x.pax}</b> ${x.pax === 1 ? 'passeggero' : 'passeggeri'}, ${pct(x.share)}</span></div>
      <span class="t-bar" aria-hidden="true"><i style="--w:${Math.max(2, Math.round(x.pax / max * 100))}%"></i></span>
      <small>${x.known && x.si ? `<button class="link-btn" data-act="cliTown" data-v="${esc(x.name)}">Avvisa i ${x.si} con il sì</button> ` : ''}${plural(x.clienti, 'cliente', 'clienti')}${x.abituali ? `, ${x.abituali} ${x.abituali === 1 ? 'abituale' : 'abituali'}` : ''}${x.si ? `, ${x.si} con il sì ai messaggi` : ''}${x.dest.length ? `. Vanno soprattutto a ${x.dest.map(esc).join(' e ')}` : ''}.</small>
    </li>`;
  return `<section class="card paesi">
    <div class="sec-row"><div><h3>Da dove vengono i clienti</h3><p class="muted">${plural(tot, 'passeggero', 'passeggeri')}, contati dal paese dove salgono.</p></div>${seg}</div>
    ${top ? `<p class="t-lead"><b>${pct(top.share)}</b> dei passeggeri sale a <b>${esc(top.name)}</b>${next.length ? `; poi ${next.map(x => esc(x.name) + ' (' + pct(x.share) + ')').join(' e ')}` : ''}.</p>` : ''}
    <ol class="towns">${known.map(row).join('')}</ol>
    ${other.length ? `<h4 class="t-h">Salgono in posti che non sono fermate delle gite</h4><p class="muted small">Se sono tanti dallo stesso paese, può valere la pena aggiungere una fermata o fare pubblicità lì.</p><ol class="towns">${other.map(row).join('')}</ol>` : ''}
    ${none ? `<p class="muted small">${plural(none.pax, 'passeggero', 'passeggeri')} senza fermata scritta nella prenotazione.</p>` : ''}
  </section>`;
}
