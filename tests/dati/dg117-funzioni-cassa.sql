CREATE OR REPLACE FUNCTION public.dg_cash_preview_v2(p_date date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
  me uuid := auth.uid();
  today date := (now() AT TIME ZONE 'Europe/Rome')::date;
  day date := coalesce(p_date,(now() AT TIME ZONE 'Europe/Rome')::date);
  op text; prev public.cassa_chiusure%ROWTYPE; cur public.cassa_chiusure%ROWTYPE;
  has_prev boolean:=false; has_cur boolean:=false;
  opening numeric:=0; ti numeric:=0; tr numeric:=0; ni numeric:=0; nr numeric:=0;
  mi numeric:=0; mo numeric:=0; xi numeric:=0; xo numeric:=0;
  t numeric:=0; cnt integer:=0;
BEGIN
  IF me IS NULL OR NOT dg_private.has_permission('cassa','read') THEN RAISE EXCEPTION 'Lettura cassa non autorizzata'; END IF;
  IF day <> today THEN RAISE EXCEPTION 'Cassa progressiva disponibile soltanto per oggi'; END IF;
  SELECT nome INTO op FROM public.operatori_gestionale WHERE user_id=me AND attivo=true;
  IF op IS NULL THEN RAISE EXCEPTION 'Operatore non attivo'; END IF;
  SELECT * INTO prev FROM public.cassa_chiusure WHERE operatore_user_id=me AND data_chiusura<day ORDER BY data_chiusura DESC,created_at DESC LIMIT 1;
  has_prev:=FOUND;
  IF has_prev THEN opening:=coalesce(prev.contanti_contati,0); END IF;
  SELECT * INTO cur FROM public.cassa_chiusure WHERE operatore_user_id=me AND data_chiusura=day LIMIT 1;
  has_cur:=FOUND;
  SELECT coalesce(sum(CASE WHEN lower(coalesce(tipo,''))<>'rimborso' THEN abs(importo) ELSE 0 END),0),
         coalesce(sum(CASE WHEN lower(coalesce(tipo,''))='rimborso' THEN abs(importo) ELSE 0 END),0),
         count(*) INTO ti,tr,cnt
    FROM public.pagamenti
   WHERE incassato_da_user_id=me AND lower(coalesce(nullif(trim(metodo),''),metodo_pagamento,'')) LIKE '%contant%'
     AND (NOT has_prev OR created_at>prev.created_at) AND created_at<=now()
     AND lower(coalesce(stato,'')) NOT IN ('annullato','annullata','bozza');
  SELECT coalesce(sum(CASE WHEN lower(coalesce(tipo,''))<>'rimborso' THEN abs(importo) ELSE 0 END),0),
         coalesce(sum(CASE WHEN lower(coalesce(tipo,''))='rimborso' THEN abs(importo) ELSE 0 END),0)
    INTO ni,nr FROM public.noleggi_bus_pagamenti
   WHERE incassato_da_user_id=me AND lower(coalesce(metodo,'')) LIKE '%contant%'
     AND (NOT has_prev OR created_at>prev.created_at) AND created_at<=now();
  SELECT coalesce(sum(CASE WHEN lower(coalesce(tipo,''))='entrata' THEN abs(importo) ELSE 0 END),0),
         coalesce(sum(CASE WHEN lower(coalesce(tipo,''))='uscita' THEN abs(importo) ELSE 0 END),0)
    INTO mi,mo FROM public.economia_movimenti
   WHERE operatore_user_id=me AND lower(coalesce(metodo,'')) LIKE '%contant%'
     AND pagamento_id IS NULL AND noleggio_pagamento_id IS NULL
     AND (NOT has_prev OR created_at>prev.created_at) AND created_at<=now()
     AND lower(coalesce(origine,'')) NOT LIKE 'automatico%'
     AND lower(coalesce(origine,'')) NOT LIKE 'migrazione_pagamenti%';
  SELECT coalesce(sum(CASE WHEN a_operatore_user_id=me THEN abs(importo) ELSE 0 END),0),
         coalesce(sum(CASE WHEN da_operatore_user_id=me THEN abs(importo) ELSE 0 END),0)
    INTO xi,xo FROM public.cassa_trasferimenti
   WHERE stato='Confermato' AND (a_operatore_user_id=me OR da_operatore_user_id=me)
     AND (NOT has_prev OR created_at>prev.created_at) AND created_at<=now();
  t:=round(opening+ti+ni+mi+xi-tr-nr-mo-xo,2);
  RETURN jsonb_build_object('success',true,'model','cassa_progressiva_v2','operator_id',me,'operatore',op,'date',day,
    'previous_date',CASE WHEN has_prev THEN prev.data_chiusura ELSE NULL END,
    'previous_closed_at',CASE WHEN has_prev THEN prev.created_at ELSE NULL END,
    'saldo_iniziale',round(opening,2),'incassi_viaggi',round(ti,2),'rimborsi_viaggi',round(tr,2),
    'incassi_noleggi',round(ni,2),'rimborsi_noleggi',round(nr,2),
    'entrate_manual',round(mi,2),'uscite_manual',round(mo,2),
    'trasferimenti_entrata',round(xi,2),'trasferimenti_uscita',round(xo,2),
    'delta',round(t-opening,2),'saldo_teorico',t,'cash_payments_count',cnt,
    'today_closed',has_cur,
    'today_counted',CASE WHEN has_cur THEN cur.contanti_contati ELSE NULL END,
    'today_difference',CASE WHEN has_cur THEN cur.differenza ELSE NULL END,
    'today_note',CASE WHEN has_cur THEN cur.note ELSE NULL END);
END $function$
;
CREATE OR REPLACE FUNCTION public.dg_close_cash_day_v2(p_counted numeric, p_note text DEFAULT NULL::text, p_date date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
DECLARE
 me uuid:=auth.uid(); d date:=(now() AT TIME ZONE 'Europe/Rome')::date;
 summary jsonb; theoretical numeric; diff numeric; rid uuid;
BEGIN
 IF me IS NULL OR NOT dg_private.has_permission('cassa','write') THEN RAISE EXCEPTION 'Chiusura non autorizzata'; END IF;
 IF coalesce(p_date,d)<>d THEN RAISE EXCEPTION 'Non e consentito chiudere date passate o future'; END IF;
 IF p_counted IS NULL OR p_counted<0 OR p_counted<>round(p_counted,2) THEN RAISE EXCEPTION 'Importo contato non valido'; END IF;
 PERFORM pg_advisory_xact_lock(hashtext('dg_cash_close_v2'),hashtext(me::text));
 summary:=public.dg_cash_preview_v2(d); theoretical:=(summary->>'saldo_teorico')::numeric;
 diff:=round(p_counted-theoretical,2);
 IF abs(diff)>=0.01 AND nullif(trim(coalesce(p_note,'')),'') IS NULL THEN
   RAISE EXCEPTION 'Inserisci una nota per la differenza di cassa';
 END IF;
 INSERT INTO public.cassa_chiusure(data_chiusura,operatore_user_id,operatore,saldo_teorico,contanti_contati,note,created_by,updated_at)
 VALUES(d,me,summary->>'operatore',theoretical,p_counted,nullif(trim(coalesce(p_note,'')),''),me,now())
 ON CONFLICT(data_chiusura,operatore_user_id) DO UPDATE
 SET saldo_teorico=excluded.saldo_teorico,contanti_contati=excluded.contanti_contati,note=excluded.note,updated_at=now()
 RETURNING id INTO rid;
 INSERT INTO public.audit_log_gestionale(user_id,azione,entita,entita_id,descrizione,dati)
 VALUES(me,'CHIUSURA_CASSA_PROGRESSIVA','cassa_chiusure',rid,'Chiusura progressiva senza doppio conteggio',
  summary||jsonb_build_object('contato',p_counted,'differenza',diff));
 RETURN summary||jsonb_build_object('success',true,'id',rid,'contato',p_counted,'differenza',diff);
END $function$
;
CREATE OR REPLACE FUNCTION public.dg_close_cash_day(p_counted numeric, p_note text DEFAULT NULL::text, p_date date DEFAULT CURRENT_DATE)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  me uuid := auth.uid();
  op text;
  theoretical numeric;
  rid uuid;
begin
  if me is null or not dg_private.has_permission('cassa','write') then
    raise exception 'Operazione cassa non autorizzata';
  end if;
  if p_counted is null or p_counted < 0 then
    raise exception 'Importo contato non valido';
  end if;
  select nome into op from public.operatori_gestionale where user_id=me and attivo=true;
  if op is null then raise exception 'Operatore non attivo'; end if;
  select coalesce(contanti_netto,0) into theoretical from public.dg_cassa_operatori where user_id=me;
  theoretical := coalesce(theoretical,0);
  insert into public.cassa_chiusure(data_chiusura,operatore_user_id,operatore,saldo_teorico,contanti_contati,note,created_by,updated_at)
  values(coalesce(p_date,current_date),me,op,round(theoretical,2),round(p_counted,2),nullif(trim(coalesce(p_note,'')),''),me,now())
  on conflict(data_chiusura,operatore_user_id) do update
    set saldo_teorico=excluded.saldo_teorico,
        contanti_contati=excluded.contanti_contati,
        note=excluded.note,
        updated_at=now()
  returning id into rid;
  insert into public.audit_log_gestionale(user_id,azione,entita,entita_id,descrizione,dati)
  values(me,'CHIUSURA_CASSA','cassa_chiusure',rid,'Chiusura cassa contanti giornaliera',
    jsonb_build_object('data',coalesce(p_date,current_date),'teorico_contanti',round(theoretical,2),'contato',round(p_counted,2),'differenza',round(p_counted-theoretical,2),'note',p_note));
  return jsonb_build_object('success',true,'id',rid,'teorico',round(theoretical,2),'contato',round(p_counted,2),'differenza',round(p_counted-theoretical,2));
end $function$
;
