-- Collegamento automatico prenotazione -> cliente censito (nome e cognome + telefono).
alter table public.prenotazioni add column if not exists cliente_id uuid references public.clienti(id) on delete set null;
create index if not exists idx_prenotazioni_cliente_id on public.prenotazioni(cliente_id);

-- «Rossi Mario» = «mario rossi»; accenti, apostrofi e doppi spazi non contano
create or replace function dg_private.name_key(p text) returns text
language sql immutable set search_path to '' as $f$
  select coalesce(string_agg(w,' ' order by w),'') from unnest(string_to_array(btrim(regexp_replace(
    regexp_replace(translate(lower(coalesce(p,'')),'àáâäãèéêëìíîïòóôöõùúûüçñ','aaaaaeeeeiiiiooooouuuucn'),'[''’`´]','','g'),
    '[^a-z]+',' ','g')),' ')) w where w<>''
$f$;
create or replace function dg_private.phone_key(p text) returns text
language sql immutable set search_path to '' as $f$
  select case when length(d)>=9 then right(d,9) end from (select regexp_replace(coalesce(p,''),'\D','','g') d) x
$f$;

create or replace function dg_private.match_client(p_name text, p_phone text, p_email text) returns uuid
language plpgsql stable security definer set search_path to '' as $f$
declare n text:=dg_private.name_key(p_name); t text:=dg_private.phone_key(p_phone); m text:=nullif(lower(btrim(coalesce(p_email,''))),''); v uuid; k integer; w text[];
begin
  if n='' then return null; end if;
  w:=string_to_array(n,' ');
  -- 1) stesso nome e cognome, stesso telefono
  if t is not null then
    select c.id into v from public.clienti c where dg_private.phone_key(c.telefono)=t and dg_private.name_key(concat_ws(' ',c.nome,c.cognome))=n order by c.created_at,c.id limit 1;
    if v is not null then return v; end if;
    -- 2) stesso telefono e nome scritto in parte («Mario» / «Mario Rossi»), se la persona è una sola
    select count(distinct x.nk),(array_agg(x.id order by x.created_at,x.id))[1] into k,v from (
      select c.id,c.created_at,dg_private.name_key(concat_ws(' ',c.nome,c.cognome)) nk from public.clienti c where dg_private.phone_key(c.telefono)=t) x
      where x.nk<>'' and (string_to_array(x.nk,' ')<@w or w<@string_to_array(x.nk,' '));
    if k=1 then return v; end if;
  end if;
  -- 3) stesso nome e stessa email
  if m is not null then
    select c.id into v from public.clienti c where lower(btrim(coalesce(c.email,'')))=m and dg_private.name_key(concat_ws(' ',c.nome,c.cognome))=n order by c.created_at,c.id limit 1;
    if v is not null then return v; end if;
  end if;
  -- 4) nome e cognome uguali, telefono mancante da una delle due parti, nessun omonimo
  if cardinality(w)>=2 then
    select count(*),(array_agg(c.id))[1] into k,v from public.clienti c where dg_private.name_key(concat_ws(' ',c.nome,c.cognome))=n and (t is null or dg_private.phone_key(c.telefono) is null);
    if k=1 and (select count(*) from public.clienti c where dg_private.name_key(concat_ws(' ',c.nome,c.cognome))=n)=1 then return v; end if;
  end if;
  return null;
end $f$;

