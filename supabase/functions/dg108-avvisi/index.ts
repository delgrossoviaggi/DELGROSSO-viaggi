import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { newVapidKeys, sendPush } from "./push.ts";

// AVVISI SUL TELEFONO del gestionale (Web Push).
// - Operatori (con accesso): "chiave" (chiave pubblica), "iscrivi" / "togli" questo telefono, "stato", "prova".
// - Sito (senza accesso): "nuova" subito dopo una prenotazione, con il codice segreto della prenotazione:
//   avvisa tutti i telefoni iscritti, una volta sola e solo per prenotazioni fatte da meno di 30 minuti.
// Le chiavi VAPID stanno nel Vault del database (create qui la prima volta): non passano mai dalla chat.
const url = Deno.env.get("SUPABASE_URL") || "", key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const SUBJECT = "mailto:info@delgrossoviaggi.it";
const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json; charset=utf-8" };
const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const T = (x) => String(x ?? "").trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// solo i servizi push dei browser (Apple, Google, Mozilla, Microsoft)
const PUSH_HOST = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/i;

let VAPID = null;
async function vapid() {
  if (VAPID) return VAPID;
  let r = await sb.rpc("dg108_push_vapid");
  if (r.error) throw r.error;
  if (!r.data) {
    const k = await newVapidKeys();
    r = await sb.rpc("dg108_push_vapid_save", { p_public: k.publicKey, p_private: k.privateJwk });
    if (r.error) throw r.error;
  }
  if (!r.data || !r.data.public || !r.data.private) throw new Error("Chiavi degli avvisi non disponibili");
  return VAPID = { publicKey: r.data.public, privateJwk: r.data.private, subject: SUBJECT };
}
async function operator(req) {
  const token = T(req.headers.get("authorization")).replace(/^Bearer\s+/i, "");
  if (!token || token.startsWith("sb_publishable_")) return null;
  const u = await sb.auth.getUser(token);
  if (u.error || !u.data.user) return null;
  const op = await sb.from("operatori_gestionale").select("user_id,nome,username").eq("user_id", u.data.user.id).eq("attivo", true).maybeSingle();
  return op.error || !op.data ? null : op.data;
}
const validSub = (s) => {
  const ep = T(s && s.endpoint), p = T(s && s.keys && s.keys.p256dh), a = T(s && s.keys && s.keys.auth);
  try { const u = new URL(ep); if (u.protocol !== "https:" || !PUSH_HOST.test(u.hostname)) return null; } catch { return null; }
  return p.length > 20 && a.length > 10 ? { endpoint: ep, p256dh: p, auth: a } : null;
};
async function deliver(subs, payload) {
  const v = await vapid();
  let sent = 0, failed = 0;
  const errors = [];
  await Promise.all(subs.map(async (s) => {
    try {
      const r = await sendPush(s, payload, v);
      if (r.status >= 200 && r.status < 300) { sent++; await sb.from("push_subscriptions").update({ updated_at: new Date().toISOString() }).eq("id", s.id); return; }
      failed++; errors.push(r.status + " " + r.text);
      if (r.status === 404 || r.status === 410) await sb.from("push_subscriptions").update({ active: false }).eq("id", s.id);
    } catch (e) { failed++; errors.push(e instanceof Error ? e.message : String(e)); }
  }));
  if (errors.length) console.warn("dg108-avvisi", errors.slice(0, 5));
  return { sent, failed };
}
const dm = (d) => { const m = T(d).match(/^\d{4}-(\d{2})-(\d{2})/); return m ? m[2] + "/" + m[1] : ""; };
const nice = (s) => T(s).toLowerCase().replace(/(^|[\s'(-])\S/g, (c) => c.toUpperCase());
const tripLabel = (v) => nice(T(v && (v.titolo || v.destinazione) || "Viaggio").replace(/\s*[-–—]?\s*\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}.*$/, "").replace(/\s+[-–—]\s*$/, ""));

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (req.method !== "POST") return J({ success: false, error: "Metodo non consentito" }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const action = T(body.action);

    if (action === "nuova") {
      const id = T(body.bookingId);
      if (!UUID.test(id)) return J({ success: false, error: "ID non valido" }, 400);
      const r = await sb.from("prenotazioni").select("id,cliente,cliente_nome,posti,fermata_partenza,created_at,push_notified_at,viaggio_id,riserva_aziendale,confirmation_token").eq("id", id).maybeSingle();
      if (r.error) throw r.error;
      if (!r.data) return J({ success: false, error: "Prenotazione non trovata" }, 404);
      if (!T(r.data.confirmation_token) || T(body.token) !== T(r.data.confirmation_token)) return J({ success: false, error: "Richiesta non autorizzata" }, 403);
      const age = Date.now() - new Date(r.data.created_at).getTime();
      if (!Number.isFinite(age) || age < -60000 || age > 30 * 60 * 1000) return J({ success: false, error: "Prenotazione non recente" }, 403);
      if (r.data.riserva_aziendale || r.data.push_notified_at) return J({ success: true, alreadySent: true });
      const claim = await sb.from("prenotazioni").update({ push_notified_at: new Date().toISOString() }).eq("id", id).is("push_notified_at", null).select("id").maybeSingle();
      if (claim.error) throw claim.error;
      if (!claim.data) return J({ success: true, alreadySent: true });
      const tr = r.data.viaggio_id ? await sb.from("viaggi").select("titolo,destinazione,data_partenza,bis_parent_id").eq("id", r.data.viaggio_id).maybeSingle() : { data: null };
      const v = tr.data || {}, n = Number(r.data.posti) || 1;
      const who = nice(r.data.cliente_nome || r.data.cliente || "Cliente");
      const subs = await sb.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("active", true).not("user_id", "is", null);
      if (subs.error) throw subs.error;
      const payload = JSON.stringify({
        title: "Nuova prenotazione dal sito",
        body: `${who}: ${n} ${n === 1 ? "posto" : "posti"} per ${tripLabel(v)}${dm(v.data_partenza) ? " del " + dm(v.data_partenza) : ""}${T(r.data.fermata_partenza) ? ", sale a " + nice(r.data.fermata_partenza) : ""}`,
        tag: "pren-" + id,
        url: `/GESTIONALE/nuovo/#/viaggio/${r.data.viaggio_id}?tab=passeggeri&b=${id}`,
      });
      const res = await deliver(subs.data || [], payload);
      if (res.sent === 0 && res.failed > 0) await sb.from("prenotazioni").update({ push_notified_at: null }).eq("id", id);
      return J({ success: true, ...res, devices: (subs.data || []).length });
    }

    const op = await operator(req);
    if (!op) return J({ success: false, error: "Sessione operatore non valida" }, 401);
    const name = T(op.nome || op.username) || "Operatore";

    if (action === "chiave") return J({ success: true, publicKey: (await vapid()).publicKey });

    if (action === "iscrivi") {
      const s = validSub(body.subscription);
      if (!s) return J({ success: false, error: "Iscrizione del telefono non valida" }, 400);
      const row = { ...s, user_id: op.user_id, user_name: name, active: true, platform: T(body.platform).slice(0, 30) || null, user_agent: T(req.headers.get("user-agent")).slice(0, 300) || null, updated_at: new Date().toISOString() };
      const ex = await sb.from("push_subscriptions").select("id").eq("endpoint", s.endpoint).maybeSingle();
      if (ex.error) throw ex.error;
      const w = ex.data ? await sb.from("push_subscriptions").update(row).eq("id", ex.data.id) : await sb.from("push_subscriptions").insert(row);
      if (w.error) throw w.error;
      return J({ success: true });
    }
    if (action === "togli") {
      const ep = T(body.endpoint);
      if (!ep) return J({ success: false, error: "Telefono non indicato" }, 400);
      const w = await sb.from("push_subscriptions").update({ active: false, updated_at: new Date().toISOString() }).eq("endpoint", ep);
      if (w.error) throw w.error;
      return J({ success: true });
    }
    if (action === "stato") {
      const ep = T(body.endpoint);
      const all = await sb.from("push_subscriptions").select("endpoint,user_name,platform,active,updated_at").eq("active", true).not("user_id", "is", null);
      if (all.error) throw all.error;
      const list = all.data || [];
      return J({ success: true, attivo: !!ep && list.some((x) => x.endpoint === ep), telefoni: list.map((x) => ({ chi: x.user_name, tipo: x.platform, questo: x.endpoint === ep })) });
    }
    if (action === "prova") {
      const ep = T(body.endpoint);
      const subs = await sb.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("active", true).eq("endpoint", ep);
      if (subs.error) throw subs.error;
      if (!(subs.data || []).length) return J({ success: false, error: "Questo telefono non è iscritto agli avvisi" }, 404);
      const res = await deliver(subs.data, JSON.stringify({ title: "Avvisi attivi", body: `Ciao ${name.split(" ")[0]}! Da ora ti arriva un avviso a ogni prenotazione dal sito.`, tag: "prova", url: "/GESTIONALE/nuovo/#/oggi" }));
      return J({ success: res.sent > 0, ...res, error: res.sent ? undefined : "L'avviso non è partito: riprova tra poco" });
    }
    return J({ success: false, error: "Azione sconosciuta" }, 400);
  } catch (e) {
    console.error("dg108-avvisi", e);
    return J({ success: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
