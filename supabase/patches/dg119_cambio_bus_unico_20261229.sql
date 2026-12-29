-- DG119: cambio bus in un'operazione sola (29/12/2026).
-- ESEGUITA il 29/12/2026 con il sì di Nicola.
-- Oggi la pagina cambia il bus e poi i posti con tante richieste: se la linea cade a metà restano bus e posti sbagliati.
-- Con questa funzione la richiesta è una: o cambia tutto o non cambia niente.
-- Aggiunge una funzione nuova; non cambia funzioni esistenti né righe salvate.
-- p_prima = tutti i posti occupati che la pagina ha letto; p_posti = solo le prenotazioni che cambiano posto.
-- Tutti e due: {"id prenotazione": ["1","2"]}. Se nel frattempo qualcosa è cambiato si ferma.
-- Per tornare indietro: rimettere online la pagina di prima, poi
--   drop function public.dg_cambia_bus_v1(uuid, uuid, uuid, jsonb, jsonb);
CREATE OR REPLACE FUNCTION public.dg_cambia_bus_v1(p_trip_id uuid, p_bus_id uuid, p_bus_prima uuid, p_prima jsonb, p_posti jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path TO ''
AS $function$
DECLARE
  v public.viaggi%rowtype; f public.flotta%rowtype;
  occupati integer; ora jsonb; cfg jsonb; r record; posto text;
BEGIN
  IF auth.uid() IS NULL OR NOT dg_private.has_permission('operazioni','write') THEN RAISE EXCEPTION 'OPERATORE_NON_AUTORIZZATO' USING errcode='42501'; END IF;
  IF p_trip_id IS NULL OR p_bus_id IS NULL OR jsonb_typeof(p_prima) IS DISTINCT FROM 'object' OR jsonb_typeof(p_posti) IS DISTINCT FROM 'object' THEN RAISE EXCEPTION 'DATI_NON_VALIDI'; END IF;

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

  SELECT * INTO f FROM public.flotta WHERE id = p_bus_id AND coalesce(attivo, true);
  IF NOT FOUND THEN RAISE EXCEPTION 'BUS_NON_TROVATO_O_NON_ATTIVO'; END IF;
  SELECT coalesce(sum(p.posti), 0)::integer INTO occupati FROM public.prenotazioni p WHERE p.viaggio_id = p_trip_id AND coalesce(p.stato,'') !~* 'annull|cancel';
  IF coalesce(f.posti, 0) < greatest(occupati, 1) THEN RAISE EXCEPTION 'BUS_TROPPO_PICCOLO'; END IF;
  PERFORM public.dg_assert_fleet_free(p_bus_id, v.data_partenza, v.data_partenza, v.id, NULL);

  -- chi cambia lascia il posto, si cambia il bus, poi ognuno prende il suo: così due persone possono scambiarsi
  FOR r IN SELECT e.key FROM jsonb_each(p_posti) e ORDER BY e.key LOOP PERFORM public.dg_sync_booking_seats(r.key::uuid, ARRAY[]::text[]); END LOOP;
  UPDATE public.viaggi SET autobus_id = f.id, autobus = coalesce(f.titolo, btrim(concat_ws(' ', f.marca, f.modello))),
      posti_totali = f.posti, posti_occupati = occupati, posti_liberi = f.posti - occupati,
      stato = CASE WHEN occupati >= f.posti THEN 'SOLD OUT'
                   WHEN upper(coalesce(stato,'')) = 'SOLD OUT' AND NOT coalesce(sold_out_manual, false) THEN coalesce(nullif(stato_pre_sold_out,''), 'Programmato')
                   ELSE stato END,
      updated_at = now()
    WHERE id = p_trip_id;
  FOR r IN SELECT e.key, ARRAY(SELECT btrim(y) FROM jsonb_array_elements_text(e.value) y) AS posti FROM jsonb_each(p_posti) e ORDER BY e.key LOOP PERFORM public.dg_sync_booking_seats(r.key::uuid, r.posti); END LOOP;

  -- controllo finale: se qualcosa non torna si annulla tutto
  SELECT * INTO v FROM public.viaggi WHERE id = p_trip_id;
  IF v.autobus_id IS DISTINCT FROM p_bus_id THEN RAISE EXCEPTION 'Mezzo assegnato a un altro viaggio'; END IF;
  IF (SELECT jsonb_object_agg(x.id, x.posti) FROM (SELECT prenotazione_id::text AS id, jsonb_agg(btrim(pp.posto) ORDER BY btrim(pp.posto)) AS posti FROM public.prenotazione_posti pp WHERE pp.viaggio_id = p_trip_id GROUP BY 1) x)
     IS DISTINCT FROM (SELECT jsonb_object_agg(e.key, (SELECT jsonb_agg(btrim(y) ORDER BY btrim(y)) FROM jsonb_array_elements_text(e.value) y)) FROM jsonb_each(ora || p_posti) e)
  THEN RAISE EXCEPTION 'POSTI_NON_RICONCILIATI'; END IF;
  SELECT coalesce((SELECT t.configurazione FROM public.dg28_trip_layouts t WHERE t.viaggio_id = p_trip_id AND t.autobus_id = p_bus_id), (SELECT b.configurazione FROM public.dg28_bus_layouts b WHERE b.autobus_id = p_bus_id)) INTO cfg;
  IF cfg IS NOT NULL THEN
    SELECT pp.posto INTO posto FROM public.prenotazione_posti pp WHERE pp.viaggio_id = p_trip_id AND NOT EXISTS (
      SELECT 1 FROM jsonb_array_elements(cfg->'rows') rw, jsonb_array_elements(rw.value->'cells') c
      WHERE c.value->>'type' = 'seat' AND c.value->>'id' = btrim(pp.posto) AND coalesce(c.value->>'status','available') = 'available') LIMIT 1;
    IF FOUND THEN RAISE EXCEPTION 'POSTO_NON_PRENOTABILE_O_BLOCCATO: %', posto; END IF;
  END IF;

  INSERT INTO public.audit_log_gestionale(user_id, azione, entita, entita_id, descrizione, dati)
  VALUES (auth.uid(), 'CAMBIO_BUS', 'viaggi', p_trip_id, 'Cambio bus con i posti, in un’operazione sola',
          jsonb_build_object('bus_prima', p_bus_prima, 'bus_dopo', p_bus_id, 'posti_prima', ora, 'posti_cambiati', p_posti));
  RETURN jsonb_build_object('success', true, 'autobus_id', v.autobus_id, 'posti_totali', v.posti_totali, 'cambiate', (SELECT count(*) FROM jsonb_object_keys(p_posti)));
END $function$;
REVOKE ALL ON FUNCTION public.dg_cambia_bus_v1(uuid, uuid, uuid, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.dg_cambia_bus_v1(uuid, uuid, uuid, jsonb, jsonb) TO authenticated;
