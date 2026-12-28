// DG114, 28/12/2026 — PAYPAL NEI CONTI: legge commissioni e rimborsi, fa il rimborso totale chiesto da un operatore.
// Separata da dg-paypal, che incassa: qui non si crea e non si incassa niente.
// Regole:
//  * importi, commissioni ed esiti si leggono sempre da PayPal, mai dal browser;
//  * il rimborso parte solo da un operatore amministratore e solo se la cifra che ha confermato è quella che PayPal può restituire;
//  * ogni richiesta porta un codice fisso legato all'incasso: ripeterla non rimborsa due volte.
// Azioni: giro (dal database), aggiorna e rimborsa (dal gestionale).
type R = Record<string, any>;
const env = (k: string) => (typeof Deno !== "undefined" ? Deno.env.get(k) : undefined) || "";
const SB_URL = env("SUPABASE_URL"), SB_KEY = env("SUPABASE_SERVICE_ROLE_KEY"), API = "https://api-m.paypal.com";
const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json; charset=utf-8" };
const J = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: H });
const T = (v: unknown) => String(v ?? "").trim(), cent = (v: unknown) => Math.round((Number(v) || 0) * 100);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GIORNI = 180;
class Errore extends Error { stato: number; constructor(t: string, stato = 409) { super(t); this.stato = stato; } }

