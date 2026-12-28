import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { newVapidKeys, sendPush } from "./push.ts";

// AVVISI SUL TELEFONO del gestionale (Web Push).
// - Operatori (con accesso): "chiave" (chiave pubblica), "iscrivi" / "togli" questo telefono, "stato", "prova",
//   "impostazioni" (tutte le fermate o solo le proprie; riepilogo della sera sì/no), "sera" (riepilogo adesso, solo a sé).
// - Lista d'attesa dal sito: "attesa", chiamata da dg107-attesa-sito con la chiave di servizio.
// - Preventivo dal sito: "preventivo", con id e codice del preventivo appena creato.
// - Riepilogo della sera: "sera" alle 20, chiamata dal database (pg_cron) con il codice segreto del Vault.
// - Sito (senza accesso): "nuova" subito dopo una prenotazione, con il codice segreto della prenotazione:
//   avvisa tutti i telefoni iscritti, una volta sola e solo per prenotazioni fatte da meno di 30 minuti.
//   La chiama anche il database, per ogni prenotazione: dal sito o dal gestionale.
// - Pagamenti: "pagamento", chiamata dal database a ogni pagamento registrato; "pagata", dal sito dopo il pagamento online.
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
const SMALL = new Set(["di", "da", "del", "della", "dei", "delle", "e", "a", "al", "alla", "in", "per", "la", "le", "il", "lo", "con", "su"]);
const nice = (s) => T(s).replace(/\bg\.?\s*co\b\.?/i, "Garganico").toLowerCase().split(/\s+/).map((w, i) => i && SMALL.has(w) ? w : w.replace(/(^|['(-])\S/g, (c) => c.toUpperCase())).join(" ");
const tripLabel = (v) => nice(T(v && (v.titolo || v.destinazione) || "Viaggio").replace(/\s*[-–—]?\s*\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}.*$/, "").replace(/\s+[-–—]\s*$/, ""));

/* di chi è la fermata: San Severo, Foggia, Apricena, Lesina → Raffaele; San Nicandro → Nicola; altre: tutti e due */
function ownersOf(stop) {
  const s = T(stop).toLowerCase(), n = /nicandro/.test(s), r = /severo|foggia|apricena|lesina/.test(s);
  return n && !r ? ["nicola"] : r && !n ? ["raffaele"] : ["nicola", "raffaele"];
}
const firstName = (x) => T(x).toLowerCase().split(/\s+/)[0] || "";
async function phones(stop = null) {
  const r = await sb.from("push_subscriptions").select("id,endpoint,p256dh,auth,user_id,user_name,filtro,riepilogo").eq("active", true).not("user_id", "is", null);
  if (r.error) throw r.error;
  const own = stop === null ? null : ownersOf(stop);
  return (r.data || []).filter((x) => !own || x.filtro !== "mie" || own.includes(firstName(x.user_name)));
}
const romeDay = (d = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(d);
const romeHour = () => Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Rome", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
const addDay = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const eur = (x) => (Math.round(x * 100) / 100).toLocaleString("it-IT", { minimumFractionDigits: x % 1 ? 2 : 0, maximumFractionDigits: 2 }) + " €";
const live = (b) => !/annull|cancel|eliminat/i.test(T(b.stato));
const hh = (t) => { const m = T(t).match(/^(\d{1,2}):(\d{2})/); return m && Number(m[1]) >= 3 ? Number(m[1]) + ":" + m[2] : ""; };
/* il riepilogo di oggi, con quanto ha incassato chi lo riceve */
async function evening() {
  const day = romeDay(), since = new Date(Date.now() - 30 * 3600e3).toISOString(), tomorrow = addDay(day, 1);
  const [bk, pg, tr, due] = await Promise.all([
    sb.from("prenotazioni").select("id,posti,stato,request_id,riserva_aziendale,created_at").gte("created_at", since).limit(2000),
    sb.from("pagamenti").select("importo,tipo,stato,incassato_da_user_id,created_at").gte("created_at", since).limit(5000),
    sb.from("viaggi").select("id,titolo,destinazione,ora_partenza,bis_parent_id,stato").eq("data_partenza", tomorrow).is("archiviato_at", null),
    sb.from("prenotazioni").select("id,viaggio_id,stato,pagato,riserva_aziendale,scadenza_acconto").lt("scadenza_acconto", new Date().toISOString()).lte("pagato", 0).limit(2000),
  ]);
  for (const x of [bk, pg, tr, due]) if (x.error) throw x.error;
  const books = (bk.data || []).filter((b) => live(b) && !b.riserva_aziendale && romeDay(new Date(b.created_at)) === day);
  const pays = (pg.data || []).filter((p) => !/annull|storn|bozza/i.test(T(p.stato)) && romeDay(new Date(p.created_at)) === day)
    .map((p) => ({ v: /rimbors/i.test(T(p.tipo)) ? -Math.abs(Number(p.importo) || 0) : Math.abs(Number(p.importo) || 0), u: p.incassato_da_user_id }));
  const trips = (tr.data || []).filter((t) => !t.bis_parent_id && !/annull/i.test(T(t.stato)));
  let pax = {};
  if ((tr.data || []).length) {
    const ids = (tr.data || []).map((t) => t.id), r = await sb.from("prenotazioni").select("viaggio_id,posti,stato").in("viaggio_id", ids).limit(3000);
    if (r.error) throw r.error;
    const root = Object.fromEntries((tr.data || []).map((t) => [t.id, t.bis_parent_id || t.id]));
    for (const b of (r.data || []).filter(live)) pax[root[b.viaggio_id]] = (pax[root[b.viaggio_id]] || 0) + (Number(b.posti) || 0);
  }
  let expired = 0;
  const dueRows = (due.data || []).filter((b) => live(b) && !b.riserva_aziendale);
  if (dueRows.length) {
    const ids = [...new Set(dueRows.map((b) => b.viaggio_id))], r = await sb.from("viaggi").select("id,data_partenza").in("id", ids);
    if (r.error) throw r.error;
    const ok = new Set((r.data || []).filter((t) => T(t.data_partenza) >= day).map((t) => t.id));
    expired = dueRows.filter((b) => ok.has(b.viaggio_id)).length;
  }
  /* acconti che scadono domani (stessa regola del gestionale: giorni_acconto dal giorno della prenotazione) */
  let soon = [];
  const sr = await sb.from("prenotazioni").select("cliente,cliente_nome,viaggio_id,stato,pagato,totale,riserva_aziendale,giorni_acconto,created_at").lte("pagato", 0).gte("created_at", new Date(Date.now() - 6 * 864e5).toISOString()).limit(1000);
  if (sr.error) throw sr.error;
  const daysBetween = (a, b) => Math.round((new Date(b + "T12:00:00Z").getTime() - new Date(a + "T12:00:00Z").getTime()) / 864e5);
  const cand = (sr.data || []).filter((b) => live(b) && !b.riserva_aziendale && (Number(b.totale) || 0) > 0 && (Number(b.giorni_acconto) || 2) - daysBetween(T(b.created_at).slice(0, 10), day) === 1);
  if (cand.length) {
    const r = await sb.from("viaggi").select("id,data_partenza").in("id", [...new Set(cand.map((b) => b.viaggio_id))]);
    if (r.error) throw r.error;
    const ok = new Set((r.data || []).filter((t) => T(t.data_partenza) >= day).map((t) => t.id));
    soon = cand.filter((b) => ok.has(b.viaggio_id)).map((b) => nice(b.cliente_nome || b.cliente || "Cliente"));
  }
  const total = pays.reduce((a, p) => a + p.v, 0);
  if (!books.length && !pays.length && !trips.length && !expired && !soon.length) return null;
  return (userId) => {
    const mine = pays.filter((p) => p.u === userId).reduce((a, p) => a + p.v, 0), site = books.filter((b) => b.request_id).length;
    const lines = [
      books.length ? `Oggi ${books.length === 1 ? "1 prenotazione" : books.length + " prenotazioni"} (${books.reduce((a, b) => a + (Number(b.posti) || 0), 0)} posti)${site ? `, ${site} dal sito` : ""}.` : "Oggi nessuna prenotazione nuova.",
      pays.length ? `Incassati ${eur(total)}${Math.abs(mine) >= 0.01 ? `: tu ${eur(mine)}` : ""}.` : "",
      trips.length ? `Domani ${trips.map((t) => `${tripLabel(t)}${hh(t.ora_partenza) ? " alle " + hh(t.ora_partenza) : ""} con ${pax[t.id] || 0} persone`).join(", ")}.` : "",
      soon.length ? `Acconto in scadenza domani: ${soon.slice(0, 3).join(", ")}${soon.length > 3 ? ` e altri ${soon.length - 3}` : ""}.` : "",
      expired ? `${expired === 1 ? "1 prenotazione" : expired + " prenotazioni"} senza acconto da più di 2 giorni.` : "",
    ].filter(Boolean);
    return JSON.stringify({ title: "Riepilogo di oggi", body: lines.join("\n"), tag: "sera-" + day, url: "/GESTIONALE/nuovo/#/oggi" });
  };
}

/* il codice segreto che conosce solo il database (lo stesso del riepilogo della sera) */
async function dalDatabase(segreto) {
  if (!T(segreto)) return false;
  const ok = await sb.rpc("dg108_cron_ok", { p_token: T(segreto) });
  return !ok.error && ok.data === true;
}
/* un avviso per ogni pagamento, una volta sola: la prima chiamata che scrive in dg108_avvisi_pagamenti lo manda.
   Etichetta diversa da quella della prenotazione: sul telefono restano tutti e due. */
async function avvisaPagamento(id) {
  const g = await sb.from("pagamenti").select("id,importo,tipo,stato,metodo,created_at,prenotazione_id,cliente,incassato_da,incassato_da_user_id").eq("id", id).maybeSingle();
  if (g.error) throw g.error;
  const p = g.data, v = Number(p && p.importo) || 0;
  if (!p || !v || /annull|storn|bozza/i.test(T(p.stato))) return { skipped: "niente da avvisare" };
  if (Date.now() - new Date(p.created_at).getTime() > 30 * 60 * 1000) return { skipped: "pagamento non recente" };
  const claim = await sb.from("dg108_avvisi_pagamenti").upsert({ pagamento_id: id }, { onConflict: "pagamento_id", ignoreDuplicates: true }).select("pagamento_id");
  if (claim.error) throw claim.error;
  if (!(claim.data || []).length) return { alreadySent: true };
  let res;
  try {
    const br = p.prenotazione_id ? await sb.from("prenotazioni").select("cliente,cliente_nome,posti,fermata_partenza,viaggio_id,totale,pagato").eq("id", p.prenotazione_id).maybeSingle() : { data: null };
    const b = br.data || {}, tr = b.viaggio_id ? await sb.from("viaggi").select("titolo,destinazione,data_partenza").eq("id", b.viaggio_id).maybeSingle() : { data: null };
    const w = tr.data || {}, n = Number(b.posti) || 1, resta = Math.max(0, (Number(b.totale) || 0) - (Number(b.pagato) || 0)), online = !p.incassato_da_user_id, rimborso = v < 0 || /rimbors/i.test(T(p.tipo));
    /* anche a chi l'ha registrato: Nicola vuole tutte le notifiche (28/12/2026) */
    const subs = await phones(br.data ? b.fermata_partenza : null);
    res = await deliver(subs, JSON.stringify({
      title: rimborso ? `Rimborsati ${eur(Math.abs(v))}` : online ? `Pagati online ${eur(v)}` : `Incassati ${eur(v)}`,
      body: `${nice(b.cliente_nome || b.cliente || p.cliente || "Cliente")}${b.viaggio_id ? `: ${n} ${n === 1 ? "posto" : "posti"} per ${tripLabel(w)}${dm(w.data_partenza) ? " del " + dm(w.data_partenza) : ""}` : ""}${online ? "" : `. ${T(p.metodo) || "Pagamento"}${T(p.incassato_da) ? ", registrato da " + nice(p.incassato_da) : ""}`}${br.data && !rimborso ? (resta >= 0.01 ? `. Restano ${eur(resta)}` : ". Tutto pagato") : ""}`,
      tag: "pag-" + id, url: b.viaggio_id ? `/GESTIONALE/nuovo/#/viaggio/${b.viaggio_id}?tab=passeggeri&b=${p.prenotazione_id}` : "/GESTIONALE/nuovo/#/oggi",
    }));
  } catch (e) { res = { sent: 0, failed: 1 }; console.error("dg108-avvisi pagamento", e); }
  if (res.sent === 0 && res.failed > 0) await sb.from("dg108_avvisi_pagamenti").delete().eq("pagamento_id", id);
  return res;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (req.method !== "POST") return J({ success: false, error: "Metodo non consentito" }, 405);
  try {
    const body = await req.json().catch(() => ({}));
    const action = T(body.action);

    if (action === "pagata") {
      // Il cliente ha appena pagato online: si controlla nel gestionale, il browser non può dichiararlo. Vale solo nei 10 minuti dopo il pagamento.
      const id = T(body.bookingId);
      if (!UUID.test(id)) return J({ success: false, error: "ID non valido" }, 400);
      const r = await sb.from("prenotazioni").select("id,confirmation_token").eq("id", id).maybeSingle();
      if (r.error) throw r.error;
      if (!r.data || !T(r.data.confirmation_token) || T(body.token) !== T(r.data.confirmation_token)) return J({ success: false, error: "Richiesta non autorizzata" }, 403);
      const g = await sb.from("pagamenti").select("id,created_at").eq("prenotazione_id", id).eq("metodo", "PayPal").order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (g.error) throw g.error;
      if (!g.data || Date.now() - new Date(g.data.created_at).getTime() > 10 * 60 * 1000) return J({ success: false, error: "Nessun pagamento recente" }, 409);
      return J({ success: true, ...await avvisaPagamento(g.data.id) });
    }
    if (action === "pagamento") {
      // Ogni pagamento registrato, online o dagli operatori: lo chiama il database con il codice segreto del Vault.
      const id = T(body.id);
      if (!await dalDatabase(body.segreto)) return J({ success: false, error: "Richiesta non autorizzata" }, 403);
      if (!UUID.test(id)) return J({ success: false, error: "ID non valido" }, 400);
      return J({ success: true, ...await avvisaPagamento(id) });
    }

    if (action === "nuova") {
      const id = T(body.bookingId);
      if (!UUID.test(id)) return J({ success: false, error: "ID non valido" }, 400);
      const r = await sb.from("prenotazioni").select("id,cliente,cliente_nome,posti,fermata_partenza,created_at,push_notified_at,viaggio_id,riserva_aziendale,confirmation_token,telefono,totale,pagato,stato,request_id").eq("id", id).maybeSingle();
      if (r.error) throw r.error;
      if (!r.data) return J({ success: false, error: "Prenotazione non trovata" }, 404);
      if (!await dalDatabase(body.segreto) && (!T(r.data.confirmation_token) || T(body.token) !== T(r.data.confirmation_token))) return J({ success: false, error: "Richiesta non autorizzata" }, 403);
      const age = Date.now() - new Date(r.data.created_at).getTime();
      if (!Number.isFinite(age) || age < -60000 || age > 30 * 60 * 1000) return J({ success: false, error: "Prenotazione non recente" }, 403);
      if (r.data.riserva_aziendale || r.data.push_notified_at) return J({ success: true, alreadySent: true });
      const claim = await sb.from("prenotazioni").update({ push_notified_at: new Date().toISOString() }).eq("id", id).is("push_notified_at", null).select("id").maybeSingle();
      if (claim.error) throw claim.error;
      if (!claim.data) return J({ success: true, alreadySent: true });
      const tr = r.data.viaggio_id ? await sb.from("viaggi").select("titolo,destinazione,data_partenza,bis_parent_id").eq("id", r.data.viaggio_id).maybeSingle() : { data: null };
      const v = tr.data || {}, n = Number(r.data.posti) || 1;
      const who = nice(r.data.cliente_nome || r.data.cliente || "Cliente");
      const regola = await sb.rpc("dg_paypal_credentials").then((x) => x.data?.obbligatorio === true, () => false);
      const dalSito = !!r.data.request_id, daPagare = dalSito && regola && !(Number(r.data.pagato) > 0) && Number(r.data.totale) > 0;
      const subs = { data: await phones(r.data.fermata_partenza) };
      const payload = JSON.stringify({
        title: daPagare ? "Prenotazione DA PAGARE dal sito" : dalSito ? "Nuova prenotazione dal sito" : "Nuova prenotazione dal gestionale",
        body: `${who}: ${n} ${n === 1 ? "posto" : "posti"} per ${tripLabel(v)}${dm(v.data_partenza) ? " del " + dm(v.data_partenza) : ""}${T(r.data.fermata_partenza) ? ", sale a " + nice(r.data.fermata_partenza) : ""}${daPagare ? `. Deve ancora pagare ${eur(Number(r.data.totale) || 0)}${T(r.data.telefono) ? ", tel. " + T(r.data.telefono) : ""}` : ""}`,
        tag: "pren-" + id,
        url: `/GESTIONALE/nuovo/#/viaggio/${r.data.viaggio_id}?tab=passeggeri&b=${id}`,
      });
      const res = await deliver(subs.data || [], payload);
      if (res.sent === 0 && res.failed > 0) await sb.from("prenotazioni").update({ push_notified_at: null }).eq("id", id);
      return J({ success: true, ...res, devices: (subs.data || []).length });
    }

    if (action === "attesa") {
      if (!key || T(req.headers.get("authorization")) !== "Bearer " + key) return J({ success: false, error: "Richiesta non autorizzata" }, 403);
      const id = T(body.id);
      if (!UUID.test(id)) return J({ success: false, error: "ID non valido" }, 400);
      const claim = await sb.from("lista_attesa").update({ push_notified_at: new Date().toISOString() }).eq("id", id).is("push_notified_at", null).select("id,nome,cognome,posti,fermata_partenza,viaggio_id").maybeSingle();
      if (claim.error) throw claim.error;
      if (!claim.data) return J({ success: true, alreadySent: true });
      const w = claim.data, tr = w.viaggio_id ? await sb.from("viaggi").select("titolo,destinazione,data_partenza").eq("id", w.viaggio_id).maybeSingle() : { data: null };
      const v = tr.data || {}, n = Number(w.posti) || 1;
      const res = await deliver(await phones(w.fermata_partenza), JSON.stringify({
        title: "Lista d'attesa dal sito",
        body: `${nice([w.nome, w.cognome].filter(Boolean).join(" ")) || "Un cliente"} chiede ${n} ${n === 1 ? "posto" : "posti"} per ${tripLabel(v)}${dm(v.data_partenza) ? " del " + dm(v.data_partenza) : ""}${T(w.fermata_partenza) ? ", da " + nice(w.fermata_partenza) : ""}`,
        tag: "attesa-" + id, url: `/GESTIONALE/nuovo/#/viaggio/${w.viaggio_id}?tab=passeggeri`,
      }));
      return J({ success: true, ...res });
    }
    if (action === "preventivo") {
      const id = T(body.id), code = T(body.codice);
      if (!UUID.test(id) || !code) return J({ success: false, error: "Dati non validi" }, 400);
      const q = await sb.from("preventivi").select("id,codice,nome,cognome,servizio,destinazione,data_partenza,numero_passeggeri,created_at,push_notified_at,origine").eq("id", id).maybeSingle();
      if (q.error) throw q.error;
      if (!q.data || T(q.data.codice) !== code) return J({ success: false, error: "Richiesta non autorizzata" }, 403);
      const age = Date.now() - new Date(q.data.created_at).getTime();
      if (!Number.isFinite(age) || age < -60000 || age > 30 * 60 * 1000) return J({ success: false, error: "Preventivo non recente" }, 403);
      if (q.data.push_notified_at) return J({ success: true, alreadySent: true });
      const claim = await sb.from("preventivi").update({ push_notified_at: new Date().toISOString() }).eq("id", id).is("push_notified_at", null).select("id").maybeSingle();
      if (claim.error) throw claim.error;
      if (!claim.data) return J({ success: true, alreadySent: true });
      const p = q.data, n = Number(p.numero_passeggeri) || 0;
      const res = await deliver(await phones(null), JSON.stringify({
        title: "Preventivo dal sito",
        body: `${nice([p.nome, p.cognome].filter(Boolean).join(" ")) || "Un cliente"}: ${T(p.servizio) || "richiesta"}${T(p.destinazione) ? " per " + nice(p.destinazione) : ""}${dm(p.data_partenza) ? ", " + dm(p.data_partenza) : ""}${n ? ", " + n + (n === 1 ? " persona" : " persone") : ""}`,
        tag: "prev-" + id, url: "/GESTIONALE/nuovo/#/altro?tab=preventivi",
      }));
      if (res.sent === 0 && res.failed > 0) await sb.from("preventivi").update({ push_notified_at: null }).eq("id", id);
      return J({ success: true, ...res });
    }
    if (action === "sera" && T(body.token)) {
      const ok = await sb.rpc("dg108_cron_ok", { p_token: T(body.token) });
      if (ok.error || ok.data !== true) return J({ success: false, error: "Richiesta non autorizzata" }, 403);
      if (romeHour() !== 20) return J({ success: true, skipped: "non sono le 20" });
      const make = await evening();
      if (!make) return J({ success: true, skipped: "giornata senza novità" });
      const list = (await phones(null)).filter((x) => x.riepilogo !== false);
      let sent = 0, failed = 0;
      for (const x of list) { const r = await deliver([x], make(x.user_id)); sent += r.sent; failed += r.failed; }
      return J({ success: true, sent, failed });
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
      const all = await sb.from("push_subscriptions").select("endpoint,user_name,platform,active,updated_at,filtro,riepilogo").eq("active", true).not("user_id", "is", null);
      if (all.error) throw all.error;
      const list = all.data || [], me = list.find((x) => !!ep && x.endpoint === ep);
      return J({ success: true, attivo: !!me, filtro: me ? me.filtro : "tutte", riepilogo: me ? me.riepilogo !== false : true, telefoni: list.map((x) => ({ chi: x.user_name, tipo: x.platform, questo: x.endpoint === ep })) });
    }
    if (action === "impostazioni") {
      const ep = T(body.endpoint), row = {};
      if (body.filtro === "tutte" || body.filtro === "mie") row.filtro = body.filtro;
      if (typeof body.riepilogo === "boolean") row.riepilogo = body.riepilogo;
      if (!ep || !Object.keys(row).length) return J({ success: false, error: "Niente da cambiare" }, 400);
      const w = await sb.from("push_subscriptions").update({ ...row, updated_at: new Date().toISOString() }).eq("endpoint", ep).eq("user_id", op.user_id).select("id").maybeSingle();
      if (w.error) throw w.error;
      return w.data ? J({ success: true }) : J({ success: false, error: "Questo telefono non è iscritto agli avvisi" }, 404);
    }
    if (action === "sera") {
      const ep = T(body.endpoint);
      const subs = await sb.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("active", true).eq("endpoint", ep);
      if (subs.error) throw subs.error;
      if (!(subs.data || []).length) return J({ success: false, error: "Questo telefono non è iscritto agli avvisi" }, 404);
      const make = await evening();
      const payload = make ? make(op.user_id) : JSON.stringify({ title: "Riepilogo di oggi", body: "Oggi niente di nuovo: nessuna prenotazione, nessun incasso e nessuna partenza domani.", tag: "sera-prova", url: "/GESTIONALE/nuovo/#/oggi" });
      const res = await deliver(subs.data, payload);
      return J({ success: res.sent > 0, ...res, error: res.sent ? undefined : "Il riepilogo non è partito: riprova tra poco" });
    }
    if (action === "prova") {
      const ep = T(body.endpoint);
      const subs = await sb.from("push_subscriptions").select("id,endpoint,p256dh,auth").eq("active", true).eq("endpoint", ep);
      if (subs.error) throw subs.error;
      if (!(subs.data || []).length) return J({ success: false, error: "Questo telefono non è iscritto agli avvisi" }, 404);
      const res = await deliver(subs.data, JSON.stringify({ title: "Avvisi attivi", body: `Ciao ${name.split(" ")[0]}! Da ora ti arriva un avviso a ogni prenotazione e a ogni pagamento.`, tag: "prova", url: "/GESTIONALE/nuovo/#/oggi" }));
      return J({ success: res.sent > 0, ...res, error: res.sent ? undefined : "L'avviso non è partito: riprova tra poco" });
    }
    return J({ success: false, error: "Azione sconosciuta" }, 400);
  } catch (e) {
    console.error("dg108-avvisi", e);
    return J({ success: false, error: e instanceof Error ? e.message : String(e) }, 500);
  }
});
