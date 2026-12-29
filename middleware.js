/* ANTEPRIMA DELLE GITE quando si condivide un link su WhatsApp, Facebook, Telegram…
   Quei programmi non eseguono JavaScript: qui ricevono titolo, data, prezzo e locandina della gita.
   I clienti (e Google) non passano da qui: vedono sempre la pagina normale. Se qualcosa non va, si apre la pagina normale. */
export const config = { matcher: ['/viaggio.html', '/prenota.html'], runtime: 'edge' };

const SITO = 'https://www.delgrossoviaggi.it';
const GITE = 'https://bhsanrbadsqcpbtxupmr.supabase.co/functions/v1/gestionale-bridge';
const ROBOT = /WhatsApp\/|facebookexternalhit|Facebot|TelegramBot|Twitterbot|LinkedInBot|Slackbot|Discordbot|SkypeUriPreview|Pinterestbot/i;
const MESI = ['gennaio','febbraio','marzo','aprile','maggio','giugno','luglio','agosto','settembre','ottobre','novembre','dicembre'];
const GIORNI = ['domenica','lunedì','martedì','mercoledì','giovedì','venerdì','sabato'];

const avanti = () => new Response(null, { headers: { 'x-middleware-next': '1' } });
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const small = s => String(s || '').replace(/\s+/g, ' ').trim();
/* uguale a «nice» in js/sito.js (lo controlla tests/anteprime-gite.mjs) */
export const nice=s=>{s=small(s).replace(/\s*\(\s*[A-Za-z]{2}\s*\)\s*$/,'').replace(/\s*[-–—]?\s*\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}\s*$/,'').replace(/\s*[—–]\s*BIS.*$/i,'');
  if(!/[a-zà-ù]/.test(s.replace(/\bG\.co\b/gi,'')))s=s.toLowerCase().replace(/(^|[\s'(&/-])([a-zà-ù])/g,(m,a,b)=>a+b.toUpperCase()).replace(/\b(E|Di|De|Del|Della|In|A|Al|Alla|Da|Con|Per)\b/g,(w,_,i)=>i===0?w:w.toLowerCase()).replace(/\bG\.co\b/i,'G.co').replace(/\b(?!(?:Di|Da|De|Al|In|Lo|La|Le|Il)\b)([A-Z][a-z])\b/g,m=>m.toUpperCase());
  return s};
const dataLunga = iso => { const d = new Date(String(iso).slice(0, 10) + 'T12:00:00Z'); return `${GIORNI[d.getUTCDay()]} ${d.getUTCDate()} ${MESI[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const euro = v => { const n = Number(v) || 0; return '€ ' + (Number.isInteger(n) ? n : n.toFixed(2).replace('.', ',')); };
const oggi = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());

/* le locandine pubblicate con il sito hanno una copia orizzontale e leggera «-anteprima.jpg» */
async function immagine(t) {
  const u = String(t.locandina || t.immagine || '');
  if (!/^https:\/\//.test(u)) return { url: `${SITO}/assets/logo-ufficiale.jpg` };
  const m = /^https:\/\/www\.delgrossoviaggi\.it\/assets\/locandine\/([\w-]+)\.jpg$/.exec(u);
  if (m) {
    const copia = `${SITO}/assets/locandine/${m[1]}-anteprima.jpg`;
    try { if ((await fetch(copia, { method: 'HEAD', signal: AbortSignal.timeout(1500) })).ok) return { url: copia, w: 1200, h: 630 }; } catch { /* resta la locandina intera */ }
  }
  return { url: u };
}

export default async function middleware(request) {
  try {
    if (!ROBOT.test(request.headers.get('user-agent') || '')) return avanti();
    const u = new URL(request.url), id = u.searchParams.get(u.pathname === '/prenota.html' ? 'viaggio' : 'id');
    if (!id) return avanti();
    const r = await fetch(GITE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":"trips"}', signal: AbortSignal.timeout(4000) });
    const gite = r.ok ? await r.json() : null;
    const t = Array.isArray(gite) && gite.find(x => String(x.id) === id);
    if (!t || String(t.data_partenza) < oggi() || t.archiviato_at || t.online_hidden_at || /annullat|rinviat/i.test(String(t.stato || ''))) return avanti();
    const titolo = `${nice(t.titolo || t.destinazione || 'Gita')} · ${dataLunga(t.data_partenza)}`;
    const testo = `${Number(t.prezzo) > 0 ? `Da ${euro(t.prezzo)} a persona. ` : ''}Viaggio in pullman Gran Turismo: scegli il posto e prenota online.`;
    const link = `${SITO}${u.pathname}?${u.pathname === '/prenota.html' ? 'viaggio' : 'id'}=${encodeURIComponent(id)}`;
    const img = await immagine(t);
    const og = (p, v) => `<meta property="og:${p}" content="${esc(v)}">`;
    const html = `<!doctype html><html lang="it"><head><meta charset="utf-8"><title>${esc(titolo)} | DELGROSSO Viaggi</title>
<meta name="description" content="${esc(testo)}">${og('title', titolo)}${og('description', testo)}${og('type', 'website')}${og('site_name', 'DELGROSSO Viaggi')}${og('locale', 'it_IT')}${og('url', link)}${og('image', img.url)}${img.w ? og('image:width', img.w) + og('image:height', img.h) : ''}<meta name="twitter:card" content="summary_large_image">
</head><body><h1>${esc(titolo)}</h1><p>${esc(testo)}</p><p><a href="${esc(link)}">Apri la gita</a></p></body></html>`;
    return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  } catch { return avanti(); }
}