async function db(via: string, body?: R) {
  const r = await fetch(`${SB_URL}/rest/v1/${via}`, { method: body ? "POST" : "GET", headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", Accept: "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  if (!r.ok) throw new Error(`Database ${via.split("?")[0]}: ${r.status} ${T(d?.message)}`.slice(0, 300));
  return d;
}
const rpc = (nome: string, d: R = {}) => db("rpc/" + nome, d);

let tok: { v: string; exp: number; id: string; scope: string } | null = null;
async function token() {
  let id = env("PAYPAL_CLIENT_ID").trim(), sec = env("PAYPAL_CLIENT_SECRET").trim(), amb = env("PAYPAL_ENV").trim();
  if (!id || !sec) { const c = await rpc("dg_paypal_credentials"); id = T(c?.client_id); sec = T(c?.secret); amb = T(c?.ambiente); }
  if (!id || !sec || amb.toLowerCase() === "sandbox") throw new Errore("PayPal non è collegato.", 503);
  if (tok && tok.id === id && tok.exp > Date.now() + 60000) return tok;
  const r = await fetch(`${API}/v1/oauth2/token`, { method: "POST", headers: { Authorization: "Basic " + btoa(`${id}:${sec}`), "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: "grant_type=client_credentials" });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d?.access_token) throw new Errore("PayPal non accetta il collegamento: riprova tra poco.", 502);
  return tok = { v: d.access_token, exp: Date.now() + Number(d.expires_in || 300) * 1000, id, scope: T(d.scope) };
}
async function pp(method: string, via: string, body?: R, idem?: string) {
  const r = await fetch(API + via, { method, headers: { Authorization: `Bearer ${(await token()).v}`, "Content-Type": "application/json", Accept: "application/json", Prefer: "return=representation", ...(idem ? { "PayPal-Request-Id": idem } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const t = await r.text(); let d: any = {}; try { d = t ? JSON.parse(t) : {}; } catch { /* risposta non leggibile */ }
  return { ok: r.ok, status: r.status, data: d as R };
}

const FALLITI = ["FAILED", "CANCELLED"];
/* un incasso com'è adesso su PayPal, con i suoi rimborsi */
async function leggi(o: R) {
  const g = await pp("GET", `/v2/checkout/orders/${encodeURIComponent(T(o.order_id))}`); let c: R | undefined, rimborsi: R[] = [];
  if (g.ok) {
    const u = g.data.purchase_units?.[0] || {};
    if (T(u.custom_id) !== T(o.prenotazione_id)) throw new Errore("Un ordine PayPal non corrisponde alla prenotazione: controlla su PayPal.");
    c = (u.payments?.captures || []).find((x: R) => T(x.id) === T(o.capture_id)); rimborsi = u.payments?.refunds || [];
  } else if (g.status === 404) { const x = await pp("GET", `/v2/payments/captures/${encodeURIComponent(T(o.capture_id))}`); if (x.ok) c = x.data; }
  if (!c) throw new Errore("PayPal non risponde su questo pagamento: riprova tra poco.", 502);
  const preso = cent(c.amount?.value), reso = rimborsi.filter((x) => !FALLITI.includes(T(x.status))).reduce((a, x) => a + cent(x.amount?.value), 0), st = T(c.status).toUpperCase();
  if (T(c.amount?.currency_code) !== "EUR") throw new Errore("Il pagamento non è in euro: gestiscilo su PayPal.");
  /* PayPal dice «rimborsato» ma non dà i dettagli: non si indovina */
  if (["REFUNDED", "PARTIALLY_REFUNDED"].includes(st) && !reso) throw new Errore("PayPal segna un rimborso ma non ne dà i dettagli: controlla su PayPal.");
  return { stato: st, preso, resta: ["COMPLETED", "PARTIALLY_REFUNDED"].includes(st) ? Math.max(0, preso - reso) : 0, rimborsi, falliti: rimborsi.filter((x) => FALLITI.includes(T(x.status))).length, data: T(c.create_time), comm: c.seller_receivable_breakdown?.paypal_fee?.value, netto: c.seller_receivable_breakdown?.net_amount?.value };
}
const segna = (o: R, x: R, chi: R | null = null) => rpc("dg114_paypal_rimborso", { p_refund: T(x.id), p_capture: T(o.capture_id), p_importo: Number(x.amount?.value), p_stato: T(x.status) || "PENDING", p_commissione_resa: Number(x.seller_payable_breakdown?.paypal_fee?.value) || 0, p_quando: T(x.create_time) || null, p_chi: chi?.id || null, p_nome: chi?.nome || null });
/* porta nei conti ciò che PayPal dice: ripeterlo non registra due volte */
async function registra(o: R) {
  const x = await leggi(o); let nuovi = 0;
  for (const r of x.rimborsi) if ((await segna(o, r))?.nuovo) nuovi++;
  /* senza commissione letta l'incasso resta «da leggere» e si riprova */
  const comm = x.comm === undefined ? false : await rpc("dg114_paypal_incasso", { p_capture: T(o.capture_id), p_commissione: Number(x.comm), p_netto: Number(x.netto) || 0 });
  return { ...x, nuovi, comm: comm === true };
}
async function giro(tutti: boolean) {
  const L: R[] = await rpc("dg114_paypal_da_leggere", { p_booking: null, p_tutti: tutti }), out = { letti: 0, commissioni: 0, rimborsi: 0, problemi: 0 };
  for (const o of L || []) try { const x = await registra(o); out.letti++; if (x.comm) out.commissioni++; out.rimborsi += x.nuovi; } catch (e) { out.problemi++; console.error("dg114 giro", T(o.order_id), e instanceof Error ? e.message : e); }
  return out;
}

async function operatore(req: Request) {
  const t = T(req.headers.get("Authorization")).replace(/^Bearer\s+/i, ""); if (!t || t.startsWith("sb_")) return null;
  const u = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${t}` } }); if (!u.ok) return null;
  const id = T((await u.json().catch(() => ({})))?.id); if (!UUID.test(id)) return null;
  const [o] = await db(`operatori_gestionale?select=user_id,nome,username,ruolo&attivo=eq.true&user_id=eq.${id}`) || [];
  return o ? { id, nome: T(o.nome || o.username).split(/\s+/)[0] || "Operatore", admin: T(o.ruolo) === "admin" } : null;
}

const NO: [RegExp, string][] = [
  [/INSUFFICIENT_FUNDS|INSUFFICIENT_BALANCE/, "Il saldo PayPal non basta: ricarica il conto PayPal e riprova."],
  [/TIME_LIMIT|REFUND_NOT_ALLOWED|TRANSACTION_REFUSED/, "PayPal non accetta più questo rimborso: restituisci con un bonifico."],
  [/FULLY_REFUNDED|ALREADY_REFUNDED|AMOUNT_EXCEEDED/, "PayPal lo dà già per rimborsato: aggiorna la pagina."],
  [/NOT_AUTHORIZED|PERMISSION_DENIED/, "Il collegamento con PayPal non ha il permesso di rimborsare: va attivato «Refund» nell’app PayPal."]
];
async function rimborsa(b: string, atteso: number, chi: R) {
  const tutti: R[] = await db(`paypal_ordini?select=order_id,capture_id,prenotazione_id,stato,pagamento_id,pagato_at,ambiente&prenotazione_id=eq.${b}&capture_id=not.is.null`) || [];
  if (tutti.some((o) => o.stato === "ERRORE" || o.stato === "IN_ATTESA" || o.stato === "IN_CATTURA")) throw new Errore("C’è un pagamento online ancora da sistemare su questa prenotazione: controllalo prima di rimborsare.");
  const O = tutti.filter((o) => o.stato === "PAGATO" && o.ambiente === "live"); if (!O.length) throw new Errore("Questo cliente non ha pagato con PayPal.");
  const L: { o: R; x: Awaited<ReturnType<typeof registra>> }[] = []; for (const o of O) L.push({ o, x: await registra(o) });
  const Q = L.filter((l) => l.x.resta > 0), cifra = Q.reduce((a, l) => a + l.x.resta, 0);
  if (!cifra) throw new Errore("PayPal lo dà già per rimborsato: ho aggiornato i conti.");
  if (cifra !== atteso) throw new Errore(`PayPal può restituire ${(cifra / 100).toFixed(2).replace(".", ",")} €, non la cifra confermata: aggiorna e ricontrolla.`);
  if (Q.some((l) => Date.now() - Date.parse(l.x.data) > GIORNI * 864e5)) throw new Errore(`Sono passati più di ${GIORNI} giorni: PayPal non accetta più il rimborso. Restituisci con un bonifico.`);
  let reso = 0, attesa = false;
  for (const { o, x } of Q) {
    let r: R | null = null, incerto = false, motivo = "";
    try {
      const k = await pp("POST", `/v2/payments/captures/${encodeURIComponent(T(o.capture_id))}/refund`, { amount: { value: (x.resta / 100).toFixed(2), currency_code: "EUR" }, note_to_payer: "Rimborso DELGROSSO Viaggi" }, `dgrim-${T(o.capture_id)}-${x.resta}-${x.falliti}`);
      if (k.ok && T(k.data.id)) r = k.data; else { motivo = T(k.data.details?.[0]?.issue || k.data.name) || String(k.status); incerto = k.status >= 500 || k.ok; }
    } catch { incerto = true; }
    /* nessuna risposta chiara: si guarda su PayPal se il rimborso c'è, senza chiederlo di nuovo */
    if (!r && incerto) { const dopo = await leggi(o).catch(() => null), prima = new Set(x.rimborsi.map((z) => T(z.id))); r = dopo?.rimborsi.find((z) => !prima.has(T(z.id)) && !FALLITI.includes(T(z.status))) || null; }
    const fin = reso ? ` Erano già partiti ${(reso / 100).toFixed(2).replace(".", ",")} €.` : "";
    if (!r) { console.error("dg114 rimborso", T(o.capture_id), motivo || "senza risposta"); throw new Errore((incerto ? "PayPal non ha risposto in modo chiaro. Se riprovi non parte due volte, ma prima guarda su PayPal." : NO.find(([re]) => re.test(motivo))?.[1] || `PayPal ha rifiutato il rimborso (${motivo}).`) + fin, incerto ? 502 : 409); }
    if (FALLITI.includes(T(r.status))) { await segna(o, r, chi); throw new Errore("PayPal non è riuscito a fare il rimborso: i soldi non sono partiti." + fin); }
    const v = r.amount?.value ? r : { ...r, amount: { value: (x.resta / 100).toFixed(2), currency_code: "EUR" } };
    try { await segna(o, v, chi); } catch (e) { console.error("dg114 registrazione", T(r.id), e); throw new Errore("Il rimborso è partito su PayPal, ma non sono riuscito a segnarlo: si segna da solo entro un’ora. Non ripeterlo.", 502); }
    reso += x.resta; if (T(r.status) !== "COMPLETED") attesa = true;
  }
  return { reso: reso / 100, attesa };
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (req.method !== "POST") return J({ success: false, error: "Metodo non consentito" }, 405);
  const p: R = await req.json().catch(() => ({})), action = T(p.action);
  try {
    if (action === "giro") {
      if (!T(p.segreto) || await rpc("dg108_cron_ok", { p_token: T(p.segreto) }) !== true) return J({ success: false, error: "Richiesta non autorizzata" }, 403);
      const out = await giro(false); return J({ success: true, ...out, estratto: /reporting\/search/.test((await token()).scope), rimborsabile: /payments\/refund|payments\/payment/.test((await token()).scope) });
    }
    if (action !== "aggiorna" && action !== "rimborsa") return J({ success: false, error: "Azione non riconosciuta" }, 400);
    const chi = await operatore(req); if (!chi) return J({ success: false, error: "Riservato agli operatori." }, 403);
    if (action === "aggiorna") return J({ success: true, ...(await giro(true)) });
    if (!chi.admin) return J({ success: false, error: "Il rimborso lo può fare solo un amministratore." }, 403);
    const b = T(p.bookingId), c = Number(p.cent); if (!UUID.test(b) || !Number.isInteger(c) || c <= 0) return J({ success: false, error: "Rimborso non valido." }, 400);
    return J({ success: true, ...(await rimborsa(b, c, chi)) });
  } catch (e) {
    if (e instanceof Errore) return J({ success: false, error: e.message }, e.stato);
    console.error("dg114-paypal-conti", e instanceof Error ? e.message : e);
    return J({ success: false, error: "PayPal o il database non rispondono: riprova tra poco." }, 502);
  }
}
if (typeof Deno !== "undefined") Deno.serve(handle);
