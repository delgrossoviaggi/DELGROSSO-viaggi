-- Fermate «solo gestionale» (05/12/2026)
-- Una fermata può essere «Sul sito» (come sempre) oppure «Solo gestionale»:
-- resta nel gestionale (prenotazioni, foglio dell'autista, liste PDF, messaggi ai passeggeri)
-- ma non compare sul sito: né nella pagina della gita (viaggi.luogo_partenza)
-- né tra le fermate da scegliere nella prenotazione online (get_public_trip_stops).

-- 1) la scelta, fermata per fermata: quelle che esistono già restano sul sito
alter table public.viaggi_fermate add column if not exists sul_sito boolean not null default true;
comment on column public.viaggi_fermate.sul_sito is 'false = fermata solo per il gestionale: non compare sul sito';

-- 2) prenotazione online: solo le fermate sul sito
create or replace function dg_public_api.get_public_trip_stops(p_viaggio_id uuid)
 returns table(nome text, orario time without time zone, punto_incontro text, ordine integer)
 language sql
 stable security definer
 set search_path to ''
as $function$
  select f.nome,f.orario,f.punto_incontro,f.ordine
  from public.viaggi_fermate f
  where f.viaggio_id=p_viaggio_id
    and coalesce(f.attiva,true)=true
    and coalesce(f.sul_sito,true)=true
  order by f.ordine,f.nome
$function$;

-- 3) salvataggio del viaggio: come v14, più le fermate da mostrare sul sito.
--    p_site_stops = null  -> le fermate tengono la scelta che avevano (le nuove vanno sul sito)
--    luogo_partenza (quello che legge il sito) contiene solo le fermate sul sito.
create or replace function public.dg_save_trip_v15(p_id uuid, p_data jsonb, p_stops text[], p_site_stops text[] default null)
 returns jsonb
 language plpgsql
 set search_path to ''
as $function$
declare
  v public.viaggi%rowtype;
  used integer;
  stop text;
  pos integer:=0;
  total_seats integer;
  price_value numeric;
  min_pax integer;
  pub text;
  status_value text;
  site_list text;
