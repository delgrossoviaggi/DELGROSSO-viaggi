// DG36 — gestionale «nuovo» (modalità facile): struttura, sintassi di tutti i moduli, regole di sicurezza
// e conti degli operatori. Aggiornato al gestionale a moduli (js/main.js + app.css) del 21/12/2026.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { spawnSync } from 'node:child_process';
import assert from 'node:assert/strict';

const root = 'GESTIONALE/nuovo/';
const html = fs.readFileSync(root + 'index.html', 'utf8');
assert(/Gestionale|DELGROSSO/.test(html), 'titolo del gestionale');
assert(/js\/main\.js\?v=\d+/.test(html), 'main.js con numero di versione');
assert(/app\.css\?v=\d+/.test(html), 'app.css con numero di versione');

/* tutti i moduli si leggono senza errori di sintassi */
const files = [];
const walk = d => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else if (p.endsWith('.js')) files.push(p); } };
walk(root + 'js');
assert(files.length > 20, 'moduli del gestionale trovati');
for (const f of files) {
  const r = spawnSync(process.execPath, ['--input-type=module', '--check'], { input: fs.readFileSync(f, 'utf8'), encoding: 'utf8' });
  assert.equal(r.status, 0, 'sintassi non valida in ' + f + '\n' + r.stderr);
}
/* ogni import relativo punta a un file che esiste */
for (const f of files) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/^\s*import\s[^'"]*['"](\.{1,2}\/[^'"]+)['"]/gm)) {
    const target = path.normalize(path.join(path.dirname(f), m[1].split('?')[0]));
    assert(fs.existsSync(target), f + ' importa un file che non esiste: ' + m[1]);
  }
}
const all = files.map(f => fs.readFileSync(f, 'utf8')).join('\n');
assert(!all.includes('service_role') && !all.includes('sb_secret_'), 'nessuna chiave segreta nel browser');
assert(all.includes('dg_register_payment'), 'incassi con la funzione ufficiale');
assert(all.includes('dg_save_booking_v13'), 'prenotazioni con la funzione ufficiale');
assert(all.includes('dg_transfer_cash') && all.includes('dg_transfer_quote_v61'), 'consegne e quote con le funzioni ufficiali');
assert(all.includes('checkin_effettuato') && all.includes('fermata_partenza'), 'imbarco e fermate');
assert(all.includes('openArchived'), 'le gite archiviate si possono ancora aprire');
assert(all.includes('makeCustomPdf'), 'PDF del bus con il generatore offline');

/* conti degli operatori (modulo condiviso con la versione web) */
const sandbox = {}; vm.createContext(sandbox);
vm.runInContext(fs.readFileSync('GESTIONALE/suite/operator-ledger.js', 'utf8'), sandbox);
const model = sandbox.DG2OperatorLedger.build({
  trips: [{ id: 'v', titolo: 'Viaggio demo', data_partenza: '2026-12-15' }],
  bookings: [{ id: 'b', viaggio_id: 'v', cliente: 'Test', posti: 2 }],
  payments: [
    { id: 'p1', prenotazione_id: 'b', viaggio_id: 'v', cliente: 'Test', tipo: 'Acconto', stato: 'Registrato', importo: 20, incassato_da: 'Nicola', metodo: 'Contanti' },
    { id: 'p2', prenotazione_id: 'b', viaggio_id: 'v', cliente: 'Test', tipo: 'Rimborso', stato: 'Registrato', importo: -5, incassato_da: 'Nicola', metodo: 'Contanti' },
    { id: 'p3', prenotazione_id: 'b', viaggio_id: 'v', cliente: 'Test', tipo: 'Saldo', stato: 'Registrato', importo: 10, incassato_da: 'Raffaele', metodo: 'POS' }
  ],
  operators: [{ user_id: 'n', username: 'nicola', attivo: true }, { user_id: 'r', username: 'raffaele', attivo: true }],
  transfers: [{ id: 't1', da_operatore_user_id: 'n', a_operatore_user_id: 'r', stato: 'Confermato', importo: 3 }]
});
assert.equal(model.profiles.nicola.net, 1500);
assert.equal(model.profiles.raffaele.net, 1000);
assert.equal(model.profiles.nicola.inHand, 1200);
assert.equal(model.profiles.raffaele.transferredIn, 300);
console.log('DG36: ' + files.length + ' moduli validi, import presenti, regole di sicurezza e conti operatori PASS');