create or replace function dg_private.upsert_client_from_booking(p_full_name text, p_phone text, p_email text, p_company_reserve boolean default false)
returns jsonb language plpgsql security definer set search_path to '' as $f$
declare v_name text:=btrim(regexp_replace(coalesce(p_full_name,''),'\s+',' ','g')); v_id uuid; v_nome text; v_cognome text; a text[]; l integer;
begin
  if coalesce(p_company_reserve,false) or v_name='' or lower(v_name) in ('delgrosso viaggi','delgrosso viaggi & limousine bus') then
    return jsonb_build_object('action','skipped','client_id',null);
  end if;
  -- due prenotazioni insieme della stessa persona non creano due schede
  perform pg_advisory_xact_lock(hashtext('dg_client:'||dg_private.name_key(v_name)));
  v_id:=dg_private.match_client(v_name,p_phone,p_email);
  if v_id is not null then
    update public.clienti set
      telefono=case when nullif(btrim(coalesce(telefono,'')),'') is null then nullif(btrim(coalesce(p_phone,'')),'') else telefono end,
      email=case when nullif(btrim(coalesce(email,'')),'') is null then nullif(btrim(coalesce(p_email,'')),'') else email end,
      stato_cliente=coalesce(nullif(stato_cliente,''),'Attivo'),
      provenienza=coalesce(nullif(provenienza,''),'Prenotazione'),
      updated_at=now()
    where id=v_id;
    return jsonb_build_object('action','updated','client_id',v_id);
  end if;
  a:=string_to_array(v_name,' '); l:=cardinality(a);
  if l=1 then v_nome:=v_name; v_cognome:='';
  elsif l>=3 and lower(a[l-1]) in ('de','di','da','del','della','dei','degli','delle','lo','la','le','van','von') then
    v_nome:=array_to_string(a[1:l-2],' '); v_cognome:=a[l-1]||' '||a[l];
  else v_nome:=array_to_string(a[1:l-1],' '); v_cognome:=a[l]; end if;
  v_id:=gen_random_uuid();
  insert into public.clienti(id,nome,cognome,telefono,email,codice_cliente,stato_cliente,provenienza,created_at,updated_at)
  values(v_id,v_nome,v_cognome,nullif(btrim(coalesce(p_phone,'')),''),nullif(btrim(coalesce(p_email,'')),''),'CL-'||upper(substr(replace(v_id::text,'-',''),1,8)),'Attivo','Prenotazione',now(),now());
  return jsonb_build_object('action','inserted','client_id',v_id);
end $f$;

create or replace function dg_private.trg_sync_client_from_booking() returns trigger
language plpgsql security definer set search_path to '' as $f$
declare nn text:=coalesce(nullif(btrim(new.cliente),''),new.cliente_nome); o text; v uuid;
begin
  if coalesce(new.riserva_aziendale,false) then new.cliente_id:=null; return new; end if;
  if tg_op='INSERT' then
    -- salvataggio di una prenotazione che esiste già (insert ... on conflict): ci pensa l'update
    if exists(select 1 from public.prenotazioni p where p.id=new.id) then return new; end if;
  elsif old.cliente_id is not null and new.cliente_id is not distinct from old.cliente_id then
    o:=dg_private.name_key(coalesce(nullif(btrim(old.cliente),''),old.cliente_nome));
    if dg_private.name_key(nn)=o and dg_private.phone_key(new.telefono) is not distinct from dg_private.phone_key(old.telefono) then return new; end if;
    v:=dg_private.match_client(nn,new.telefono,new.email);
    if v is not null then new.cliente_id:=v; return new; end if;
    -- corretto solo il telefono, o solo una parte del nome: è la stessa persona
    if dg_private.name_key(nn)=o or (dg_private.phone_key(new.telefono) is not distinct from dg_private.phone_key(old.telefono)
       and cardinality(string_to_array(o,' '))>1 and string_to_array(dg_private.name_key(nn),' ')&&string_to_array(o,' ')) then return new; end if;
  end if;
  new.cliente_id:=(dg_private.upsert_client_from_booking(nn,new.telefono,new.email,false)->>'client_id')::uuid;
  return new;
exception when others then
  -- la rubrica non deve mai impedire una prenotazione
  raise warning 'collegamento cliente non riuscito: %', sqlerrm;
  return new;
end $f$;

drop trigger if exists trg_sync_client_from_booking on public.prenotazioni;
create trigger trg_sync_client_from_booking before insert or update of cliente, cliente_nome, telefono, email, riserva_aziendale
  on public.prenotazioni for each row execute function dg_private.trg_sync_client_from_booking();

revoke all on function dg_private.match_client(text,text,text), dg_private.upsert_client_from_booking(text,text,text,boolean), dg_private.trg_sync_client_from_booking() from public, anon, authenticated;
