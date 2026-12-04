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

revoke all on function public.dg108_push_vapid() from public, anon, authenticated;
revoke all on function public.dg108_push_vapid_save(text, text) from public, anon, authenticated;
grant execute on function public.dg108_push_vapid() to service_role;
grant execute on function public.dg108_push_vapid_save(text, text) to service_role;

-- ANNULLAMENTO:
-- drop function if exists public.dg108_push_vapid_save(text, text);
-- drop function if exists public.dg108_push_vapid();
-- delete from vault.secrets where name in ('dg108_vapid_public', 'dg108_vapid_private');
-- alter table public.push_subscriptions drop column if exists user_id;
