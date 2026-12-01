-- DG101 · Archivio automatico dei viaggi conclusi.
-- Dalla mezzanotte del giorno dopo la partenza (ora italiana), ogni viaggio (ogni bus, anche i BIS)
-- esce da «Viaggi» e dalla Control Room SOLO quando le quote di Nicola su quel bus sono state
-- passate tutte a Raffaele (quota Nicola = 0, come in «Quote per viaggio»).
-- Finché resta una quota di Nicola il viaggio resta visibile.
-- Se un viaggio archiviato da qui torna ad avere una quota di Nicola (es. un saldo arrivato dopo), riappare da solo.
-- Gli archivi fatti a mano non vengono mai toccati.

create table if not exists public.dg101_archivio_auto(
  viaggio_id uuid primary key references public.viaggi(id) on delete cascade,
  archiviato_il timestamptz not null default now()
);
alter table public.dg101_archivio_auto enable row level security;
revoke all on public.dg101_archivio_auto from anon;
grant select on public.dg101_archivio_auto to authenticated;
drop policy if exists dg101_archivio_auto_read on public.dg101_archivio_auto;
create policy dg101_archivio_auto_read on public.dg101_archivio_auto for select to authenticated using (dg_private.has_permission('operazioni','read'));

create or replace function dg_private.dg101_archivia_viaggi_conclusi()
returns jsonb language plpgsql security definer set search_path to ''
as $$
declare
  oggi date:=(now() at time zone 'Europe/Rome')::date;
  nic uuid; g record; v_n int; n_arch int:=0; n_riap int:=0;
begin
  select user_id into nic from public.operatori_gestionale where lower(username)='nicola' limit 1;
  if nic is null then return jsonb_build_object('errore','operatore Nicola non trovato'); end if;
  for g in
    with trips as (
      select v.id from public.viaggi v
      where v.data_partenza<oggi and v.data_partenza>=oggi-180
    ), pays as (
      select p.id, coalesce(p.viaggio_id,b.viaggio_id) viaggio_id, p.incassato_da_user_id uid, p.importo
      from public.pagamenti p left join public.prenotazioni b on b.id=p.prenotazione_id
      where p.importo>0 and p.incassato_da_user_id is not null
        and (coalesce(p.tipo,'')||' '||coalesce(p.stato,'')) !~* 'annull|storn|rimbors|rifiutat|failed'
        and coalesce(p.viaggio_id,b.viaggio_id) in (select id from trips)
    ), mov as (
      select viaggio_id, uid, importo from pays
      union all select pa.viaggio_id, t.da_operatore_user_id, -t.importo
        from public.dg_quote_transfers_v61 t join pays pa on pa.id=t.pagamento_id where t.tipo_origine='viaggio'
      union all select pa.viaggio_id, t.a_operatore_user_id, t.importo
        from public.dg_quote_transfers_v61 t join pays pa on pa.id=t.pagamento_id where t.tipo_origine='viaggio'
    )
    select tr.id, coalesce((select sum(m.importo) from mov m where m.viaggio_id=tr.id and m.uid=nic),0) quota_nicola
    from trips tr
  loop
    if g.quota_nicola<=0.004 then
      with a as (
        update public.viaggi set archiviato_at=now(), archiviato_da=null, pubblicato='NO', bis_auto_hidden=false, updated_at=now()
        where id=g.id and archiviato_at is null
          -- se qualcuno lo ha ripristinato a mano dopo l'archivio automatico, resta visibile
          and not exists(select 1 from public.dg101_archivio_auto x where x.viaggio_id=g.id)
        returning id)
      insert into public.dg101_archivio_auto(viaggio_id) select id from a on conflict (viaggio_id) do nothing;
      get diagnostics v_n=row_count; n_arch:=n_arch+v_n;
    else
      with r as (
        delete from public.dg101_archivio_auto x where x.viaggio_id=g.id returning x.viaggio_id)
      update public.viaggi v set archiviato_at=null, archiviato_da=null, updated_at=now()
      from r where v.id=r.viaggio_id and v.archiviato_at is not null;
      get diagnostics v_n=row_count; n_riap:=n_riap+v_n;
    end if;
  end loop;
  return jsonb_build_object('oggi',oggi,'archiviati',n_arch,'riaperti',n_riap);
end $$;
revoke all on function dg_private.dg101_archivia_viaggi_conclusi() from public, anon, authenticated;

-- Appena si passano le quote, il controllo riparte subito (un errore qui non blocca mai il passaggio delle quote).
create or replace function dg_private.dg101_dopo_passaggio_quote()
returns trigger language plpgsql security definer set search_path to ''
as $$
begin
  begin
    perform dg_private.dg101_archivia_viaggi_conclusi();
  exception when others then
    raise warning 'dg101 archivio automatico: %', sqlerrm;
  end;
  return null;
end $$;
drop trigger if exists dg101_archivio_dopo_quote on public.dg_quote_transfers_v61;
create trigger dg101_archivio_dopo_quote after insert on public.dg_quote_transfers_v61
  for each statement execute function dg_private.dg101_dopo_passaggio_quote();

-- Controllo ogni ora al minuto 5: il primo giro utile dopo la mezzanotte italiana è alle 00:05.
create extension if not exists pg_cron with schema pg_catalog;
select cron.unschedule(jobid) from cron.job where jobname='dg101-archivio-viaggi';
select cron.schedule('dg101-archivio-viaggi','5 * * * *','select dg_private.dg101_archivia_viaggi_conclusi()');
