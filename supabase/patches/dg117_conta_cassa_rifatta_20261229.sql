-- DG117: conta di cassa rifatta nello stesso giorno (29/12/2026).
-- ESEGUITA il 29/12/2026 con il sì di Nicola.
-- Errore: la seconda conta aggiorna l'importo contato ma lascia l'ora della prima (created_at).
-- Il giorno dopo la cassa riparte da quell'ora e somma di nuovo i movimenti fatti fra le due conte.
-- Correzione: la seconda conta aggiorna anche created_at. Il resto delle tre funzioni resta uguale.
-- Non modifica nessuna riga già salvata. Si può eseguire due volte senza effetti.
-- Se una funzione non è come previsto, si ferma tutto e non cambia niente.
-- Per tornare indietro: togliere «, created_at = now()» dalle tre funzioni.
DO $patch$
DECLARE
  f regprocedure; def text; n integer;
  punto constant text := '(excluded\.note\s*,\s*updated_at\s*=\s*now\(\))';
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.dg_close_cash_day_v2(numeric,text,date)'::regprocedure,
    'public.dg_close_cash_day_for(uuid,numeric,text)'::regprocedure,
    'public.dg_close_cash_day(numeric,text,date)'::regprocedure
  ] LOOP
    def := pg_get_functiondef(f);
    CONTINUE WHEN def ~ (punto || '\s*,\s*created_at\s*=\s*now\(\)');
    SELECT count(*) INTO n FROM regexp_matches(def, punto, 'g');
    IF n <> 1 THEN RAISE EXCEPTION 'DG117: % non è come previsto, non cambio niente', f; END IF;
    EXECUTE regexp_replace(def, punto, '\1, created_at = now()');
  END LOOP;
END $patch$;
