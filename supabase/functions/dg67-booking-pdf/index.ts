import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import { useLogoStorage } from "./dg-logo.ts";
import { T, tripName, bookingPdf, passengersPdf, paymentsPdf, noteFlagsFrom, collectors } from "./pdf.ts";

// Accesso, dati e archiviazione dei PDF del gestionale. Il disegno dei documenti sta in pdf.ts.
const url=Deno.env.get("SUPABASE_URL")||"",key=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
const sb=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
useLogoStorage(sb);
const H={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS","Content-Type":"application/json; charset=utf-8"};
const J=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:H});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function operator(req){
 const token=T(req.headers.get("authorization")).replace(/^Bearer\s+/i,"");
 if(!token)return null;
 const user=await sb.auth.getUser(token);
 if(user.error||!user.data.user)return null;
 const op=await sb.from("operatori_gestionale").select("user_id").eq("user_id",user.data.user.id).eq("attivo",true).maybeSingle();
 return op.error||!op.data?null:op.data;
}
async function store(path,bytes,filename,extra={}){
 const upload=await sb.storage.from("ricevute-prenotazioni").upload(path,bytes,{upsert:true,contentType:"application/pdf",cacheControl:"0"});
 if(upload.error)throw upload.error;
 const signed=await sb.storage.from("ricevute-prenotazioni").createSignedUrl(path,600);
 if(signed.error)throw signed.error;
 return J({success:true,signedUrl:signed.data.signedUrl,filename,...extra});
}

Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:H});
 if(req.method!=="POST")return J({success:false,error:"Metodo non consentito"},405);
 try{
  const op=await operator(req);
  if(!op)return J({success:false,error:"Sessione operatore non valida"},401);
  const body=await req.json();
  if(T(body.action)==="passengers"){
   const tid=T(body.tripId);if(!UUID.test(tid))return J({success:false,error:"ID viaggio non valido"},400);
   const tr=await sb.from("viaggi").select("*").eq("id",tid).maybeSingle();if(tr.error)throw tr.error;if(!tr.data)return J({success:false,error:"Viaggio non trovato"},404);
   const bs=await sb.from("prenotazioni").select("id,cliente,cliente_nome,telefono,posti,totale,pagato,stato,fermata_partenza,posti_selezionati,riserva_aziendale,note").eq("viaggio_id",tid).limit(2000);if(bs.error)throw bs.error;
   const list=(bs.data||[]).filter(b=>!/annull|cancel|eliminat/i.test(T(b.stato)));
   let stopNames=[T(tr.data.luogo_partenza)];if(!Array.isArray(body.noteFlags)){const vf=await sb.from("viaggi_fermate").select("nome").eq("viaggio_id",tid).limit(100);if(!vf.error&&vf.data&&vf.data.length)stopNames=vf.data.map(x=>T(x.nome))}
   const flags=noteFlagsFrom(list,stopNames,body.noteFlags);
   const ps=await sb.from("prenotazione_posti").select("prenotazione_id,posto").eq("viaggio_id",tid).limit(6000);if(ps.error)throw ps.error;
   let bus="";const bid=tr.data.autobus_id;if(bid){const f=await sb.from("flotta").select("titolo,marca,modello,targa").eq("id",bid).maybeSingle();if(f.data)bus=(f.data.titolo||[f.data.marca,f.data.modello].filter(Boolean).join(" "))+(f.data.targa?" "+f.data.targa:"")}
   const bytes=await passengersPdf(tr.data,list,ps.data||[],bus,flags);
   return await store("liste-passeggeri/"+tid+".pdf",bytes,"DELGROSSO_Passeggeri_"+tripName(tr.data).replace(/[^a-zA-Z0-9_-]+/g,"_")+"_"+T(tr.data.data_partenza)+".pdf");
  }
  if(T(body.action)==="payments"){
   const tid=T(body.tripId),scope=T(body.scope)==="all"?"all":"due";if(!UUID.test(tid))return J({success:false,error:"ID viaggio non valido"},400);
   const tr=await sb.from("viaggi").select("*").eq("id",tid).maybeSingle();if(tr.error)throw tr.error;if(!tr.data)return J({success:false,error:"Viaggio non trovato"},404);
   const bs=await sb.from("prenotazioni").select("id,cliente,cliente_nome,telefono,posti,totale,pagato,stato,fermata_partenza,posti_selezionati,riserva_aziendale,created_at").eq("viaggio_id",tid).limit(2000);if(bs.error)throw bs.error;
   const list=(bs.data||[]).filter(b=>!b.riserva_aziendale&&!/annull|cancel|eliminat/i.test(T(b.stato)));
   const ps=await sb.from("prenotazione_posti").select("prenotazione_id,posto").eq("viaggio_id",tid).limit(6000);if(ps.error)throw ps.error;
   let bus="";const bid=tr.data.autobus_id;if(bid){const f=await sb.from("flotta").select("titolo,marca,modello,targa").eq("id",bid).maybeSingle();if(f.data)bus=(f.data.titolo||[f.data.marca,f.data.modello].filter(Boolean).join(" "))+(f.data.targa?" "+f.data.targa:"")}
   const bids=(bs.data||[]).map(b=>b.id);
   const pg=bids.length?await sb.from("pagamenti").select("prenotazione_id,importo,tipo,stato,metodo,metodo_pagamento,incassato_da_user_id,incassato_da").in("prenotazione_id",bids).limit(10000):{data:[]};if(pg.error)throw pg.error;
   const og=await sb.from("operatori_gestionale").select("user_id,nome,username");if(og.error)throw og.error;
   const bytes=await paymentsPdf(tr.data,list,ps.data||[],bus,scope,collectors(pg.data||[],og.data||[],list));
   const slug=tripName(tr.data).replace(/[^a-zA-Z0-9_-]+/g,"_");
   return await store("riepiloghi-pagamenti/"+tid+"-"+scope+".pdf",bytes,"DELGROSSO_"+(scope==="all"?"Riepilogo_pagamenti_":"Da_incassare_")+slug+"_"+T(tr.data.data_partenza)+".pdf");
  }
  const id=T(body.bookingId);
  if(!UUID.test(id))return J({success:false,error:"ID non valido"},400);
  const br=await sb.from("prenotazioni").select("*").eq("id",id).maybeSingle();
  if(br.error)throw br.error;if(!br.data)return J({success:false,error:"Prenotazione non trovata"},404);
  const b=br.data;
  if(b.riserva_aziendale||/annull|cancel|storn|rimbors/i.test(T(b.stato)))return J({success:false,error:"Prenotazione annullata: nessuna conferma da emettere"},400);
  const tr=await sb.from("viaggi").select("*").eq("id",b.viaggio_id).maybeSingle();
  if(tr.error)throw tr.error;
  const ps=await sb.from("prenotazione_posti").select("posto").eq("prenotazione_id",id);
  const pg=await sb.from("pagamenti").select("tipo,importo,metodo,metodo_pagamento,data_pagamento").eq("prenotazione_id",id).order("data_pagamento",{ascending:true});
  const r=await bookingPdf(b,tr.data||{},ps.data||[],pg.data||[]);
  return await store("whatsapp-conferme/"+id+".pdf",r.bytes,"DELGROSSO_Prenotazione_"+r.num.replace(/[^a-zA-Z0-9_-]/g,"_")+".pdf",{status:r.confirmed?"confirmed":"pending"});
 }catch(e){console.error("dg67-booking-pdf",e);return J({success:false,error:e instanceof Error?e.message:String(e)},500)}
});
