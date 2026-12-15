-- DG109 · Prezzo per fermata
-- Ogni fermata può avere un suo prezzo a persona (es. San Giovanni Rotondo 60 € invece di 50 €).
-- Fermata senza prezzo = prezzo della gita, come prima: le gite esistenti non cambiano.

-- 1. il prezzo sulla fermata
alter table public.viaggi_fermate add column if not exists prezzo numeric(10,2);
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'viaggi_fermate_prezzo_chk') then
    alter table public.viaggi_fermate add constraint viaggi_fermate_prezzo_chk check (prezzo is null or prezzo >= 0);
  end if;
end $$;

-- 2. prezzo a persona per chi sale a una fermata (nome confrontato senza maiuscole e spazi doppi)
create or replace function public.dg_prezzo_fermata(p_viaggio_id uuid, p_fermata text)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select f.prezzo
       from public.viaggi_fermate f
      where f.viaggio_id = p_viaggio_id
        and f.prezzo is not null
        and coalesce(f.attiva, true)
        and regexp_replace(lower(btrim(f.nome)), '\s+', ' ', 'g')
          = regexp_replace(lower(btrim(coalesce(p_fermata, ''))), '\s+', ' ', 'g')
      order by f.ordine
      limit 1),
    (select v.prezzo from public.viaggi v where v.id = p_viaggio_id),
    0)
$$;
revoke all on function public.dg_prezzo_fermata(uuid, text) from public, anon;
grant execute on function public.dg_prezzo_fermata(uuid, text) to authenticated, service_role;

-- 3. il sito riceve anche il prezzo di ogni fermata
drop function if exists public.get_public_trip_stops(uuid);
drop function if exists dg_public_api.get_public_trip_stops(uuid);

create function dg_public_api.get_public_trip_stops(p_viaggio_id uuid)
returns table(nome text, orario time without time zone, punto_incontro text, ordine integer, prezzo numeric)
language sql
stable security definer
set search_path = ''
as $$
  select f.nome, f.orario, f.punto_incontro, f.ordine, f.prezzo
  from public.viaggi_fermate f
  where f.viaggio_id = p_viaggio_id
    and coalesce(f.attiva, true) = true
    and coalesce(f.sul_sito, true) = true
  order by f.ordine, f.nome
$$;

create function public.get_public_trip_stops(p_viaggio_id uuid)
returns table(nome text, orario time without time zone, punto_incontro text, ordine integer, prezzo numeric)
language sql
stable
set search_path = ''
as $$
  select * from dg_public_api.get_public_trip_stops(p_viaggio_id)
  where exists(
    select 1 from public.viaggi v
    where v.id = p_viaggio_id
      and upper(coalesce(v.pubblicato, 'NO')) = 'SI'
  )
$$;
grant execute on function dg_public_api.get_public_trip_stops(uuid) to anon, authenticated, service_role;
grant execute on function public.get_public_trip_stops(uuid) to anon, authenticated, service_role;

-- 4. prenotazione dal sito: il totale usa il prezzo della fermata scelta
do $$
declare d text; old_t text := 'v_total:=coalesce(v_viaggio.prezzo,0)*v_posti;';
begin
  d := pg_get_functiondef('dg_public_api.create_public_booking_v3(uuid,text,text,text,text,text,text[],text,text)'::regprocedure);
  if strpos(d, old_t) = 0 then raise exception 'DG109: calcolo del totale non trovato in create_public_booking_v3'; end if;
  d := replace(d, old_t, 'v_total:=public.dg_prezzo_fermata(p_viaggio_id,p_fermata_partenza)*v_posti;');
  execute d;
end $$;

-- 5. prenotazioni dal gestionale (gestionale nuovo, versione web, semplice, assistente).
--    Se il totale è quello «di listino» (prezzo gita, o della vecchia fermata, × persone) e la prenotazione
--    è nuova oppure cambiano fermata, persone o gita, il totale diventa prezzo della fermata × persone.
--    Un totale scritto a mano (sconto) non viene toccato.
do $$
declare d text;
  old_decl text := 'DECLARE b public.prenotazioni%rowtype; v public.viaggi%rowtype; used integer; count_p integer; total_p numeric;';
  old_calc text := 'count_p:=(p_data->>''posti'')::integer;total_p:=(p_data->>''totale'')::numeric;';
begin
  d := pg_get_functiondef('public.dg_save_booking_v13(uuid,jsonb,text[])'::regprocedure);
  if strpos(d, old_decl) = 0 or strpos(d, old_calc) = 0 then raise exception 'DG109: dg_save_booking_v13 non è quella attesa'; end if;
  d := replace(d, old_decl, old_decl || ' v_new_price numeric; v_old_price numeric;');
  d := replace(d, old_calc, old_calc || '
 -- DG109 prezzo per fermata
 IF count_p IS NOT NULL AND count_p > 0 AND total_p IS NOT NULL THEN
  v_new_price := public.dg_prezzo_fermata(v.id, p_data->>''fermata_partenza'');
  v_old_price := CASE WHEN b.id IS NULL THEN NULL ELSE public.dg_prezzo_fermata(b.viaggio_id, b.fermata_partenza) END;
  IF (b.id IS NULL
      OR b.viaggio_id IS DISTINCT FROM v.id
      OR b.posti IS DISTINCT FROM count_p
      OR lower(btrim(coalesce(b.fermata_partenza, ''''))) IS DISTINCT FROM lower(btrim(coalesce(p_data->>''fermata_partenza'', ''''))))
     AND (total_p = round(coalesce(v.prezzo, 0) * count_p, 2)
          OR (v_old_price IS NOT NULL AND total_p = round(v_old_price * count_p, 2))) THEN
   total_p := round(v_new_price * count_p, 2);
  END IF;
 END IF;');
  execute d;
end $$;

-- 6. «Apri il bus 2» e «Duplica gita» copiano anche il prezzo delle fermate
do $$
declare fn text; d text; n text;
  rx text := 'punto_incontro,ordine,attiva,sul_sito(\s*\)\s*select n\.id,f\.nome,f\.orario,f\.punto_incontro,f\.ordine,f\.attiva,coalesce\(f\.sul_sito,true\))';
begin
  foreach fn in array array['public.dg_open_trip_bis_v1(uuid,uuid,boolean)','public.dg_duplicate_trip_v1(uuid,date,uuid)'] loop
    d := pg_get_functiondef(fn::regprocedure);
    n := regexp_replace(d, rx, 'punto_incontro,ordine,attiva,sul_sito,prezzo\1,f.prezzo');
    if n = d then raise exception 'DG109: copia delle fermate non trovata in %', fn; end if;
    execute n;
  end loop;
end $$;
