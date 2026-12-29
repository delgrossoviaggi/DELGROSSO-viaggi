-- DG120: bus esterno (di un collega) dal gestionale nuovo (29/12/2026).
-- ESEGUITA il 29/12/2026 con il sì di Nicola.
-- Oggi il bus esterno si mette solo dal gestionale vecchio, con più passaggi separati. Qui ogni richiesta è una: o cambia tutto o non cambia niente.
--   dg_bus_esterno_v1: la corsa passa su un bus esterno, con i posti dei passeggeri (come dg_cambia_bus_v1).
--   dg_bis_esterno_v1: si apre un secondo bus, esterno. Lo stesso p_nuovo_id ripetuto non ne apre due.
-- Aggiunge tre funzioni nuove; non cambia funzioni esistenti né righe salvate.
-- p_configurazione è la piantina: posti numerati da 1 in poi, tutti in vendita. "name" è il nome che vedono solo gli operatori.
-- Per tornare indietro: rimettere online la pagina di prima, poi
--   drop function public.dg_bus_esterno_v1(uuid, uuid, jsonb, jsonb, jsonb);
--   drop function public.dg_bis_esterno_v1(uuid, uuid, jsonb, boolean);
--   drop function dg_private.dg120_conta_posti(jsonb);
CREATE OR REPLACE FUNCTION dg_private.dg120_conta_posti(p_cfg jsonb)
RETURNS integer
LANGUAGE plpgsql IMMUTABLE
SET search_path TO ''
AS $function$
DECLARE n integer; buoni integer;
BEGIN
  IF jsonb_typeof(p_cfg) IS DISTINCT FROM 'object' OR jsonb_typeof(p_cfg->'rows') IS DISTINCT FROM 'array' OR length(coalesce(p_cfg->>'name','')) NOT BETWEEN 2 AND 80 THEN RAISE EXCEPTION 'PIANTINA_NON_VALIDA'; END IF;
  -- buoni = quanti numeri diversi, scritti bene e in vendita; devono essere tutti, e il più alto deve essere il loro numero
  SELECT count(*), count(DISTINCT c.value->>'id') FILTER (WHERE c.value->>'id' ~ '^[1-9][0-9]{0,2}$' AND coalesce(c.value->>'status','available') = 'available') INTO n, buoni
    FROM jsonb_array_elements(p_cfg->'rows') rw, jsonb_array_elements(rw.value->'cells') c WHERE c.value->>'type' = 'seat';
  IF n NOT BETWEEN 1 AND 100 OR buoni <> n THEN RAISE EXCEPTION 'PIANTINA_NON_VALIDA'; END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_cfg->'rows') rw, jsonb_array_elements(rw.value->'cells') c WHERE c.value->>'type' = 'seat' AND (c.value->>'id')::integer > n)
  THEN RAISE EXCEPTION 'PIANTINA_NON_VALIDA'; END IF;
  RETURN n;
