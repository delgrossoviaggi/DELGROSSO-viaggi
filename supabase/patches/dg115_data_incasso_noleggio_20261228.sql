-- 28/12/2026 - CORREZIONE: cambiare data, importo o metodo a un incasso di un noleggio falliva sempre ("old" has no field "ricevuta"),
-- perché la funzione che archivia la ricevuta leggeva una colonna che esiste solo in `pagamenti`. ESEGUITA il 28/12/2026. Rieseguibile.
do $$
declare d text := pg_get_functiondef('dg_private.archive_receipt_before_payment_change()'::regprocedure);
begin
  if position('then old.ricevuta else' in d) > 0 then execute replace(d, 'then old.ricevuta else', 'then to_jsonb(old)->>''ricevuta'' else'); end if;
end $$;
