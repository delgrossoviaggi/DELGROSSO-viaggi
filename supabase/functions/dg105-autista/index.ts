import { createClient } from "npm:@supabase/supabase-js@2.57.4";

// DG105 - Link per l'autista: il foglio di viaggio di UN bus, senza password, al posto del cartaceo.
// Si guarda da 2 giorni prima della gita; si segna chi sale (andata) e chi risale (rientro) il giorno della gita e quello dopo.
// Il link porta un codice firmato (HMAC-SHA256 con una chiave segreta del server): chi non ha il codice non vede niente.
// L'autista vede il percorso (fermate in ordine, orari, punti d'incontro), nomi, telefoni, posti e, dalle note,
// solo le frasi che parlano di dove sale il cliente. Non vede incassi ne' note d'ufficio e non puo' cambiare prenotazioni.
// Il link lo crea solo un operatore del gestionale.
const url = Deno.env.get("SUPABASE_URL") || "", key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
/* la chiave per firmare i link: DG_AUTISTA_SECRET se c'e', altrimenti derivata dalla chiave privata del server (mai pubblica) */
const SECRET = Deno.env.get("DG_AUTISTA_SECRET") || (key ? "dg105-autista:" + key : "");
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
const J = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const T = (x: unknown) => String(x ?? "").trim();
const N = (x: unknown) => Number(x) || 0;
type R = Record<string, any>;

/* ---- parti pure: si provano anche senza database ---- */
export const romeDay = (d = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(d);
export const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const b64u = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export async function sign(secret: string, payload: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64u(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(payload)));
}
export async function makeToken(secret: string, tripId: string, date: string) { return tripId + "." + date + "." + await sign(secret, "autista:" + tripId + "." + date); }
const same = (a: string, b: string) => { if (a.length !== b.length) return false; let x = 0; for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i); return x === 0; };
/* il codice e' valido se la firma torna. Si guarda (percorso, fermate, passeggeri) da 2 giorni prima della gita;
   si segna chi sale e chi risale solo il giorno della gita e il giorno dopo (rientro di notte). */
export const PREVIEW_DAYS = 2;
export async function checkToken(secret: string, token: string, today = romeDay()) {
  const m = T(token).match(/^([0-9a-f-]{36})\.(\d{4}-\d{2}-\d{2})\.([A-Za-z0-9_-]{43})$/i);
  if (!m || !secret || !UUID.test(m[1])) return { ok: false, why: "non_valido" } as const;
  if (!same(m[3], await sign(secret, "autista:" + m[1] + "." + m[2]))) return { ok: false, why: "non_valido" } as const;
  if (today < addDays(m[2], -PREVIEW_DAYS)) return { ok: false, why: "presto", date: m[2] } as const;
  if (today > addDays(m[2], 1)) return { ok: false, why: "scaduto", date: m[2] } as const;
  return { ok: true, tripId: m[1], date: m[2], early: today < m[2] } as const;
}

