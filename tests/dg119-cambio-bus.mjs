/* Cambio bus in un'operazione sola (dg119): o cambia tutto o non cambia niente.
   Usa un PostgreSQL temporaneo su questo computer con dati finti: non si collega mai a Supabase.
   Avvio: node --test tests/dg119-cambio-bus.mjs (serve PostgreSQL installato; altrimenti il test si salta). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync, readdirSync, chownSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const radice = new URL('../', import.meta.url), leggi = f => readFileSync(new URL(f, radice), 'utf8');
const base = '/usr/lib/postgresql', bin = existsSync(base) ? join(base, readdirSync(base).sort((a, b) => b - a)[0], 'bin') : '';
const u = (k, n) => `${k}0000000-0000-0000-0000-${String(n).padStart(12, '0')}`, NIC = u(1, 1), GITA = u(2, 1), ALTRA = u(2, 2), VECCHIO = u(3, 1), NUOVO = u(3, 2), PICCOLO = u(3, 3), [ANNA, BRUNO, CARLA, GUIDA] = [1, 2, 3, 4].map(n => u(4, n));
const posti = (da, a, fermi = []) => JSON.stringify({ rows: [{ cells: Array.from({ length: a - da + 1 }, (_, i) => ({ type: 'seat', id: String(da + i), status: fermi.includes(da + i) ? 'blocked' : 'available' })) }] });
const TABELLE = `
create role anon; create role authenticated; create schema auth; create schema dg_private;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('prova.io', true), '')::uuid $$;
create function dg_private.has_permission(text, text) returns boolean language sql stable as $$ select auth.uid() = '${NIC}' $$;
create function dg_private.is_operator() returns boolean language sql stable as $$ select auth.uid() = '${NIC}' $$;
create table public.flotta(id uuid primary key, titolo text, marca text, modello text, posti integer, attivo boolean default true);
create table public.viaggi(id uuid primary key, titolo text, data_partenza date, autobus_id uuid, autobus text, posti_totali integer default 0, posti_liberi integer default 0, posti_occupati integer default 0, stato text default 'Programmato', pubblicato text default 'NO', sold_out_manual boolean default false, stato_pre_sold_out text, sold_out_at timestamptz, bis_parent_id uuid, updated_at timestamptz default now());
create table public.prenotazioni(id uuid primary key default gen_random_uuid(), viaggio_id uuid references public.viaggi, cliente text, posti integer default 1, totale numeric default 0, pagato numeric default 0, stato text default 'Confermata', posti_selezionati text, riserva_aziendale boolean default false, updated_at timestamptz default now());
create table public.prenotazione_posti(id uuid primary key default gen_random_uuid(), prenotazione_id uuid references public.prenotazioni, viaggio_id uuid, posto text, unique(viaggio_id, posto), unique(prenotazione_id, posto));
create table public.noleggi_bus(id uuid primary key default gen_random_uuid(), flotta_id uuid, stato_noleggio text, acconto numeric, data_partenza date, data_ritorno date);
create table public.dg_blocchi_flotta(id uuid primary key default gen_random_uuid(), flotta_id uuid, data_inizio date, data_fine date);
create table public.dg28_bus_layouts(autobus_id uuid primary key, configurazione jsonb); create table public.dg28_trip_layouts(viaggio_id uuid primary key, autobus_id uuid, configurazione jsonb);
create table public.audit_log_gestionale(id bigint generated always as identity, user_id uuid, azione text, entita text, entita_id uuid, descrizione text, dati jsonb);
`;
const REGOLE = `
create function public.sync_viaggio_prenotazioni(uuid) returns void language sql as $$ select $$;
create trigger t1 before insert or update of posti_selezionati, viaggio_id on public.prenotazioni for each row execute function public.dg28_guard_booking_seats_v1();
create constraint trigger t2 after insert or update of posti_selezionati, stato on public.prenotazioni deferrable initially deferred for each row execute function dg_private.dg94_fill_missing_seat_rows();
create trigger t3 after insert or delete or update on public.prenotazioni for each row execute function public.trg_dg_sync_viaggio_totals();
create trigger t4 before update of autobus_id, data_partenza on public.viaggi for each row when (old.autobus_id is distinct from new.autobus_id or old.data_partenza is distinct from new.data_partenza) execute function public.dg_guard_trip_fleet();
create trigger t5 before insert or update of stato on public.viaggi for each row execute function dg_private.trg_sync_trip_soldout();
insert into public.flotta values ('${VECCHIO}', 'Vecchio Prova', null, null, 6, true), ('${NUOVO}', null, 'Marca', 'Prova', 8, true), ('${PICCOLO}', 'Piccolo Prova', null, null, 4, true);
insert into public.dg28_bus_layouts values ('${VECCHIO}', '${posti(1, 6)}'), ('${NUOVO}', '${posti(3, 10, [10])}');
insert into public.viaggi(id, titolo, data_partenza, autobus_id, autobus, posti_totali) values ('${GITA}', 'Gita di prova', '2027-03-01', '${VECCHIO}', 'Vecchio Prova', 6), ('${ALTRA}', 'Altra gita', '2027-03-02', null, null, 8);
insert into public.prenotazioni(id, viaggio_id, cliente, posti, totale, pagato, posti_selezionati, riserva_aziendale) values ('${ANNA}', '${GITA}', 'Anna Prova', 2, 60, 60, '1, 2', false), ('${BRUNO}', '${GITA}', 'Bruno Prova', 1, 30, 10, '3', false), ('${CARLA}', '${GITA}', 'Carla Prova', 1, 30, 0, '4', false), ('${GUIDA}', '${GITA}', 'DELGROSSO', 1, 0, 0, '5', true);`;
const PRIMA = { [ANNA]: ['1', '2'], [BRUNO]: ['3'], [CARLA]: ['4'], [GUIDA]: ['5'] };

test('cambio bus in un’operazione sola', { skip: !bin && 'PostgreSQL non installato' }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'dg119-')), root = process.getuid?.() === 0, id = x => Number(execFileSync('id', [x, 'postgres']));
  const come = root ? { uid: id('-u'), gid: id('-g') } : {}, dati = join(dir, 'dati'); if (root) chownSync(dir, come.uid, come.gid);
  const env = { PATH: process.env.PATH, LC_ALL: 'C.UTF-8' }, arg = db => ['-h', dir, '-U', 'postgres', '-d', db, '-qAtX', '-v', 'ON_ERROR_STOP=1'];
  const psql = (db, sql) => execFileSync(join(bin, 'psql'), arg(db), { ...come, cwd: dir, input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], env }).trim();
  execFileSync(join(bin, 'initdb'), ['-D', dati, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8'], { ...come, cwd: dir, env, stdio: 'ignore' });
  execFileSync(join(bin, 'pg_ctl'), ['-D', dati, '-w', '-l', join(dir, 'log'), '-o', `-k ${dir} -c listen_addresses=''`, 'start'], { ...come, cwd: dir, stdio: 'ignore' });
  try {
    let k = 0; const io = `select set_config('prova.io', '${NIC}', false) \\g /dev/null\n`;
    const nuovo = (extra = '') => { const db = 'prova' + ++k; psql('postgres', `create database ${db}`); psql(db, io + (k === 1 ? TABELLE : TABELLE.replace(/create role \w+;/g, '')) + leggi('tests/dati/dg119-funzioni-posti.sql') + REGOLE + leggi('supabase/patches/dg119_cambio_bus_unico_20261229.sql') + extra); return Object.assign(sql => psql(db, io + sql), { db }); };
    const chiama = (posti, { bus = NUOVO, era = VECCHIO, prima = PRIMA, gita = GITA } = {}) => `select public.dg_cambia_bus_v1('${gita}', '${bus}', ${era ? `'${era}'` : 'null'}, '${JSON.stringify(prima)}', '${JSON.stringify(posti)}');`;
    const foto = q => q(`select (select json_agg(v order by id) from public.viaggi v)::text || (select json_agg(p order by id) from public.prenotazioni p)::text || (select json_agg(x order by id) from public.prenotazione_posti x)::text || (select count(*) from public.audit_log_gestionale)`);
    const chi = q => JSON.parse(q(`select json_object_agg(prenotazione_id, x) from (select prenotazione_id, json_agg(posto order by posto::int) x from public.prenotazione_posti group by 1) y`)), gita = q => JSON.parse(q(`select row_to_json(v) from public.viaggi v where id = '${GITA}'`));
    const rifiuta = (q, sql, re) => { const era = foto(q); assert.throws(() => q(sql), re); assert.equal(foto(q), era, 'non deve cambiare niente'); };
    const BUONI = { [ANNA]: ['6', '7'], [BRUNO]: ['4'], [CARLA]: ['3'] };

    await t.test('bus e posti cambiano insieme, anche se due si scambiano; soldi uguali', () => {
      const q = nuovo(), soldi = () => q('select json_agg(json_build_array(id, totale, pagato, stato, cliente) order by id) from public.prenotazioni'), era = soldi(); q(chiama(BUONI));
      assert.deepEqual(chi(q), { ...PRIMA, ...BUONI }); const v = gita(q); assert.deepEqual([v.autobus_id, v.autobus, v.posti_totali, v.posti_occupati, v.posti_liberi, v.stato], [NUOVO, 'Marca Prova', 8, 5, 3, 'Programmato']); assert.equal(soldi(), era);
      assert.equal(q(`select string_agg(replace(posti_selezionati, ' ', ''), ';' order by id) from public.prenotazioni where id <> '${ANNA}'`), '4;3;5'); assert.equal(q(`select azione from public.audit_log_gestionale`), 'CAMBIO_BUS');
    });
    await t.test('se si ferma a metà torna tutto come prima', () => {
      /* il guasto arriva dopo che il bus è cambiato e qualcuno è già seduto */
      const q = nuovo(`create function public.guasto() returns trigger language plpgsql as $$ begin if new.posto = '3' and new.prenotazione_id = '${CARLA}' then raise exception 'guasto'; end if; return new; end $$; create trigger guasto before insert on public.prenotazione_posti for each row execute function public.guasto();`); rifiuta(q, chiama(BUONI), /guasto/);
    });
    await t.test('se la linea cade mentre lavora torna tutto come prima', async () => {
      const q = nuovo(), era = foto(q), p = spawn(join(bin, 'psql'), arg(q.db), { ...come, cwd: dir, env, stdio: ['pipe', 'pipe', 'ignore'] }); p.stdin.write(io + 'begin;\n' + chiama(BUONI) + "\nselect 'fatto';\n");
      await new Promise(ok => { let x = ''; p.stdout.on('data', d => { x += d; if (/fatto/.test(x)) ok(); }); }); p.kill('SIGKILL'); await new Promise(ok => p.once('close', ok));
      for (let i = 0; i < 50 && q(`select count(*) from pg_stat_activity where datname = '${q.db}' and pid <> pg_backend_pid()`) !== '0'; i++) await new Promise(ok => setTimeout(ok, 50)); assert.equal(foto(q), era);
    });
    await t.test('chi prenota durante il cambio aspetta, e trova il bus nuovo', async () => {
      const q = nuovo(), apri = () => spawn(join(bin, 'psql'), arg(q.db), { ...come, cwd: dir, env, stdio: ['pipe', 'pipe', 'ignore'] }), a = apri(); let x = '', y = ''; a.stdout.on('data', d => x += d); a.stdin.write(io + 'begin;\n' + chiama(BUONI) + "\nselect 'fatto';\n"); const finche = async f => { for (let i = 0; i < 100 && !f(); i++) await new Promise(ok => setTimeout(ok, 30)); assert.ok(f()); }; await finche(() => /fatto/.test(x));
      /* come dg_save_booking_v13: prima si ferma sul viaggio */
      const b = apri(); b.stdout.on('data', d => y += d); b.stdin.end(`${io}begin; select 'bus ' || autobus_id from public.viaggi where id = '${GITA}' for update; commit;\n`); await finche(() => q(`select count(*) from pg_stat_activity where datname = '${q.db}' and wait_event_type = 'Lock'`) === '1'); assert.equal(y, ''); a.stdin.end('commit;\n'); await finche(() => y.includes(NUOVO));
    });
    await t.test('se nel frattempo qualcosa è cambiato non tocca niente', () => {
      const q = nuovo(); rifiuta(q, chiama(BUONI, { era: PICCOLO }), /DATI_CAMBIATI: bus/); rifiuta(q, chiama(BUONI, { prima: { ...PRIMA, [CARLA]: ['6'] } }), /DATI_CAMBIATI: posti/);
      q(`insert into public.prenotazioni(viaggio_id, cliente, posti_selezionati) values ('${GITA}', 'Arrivata Adesso', '6')`); rifiuta(q, chiama(BUONI), /DATI_CAMBIATI: posti/);
    });
    await t.test('bus piccolo, occupato, fermo, spento o noleggiato: rifiutato', () => {
      const q = nuovo(); rifiuta(q, chiama({}, { bus: PICCOLO }), /BUS_TROPPO_PICCOLO/); rifiuta(q, chiama(BUONI, { bus: u(3, 9) }), /BUS_NON_TROVATO/);
      q(`update public.viaggi set data_partenza = '2027-03-01', autobus_id = '${NUOVO}' where id = '${ALTRA}'`); rifiuta(q, chiama(BUONI), /altro viaggio/); q(`update public.viaggi set autobus_id = null where id = '${ALTRA}'; insert into public.dg_blocchi_flotta(flotta_id, data_inizio, data_fine) values ('${NUOVO}', '2027-02-28', '2027-03-01')`); rifiuta(q, chiama(BUONI), /bloccato/);
      q(`delete from public.dg_blocchi_flotta; insert into public.noleggi_bus(flotta_id, stato_noleggio, acconto, data_partenza) values ('${NUOVO}', 'Confermato', 100, '2027-03-01')`); rifiuta(q, chiama(BUONI), /noleggio/); q(`delete from public.noleggi_bus; update public.flotta set attivo = false where id = '${NUOVO}'`); rifiuta(q, chiama(BUONI), /BUS_NON_TROVATO/);
    });
    await t.test('nessuno perde posti, li raddoppia o finisce su un posto che non c’è', () => {
      const q = nuovo(); rifiuta(q, chiama({ ...BUONI, [ANNA]: ['6'] }), /POSTI_NON_VALIDI/); rifiuta(q, chiama({ ...BUONI, [ANNA]: ['6', '6'] }), /POSTI_NON_VALIDI/); rifiuta(q, chiama({ ...BUONI, [u(4, 9)]: ['8'] }), /POSTI_NON_VALIDI/);
      rifiuta(q, chiama({ ...BUONI, [CARLA]: ['5'] }), /OCCUPATO/); rifiuta(q, chiama({ ...BUONI, [CARLA]: ['10'] }), /BLOCCATO: 10/); /* Anna resterebbe sui posti 1 e 2, che sul bus nuovo non ci sono */ rifiuta(q, chiama({}), /BLOCCATO: [12]/);
    });
    await t.test('una gita piena torna in vendita sul bus più grande', () => {
      const q = nuovo(`insert into public.prenotazioni(id, viaggio_id, cliente, posti_selezionati) values ('${u(4, 5)}', '${GITA}', 'Ultimo Prova', '6');`); assert.equal(gita(q).stato, 'SOLD OUT'); q(chiama({ [ANNA]: ['7', '8'] }, { prima: { ...PRIMA, [u(4, 5)]: ['6'] } })); const v = gita(q); assert.deepEqual([v.stato, v.posti_liberi], ['Programmato', 2]);
    });
    await t.test('da un bus ancora da assegnare; e chi non è operatore non passa', () => {
      const q = nuovo(`insert into public.prenotazioni(id, viaggio_id, cliente, posti_selezionati) values ('${u(4, 6)}', '${ALTRA}', 'Dina Prova', '4');`), altra = { era: null, gita: ALTRA, prima: { [u(4, 6)]: ['4'] } }; q(chiama({}, altra)); assert.equal(q(`select autobus_id from public.viaggi where id = '${ALTRA}'`), NUOVO);
      const s = nuovo(); rifiuta(s, `select set_config('prova.io', '${u(9, 9)}', false);` + chiama(BUONI), /NON_AUTORIZZATO/); assert.equal(s(`select has_function_privilege('anon', 'public.dg_cambia_bus_v1(uuid,uuid,uuid,jsonb,jsonb)', 'execute')`), 'f');
    });
    if (process.env.IMPRONTE) console.log(nuovo()(`select n.nspname || '.' || proname || ' ' || md5(pg_get_functiondef(p.oid)) from pg_proc p join pg_namespace n on n.oid = pronamespace where n.nspname in ('public', 'dg_private') order by 1`));
  } finally { execFileSync(join(bin, 'pg_ctl'), ['-D', dati, '-m', 'immediate', 'stop'], { ...come, cwd: dir, stdio: 'ignore' }); rmSync(dir, { recursive: true, force: true }); }
});
