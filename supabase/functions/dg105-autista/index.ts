import { createClient } from "npm:@supabase/supabase-js@2.57.4";

// DG105 - Link per l'autista: una pagina senza password con la lista dei passeggeri di UN bus,
// valida solo il giorno della gita e il giorno dopo (per il rientro di notte).
// Il link porta un codice firmato (HMAC-SHA256 con una chiave segreta del server): chi non ha il codice non vede niente.
// L'autista vede nomi, telefoni, posti e fermate, e segna chi sale (andata) e chi risale (rientro).
// Non vede incassi e non puo' cambiare prenotazioni. Il link lo crea solo un operatore del gestionale.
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
/* il codice e' valido se la firma torna e oggi e' il giorno della gita o il giorno dopo */
export async function checkToken(secret: string, token: string, today = romeDay()) {
  const m = T(token).match(/^([0-9a-f-]{36})\.(\d{4}-\d{2}-\d{2})\.([A-Za-z0-9_-]{43})$/i);
  if (!m || !secret || !UUID.test(m[1])) return { ok: false, why: "non_valido" } as const;
  if (!same(m[3], await sign(secret, "autista:" + m[1] + "." + m[2]))) return { ok: false, why: "non_valido" } as const;
  if (today < m[2]) return { ok: false, why: "presto", date: m[2] } as const;
  if (today > addDays(m[2], 1)) return { ok: false, why: "scaduto", date: m[2] } as const;
  return { ok: true, tripId: m[1], date: m[2] } as const;
}
const live = (b: R) => !/annull|cancel|eliminat/i.test(T(b.stato)) && !b.riserva_aziendale;
const onBoard = (b: R) => b.checkin_effettuato === true || T(b.checkin_stato).toUpperCase() === "PRESENTE";
const WHY: Record<string, string> = {
  non_valido: "Questo link non è valido: chiedi all'ufficio un link nuovo.",
  presto: "Il link funziona dal giorno della gita.",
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
      return J({ success: true, token: await makeToken(SECRET, tid, t.data_partenza), valid_from: t.data_partenza, valid_to: addDays(t.data_partenza, 1) });
    }

    /* da qui in poi: l'autista, con il codice del link */
    const chk = await checkToken(SECRET, T(body.token));
    if (!chk.ok) return J({ success: false, error: WHY[chk.why], why: chk.why, date: (chk as R).date || null }, 403);
    const t = must(await sb.from("viaggi").select("id,titolo,destinazione,data_partenza,ora_partenza,stato,autobus_id,autobus,bis_parent_id,bis_numero,luogo_partenza,posti_totali").eq("id", chk.tripId).maybeSingle()) as R | null;
    if (!t || t.data_partenza !== chk.date || /annull/i.test(T(t.stato))) return J({ success: false, error: WHY.cambiata, why: "cambiata" }, 403);

    if (action === "list") {
      const root = t.bis_parent_id || t.id;
      const [bk, seats, stops, back, group, bus] = await Promise.all([
        sb.from("prenotazioni").select("id,cliente,cliente_nome,telefono,posti,posti_selezionati,fermata_partenza,stato,riserva_aziendale,checkin_effettuato,checkin_stato,checked_in_at").eq("viaggio_id", t.id).limit(500),
        sb.from("prenotazione_posti").select("prenotazione_id,posto").eq("viaggio_id", t.id).limit(1000),
        sb.from("viaggi_fermate").select("viaggio_id,nome,orario,punto_incontro,ordine,attiva").in("viaggio_id", [t.id, root]).order("ordine"),
        sb.from("dg_rientro_appello").select("prenotazione_id,risalito_at").eq("viaggio_id", t.id),
        sb.from("viaggi").select("id").or(`id.eq.${root},bis_parent_id.eq.${root}`),
        t.autobus_id ? sb.from("flotta").select("titolo,marca,modello,targa").eq("id", t.autobus_id).maybeSingle() : Promise.resolve({ data: null, error: null })
      ]);
      if (bk.error) throw bk.error;
      const sm = new Map<string, string[]>();
      for (const s of (seats.data || []) as R[]) { if (!sm.has(s.prenotazione_id)) sm.set(s.prenotazione_id, []); sm.get(s.prenotazione_id)!.push(T(s.posto)); }
      const bm = new Map(((back.data || []) as R[]).map(x => [x.prenotazione_id, x.risalito_at]));
      const pax = ((bk.data || []) as R[]).filter(live).map(b => ({
        id: b.id, nome: T(b.cliente_nome || b.cliente) || "Passeggero", tel: T(b.telefono), posti: N(b.posti),
        seats: (sm.get(b.id) || T(b.posti_selezionati).split(/[,;\s]+/).filter(x => /^\d{1,4}$/.test(x))).sort((a, c) => N(a) - N(c)),
        fermata: T(b.fermata_partenza), on: onBoard(b), at: b.checked_in_at || null, back: bm.has(b.id), back_at: bm.get(b.id) || null
      }));
      const f = (bus.data || null) as R | null;
      return J({ success: true, valid_to: addDays(t.data_partenza, 1),
        trip: { id: t.id, titolo: t.titolo, destinazione: t.destinazione, data: t.data_partenza, ora: t.ora_partenza, luogo_partenza: t.luogo_partenza, bus_no: N(t.bis_numero) || 1, bus_tot: ((group.data || []) as R[]).length || 1, bus: f ? T(f.titolo || [f.marca, f.modello].filter(Boolean).join(" ")) : T(t.autobus), targa: f ? T(f.targa) : "" },
        stops: ((stops.data || []) as R[]).filter(s => s.attiva !== false && s.viaggio_id === (((stops.data || []) as R[]).some(x => x.viaggio_id === t.id) ? t.id : root)).map(s => ({ nome: s.nome, orario: s.orario, punto: s.punto_incontro })), pax });
    }

    if (action === "checkin" || action === "rientro") {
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