/* ---- fermate e note: il percorso in ordine e, per ogni passeggero, solo le frasi delle note che parlano di dove sale ---- */
const fold = (x: unknown) => T(x).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const norm = (x: unknown) => fold(x).replace(/\bg\.?\s*co\b/g, "garganico").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();
const title = (x: unknown) => T(x).toLowerCase().replace(/(^|[\s'(-])([a-zà-ù])/g, (_m, a, b) => a + b.toUpperCase()).replace(/\bG\.co\b/i, "G.co");
export const splitStops = (n: unknown) => /\s-|-\s|\|/.test(T(n)) ? T(n).split(/\s*\|\s*|\s*-\s*/).map(x => x.trim()).filter(Boolean) : [T(n)].filter(Boolean);
type Stop = { nome: string; orario: string; fino?: string; punto: string };
/* orari scritti nella descrizione della gita, quando le fermate non li hanno:
   «SAN NICANDRO GARGANICO: ore 5:25/5:30 circa APRICENA 5:40/5:45 circa SAN SEVERO 5:50» */
export function timesFromText(text: unknown, route: Stop[]) {
  const d = " " + fold(text).replace(/\bg\.?\s*co\b/g, "garganico").replace(/\s+/g, " ") + " ";
  for (const s of route) {
    if (s.orario) continue;
    for (const k of [norm(s.nome), ...parts(s.nome)]) {
      if (k.length < 4) continue;
      const m = d.match(new RegExp("[^a-z]" + k.replace(/ /g, "[^a-z0-9]+") + "[^0-9a-z]{0,6}(?:ore\\s*)?(\\d{1,2})[:.](\\d{2})(?:\\s*[/-]\\s*(\\d{1,2})[:.](\\d{2}))?"));
      if (m && +m[1] < 24 && +m[2] < 60) { s.orario = m[1].padStart(2, "0") + ":" + m[2]; if (m[3]) s.fino = m[3].padStart(2, "0") + ":" + m[4]; break; }
    }
  }
  return route;
}
export function routeOf(rows: R[], luogo: unknown, desc: unknown = "") {
  let r: Stop[] = rows.length ? rows.flatMap(s => splitStops(s.nome).map((n, k) => ({ nome: title(n), orario: k ? "" : T(s.orario).slice(0, 5), punto: k ? "" : T(s.punto_incontro) })))
    : splitStops(luogo).map(n => ({ nome: title(n), orario: "", punto: "" }));
  if (!r.some(s => s.orario) && T(desc)) timesFromText(desc, r);
  /* con gli orari, l'ordine del percorso e' quello degli orari; le fermate senza orario restano dopo, nell'ordine scritto */
  if (r.filter(s => s.orario).length >= 2) r = [...r.filter(s => s.orario).sort((a, b) => a.orario.localeCompare(b.orario)), ...r.filter(s => !s.orario)];
  return r;
}
/* 1) la fermata scritta uguale; 2) la fermata che compare per prima in quello scritto, a pari posto la piu' precisa
   («San Severo - Penny Via Apricena» e' il Penny, non San Severo); 3) quello scritto e' un pezzo del nome di una fermata */
/* le parole del punto d'incontro che sono solo di quella fermata («Fiat – Viale Due Giugno» -> fiat, giugno):
   servono quando in un paese ci sono due fermate (stessa regola del gestionale, data.js) */
const PUNTO_X = new Set(["fermata", "davanti", "presso", "vicino", "prima", "dopo", "della", "dello", "delle", "degli", "alla", "allo", "alle", "dalla", "metri", "circa", "angolo", "lato", "fronte", "adiacente", "viale", "corso", "strada", "piazza", "piazzale", "incrocio", "parcheggio", "zona", "uscita"]);
export function puntoWords(route: { nome: string; punto?: string }[]) {
  const nm = route.map(s => norm(s.nome)), has = (x: string, w: string) => (" " + x + " ").includes(" " + w + " ");
  const pw = route.map(s => [...new Set(norm(s.punto).split(" ").filter(w => w.length >= 4 && !PUNTO_X.has(w)))]);
  return pw.map((ws, i) => ws.filter(w => !route.some((_, j) => j !== i && (has(nm[j], w) || pw[j].includes(w)))));
}
export function stopIndex(fermata: unknown, route: { nome: string; punto?: string }[]) {
  const f = norm(fermata); if (!f) return -1; let best = -1, at = 1e9; const score: number[] = [];
  route.forEach((x, i) => { const s = norm(x.nome); score[i] = -1; if (!s) return; const p = f.indexOf(s);
    const sc = s === f ? 0 : p >= 0 ? 1 + p * 1000 + (500 - Math.min(s.length, 499)) : s.includes(f) ? 1e7 + s.length : -1;
    score[i] = sc; if (sc >= 0 && sc < at) { at = sc; best = i; } });
  /* il punto d'incontro scritto nella prenotazione sceglie tra le fermate: «San Severo - Fermata Bar Fiat» -> quella della Fiat */
  const PW = puntoWords(route), byPunto = route.map((_, i) => i).filter(i => PW[i].some(w => (" " + f + " ").includes(" " + w + " ")));
  if (byPunto.length) return byPunto.sort((a, c) => (score[a] < 0 ? 1e9 : score[a]) - (score[c] < 0 ? 1e9 : score[c]))[0];
  return best;
}
/* i paesi della zona: se una nota ne cita uno che non e' tra le fermate, e' una fermata non prevista */
const TOWNS = ["San Severo", "Apricena", "San Nicandro Garganico", "Lesina", "Poggio Imperiale", "Foggia", "Termoli", "San Marco in Lamis", "San Giovanni Rotondo", "Torremaggiore", "Lucera", "Chieuti", "Serracapriola", "San Paolo di Civitate", "Rodi Garganico", "Cagnano Varano", "Carpino", "Ischitella", "Vico del Gargano", "Manfredonia", "Cerignola", "Larino", "Campomarino", "San Ferdinando", "Castelnuovo della Daunia", "Casalvecchio", "Ripalta"];
const KW = /\b(sal(e|go|gono|iamo|ite|ira|iranno|ire)|part(o|ono|iamo|ite|ira|iranno|ire)|fermat\w*|scend\w*)\b/i;
const KW_WEAK = /\b(parte|prend\w*|caric\w*|ritir\w*|aspett\w*|raccogl\w*)\b/i;
const BUSW = /\b(pull?man|bus|autobus|corriera)\b/i;
/* l'autista non vede soldi: le frasi con importi, acconti, saldi o quote non escono mai */
const MONEY = /€|\beur[oi]?\b|\bacconto|\bsald[oia]|\bquot[ae]\b|\bpag(a|at|her|ament)|\bincass|\brimbors|\bscont|\bprezz|\bricevut|\bbonific|\bcontant/i;
/* frasi d'ufficio («spostata da Larino», «accorpata», «riferimento Michela») non parlano di dove sale */
const ADMIN = /\b(spostat|accorpat|trasferit|annullat|prenotazion|riferiment|mercatin|gita|viaggio|codice|DG-P)\w*/i;
const parts = (name: string) => T(name).split(/\s*(?:&|\/|,|\+|\be\b|–|\s-\s)\s*/i).map(norm).filter(p => p.length >= 4).flatMap(p => { const w = p.split(" "); return w.length >= 3 ? [p, w.slice(0, 2).join(" ")] : [p]; });
/* le parti di ogni fermata con il percorso intorno: «San Severo – Penny Via Apricena» -> penny via apricena e penny,
   ma non «san severo», che e' un'altra fermata (stessa regola del gestionale, foglio.js) */
const GENERIC = new Set(["prima", "seconda", "piazza", "piazzale", "viale", "corso", "fermata", "stazione", "chiesa", "centro", "davanti", "presso", "parcheggio", "distributore", "rotonda", "uscita", "casello", "garganico", "supermercato", "incrocio", "vicino"]);
export function stopParts(route: { nome: string; punto?: string }[]) {
  const nm = route.map(s => norm(s.nome)), has = (n: string, w: string) => (" " + n + " ").includes(" " + w + " ");
  return route.map((s, i) => {
    const own = nm[i].split(" ").filter(w => w.length >= 5 && !GENERIC.has(w) && !nm.some((n, j) => j !== i && has(n, w)));
    return [...new Set([nm[i], ...parts(s.nome), ...own])].filter(p => p.length >= 4 && !nm.some((n, j) => j !== i && n === p));
  });
}
/* quante persone salgono a ogni fermata scritta nella nota: «2 salgono a San Severo e 2 ad Apricena».
   Per ogni fermata citata si guarda il numero scritto subito prima (in cifre o in lettere); gli orari non contano. */
const NUMW: Record<string, number> = { uno: 1, una: 1, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, sette: 7, otto: 8, nove: 9, dieci: 10, undici: 11, dodici: 12 };
const normD = (x: unknown) => fold(x).replace(/\bg\.?\s*co\b/g, "garganico").replace(/(\d)[:.](\d)/g, "$1h$2").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
export function stopCounts(note: unknown, route: { nome: string; punto?: string }[], max: number) {
  const n = " " + normD(note) + " ", ms: { i: number; a: number; z: number }[] = [], PW = puntoWords(route), P = stopParts(route).map((x, i) => [...x, ...PW[i]]);
  route.forEach((_s, i) => { for (const p of P[i]) { let at = n.indexOf(" " + p + " "); while (at >= 0) { ms.push({ i, a: at + 1, z: at + 1 + p.length }); at = n.indexOf(" " + p + " ", at + 1); } } });
  ms.sort((x, y) => x.a - y.a || (y.z - y.a) - (x.z - x.a));
  const out: Record<number, number> = {}; let prev = 0;
  for (const m of ms) {
    if (m.a < prev) continue;
    const from = Math.max(prev, m.a - 70), own = " " + normD(route[m.i].nome) + " " + normD(route[m.i].punto) + " ";
    /* «Viale Due Giugno»: un numero che fa parte del nome o del punto d'incontro non sono persone */
    let tk: RegExpMatchArray | undefined = [...n.slice(from, m.a).matchAll(/\b(\d{1,2}|uno|una|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici)\b/g)].filter(x => !own.includes(" " + n.slice(from + (x.index || 0), m.z).trim() + " ")).pop(), end = m.z;
    /* «via Torremaggiore 6 p.», «Apricena 2 persone»: il numero subito dopo, se prima non ce n'e' */
    if (!tk) { const af = n.slice(m.z).match(/^ (\d{1,2}|uno|una|due|tre|quattro|cinque|sei|sette|otto|nove|dieci|undici|dodici) (p|pax|pers\w*)\b/); if (af) { tk = af; end = m.z + af[0].length; } }
    if (tk) { const v = /\d/.test(tk[1]) ? +tk[1] : NUMW[tk[1]]; if (v > 0 && v <= max && out[m.i] == null) out[m.i] = v; }
    prev = end;
  }
  return out;
}
export type Nota = { text: string; level: "alert" | "info"; stops: number[]; towns: string[]; ask: boolean; counts?: Record<number, number>; tutti?: boolean };
export function stopNote(note: unknown, own: number, route: { nome: string; punto?: string }[], dest: unknown, max = 99): Nota | null {
  const raw = T(note); if (!raw) return null;
  const onRoute = (k: string) => route.some(s => norm(s.nome).includes(k)), d = norm(dest);
  const keep: string[] = [], hits = new Set<number>(), towns = new Set<string>(), P = stopParts(route), PW = puntoWords(route), byPunto = new Set<number>(), nm = route.map(s => norm(s.nome)); let strong = false, ask = false;
  for (const c0 of raw.split(/\n+|(?<=[.;!?])\s+|\s+[·•]\s+/)) {
    const c = c0.trim(); if (c.length < 2 || /^\[/.test(c) || MONEY.test(c) || (ADMIN.test(c) && !KW.test(c))) continue;
    const n = " " + norm(c) + " ", h: number[] = [];
    route.forEach((_s, i) => { const pw = PW[i].some(p => n.includes(" " + p + " ")); if (pw) byPunto.add(i); if (pw || P[i].some(p => n.includes(" " + p + " "))) h.push(i); });
    /* «via Torremaggiore» e' una strada, non il paese */
    const nt = n.replace(/ (via|viale|corso|piazza|piazzale) [a-z]+(?= )/g, " ");
    const o = TOWNS.filter(x => { const k = norm(x); return nt.includes(" " + k + " ") && !onRoute(k) && !(d && d.includes(k)); });
    const kw = KW.test(c) || (KW_WEAK.test(c) && (h.length > 0 || o.length > 0 || BUSW.test(c))), short = c.length <= 30 && !/\d/.test(c);
    if (!kw && !h.length && !(short && o.length)) continue;
    /* la sola fermata prenotata scritta di nuovo («San Severo», «Da San Nicandro») non dice niente di nuovo */
    if (!kw && !o.length && h.length && h.every(i => i === own) && norm(c).length <= norm(route[own].nome).length + 4) continue;
    keep.push(c); h.forEach(i => hits.add(i)); o.forEach(x => towns.add(x));
    if (kw || short) strong = true;
    if (kw && /fermat/i.test(c) && /\?/.test(c) && !h.length) ask = true;
  }
  if (!keep.length) return null;
  const counts = hits.size ? stopCounts(keep.join(". "), route, max) : {};
  /* «la fermata a San Severo la prendiamo al Penny»: San Severo sta dentro il nome del Penny, senza un numero non e' un'altra fermata */
  const hs = [...hits].filter(j => counts[j] != null || ![...hits].some(k => k !== j && nm[k] !== nm[j] && (" " + nm[k] + " ").includes(" " + nm[j] + " ")));
  const away = hs.filter(i => i !== own);
  /* «2 persone da San Severo»: un numero davanti a un'altra fermata prevista dice gia' dove salgono;
     il punto d'incontro di un'altra fermata («Fiat – Viale Due Giugno») anche */
  if (away.some(i => counts[i] != null || byPunto.has(i))) strong = true;
  const fuori = strong && towns.size > 0, level = fuori || ask || (strong && away.length > 0) ? "alert" : "info";
  /* una sola fermata prevista nella nota, senza numeri e senza la fermata prenotata: sale li' tutto il gruppo */
  const tutti = level === "alert" && !fuori && !ask && away.length === 1 && !hs.includes(own) && !away.some(i => counts[i] != null);
  return { text: keep.join(" · ").slice(0, 300), level, stops: strong ? away : [], towns: [...towns], ask, counts, tutti };
}
/* la fermata dove l'autista spunta il passeggero: la sua, o quella della nota se ci sale tutto il gruppo */
export function paxStop(fermata: unknown, note: unknown, route: { nome: string; punto?: string }[], dest: unknown, max: number) {
  const own = stopIndex(fermata, route), nota = stopNote(note, own, route, dest, max);
  if (nota && nota.tutti) return { i: nota.stops[0], nota: { ...nota, level: "info" as const, stops: [], counts: {} } };
  return { i: own, nota };
}
const live = (b: R) => !/annull|cancel|eliminat/i.test(T(b.stato)) && !b.riserva_aziendale;
const onBoard = (b: R) => b.checkin_effettuato === true || T(b.checkin_stato).toUpperCase() === "PRESENTE";
const WHY: Record<string, string> = {
  non_valido: "Questo link non è valido: chiedi all'ufficio un link nuovo.",
  presto: "Il link si apre 2 giorni prima della gita.",
  scaduto: "Il link è scaduto: valeva il giorno della gita e quello dopo.",
  cambiata: "La gita è stata spostata o annullata: chiedi all'ufficio un link nuovo."
};

async function operator(req: Request) {
  const token = T(req.headers.get("authorization")).replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const user = await sb.auth.getUser(token);
  if (user.error || !user.data.user) return null;
  const op = await sb.from("operatori_gestionale").select("user_id,nome,username").eq("user_id", user.data.user.id).eq("attivo", true).maybeSingle();
  return op.error || !op.data ? null : op.data;
}
const must = <X>(r: { data: X; error: any }) => { if (r.error) throw r.error; return r.data; };

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (req.method !== "POST") return J({ success: false, error: "Metodo non consentito" }, 405);
  if (!SECRET) return J({ success: false, error: "Link per l'autista non configurato" }, 500);
  try {
    const body = await req.json().catch(() => ({})), action = T(body.action);

    /* l'operatore chiede il link per un bus */
    if (action === "link") {
      if (!await operator(req)) return J({ success: false, error: "Sessione operatore non valida" }, 401);
      const tid = T(body.tripId);
      if (!UUID.test(tid)) return J({ success: false, error: "ID viaggio non valido" }, 400);
      const t = must(await sb.from("viaggi").select("id,data_partenza,stato").eq("id", tid).maybeSingle()) as R | null;
      if (!t || !t.data_partenza) return J({ success: false, error: "Viaggio non trovato" }, 404);
      if (/annull/i.test(T(t.stato))) return J({ success: false, error: "Il viaggio è annullato" }, 400);
      return J({ success: true, token: await makeToken(SECRET, tid, t.data_partenza), valid_from: t.data_partenza, valid_to: addDays(t.data_partenza, 1), preview_from: addDays(t.data_partenza, -PREVIEW_DAYS) });
    }

    /* da qui in poi: l'autista, con il codice del link */
    const chk = await checkToken(SECRET, T(body.token));
    if (!chk.ok) return J({ success: false, error: WHY[chk.why], why: chk.why, date: (chk as R).date || null }, 403);
    const t = must(await sb.from("viaggi").select("id,titolo,destinazione,data_partenza,ora_partenza,stato,autobus_id,autobus,bis_parent_id,bis_numero,luogo_partenza,posti_totali,descrizione").eq("id", chk.tripId).maybeSingle()) as R | null;
    if (!t || t.data_partenza !== chk.date || /annull/i.test(T(t.stato))) return J({ success: false, error: WHY.cambiata, why: "cambiata" }, 403);

    if (action === "list") {
      const root = t.bis_parent_id || t.id;
      const [bk, seats, stops, back, group, bus, parent] = await Promise.all([
        sb.from("prenotazioni").select("id,cliente,cliente_nome,telefono,posti,posti_selezionati,fermata_partenza,stato,riserva_aziendale,checkin_effettuato,checkin_stato,checked_in_at,note").eq("viaggio_id", t.id).limit(500),
        sb.from("prenotazione_posti").select("prenotazione_id,posto").eq("viaggio_id", t.id).limit(1000),
        sb.from("viaggi_fermate").select("viaggio_id,nome,orario,punto_incontro,ordine,attiva").in("viaggio_id", [t.id, root]).order("ordine"),
        sb.from("dg_rientro_appello").select("prenotazione_id,risalito_at").eq("viaggio_id", t.id),
        sb.from("viaggi").select("id").or(`id.eq.${root},bis_parent_id.eq.${root}`),
        t.autobus_id ? sb.from("flotta").select("titolo,marca,modello,targa").eq("id", t.autobus_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
        root !== t.id ? sb.from("viaggi").select("descrizione").eq("id", root).maybeSingle() : Promise.resolve({ data: null, error: null })
      ]);
      if (bk.error) throw bk.error;
      const sm = new Map<string, string[]>();
      for (const s of (seats.data || []) as R[]) { if (!sm.has(s.prenotazione_id)) sm.set(s.prenotazione_id, []); sm.get(s.prenotazione_id)!.push(T(s.posto)); }
      const bm = new Map(((back.data || []) as R[]).map(x => [x.prenotazione_id, x.risalito_at]));
      const st = ((stops.data || []) as R[]).filter(s => s.attiva !== false), mine = st.some(x => x.viaggio_id === t.id) ? t.id : root;
      const route = routeOf(st.filter(s => s.viaggio_id === mine), t.luogo_partenza, [t.descrizione, root !== t.id ? (parent.data as R | null)?.descrizione : ""].filter(Boolean).join(" "));
      const pax = ((bk.data || []) as R[]).filter(live).map(b => ({ ...paxStop(b.fermata_partenza, b.note, route, t.destinazione, N(b.posti)),
        id: b.id, nome: T(b.cliente_nome || b.cliente) || "Passeggero", tel: T(b.telefono), posti: N(b.posti),
        seats: (sm.get(b.id) || T(b.posti_selezionati).split(/[,;\s]+/).filter(x => /^\d{1,4}$/.test(x))).sort((a, c) => N(a) - N(c)),
        fermata: T(b.fermata_partenza), on: onBoard(b), at: b.checked_in_at || null, back: bm.has(b.id), back_at: bm.get(b.id) || null
      }));
      const f = (bus.data || null) as R | null;
      return J({ success: true, valid_to: addDays(t.data_partenza, 1), preview: !!chk.early, route,
        trip: { id: t.id, titolo: t.titolo, destinazione: t.destinazione, data: t.data_partenza, ora: t.ora_partenza, luogo_partenza: t.luogo_partenza, bus_no: N(t.bis_numero) || 1, bus_tot: ((group.data || []) as R[]).length || 1, bus: f ? T(f.titolo || [f.marca, f.modello].filter(Boolean).join(" ")) : T(t.autobus), targa: f ? T(f.targa) : "" },
        stops: ((stops.data || []) as R[]).filter(s => s.attiva !== false && s.viaggio_id === (((stops.data || []) as R[]).some(x => x.viaggio_id === t.id) ? t.id : root)).map(s => ({ nome: s.nome, orario: s.orario, punto: s.punto_incontro })), pax });
    }

    if (action === "checkin" || action === "rientro") {
      if (chk.early) return J({ success: false, error: "Le spunte si fanno dal giorno della gita: per ora guarda il percorso e le fermate.", why: "presto" }, 403);
      const id = T(body.id), on = body.on === true;
      if (!UUID.test(id)) return J({ success: false, error: "Passeggero non valido" }, 400);
      const b = must(await sb.from("prenotazioni").select("id,viaggio_id,stato,riserva_aziendale,fermata_partenza").eq("id", id).maybeSingle()) as R | null;
      if (!b || b.viaggio_id !== t.id || !live(b)) return J({ success: false, error: "Passeggero non trovato su questo bus: aggiorna la pagina." }, 404);
      if (action === "checkin") {
        const at = on ? new Date().toISOString() : null;
        must(await sb.from("prenotazioni").update({ checkin_effettuato: on, checked_in_at: at, checkin_stato: on ? "PRESENTE" : "NON_PRESENTE", checkin_operatore: on ? "Autista" : null, checkin_fermata: on ? (b.fermata_partenza || null) : null }).eq("id", id));
        return J({ success: true, on, at });
      }
      if (on) must(await sb.from("dg_rientro_appello").upsert({ prenotazione_id: id, viaggio_id: t.id, operatore: "Autista" }, { onConflict: "prenotazione_id", ignoreDuplicates: true }));
      else must(await sb.from("dg_rientro_appello").delete().eq("prenotazione_id", id));
      return J({ success: true, on });
    }
    return J({ success: false, error: "Azione non valida" }, 400);
  } catch (e) {
    return J({ success: false, error: (e as Error).message || "Errore" }, 500);
  }
});
