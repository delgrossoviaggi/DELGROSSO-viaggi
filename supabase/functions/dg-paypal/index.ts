// DG 23/12/2026 — Pagamenti online dal sito con PayPal: conto PayPal, carte (anche prepagate), Apple Pay, Google Pay.
// Regole di sicurezza:
//  * l'importo lo calcola il database (quello che manca da pagare): il browser non può sceglierlo;
//  * ogni chiamata del sito porta il codice segreto della prenotazione (confirmation_token);
//  * l'esito si legge sempre da PayPal con le nostre credenziali, mai da quello che dice il browser o il webhook;
//  * le credenziali stanno nei secret della funzione: PAYPAL_CLIENT_ID, PAYPAL_CLIENT_SECRET, PAYPAL_ENV (live|sandbox).
//    Senza credenziali la funzione risponde «non attivo» e il sito continua a mostrare solo il pagamento in contanti.
// Azioni: config, create, capture (dal sito), sync (dal gestionale, solo operatori), webhook PayPal (event_type).

type R = Record<string, any>;
const env = (k: string) => (typeof Deno !== "undefined" ? Deno.env.get(k) : undefined) || "";
const SB_URL = env("SUPABASE_URL");
const SB_KEY = env("SUPABASE_SERVICE_ROLE_KEY");
// Credenziali: dai secret della funzione oppure, se mancano, da quelle che Nicola incolla nel gestionale (Vault).
let PP_ID = "", PP_SECRET = "", PP_ENV = "live", PP_API = "https://api-m.paypal.com", ENABLED = false;
// Pagamento online obbligatorio per le prenotazioni dal sito (regola salvata nel gestionale) e minuti per pagare.
let OBBL = false, MINUTI = 20;
let credAt = 0;
let tok: { v: string; exp: number } | null = null;
async function loadCreds(force = false) {
  if (!force && Date.now() - credAt < 60000) return;
  let id = env("PAYPAL_CLIENT_ID").trim(), sec = env("PAYPAL_CLIENT_SECRET").trim(), amb = env("PAYPAL_ENV").trim().toLowerCase();
  if ((!id || !sec) && SB_URL && SB_KEY) {
    try { const d = await rpc("dg_paypal_credentials", {}); id = T(d?.client_id); sec = T(d?.secret); amb = T(d?.ambiente).toLowerCase(); OBBL = d?.obbligatorio === true; MINUTI = Number(d?.minuti) || 20; } catch (e) { console.error("credenziali", e); }
  } else if (SB_URL && SB_KEY) {
    try { const d = await rpc("dg_paypal_credentials", {}); OBBL = d?.obbligatorio === true; MINUTI = Number(d?.minuti) || 20; } catch (e) { console.error("regola obbligo", e); }
  }
  const env2 = amb === "sandbox" ? "sandbox" : "live";
  if (id !== PP_ID || sec !== PP_SECRET || env2 !== PP_ENV) tok = null;
  PP_ID = id; PP_SECRET = sec; PP_ENV = env2;
  PP_API = PP_ENV === "sandbox" ? "https://api-m.sandbox.paypal.com" : "https://api-m.paypal.com";
  ENABLED = !!(PP_ID && PP_SECRET && SB_URL && SB_KEY);
  credAt = Date.now();
}

const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json; charset=utf-8" };
const J = (d: unknown, s = 200) => new Response(JSON.stringify(d), { status: s, headers: H });
const SITO = "https://www.delgrossoviaggi.it";
const T = (v: unknown) => String(v ?? "").trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER = /^[A-Z0-9]{8,40}$/;

