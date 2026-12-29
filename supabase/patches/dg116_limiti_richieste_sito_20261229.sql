-- DG116, 29/12/2026 — Limiti contro prenotazioni e preventivi falsi inviati dal sito.
-- NON ATTIVA, DA NON ESEGUIRE: il 29/12/2026 Nicola ha scritto che sul sito non vuole limiti. Serve una sua nuova richiesta esplicita.
-- Varrebbe solo per le richieste senza accesso (ruolo anon):
-- le prenotazioni inserite dagli operatori nel gestionale non hanno nessun limite.
-- Soglie scelte sui dati veri: finora al massimo 2 prenotazioni dal sito in un'ora e 1 da pagare per numero.
-- Per spegnere: drop trigger dg116_limiti_sito on public.prenotazioni; drop trigger dg116_limiti_sito on public.preventivi;
begin;
set local lock_timeout='3s';

create or replace function dg_private.dg116_limiti_sito() returns trigger
language plpgsql security definer set search_path to '' as $f$
declare k text; n integer;
begin
  if coalesce(current_setting('role',true),'')<>'anon' then return new; end if;
  k:=right(regexp_replace(coalesce(new.telefono,''),'\D','','g'),9);
  if length(regexp_replace(coalesce(new.telefono,''),'\D','','g')) not between 8 and 15 then
    raise exception 'scrivi un numero di telefono valido.';
  end if;
  if length(coalesce(new.email,''))>160 or length(coalesce(new.telefono,''))>40 then
    raise exception 'uno dei dati inseriti è troppo lungo.';
  end if;
  -- una richiesta alla volta: senza questo blocco più invii insieme passerebbero il conteggio
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('dg116:'||tg_table_name));

  if tg_table_name='prenotazioni' then
    if length(coalesce(new.cliente,''))>160 or length(coalesce(new.note,''))>2000 or length(coalesce(new.fermata_partenza,''))>200 then
      raise exception 'uno dei dati inseriti è troppo lungo.';
    end if;
    select count(*) into n from public.prenotazioni p
     where p.request_id is not null and p.created_at>now()-interval '24 hours'
       and coalesce(p.pagato,0)=0 and coalesce(p.stato,'') !~* '^(annull|cancel)'
       and right(regexp_replace(coalesce(p.telefono,''),'\D','','g'),9)=k;
    if n>=3 then raise exception 'hai già 3 prenotazioni da pagare con questo numero: completa quelle, oppure scrivici su WhatsApp.'; end if;
    select count(*) into n from public.prenotazioni p
     where p.request_id is not null and p.created_at>now()-interval '1 hour';
    if n>=20 then raise exception 'troppe richieste in questo momento: riprova più tardi o scrivici su WhatsApp.'; end if;
  else
    if length(coalesce(new.nome,''))>100 or length(coalesce(new.cognome,''))>100 or length(coalesce(new.destinazione,''))>300
       or length(coalesce(new.partenza,''))>300 or length(coalesce(new.messaggio,''))>3000 then
      raise exception 'uno dei dati inseriti è troppo lungo.';
    end if;
    select count(*) into n from public.preventivi p
     where p.origine='sito' and p.created_at>now()-interval '24 hours'
       and right(regexp_replace(coalesce(p.telefono,''),'\D','','g'),9)=k;
    if n>=5 then raise exception 'abbiamo già ricevuto le tue richieste: ti ricontattiamo noi.'; end if;
    select count(*) into n from public.preventivi p where p.origine='sito' and p.created_at>now()-interval '1 hour';
    if n>=15 then raise exception 'troppe richieste in questo momento: riprova più tardi o scrivici su WhatsApp.'; end if;
  end if;
  return new;
end $f$;
revoke all on function dg_private.dg116_limiti_sito() from public,anon,authenticated;

drop trigger if exists dg116_limiti_sito on public.prenotazioni;
create trigger dg116_limiti_sito before insert on public.prenotazioni for each row execute function dg_private.dg116_limiti_sito();
drop trigger if exists dg116_limiti_sito on public.preventivi;
create trigger dg116_limiti_sito before insert on public.preventivi for each row execute function dg_private.dg116_limiti_sito();
commit;
