-- DG 23/12/2026 — Pagamenti online dal sito con PayPal (conto PayPal, carte anche prepagate, Apple Pay, Google Pay).
-- Regole:
--  * l'importo lo decide il database (quello che manca da pagare), mai il browser;
--  * il pagamento si registra in «pagamenti» con metodo «PayPal», incassato da «PayPal (online)», senza operatore:
--    NON entra nei contanti di Nicola né di Raffaele e non entra nelle loro quote;
--  * ogni ordine PayPal resta scritto in «paypal_ordini» (anche quelli non andati a buon fine), così niente si perde;
--  * le funzioni le può usare solo il servizio (funzione dg-paypal), non il browser.

create table if not exists public.paypal_ordini(
  order_id text primary key,
  prenotazione_id uuid not null references public.prenotazioni(id) on delete restrict,
  viaggio_id uuid,
  cliente text,
  importo numeric(10,2) not null check (importo > 0),
  valuta text not null default 'EUR',
  ambiente text not null default 'live' check (ambiente in ('live','sandbox')),
  stato text not null default 'CREATO' check (stato in ('CREATO','IN_CATTURA','IN_ATTESA','PAGATO','ERRORE','RIFIUTATO')),
  capture_id text unique,
  pagamento_id uuid references public.pagamenti(id) on delete set null,
  fonte text,
  errore text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  pagato_at timestamptz
);
create index if not exists paypal_ordini_prenotazione_idx on public.paypal_ordini(prenotazione_id);
create index if not exists paypal_ordini_aperti_idx on public.paypal_ordini(stato) where stato <> 'PAGATO';

alter table public.paypal_ordini enable row level security;
revoke all on public.paypal_ordini from anon, authenticated;
grant all on public.paypal_ordini to service_role;
grant select on public.paypal_ordini to authenticated;
drop policy if exists paypal_ordini_lettura on public.paypal_ordini;
create policy paypal_ordini_lettura on public.paypal_ordini for select to authenticated
  using (dg_private.has_permission('cassa','read'));

