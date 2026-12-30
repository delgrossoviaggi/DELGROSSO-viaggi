/* Gruppi tra i bus: il gestionale nuovo mostra prima i posti di ognuno. Qui si controlla che la funzione del database li dia proprio così.
   Usa un PostgreSQL temporaneo su questo computer con dati finti: non si collega mai a Supabase.
   Avvio: node --test tests/dg121-gruppi-bus.mjs (serve PostgreSQL installato; altrimenti il test si salta). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, existsSync, readdirSync, chownSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as R from '../gestionale-zero/js/regole.js';
import * as C from '../gestionale-zero/js/correzioni.js';
const base = '/usr/lib/postgresql', bin = existsSync(base) ? join(base, readdirSync(base).sort((a, b) => b - a)[0], 'bin') : '';
const uu = (a, n) => `${a}0000000-0000-0000-0000-${String(n).padStart(12, '0')}`, UNO = uu(2, 1), DUE = uu(2, 2), NIC = uu(1, 1);
const SCHEMA = `create schema auth; create schema dg_private;
create function auth.uid() returns uuid language sql stable as $$ select '${NIC}'::uuid $$; create function dg_private.has_permission(text, text) returns boolean language sql stable as $$ select true $$;
create function public.sync_viaggio_prenotazioni(uuid) returns void language sql as $$ select $$;
create table public.viaggi(id uuid primary key, id_viaggio text, titolo text, destinazione text, data_partenza date, posti_totali integer, bis_parent_id uuid, bis_numero integer);
create table public.prenotazioni(id uuid primary key, viaggio_id uuid, viaggio_codice text, cliente text, cliente_nome text, posti integer, stato text default 'Pagata', fermata_partenza text, posti_selezionati text, updated_at timestamptz);
create table public.prenotazione_posti(prenotazione_id uuid, viaggio_id uuid, posto text, unique(viaggio_id, posto));
create table public.pagamenti(id uuid primary key default gen_random_uuid(), prenotazione_id uuid, viaggio_id uuid, viaggio text, importo numeric, updated_at timestamptz);
create table public.accessi_checkin(prenotazione_id uuid, viaggio_id uuid, updated_at timestamptz); create table public.economia_movimenti(pagamento_id uuid, viaggio_id uuid, updated_at timestamptz);
create table public.dg_viaggi_chiusure(viaggio_id uuid, stato_chiusura text); create table public.audit_log_gestionale(user_id uuid, azione text, entita text, entita_id uuid, descrizione text, dati jsonb);
insert into public.viaggi values ('${UNO}', 'A', 'Prova', null, '2027-03-01', 24, null, null), ('${DUE}', 'B', 'Prova bis', null, '2027-03-01', 16, '${UNO}', 2);`;
/* numeri a caso ma sempre gli stessi */
const caso = seme => () => (seme = (seme * 1103515245 + 12345) % 2147483648) / 2147483648;
function scena(k) {
  const c = caso(k * 7919 + 1), intero = n => Math.floor(c() * n), mescola = L => L.map(x => [c(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]), P = []; let i = 0;
  for (const [bus, posti] of [[UNO, 24], [DUE, 16]]) { let L = mescola(Array.from({ length: posti }, (_, j) => j + 1)).slice(0, posti - intero(8)); while (L.length) { const n = Math.min(L.length, 1 + intero(4)); P.push({ id: uu(4 + intero(5), ++i), gita: UNO, bus, nome: 'Prova ' + i, tel: '', fermata: 'Foggia', posti: L.slice(0, n).sort((a, b) => a - b), totale: 2000, annullata: false }); L = L.slice(n); } }
  const s = { operatori: ['Nicola'], registro: [], movimenti: [], mezzi: [{ id: 'm1', file: R.semplice(24) }, { id: 'm2', file: R.semplice(16) }], gite: [{ id: UNO, nome: 'Prova', data: '2027-03-01', fermate: [{ nome: 'Foggia' }], bus: [{ id: UNO, mezzo: 'm1' }, { id: DUE, mezzo: 'm2' }] }], prenotazioni: P };
  const da = k % 2 ? UNO : DUE, a = da === UNO ? DUE : UNO, vanno = mescola(P.filter(p => p.bus === da)).slice(0, 1 + intero(3)), n = vanno.reduce((t, p) => t + p.posti.length, 0);
  /* prima chi fa cambio, intero; poi i posti liberi */
  let posti = []; for (const p of mescola(P.filter(p => p.bus === a))) if (c() < .6 && posti.length + p.posti.length <= n) posti.push(...p.posti); posti.push(...mescola(R.postiLiberi(s, UNO, a)).slice(0, n - posti.length));
  return { s, d: { gita: UNO, a, pren: vanno.map(p => p.id), posti: mescola(posti) } };
}
const chi = s => Object.fromEntries(s.prenotazioni.map(p => [p.id, [p.bus, p.posti.join()]]).sort((a, b) => a[0] < b[0] ? -1 : 1));
test('chi si vede sullo schermo è chi si siede nel database', { skip: !bin && 'PostgreSQL non installato' }, () => {
  const dir = mkdtempSync(join(tmpdir(), 'dg121-')), root = process.getuid?.() === 0, id = x => Number(execFileSync('id', [x, 'postgres'])), come = root ? { uid: id('-u'), gid: id('-g') } : {}, dati = join(dir, 'dati'); if (root) chownSync(dir, come.uid, come.gid); const env = { PATH: process.env.PATH, LC_ALL: 'C.UTF-8' };
  const q = sql => execFileSync(join(bin, 'psql'), ['-h', dir, '-U', 'postgres', '-d', 'postgres', '-qAtX', '-v', 'ON_ERROR_STOP=1'], { ...come, cwd: dir, input: sql, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'], env }).trim();
  execFileSync(join(bin, 'initdb'), ['-D', dati, '-U', 'postgres', '-A', 'trust', '-E', 'UTF8'], { ...come, cwd: dir, env, stdio: 'ignore' }); execFileSync(join(bin, 'pg_ctl'), ['-D', dati, '-w', '-l', join(dir, 'log'), '-o', `-k ${dir} -c listen_addresses=''`, 'start'], { ...come, cwd: dir, stdio: 'ignore' });
  try {
    q(SCHEMA + readFileSync(new URL('./dati/dg121-funzione-gruppi.sql', import.meta.url), 'utf8')); let provati = 0, scambi = 0;
    for (let k = 1; k <= 80; k++) {
      const { s, d } = scena(k); let dopo; try { dopo = C.spostaGruppo(s, d, { chi: 'Nicola', ora: '2027-02-01T09:00:00Z', id: 'x' }); } catch (e) { assert.match(e.message, /^Scegli \d+ post/); continue; }
      const righe = s.prenotazioni.map(p => `insert into public.prenotazioni(id, viaggio_id, cliente, posti) values ('${p.id}', '${p.bus}', '${p.nome}', ${p.posti.length}); insert into public.pagamenti(prenotazione_id, viaggio_id, importo) values ('${p.id}', '${p.bus}', 20); ${p.posti.map(n => `insert into public.prenotazione_posti values ('${p.id}', '${p.bus}', '${n}');`).join('')}`).join('\n');
      const r = q(`begin; ${righe} select public.dg_reseat_bookings_multibus_v2(array[${d.pren.map(x => `'${x}'`)}]::uuid[], '${d.a}', array[${d.posti.map(x => `'${x}'`)}]) \\g /dev/null
        select json_object_agg(p.id, json_build_array(p.viaggio_id, (select string_agg(x.posto, ',' order by x.posto::int) from public.prenotazione_posti x where x.prenotazione_id = p.id and x.viaggio_id = p.viaggio_id), (select viaggio_id from public.pagamenti g where g.prenotazione_id = p.id))) from public.prenotazioni p; rollback;`);
      const db = Object.fromEntries(Object.entries(JSON.parse(r)).sort((a, b) => a[0] < b[0] ? -1 : 1)); for (const x of Object.values(db)) { assert.equal(x[2], x[0], 'i soldi seguono la persona'); x.pop(); } assert.deepEqual(chi(dopo), db, 'scena ' + k); provati++; if (dopo.registro[0].testo.includes('in cambio')) scambi++;
    }
    assert.ok(provati >= 40 && scambi >= 15, `provati ${provati}, con scambio ${scambi}`);
  } finally { execFileSync(join(bin, 'pg_ctl'), ['-D', dati, '-m', 'immediate', 'stop'], { ...come, cwd: dir, stdio: 'ignore' }); rmSync(dir, { recursive: true, force: true }); }
});
