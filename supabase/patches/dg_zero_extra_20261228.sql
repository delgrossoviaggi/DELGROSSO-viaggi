-- NUOVO GESTIONALE: tabella in più per ciò che oggi non ha un posto (capigruppo, ritorno in un altro giorno, messaggi già mandati, avvisi, traguardo, saldo della banca).
-- NON ESEGUITA. Si esegue a mano, una volta sola, con il sì di Nicola. Aggiunge soltanto: non tocca tabelle, funzioni o dati esistenti.
-- Per tornare indietro: drop function public.dg_zero_salva_v1(jsonb); drop table public.dg_zero_extra;
begin;

create table public.dg_zero_extra (
  chiave text primary key check (chiave ~ '^(imp|[gbp]:[0-9a-f-]{36})$'),
  valore jsonb not null default '{}'::jsonb check (jsonb_typeof(valore) = 'object' and octet_length(valore::text) <= 100000),
  versione integer not null default 1,
  aggiornato_at timestamptz not null default now(),
  aggiornato_da uuid default auth.uid()
);
comment on table public.dg_zero_extra is 'Nuovo gestionale: dettagli senza una colonna propria. Si scrive solo con dg_zero_salva_v1.';
alter table public.dg_zero_extra enable row level security;
revoke all on public.dg_zero_extra from public, anon, authenticated;
grant select on public.dg_zero_extra to authenticated;
create policy dg_zero_extra_read on public.dg_zero_extra for select to authenticated using (dg_private.has_permission('operazioni', 'read'));

-- Scrive tutte le righe o nessuna. Ogni riga porta la versione che chi scrive aveva letto: se nel frattempo è cambiata si ferma.
create function public.dg_zero_salva_v1(p_righe jsonb) returns jsonb language plpgsql security definer set search_path to '' as $$
declare r record; n integer; fatte integer := 0;
begin
  if auth.uid() is null or not dg_private.has_permission('operazioni', 'write') then raise exception 'OPERATORE_NON_AUTORIZZATO' using errcode = '42501'; end if;
  if jsonb_typeof(p_righe) is distinct from 'array' or jsonb_array_length(p_righe) not between 1 and 300 then raise exception 'DATI_NON_VALIDI' using errcode = '22023'; end if;
  for r in select x->>'chiave' as chiave, x->'valore' as valore, coalesce((x->>'versione')::integer, 0) as versione from jsonb_array_elements(p_righe) x order by 1 loop
    if r.versione = 0 then
      insert into public.dg_zero_extra (chiave, valore) values (r.chiave, r.valore) on conflict (chiave) do nothing;
    else
      update public.dg_zero_extra set valore = r.valore, versione = versione + 1, aggiornato_at = now(), aggiornato_da = auth.uid() where chiave = r.chiave and versione = r.versione;
    end if;
    get diagnostics n = row_count;
    if n <> 1 then raise exception 'DATI_CAMBIATI: %', r.chiave; end if;
    fatte := fatte + 1;
  end loop;
  return jsonb_build_object('success', true, 'righe', fatte);
end $$;
revoke all on function public.dg_zero_salva_v1(jsonb) from public, anon;
grant execute on function public.dg_zero_salva_v1(jsonb) to authenticated;

commit;
