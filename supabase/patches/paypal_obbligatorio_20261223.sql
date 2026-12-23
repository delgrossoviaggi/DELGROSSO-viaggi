-- DG 23/12/2026 — Pagamento online obbligatorio per le prenotazioni dal sito (come Trenitalia / Marino Bus).
-- * Chi prenota dal sito paga subito online l'intera quota.
-- * I posti restano bloccati per «minuti_pagamento» (20 di base): se nel frattempo non arriva il pagamento,
--   la prenotazione si annulla da sola e i posti tornano liberi (controllo ogni 2 minuti).
-- * Vale solo per le prenotazioni fatte dal sito DOPO l'attivazione e solo se PayPal è collegato.
--   Le prenotazioni fatte nel gestionale e quelle già esistenti non cambiano.
-- * Se un operatore registra un pagamento (anche in contanti) o cambia lo stato della prenotazione, non si annulla.
-- * Dal gestionale l'amministratore può rendere il pagamento online facoltativo e riattivarlo.

alter table dg_private.paypal_config add column if not exists obbligatorio boolean not null default true;
alter table dg_private.paypal_config add column if not exists obbligatorio_dal timestamptz;
alter table dg_private.paypal_config add column if not exists minuti_pagamento integer not null default 20;
-- Si applica SPENTA: si accende quando sito e funzione dg-paypal sono pubblicati (dal gestionale «Rendi obbligatorio»
-- oppure con: update dg_private.paypal_config set obbligatorio=true, obbligatorio_dal=now() where id=1;).
update dg_private.paypal_config set obbligatorio=false, obbligatorio_dal=null where id=1;

-- Scadenza del pagamento per una prenotazione dal sito (null = la regola non vale per questa prenotazione).
create or replace function dg_private.paypal_scadenza(p_booking uuid)
returns timestamptz language sql stable security definer set search_path to '' as $$
  select b.created_at + make_interval(mins => c.minuti_pagamento)
  from public.prenotazioni b join dg_private.paypal_config c on c.id=1
  where b.id=p_booking and c.obbligatorio and c.obbligatorio_dal is not null
    and nullif(btrim(coalesce(c.client_id,'')),'') is not null and c.secret_id is not null
    and b.request_id is not null and b.created_at >= c.obbligatorio_dal
    and coalesce(b.riserva_aziendale,false)=false
$$;
revoke all on function dg_private.paypal_scadenza(uuid) from public, anon, authenticated;