begin
  if not dg_private.has_permission('operazioni','write') then
    raise exception 'OPERATORE_NON_AUTORIZZATO';
  end if;
  if p_id is null then raise exception 'ID_OBBLIGATORIO'; end if;
  if nullif(trim(p_data->>'titolo'),'') is null
     or nullif(trim(p_data->>'destinazione'),'') is null
     or nullif(p_data->>'data_partenza','') is null then
    raise exception 'TITOLO_DESTINAZIONE_DATA_OBBLIGATORI';
  end if;
  if coalesce(cardinality(p_stops),0)=0
     or exists(select 1 from unnest(p_stops) x where nullif(trim(x),'') is null) then
    raise exception 'FERMATE_OBBLIGATORIE';
  end if;
  if p_site_stops is not null then
    if exists(select 1 from unnest(p_site_stops) x where not (x=any(p_stops))) then
      raise exception 'FERMATE_SITO_NON_VALIDE';
    end if;
    if cardinality(p_site_stops)=0 then
      raise exception 'FERMATA_SITO_OBBLIGATORIA';
    end if;
  end if;

  total_seats:=nullif(p_data->>'posti_totali','')::integer;
  price_value:=nullif(p_data->>'prezzo','')::numeric;
  if total_seats is null or total_seats<1 or price_value is null or price_value<0 then
    raise exception 'CAPIENZA_O_PREZZO_NON_VALIDI';
  end if;

  status_value:=coalesce(nullif(trim(p_data->>'stato'),''),'Programmato');
  pub:=upper(coalesce(nullif(trim(p_data->>'pubblicato'),''),'NO'));
  if pub not in ('SI','NO') then raise exception 'PUBBLICATO_NON_VALIDO'; end if;

  select * into v from public.viaggi where id=p_id for update;

  select coalesce(sum(posti),0)::integer
  into used
  from public.prenotazioni
  where viaggio_id=p_id
    and coalesce(stato,'') !~* 'annull|cancel';

  if total_seats<used then
    raise exception 'CAPIENZA_INFERIORE_AI_POSTI_GIA_OCCUPATI';
  end if;

  min_pax:=coalesce(
    nullif(p_data->>'minimo_partecipanti','')::integer,
    v.minimo_partecipanti,
    40
  );
  if min_pax<1 then min_pax:=40; end if;

  -- l'elenco per il sito: solo le fermate «Sul sito», nell'ordine
  if p_site_stops is not null then
    select string_agg(x,' | ' order by o) into site_list
    from unnest(p_stops) with ordinality u(x,o)
    where x=any(p_site_stops);
  else
    select string_agg(x,' | ' order by o) into site_list
    from unnest(p_stops) with ordinality u(x,o)
    where not exists(
      select 1 from public.viaggi_fermate f
      where f.viaggio_id=p_id and f.nome=u.x and f.sul_sito=false
    );
  end if;

  insert into public.viaggi(
    id,titolo,destinazione,luogo_partenza,data_partenza,ora_partenza,
    prezzo,descrizione,autobus_id,autobus,posti_totali,posti_liberi,posti_occupati,
    stato,pubblicato,id_viaggio,locandina,minimo_partecipanti,updated_at
  )
  values(
    p_id,
    trim(p_data->>'titolo'),
    trim(p_data->>'destinazione'),
    site_list,
    (p_data->>'data_partenza')::date,
    nullif(p_data->>'ora_partenza','')::time,
    price_value,
    nullif(p_data->>'descrizione',''),
    nullif(p_data->>'autobus_id','')::uuid,
    nullif(p_data->>'autobus',''),
    total_seats,
    greatest(total_seats-used,0),
    used,
    status_value,
    pub,
    coalesce(v.id_viaggio,nullif(p_data->>'id_viaggio',''),'DG-V-'||upper(substr(replace(p_id::text,'-',''),1,8))),
    case when p_data ? 'locandina' then nullif(p_data->>'locandina','') else v.locandina end,
    min_pax,
    now()
  )
  on conflict(id) do update set
    titolo=excluded.titolo,
    destinazione=excluded.destinazione,
    luogo_partenza=excluded.luogo_partenza,
    data_partenza=excluded.data_partenza,
    ora_partenza=excluded.ora_partenza,
    prezzo=excluded.prezzo,
    descrizione=excluded.descrizione,
    autobus_id=excluded.autobus_id,
    autobus=excluded.autobus,
    posti_totali=excluded.posti_totali,
    posti_liberi=excluded.posti_liberi,
    posti_occupati=excluded.posti_occupati,
    stato=excluded.stato,
    pubblicato=excluded.pubblicato,
    minimo_partecipanti=excluded.minimo_partecipanti,
    locandina=case when p_data ? 'locandina' then excluded.locandina else public.viaggi.locandina end,
    updated_at=now()
  returning * into v;

  foreach stop in array p_stops loop
    pos:=pos+1;
    update public.viaggi_fermate
       set ordine=pos,
           attiva=true,
           sul_sito=case when p_site_stops is null then sul_sito else stop=any(p_site_stops) end
     where viaggio_id=p_id and nome=stop;
    if not found then
      insert into public.viaggi_fermate(viaggio_id,nome,ordine,attiva,sul_sito)
      values(p_id,stop,pos,true,p_site_stops is null or stop=any(p_site_stops));
    end if;
  end loop;

  delete from public.viaggi_fermate
  where viaggio_id=p_id and not(nome=any(p_stops));

  insert into public.audit_log_gestionale(
    user_id,azione,entita,entita_id,descrizione,dati
  ) values (
    auth.uid(),
    case when v.created_at=v.updated_at then 'CREA_VIAGGIO' else 'SALVA_VIAGGIO' end,
    'viaggi',
    v.id,
    'Viaggio salvato e sincronizzato',
    jsonb_build_object(
      'titolo',v.titolo,
      'data_partenza',v.data_partenza,
      'posti_totali',v.posti_totali,
      'pubblicato',v.pubblicato,
      'stato',v.stato,
      'fermate_solo_gestionale',(select coalesce(jsonb_agg(f.nome order by f.ordine),'[]'::jsonb) from public.viaggi_fermate f where f.viaggio_id=v.id and f.sul_sito=false)
    )
  );

  return to_jsonb(v);
end $function$;

revoke all on function public.dg_save_trip_v15(uuid,jsonb,text[],text[]) from public, anon;
grant execute on function public.dg_save_trip_v15(uuid,jsonb,text[],text[]) to authenticated, service_role;

-- 4) i gestionali vecchi (web, semplice, suite) chiamano ancora v14: stessa cosa, le scelte restano
create or replace function public.dg_save_trip_v14(p_id uuid, p_data jsonb, p_stops text[])
 returns jsonb
 language sql
 set search_path to ''
as $function$
  select public.dg_save_trip_v15(p_id,p_data,p_stops,null)
$function$;

-- 5) «Apri un altro bus» e «Duplica viaggio» copiano anche la scelta sito / gestionale
do $patch$
declare
  fn regprocedure;
  d text;
  nd text;
begin
  foreach fn in array array[
    'public.dg_open_trip_bis_v1(uuid,uuid,boolean)'::regprocedure,
    'public.dg_duplicate_trip_v1(uuid,date,uuid)'::regprocedure
  ] loop
    d:=pg_get_functiondef(fn);
    nd:=regexp_replace(d,
      'punto_incontro,ordine,attiva(\s*\)\s*select\s+n\.id,f\.nome,f\.orario,f\.punto_incontro,f\.ordine,f\.attiva)',
      'punto_incontro,ordine,attiva,sul_sito\1,coalesce(f.sul_sito,true)');
    if nd=d then
      raise exception 'Copia delle fermate non trovata in %', fn;
    end if;
    execute nd;
  end loop;
end $patch$;
