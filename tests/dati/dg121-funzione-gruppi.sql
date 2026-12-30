-- Copia, solo per le prove, della funzione attiva nel database il 30/12/2026. Qui non si modifica niente: serve a controllare che il conto dei posti del gestionale nuovo sia lo stesso.
create or replace function public.dg_reseat_bookings_multibus_v2(p_booking_ids uuid[], p_target_trip_id uuid, p_target_seats text[])
returns jsonb language plpgsql set search_path to '' as $function$
declare
  v_root uuid;
  v_target public.viaggi%rowtype;
  v_source public.viaggi%rowtype;
  v_source_id uuid;
  v_booking_id uuid;
  v_conflict_id uuid;
  v_selected_ids uuid[];
  v_conflict_ids uuid[];
  v_target_seats text[];
  v_source_seats text[];
  v_freed_source_seats text[];
  v_conflict_seats text[];
  v_slice text[];
  v_total_pax integer := 0;
  v_target_count integer := 0;
  v_freed_count integer := 0;
  v_displaced_pax integer := 0;
  v_pos integer := 1;
  v_n integer := 0;
  v_booking public.prenotazioni%rowtype;
  v_conflict public.prenotazioni%rowtype;
  v_moved jsonb := '[]'::jsonb;
  v_displaced jsonb := '[]'::jsonb;
  v_source_bus_no integer;
  v_target_bus_no integer;
