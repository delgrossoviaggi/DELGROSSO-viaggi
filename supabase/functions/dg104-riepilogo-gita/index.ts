import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { PDFDocument, StandardFonts, rgb } from "npm:pdf-lib@1.17.1";
import { brandHeader, brandMini, useLogoStorage, NAVY, GOLD, INK, MUTED, LINE } from "./dg-logo.ts";

// DG104 - Riepilogo di fine gita in PDF, con il solo logo ufficiale DELGROSSO Viaggi - limousineBUS.
// Per tutta la gita (anche con i bus BIS): passeggeri, incassato, spese, quote di ogni operatore,
// chi deve ancora pagare. Uso interno: non e' un documento fiscale.
// Regole uguali al gestionale: quote = pagamenti incassati da ciascuno +/- passaggi (dg_quote_transfers_v61);
// spese = economia_movimenti in uscita della gita; le entrate automatiche dei pagamenti non si contano due volte.
const url = Deno.env.get("SUPABASE_URL") || "", key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
useLogoStorage(sb);
const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json; charset=utf-8" };
const J = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: H });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const T = (x: unknown) => String(x ?? "").trim();
export const clean = (x: unknown) => T(x).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^\x20-\x7E]/g, " ").replace(/\s+/g, " ");
const N = (x: unknown) => Number(x) || 0;
const r2 = (x: number) => Math.round(x * 100) / 100;
const euro = (x: unknown) => "EUR " + N(x).toLocaleString("it-IT", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (x: unknown) => { const m = T(x).match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + "/" + m[2] + "/" + m[1] : "-"; };
const cap = (s: string) => s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s;
const ora = () => { const p = Object.fromEntries(new Intl.DateTimeFormat("it-IT", { timeZone: "Europe/Rome", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(new Date()).map(x => [x.type, x.value])); return p.day + "/" + p.month + "/" + p.year + " ore " + p.hour + ":" + p.minute; };
const SOFT = rgb(.96, .975, .99), WHITE = rgb(1, 1, 1), ORANGE = rgb(.80, .33, .10), GREEN = rgb(.05, .45, .28), RED = rgb(.70, .17, .13);

type R = Record<string, any>;
const live = (b: R) => !/annull|cancel|eliminat/i.test(T(b.stato));
const badPay = (p: R) => /annull|storn|rimbors|rifiutat|failed/i.test(T(p.tipo) + " " + T(p.stato)) || !(N(p.importo) > 0);
/* il compenso di Nicola è a parte: non è una spesa della gita per le quote e non entra nelle quote da passare a Raffaele */
const isCompenso = (e: R) => /compens/i.test(T(e.categoria) + " " + T(e.descrizione)) && /nicola/i.test(T(e.descrizione) + " " + T(e.note));
const onBoard = (b: R) => b.checkin_effettuato === true || T(b.checkin_stato).toUpperCase() === "PRESENTE";

/* tutti i conti della gita, gia' pronti per il PDF (funzione pura: si prova anche senza database) */
export function compute(d: { trips: R[]; bookings: R[]; pays: R[]; qt: R[]; eco: R[]; ops: R[]; back: R[]; buses: string[]; comp?: R[]; liq?: R[] }) {
  const main = d.trips.find(t => !t.bis_parent_id) || d.trips[0];
  const bs = d.bookings.filter(b => live(b) && !b.riserva_aziendale);
  const backIds = new Set(d.back.map(x => x.prenotazione_id));
  const sum = (xs: R[], f: (x: R) => number) => r2(xs.reduce((a, x) => a + f(x), 0));
  const pax = sum(bs, b => N(b.posti)), saliti = sum(bs.filter(onBoard), b => N(b.posti)), risaliti = sum(bs.filter(b => backIds.has(b.id)), b => N(b.posti));
  const valore = sum(bs, b => N(b.totale)), incassato = sum(bs, b => N(b.pagato)), residuo = sum(bs, b => Math.max(0, r2(N(b.totale) - N(b.pagato))));
  const compEco = d.eco.filter(e => /uscita/i.test(T(e.tipo)) && isCompenso(e));
  const compensi = (d.comp || []).length ? (d.comp || []).map(x => ({ descrizione: clean(x.descrizione || "Compenso Nicola"), importo: N(x.importo_compenso), ricevuto: r2((d.liq || []).filter(l => l.compenso_id === x.id).reduce((a, l) => a + N(l.importo), 0)) }))
    : compEco.map(e => ({ descrizione: clean(e.descrizione || "Compenso Nicola"), importo: Math.abs(N(e.importo)), ricevuto: -1 }));
  const compTot = r2(compensi.reduce((a, x) => a + x.importo, 0));
  const spese = d.eco.filter(e => /uscita/i.test(T(e.tipo)) && !isCompenso(e)).sort((a, b) => T(a.data_movimento).localeCompare(T(b.data_movimento)) || T(a.created_at).localeCompare(T(b.created_at)));
  const entrate = d.eco.filter(e => /entrata/i.test(T(e.tipo)) && !/automatic/i.test(T(e.origine)));
  const speseTot = sum(spese, e => Math.abs(N(e.importo))), entrateTot = sum(entrate, e => Math.abs(N(e.importo)));
  const name = (id: string, fb?: string) => { const o = d.ops.find(x => x.user_id === id); return cap(clean(o ? (o.nome || o.username) : fb || "Non indicato")); };
  const people = new Map<string, { nome: string; quote: number; spese: number }>();
  const add = (k: string, nome: string) => { if (!people.has(k)) people.set(k, { nome, quote: 0, spese: 0 }); return people.get(k)!; };
  for (const o of d.ops.filter(o => /^(nicola|raffaele)$/i.test(T(o.username)))) add(o.user_id, name(o.user_id));
  for (const p of d.pays.filter(p => !badPay(p) && p.incassato_da_user_id)) add(p.incassato_da_user_id, name(p.incassato_da_user_id, p.incassato_da)).quote += N(p.importo);
  for (const x of d.qt) { add(x.da_operatore_user_id, name(x.da_operatore_user_id)).quote -= N(x.importo); add(x.a_operatore_user_id, name(x.a_operatore_user_id)).quote += N(x.importo); }
  for (const e of spese) { const k = e.operatore_user_id || "x:" + T(e.operatore); add(k, e.operatore_user_id ? name(e.operatore_user_id, e.operatore) : cap(clean(e.operatore || "Non indicato"))).spese += Math.abs(N(e.importo)); }
  const operatori = [...people.values()].map(p => ({ nome: p.nome, quote: r2(p.quote), spese: r2(p.spese), netto: r2(p.quote - p.spese) }))
    .filter(p => /^(nicola|raffaele)$/i.test(p.nome) || Math.abs(p.quote) >= .01 || p.spese >= .01)
    .sort((a, b) => (/nicola/i.test(a.nome) ? 0 : /raffaele/i.test(a.nome) ? 1 : 2) - (/nicola/i.test(b.nome) ? 0 : /raffaele/i.test(b.nome) ? 1 : 2));
  const debitori = bs.filter(b => N(b.totale) - N(b.pagato) >= .01).map(b => ({ nome: clean(b.cliente_nome || b.cliente || "Cliente"), telefono: clean(b.telefono), posti: N(b.posti), resto: r2(N(b.totale) - N(b.pagato)), pagato: N(b.pagato) }))
    .sort((a, b) => b.resto - a.resto || a.nome.localeCompare(b.nome, "it"));
  return {
    main, buses: d.buses, prenotazioni: bs.length, pax, saliti, risaliti, valore, incassato, residuo,
    spese: spese.map(e => ({ data: e.data_movimento, categoria: clean(e.categoria || "Spesa"), descrizione: clean(e.descrizione && e.descrizione !== e.categoria ? e.descrizione : ""), metodo: clean(e.metodo || "-"), chi: e.operatore_user_id ? name(e.operatore_user_id, e.operatore) : cap(clean(e.operatore || "-")), importo: Math.abs(N(e.importo)), foto: !!e.allegato_path })),
    entrate: entrate.map(e => ({ data: e.data_movimento, categoria: clean(e.categoria || "Entrata"), descrizione: clean(e.descrizione || ""), importo: Math.abs(N(e.importo)) })),
    speseTot, entrateTot, compensi, compTot, resta: r2(incassato + entrateTot - speseTot - compTot), operatori, debitori
  };
}

function wrap(font: any, size: number, x: string, max: number) {
  const out: string[] = []; let line = "";
  for (let w of clean(x || "-").split(/\s+/)) {
    while (font.widthOfTextAtSize(w, size) > max && w.length > 1) { let j = 1; while (j < w.length && font.widthOfTextAtSize(w.slice(0, j + 1), size) <= max) j++; if (line) { out.push(line); line = ""; } out.push(w.slice(0, j)); w = w.slice(j); }
    const next = line ? line + " " + w : w; if (font.widthOfTextAtSize(next, size) > max && line) { out.push(line); line = w; } else line = next;
  }
  if (line) out.push(line); return out.length ? out : ["-"];
}

export async function finePdf(c: ReturnType<typeof compute>) {
  const v = c.main, title = clean(v.titolo || v.destinazione || "Gita DELGROSSO");
  const doc = await PDFDocument.create();
  const reg = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  doc.setTitle("Riepilogo di fine gita " + title + " " + date(v.data_partenza)); doc.setAuthor("DELGROSSO VIAGGI & LIMOUSINE BUS"); doc.setCreator("DELGROSSO Gestionale");
  let page = doc.addPage([595.28, 841.89]); const W = page.getWidth(), RX = W - 42;
  let y = await brandHeader(doc, page, reg, bold, { title: "RIEPILOGO DI FINE GITA", lines: [{ text: title, bold: true, size: 10.5 }, { text: date(v.data_partenza) + (v.ora_partenza ? " ore " + T(v.ora_partenza).slice(0, 5) : ""), color: MUTED }, c.buses.length ? { text: c.buses.map(clean).join(" + ").slice(0, 70), color: MUTED } : null], note: "SITUAZIONE AL " + ora().toUpperCase() });
  const right = (t: string, x: number, yy: number, font: any, size: number, color: any) => page.drawText(t, { x: x - font.widthOfTextAtSize(t, size), y: yy, size, font, color });
  const newPage = async () => { page = doc.addPage([595.28, 841.89]); y = await brandMini(doc, page, reg, "Riepilogo di fine gita - " + title + " - " + date(v.data_partenza) + " - Pagina " + doc.getPageCount()); };
  const need = async (h: number) => { if (y - h < 84) await newPage(); };
  const heading = async (t: string, extra = "", color = NAVY) => { await need(46); page.drawRectangle({ x: 42, y: y - 3, width: 4, height: 14, color: GOLD }); page.drawText(t, { x: 52, y, size: 9.5, font: bold, color: NAVY }); if (extra) right(extra, RX, y, bold, 9, color); y -= 20; };

  /* i tre numeri */
  page.drawRectangle({ x: 42, y: y - 74, width: W - 84, height: 74, color: SOFT, borderColor: LINE, borderWidth: 1 });
  const cw = (W - 84) / 3;
  [["INCASSATO", euro(c.incassato), GREEN, "su " + euro(c.valore) + " di prenotazioni"], ["SPESE DELLA GITA", euro(c.speseTot), RED, c.spese.length + (c.spese.length === 1 ? " voce" : " voci")], ["RESTA ALLA GITA", euro(c.resta), NAVY, c.compTot ? "dopo spese e compenso di Nicola" : c.entrateTot ? "con " + euro(c.entrateTot) + " di altre entrate" : "incassato meno spese"]]
    .forEach((k, i) => { const x = 56 + i * cw; page.drawText(k[0] as string, { x, y: y - 20, size: 7.5, font: bold, color: MUTED }); page.drawText(k[1] as string, { x, y: y - 44, size: 16, font: bold, color: k[2] }); page.drawText(k[3] as string, { x, y: y - 60, size: 7.4, font: reg, color: MUTED }); });
  y -= 92;
  page.drawText(c.prenotazioni + " prenotazioni, " + c.pax + " persone" + (c.saliti ? ", salite " + c.saliti : "") + (c.risaliti ? ", risalite al rientro " + c.risaliti : "") + (c.residuo > 0 ? ". Ancora da incassare " + euro(c.residuo) : ". Tutti hanno saldato"), { x: 42, y, size: 9, font: reg, color: INK });
  y -= 28;

  /* quote e spese di ogni operatore */
  await heading("QUOTE E SPESE DI OGNI OPERATORE");
  page.drawRectangle({ x: 42, y: y - 6, width: W - 84, height: 20, color: NAVY });
  page.drawText("OPERATORE", { x: 50, y, size: 7.4, font: bold, color: WHITE });
  for (const [t, x] of [["QUOTE INCASSATE", 340], ["SPESE PAGATE", 440], ["NETTO", RX - 8]] as [string, number][]) right(t, x, y, bold, 7.4, WHITE);
  y -= 24;
  for (const o of c.operatori) {
    page.drawText(o.nome, { x: 50, y, size: 10, font: bold, color: INK });
    right(euro(o.quote), 340, y, reg, 9.5, INK); right(o.spese ? "- " + euro(o.spese) : "-", 440, y, reg, 9.5, o.spese ? RED : MUTED); right(euro(o.netto), RX - 8, y, bold, 10, NAVY);
    y -= 8; page.drawLine({ start: { x: 42, y }, end: { x: RX, y }, thickness: .5, color: LINE }); y -= 16;
  }
  page.drawText("Quote: acconti e saldi incassati da ciascuno, piu' o meno le quote gia' passate al collega. Il compenso di Nicola non c'entra.", { x: 42, y, size: 7.4, font: reg, color: MUTED });
  y -= 28;

  /* compenso di Nicola, a parte */
  if (c.compensi.length) {
    await heading("COMPENSO DI NICOLA (A PARTE)", euro(c.compTot));
    for (const x of c.compensi) {
      await need(20);
      page.drawText(x.descrizione.slice(0, 70), { x: 46, y, size: 8.8, font: bold, color: INK });
      right(x.ricevuto < 0 ? "registrato tra le spese" : x.ricevuto >= x.importo - .004 ? "ricevuto da Raffaele" : "ricevuto " + euro(x.ricevuto), 470, y, reg, 8, MUTED);
      right(euro(x.importo), RX - 4, y, bold, 8.8, NAVY);
      y -= 18;
    }
    page.drawText("E' a parte: non entra nelle quote da passare a Raffaele.", { x: 42, y, size: 7.4, font: reg, color: MUTED });
    y -= 26;
  }

  /* spese */
  await heading("SPESE DELLA GITA", euro(c.speseTot), RED);
  if (!c.spese.length) { page.drawText("Nessuna spesa registrata.", { x: 52, y, size: 9, font: reg, color: MUTED }); y -= 24; }
  else {
    for (const e of c.spese) {
      const desc = wrap(reg, 8.6, e.categoria + (e.descrizione ? " - " + e.descrizione : "") + (e.foto ? " (con scontrino)" : ""), 270).slice(0, 2);
      const h = desc.length * 11 + 8; await need(h);
      page.drawText(date(e.data).slice(0, 5), { x: 46, y, size: 8.6, font: reg, color: MUTED });
      desc.forEach((l, i) => page.drawText(l, { x: 86, y: y - i * 11, size: 8.6, font: i ? reg : bold, color: INK }));
      page.drawText(e.chi + ", " + e.metodo.toLowerCase(), { x: 366, y, size: 8, font: reg, color: MUTED });
      right(euro(e.importo), RX - 4, y, bold, 8.8, RED);
      y -= h; page.drawLine({ start: { x: 42, y: y + 10 }, end: { x: RX, y: y + 10 }, thickness: .4, color: LINE });
    }
    y -= 10;
  }
  if (c.entrate.length) {
    await heading("ALTRE ENTRATE", euro(c.entrateTot), GREEN);
    for (const e of c.entrate) { await need(20); page.drawText(date(e.data).slice(0, 5), { x: 46, y, size: 8.6, font: reg, color: MUTED }); page.drawText((e.categoria + (e.descrizione ? " - " + e.descrizione : "")).slice(0, 80), { x: 86, y, size: 8.6, font: reg, color: INK }); right(euro(e.importo), RX - 4, y, bold, 8.8, GREEN); y -= 18; }
    y -= 10;
  }

  /* chi deve ancora pagare */
  await heading("CHI DEVE ANCORA PAGARE", c.debitori.length ? euro(c.residuo) : "", ORANGE);
  if (!c.debitori.length) { page.drawText("Nessuno: tutti hanno saldato.", { x: 52, y, size: 9, font: bold, color: GREEN }); y -= 24; }
  else for (const b of c.debitori) {
    await need(18);
    page.drawText(b.nome.slice(0, 40), { x: 46, y, size: 8.8, font: bold, color: INK });
    page.drawText(b.telefono || "-", { x: 250, y, size: 8.6, font: reg, color: INK });
    page.drawText(b.posti + (b.posti === 1 ? " persona" : " persone"), { x: 340, y, size: 8.6, font: reg, color: MUTED });
    right(b.pagato > 0 ? "versato " + euro(b.pagato) : "nessun acconto", 470, y, reg, 8, MUTED);
    right(euro(b.resto), RX - 4, y, bold, 8.8, ORANGE);
    y -= 17;
  }
  doc.getPages().forEach(p => {
    p.drawLine({ start: { x: 42, y: 66 }, end: { x: p.getWidth() - 42, y: 66 }, thickness: .8, color: LINE });
    p.drawText("DELGROSSO VIAGGI & LIMOUSINE BUS", { x: 42, y: 50, size: 8.5, font: bold, color: NAVY });
    p.drawText("Uso interno - riepilogo di fine gita al " + ora() + " - non e' un documento fiscale", { x: 42, y: 36, size: 7.4, font: reg, color: MUTED });
  });
  return await doc.save();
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
  try {
    if (!await operator(req)) return J({ success: false, error: "Sessione operatore non valida" }, 401);
    const body = await req.json(), tid = T(body.tripId);
    if (!UUID.test(tid)) return J({ success: false, error: "ID viaggio non valido" }, 400);
    const t = must(await sb.from("viaggi").select("id,bis_parent_id").eq("id", tid).maybeSingle()) as R | null;
    if (!t) return J({ success: false, error: "Viaggio non trovato" }, 404);
    const root = t.bis_parent_id || t.id;
    const trips = must(await sb.from("viaggi").select("*").or(`id.eq.${root},bis_parent_id.eq.${root}`)) as R[];
    const ids = trips.map(x => x.id);
    const bookings = must(await sb.from("prenotazioni").select("id,viaggio_id,cliente,cliente_nome,telefono,posti,totale,pagato,stato,riserva_aziendale,checkin_effettuato,checkin_stato").in("viaggio_id", ids).limit(3000)) as R[];
    const bids = bookings.map(b => b.id);
    const pays = bids.length ? must(await sb.from("pagamenti").select("id,prenotazione_id,importo,tipo,stato,incassato_da_user_id,incassato_da").in("prenotazione_id", bids).limit(10000)) as R[] : [];
    const pids = pays.map(p => p.id);
    const qt = pids.length ? must(await sb.from("dg_quote_transfers_v61").select("pagamento_id,da_operatore_user_id,a_operatore_user_id,importo").eq("tipo_origine", "viaggio").in("pagamento_id", pids).limit(10000)) as R[] : [];
    const eco = must(await sb.from("economia_movimenti").select("tipo,categoria,descrizione,importo,metodo,origine,operatore,operatore_user_id,allegato_path,data_movimento,created_at,note").in("viaggio_id", ids).limit(2000)) as R[];
    const ops = must(await sb.from("operatori_gestionale").select("user_id,nome,username")) as R[];
    const compR = await sb.from("dg_compensi_nicola").select("id,descrizione,importo_compenso,viaggio_id").in("viaggio_id", ids);
    const comp = compR.error ? [] : (compR.data || []) as R[];
    const liqR = comp.length ? await sb.from("dg_compensi_nicola_liquidazioni").select("compenso_id,importo").in("compenso_id", comp.map(x => x.id)) : { data: [], error: null };
    const liq = liqR.error ? [] : (liqR.data || []) as R[];
    const backR = await sb.from("dg_rientro_appello").select("prenotazione_id").in("viaggio_id", ids);
    const busIds = trips.map(x => x.autobus_id).filter(Boolean);
    const fleet = busIds.length ? (must(await sb.from("flotta").select("id,titolo,marca,modello,targa").in("id", busIds)) as R[]) : [];
    const buses = trips.sort((a, b) => N(a.bis_numero) - N(b.bis_numero)).map(x => { const f = fleet.find(z => z.id === x.autobus_id); return f ? T(f.titolo || [f.marca, f.modello].filter(Boolean).join(" ")) + (f.targa ? " " + T(f.targa) : "") : ""; }).filter(Boolean);
    const c = compute({ trips, bookings, pays, qt, eco, ops, back: backR.error ? [] : (backR.data || []), buses, comp, liq });
    const bytes = await finePdf(c);
    const path = "riepiloghi-gita/" + root + ".pdf";
    must(await sb.storage.from("ricevute-prenotazioni").upload(path, bytes, { upsert: true, contentType: "application/pdf", cacheControl: "0" }));
    const signed = must(await sb.storage.from("ricevute-prenotazioni").createSignedUrl(path, 600)) as R;
    const slug = clean(c.main.titolo || c.main.destinazione || "Gita").replace(/[^a-zA-Z0-9_-]+/g, "_");
    return J({ success: true, signedUrl: signed.signedUrl, filename: "DELGROSSO_Fine_gita_" + slug + "_" + T(c.main.data_partenza) + ".pdf" });
  } catch (e) {
    console.error("dg104-riepilogo-gita", e);
    return J({ success: false, error: e instanceof Error ? e.message : String((e as R)?.message || e) }, 500);
  }
});
