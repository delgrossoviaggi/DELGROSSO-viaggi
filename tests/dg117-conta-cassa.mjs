/* Conta di cassa rifatta nello stesso giorno: l'errore di oggi e la correzione dg117.
   Usa un PostgreSQL temporaneo su questo computer con dati finti: non si collega mai a Supabase.
   Avvio: node --test tests/dg117-conta-cassa.mjs (serve PostgreSQL installato; altrimenti il test si salta). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync, readdirSync, chownSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const radice = new URL('../', import.meta.url), leggi = f => readFileSync(new URL(f, radice), 'utf8');
const base = '/usr/lib/postgresql', bin = existsSync(base) ? join(base, readdirSync(base).sort((a, b) => b - a)[0], 'bin') : '';
const patch = leggi('supabase/patches/dg117_conta_cassa_rifatta_20261229.sql');
const NIC = '00000000-0000-0000-0000-000000000001', RAF = '00000000-0000-0000-0000-000000000002';
const TABELLE = `
create role anon; create role authenticated; create schema auth; create schema dg_private;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('prova.io', true), '')::uuid $$;
create function dg_private.has_permission(text, text) returns boolean language sql stable as $$ select true $$;
create table public.operatori_gestionale(user_id uuid primary key, nome text, username text, attivo boolean default true);
create table public.cassa_chiusure(id uuid primary key default gen_random_uuid(), data_chiusura date not null default current_date, operatore_user_id uuid not null, operatore text not null, saldo_teorico numeric not null default 0, contanti_contati numeric not null default 0, differenza numeric generated always as (round(contanti_contati - saldo_teorico, 2)) stored, note text, created_by uuid default auth.uid(), created_at timestamptz not null default now(), updated_at timestamptz not null default now(), unique(data_chiusura, operatore_user_id));
create table public.pagamenti(id uuid primary key default gen_random_uuid(), importo numeric not null, tipo text default 'Acconto', stato text default 'Registrato', metodo text, metodo_pagamento text, incassato_da_user_id uuid, created_at timestamptz not null default now());
create table public.noleggi_bus_pagamenti(id uuid primary key default gen_random_uuid(), importo numeric not null, tipo text default 'Acconto', metodo text, incassato_da_user_id uuid, created_at timestamptz not null default now());
create table public.economia_movimenti(id uuid primary key default gen_random_uuid(), tipo text not null, importo numeric not null, metodo text, origine text default 'manuale', pagamento_id uuid, noleggio_pagamento_id uuid, operatore_user_id uuid, created_at timestamptz not null default now());
create table public.cassa_trasferimenti(id uuid primary key default gen_random_uuid(), da_operatore_user_id uuid, a_operatore_user_id uuid, importo numeric, stato text default 'Confermato', data_trasferimento date default current_date, note text, created_by uuid, created_at timestamptz not null default now());
create table public.audit_log_gestionale(id bigint generated always as identity, user_id uuid, azione text, entita text, entita_id uuid, descrizione text, dati jsonb, created_at timestamptz default now());
create view public.dg_cassa_operatori as select user_id, 0::numeric contanti_netto from public.operatori_gestionale;
insert into public.operatori_gestionale values ('${NIC}', 'Nicola Prova', 'nicola'), ('${RAF}', 'Raffaele Prova', 'raffaele');`;

test('conta di cassa rifatta nello stesso giorno', { skip: !bin && 'PostgreSQL non installato' }, async t => {
  const dir = mkdtempSync(join(tmpdir(), 'dg117-')), root = process.getuid?.() === 0;
  const uid = root ? Number(execFileSync('id', ['-u', 'postgres'])) : 0;
  if (root) chownSync(dir, uid, Number(execFileSync('id', ['-g', 'postgres'])));
  const come = root ? { uid, gid: Number(execFileSync('id', ['-g', 'postgres'])) } : {}, dati = join(dir, 'dati');
  const pg = (cmd, args, input) => execFileSync(join(bin, cmd), args, { ...come, cwd: dir, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], env: { PATH: process.env.PATH, LC_ALL: 'C.UTF-8' } });
  const psql = (db, sql) => pg('psql', ['-h', dir, '-U', 'postgres', '-d', db, '-qAtX', '-v', 'ON_ERROR_STOP=1'], sql).trim();
  pg('initdb', ['-D', dati, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8']);
  execFileSync(join(bin, 'pg_ctl'), ['-D', dati, '-w', '-l', join(dir, 'log'), '-o', `-k ${dir} -c listen_addresses=''`, 'start'], { ...come, cwd: dir, stdio: 'ignore' });
  try {
    let k = 0;
    const nuovo = corretta => {
      const db = 'prova' + ++k; psql('postgres', `create database ${db}`);
      // i ruoli valgono per tutto il server: si creano una volta sola
      psql(db, (k === 1 ? TABELLE : TABELLE.replace(/create role \w+;/g, '')) + leggi('tests/dati/dg117-funzioni-cassa.sql') + leggi('supabase/patches/cassa_per_conto_di_20261221.sql') + (corretta ? patch : ''));
      return sql => psql(db, `select set_config('prova.io', '${NIC}', false) \\g /dev/null\n${sql}`);
    };
    const incassa = (q, chi, euro) => q(`insert into public.pagamenti(importo, metodo, incassato_da_user_id) values (${euro}, 'Contanti', '${chi}')`);
    const conta = { v2: (q, euro) => q(`select public.dg_close_cash_day_v2(${euro})->>'differenza'`), per: (q, euro) => q(`select public.dg_close_cash_day_for('${RAF}', ${euro})->>'differenza'`), vecchia: (q, euro) => q(`select public.dg_close_cash_day(${euro})->>'contato'`) };
    const saldo = { v2: q => Number(q(`select public.dg_cash_preview_v2()->>'saldo_teorico'`)), per: q => Number(q(`select public.dg_cash_preview_for('${RAF}')->>'saldo_teorico'`)) };
    // «passa la notte»: tutto quello che è stato registrato diventa di ieri
    const notte = q => q(['pagamenti', 'economia_movimenti', 'cassa_trasferimenti', 'noleggi_bus_pagamenti'].map(x => `update public.${x} set created_at = created_at - interval '1 day';`).join('') + `update public.cassa_chiusure set data_chiusura = data_chiusura - 1, created_at = created_at - interval '1 day', updated_at = updated_at - interval '1 day';`);
    // 100 € incassati, prima conta; altri 50 €, seconda conta; il giorno dopo in cassa ci sono 150 €
    const giornata = (q, f) => { const chi = f === 'per' ? RAF : NIC; incassa(q, chi, 100); conta[f](q, 100); incassa(q, chi, 50); conta[f](q, 150); notte(q); return saldo[f === 'per' ? 'per' : 'v2'](q); };

    for (const f of ['v2', 'per', 'vecchia']) {
      await t.test(`${f}: oggi i 50 € fra le due conte si contano due volte`, () => assert.equal(giornata(nuovo(false), f), 200));
      await t.test(`${f}: con la correzione restano 150 €`, () => assert.equal(giornata(nuovo(true), f), 150));
    }
    await t.test('una conta sola: niente cambia, e l’incasso dopo la conta si conta una volta', () => {
      for (const c of [false, true]) { const q = nuovo(c); incassa(q, NIC, 100); conta.v2(q, 100); incassa(q, NIC, 50); notte(q); assert.equal(saldo.v2(q), 150); incassa(q, NIC, 30); assert.equal(saldo.v2(q), 180); }
    });
    await t.test('spese e consegne fra le due conte: anche queste una volta sola', () => {
      const q = nuovo(true); incassa(q, NIC, 100); conta.v2(q, 100);
      q(`insert into public.economia_movimenti(tipo, importo, metodo, operatore_user_id) values ('Uscita', 20, 'Contanti', '${NIC}'); insert into public.cassa_trasferimenti(da_operatore_user_id, a_operatore_user_id, importo) values ('${NIC}', '${RAF}', 30);`);
      conta.v2(q, 50); notte(q); assert.equal(saldo.v2(q), 50);
    });
    await t.test('la patch non tocca le conte già salvate e si può ripetere', () => {
      const q = nuovo(false); incassa(q, NIC, 100); conta.v2(q, 100); incassa(q, NIC, 50); conta.v2(q, 150);
      const foto = () => q('select md5(string_agg(c::text, chr(10))) from public.cassa_chiusure c'), testo = () => q(`select md5(string_agg(pg_get_functiondef(oid), '' order by proname)) from pg_proc where proname like 'dg_close_cash_day%'`), prima = foto();
      q(patch); assert.equal(foto(), prima); const una = testo(); q(patch); assert.equal(testo(), una);
    });
    await t.test('se una funzione è diversa dal previsto la patch si ferma e non cambia niente', () => {
      const q = nuovo(false), v2 = () => q(`select md5(pg_get_functiondef('public.dg_close_cash_day_v2(numeric,text,date)'::regprocedure))`), prima = v2();
      q(`create or replace function public.dg_close_cash_day(p_counted numeric, p_note text default null, p_date date default current_date) returns jsonb language sql as $$ select '{}'::jsonb $$`);
      assert.throws(() => q(patch), /non è come previsto/); assert.equal(v2(), prima);
    });
    if (process.env.IMPRONTE) console.log(nuovo(false)(`select proname || ' ' || md5(pg_get_functiondef(oid)) from pg_proc where proname like 'dg_%cash%' order by 1`));
  } finally {
    execFileSync(join(bin, 'pg_ctl'), ['-D', dati, '-m', 'immediate', 'stop'], { ...come, cwd: dir, stdio: 'ignore' }); rmSync(dir, { recursive: true, force: true });
  }
});
