-- DG102 · Nuovi tipi di messaggi WhatsApp aperti dal gestionale (solo registro, nessun invio automatico):
-- promemoria del giorno prima, «siamo in arrivo» alla fermata, sollecito di acconto/saldo. (Già applicato.)
alter table public.dg_whatsapp_invii drop constraint if exists dg_whatsapp_invii_tipo_check;
alter table public.dg_whatsapp_invii add constraint dg_whatsapp_invii_tipo_check
  check (tipo in ('gita','consenso','promemoria','arrivo','sollecito'));
alter table public.dg_whatsapp_invii add column if not exists prenotazione_id uuid references public.prenotazioni(id) on delete set null;
create index if not exists dg_whatsapp_invii_pren_idx on public.dg_whatsapp_invii(prenotazione_id);

create or replace function public.dg_whatsapp_registra_messaggio(p_telefono text, p_tipo text, p_viaggio_id uuid, p_prenotazione_id uuid)
returns jsonb language plpgsql security invoker set search_path to ''
as $$
declare k text:=dg_private.dg_tel_chiave(p_telefono); v_id uuid;
begin
  if k is null then raise exception 'TELEFONO_NON_VALIDO'; end if;
  insert into public.dg_whatsapp_invii(chiave,tipo,viaggio_id,prenotazione_id) values (k,p_tipo,p_viaggio_id,p_prenotazione_id) returning id into v_id;
  return jsonb_build_object('id',v_id);
end $$;
revoke all on function public.dg_whatsapp_registra_messaggio(text,text,uuid,uuid) from public, anon;
grant execute on function public.dg_whatsapp_registra_messaggio(text,text,uuid,uuid) to authenticated;
