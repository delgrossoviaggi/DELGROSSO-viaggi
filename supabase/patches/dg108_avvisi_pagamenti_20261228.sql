-- 28/12/2026 - AVVISI SUL TELEFONO PER OGNI PRENOTAZIONE DAL SITO E PER OGNI PAGAMENTO. ESEGUITA il 28/12/2026, funzione dg108-avvisi versione 4 attiva. Non rieseguire.
-- Prima l'avviso partiva solo se il browser del cliente restava aperto; ora lo chiede il database.
-- Ordine: 1) questa patch, 2) nuova versione della funzione dg108-avvisi. Tra i due passi non si rompe niente.
-- Non cambia prenotazioni né pagamenti: aggiunge una tabella e due inneschi. Se l'avviso fallisce, il dato si salva comunque.

create table if not exists public.dg108_avvisi_pagamenti (
  pagamento_id uuid primary key references public.pagamenti(id) on delete cascade,
  mandato_at timestamptz not null default now()
);
alter table public.dg108_avvisi_pagamenti enable row level security;
revoke all on public.dg108_avvisi_pagamenti from public, anon, authenticated;
grant select, insert, update, delete on public.dg108_avvisi_pagamenti to service_role;

create or replace function dg_private.dg108_avvisa()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  begin
    perform net.http_post(
      url := 'https://chkuayhbmitdmzmmvona.supabase.co/functions/v1/dg108-avvisi',
      headers := jsonb_build_object('Content-Type', 'application/json'),
      body := case when tg_table_name = 'pagamenti' then jsonb_build_object('action', 'pagamento', 'id', new.id) else jsonb_build_object('action', 'nuova', 'bookingId', new.id) end
        || jsonb_build_object('segreto', (select decrypted_secret from vault.decrypted_secrets where name = 'dg108_cron_token' limit 1)),
      timeout_milliseconds := 20000
    );
  exception when others then
    raise warning 'dg108_avvisa: %', sqlerrm;
  end;
  return null;
end $$;
revoke all on function dg_private.dg108_avvisa() from public, anon, authenticated;

drop trigger if exists dg108_avvisa_pagamento on public.pagamenti;
create trigger dg108_avvisa_pagamento after insert on public.pagamenti
  for each row when (coalesce(new.importo, 0) <> 0) execute function dg_private.dg108_avvisa();
drop trigger if exists dg108_avvisa_prenotazione on public.prenotazioni;
create trigger dg108_avvisa_prenotazione after insert on public.prenotazioni
  for each row when (new.request_id is not null and not coalesce(new.riserva_aziendale, false)) execute function dg_private.dg108_avvisa();

-- ANNULLAMENTO:
-- drop trigger if exists dg108_avvisa_pagamento on public.pagamenti;
-- drop trigger if exists dg108_avvisa_prenotazione on public.prenotazioni;
-- drop function if exists dg_private.dg108_avvisa();
-- drop table if exists public.dg108_avvisi_pagamenti;