begin
  perform set_config('app.dg_multibus_atomic','on',true);

  if not dg_private.has_permission('operazioni','write') then
    raise exception 'OPERATORE_NON_AUTORIZZATO';
  end if;

  select array_agg(distinct x order by x)
  into v_selected_ids
  from unnest(coalesce(p_booking_ids,array[]::uuid[])) x
  where x is not null;

  if coalesce(array_length(v_selected_ids,1),0)=0 then
    raise exception 'SELEZIONA_ALMENO_UNA_PRENOTAZIONE';
  end if;
  if p_target_trip_id is null then
    raise exception 'BUS_DESTINAZIONE_OBBLIGATORIO';
  end if;

  select * into v_target
  from public.viaggi
  where id=p_target_trip_id
  for update;
  if not found then raise exception 'VIAGGIO_DESTINAZIONE_NON_TROVATO'; end if;

  v_root:=coalesce(v_target.bis_parent_id,v_target.id);
  v_target_bus_no:=coalesce(v_target.bis_numero,1);

  perform 1
  from public.prenotazioni p
  where p.id=any(v_selected_ids)
  order by p.id
  for update;

  if (select count(*) from public.prenotazioni p where p.id=any(v_selected_ids))
     <> coalesce(array_length(v_selected_ids,1),0) then
    raise exception 'UNA_O_PIU_PRENOTAZIONI_NON_TROVATE';
  end if;

  -- Tutte le prenotazioni selezionate devono partire dallo stesso BUS.
  select p.viaggio_id into v_source_id
  from public.prenotazioni p
  where p.id=any(v_selected_ids)
  limit 1;

  if exists(
    select 1 from public.prenotazioni p
    where p.id=any(v_selected_ids)
      and p.viaggio_id is distinct from v_source_id
  ) then
    raise exception 'GRUPPO_MULTI_ORIGINE_NON_CONSENTITO: seleziona clienti dello stesso BUS per ogni spostamento';
  end if;

  if exists(
    select 1 from public.prenotazioni p
    where p.id=any(v_selected_ids)
      and coalesce(p.stato,'') ~* 'annull|cancel'
  ) then
    raise exception 'IL_GRUPPO_CONTIENE_PRENOTAZIONI_ANNULLATE';
  end if;

  select * into v_source
  from public.viaggi
  where id=v_source_id
  for update;
  if not found then raise exception 'VIAGGIO_ORIGINE_NON_TROVATO'; end if;

  v_source_bus_no:=coalesce(v_source.bis_numero,1);

  if coalesce(v_source.bis_parent_id,v_source.id)<>v_root
     or v_source.data_partenza is distinct from v_target.data_partenza then
    raise exception 'SPOSTAMENTO_CONSENTITO_SOLO_TRA_BUS_DELLO_STESSO_VIAGGIO_BIS';
  end if;

  if exists(
    select 1 from public.dg_viaggi_chiusure c
    where c.viaggio_id in (v_source.id,v_target.id)
      and c.stato_chiusura='CHIUSA'
  ) then
    raise exception 'VIAGGIO_CHIUSO: riaprire la Chiusura 360 prima di modificare i posti';
  end if;

  select coalesce(sum(coalesce(p.posti,0)),0)::integer
  into v_total_pax
  from public.prenotazioni p
  where p.id=any(v_selected_ids);

  select array_agg(x order by x::integer)
  into v_target_seats
  from (
    select distinct trim(x) as x
    from unnest(coalesce(p_target_seats,array[]::text[])) x
    where nullif(trim(x),'') is not null
  ) q;

  v_target_count:=coalesce(array_length(v_target_seats,1),0);
  if v_target_count<>v_total_pax then
    raise exception 'SELEZIONA_ESATTAMENTE_%_POSTI_PER_IL_GRUPPO',v_total_pax;
  end if;

  if exists(
    select 1 from unnest(v_target_seats) x
    where x !~ '^[0-9]+$'
       or x::integer<1
       or x::integer>coalesce(v_target.posti_totali,0)
  ) then
    raise exception 'UNO_O_PIU_POSTI_DESTINAZIONE_NON_VALIDI';
  end if;

  perform 1
  from public.prenotazione_posti pp
  where pp.prenotazione_id=any(v_selected_ids)
  order by pp.prenotazione_id, pp.posto
  for update;

  if exists(
    select 1
    from public.prenotazioni p
    where p.id=any(v_selected_ids)
      and coalesce(p.posti,0) <> (
        select count(*) from public.prenotazione_posti pp
        where pp.prenotazione_id=p.id
      )
  ) then
    raise exception 'POSTI_ORIGINE_INCOERENTI_NEL_GRUPPO';
  end if;

  select array_agg(pp.posto order by pp.posto::integer)
  into v_source_seats
  from public.prenotazione_posti pp
  where pp.prenotazione_id=any(v_selected_ids);

  perform 1
  from public.prenotazione_posti pp
  where pp.viaggio_id=v_target.id
    and pp.posto=any(v_target_seats)
  order by pp.posto
  for update;

  select array_agg(distinct pp.prenotazione_id order by pp.prenotazione_id)
  into v_conflict_ids
  from public.prenotazione_posti pp
  join public.prenotazioni p on p.id=pp.prenotazione_id
  where pp.viaggio_id=v_target.id
    and pp.posto=any(v_target_seats)
    and not (pp.prenotazione_id=any(v_selected_ids))
    and coalesce(p.stato,'') !~* 'annull|cancel';

  if coalesce(array_length(v_conflict_ids,1),0)>0 then
    perform 1
    from public.prenotazioni p
    where p.id=any(v_conflict_ids)
    order by p.id
    for update;
  end if;

  -- Mai dividere una prenotazione occupante: se tocchi uno dei suoi posti,
  -- tutta la prenotazione deve rientrare nel blocco target.
  if coalesce(array_length(v_conflict_ids,1),0)>0 then
    foreach v_conflict_id in array v_conflict_ids loop
      select * into v_conflict
      from public.prenotazioni
      where id=v_conflict_id;

      select array_agg(pp.posto order by pp.posto::integer)
      into v_conflict_seats
      from public.prenotazione_posti pp
      where pp.prenotazione_id=v_conflict_id;

      if coalesce(array_length(v_conflict_seats,1),0)<>coalesce(v_conflict.posti,0) then
        raise exception 'POSTI_PRENOTAZIONE_OCCUPANTE_INCOERENTI: %',
          coalesce(v_conflict.cliente,v_conflict.cliente_nome,'Cliente');
      end if;

      if exists(
        select 1 from unnest(v_conflict_seats) z
        where not (z=any(v_target_seats))
      ) then
        raise exception 'PRENOTAZIONE_TARGET_PARZIALE: % occupa % posti. Seleziona tutti i suoi posti.',
          coalesce(v_conflict.cliente,v_conflict.cliente_nome,'Cliente'),
          coalesce(v_conflict.posti,0);
      end if;

      v_displaced_pax:=v_displaced_pax+coalesce(v_conflict.posti,0);
    end loop;
  end if;

  -- Posti liberati davvero sul BUS origine (escludendo eventuali posti
  -- riutilizzati come target quando si riordina nello stesso BUS).
  select array_agg(x order by x::integer)
  into v_freed_source_seats
  from (
    select distinct pp.posto as x
    from public.prenotazione_posti pp
    where pp.prenotazione_id=any(v_selected_ids)
      and not (v_source.id=v_target.id and pp.posto=any(v_target_seats))
  ) q;

  v_freed_count:=coalesce(array_length(v_freed_source_seats,1),0);

  if v_displaced_pax>v_freed_count then
    raise exception 'SCAMBIO_NON_POSSIBILE: servono % posti sul BUS origine ma ne vengono liberati %',
      v_displaced_pax,v_freed_count;
  end if;

  -- Elimina le vecchie allocazioni in un solo passaggio.
  delete from public.prenotazione_posti
  where prenotazione_id=any(v_selected_ids)
     or (
       coalesce(array_length(v_conflict_ids,1),0)>0
       and prenotazione_id=any(v_conflict_ids)
     );

  -- Assegna i posti target alle prenotazioni selezionate in ordine stabile.
  v_pos:=1;
  foreach v_booking_id in array v_selected_ids loop
    select * into v_booking from public.prenotazioni where id=v_booking_id;
    v_n:=coalesce(v_booking.posti,0);
    v_slice:=v_target_seats[v_pos:(v_pos+v_n-1)];

    update public.prenotazioni
    set viaggio_id=v_target.id,
        viaggio_codice=v_target.id_viaggio,
        posti_selezionati=array_to_string(v_slice,', '),
        updated_at=now()
    where id=v_booking.id;

    insert into public.prenotazione_posti(prenotazione_id,viaggio_id,posto)
    select v_booking.id,v_target.id,x from unnest(v_slice) x;

    update public.pagamenti
    set viaggio_id=v_target.id,
        viaggio=coalesce(v_target.titolo,v_target.destinazione,viaggio),
        updated_at=now()
    where prenotazione_id=v_booking.id;

    update public.accessi_checkin
    set viaggio_id=v_target.id,
        updated_at=now()
    where prenotazione_id=v_booking.id;

    update public.economia_movimenti
    set viaggio_id=v_target.id,
        updated_at=now()
    where pagamento_id in (
      select p.id from public.pagamenti p where p.prenotazione_id=v_booking.id
    );

    v_moved:=v_moved || jsonb_build_array(jsonb_build_object(
      'booking_id',v_booking.id,
      'client',coalesce(v_booking.cliente,v_booking.cliente_nome,'Cliente'),
      'from_trip_id',v_source.id,
      'to_trip_id',v_target.id,
      'new_seats',v_slice,
      'passengers',v_n,
      'stop',v_booking.fermata_partenza
    ));

    v_pos:=v_pos+v_n;
  end loop;

  -- Gli occupanti del BUS target vengono scambiati sui posti appena liberati.
  v_pos:=1;
  if coalesce(array_length(v_conflict_ids,1),0)>0 then
    foreach v_conflict_id in array v_conflict_ids loop
      select * into v_conflict from public.prenotazioni where id=v_conflict_id;
      v_n:=coalesce(v_conflict.posti,0);
      v_slice:=v_freed_source_seats[v_pos:(v_pos+v_n-1)];

      update public.prenotazioni
      set viaggio_id=v_source.id,
          viaggio_codice=v_source.id_viaggio,
          posti_selezionati=array_to_string(v_slice,', '),
          updated_at=now()
      where id=v_conflict.id;

      insert into public.prenotazione_posti(prenotazione_id,viaggio_id,posto)
      select v_conflict.id,v_source.id,x from unnest(v_slice) x;

      update public.pagamenti
      set viaggio_id=v_source.id,
          viaggio=coalesce(v_source.titolo,v_source.destinazione,viaggio),
          updated_at=now()
      where prenotazione_id=v_conflict.id;

      update public.accessi_checkin
      set viaggio_id=v_source.id,
          updated_at=now()
      where prenotazione_id=v_conflict.id;

      update public.economia_movimenti
      set viaggio_id=v_source.id,
          updated_at=now()
      where pagamento_id in (
        select p.id from public.pagamenti p where p.prenotazione_id=v_conflict.id
      );

      v_displaced:=v_displaced || jsonb_build_array(jsonb_build_object(
        'booking_id',v_conflict.id,
        'client',coalesce(v_conflict.cliente,v_conflict.cliente_nome,'Cliente'),
        'from_trip_id',v_target.id,
        'to_trip_id',v_source.id,
        'new_seats',v_slice,
        'passengers',v_n,
        'stop',v_conflict.fermata_partenza
      ));

      v_pos:=v_pos+v_n;
    end loop;
  end if;

  perform set_config('app.dg_multibus_atomic','off',true);

  perform public.sync_viaggio_prenotazioni(v_source.id);
  if v_target.id<>v_source.id then
    perform public.sync_viaggio_prenotazioni(v_target.id);
  end if;

  insert into public.audit_log_gestionale(
    user_id,azione,entita,entita_id,descrizione,dati
  )
  values(
    auth.uid(),
    case when v_displaced_pax>0
      then 'SCAMBIA_GRUPPO_MULTIBUS'
      else 'SPOSTA_GRUPPO_MULTIBUS'
    end,
    'prenotazioni',
    v_selected_ids[1],
    case when v_displaced_pax>0
      then 'Spostamento multiplo BUS/BIS con scambio automatico'
      else 'Spostamento multiplo BUS/BIS'
    end,
    jsonb_build_object(
      'booking_ids',v_selected_ids,
      'source_trip_id',v_source.id,
      'target_trip_id',v_target.id,
      'source_bus_no',v_source_bus_no,
      'target_bus_no',v_target_bus_no,
      'target_seats',v_target_seats,
      'passengers',v_total_pax,
      'moved',v_moved,
      'displaced',v_displaced
    )
  );

  return jsonb_build_object(
    'success',true,
    'booking_count',coalesce(array_length(v_selected_ids,1),0),
    'passengers',v_total_pax,
    'source_trip_id',v_source.id,
    'target_trip_id',v_target.id,
    'source_bus_no',v_source_bus_no,
    'target_bus_no',v_target_bus_no,
    'seats',v_target_seats,
    'swap',v_displaced_pax>0,
    'displaced_count',v_displaced_pax,
    'moved',v_moved,
    'displaced',v_displaced
  );
end;
$function$;
