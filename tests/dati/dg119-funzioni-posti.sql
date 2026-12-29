CREATE OR REPLACE FUNCTION public.is_gestionale_admin()
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$ SELECT dg_private.is_operator(); $function$
;
CREATE OR REPLACE FUNCTION public.dg_assert_fleet_free(p_flotta uuid, p_from date, p_to date, p_exclude_trip uuid DEFAULT NULL::uuid, p_exclude_rental uuid DEFAULT NULL::uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$ BEGIN
 IF p_flotta IS NULL OR p_from IS NULL THEN RETURN; END IF;
 IF p_to IS NULL THEN p_to:=p_from; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_flotta::text,0));
 IF EXISTS (SELECT 1 FROM public.dg_blocchi_flotta b WHERE b.flotta_id=p_flotta AND b.data_inizio<=p_to AND b.data_fine>=p_from) THEN
  RAISE EXCEPTION 'Mezzo bloccato nelle date richieste';
 END IF;
 IF EXISTS (SELECT 1 FROM public.viaggi v WHERE v.autobus_id=p_flotta
   AND (p_exclude_trip IS NULL OR v.id<>p_exclude_trip)
   AND coalesce(v.stato,'') !~* 'annull'
   AND v.data_partenza::date BETWEEN p_from AND p_to) THEN
  RAISE EXCEPTION 'Mezzo assegnato a un altro viaggio';
 END IF;
 IF EXISTS (SELECT 1 FROM public.noleggi_bus n WHERE n.flotta_id=p_flotta
   AND (p_exclude_rental IS NULL OR n.id<>p_exclude_rental)
   AND coalesce(n.stato_noleggio,'') !~* 'annull|completat'
   AND coalesce(n.acconto,0)>0
   AND n.data_partenza::date<=p_to AND coalesce(n.data_ritorno,n.data_partenza)::date>=p_from) THEN
  RAISE EXCEPTION 'Mezzo assegnato a un noleggio confermato con acconto';
 END IF;
END $function$
;
CREATE OR REPLACE FUNCTION public.dg_guard_trip_fleet()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
begin
  if tg_op='UPDATE'
     and new.autobus_id is not distinct from old.autobus_id
     and new.data_partenza is not distinct from old.data_partenza
     and new.stato is not distinct from old.stato then
    return new;
  end if;

  if new.autobus_id is null or coalesce(new.stato,'') ~* 'annull' then
    return new;
  end if;

  begin
    perform public.dg_assert_fleet_free(
      new.autobus_id,
      new.data_partenza::date,
      new.data_partenza::date,
      new.id,
      null
    );
    return new;
  exception when others then
    if sqlerrm ilike '%Mezzo assegnato%'
       or sqlerrm ilike '%Mezzo bloccato%' then
      new.autobus_id:=null;
      new.autobus:='DA ASSEGNARE';
      return new;
    end if;
    raise;
  end;
end $function$
;
CREATE OR REPLACE FUNCTION public.dg28_guard_booking_seats_v1()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare cfg jsonb; part text; valid boolean;
begin
 if new.viaggio_id is null or coalesce(new.stato,'')~*'annull|cancel|cancell'
 or nullif(pg_catalog.btrim(coalesce(new.posti_selezionati,'')),'') is null then return new; end if;
 select coalesce(tl.configurazione,bl.configurazione) into cfg
 from public.viaggi v
 left join public.dg28_trip_layouts tl on tl.viaggio_id=v.id and tl.autobus_id=v.autobus_id
 left join public.dg28_bus_layouts bl on bl.autobus_id=v.autobus_id
 where v.id=new.viaggio_id;
 if cfg is null then return new;end if;
 for part in select pg_catalog.btrim(x) from pg_catalog.unnest(pg_catalog.string_to_array(new.posti_selezionati,',')) x loop
  select coalesce(pg_catalog.bool_or(coalesce(c.value->>'status','available')='available'),false)
   into valid from pg_catalog.jsonb_array_elements(cfg->'rows') rw,
   pg_catalog.jsonb_array_elements(rw.value->'cells') c
   where c.value->>'type'='seat' and c.value->>'id'=part;
  if not valid then raise exception 'POSTO_NON_PRENOTABILE_O_BLOCCATO: %',part;end if;
 end loop;
 return new;
end $function$
;
CREATE OR REPLACE FUNCTION dg_private.dg94_fill_missing_seat_rows()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare b public.prenotazioni%rowtype;
begin
  select * into b from public.prenotazioni where id=new.id;
  if not found or b.viaggio_id is null
     or lower(coalesce(b.stato,'')) ~ 'annull|cancel|rimbors'
     or nullif(pg_catalog.btrim(coalesce(b.posti_selezionati,'')),'') is null
     or exists (select 1 from public.prenotazione_posti pp where pp.prenotazione_id=b.id) then
    return null;
  end if;
  insert into public.prenotazione_posti(prenotazione_id,viaggio_id,posto)
  select b.id, b.viaggio_id, s.posto
  from (select distinct pg_catalog.btrim(x) posto from pg_catalog.unnest(pg_catalog.string_to_array(b.posti_selezionati,',')) x where pg_catalog.btrim(x)<>'') s
  on conflict do nothing;
  return null;
