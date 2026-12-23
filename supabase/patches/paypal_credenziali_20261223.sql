-- DG 23/12/2026 — «Collega PayPal» dal gestionale.
-- Nicola incolla Client ID e chiave segreta in Soldi > Pagamenti online: la chiave va nel Vault di Supabase (cifrata)
-- e non si può più rileggere da nessuno, tranne che dalla funzione dg-paypal (service_role).
create table if not exists dg_private.paypal_config(
  id int primary key default 1 check (id = 1),
  client_id text,
  secret_id uuid,
  ambiente text not null default 'live' check (ambiente in ('live','sandbox')),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
alter table dg_private.paypal_config enable row level security;
revoke all on dg_private.paypal_config from public, anon, authenticated;

-- Solo l'amministratore: salva Client ID e (se data) la chiave segreta. Non restituisce mai la chiave.
create or replace function public.dg_paypal_set_credentials(p_client_id text, p_secret text default null, p_ambiente text default 'live')
returns jsonb language plpgsql security definer set search_path to '' as $$
declare c dg_private.paypal_config%rowtype; cid text := btrim(coalesce(p_client_id,'')); sec text := btrim(coalesce(p_secret,''));
begin
  if auth.uid() is null or not dg_private.has_permission('admin','write') then raise exception 'Solo l''amministratore può collegare PayPal'; end if;
  if cid !~ '^[A-Za-z0-9_-]{20,200}$' then raise exception 'Client ID non valido: copialo di nuovo da PayPal'; end if;
  if sec <> '' and sec !~ '^[A-Za-z0-9_-]{20,200}$' then raise exception 'Chiave segreta non valida: copiala di nuovo da PayPal'; end if;
  select * into c from dg_private.paypal_config where id=1 for update;
  if not found then insert into dg_private.paypal_config(id) values(1) returning * into c; end if;
  if sec <> '' then
    if c.secret_id is not null and exists(select 1 from vault.secrets where id=c.secret_id) then
      perform vault.update_secret(c.secret_id, sec);
    else
      c.secret_id := vault.create_secret(sec, 'dg_paypal_client_secret_'||to_char(now(),'YYYYMMDDHH24MISS'), 'Chiave segreta PayPal (pagamenti online del sito)');
    end if;
  end if;
  update dg_private.paypal_config set client_id=cid, secret_id=c.secret_id,
    ambiente=case when p_ambiente='sandbox' then 'sandbox' else 'live' end, updated_at=now(), updated_by=auth.uid() where id=1;
  return public.dg_paypal_config_status();
end $$;

-- Stato per il gestionale (chi ha la cassa in lettura): mai la chiave.
create or replace function public.dg_paypal_config_status()
returns jsonb language plpgsql security definer set search_path to '' as $$
declare c dg_private.paypal_config%rowtype;
begin
  if auth.uid() is null or not dg_private.has_permission('cassa','read') then raise exception 'Non autorizzato'; end if;
  select * into c from dg_private.paypal_config where id=1;
  return jsonb_build_object('client_id', coalesce(c.client_id,''), 'secret', c.secret_id is not null and exists(select 1 from vault.secrets where id=c.secret_id),
    'ambiente', coalesce(c.ambiente,'live'), 'updated_at', c.updated_at,
    'updated_by', (select nome from public.operatori_gestionale where user_id=c.updated_by));
end $$;

-- Solo per la funzione dg-paypal.
create or replace function public.dg_paypal_credentials()
returns jsonb language plpgsql security definer set search_path to '' as $$
declare c dg_private.paypal_config%rowtype; s text;
begin
  select * into c from dg_private.paypal_config where id=1;
  if not found then return jsonb_build_object('client_id','','secret',''); end if;
  select decrypted_secret into s from vault.decrypted_secrets where id=c.secret_id;
  return jsonb_build_object('client_id', coalesce(c.client_id,''), 'secret', coalesce(s,''), 'ambiente', c.ambiente);
end $$;

revoke all on function public.dg_paypal_set_credentials(text,text,text) from public, anon;
grant execute on function public.dg_paypal_set_credentials(text,text,text) to authenticated;
revoke all on function public.dg_paypal_config_status() from public, anon;
grant execute on function public.dg_paypal_config_status() to authenticated;
revoke all on function public.dg_paypal_credentials() from public, anon, authenticated;
grant execute on function public.dg_paypal_credentials() to service_role;
