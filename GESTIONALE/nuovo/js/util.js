/* Strumenti comuni: testi, numeri, date, telefoni. Nessun accesso ai dati qui. */
export const num = v => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; };
export const r2 = v => Math.round(num(v) * 100) / 100;
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const eur = v => num(v).toLocaleString('it-IT', { style: 'currency', currency: 'EUR', minimumFractionDigits: num(v) % 1 ? 2 : 0, maximumFractionDigits: 2 });
export const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/* date sempre in ora italiana */
const TZ = 'Europe/Rome';
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(new Date());
export const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const daysBetween = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5);
const D = iso => new Date(String(iso).slice(0, 10) + 'T12:00:00Z');
export const dateShort = iso => iso ? D(iso).toLocaleDateString('it-IT', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: '2-digit' }) : '';
export const cap = s => String(s || '').charAt(0).toUpperCase() + String(s || '').slice(1);
export const dateLong = iso => iso ? cap(D(iso).toLocaleDateString('it-IT', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })) : '';
export const dateParts = iso => { const d = D(iso); return { d: d.getUTCDate(), m: d.toLocaleDateString('it-IT', { timeZone: 'UTC', month: 'short' }).replace('.', ''), w: d.toLocaleDateString('it-IT', { timeZone: 'UTC', weekday: 'long' }), y: d.getUTCFullYear() }; };
export const monthLabel = iso => D(iso).toLocaleDateString('it-IT', { timeZone: 'UTC', month: 'long', year: 'numeric' });
export const hhmm = v => { const s = String(v || '').slice(0, 5); return s && s !== '00:00' ? s.replace(/^0(?=\d)/, '') : ''; };
/* giorno (in Italia) di un'ora salvata nel database */
export const dayOf = ts => { const d = new Date(ts); return isNaN(d) ? '' : new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(d); };
export const clock = ts => { const d = new Date(ts); return isNaN(d) ? '' : d.toLocaleTimeString('it-IT', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }); };
export const whenIt = ts => {
  const d = new Date(ts); if (isNaN(d)) return '';
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone: TZ }).format(d);
  const t = d.toLocaleTimeString('it-IT', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });
  return day === today() ? 'oggi alle ' + t : day === addDays(today(), -1) ? 'ieri alle ' + t : dateShort(day) + ' ' + t;
};

/* nomi: «ANTONIO MURATORE» → «Antonio Muratore», «SAN NICANDRO G.co» → «San Nicandro G.co» */
export const titleCase = s => String(s || '').replace(/\s*\(\s*[A-Za-z]{2}\s*\)\s*$/, '').toLowerCase()
  .replace(/(^|[\s'(-])([a-zà-ù])/g, (m, a, b) => a + b.toUpperCase())
  .replace(/\b(E|Di|De|Del|Della|In|A|Al|Alla|Da|Con|Per)\b/g, (w, _, i) => i === 0 ? w : w.toLowerCase())
  .replace(/\bG\.co\b/i, 'G.co');
export const phoneDigits = p => String(p || '').replace(/\D/g, '');
export const waNumber = p => { let d = phoneDigits(p); if (!d) return ''; if (d.startsWith('00')) d = d.slice(2); if (d.length === 10 && d.startsWith('3')) d = '39' + d; return d; };
export const telHref = p => { const d = phoneDigits(p); return d ? 'tel:+' + (d.length === 10 ? '39' + d : d.replace(/^00/, '')) : ''; };
export const uuid = () => crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-8xxx-xxxxxxxxxxxx'.replace(/x/g, () => (Math.random() * 16 | 0).toString(16));
export const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
export const dayWords = d => { const s = dateLong(d); return s.charAt(0).toLowerCase() + s.slice(1); };