END $function$;
REVOKE ALL ON FUNCTION dg_private.dg120_conta_posti(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION dg_private.dg120_conta_posti(jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.dg_bus_esterno_v1(p_trip_id uuid, p_bus_prima uuid, p_prima jsonb, p_posti jsonb, p_configurazione jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v public.viaggi%rowtype; occupati integer; capienza integer; ora jsonb; r record;
BEGIN
  IF auth.uid() IS NULL OR NOT dg_private.has_permission('operazioni','write') THEN RAISE EXCEPTION 'OPERATORE_NON_AUTORIZZATO' USING errcode='42501'; END IF;
  IF p_trip_id IS NULL OR jsonb_typeof(p_prima) IS DISTINCT FROM 'object' OR jsonb_typeof(p_posti) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'DATI_NON_VALIDI'; END IF;
  capienza := dg_private.dg120_conta_posti(p_configurazione);

  -- le prenotazioni, anche quelle dal sito, aspettano che il cambio sia finito
  PERFORM pg_advisory_xact_lock(hashtext('public_booking:' || p_trip_id::text));
  SELECT * INTO v FROM public.viaggi WHERE id = p_trip_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'VIAGGIO_NON_TROVATO'; END IF;
  IF coalesce(v.stato,'') ~* 'annull|cancel' THEN RAISE EXCEPTION 'VIAGGIO_ANNULLATO'; END IF;
  PERFORM 1 FROM public.prenotazioni WHERE viaggio_id = p_trip_id ORDER BY id FOR UPDATE;

  -- la pagina deve aver visto la situazione di adesso
  IF v.autobus_id IS DISTINCT FROM p_bus_prima THEN RAISE EXCEPTION 'DATI_CAMBIATI: bus'; END IF;
  SELECT coalesce(jsonb_object_agg(x.id, x.posti), '{}'::jsonb) INTO ora
    FROM (SELECT prenotazione_id::text AS id, jsonb_agg(btrim(pp.posto) ORDER BY btrim(pp.posto)) AS posti FROM public.prenotazione_posti pp WHERE pp.viaggio_id = p_trip_id GROUP BY 1) x;
  IF ora IS DISTINCT FROM (SELECT coalesce(jsonb_object_agg(e.key, (SELECT jsonb_agg(btrim(y) ORDER BY btrim(y)) FROM jsonb_array_elements_text(e.value) y)), '{}'::jsonb) FROM jsonb_each(p_prima) e)
  THEN RAISE EXCEPTION 'DATI_CAMBIATI: posti'; END IF;
  -- nessuno perde o guadagna posti
  FOR r IN SELECT e.key, e.value FROM jsonb_each(p_posti) e LOOP
    IF NOT ora ? r.key OR jsonb_array_length(r.value) <> jsonb_array_length(ora->r.key)
       OR (SELECT count(DISTINCT btrim(y)) FROM jsonb_array_elements_text(r.value) y) <> jsonb_array_length(r.value)
    THEN RAISE EXCEPTION 'POSTI_NON_VALIDI'; END IF;
  END LOOP;
  SELECT coalesce(sum(p.posti), 0)::integer INTO occupati FROM public.prenotazioni p WHERE p.viaggio_id = p_trip_id AND coalesce(p.stato,'') !~* 'annull|cancel';
  IF capienza < occupati THEN RAISE EXCEPTION 'BUS_TROPPO_PICCOLO'; END IF;

  -- chi cambia lascia il posto, si cambia il bus, poi ognuno prende il suo: così due persone possono scambiarsi
  FOR r IN SELECT e.key FROM jsonb_each(p_posti) e ORDER BY e.key LOOP PERFORM public.dg_sync_booking_seats(r.key::uuid, ARRAY[]::text[]); END LOOP;
  INSERT INTO public.dg3_autobus_esterni_viaggio AS e (viaggio_id, posti_totali, tipo_servizio, disposizione_verificata, attivo, configurazione, layout_id)
    VALUES (p_trip_id, capienza, 'Autobus di collega', false, true, p_configurazione, NULL)
    ON CONFLICT (viaggio_id) DO UPDATE SET posti_totali = excluded.posti_totali, tipo_servizio = excluded.tipo_servizio, disposizione_verificata = false, attivo = true,
      configurazione = excluded.configurazione, layout_id = NULL, versione = e.versione + 1;
  -- il controllo automatico del secondo bus rimette sul sito solo le corse con un bus della flotta: qui lo si fa a mano
  UPDATE public.viaggi SET autobus_id = NULL, autobus = NULL,
      posti_totali = capienza, posti_occupati = occupati, posti_liberi = capienza - occupati,
      stato = CASE WHEN occupati >= capienza THEN 'SOLD OUT'
                   WHEN upper(coalesce(stato,'')) = 'SOLD OUT' AND NOT coalesce(sold_out_manual, false) THEN coalesce(nullif(stato_pre_sold_out,''), 'Programmato')
                   ELSE stato END,
      pubblicato = CASE WHEN bis_auto_hidden AND occupati < capienza THEN 'SI' ELSE pubblicato END,
      online_hidden_at = CASE WHEN bis_auto_hidden AND occupati < capienza THEN NULL ELSE online_hidden_at END,
      bis_auto_hidden = coalesce(bis_auto_hidden, false) AND occupati >= capienza,
      updated_at = now()
    WHERE id = p_trip_id;
  FOR r IN SELECT e.key, ARRAY(SELECT btrim(y) FROM jsonb_array_elements_text(e.value) y) AS posti FROM jsonb_each(p_posti) e ORDER BY e.key LOOP PERFORM public.dg_sync_booking_seats(r.key::uuid, r.posti); END LOOP;

  -- controllo finale: se qualcosa non torna si annulla tutto
  IF (SELECT jsonb_object_agg(x.id, x.posti) FROM (SELECT prenotazione_id::text AS id, jsonb_agg(btrim(pp.posto) ORDER BY btrim(pp.posto)) AS posti FROM public.prenotazione_posti pp WHERE pp.viaggio_id = p_trip_id GROUP BY 1) x)
     IS DISTINCT FROM (SELECT jsonb_object_agg(e.key, (SELECT jsonb_agg(btrim(y) ORDER BY btrim(y)) FROM jsonb_array_elements_text(e.value) y)) FROM jsonb_each(ora || p_posti) e)
  THEN RAISE EXCEPTION 'POSTI_NON_RICONCILIATI'; END IF;
  -- i posti del bus esterno sono 1..capienza (dg120_conta_posti)
  IF EXISTS (SELECT 1 FROM public.prenotazione_posti pp WHERE pp.viaggio_id = p_trip_id AND CASE WHEN btrim(pp.posto) ~ '^[1-9][0-9]{0,2}$' THEN btrim(pp.posto)::integer > capienza ELSE true END)
  THEN RAISE EXCEPTION 'POSTO_NON_PRENOTABILE_O_BLOCCATO'; END IF;

  INSERT INTO public.audit_log_gestionale(user_id, azione, entita, entita_id, descrizione, dati)
  VALUES (auth.uid(), 'CAMBIO_BUS_ESTERNO', 'viaggi', p_trip_id, 'Passaggio su un bus esterno con i posti, in un’operazione sola',
          jsonb_build_object('bus_prima', p_bus_prima, 'bus_esterno', p_configurazione->>'name', 'posti', capienza, 'posti_prima', ora, 'posti_cambiati', p_posti));
  RETURN jsonb_build_object('success', true, 'posti_totali', capienza, 'cambiate', (SELECT count(*) FROM jsonb_object_keys(p_posti)));
END $function$;
REVOKE ALL ON FUNCTION public.dg_bus_esterno_v1(uuid, uuid, jsonb, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dg_bus_esterno_v1(uuid, uuid, jsonb, jsonb, jsonb) TO authenticated;

CREATE OR REPLACE FUNCTION public.dg_bis_esterno_v1(p_trip_id uuid, p_nuovo_id uuid, p_configurazione jsonb, p_publish boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  root public.viaggi%rowtype; n public.viaggi%rowtype; capienza integer; numero integer; radice uuid;
BEGIN
  IF auth.uid() IS NULL OR NOT dg_private.has_permission('operazioni','write') THEN RAISE EXCEPTION 'OPERATORE_NON_AUTORIZZATO' USING errcode='42501'; END IF;
  IF p_trip_id IS NULL OR p_nuovo_id IS NULL THEN RAISE EXCEPTION 'DATI_NON_VALIDI'; END IF;
  capienza := dg_private.dg120_conta_posti(p_configurazione);
  SELECT coalesce(bis_parent_id, id) INTO radice FROM public.viaggi WHERE id = p_trip_id;
  SELECT * INTO root FROM public.viaggi WHERE id = radice FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'VIAGGIO_NON_TROVATO'; END IF;
  -- la stessa richiesta arrivata due volte non apre due bus
  SELECT * INTO n FROM public.viaggi WHERE id = p_nuovo_id;
  IF FOUND THEN
    IF n.bis_parent_id IS DISTINCT FROM root.id THEN RAISE EXCEPTION 'DATI_NON_VALIDI'; END IF;
    RETURN jsonb_build_object('success', true, 'trip_id', n.id, 'posti_totali', n.posti_totali, 'ripetuta', true);
  END IF;
  IF coalesce(root.stato,'') ~* 'annull|cancel' THEN RAISE EXCEPTION 'VIAGGIO_ANNULLATO'; END IF;
  SELECT coalesce(max(v.bis_numero), 1) + 1 INTO numero FROM public.viaggi v WHERE v.id = root.id OR v.bis_parent_id = root.id;

  -- stessi campi di dg_open_trip_bis_v1, senza bus della flotta
  INSERT INTO public.viaggi(id, titolo, destinazione, luogo_partenza, data_partenza, ora_partenza, prezzo, descrizione, locandina, immagine, autobus, autobus_id,
      posti_totali, posti_liberi, posti_occupati, stato, pubblicato, id_viaggio, costo_totale, minimo_partecipanti, sold_out_manual, online_hidden_at, bis_parent_id, bis_numero, bis_auto_hidden, created_at, updated_at)
    VALUES (p_nuovo_id, btrim(regexp_replace(coalesce(root.titolo, root.destinazione, 'Viaggio'), '\s+[—-]\s+BIS.*$', '', 'i')) || ' — BIS · BUS ' || numero,
      root.destinazione, root.luogo_partenza, root.data_partenza, root.ora_partenza, root.prezzo, root.descrizione, root.locandina, root.immagine, NULL, NULL,
      capienza, capienza, 0, 'Programmato', CASE WHEN p_publish THEN 'SI' ELSE 'NO' END, 'DG-V-' || upper(substr(replace(p_nuovo_id::text, '-', ''), 1, 8)),
      0, coalesce(root.minimo_partecipanti, 40), false, CASE WHEN p_publish THEN NULL ELSE now() END, root.id, numero, false, now(), now());
  INSERT INTO public.dg3_autobus_esterni_viaggio(viaggio_id, posti_totali, tipo_servizio, disposizione_verificata, attivo, configurazione)
    VALUES (p_nuovo_id, capienza, 'Autobus di collega', false, true, p_configurazione);
  INSERT INTO public.viaggi_fermate(viaggio_id, nome, orario, punto_incontro, ordine, attiva, sul_sito, prezzo)
    SELECT p_nuovo_id, f.nome, f.orario, f.punto_incontro, f.ordine, f.attiva, coalesce(f.sul_sito, true), f.prezzo FROM public.viaggi_fermate f WHERE f.viaggio_id = root.id ORDER BY f.ordine;
  IF NOT FOUND THEN
    INSERT INTO public.viaggi_fermate(viaggio_id, nome, ordine, attiva)
      SELECT p_nuovo_id, btrim(x), ord, true FROM unnest(string_to_array(root.luogo_partenza, '|')) WITH ORDINALITY u(x, ord) WHERE btrim(x) <> '';
  END IF;
  -- come per il secondo bus della flotta: se il primo è pieno, sul sito resta solo quello con posto
  IF p_publish AND root.autobus_id IS NOT NULL AND coalesce(root.posti_liberi, 0) <= 0 AND upper(coalesce(root.pubblicato,'')) = 'SI' THEN
    UPDATE public.viaggi SET pubblicato = 'NO', online_hidden_at = now(), bis_auto_hidden = true, updated_at = now() WHERE id = root.id;
  END IF;
  INSERT INTO public.audit_log_gestionale(user_id, azione, entita, entita_id, descrizione, dati)
  VALUES (auth.uid(), 'APRI_BIS_ESTERNO', 'viaggi', p_nuovo_id, 'Aperto un secondo bus, esterno',
          jsonb_build_object('root_trip_id', root.id, 'bis_numero', numero, 'bus_esterno', p_configurazione->>'name', 'posti', capienza, 'sul_sito', p_publish));
  RETURN jsonb_build_object('success', true, 'trip_id', p_nuovo_id, 'posti_totali', capienza, 'bis_numero', numero);
END $function$;
REVOKE ALL ON FUNCTION public.dg_bis_esterno_v1(uuid, uuid, jsonb, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dg_bis_esterno_v1(uuid, uuid, jsonb, boolean) TO authenticated;