const MSG: R = {
  PRENOTAZIONE_NON_TROVATA: "Prenotazione non trovata.",
  ORDINE_NON_TROVATO: "Pagamento non trovato. Ricarica la pagina e riprova.",
  ANNULLATA: "Questa prenotazione è stata annullata: il pagamento non è possibile.",
  PARTITA: "Il viaggio è già partito: il pagamento online non è più possibile.",
  GIA_PAGATA: "Questa prenotazione risulta già pagata.",
  SCADUTA: "Il tempo per pagare è scaduto: la prenotazione è stata annullata e i posti sono tornati liberi. Prenota di nuovo.",
  IN_CORSO: "Il pagamento è già in corso: attendi qualche secondo.",
  IN_ATTESA: "PayPal sta verificando il pagamento: riceverai la conferma appena è approvato.",
  RIFIUTATO: "Il pagamento non è andato a buon fine. Prova con un altro metodo.",
  REGISTRAZIONE: "Il pagamento è arrivato ma non siamo riusciti a registrarlo: ti contattiamo noi, non pagare di nuovo.",
};
// Rifiuti di PayPal (codice «issue») spiegati al cliente. PAYEE_* = problema sul conto PayPal di DELGROSSO.
const rifiuto = (issue: string) => issue.startsWith("PAYEE_")
  ? "Il pagamento online ha un problema tecnico: scrivici su WhatsApp al 320 881 5899, ti aiutiamo noi."
  : issue === "ORDER_NOT_APPROVED" ? "Pagamento non completato. Riprova."
  : "PayPal ha rifiutato il pagamento: il posto non è ancora confermato. Prova con un’altra carta o con PayPal, oppure scrivici su WhatsApp al 320 881 5899.";
const METODI = ["paypal", "card", "applepay", "googlepay"];
const metodoDi = (v: unknown) => METODI.includes(T(v)) ? T(v) : "?";
const pulito = (v: unknown, n: number) => T(v).replace(/[^\p{L}\p{N} _.,:;()/'-]/gu, " ").slice(0, n);
const msg = (m: string) => MSG[m] || "Pagamento non riuscito. Riprova o usa un altro metodo.";

/* ---------- database (solo il servizio può usare queste funzioni) ---------- */
async function rpc(name: string, args: R) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${name}`, { method: "POST", headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}`, "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(args) });
  const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = t; }
  if (!r.ok) throw new Error(`Database ${name}: ${r.status} ${typeof d === "string" ? d : d?.message || ""}`.slice(0, 300));
  return d;
}

