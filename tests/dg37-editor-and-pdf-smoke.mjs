// DG37 — PDF del gestionale: generatore offline (logo ufficiale, nessun servizio esterno),
// PDF su misura usati da «Lista per fermata» e «Conti del bus», editor piantine ancora valido.
import fs from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const legacy = fs.readFileSync('GESTIONALE/nuovo/js/legacy.js', 'utf8');
assert(/suite\/pdf-report\.js\?v=/.test(legacy), 'il gestionale carica il generatore PDF offline');
const buspdf = fs.readFileSync('GESTIONALE/nuovo/js/buspdf.js', 'utf8');
assert(buspdf.includes('makeCustomPdf') && buspdf.includes('listaBusDoc') && buspdf.includes('contiBusDoc'), 'PDF del bus collegati');
assert(fs.existsSync('GESTIONALE/seatmap-groups.js'), 'geometria ufficiale delle piantine');
new vm.Script(fs.readFileSync('GESTIONALE/nuovo/piantine-v37.js', 'utf8'), { filename: 'piantine-v37.js' });

const src = fs.readFileSync('GESTIONALE/suite/pdf-report.js', 'utf8');
assert(!/https?:\/\/(cdn|unpkg|jsdelivr)/i.test(src), 'nessuna libreria esterna nel generatore');
const box = { atob: s => Buffer.from(s, 'base64').toString('binary'), Intl, Date, Uint8Array, Buffer, console };
box.window = box; vm.createContext(box);
vm.runInContext(src, box);
const P = box.DG2Pdf;
assert(P && typeof P.makeCustomPdf === 'function', 'makeCustomPdf esportato');
const bytes = P.makeCustomPdf('CONTI DEL BUS', 'PROVA - BUS 1', (doc, h) => {
  assert.equal(typeof h.euro, 'function');
  for (let i = 0; i < 80; i++) { doc.ensure(14); doc.label('Riga ' + i + ' - 1.090,00 € - àèìòù «ok»', 42, doc.y, 9); doc.y += 14; }
});
const head = Buffer.from(bytes.slice(0, 8)).toString('latin1'), txt = Buffer.from(bytes).toString('latin1');
assert(head.startsWith('%PDF-1.4'), 'intestazione PDF');
assert(txt.includes('/ImLogo') && txt.includes('/DCTDecode'), 'logo ufficiale incorporato');
assert(txt.includes('/Helvetica') && txt.includes('/WinAnsiEncoding'), 'caratteri con accenti e simbolo dell\'euro');
assert((txt.match(/\/Type \/Page /g) || []).length >= 2, 'le righe in più vanno su una nuova pagina');
assert(txt.trimEnd().endsWith('%%EOF'), 'PDF completo');
/* i PDF di sempre funzionano ancora */
const roster = P.makeRosterPdf([{ trip: { titolo: 'Prova', data_partenza: '2027-01-03' }, buses: [{ name: 'BUS 1', bookings: [{ cliente_nome: 'Mario Rossi', posti: 2, posti_selezionati: '1, 2', fermata_partenza: 'San Severo', telefono: '3330000000' }] }] }]);
assert(Buffer.from(roster.slice(0, 5)).toString('latin1') === '%PDF-', 'elenco prenotati');
console.log('DG37: generatore PDF offline, PDF su misura e piantine PASS');