end $function$
;
CREATE OR REPLACE FUNCTION dg_private.dg_sync_booking_seats(p_booking_id uuid, p_seats text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare v_trip uuid; v_total integer; v_seat text; v_norm text[];
begin
 if not public.is_gestionale_admin() then raise exception 'AUTH_REQUIRED'; end if;
 select viaggio_id,posti into v_trip,v_total from public.prenotazioni where id=p_booking_id for update;
 if v_trip is null then raise exception 'PRENOTAZIONE_NON_TROVATA'; end if;
 v_norm:=array(select distinct trim(x) from unnest(coalesce(p_seats,array[]::text[])) x where trim(x)<>'');
 if cardinality(v_norm)>coalesce(v_total,0) then raise exception 'NUMERO_POSTI_SUPERIORE_ALLA_PRENOTAZIONE'; end if;
 if exists(select 1 from public.prenotazione_posti pp where pp.viaggio_id=v_trip and pp.posto=any(v_norm) and pp.prenotazione_id<>p_booking_id) then raise exception 'POSTO_GIA_OCCUPATO'; end if;
 delete from public.prenotazione_posti where prenotazione_id=p_booking_id;
 foreach v_seat in array v_norm loop insert into public.prenotazione_posti(prenotazione_id,viaggio_id,posto) values(p_booking_id,v_trip,v_seat); end loop;
 update public.prenotazioni set posti_selezionati=nullif(array_to_string(v_norm,', '),''), updated_at=now() where id=p_booking_id;
 return jsonb_build_object('booking_id',p_booking_id,'seats',v_norm,'count',cardinality(v_norm));
end $function$
;
CREATE OR REPLACE FUNCTION public.dg_sync_booking_seats(p_booking_id uuid, p_seats text[])
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if not dg_private.has_permission('operazioni','write') then raise exception 'Operazione non autorizzata'; end if;
 return dg_private.dg_sync_booking_seats(p_booking_id,p_seats);
end $function$
;
CREATE OR REPLACE FUNCTION dg_private.dg_sync_viaggio_totals(p_viaggio_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_total integer;
  v_occupied integer;
begin
  if current_setting('role',true)='authenticated'
     and not public.is_gestionale_admin() then
    raise exception 'OPERATORE_NON_AUTORIZZATO';
  end if;

  select coalesce(posti_totali,0)
    into v_total
  from public.viaggi
  where id=p_viaggio_id
  for update;

  if not found then return; end if;

  select coalesce(sum(greatest(coalesce(posti,0),0)),0)
    into v_occupied
  from public.prenotazioni
  where viaggio_id=p_viaggio_id
    and coalesce(lower(stato),'') not like 'annull%'
    and coalesce(lower(stato),'') not like 'cancel%';

  update public.viaggi
  set posti_occupati=v_occupied,
      posti_liberi=greatest(v_total-v_occupied,0),
      stato=case
        when v_total>0 and v_occupied>=v_total then 'SOLD OUT'
        when upper(coalesce(stato,''))='SOLD OUT'
             and coalesce(sold_out_manual,false)=false
             and v_occupied<v_total
          then coalesce(nullif(stato_pre_sold_out,''),'Programmato')
        else stato
      end,
      updated_at=now()
  where id=p_viaggio_id;
end $function$
;
CREATE OR REPLACE FUNCTION public.trg_dg_sync_viaggio_totals()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if tg_op='DELETE' then
    perform dg_private.dg_sync_viaggio_totals(old.viaggio_id);
    return old;
  end if;
  perform dg_private.dg_sync_viaggio_totals(new.viaggio_id);
  if tg_op='UPDATE' and old.viaggio_id is distinct from new.viaggio_id then
    perform dg_private.dg_sync_viaggio_totals(old.viaggio_id);
  end if;
  return new;
end $function$
;
CREATE OR REPLACE FUNCTION dg_private.trg_sync_trip_soldout()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if upper(coalesce(new.stato,''))='SOLD OUT' then
    if tg_op='UPDATE'
       and upper(coalesce(old.stato,''))<>'SOLD OUT'
       and nullif(trim(coalesce(new.stato_pre_sold_out,'')),'') is null then
      new.stato_pre_sold_out:=old.stato;
    end if;

    if coalesce(new.posti_liberi,0)<=0 then
      new.sold_out_manual:=false;
    else
      new.sold_out_manual:=coalesce(new.sold_out_manual,true);
    end if;

    new.sold_out_at:=coalesce(new.sold_out_at,now());

  elsif tg_op='UPDATE'
        and upper(coalesce(old.stato,''))='SOLD OUT'
        and upper(coalesce(new.stato,''))<>'SOLD OUT' then
    new.sold_out_manual:=false;
    new.sold_out_at:=null;
    new.stato_pre_sold_out:=null;
  end if;

  return new;
end $function$
;
