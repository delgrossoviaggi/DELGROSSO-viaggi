-- 04/12/2026 - AVVISI SUL TELEFONO (funzione dg108-avvisi).
-- Le chiavi VAPID stanno nel Vault: le crea la funzione la prima volta, non passano mai dalla chat.
-- Ogni telefono iscritto è legato all'operatore che l'ha attivato. Le vecchie iscrizioni (sistema di settembre,
-- con chiavi diverse e mai usato) si spengono: si riattivano dal gestionale, Impostazioni, «Avvisi sul telefono».

alter table public.push_subscriptions add column if not exists user_id uuid references auth.users(id) on delete cascade;
update public.push_subscriptions set active = false where user_id is null and coalesce(active, true);

create or replace function public.dg108_push_vapid()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v_pub text; v_priv text;
begin
  select decrypted_secret into v_pub from vault.decrypted_secrets where name = 'dg108_vapid_public' limit 1;
  select decrypted_secret into v_priv from vault.decrypted_secrets where name = 'dg108_vapid_private' limit 1;
  if v_pub is null or v_priv is null then return null; end if;
  return jsonb_build_object('public', v_pub, 'private', v_priv);
end $$;

create or replace function public.dg108_push_vapid_save(p_public text, p_private text)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(108108);
  if not exists (select 1 from vault.secrets where name = 'dg108_vapid_public') then
    perform vault.create_secret(p_public, 'dg108_vapid_public', 'Avvisi gestionale: chiave VAPID pubblica');
    perform vault.create_secret(p_private, 'dg108_vapid_private', 'Avvisi gestionale: chiave VAPID privata');
  end if;
  return public.dg108_push_vapid();
end $$;

-- Scelte per ogni telefono: prenotazioni di tutte le fermate o solo delle proprie; riepilogo della sera sì/no.
alter table public.push_subscriptions add column if not exists filtro text not null default 'tutte';
alter table public.push_subscriptions add column if not exists riepilogo boolean not null default true;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'push_subscriptions_filtro_chk') then
    alter table public.push_subscriptions add constraint push_subscriptions_filtro_chk check (filtro in ('tutte', 'mie'));
  end if;
end $$;
-- un avviso solo per ogni preventivo e ogni richiesta di lista d'attesa dal sito
alter table public.preventivi add column if not exists push_notified_at timestamptz;
alter table public.lista_attesa add column if not exists push_notified_at timestamptz;

-- RIEPILOGO DELLA SERA: alle 20 (ora italiana) il database chiama la funzione con un codice segreto del Vault.
create extension if not exists pg_net;
do $$ begin
  if not exists (select 1 from vault.secrets where name = 'dg108_cron_token') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'dg108_cron_token', 'Avvisi gestionale: codice per il riepilogo della sera');
  end if;
end $$;
create or replace function public.dg108_cron_ok(p_token text)
returns boolean language sql security definer set search_path = '' as $$
  select coalesce(length(p_token) >= 32 and p_token = (select decrypted_secret from vault.decrypted_secrets where name = 'dg108_cron_token' limit 1), false);
$$;
create or replace function dg_private.dg108_riepilogo_sera()
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform net.http_post(
    url := 'https://chkuayhbmitdmzmmvona.supabase.co/functions/v1/dg108-avvisi',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('action', 'sera', 'token', (select decrypted_secret from vault.decrypted_secrets where name = 'dg108_cron_token' limit 1)),
    timeout_milliseconds := 20000
  );
end $$;
revoke all on function dg_private.dg108_riepilogo_sera() from public, anon, authenticated;
-- 18:00 e 19:00 UTC: una delle due è sempre le 20 in Italia (ora solare o legale); la funzione manda solo alle 20.
select cron.unschedule(jobid) from cron.job where jobname in ('dg108-riepilogo-sera-18', 'dg108-riepilogo-sera-19');
select cron.schedule('dg108-riepilogo-sera-18', '0 18 * * *', 'select dg_private.dg108_riepilogo_sera()');
select cron.schedule('dg108-riepilogo-sera-19', '0 19 * * *', 'select dg_private.dg108_riepilogo_sera()');

revoke all on function public.dg108_push_vapid() from public, anon, authenticated;
revoke all on function public.dg108_push_vapid_save(text, text) from public, anon, authenticated;
grant execute on function public.dg108_push_vapid() to service_role;
grant execute on function public.dg108_push_vapid_save(text, text) to service_role;
revoke all on function public.dg108_cron_ok(text) from public, anon, authenticated;
grant execute on function public.dg108_cron_ok(text) to service_role;

-- ANNULLAMENTO:
-- select cron.unschedule(jobid) from cron.job where jobname like 'dg108-riepilogo-sera-%';
-- drop function if exists dg_private.dg108_riepilogo_sera();
-- drop function if exists public.dg108_cron_ok(text);
-- delete from vault.secrets where name = 'dg108_cron_token';
-- alter table public.preventivi drop column if exists push_notified_at;
-- alter table public.lista_attesa drop column if exists push_notified_at;
-- alter table public.push_subscriptions drop constraint if exists push_subscriptions_filtro_chk;
-- alter table public.push_subscriptions drop column if exists filtro, drop column if exists riepilogo;
-- drop function if exists public.dg108_push_vapid_save(text, text);
-- drop function if exists public.dg108_push_vapid();
-- delete from vault.secrets where name in ('dg108_vapid_public', 'dg108_vapid_private');
-- alter table public.push_subscriptions drop column if exists user_id;
