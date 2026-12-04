// DG106 - Biglietto: SPENTO. Su richiesta di Nicola il biglietto si vede solo dentro il gestionale
// (scheda della prenotazione), senza nessun link per i clienti. Qualsiasi richiesta riceve 410.
const H = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info", "Access-Control-Allow-Methods": "POST, OPTIONS", "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
Deno.serve(req => req.method === "OPTIONS" ? new Response("ok", { headers: H })
  : new Response(JSON.stringify({ success: false, error: "Il biglietto si vede solo nel gestionale." }), { status: 410, headers: H }));
