-- 28/12/2026 - PAYPAL IN AUTOMATICO: commissioni nei conti, rimborsi chiesti dal gestionale o fatti su PayPal. ESEGUITA il 28/12/2026 (la regola contro i doppioni con la migrazione dg114_rimborso_senza_doppioni). Lettura automatica (cron ogni 5 minuti) accesa il 28/12/2026 alle 15:23.
-- Va con la funzione dg114-paypal-conti: prima la patch, poi la funzione. Non tocca dg-paypal, che continua a incassare come prima.
-- La commissione entra in economia_movimenti come uscita della gita; il rimborso in pagamenti, una volta sola per codice PayPal.

create table if not exists public.dg114_paypal_incassi (
  capture_id text primary key,
  commissione numeric(12,2) not null default 0,
  netto numeric(12,2),
  letto_at timestamptz not null default now()
);
create table if not exists public.dg114_paypal_rimborsi (
  refund_id text primary key,
  capture_id text not null,
  prenotazione_id uuid,
  pagamento_id uuid unique references public.pagamenti(id) on delete set null,
  importo numeric(12,2) not null check (importo > 0),
  commissione_resa numeric(12,2) not null default 0,
  stato text not null,
  chiesto_da uuid,
  chiesto_da_nome text,
  quando timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists dg114_paypal_rimborsi_capture on public.dg114_paypal_rimborsi(capture_id);
alter table public.dg114_paypal_incassi enable row level security;
alter table public.dg114_paypal_rimborsi enable row level security;
revoke all on public.dg114_paypal_incassi, public.dg114_paypal_rimborsi from public, anon, authenticated;
grant select on public.dg114_paypal_incassi, public.dg114_paypal_rimborsi to authenticated;
grant select, insert, update on public.dg114_paypal_incassi, public.dg114_paypal_rimborsi to service_role;
create policy dg114_incassi_lettura on public.dg114_paypal_incassi for select to authenticated using (dg_private.has_permission('cassa','read'));
create policy dg114_rimborsi_lettura on public.dg114_paypal_rimborsi for select to authenticated using (dg_private.has_permission('cassa','read'));
create unique index if not exists dg114_commissione_una_volta on public.economia_movimenti(riferimento) where origine = 'paypal_commissione';

-- incassi da rileggere: mai letti, poi ogni ora per un mese, ogni giorno fino a 180 giorni, ogni 10 minuti se c'è un rimborso in corso
create or replace function public.dg114_paypal_da_leggere(p_booking uuid default null, p_tutti boolean default false)
returns table(order_id text, capture_id text, prenotazione_id uuid, pagato_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select o.order_id, o.capture_id, o.prenotazione_id, o.pagato_at
  from public.paypal_ordini o left join public.dg114_paypal_incassi i on i.capture_id = o.capture_id
  where o.stato = 'PAGATO' and o.ambiente = 'live' and o.capture_id is not null and o.pagamento_id is not null
    and (p_booking is null or o.prenotazione_id = p_booking)
    and (p_booking is not null or p_tutti and o.pagato_at > now() - interval '180 days' or i.capture_id is null
      or o.pagato_at > now() - interval '180 days' and i.letto_at < now() - case
        when exists (select 1 from public.dg114_paypal_rimborsi r where r.capture_id = o.capture_id and r.stato = 'PENDING') then interval '10 minutes'
        when o.pagato_at > now() - interval '30 days' then interval '1 hour' else interval '1 day' end)
  order by i.letto_at nulls first, o.pagato_at desc limit 15
$$;

create or replace function public.dg114_paypal_incasso(p_capture text, p_commissione numeric, p_netto numeric)
returns boolean language plpgsql security definer set search_path = '' as $$
declare g public.pagamenti%rowtype; nuova boolean := false;
begin
  select p.* into g from public.paypal_ordini o join public.pagamenti p on p.id = o.pagamento_id where o.capture_id = p_capture;
  if not found then raise exception 'INCASSO_NON_TROVATO'; end if;
  insert into public.dg114_paypal_incassi(capture_id, commissione, netto) values (p_capture, round(p_commissione,2), round(p_netto,2))
    on conflict (capture_id) do update set commissione = excluded.commissione, netto = excluded.netto, letto_at = now();
  if round(p_commissione,2) > 0 then
    insert into public.economia_movimenti(tipo, categoria, descrizione, importo, data_movimento, metodo, viaggio_id, origine, riferimento, note)
    values ('Uscita', 'Commissioni PayPal', 'Commissione PayPal, ' || coalesce(g.cliente,'cliente'), round(p_commissione,2), coalesce(g.data_pagamento, current_date), 'PayPal', g.viaggio_id, 'paypal_commissione', p_capture, 'Letta da PayPal')
    on conflict (riferimento) where origine = 'paypal_commissione' do nothing;
    nuova := found;
  end if;
  return nuova;
end $$;

-- un rimborso visto su PayPal, chiesto da qui o fatto sul loro sito. Nei conti entra solo quando PayPal lo dà per completato
create or replace function public.dg114_paypal_rimborso(p_refund text, p_capture text, p_importo numeric, p_stato text, p_commissione_resa numeric, p_quando timestamptz, p_chi uuid, p_nome text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare r public.dg114_paypal_rimborsi%rowtype; o public.paypal_ordini%rowtype; b public.prenotazioni%rowtype; pid uuid; rc text; dt date; netto numeric; nuovo boolean := false;
begin
  select * into o from public.paypal_ordini where capture_id = p_capture for update;
  if not found then raise exception 'INCASSO_NON_TROVATO'; end if;
  insert into public.dg114_paypal_rimborsi(refund_id, capture_id, prenotazione_id, importo, commissione_resa, stato, chiesto_da, chiesto_da_nome, quando)
    values (p_refund, p_capture, o.prenotazione_id, round(p_importo,2), round(coalesce(p_commissione_resa,0),2), upper(p_stato), p_chi, p_nome, coalesce(p_quando, now()))
    on conflict (refund_id) do update set stato = excluded.stato, commissione_resa = excluded.commissione_resa,
      chiesto_da = coalesce(public.dg114_paypal_rimborsi.chiesto_da, excluded.chiesto_da), chiesto_da_nome = coalesce(public.dg114_paypal_rimborsi.chiesto_da_nome, excluded.chiesto_da_nome), updated_at = now()
    returning * into r;
  if r.stato <> 'COMPLETED' or r.pagamento_id is not null then return jsonb_build_object('nuovo', false, 'pagamento_id', r.pagamento_id); end if;
  select * into b from public.prenotazioni where id = o.prenotazione_id for update;
  -- già segnato a mano nel gestionale: si collega, non si conta due volte
  select p.id into pid from public.pagamenti p where p.prenotazione_id = o.prenotazione_id and p.tipo = 'Rimborso' and p.metodo = 'PayPal' and abs(p.importo) = r.importo
    and lower(coalesce(p.stato,'')) !~ 'annull|cancell' and not exists (select 1 from public.dg114_paypal_rimborsi x where x.pagamento_id = p.id) order by p.created_at limit 1;
  if pid is null then
    -- segnato a mano con un'altra cifra o un altro metodo: contarlo ancora vorrebbe dire restituire più di quanto ha pagato
    select coalesce(sum(case when p.tipo = 'Rimborso' then -abs(p.importo) else abs(p.importo) end),0) into netto from public.pagamenti p where p.prenotazione_id = o.prenotazione_id and lower(coalesce(p.stato,'')) !~ 'annull|cancell';
    if netto + 0.005 < r.importo then
      select p.id into pid from public.pagamenti p where p.prenotazione_id = o.prenotazione_id and p.tipo = 'Rimborso' and lower(coalesce(p.stato,'')) !~ 'annull|cancell'
        and not exists (select 1 from public.dg114_paypal_rimborsi x where x.pagamento_id = p.id) order by p.created_at desc limit 1;
      if pid is null then return jsonb_build_object('nuovo', false, 'pagamento_id', null, 'controllare', true); end if;
    end if;
  end if;
  if pid is null then
    dt := (r.quando at time zone 'Europe/Rome')::date; rc := dg_private.next_receipt_number('trip_refund', dt);
    insert into public.pagamenti(cliente_id, viaggio_id, prenotazione_id, cliente, viaggio, persone, ricevuta, receipt_number, importo, totale, acconto, saldo, pagato, tipo, stato, metodo, metodo_pagamento, data_pagamento, note, incassato_da_user_id, incassato_da)
    values (b.cliente_id, o.viaggio_id, b.id, b.cliente, (select coalesce(titolo, destinazione) from public.viaggi where id = o.viaggio_id), coalesce(b.posti,1), rc, rc, -r.importo,
      coalesce(b.totale,0), coalesce(b.acconto,0), coalesce(b.saldo,0), coalesce(b.pagato,0), 'Rimborso', 'Registrato', 'PayPal', 'PayPal', dt,
      'Rimborso PayPal ' || p_refund || case when r.chiesto_da_nome is null then ', fatto su PayPal' else ', chiesto dal gestionale da ' || r.chiesto_da_nome end, null, 'PayPal (online)')
    returning id into pid; nuovo := true;
  end if;
  update public.dg114_paypal_rimborsi set pagamento_id = pid, updated_at = now() where refund_id = p_refund;
  if r.commissione_resa > 0 then
    insert into public.economia_movimenti(tipo, categoria, descrizione, importo, data_movimento, metodo, viaggio_id, origine, riferimento, note)
    values ('Entrata', 'Commissioni PayPal', 'Commissione resa da PayPal, ' || coalesce(b.cliente,'cliente'), r.commissione_resa, (r.quando at time zone 'Europe/Rome')::date, 'PayPal', o.viaggio_id, 'paypal_commissione', p_refund, 'Letta da PayPal')
    on conflict (riferimento) where origine = 'paypal_commissione' do nothing;
  end if;
  return jsonb_build_object('nuovo', nuovo, 'pagamento_id', pid);
end $$;

-- ogni 5 minuti, ma chiama la funzione solo se c'è qualcosa da leggere
create or replace function dg_private.dg114_giro() returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.dg114_paypal_da_leggere()) then
    perform net.http_post(url := 'https://chkuayhbmitdmzmmvona.supabase.co/functions/v1/dg114-paypal-conti', headers := '{"Content-Type":"application/json"}'::jsonb,
      body := jsonb_build_object('action','giro','segreto',(select decrypted_secret from vault.decrypted_secrets where name = 'dg108_cron_token' limit 1)), timeout_milliseconds := 60000);
  end if;
end $$;
revoke all on function public.dg114_paypal_da_leggere(uuid,boolean), public.dg114_paypal_incasso(text,numeric,numeric), public.dg114_paypal_rimborso(text,text,numeric,text,numeric,timestamptz,uuid,text), dg_private.dg114_giro() from public, anon, authenticated;
grant execute on function public.dg114_paypal_da_leggere(uuid,boolean), public.dg114_paypal_incasso(text,numeric,numeric), public.dg114_paypal_rimborso(text,text,numeric,text,numeric,timestamptz,uuid,text) to service_role;

-- eseguito il 28/12/2026 (lettura automatica accesa):
-- select cron.schedule('dg114-paypal-conti', '*/5 * * * *', 'select dg_private.dg114_giro()');
-- per spegnere: select cron.unschedule('dg114-paypal-conti');
