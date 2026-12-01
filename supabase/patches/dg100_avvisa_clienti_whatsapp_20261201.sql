-- DG100 · «Avvisa i clienti» su WhatsApp (invio manuale, un cliente alla volta).
-- Solo aggiunte: due tabelle nuove e tre funzioni. Nessun dato esistente viene modificato.
--  * dg_whatsapp_contatti: chi ha detto SÌ / NO a ricevere le nuove gite (chiave = ultime 9 cifre del telefono).
--  * dg_whatsapp_invii: registro dei messaggi aperti dal gestionale, per non scrivere due volte alla stessa persona.
--  * dg_public_whatsapp_consenso_v1: la casella del sito registra il SÌ solo con id + token della prenotazione appena fatta.

create or replace function dg_private.dg_tel_chiave(p text)
returns text language sql immutable set search_path to ''
as $$
  select case when length(regexp_replace(coalesce(p,''),'\D','','g'))>=9
              then right(regexp_replace(coalesce(p,''),'\D','','g'),9) end
$$;

create table if not exists public.dg_whatsapp_contatti(
  chiave text primary key check (chiave ~ '^[0-9]{9}$'),
  telefono text,
  nome text,
  consenso text not null check (consenso in ('si','no')),
  fonte text not null default 'gestionale' check (fonte in ('sito','gestionale')),
  aggiornato_il timestamptz not null default now(),
  aggiornato_da uuid
);

create table if not exists public.dg_whatsapp_invii(
  id uuid primary key default gen_random_uuid(),
  chiave text not null check (chiave ~ '^[0-9]{9}$'),
  tipo text not null check (tipo in ('gita','consenso')),
  viaggio_id uuid references public.viaggi(id) on delete set null,
  inviato_il timestamptz not null default now(),
  inviato_da uuid default auth.uid()
);
create index if not exists dg_whatsapp_invii_chiave_idx on public.dg_whatsapp_invii(chiave);
create index if not exists dg_whatsapp_invii_viaggio_idx on public.dg_whatsapp_invii(viaggio_id);

alter table public.dg_whatsapp_contatti enable row level security;
alter table public.dg_whatsapp_invii enable row level security;
revoke all on public.dg_whatsapp_contatti, public.dg_whatsapp_invii from anon;
grant select, insert, update, delete on public.dg_whatsapp_contatti, public.dg_whatsapp_invii to authenticated;

drop policy if exists dg100_wa_contatti_read on public.dg_whatsapp_contatti;
drop policy if exists dg100_wa_contatti_insert on public.dg_whatsapp_contatti;
drop policy if exists dg100_wa_contatti_update on public.dg_whatsapp_contatti;
drop policy if exists dg100_wa_contatti_delete on public.dg_whatsapp_contatti;
create policy dg100_wa_contatti_read on public.dg_whatsapp_contatti for select to authenticated using (dg_private.has_permission('operazioni','read'));
create policy dg100_wa_contatti_insert on public.dg_whatsapp_contatti for insert to authenticated with check (dg_private.has_permission('operazioni','write'));
create policy dg100_wa_contatti_update on public.dg_whatsapp_contatti for update to authenticated using (dg_private.has_permission('operazioni','write')) with check (dg_private.has_permission('operazioni','write'));
create policy dg100_wa_contatti_delete on public.dg_whatsapp_contatti for delete to authenticated using (dg_private.has_permission('operazioni','write'));

drop policy if exists dg100_wa_invii_read on public.dg_whatsapp_invii;
drop policy if exists dg100_wa_invii_insert on public.dg_whatsapp_invii;
drop policy if exists dg100_wa_invii_delete on public.dg_whatsapp_invii;
create policy dg100_wa_invii_read on public.dg_whatsapp_invii for select to authenticated using (dg_private.has_permission('operazioni','read'));
create policy dg100_wa_invii_insert on public.dg_whatsapp_invii for insert to authenticated with check (dg_private.has_permission('operazioni','write'));
create policy dg100_wa_invii_delete on public.dg_whatsapp_invii for delete to authenticated using (dg_private.has_permission('operazioni','delete'));

