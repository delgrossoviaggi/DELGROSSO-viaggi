import { createClient } from "npm:@supabase/supabase-js@2.57.4";

// DG106 - Biglietto sul telefono del cliente: una pagina con gita, data, fermata, orario, posti
// e quanto resta da pagare. Il link porta un codice firmato (HMAC-SHA256 con una chiave segreta del server)
// legato alla sola prenotazione: chi non ha il link non vede niente. Mostra solo i dati di quella prenotazione.
// Dopo il giorno dopo la gita dice che la gita e' passata. Il link lo crea solo un operatore del gestionale.
const url = Deno.env.get("SUPABASE_URL") || "", key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const SECRET = Deno.env.get("DG_BIGLIETTO_SECRET") || (key ? "dg106-biglietto:" + key : "");
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
const J = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const T = (x: unknown) => String(x ?? "").trim();
const N = (x: unknown) => Number(x) || 0;
const r2 = (x: number) => Math.round(x * 100) / 100;
type R = Record<string, any>;

/* ---- parti pure ---- */
export const romeDay = (d = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(d);
export const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const b64u = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export async function sign(secret: string, payload: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(payload)));
}
export async function makeToken(secret: string, bookingId: string) { return bookingId + "." + await sign(secret, "biglietto:" + bookingId); }
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };
export async function checkToken(secret: string, token: string) {
  const m = T(token).match(/^([0-9a-f-]{36})\.([A-Za-z0-9_-]{43})$/i);
  if (!m || !secret || !UUID.test(m[1])) return null;
  return same(m[2], await sign(secret, "biglietto:" + m[1])) ? m[1] : null;
}
/* fermate: spesso scritte in una riga; la fermata del cliente e' quella scritta per prima */
const LIST_RX = /\s-|-\s|\|/;
export const splitStops = (n: unknown) => LIST_RX.test(T(n)) ? T(n).split(/\s*\|\s*|\s*-\s*/).map(x => x.trim()).filter(Boolean) : [T(n)].filter(Boolean);
export const normStop = (s: unknown) => T(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\bg\.?\s*co\b/g, "garganico").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
export function stopFor(fermata: string, stops: { nome: string; orario: string | null; punto: string | null }[]) {
  const f = normStop(fermata); if (!f) return null;
  let best = null as null | { nome: string; orario: string | null; punto: string | null }, at = Infinity;
  for (const s of stops) { const k = normStop(s.nome); if (!k) continue; const p = f.indexOf(k) >= 0 ? f.indexOf(k) : k.includes(f) ? 0 : -1; if (p >= 0 && p < at) { at = p; best = s; } }
  return best;
}

/* quello che il cliente ha aggiunto alla fermata: «San Severo - FERMATA BAR FIAT» -> «FERMATA BAR FIAT» */
export function extraOf(raw: string, stop: string, others: string[] = []) {
  const k = normStop(stop); if (!k) return "";
  const known = others.map(normStop).filter(Boolean);
  const out: string[] = [];
  for (const part of T(raw).split(/\s*[-–(),]\s*|\s+-|-\s+/).map(x => x.trim()).filter(Boolean)) {
    const n = normStop(part);
    if (!n || n === k || k.includes(n) || known.some(o => o === n || o.includes(n) || n.includes(o) && n.length - o.length < 4)) continue;
    if (n.startsWith(k + " ")) { out.push(part.split(/\s+/).slice(k.split(" ").length).join(" ")); continue; }
    out.push(part);
  }
  return out.join(", ").replace(/[()]/g, "").trim();
}

