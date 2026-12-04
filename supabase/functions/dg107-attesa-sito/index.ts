import { createClient } from "npm:@supabase/supabase-js@2.57.4";

// DG107 - Lista d'attesa dal sito: sulle gite al completo il cliente lascia nome, cellulare, persone e fermata
// e finisce nella lista d'attesa del gestionale (lista_attesa, stato «In attesa», nota «Dal sito»).
// Controlli: gita esistente, futura e pubblicata; dati validi; consenso privacy; campo trappola per i robot;
// niente doppioni (stesso numero sulla stessa gita); al massimo 20 richieste l'ora da tutto il sito.
// Dopo il salvataggio avvisa i telefoni degli operatori (dg108-avvisi, azione «attesa»).
const url = Deno.env.get("SUPABASE_URL") || "", key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
const J = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const T = (x: unknown) => String(x ?? "").trim();
type R = Record<string, any>;
const romeDay = (d = new Date()) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Rome" }).format(d);

/* avviso sul telefono di Nicola e Raffaele (dg108-avvisi); se non riesce la richiesta resta salvata comunque */
async function avvisa(id: string) {
  if (!id) return;
  try {
    await fetch(url + "/functions/v1/dg108-avvisi", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + key }, body: JSON.stringify({ action: "attesa", id }), signal: AbortSignal.timeout(6000) });
  } catch (e) { console.warn("dg107 avviso non mandato", e instanceof Error ? e.message : e); }
}

/* parte pura: controlla e ripulisce i dati del modulo */
export function clean(b: R) {
  const nome = T(b.nome).replace(/\s+/g, " ").slice(0, 80);
  let tel = T(b.telefono).replace(/[^\d+]/g, "");
  tel = tel.replace(/^\+?0{0,2}39(?=3\d{8,9}$)/, "");
  const posti = Math.floor(Number(b.posti) || 0), fermata = T(b.fermata).replace(/\s+/g, " ").slice(0, 80);
  if (T(b.sito)) return { ok: false, error: "robot" } as const;
  if (!UUID.test(T(b.tripId))) return { ok: false, error: "Gita non valida." } as const;
  if (!/^[A-Za-zÀ-ÿ'’. -]{3,80}$/.test(nome) || nome.split(" ").filter(Boolean).length < 2) return { ok: false, error: "Scrivi nome e cognome." } as const;
  if (!/^(3\d{8,9}|0\d{5,10}|\+\d{8,15})$/.test(tel)) return { ok: false, error: "Scrivi un numero di cellulare valido." } as const;
  if (!(posti >= 1 && posti <= 10)) return { ok: false, error: "Le persone vanno da 1 a 10." } as const;
  if (b.consenso !== true) return { ok: false, error: "Serve il consenso per ricontattarti." } as const;
  return { ok: true, tripId: T(b.tripId), nome, tel, posti, fermata } as const;
}

Deno.serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: H });
  if (req.method !== "POST") return J({ success: false, error: "Metodo non consentito" }, 405);
  try {
    const c = clean(await req.json().catch(() => ({})));
    if (!c.ok) return c.error === "robot" ? J({ success: true }) : J({ success: false, error: c.error }, 400);
    const t = (await sb.from("viaggi").select("id,bis_parent_id,data_partenza,stato,pubblicato").eq("id", c.tripId).maybeSingle()).data as R | null;
    if (!t || /annull/i.test(T(t.stato)) || T(t.pubblicato).toUpperCase() !== "SI" || T(t.data_partenza) < romeDay()) return J({ success: false, error: "Questa gita non accetta più richieste." }, 400);
    const root = t.bis_parent_id || t.id;
    const group = ((await sb.from("viaggi").select("id").or(`id.eq.${root},bis_parent_id.eq.${root}`)).data || []) as R[];
    const ids = group.map(x => x.id), last9 = c.tel.replace(/\D/g, "").slice(-9);
    const same = ((await sb.from("lista_attesa").select("id,telefono").in("viaggio_id", ids).eq("stato", "In attesa")).data || []) as R[];
    if (same.some(w => T(w.telefono).replace(/\D/g, "").slice(-9) === last9)) return J({ success: true, gia: true });
    const hour = new Date(Date.now() - 3600e3).toISOString();
    const recent = await sb.from("lista_attesa").select("id", { count: "exact", head: true }).ilike("note", "Dal sito%").gte("created_at", hour);
    if ((recent.count || 0) >= 20) return J({ success: false, error: "Troppe richieste in questo momento: riprova più tardi o scrivici su WhatsApp." }, 429);
    const ins = await sb.from("lista_attesa").insert({ viaggio_id: root, nome: c.nome, telefono: c.tel, fermata_partenza: c.fermata || null, posti: c.posti, stato: "In attesa", priorita: 0, note: "Dal sito, consenso a essere ricontattato il " + romeDay().split("-").reverse().join("/") }).select("id").single();
    if (ins.error) throw ins.error;
    await avvisa(T(ins.data && ins.data.id));
    return J({ success: true });
  } catch (e) {
    return J({ success: false, error: "Non è stato possibile salvare la richiesta: scrivici su WhatsApp." }, 500);
  }
});