-- Come prima, in più: se il tempo per pagare è scaduto non si può più pagare; restituisce l'ora di scadenza.
create or replace function public.dg_paypal_prepare(p_booking uuid, p_token text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare b public.prenotazioni%rowtype; t public.viaggi%rowtype; due numeric; sc timestamptz;
begin
  select * into b from public.prenotazioni where id=p_booking;
  if not found or coalesce(b.confirmation_token,'')='' or b.confirmation_token<>coalesce(p_token,'') then
    return jsonb_build_object('ok',false,'motivo','PRENOTAZIONE_NON_TROVATA');
  end if;
  sc:=dg_private.paypal_scadenza(b.id);
  if coalesce(b.stato,'') ~* 'annull|cancel' then
    return jsonb_build_object('ok',false,'motivo',case when sc is not null and coalesce(b.note,'') ~ 'non pagata online' then 'SCADUTA' else 'ANNULLATA' end);
  end if;
  select * into t from public.viaggi where id=b.viaggio_id;
  if t.data_partenza is not null and t.data_partenza < (now() at time zone 'Europe/Rome')::date then
    return jsonb_build_object('ok',false,'motivo','PARTITA');
  end if;
  due:=round(greatest(coalesce(b.saldo, coalesce(b.totale,0)-coalesce(b.pagato,0)),0),2);
  if due<=0 then return jsonb_build_object('ok',false,'motivo','GIA_PAGATA','pagato',coalesce(b.pagato,0)); end if;
  if sc is not null and coalesce(b.pagato,0)=0 and now() > sc + interval '5 minutes' then
    return jsonb_build_object('ok',false,'motivo','SCADUTA');
  end if;
  return jsonb_build_object('ok',true,'importo',due,'cliente',b.cliente,'viaggio_id',b.viaggio_id,'scade_alle',sc,
    'codice',coalesce(b.confirmation_number,b.id_prenotazione,b.codice,''),
    'descrizione',left(coalesce(t.titolo,t.destinazione,'Viaggio')||coalesce(' '||to_char(t.data_partenza,'DD/MM/YYYY'),'')||' - '||coalesce(b.posti,1)||case when coalesce(b.posti,1)=1 then ' posto' else ' posti' end,120));
end $$;

-- Annulla le prenotazioni dal sito non pagate in tempo (lanciata ogni 2 minuti).
create or replace function public.dg_paypal_scadute()
returns integer language plpgsql security definer set search_path to '' as $$
declare r record; n int := 0; c dg_private.paypal_config%rowtype;
begin
  select * into c from dg_private.paypal_config where id=1;
  if not found or not c.obbligatorio or c.obbligatorio_dal is null or c.secret_id is null or nullif(btrim(coalesce(c.client_id,'')),'') is null then return 0; end if;
  for r in
    select b.id from public.prenotazioni b
    where b.request_id is not null and b.created_at >= c.obbligatorio_dal
      and b.created_at < now() - make_interval(mins => c.minuti_pagamento)
      and coalesce(b.pagato,0)=0 and coalesce(b.riserva_aziendale,false)=false
      and coalesce(b.stato,'') in ('In attesa acconto','In attesa di pagamento online')
      and not exists(select 1 from public.pagamenti p where p.prenotazione_id=b.id)
      and not exists(select 1 from public.paypal_ordini o where o.prenotazione_id=b.id
                     and (o.stato in ('IN_CATTURA','IN_ATTESA','PAGATO','ERRORE') or o.updated_at > now()-interval '10 minutes'))
    for update of b skip locked
  loop
    delete from public.prenotazione_posti where prenotazione_id=r.id;
    update public.prenotazioni set stato='Annullata', posti_selezionati=null,
      note=btrim(coalesce(note,'')||' [Annullata in automatico: non pagata online entro '||c.minuti_pagamento||' minuti]')
    where id=r.id;
    n:=n+1;
  end loop;
  return n;
end $$;
revoke all on function public.dg_paypal_scadute() from public, anon, authenticated;
grant execute on function public.dg_paypal_scadute() to service_role;

-- Solo l'amministratore: pagamento online obbligatorio sì/no e minuti per pagare.
create or replace function public.dg_paypal_set_obbligatorio(p_on boolean, p_minuti integer default null)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  if auth.uid() is null or not dg_private.has_permission('admin','write') then raise exception 'Solo l''amministratore può cambiare questa regola'; end if;
  insert into dg_private.paypal_config(id) values(1) on conflict (id) do nothing;
  update dg_private.paypal_config set
    obbligatorio_dal=case when p_on and (not obbligatorio or obbligatorio_dal is null) then now() else obbligatorio_dal end,
    obbligatorio=coalesce(p_on,obbligatorio),
    minuti_pagamento=case when p_minuti is null then minuti_pagamento else greatest(5,least(120,p_minuti)) end,
    updated_at=now(), updated_by=auth.uid()
  where id=1;
  return public.dg_paypal_config_status();
end $$;
revoke all on function public.dg_paypal_set_obbligatorio(boolean,integer) from public, anon;
grant execute on function public.dg_paypal_set_obbligatorio(boolean,integer) to authenticated;

-- Stato per il gestionale (mai la chiave) e credenziali per la funzione dg-paypal: in più la regola dell'obbligo.
create or replace function public.dg_paypal_config_status()
returns jsonb language plpgsql security definer set search_path to '' as $$
declare c dg_private.paypal_config%rowtype;
begin
  if auth.uid() is null or not dg_private.has_permission('cassa','read') then raise exception 'Non autorizzato'; end if;
  select * into c from dg_private.paypal_config where id=1;
  return jsonb_build_object('client_id', coalesce(c.client_id,''), 'secret', c.secret_id is not null and exists(select 1 from vault.secrets where id=c.secret_id),
    'ambiente', coalesce(c.ambiente,'live'), 'updated_at', c.updated_at,
    'updated_by', (select nome from public.operatori_gestionale where user_id=c.updated_by),
    'obbligatorio', coalesce(c.obbligatorio,true), 'minuti', coalesce(c.minuti_pagamento,20));
end $$;

create or replace function public.dg_paypal_credentials()
returns jsonb language plpgsql security definer set search_path to '' as $$
declare c dg_private.paypal_config%rowtype; s text;
begin
  select * into c from dg_private.paypal_config where id=1;
  if not found then return jsonb_build_object('client_id','','secret',''); end if;
  select decrypted_secret into s from vault.decrypted_secrets where id=c.secret_id;
  return jsonb_build_object('client_id', coalesce(c.client_id,''), 'secret', coalesce(s,''), 'ambiente', c.ambiente,
    'obbligatorio', coalesce(c.obbligatorio,true) and c.obbligatorio_dal is not null, 'minuti', coalesce(c.minuti_pagamento,20));
end $$;

do $$ begin
  perform cron.unschedule('dg-paypal-scadenze');
exception when others then null;
end $$;
select cron.schedule('dg-paypal-scadenze', '*/2 * * * *', 'select public.dg_paypal_scadute()');