-- Quanto manca da pagare, controllando il codice segreto della prenotazione.
create or replace function public.dg_paypal_prepare(p_booking uuid, p_token text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare b public.prenotazioni%rowtype; t public.viaggi%rowtype; due numeric;
begin
  select * into b from public.prenotazioni where id=p_booking;
  if not found or coalesce(b.confirmation_token,'')='' or b.confirmation_token<>coalesce(p_token,'') then
    return jsonb_build_object('ok',false,'motivo','PRENOTAZIONE_NON_TROVATA');
  end if;
  if coalesce(b.stato,'') ~* 'annull|cancel' then return jsonb_build_object('ok',false,'motivo','ANNULLATA'); end if;
  select * into t from public.viaggi where id=b.viaggio_id;
  if t.data_partenza is not null and t.data_partenza < (now() at time zone 'Europe/Rome')::date then
    return jsonb_build_object('ok',false,'motivo','PARTITA');
  end if;
  due:=round(greatest(coalesce(b.saldo, coalesce(b.totale,0)-coalesce(b.pagato,0)),0),2);
  if due<=0 then return jsonb_build_object('ok',false,'motivo','GIA_PAGATA','pagato',coalesce(b.pagato,0)); end if;
  return jsonb_build_object('ok',true,'importo',due,'cliente',b.cliente,'viaggio_id',b.viaggio_id,
    'codice',coalesce(b.confirmation_number,b.id_prenotazione,b.codice,''),
    'descrizione',left(coalesce(t.titolo,t.destinazione,'Viaggio')||coalesce(' '||to_char(t.data_partenza,'DD/MM/YYYY'),'')||' - '||coalesce(b.posti,1)||case when coalesce(b.posti,1)=1 then ' posto' else ' posti' end,120));
end $$;

-- Ordine appena creato su PayPal.
create or replace function public.dg_paypal_order_new(p_order_id text, p_booking uuid, p_importo numeric, p_ambiente text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare b public.prenotazioni%rowtype;
begin
  select * into b from public.prenotazioni where id=p_booking;
  if not found then raise exception 'PRENOTAZIONE_NON_TROVATA'; end if;
  insert into public.paypal_ordini(order_id,prenotazione_id,viaggio_id,cliente,importo,ambiente)
  values(p_order_id,p_booking,b.viaggio_id,b.cliente,round(p_importo,2),case when p_ambiente='sandbox' then 'sandbox' else 'live' end)
  on conflict (order_id) do nothing;
  return jsonb_build_object('ok',true);
end $$;

-- Prima di incassare: l'ordine è di questa prenotazione, la prenotazione è valida e il pagamento non è già fatto.
create or replace function public.dg_paypal_claim(p_order_id text, p_booking uuid, p_token text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare o public.paypal_ordini%rowtype; b public.prenotazioni%rowtype; due numeric; rc text;
begin
  select * into o from public.paypal_ordini where order_id=p_order_id for update;
  if not found then return jsonb_build_object('ok',false,'motivo','ORDINE_NON_TROVATO'); end if;
  if p_booking is not null and o.prenotazione_id<>p_booking then return jsonb_build_object('ok',false,'motivo','ORDINE_NON_TROVATO'); end if;
  select * into b from public.prenotazioni where id=o.prenotazione_id for update;
  if p_token is not null and (coalesce(b.confirmation_token,'')='' or b.confirmation_token<>p_token) then
    return jsonb_build_object('ok',false,'motivo','ORDINE_NON_TROVATO');
  end if;
  if o.stato='PAGATO' then
    select receipt_number into rc from public.pagamenti where id=o.pagamento_id;
    return jsonb_build_object('ok',true,'gia',true,'importo',o.importo,'ricevuta',rc);
  end if;
  if o.stato='IN_CATTURA' and o.updated_at>now()-interval '2 minutes' then return jsonb_build_object('ok',false,'motivo','IN_CORSO'); end if;
  if coalesce(b.stato,'') ~* 'annull|cancel' then return jsonb_build_object('ok',false,'motivo','ANNULLATA'); end if;
  due:=round(greatest(coalesce(b.saldo, coalesce(b.totale,0)-coalesce(b.pagato,0)),0),2);
  if due+0.005<o.importo then return jsonb_build_object('ok',false,'motivo','GIA_PAGATA'); end if;
  update public.paypal_ordini set stato='IN_CATTURA',errore=null,updated_at=now() where order_id=p_order_id;
  return jsonb_build_object('ok',true,'importo',o.importo);
end $$;

-- Esito dell'incasso. Se il denaro è arrivato registra il pagamento (metodo PayPal, fuori dalle casse degli operatori).
create or replace function public.dg_paypal_complete(p_order_id text, p_capture_id text, p_importo numeric, p_fonte text, p_stato text)
returns jsonb language plpgsql security definer set search_path to '' as $$
declare o public.paypal_ordini%rowtype; b public.prenotazioni%rowtype; due numeric; rc text; pid uuid; dt date; lbl text; tipo text;
begin
  select * into o from public.paypal_ordini where order_id=p_order_id for update;
  if not found then return jsonb_build_object('ok',false,'motivo','ORDINE_NON_TROVATO'); end if;
  if o.stato='PAGATO' then
    select receipt_number into rc from public.pagamenti where id=o.pagamento_id;
    return jsonb_build_object('ok',true,'gia',true,'importo',o.importo,'ricevuta',rc);
  end if;
  if upper(coalesce(p_stato,''))<>'COMPLETED' then
    update public.paypal_ordini set stato=case when upper(coalesce(p_stato,''))='PENDING' then 'IN_ATTESA' else 'RIFIUTATO' end,
      capture_id=coalesce(nullif(p_capture_id,''),capture_id),fonte=coalesce(nullif(p_fonte,''),fonte),
      errore='Stato PayPal: '||coalesce(p_stato,'?'),updated_at=now() where order_id=p_order_id;
    return jsonb_build_object('ok',false,'motivo',case when upper(coalesce(p_stato,''))='PENDING' then 'IN_ATTESA' else 'RIFIUTATO' end);
  end if;
  if p_importo is null or p_importo<=0 then raise exception 'IMPORTO_NON_VALIDO'; end if;
  select * into b from public.prenotazioni where id=o.prenotazione_id for update;
  due:=round(greatest(coalesce(b.saldo, coalesce(b.totale,0)-coalesce(b.pagato,0)),0),2);
  dt:=(now() at time zone 'Europe/Rome')::date;
  lbl:=case lower(coalesce(p_fonte,'')) when 'card' then 'carta' when 'applepay' then 'Apple Pay' when 'googlepay' then 'Google Pay' else 'conto PayPal' end;
  tipo:=case when p_importo+0.005>=due then 'Saldo' else 'Acconto' end;
  begin
    rc:=dg_private.next_receipt_number('trip',dt);
    insert into public.pagamenti(cliente_id,viaggio_id,prenotazione_id,cliente,viaggio,persone,ricevuta,receipt_number,
      importo,totale,acconto,saldo,pagato,tipo,stato,metodo,metodo_pagamento,data_pagamento,note,incassato_da_user_id,incassato_da)
    values(b.cliente_id,b.viaggio_id,b.id,b.cliente,(select coalesce(titolo,destinazione) from public.viaggi where id=b.viaggio_id),
      coalesce(b.posti,1),rc,rc,round(p_importo,2),coalesce(b.totale,0),coalesce(b.acconto,0),coalesce(b.saldo,0),coalesce(b.pagato,0),
      tipo,'Registrato','PayPal','PayPal',dt,
      'Pagato online sul sito con '||lbl||' (PayPal). Ordine '||p_order_id||coalesce(', transazione '||nullif(p_capture_id,''),''),
      null,'PayPal (online)')
    returning id into pid;
  exception when others then
    update public.paypal_ordini set stato='ERRORE',capture_id=coalesce(nullif(p_capture_id,''),capture_id),fonte=coalesce(nullif(p_fonte,''),fonte),
      errore='Incassato su PayPal ma non registrato: '||sqlerrm,updated_at=now() where order_id=p_order_id;
    return jsonb_build_object('ok',false,'motivo','REGISTRAZIONE','errore',sqlerrm);
  end;
  update public.paypal_ordini set stato='PAGATO',capture_id=nullif(p_capture_id,''),fonte=coalesce(nullif(p_fonte,''),fonte),
    pagamento_id=pid,errore=case when abs(p_importo-o.importo)>0.005 then 'Importo incassato diverso dall''ordine: '||p_importo else null end,
    pagato_at=now(),updated_at=now() where order_id=p_order_id;
  return jsonb_build_object('ok',true,'importo',round(p_importo,2),'ricevuta',rc,'pagamento_id',pid,'tipo',tipo);
end $$;

-- Incasso non riuscito (carta rifiutata, errore di rete): l'ordine torna riprovabile o resta segnato.
create or replace function public.dg_paypal_fail(p_order_id text, p_stato text, p_errore text)
returns jsonb language plpgsql security definer set search_path to '' as $$
begin
  update public.paypal_ordini set stato=case when p_stato in ('CREATO','RIFIUTATO','ERRORE','IN_ATTESA') then p_stato else 'ERRORE' end,
    errore=left(p_errore,500),updated_at=now() where order_id=p_order_id and stato<>'PAGATO';
  return jsonb_build_object('ok',true);
end $$;

-- Ordini da ricontrollare (ultimi 10 giorni).
create or replace function public.dg_paypal_open_orders()
returns setof public.paypal_ordini language sql security definer set search_path to '' as $$
  select * from public.paypal_ordini where stato in ('CREATO','IN_CATTURA','IN_ATTESA','ERRORE') and created_at>now()-interval '10 days' order by created_at;
$$;

do $$ declare f text; begin
  foreach f in array array['dg_paypal_prepare(uuid,text)','dg_paypal_order_new(text,uuid,numeric,text)','dg_paypal_claim(text,uuid,text)',
    'dg_paypal_complete(text,text,numeric,text,text)','dg_paypal_fail(text,text,text)','dg_paypal_open_orders()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    execute format('grant execute on function public.%s to service_role', f);
  end loop;
end $$;
