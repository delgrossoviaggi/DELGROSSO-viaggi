-- DG103 (03/12/2026): appello al rientro nel nuovo gestionale.
-- Una riga = la prenotazione è risalita sul bus per il ritorno. Togliere la spunta = cancellare la riga.
create table if not exists public.dg_rientro_appello (
  prenotazione_id uuid primary key references public.prenotazioni(id) on delete cascade,
  viaggio_id uuid not null references public.viaggi(id) on delete cascade,
  risalito_at timestamptz not null default now(),
  operatore text,
  operatore_user_id uuid default auth.uid()
);
comment on table public.dg_rientro_appello is 'Appello al rientro: una riga = la prenotazione è risalita sul bus per il ritorno.';
create index if not exists dg_rientro_appello_viaggio_idx on public.dg_rientro_appello(viaggio_id);
alter table public.dg_rientro_appello enable row level security;
revoke all on public.dg_rientro_appello from anon;
grant select, insert, delete on public.dg_rientro_appello to authenticated;
drop policy if exists dg103_rientro_read on public.dg_rientro_appello;
drop policy if exists dg103_rientro_insert on public.dg_rientro_appello;
drop policy if exists dg103_rientro_delete on public.dg_rientro_appello;
create policy dg103_rientro_read on public.dg_rientro_appello for select to authenticated using (dg_private.has_permission('operazioni','read'));
create policy dg103_rientro_insert on public.dg_rientro_appello for insert to authenticated with check (dg_private.has_permission('operazioni','write'));
create policy dg103_rientro_delete on public.dg_rientro_appello for delete to authenticated using (dg_private.has_permission('operazioni','write'));