async function operator(req: Request) {
  const token = T(req.headers.get("authorization")).replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const user = await sb.auth.getUser(token);
  if (user.error || !user.data.user) return null;
  const op = await sb.from("operatori_gestionale").select("user_id").eq("user_id", user.data.user.id).eq("attivo", true).maybeSingle();
  return op.error || !op.data ? null : op.data;
}
const must = <X>(r: { data: X; error: any }) => { if (r.error) throw r.error; return r.data; };

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (req.method !== "POST") return J({ success: false, error: "Metodo non consentito" }, 405);
  if (!SECRET) return J({ success: false, error: "Biglietti non configurati" }, 500);
  try {
    const body = await req.json().catch(() => ({})), action = T(body.action);
    if (action === "link") {
      if (!await operator(req)) return J({ success: false, error: "Sessione operatore non valida" }, 401);
      const id = T(body.bookingId);
      if (!UUID.test(id)) return J({ success: false, error: "Prenotazione non valida" }, 400);
      const b = must(await sb.from("prenotazioni").select("id").eq("id", id).maybeSingle());
      if (!b) return J({ success: false, error: "Prenotazione non trovata" }, 404);
      return J({ success: true, token: await makeToken(SECRET, id) });
    }
    if (action !== "view") return J({ success: false, error: "Azione non valida" }, 400);
    const id = await checkToken(SECRET, T(body.token));
    if (!id) return J({ success: false, why: "non_valido", error: "Questo biglietto non è valido: chiedi un link nuovo a DELGROSSO Viaggi." }, 403);
    const b = must(await sb.from("prenotazioni").select("id,viaggio_id,cliente,cliente_nome,posti,posti_selezionati,fermata_partenza,totale,pagato,stato").eq("id", id).maybeSingle()) as R | null;
    if (!b) return J({ success: false, why: "non_valido", error: "Prenotazione non trovata: chiedi a DELGROSSO Viaggi." }, 404);
    const t = must(await sb.from("viaggi").select("id,titolo,destinazione,data_partenza,ora_partenza,stato,bis_parent_id,bis_numero,autobus_id,autobus,luogo_partenza").eq("id", b.viaggio_id).maybeSingle()) as R | null;
    if (!t) return J({ success: false, why: "non_valido", error: "Gita non trovata: chiedi a DELGROSSO Viaggi." }, 404);
    const trip = { titolo: t.titolo, destinazione: t.destinazione, data: t.data_partenza, ora: t.ora_partenza };
    if (/annull|cancel|eliminat/i.test(T(b.stato)) || /annull/i.test(T(t.stato))) return J({ success: true, stato: "annullata", trip });
    if (romeDay() > addDays(t.data_partenza, 1)) return J({ success: true, stato: "passata", trip });
    const root = t.bis_parent_id || t.id;
    const [st, seats, group, bus] = await Promise.all([
      sb.from("viaggi_fermate").select("viaggio_id,nome,orario,punto_incontro,ordine,attiva").in("viaggio_id", [t.id, root]).order("ordine"),
      sb.from("prenotazione_posti").select("posto").eq("prenotazione_id", id),
      sb.from("viaggi").select("id").or(`id.eq.${root},bis_parent_id.eq.${root}`),
      t.autobus_id ? sb.from("flotta").select("titolo,marca,modello,targa").eq("id", t.autobus_id).maybeSingle() : Promise.resolve({ data: null, error: null })
    ]);
    const rows = ((st.data || []) as R[]).filter(s => s.attiva !== false), mine = rows.some(s => s.viaggio_id === t.id) ? t.id : root;
    const stops = rows.filter(s => s.viaggio_id === mine).flatMap(s => splitStops(s.nome).map((n, k) => ({ nome: n, orario: k ? null : s.orario, punto: k ? null : s.punto_incontro })));
    const all = stops.length ? stops : splitStops(t.luogo_partenza).map(n => ({ nome: n, orario: null, punto: null }));
    const s = stopFor(T(b.fermata_partenza), all), f = (bus.data || null) as R | null;
    const posti = ((seats.data || []) as R[]).map(x => T(x.posto)).filter(Boolean);
    return J({ success: true, stato: "valida", trip,
      nome: T(b.cliente_nome || b.cliente), persone: N(b.posti), posti: (posti.length ? posti : T(b.posti_selezionati).split(/[,;\s]+/).filter(x => /^\d{1,4}$/.test(x))).sort((a, c) => N(a) - N(c)),
      fermata: s ? s.nome : T(b.fermata_partenza), orario: s && s.orario ? s.orario : (s && all[0] && s.nome === all[0].nome ? t.ora_partenza : null), punto: s ? (s.punto || extraOf(T(b.fermata_partenza), s.nome, all.map(x => x.nome)) || null) : null,
      partenza: t.ora_partenza, prima: all[0] ? all[0].nome : "",
      bus_no: N(t.bis_numero) || 1, bus_tot: ((group.data || []) as R[]).length || 1, bus: f ? T(f.titolo || [f.marca, f.modello].filter(Boolean).join(" ")) : T(t.autobus), targa: f ? T(f.targa) : "",
      totale: r2(N(b.totale)), pagato: r2(N(b.pagato)), resto: r2(Math.max(0, N(b.totale) - N(b.pagato))) });
  } catch (e) {
    return J({ success: false, error: (e as Error).message || "Errore" }, 500);
  }
});