-- Operatore: segna SÌ / NO, oppure togli la risposta (p_consenso null). Passa dalle regole RLS.
create or replace function public.dg_whatsapp_consenso(p_telefono text, p_nome text, p_consenso text)
returns jsonb language plpgsql security invoker set search_path to ''
as $$
declare k text:=dg_private.dg_tel_chiave(p_telefono);
begin
  if k is null then raise exception 'TELEFONO_NON_VALIDO'; end if;
  if p_consenso is null then
    delete from public.dg_whatsapp_contatti where chiave=k;
    return jsonb_build_object('chiave',k,'consenso',null);
  end if;
  if p_consenso not in ('si','no') then raise exception 'CONSENSO_NON_VALIDO'; end if;
  insert into public.dg_whatsapp_contatti(chiave,telefono,nome,consenso,fonte,aggiornato_il,aggiornato_da)
  values (k,nullif(trim(p_telefono),''),nullif(trim(p_nome),''),p_consenso,'gestionale',now(),auth.uid())
  on conflict (chiave) do update set consenso=excluded.consenso,fonte='gestionale',
    telefono=coalesce(excluded.telefono,public.dg_whatsapp_contatti.telefono),
    nome=coalesce(excluded.nome,public.dg_whatsapp_contatti.nome),
    aggiornato_il=now(),aggiornato_da=auth.uid();
  return jsonb_build_object('chiave',k,'consenso',p_consenso);
end $$;
revoke all on function public.dg_whatsapp_consenso(text,text,text) from public, anon;
grant execute on function public.dg_whatsapp_consenso(text,text,text) to authenticated;

-- Operatore: registra che ha aperto WhatsApp per quel cliente.
create or replace function public.dg_whatsapp_registra_invio(p_telefono text, p_tipo text, p_viaggio_id uuid)
returns jsonb language plpgsql security invoker set search_path to ''
as $$
declare k text:=dg_private.dg_tel_chiave(p_telefono); v_id uuid;
begin
  if k is null then raise exception 'TELEFONO_NON_VALIDO'; end if;
  insert into public.dg_whatsapp_invii(chiave,tipo,viaggio_id) values (k,p_tipo,p_viaggio_id) returning id into v_id;
  return jsonb_build_object('id',v_id,'chiave',k);
end $$;
revoke all on function public.dg_whatsapp_registra_invio(text,text,uuid) from public, anon;
grant execute on function public.dg_whatsapp_registra_invio(text,text,uuid) to authenticated;

-- Sito: la casella «voglio ricevere le nuove gite» registra il SÌ.
-- Serve l'id della prenotazione appena creata + il suo token di conferma (che conosce solo chi ha prenotato).
create or replace function public.dg_public_whatsapp_consenso_v1(p_booking_id uuid, p_token text)
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare b record; k text;
begin
  if p_booking_id is null or coalesce(trim(p_token),'')='' then return jsonb_build_object('success',false); end if;
  select p.telefono, coalesce(nullif(trim(p.cliente_nome),''),p.cliente) nome into b
  from public.prenotazioni p
  where p.id=p_booking_id and p.confirmation_token is not null and p.confirmation_token=trim(p_token)
    and p.created_at>now()-interval '2 days';
  if not found then return jsonb_build_object('success',false); end if;
  k:=dg_private.dg_tel_chiave(b.telefono);
  if k is null then return jsonb_build_object('success',false); end if;
  insert into public.dg_whatsapp_contatti(chiave,telefono,nome,consenso,fonte,aggiornato_il)
  values (k,b.telefono,b.nome,'si','sito',now())
  on conflict (chiave) do update set consenso='si',fonte='sito',telefono=excluded.telefono,nome=coalesce(excluded.nome,public.dg_whatsapp_contatti.nome),aggiornato_il=now(),aggiornato_da=null;
  return jsonb_build_object('success',true);
end $$;
revoke all on function public.dg_public_whatsapp_consenso_v1(uuid,text) from public;
grant execute on function public.dg_public_whatsapp_consenso_v1(uuid,text) to anon, authenticated;
