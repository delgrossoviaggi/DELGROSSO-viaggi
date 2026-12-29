/* Bus esterno in un'operazione sola (dg120): il cambio con i posti e il secondo bus.
   Usa un PostgreSQL temporaneo su questo computer con dati finti: non si collega mai a Supabase.
   Avvio: node --test tests/dg120-bus-esterno.mjs (serve PostgreSQL installato; altrimenti il test si salta). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync, readdirSync, chownSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const radice = new URL('../', import.meta.url), leggi = f => readFileSync(new URL(f, radice), 'utf8');
const base = '/usr/lib/postgresql', bin = existsSync(base) ? join(base, readdirSync(base).sort((a, b) => b - a)[0], 'bin') : '';
const u = (k, n) => `${k}0000000-0000-0000-0000-${String(n).padStart(12, '0')}`, NIC = u(1, 1), GITA = u(2, 1), ALTRA = u(2, 2), VECCHIO = u(3, 1), NUOVO = u(3, 2), [ANNA, BRUNO, CARLA, GUIDA] = [1, 2, 3, 4].map(n => u(4, n));
const posti = (da, a, fermi = []) => JSON.stringify({ rows: [{ cells: Array.from({ length: a - da + 1 }, (_, i) => ({ type: 'seat', id: String(da + i), status: fermi.includes(da + i) ? 'blocked' : 'available' })) }] });
const TABELLE = `
create role anon; create role authenticated; create schema auth; create schema dg_private;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('prova.io', true), '')::uuid $$;
create function dg_private.has_permission(text, text) returns boolean language sql stable as $$ select auth.uid() = '${NIC}' $$;
create function dg_private.is_operator() returns boolean language sql stable as $$ select auth.uid() = '${NIC}' $$;
create table public.flotta(id uuid primary key, titolo text, marca text, modello text, posti integer, attivo boolean default true);
create table public.viaggi(id uuid primary key, titolo text, data_partenza date, autobus_id uuid, autobus text, posti_totali integer default 0, posti_liberi integer default 0, posti_occupati integer default 0, stato text default 'Programmato', pubblicato text default 'NO', sold_out_manual boolean default false, stato_pre_sold_out text, sold_out_at timestamptz, bis_parent_id uuid, bis_numero integer, bis_auto_hidden boolean default false, online_hidden_at timestamptz, destinazione text, luogo_partenza text, ora_partenza time, prezzo numeric default 0, descrizione text, locandina text, immagine text, id_viaggio text, costo_totale numeric default 0, minimo_partecipanti integer default 40, created_at timestamptz default now(), updated_at timestamptz default now());
create table public.prenotazioni(id uuid primary key default gen_random_uuid(), viaggio_id uuid references public.viaggi, cliente text, posti integer default 1, totale numeric default 0, pagato numeric default 0, stato text default 'Confermata', posti_selezionati text, riserva_aziendale boolean default false, updated_at timestamptz default now());
create table public.prenotazione_posti(id uuid primary key default gen_random_uuid(), prenotazione_id uuid references public.prenotazioni, viaggio_id uuid, posto text, unique(viaggio_id, posto), unique(prenotazione_id, posto));
create table public.noleggi_bus(id uuid primary key default gen_random_uuid(), flotta_id uuid, stato_noleggio text, acconto numeric, data_partenza date, data_ritorno date);
create table public.dg_blocchi_flotta(id uuid primary key default gen_random_uuid(), flotta_id uuid, data_inizio date, data_fine date);
create table public.dg28_bus_layouts(autobus_id uuid primary key, configurazione jsonb); create table public.dg28_trip_layouts(viaggio_id uuid primary key, autobus_id uuid, configurazione jsonb);
create table public.viaggi_fermate(id uuid primary key default gen_random_uuid(), viaggio_id uuid references public.viaggi, nome text, orario time, punto_incontro text, ordine integer, attiva boolean default true, sul_sito boolean default true, prezzo numeric);
create table public.dg3_autobus_esterni_viaggio(viaggio_id uuid primary key references public.viaggi, posti_totali integer not null check (posti_totali between 1 and 100), tipo_servizio text not null default 'Autobus collega', disposizione_verificata boolean not null default false, attivo boolean not null default true, note text, versione integer not null default 1 check (versione > 0), creato_il timestamptz not null default now(), creato_da uuid default auth.uid(), layout_id uuid, configurazione jsonb check (configurazione is null or jsonb_typeof(configurazione) = 'object'));
create table public.audit_log_gestionale(id bigint generated always as identity, user_id uuid, azione text, entita text, entita_id uuid, descrizione text, dati jsonb);
`;
const REGOLE = `
create function public.sync_viaggio_prenotazioni(uuid) returns void language sql as $$ select $$;
create trigger t1 before insert or update of posti_selezionati, viaggio_id on public.prenotazioni for each row execute function public.dg28_guard_booking_seats_v1();
create constraint trigger t2 after insert or update of posti_selezionati, stato on public.prenotazioni deferrable initially deferred for each row execute function dg_private.dg94_fill_missing_seat_rows();
create trigger t3 after insert or delete or update on public.prenotazioni for each row execute function public.trg_dg_sync_viaggio_totals();
create trigger t4 before update of autobus_id, data_partenza on public.viaggi for each row when (old.autobus_id is distinct from new.autobus_id or old.data_partenza is distinct from new.data_partenza) execute function public.dg_guard_trip_fleet();
create trigger t5 before insert or update of stato on public.viaggi for each row execute function dg_private.trg_sync_trip_soldout();
create function dg_private.trg_manage_bis_public_visibility() returns trigger language plpgsql as $$ declare r uuid := coalesce(new.bis_parent_id, new.id); altro boolean; begin
  select exists(select 1 from public.viaggi x where (x.id = r or x.bis_parent_id = r) and x.id <> new.id and coalesce(x.posti_liberi,0) > 0 and x.autobus_id is not null and coalesce(x.stato,'') !~* 'annull|cancel') into altro;
  if coalesce(new.posti_liberi,0) <= 0 and altro and upper(coalesce(new.pubblicato,'NO')) = 'SI' then update public.viaggi set pubblicato = 'NO', online_hidden_at = now(), bis_auto_hidden = true where id = new.id;
  elsif coalesce(new.posti_liberi,0) > 0 and coalesce(new.bis_auto_hidden,false) and new.autobus_id is not null then update public.viaggi set pubblicato = 'SI', online_hidden_at = null, bis_auto_hidden = false where id = new.id; end if; return new; end $$;
create trigger t6 after update of posti_liberi, posti_occupati on public.viaggi for each row when (old.posti_liberi is distinct from new.posti_liberi or old.posti_occupati is distinct from new.posti_occupati) execute function dg_private.trg_manage_bis_public_visibility();
insert into public.flotta values ('${VECCHIO}', 'Vecchio Prova', null, null, 6, true), ('${NUOVO}', null, 'Marca', 'Prova', 8, true);
insert into public.dg28_bus_layouts values ('${VECCHIO}', '${posti(1, 6)}'), ('${NUOVO}', '${posti(3, 10, [10])}');
insert into public.viaggi(id, titolo, data_partenza, autobus_id, autobus, posti_totali) values ('${GITA}', 'Gita di prova', '2027-03-01', '${VECCHIO}', 'Vecchio Prova', 6), ('${ALTRA}', 'Altra gita', '2027-03-02', null, null, 8);
insert into public.prenotazioni(id, viaggio_id, cliente, posti, totale, pagato, posti_selezionati, riserva_aziendale) values ('${ANNA}', '${GITA}', 'Anna Prova', 2, 60, 60, '1, 2', false), ('${BRUNO}', '${GITA}', 'Bruno Prova', 1, 30, 10, '3', false), ('${CARLA}', '${GITA}', 'Carla Prova', 1, 30, 0, '4', false), ('${GUIDA}', '${GITA}', 'DELGROSSO', 1, 0, 0, '5', true);`;
const PRIMA = { [ANNA]: ['1', '2'], [BRUNO]: ['3'], [CARLA]: ['4'], [GUIDA]: ['5'] };

test('bus esterno in un’operazione sola', { skip: !bin && 'PostgreSQL non installato' }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'dg120-')), root = process.getuid?.() === 0, id = x => Number(execFileSync('id', [x, 'postgres']));
  const come = root ? { uid: id('-u'), gid: id('-g') } : {}, dati = join(dir, 'dati'); if (root) chownSync(dir, come.uid, come.gid);
  const env = { PATH: process.env.PATH, LC_ALL: 'C.UTF-8' }, arg = db => ['-h', dir, '-U', 'postgres', '-d', db, '-qAtX', '-v', 'ON_ERROR_STOP=1'];
  const psql = (db, sql) => execFileSync(join(bin, 'psql'), arg(db), { ...come, cwd: dir, input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], env }).trim();
  execFileSync(join(bin, 'initdb'), ['-D', dati, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8'], { ...come, cwd: dir, env, stdio: 'ignore' });
  execFileSync(join(bin, 'pg_ctl'), ['-D', dati, '-w', '-l', join(dir, 'log'), '-o', `-k ${dir} -c listen_addresses=''`, 'start'], { ...come, cwd: dir, stdio: 'ignore' });
  try {
    let k = 0; const io = `select set_config('prova.io', '${NIC}', false) \\g /dev/null\n`;
    const nuovo = (extra = '') => { const db = 'prova' + ++k; psql('postgres', `create database ${db}`); psql(db, io + (k === 1 ? TABELLE : TABELLE.replace(/create role \w+;/g, '')) + leggi('tests/dati/dg119-funzioni-posti.sql') + REGOLE + leggi('supabase/patches/dg119_cambio_bus_unico_20261229.sql') + leggi('supabase/patches/dg120_bus_esterno_20261229.sql') + extra); return Object.assign(sql => psql(db, io + sql), { db }); };
    const foto = q => q(`select (select json_agg(v order by id) from public.viaggi v)::text || (select json_agg(p order by id) from public.prenotazioni p)::text || (select json_agg(x order by id) from public.prenotazione_posti x)::text || coalesce((select json_agg(e order by viaggio_id) from public.dg3_autobus_esterni_viaggio e)::text, '') || (select count(*) from public.viaggi_fermate) || (select count(*) from public.audit_log_gestionale)`);
    const chi = q => JSON.parse(q(`select json_object_agg(prenotazione_id, x) from (select prenotazione_id, json_agg(posto order by posto::int) x from public.prenotazione_posti group by 1) y`)), gita = q => JSON.parse(q(`select row_to_json(v) from public.viaggi v where id = '${GITA}'`));
    const rifiuta = (q, sql, re) => { const era = foto(q); assert.throws(() => q(sql), re); assert.equal(foto(q), era, 'non deve cambiare niente'); };
    const pianta = (n, o = {}) => ({ name: 'Autolinee Prova', rows: JSON.parse(posti(1, n)).rows, ...o }), J = x => `'${JSON.stringify(x)}'`;
    const cambia = (mossi, { era = VECCHIO, prima = PRIMA, gita = GITA, conf = pianta(8) } = {}) => `select public.dg_bus_esterno_v1('${gita}', ${era ? `'${era}'` : 'null'}, ${J(prima)}, ${J(mossi)}, ${J(conf)});`;
    const bis = ({ id = u(2, 9), gita = GITA, conf = pianta(8), sito = true } = {}) => `select public.dg_bis_esterno_v1('${gita}', '${id}', ${J(conf)}, ${sito});`, viaggio = (q, id) => JSON.parse(q(`select row_to_json(v) from public.viaggi v where id = '${id}'`)), est = (q, id = GITA) => JSON.parse(q(`select row_to_json(v) from public.dg3_autobus_esterni_viaggio v where viaggio_id = '${id}'`));
    const BUONI = { [ANNA]: ['6', '7'], [BRUNO]: ['4'], [CARLA]: ['3'] };

    await t.test('si passa sul bus esterno con i posti, i soldi non cambiano, e si può tornare indietro', () => {
      const q = nuovo(), soldi = () => q('select json_agg(json_build_array(id, totale, pagato, stato, cliente) order by id) from public.prenotazioni'), era = soldi(); q(cambia(BUONI)); const v = gita(q), e = est(q);
      assert.deepEqual(chi(q), { ...PRIMA, ...BUONI }); assert.equal(soldi(), era); assert.deepEqual([v.autobus_id, v.autobus, v.posti_totali, v.posti_occupati, v.posti_liberi, v.stato], [null, null, 8, 5, 3, 'Programmato']); assert.deepEqual([e.posti_totali, e.attivo, e.versione, e.configurazione.name, e.creato_da], [8, true, 1, 'Autolinee Prova', NIC]);
      q(cambia({}, { era: null, prima: { ...PRIMA, ...BUONI }, conf: pianta(7) })); assert.deepEqual([gita(q).posti_totali, est(q).versione, est(q).posti_totali], [7, 2, 7]);
      q(`select public.dg_cambia_bus_v1('${GITA}', '${NUOVO}', null, ${J({ ...PRIMA, ...BUONI })}, '{}');`); assert.deepEqual([gita(q).autobus_id, gita(q).posti_totali], [NUOVO, 8]); assert.equal(q(`select string_agg(azione, ',' order by id) from public.audit_log_gestionale`), 'CAMBIO_BUS_ESTERNO,CAMBIO_BUS_ESTERNO,CAMBIO_BUS');
    });
    await t.test('se si ferma a metà torna tutto come prima', () => {
      const guasto = `create function public.guasto() returns trigger language plpgsql as $$ begin raise exception 'guasto'; end $$; `; rifiuta(nuovo(guasto + `create trigger guasto before insert on public.prenotazione_posti for each row when (new.posto = '3') execute function public.guasto();`), cambia(BUONI), /guasto/);
      rifiuta(nuovo(guasto + 'create trigger guasto before insert on public.audit_log_gestionale for each row execute function public.guasto();'), bis(), /guasto/);
    });
    await t.test('dati cambiati, bus piccolo, posti persi o doppi: non tocca niente', () => {
      const q = nuovo(); rifiuta(q, cambia(BUONI, { era: NUOVO }), /DATI_CAMBIATI: bus/); rifiuta(q, cambia(BUONI, { prima: { ...PRIMA, [CARLA]: ['6'] } }), /DATI_CAMBIATI: posti/); rifiuta(q, cambia({}, { conf: pianta(4) }), /BUS_TROPPO_PICCOLO/);
      rifiuta(q, cambia({ [ANNA]: ['6'] }), /POSTI_NON_VALIDI/); rifiuta(q, cambia({ [ANNA]: ['6', '6'] }), /POSTI_NON_VALIDI/); rifiuta(q, cambia({ [ANNA]: ['3', '6'] }), /OCCUPATO/); rifiuta(q, cambia({ [ANNA]: ['6', '9'] }), /NON_PRENOTABILE/);
      q(`update public.viaggi set stato = 'Annullato' where id = '${GITA}'`); rifiuta(q, cambia(BUONI), /ANNULLATO/); rifiuta(q, bis(), /ANNULLATO/);
    });
    await t.test('una piantina sbagliata non passa', () => {
      const q = nuovo(), posto = o => ({ type: 'seat', id: '1', status: 'available', ...o }), righe = (...c) => ({ name: 'Prova', rows: [{ cells: c }] });
      for (const conf of [[], {}, pianta(8, { name: '' }), pianta(8, { rows: 'x' }), pianta(101), righe(), righe(posto(), posto()), righe(posto(), posto({ id: '3' })), righe(posto({ id: 'A' })), righe(posto({ id: null })), righe(posto(), posto({ id: '2', status: 'blocked' }))]) { rifiuta(q, cambia(BUONI, { conf }), /PIANTINA_NON_VALIDA/); rifiuta(q, bis({ conf }), /PIANTINA_NON_VALIDA/); }
    });
    await t.test('secondo bus: copia la gita, resta separato, e la richiesta doppia non ne apre due', () => {
      const q = nuovo(`update public.viaggi set titolo = 'Gita di prova — BIS · BUS 9', prezzo = 30, destinazione = 'Prova', pubblicato = 'SI', minimo_partecipanti = 35 where id = '${GITA}'; insert into public.viaggi_fermate(viaggio_id, nome, orario, punto_incontro, ordine, sul_sito, prezzo) values ('${GITA}', 'San Severo', '05:30', 'Stazione', 1, true, null), ('${GITA}', 'Foggia', '06:00', null, 2, false, 25);`), prima = JSON.stringify(gita(q)); q(bis()); const n = viaggio(q, u(2, 9));
      assert.deepEqual([n.titolo, n.bis_parent_id, n.bis_numero, n.autobus_id, n.posti_totali, n.posti_liberi, n.posti_occupati, n.prezzo, n.pubblicato, n.stato, n.minimo_partecipanti, n.data_partenza], ['Gita di prova — BIS · BUS 2', GITA, 2, null, 8, 8, 0, 30, 'SI', 'Programmato', 35, '2027-03-01']);
      assert.equal(q(`select string_agg(concat_ws('/', nome, orario, punto_incontro, sul_sito, prezzo), ';' order by ordine) from public.viaggi_fermate where viaggio_id = '${n.id}'`), 'San Severo/05:30:00/Stazione/t;Foggia/06:00:00/f/25'); assert.equal(JSON.stringify(gita(q)), prima); assert.equal(est(q, n.id).posti_totali, 8);
      const era = foto(q); assert.match(q(bis()), /ripetuta/); assert.equal(foto(q), era); rifiuta(q, bis({ id: ALTRA }), /DATI_NON_VALIDI/); q(bis({ id: u(2, 8), gita: u(2, 9), sito: false })); const z = viaggio(q, u(2, 8)); assert.deepEqual([z.bis_parent_id, z.bis_numero, z.pubblicato], [GITA, 3, 'NO']);
    });
    await t.test('primo bus pieno: sul sito resta quello con posto, e torna se passa su un bus esterno più grande', () => {
      const q = nuovo(`update public.viaggi set pubblicato = 'SI', luogo_partenza = 'San Severo| Foggia |' where id = '${GITA}'; insert into public.prenotazioni(id, viaggio_id, cliente, posti_selezionati) values ('${u(4, 5)}', '${GITA}', 'Ultimo Prova', '6');`); q(bis()); let v = gita(q); assert.deepEqual([v.stato, v.pubblicato, v.bis_auto_hidden, viaggio(q, u(2, 9)).pubblicato], ['SOLD OUT', 'NO', true, 'SI']);
      assert.equal(q(`select string_agg(nome, ';' order by ordine) from public.viaggi_fermate where viaggio_id = '${u(2, 9)}'`), 'San Severo;Foggia'); q(cambia({}, { prima: { ...PRIMA, [u(4, 5)]: ['6'] } })); v = gita(q); assert.deepEqual([v.stato, v.pubblicato, v.bis_auto_hidden, v.posti_liberi], ['Programmato', 'SI', false, 2]);
    });
    await t.test('una gita tolta dal sito a mano non ci torna; chi non è operatore non passa', () => {
      const q = nuovo(); q(cambia(BUONI)); assert.equal(gita(q).pubblicato, 'NO'); const s = nuovo(); for (const x of [cambia(BUONI), bis()]) rifiuta(s, `select set_config('prova.io', '${u(9, 9)}', false);` + x, /NON_AUTORIZZATO/);
      for (const f of ['public.dg_bus_esterno_v1(uuid,uuid,jsonb,jsonb,jsonb)', 'public.dg_bis_esterno_v1(uuid,uuid,jsonb,boolean)', 'dg_private.dg120_conta_posti(jsonb)']) assert.equal(s(`select has_function_privilege('anon', '${f}', 'execute')::text || has_function_privilege('authenticated', '${f}', 'execute')`), 'falsetrue');
    });
  } finally { execFileSync(join(bin, 'pg_ctl'), ['-D', dati, '-m', 'immediate', 'stop'], { ...come, cwd: dir, stdio: 'ignore' }); rmSync(dir, { recursive: true, force: true }); }
});
