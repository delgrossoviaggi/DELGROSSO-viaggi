-- Cassa «per conto di» un altro operatore (21/12/2026).
-- Il gestionale lo usa solo Nicola: queste funzioni gli permettono di registrare, dal SUO account,
-- la cassa di Raffaele (anteprima, consegna di contanti, chiusura della sera).
-- Solo amministratori. Ogni riga resta con created_by = chi l'ha inserita e una nota
-- «registrato da X per conto di Y»; nel registro attività c'è la traccia.
-- Le funzioni esistenti (dg_cash_preview_v2, dg_transfer_cash, dg_close_cash_day_v2) NON cambiano.

-- 1) Anteprima della cassa di un operatore (stesso calcolo di dg_cash_preview_v2, ma per p_user_id)
CREATE OR REPLACE FUNCTION public.dg_cash_preview_for(p_user_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SET search_path TO ''
AS $function$
DECLARE
  me uuid := auth.uid();
  day date := (now() AT TIME ZONE 'Europe/Rome')::date;
  who uuid := coalesce(p_user_id, auth.uid());
  op text; prev public.cassa_chiusure%ROWTYPE; cur public.cassa_chiusure%ROWTYPE;
  has_prev boolean := false; has_cur boolean := false;
  opening numeric := 0; ti numeric := 0; tr numeric := 0; ni numeric := 0; nr numeric := 0;
  mi numeric := 0; mo numeric := 0; xi numeric := 0; xo numeric := 0;
  t numeric := 0; cnt integer := 0;
BEGIN
  IF me IS NULL OR NOT dg_private.has_permission('cassa','read') THEN RAISE EXCEPTION 'Lettura cassa non autorizzata'; END IF;
  IF who <> me AND NOT dg_private.has_permission('admin','write') THEN RAISE EXCEPTION 'Solo un amministratore vede la cassa di un altro operatore'; END IF;
  SELECT nome INTO op FROM public.operatori_gestionale WHERE user_id = who AND attivo = true;
  IF op IS NULL THEN RAISE EXCEPTION 'Operatore non attivo'; END IF;

  SELECT * INTO prev FROM public.cassa_chiusure WHERE operatore_user_id = who AND data_chiusura < day ORDER BY data_chiusura DESC, created_at DESC LIMIT 1;
  has_prev := FOUND;
  IF has_prev THEN opening := coalesce(prev.contanti_contati, 0); END IF;
  SELECT * INTO cur FROM public.cassa_chiusure WHERE operatore_user_id = who AND data_chiusura = day LIMIT 1;
  has_cur := FOUND;

  SELECT coalesce(sum(CASE WHEN lower(coalesce(tipo,'')) <> 'rimborso' THEN abs(importo) ELSE 0 END),0),
         coalesce(sum(CASE WHEN lower(coalesce(tipo,'')) = 'rimborso' THEN abs(importo) ELSE 0 END),0),
         count(*) INTO ti, tr, cnt
    FROM public.pagamenti
   WHERE incassato_da_user_id = who AND lower(coalesce(nullif(trim(metodo),''),metodo_pagamento,'')) LIKE '%contant%'
     AND (NOT has_prev OR created_at > prev.created_at) AND created_at <= now()
     AND lower(coalesce(stato,'')) NOT IN ('annullato','annullata','bozza');
  SELECT coalesce(sum(CASE WHEN lower(coalesce(tipo,'')) <> 'rimborso' THEN abs(importo) ELSE 0 END),0),
         coalesce(sum(CASE WHEN lower(coalesce(tipo,'')) = 'rimborso' THEN abs(importo) ELSE 0 END),0)
    INTO ni, nr FROM public.noleggi_bus_pagamenti
   WHERE incassato_da_user_id = who AND lower(coalesce(metodo,'')) LIKE '%contant%'
     AND (NOT has_prev OR created_at > prev.created_at) AND created_at <= now();
  SELECT coalesce(sum(CASE WHEN lower(coalesce(tipo,'')) = 'entrata' THEN abs(importo) ELSE 0 END),0),
         coalesce(sum(CASE WHEN lower(coalesce(tipo,'')) = 'uscita' THEN abs(importo) ELSE 0 END),0)
    INTO mi, mo FROM public.economia_movimenti
   WHERE operatore_user_id = who AND lower(coalesce(metodo,'')) LIKE '%contant%'
     AND pagamento_id IS NULL AND noleggio_pagamento_id IS NULL
     AND (NOT has_prev OR created_at > prev.created_at) AND created_at <= now()
     AND lower(coalesce(origine,'')) NOT LIKE 'automatico%'
     AND lower(coalesce(origine,'')) NOT LIKE 'migrazione_pagamenti%';
  SELECT coalesce(sum(CASE WHEN a_operatore_user_id = who THEN abs(importo) ELSE 0 END),0),
         coalesce(sum(CASE WHEN da_operatore_user_id = who THEN abs(importo) ELSE 0 END),0)
    INTO xi, xo FROM public.cassa_trasferimenti
   WHERE stato = 'Confermato' AND (a_operatore_user_id = who OR da_operatore_user_id = who)
     AND (NOT has_prev OR created_at > prev.created_at) AND created_at <= now();

  t := round(opening + ti + ni + mi + xi - tr - nr - mo - xo, 2);
  RETURN jsonb_build_object('success',true,'model','cassa_progressiva_v2','operator_id',who,'operatore',op,'date',day,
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
END $function$;

-- 2) Consegna di contanti da un operatore a un altro, registrata da un amministratore
CREATE OR REPLACE FUNCTION public.dg_transfer_cash_for(p_from_user_id uuid, p_to_user_id uuid, p_amount numeric, p_note text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  me uuid := auth.uid(); bal numeric; rid uuid; me_name text; from_name text; to_name text; full_note text;
BEGIN
  IF me IS NULL OR NOT dg_private.has_permission('cassa','write') THEN RAISE EXCEPTION 'Permesso cassa non autorizzato'; END IF;
  IF NOT dg_private.has_permission('admin','write') THEN RAISE EXCEPTION 'Solo un amministratore registra per conto di un altro operatore'; END IF;
  IF p_from_user_id IS NULL OR p_to_user_id IS NULL OR p_from_user_id = p_to_user_id THEN RAISE EXCEPTION 'Operatori non validi'; END IF;
  IF coalesce(p_amount,0) <= 0 OR p_amount <> round(p_amount,2) THEN RAISE EXCEPTION 'Importo non valido'; END IF;
  SELECT coalesce(nullif(trim(nome),''),username) INTO from_name FROM public.operatori_gestionale WHERE user_id = p_from_user_id AND attivo = true;
  SELECT coalesce(nullif(trim(nome),''),username) INTO to_name FROM public.operatori_gestionale WHERE user_id = p_to_user_id AND attivo = true;
  IF from_name IS NULL OR to_name IS NULL THEN RAISE EXCEPTION 'Operatore non attivo'; END IF;
  SELECT coalesce(nullif(trim(nome),''),username) INTO me_name FROM public.operatori_gestionale WHERE user_id = me;
  SELECT cassa_netto INTO bal FROM public.dg_cassa_operatori WHERE user_id = p_from_user_id;
  IF coalesce(bal,0) < p_amount THEN RAISE EXCEPTION 'Cassa insufficiente: % ha %', from_name, coalesce(bal,0); END IF;
  full_note := concat_ws(' ', nullif(trim(coalesce(p_note,'')),''),
    CASE WHEN me <> p_from_user_id THEN '(registrato da ' || coalesce(me_name,'amministratore') || ' per conto di ' || from_name || ')' END);
  INSERT INTO public.cassa_trasferimenti(da_operatore_user_id, a_operatore_user_id, importo, note, created_by)
  VALUES (p_from_user_id, p_to_user_id, round(p_amount,2), nullif(full_note,''), me)
  RETURNING id INTO rid;
  INSERT INTO public.audit_log_gestionale(user_id, azione, entita, entita_id, descrizione, dati)
  VALUES (me, 'TRASFERIMENTO_CASSA_PER_CONTO', 'cassa_trasferimenti', rid,
          'Consegna di contanti da ' || from_name || ' a ' || to_name || ' registrata da ' || coalesce(me_name,'amministratore'),
          jsonb_build_object('da_operatore', p_from_user_id, 'a_operatore', p_to_user_id, 'importo', round(p_amount,2), 'note', p_note));
  RETURN jsonb_build_object('success', true, 'id', rid, 'importo', round(p_amount,2));
END $function$;

-- 3) Chiusura della sera della cassa di un operatore, registrata da un amministratore
CREATE OR REPLACE FUNCTION public.dg_close_cash_day_for(p_user_id uuid, p_counted numeric, p_note text DEFAULT NULL::text)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  me uuid := auth.uid(); d date := (now() AT TIME ZONE 'Europe/Rome')::date;
  who uuid := coalesce(p_user_id, auth.uid());
  summary jsonb; theoretical numeric; diff numeric; rid uuid; me_name text; full_note text;
BEGIN
  IF me IS NULL OR NOT dg_private.has_permission('cassa','write') THEN RAISE EXCEPTION 'Chiusura non autorizzata'; END IF;
  IF who <> me AND NOT dg_private.has_permission('admin','write') THEN RAISE EXCEPTION 'Solo un amministratore chiude la cassa di un altro operatore'; END IF;
  IF p_counted IS NULL OR p_counted < 0 OR p_counted <> round(p_counted,2) THEN RAISE EXCEPTION 'Importo contato non valido'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('dg_cash_close_v2'), hashtext(who::text));
  summary := public.dg_cash_preview_for(who);
  theoretical := (summary->>'saldo_teorico')::numeric;
  diff := round(p_counted - theoretical, 2);
  IF abs(diff) >= 0.01 AND nullif(trim(coalesce(p_note,'')),'') IS NULL THEN
    RAISE EXCEPTION 'Inserisci una nota per la differenza di cassa';
  END IF;
  SELECT coalesce(nullif(trim(nome),''),username) INTO me_name FROM public.operatori_gestionale WHERE user_id = me;
  full_note := concat_ws(' ', nullif(trim(coalesce(p_note,'')),''),
    CASE WHEN me <> who THEN '(chiusa da ' || coalesce(me_name,'amministratore') || ' per conto di ' || (summary->>'operatore') || ')' END);
  INSERT INTO public.cassa_chiusure(data_chiusura, operatore_user_id, operatore, saldo_teorico, contanti_contati, note, created_by, updated_at)
  VALUES (d, who, summary->>'operatore', theoretical, p_counted, nullif(full_note,''), me, now())
  ON CONFLICT (data_chiusura, operatore_user_id) DO UPDATE
    SET saldo_teorico = excluded.saldo_teorico, contanti_contati = excluded.contanti_contati, note = excluded.note, updated_at = now()
  RETURNING id INTO rid;
  INSERT INTO public.audit_log_gestionale(user_id, azione, entita, entita_id, descrizione, dati)
  VALUES (me, 'CHIUSURA_CASSA_PER_CONTO', 'cassa_chiusure', rid,
          'Chiusura della cassa di ' || (summary->>'operatore') || ' registrata da ' || coalesce(me_name,'amministratore'),
          summary || jsonb_build_object('contato', p_counted, 'differenza', diff));
  RETURN summary || jsonb_build_object('success', true, 'id', rid, 'contato', p_counted, 'differenza', diff);
END $function$;

REVOKE ALL ON FUNCTION public.dg_cash_preview_for(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dg_transfer_cash_for(uuid, uuid, numeric, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.dg_close_cash_day_for(uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dg_cash_preview_for(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dg_transfer_cash_for(uuid, uuid, numeric, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.dg_close_cash_day_for(uuid, numeric, text) TO authenticated;