/* ---------- PayPal ---------- */
async function ppToken() {
  if (tok && tok.exp > Date.now() + 60000) return tok.v;
  const r = await fetch(`${PP_API}/v1/oauth2/token`, { method: "POST", headers: { Authorization: "Basic " + btoa(`${PP_ID}:${PP_SECRET}`), "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: "grant_type=client_credentials" });
  const d = await r.json().catch(() => null);
  if (!r.ok || !d?.access_token) throw new Error(`PayPal: accesso non riuscito (${r.status}). Controlla Client ID e Secret.`);
  tok = { v: d.access_token, exp: Date.now() + Number(d.expires_in || 300) * 1000 };
  return tok.v;
}
async function pp(method: string, path: string, body?: unknown, requestId?: string) {
  const h: R = { Authorization: `Bearer ${await ppToken()}`, "Content-Type": "application/json", Accept: "application/json", Prefer: "return=representation" };
  if (requestId) h["PayPal-Request-Id"] = requestId;
  const r = await fetch(`${PP_API}${path}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let d: any = null; try { d = t ? JSON.parse(t) : null; } catch { d = { raw: t }; }
  return { ok: r.ok, status: r.status, data: d || {} };
}
const issueOf = (d: R) => T(d?.details?.[0]?.issue || d?.name);
function fonteOf(order: R, fallback = "") {
  const ps = order?.payment_source || {};
  if (ps.apple_pay) return "applepay";
  if (ps.google_pay) return "googlepay";
  if (ps.card) return "card";
  if (ps.paypal) return "paypal";
  return ["paypal", "card", "applepay", "googlepay"].includes(fallback) ? fallback : "";
}
function captureOf(order: R) {
  const c = order?.purchase_units?.[0]?.payments?.captures?.[0];
  if (!c) return null;
  return { id: T(c.id), status: T(c.status).toUpperCase(), amount: Number(c.amount?.value), currency: T(c.amount?.currency_code) };
}

/* Registra l'esito leggendo l'ordine da PayPal. */
async function record(orderId: string, order: R, fallbackFonte = "") {
  const c = captureOf(order);
  if (!c) return { success: false, error: msg("RIFIUTATO") };
  if (c.currency && c.currency !== "EUR") {
    await rpc("dg_paypal_fail", { p_order_id: orderId, p_stato: "ERRORE", p_errore: `Valuta inattesa ${c.currency}` });
    return { success: false, error: msg("REGISTRAZIONE") };
  }
  const d = await rpc("dg_paypal_complete", { p_order_id: orderId, p_capture_id: c.id, p_importo: c.amount, p_fonte: fonteOf(order, fallbackFonte), p_stato: c.status });
  if (d?.ok) return { success: true, importo: Number(d.importo), ricevuta: d.ricevuta || "", gia: !!d.gia, fonte: fonteOf(order, fallbackFonte) };
  if (/^(DECLINED|FAILED)$/.test(T(c.status))) {
    // carta rifiutata: si salva il codice della banca e l'esito della verifica, mai i dati della carta
    const cap = order?.purchase_units?.[0]?.payments?.captures?.[0], r = cap?.processor_response || {}, a = order?.payment_source?.card?.authentication_result;
    const perche = `${c.status} / banca ${T(r.response_code) || "-"} cvv ${T(r.cvv_code) || "-"} avs ${T(r.avs_code) || "-"} avviso ${T(r.payment_advice_code) || "-"} / verifica ${a ? `${T(a.three_d_secure?.enrollment_status) || "-"}/${T(a.three_d_secure?.authentication_status) || "-"}/${T(a.liability_shift) || "-"}` : "non fatta"} / motivo ${T(cap?.status_details?.reason) || "-"}`;
    await rpc("dg_paypal_fail", { p_order_id: orderId, p_stato: "RIFIUTATO", p_errore: perche });
    console.warn("diario carta-rifiutata", "ordine", orderId, perche);
    return { success: false, retry: true, error: "La carta è stata rifiutata: il pagamento non è avvenuto. Riprova con un’altra carta, oppure usa uno degli altri pulsanti." };
  }
  return { success: false, attesa: d?.motivo === "IN_ATTESA", error: msg(d?.motivo) };
}

/* Carta scritta sul sito: esito della verifica della banca (3D Secure). Si incassa solo nei casi in cui PayPal consiglia di procedere:
   titolare verificato, oppure carta o banca che non prevedono la verifica. Nessun dato = verifica non richiesta. */
export function verificaBanca(order: R): boolean {
  const a = order?.payment_source?.card?.authentication_result;
  if (!a) return true;
  const shift = T(a.liability_shift).toUpperCase(), enr = T(a.three_d_secure?.enrollment_status).toUpperCase(), aut = T(a.three_d_secure?.authentication_status).toUpperCase();
  if (enr === "Y") return (aut === "Y" || aut === "A") && (shift === "POSSIBLE" || shift === "YES");
  return ["N", "U", "B"].includes(enr) && shift === "NO";
}

/* Incassa un ordine approvato dal cliente. bookingId/token null = chiamata interna (webhook o controllo dal gestionale). */
async function finalize(orderId: string, bookingId: string | null, token: string | null, fonte = "") {
  const cl = await rpc("dg_paypal_claim", { p_order_id: orderId, p_booking: bookingId, p_token: token });
  if (!cl?.ok) return { success: false, error: msg(cl?.motivo), motivo: cl?.motivo };
  if (cl.gia) return { success: true, gia: true, importo: Number(cl.importo), ricevuta: cl.ricevuta || "" };
  const prima = await pp("GET", `/v2/checkout/orders/${orderId}`);
  if (prima.ok && !verificaBanca(prima.data)) {
    await rpc("dg_paypal_fail", { p_order_id: orderId, p_stato: "CREATO", p_errore: `VERIFICA_BANCA_NON_RIUSCITA / metodo ${metodoDi(fonte)}` });
    console.error("verifica della banca non riuscita", orderId);
    return { success: false, retry: true, error: "La tua banca non ha confermato il pagamento: non è stato incassato nulla. Riprova e approva la richiesta della banca, oppure usa un’altra carta." };
  }
  let cap = await pp("POST", `/v2/checkout/orders/${orderId}/capture`, {}, `dgcap-${orderId}-${crypto.randomUUID()}`);
  if (!cap.ok) {
    const issue = issueOf(cap.data);
    if (issue === "INSTRUMENT_DECLINED" || issue === "PAYER_ACTION_REQUIRED") {
      await rpc("dg_paypal_fail", { p_order_id: orderId, p_stato: "CREATO", p_errore: `${issue} / metodo ${metodoDi(fonte)} / debug ${T(cap.data?.debug_id) || "-"}` });
      return { success: false, retry: true, error: "Il pagamento è stato rifiutato. Prova con un altro metodo o un’altra carta." };
    }
    // Esito incerto o già incassato: si chiede a PayPal com'è davvero l'ordine.
    const g = await pp("GET", `/v2/checkout/orders/${orderId}`);
    if (g.ok && T(g.data.status) === "COMPLETED") cap = g;
    else {
      const st = T(g.data?.status);
      await rpc("dg_paypal_fail", { p_order_id: orderId, p_stato: st === "VOIDED" ? "RIFIUTATO" : "CREATO", p_errore: `${issue || "capture " + cap.status}${st ? " / ordine " + st : ""} / metodo ${metodoDi(fonte)} / debug ${T(cap.data?.debug_id) || "-"}` });
      console.error("capture rifiutata", orderId, issue || cap.status, metodoDi(fonte), T(cap.data?.debug_id));
      return { success: false, error: rifiuto(issue) };
    }
  }
  return await record(orderId, cap.data, fonte);
}

async function operatore(req: Request) {
  const t = T(req.headers.get("Authorization")).replace(/^Bearer\s+/i, "");
  if (!t || t.startsWith("sb_")) return false;
  const u = await fetch(`${SB_URL}/auth/v1/user`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${t}` } });
  if (!u.ok) return false;
  const id = T((await u.json().catch(() => ({})))?.id);
  if (!UUID.test(id)) return false;
  const q = await fetch(`${SB_URL}/rest/v1/operatori_gestionale?select=user_id&attivo=eq.true&user_id=eq.${id}`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` } });
  const rows = await q.json().catch(() => []);
  return q.ok && Array.isArray(rows) && rows.length > 0;
}

/* Chi approva su PayPal e chiude senza tornare sul sito: a ogni visita (al massimo ogni 2 minuti) si ricontrollano gli ordini aperti. */
let syncAt = 0;
function recupera() {
  if (!ENABLED || Date.now() - syncAt < 120000) return;
  syncAt = Date.now();
  const lavoro = sync().then((r) => { if (r.pagati.length || r.problemi.length) console.warn("diario recupero", "pagati", r.pagati.length, "problemi", r.problemi.length); }).catch((e) => console.error("recupero", e));
  try { (globalThis as any).EdgeRuntime?.waitUntil(lavoro); } catch { /* senza EdgeRuntime il lavoro continua da solo */ }
}

/* ATTESTAZIONE: cosa risulta a PayPal, adesso, per una prenotazione. Sola lettura: non incassa e non modifica niente.
   Della carta solo circuito e ultime 4 cifre, come nelle ricevute. Se PayPal non risponde si dà errore: mai un esito indovinato. */
async function attesta(bookingId: string) {
  const q = await fetch(`${SB_URL}/rest/v1/paypal_ordini?select=order_id,capture_id,stato,errore,fonte,created_at,ambiente&prenotazione_id=eq.${bookingId}&order=created_at.asc&limit=50`, { headers: { apikey: SB_KEY, Authorization: `Bearer ${SB_KEY}` } });
  const rows = await q.json().catch(() => null);
  if (!q.ok || !Array.isArray(rows)) return { success: false, error: "Non riesco a leggere gli ordini: riprova." };
  const soldi = (a: R) => ({ importo: Number(a?.value) || 0, valuta: T(a?.currency_code) });
  const inc = (c: R) => ({ id: T(c.id), stato: T(c.status).toUpperCase(), ...soldi(c.amount), data: T(c.create_time), commissione: Number(c.seller_receivable_breakdown?.paypal_fee?.value) || 0, netto: Number(c.seller_receivable_breakdown?.net_amount?.value) || 0, codice: T(c.processor_response?.response_code), motivo: T(c.status_details?.reason) });
  const ordini: R[] = [];
  for (const o of rows) {
    if (T(o.ambiente) !== PP_ENV || !ORDER.test(T(o.order_id))) continue;
    const base = { ordine: o.order_id, creato: o.created_at, registrato: T(o.stato), nota: T(o.errore) };
    const g = await pp("GET", `/v2/checkout/orders/${o.order_id}`);
    if (g.ok) {
      if (T(g.data.purchase_units?.[0]?.custom_id) !== bookingId) return { success: false, error: "Un ordine PayPal non corrisponde alla prenotazione: controlla in PayPal." };
      const pay = g.data.purchase_units[0].payments || {}, card = g.data.payment_source?.card;
      ordini.push({ ...base, stato: T(g.data.status), metodo: fonteOf(g.data, T(o.fonte)), carta: card?.last_digits ? `${T(card.brand)} ${T(card.last_digits)}`.trim() : "", incassi: (pay.captures || []).map(inc), rimborsi: (pay.refunds || []).map((x: R) => ({ id: T(x.id), stato: T(x.status), ...soldi(x.amount), data: T(x.create_time) })) });
    } else if (g.status === 404 && T(o.capture_id)) {
      const c = await pp("GET", `/v2/payments/captures/${encodeURIComponent(T(o.capture_id))}`);
      if (!c.ok) return { success: false, error: "PayPal non risponde: riprova tra poco." };
      ordini.push({ ...base, stato: "COMPLETED", metodo: T(o.fonte), carta: "", incassi: [inc(c.data)], rimborsi: [] });
    } else if (g.status === 404) ordini.push({ ...base, stato: "SCADUTO", metodo: T(o.fonte), carta: "", incassi: [], rimborsi: [] });
    else return { success: false, error: "PayPal non risponde: riprova tra poco." };
  }
  return { success: true, letto: new Date().toISOString(), ordini };
}

/* Controllo degli ordini rimasti a metà (cliente che chiude la pagina dopo aver approvato, rete che cade…). */
async function sync() {
  const open: R[] = await rpc("dg_paypal_open_orders", {});
  const out = { controllati: 0, pagati: [] as R[], problemi: [] as R[] };
  for (const o of open || []) {
    if (T(o.ambiente) !== PP_ENV) continue;
    out.controllati++;
    const g = await pp("GET", `/v2/checkout/orders/${o.order_id}`);
    if (!g.ok) { if (g.status === 404) await rpc("dg_paypal_fail", { p_order_id: o.order_id, p_stato: "RIFIUTATO", p_errore: "Ordine scaduto su PayPal" }); continue; }
    const st = T(g.data.status);
    let r: R | null = null;
    if (st === "COMPLETED") r = await record(o.order_id, g.data);
    else if (st === "APPROVED") r = await finalize(o.order_id, null, null);
    else if (st === "VOIDED") await rpc("dg_paypal_fail", { p_order_id: o.order_id, p_stato: "RIFIUTATO", p_errore: "Annullato su PayPal" });
    else if (Date.now() - Date.parse(o.created_at) > 6 * 3600 * 1000 && T(o.stato) === "CREATO") await rpc("dg_paypal_fail", { p_order_id: o.order_id, p_stato: "RIFIUTATO", p_errore: "Pagamento non completato dal cliente" });
    if (r?.success && !r.gia) out.pagati.push({ cliente: o.cliente, importo: r.importo, ricevuta: r.ricevuta });
    else if (r && !r.success) out.problemi.push({ cliente: o.cliente, importo: o.importo, errore: r.error });
  }
  return out;
}

async function webhook(p: R) {
  const ev = T(p.event_type), res = p.resource || {};
  let orderId = "";
  if (ev === "CHECKOUT.ORDER.APPROVED" || ev === "CHECKOUT.ORDER.COMPLETED") orderId = T(res.id);
  else if (ev.startsWith("PAYMENT.CAPTURE.")) orderId = T(res.supplementary_data?.related_ids?.order_id);
  if (!ORDER.test(orderId)) return { ok: true, ignorato: ev };
  const g = await pp("GET", `/v2/checkout/orders/${orderId}`);
  if (!g.ok) return { ok: true, ignorato: "ordine non leggibile" };
  const st = T(g.data.status);
  try {
    if (st === "APPROVED") await finalize(orderId, null, null);
    else if (st === "COMPLETED") await record(orderId, g.data);
  } catch (e) { console.error("webhook", orderId, e); }
  return { ok: true };
}

/* APPLE PAY E GOOGLE PAY SUL SITO: registra il dominio del sito per Apple Pay sul conto PayPal Business
   (senza dominio registrato Apple Pay risponde «non disponibile») e legge come è finito l'ultimo pagamento rimasto a metà.
   Il dominio è fisso: nessun dato arriva dal browser; se è già registrato non fa niente. Solo operatori. */
const WALLET_DOMAINS = ["www.delgrossoviaggi.it"];
let walletAt = 0;
async function wallet() {
  if (Date.now() - walletAt < 20000) return { success: false, error: "Riprova tra qualche secondo." };
  walletAt = Date.now();
  const g = await pp("GET", "/v1/customer/wallet-domains?provider_type=APPLE_PAY&page_size=50");
  const list = (g.data?.wallet_domains || g.data?.domains || []).map((x: R) => T(x?.domain?.name || x?.name).toLowerCase()).filter(Boolean);
  const out: R = { success: true, elenco: g.ok ? "ok" : `${g.status} ${issueOf(g.data) || T(g.data?.message).slice(0, 160)}`, registrati: list, nuovi: [] };
  for (const d of WALLET_DOMAINS) {
    if (list.includes(d)) continue;
    const r = await pp("POST", "/v1/customer/wallet-domains", { provider_type: "APPLE_PAY", domain: { name: d } });
    out.nuovi.push({ dominio: d, esito: r.ok ? "registrato" : `${r.status} ${issueOf(r.data) || T(r.data?.message).slice(0, 200)}`, dettaglio: r.ok ? undefined : JSON.stringify(r.data?.details || r.data).slice(0, 300) });
  }
  /* l'ultimo ordine rimasto «CREATO» sul sito: che metodo aveva scelto il cliente e cosa ha risposto PayPal */
  const open = await rpc("dg_paypal_open_orders", {}).catch(() => []);
  const last = (Array.isArray(open) ? open : []).sort((a: R, b: R) => String(b.created_at).localeCompare(String(a.created_at)))[0];
  if (last && ORDER.test(T(last.order_id))) {
    const o = await pp("GET", `/v2/checkout/orders/${last.order_id}`);
    out.ultimo = { stato: T(o.data?.status) || `${o.status}`, metodo: Object.keys(o.data?.payment_source || {}).join(",") || "nessuno" };
  }
  return out;
}

export async function handle(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (req.method !== "POST") return J({ success: false, error: "Metodo non consentito" }, 405);
  let p: R = {};
  try { p = await req.json(); } catch { return J({ success: false, error: "Richiesta non valida" }, 400); }
  try {
    const action = T(p.action);
    await loadCreds(action === "check");
    if (p.event_type) return J(ENABLED ? await webhook(p) : { ok: true, ignorato: "non attivo" });
    if (action === "config") {
      if (!ENABLED) return J({ success: true, enabled: false });
      const out: R = { success: true, enabled: true, clientId: PP_ID, env: PP_ENV, currency: "EUR", obbligatorio: OBBL, minuti: MINUTI };
      const b = T(p.bookingId), t = T(p.token);
      if (UUID.test(b) && t) {
        const d = await rpc("dg_paypal_prepare", { p_booking: b, p_token: t });
        out.payable = !!d?.ok; out.importo = d?.ok ? Number(d.importo) : 0; if (!d?.ok) { out.motivo = d?.motivo; out.message = msg(d?.motivo); }
        // per la pagina «paga con il link»: gita, data e posti, e il codice della prenotazione (solo con il codice segreto giusto)
        if (d?.ok) { out.descrizione = T(d.descrizione); out.codice = T(d.codice); }
        if (d?.scade_alle) out.scadeAlle = d.scade_alle;
      } else recupera();
      return J(out);
    }
    if (action === "check") {
      // Prova del collegamento dal gestionale: chiede l'accesso a PayPal con le chiavi salvate.
      if (!await operatore(req)) return J({ success: false, error: "Riservato agli operatori." }, 403);
      if (!ENABLED) return J({ success: false, error: "Le chiavi PayPal non risultano salvate: incollale di nuovo e premi Salva." });
      tok = null;
      try { await ppToken(); return J({ success: true, env: PP_ENV, clientId: PP_ID.slice(0, 6) + "…" }); }
      catch { return J({ success: false, error: "PayPal non accetta queste chiavi. Controlla di aver copiato Client ID e chiave segreta dell'app Live." }); }
    }
    if (!ENABLED) return J({ success: false, error: "Pagamento online non attivo." }, 503);
    if (action === "create") {
      const b = T(p.bookingId), t = T(p.token);
      if (!UUID.test(b) || !t) return J({ success: false, error: "Prenotazione mancante." }, 400);
      const d = await rpc("dg_paypal_prepare", { p_booking: b, p_token: t });
      if (!d?.ok) return J({ success: false, error: msg(d?.motivo), motivo: d?.motivo }, 409);
      const amount = Number(d.importo).toFixed(2);
      const o = await pp("POST", "/v2/checkout/orders", {
        intent: "CAPTURE",
        purchase_units: [{ reference_id: b, custom_id: b, description: T(d.descrizione).slice(0, 120) || "Viaggio DELGROSSO", amount: { currency_code: "EUR", value: amount } }],
        // carta scritta sul sito: la banca verifica il titolare quando la legge lo richiede (PSD2)
        // carta sulla pagina intera di PayPal: il cliente lascia il sito, paga e torna su paga.html (niente finestre sopra la pagina)
        ...(p.pagina === true
          ? { payment_source: { paypal: { experience_context: { brand_name: "DELGROSSO VIAGGI", locale: "it-IT", landing_page: "GUEST_CHECKOUT", shipping_preference: "NO_SHIPPING", user_action: "PAY_NOW", return_url: `${SITO}/paga.html?ritorno=1`, cancel_url: `${SITO}/paga.html?annullato=1` } } } }
          : p.carta === true
          ? { payment_source: { card: { attributes: { verification: { method: "SCA_ALWAYS" } }, experience_context: { shipping_preference: "NO_SHIPPING", return_url: "https://www.delgrossoviaggi.it/prenota.html", cancel_url: "https://www.delgrossoviaggi.it/prenota.html" } } } }
          : { application_context: { brand_name: "DELGROSSO VIAGGI", locale: "it-IT", shipping_preference: "NO_SHIPPING", user_action: "PAY_NOW" } }),
      }, `dgord-${b}-${crypto.randomUUID()}`);
      if (!o.ok || !ORDER.test(T(o.data.id))) { console.error("create", o.status, JSON.stringify(o.data).slice(0, 400)); return J({ success: false, error: "PayPal non risponde. Riprova tra poco." }, 502); }
      await rpc("dg_paypal_order_new", { p_order_id: o.data.id, p_booking: b, p_importo: Number(amount), p_ambiente: PP_ENV });
      const vai = p.pagina === true ? T((o.data.links || []).find((l: R) => l?.rel === "payer-action" || l?.rel === "approve")?.href) : "";
      console.info("ordine creato", o.data.id, metodoDi(p.source), p.pagina === true ? (vai ? "pagina PayPal" : "pagina PayPal senza link") : "");
      return J({ success: true, orderId: o.data.id, importo: Number(amount), ...(/^https:\/\/www\.(sandbox\.)?paypal\.com\//.test(vai) ? { vai } : {}) });
    }
    if (action === "ritorno") {
      // Il cliente torna dalla pagina di PayPal (o riapre il sito dopo aver approvato), anche da un altro browser: si incassa solo un ordine
      // creato da noi e già approvato da chi paga. L'esito lo dice PayPal; non si restituiscono dati della prenotazione.
      const id = T(p.orderId);
      if (!ORDER.test(id)) return J({ success: false, error: "Dati del pagamento mancanti." }, 400);
      const g = await pp("GET", `/v2/checkout/orders/${id}`), st = g.ok ? T(g.data.status) : "";
      console.warn("diario ritorno", "ordine", id, "stato", st || g.status);
      if (st === "COMPLETED" || st === "APPROVED") {
        const r: R = st === "COMPLETED" ? await record(id, g.data, "card") : await finalize(id, null, null, "card");
        // «fermo»: esito incerto, il sito non deve proporre un secondo pagamento
        return J(r.success ? r : { ...r, fermo: r.motivo === "IN_CORSO" || r.error === msg("REGISTRAZIONE") });
      }
      return J({ success: false, daPagare: true, error: "Il pagamento non è stato completato: non è stato preso nulla. Puoi riprovare." });
    }
    if (action === "report") {
      // Errore visto dal cliente nella finestra di PayPal (qui altrimenti non arriva): si scrive solo nei log, senza dati personali.
      const b = T(p.bookingId), t = T(p.token);
      if (!UUID.test(b) || !t) return J({ success: false }, 400);
      const d = await rpc("dg_paypal_prepare", { p_booking: b, p_token: t });
      if (d?.motivo === "PRENOTAZIONE_NON_TROVATA") return J({ success: false }, 404);
      const ev = /^[a-z-]{3,30}$/.test(T(p.evento)) ? T(p.evento) : "errore", oid = ORDER.test(T(p.orderId)) ? T(p.orderId) : "";
      let stato = "";
      if (oid && ["errore", "banca-chiusa", "carta-senza-esito", "finestra-chiusa"].includes(ev)) {
        // cosa dice PayPal di quell'ordine: stato ed esito della verifica della banca, senza dati della carta
        const g = await pp("GET", `/v2/checkout/orders/${oid}`).catch(() => null);
        const a = g?.data?.payment_source?.card?.authentication_result;
        if (g?.ok && T(g.data?.purchase_units?.[0]?.custom_id) === b) stato = ` / PayPal: ${T(g.data.status)}${a ? ` verifica ${T(a.three_d_secure?.enrollment_status) || "-"}/${T(a.three_d_secure?.authentication_status) || "-"}/${T(a.liability_shift) || "-"}` : ""}`;
      }
      console.warn(`diario ${ev === "errore" ? "errore nel browser" : ev}`, "prenotazione", b.slice(0, 8), "metodo", metodoDi(p.source), "ordine", oid || "-", pulito(p.dettaglio, 200) + stato);
      return J({ success: true });
    }
    if (action === "capture") {
      const b = T(p.bookingId), t = T(p.token), id = T(p.orderId);
      if (!UUID.test(b) || !t || !ORDER.test(id)) return J({ success: false, error: "Dati del pagamento mancanti." }, 400);
      return J(await finalize(id, b, t, T(p.source)));
    }
    if (action === "wallet") {
      // Solo operatori, dal gestionale (Soldi, Conti, «Attiva Apple Pay sul sito»).
      if (!await operatore(req)) return J({ success: false, error: "Riservato agli operatori." }, 403);
      return J(await wallet());
    }
    if (action === "attesta") {
      if (!await operatore(req)) return J({ success: false, error: "Riservato agli operatori." }, 403);
      if (!UUID.test(T(p.bookingId))) return J({ success: false, error: "Prenotazione non valida." }, 400);
      return J(await attesta(T(p.bookingId)));
    }
    if (action === "sync") {
      if (!await operatore(req)) return J({ success: false, error: "Riservato agli operatori." }, 403);
      return J({ success: true, ...(await sync()) });
    }
    return J({ success: false, error: "Azione non riconosciuta" }, 400);
  } catch (e) {
    console.error("dg-paypal", e);
    return J({ success: false, error: "Pagamento online momentaneamente non disponibile. Riprova tra poco." }, 500);
  }
}

if (typeof Deno !== "undefined") Deno.serve(handle);
