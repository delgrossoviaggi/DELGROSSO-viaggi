/* BACKUP E ESPORTAZIONE: CSV per Excel e copia JSON degli archivi principali, come nella versione web.
   È una copia per sicurezza in più: il database ha già i suoi salvataggi automatici. */
import { getAll } from '../api.js';
import { esc, today } from '../util.js';
import { ic, toast } from '../ui.js';
import { csv } from '../legacy.js';

const SETS = {
  prenotazioni: ['Prenotazioni', 'prenotazioni', 'id,viaggio_id,cliente,cliente_nome,telefono,email,posti,posti_selezionati,fermata_partenza,totale,pagato,stato,note,created_at'],
  pagamenti: ['Pagamenti', 'pagamenti', 'id,prenotazione_id,viaggio_id,cliente,importo,tipo,stato,metodo,metodo_pagamento,receipt_number,data_pagamento,created_at,incassato_da'],
  viaggi: ['Viaggi', 'viaggi', 'id,id_viaggio,titolo,destinazione,data_partenza,ora_partenza,prezzo,posti_totali,stato,pubblicato,bis_parent_id,bis_numero,archiviato_at'],
  clienti: ['Clienti', 'clienti', 'id,nome,cognome,telefono,email,citta,created_at']
};
const busy = new Set();
export function render() {
  return `<div class="page backup">
    <a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>Backup e esportazione</h1><p>File per Excel e copia di sicurezza dei dati</p></div></header>
    <section class="card"><h3>File CSV per Excel o il commercialista</h3><p class="muted">Ogni file contiene tutto l’archivio, separato da punto e virgola come vuole Excel in italiano.</p>
      <div class="bk-grid">${Object.entries(SETS).map(([k, [l]]) => `<button class="btn ghost" data-act="bCsv" data-k="${k}" ${busy.has(k) ? 'disabled' : ''}>${ic('down')} ${esc(l)} CSV</button>`).join('')}</div>
      <p class="muted small">L’Excel della contabilità per anno è in Soldi, Contabilità.</p></section>
    <section class="card"><h3>Copia di sicurezza (JSON)</h3><p class="muted">Un file solo con viaggi, prenotazioni, pagamenti e clienti. Serve come copia in più: il database fa già i suoi salvataggi automatici.</p>
      <button class="btn primary" data-act="bJson" ${busy.has('json') ? 'disabled' : ''}>${ic('down')} Scarica la copia JSON</button></section>
  </div>`;
}
export const title = 'Backup';
function download(name, text, type) { const url = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); }
export const actions = {
  async bCsv(el, ctx) {
    const k = el.dataset.k, [label, table, cols] = SETS[k]; busy.add(k); ctx.render();
    try { const rows = await getAll(table, { select: cols }); const c = cols.split(','); csv([c, ...rows.map(r => c.map(x => r[x]))], 'DELGROSSO_' + label.toUpperCase() + '_' + today()); toast(rows.length + ' righe esportate'); }
    catch (e) { toast(e.message, true); }
    busy.delete(k); ctx.render();
  },
  async bJson(el, ctx) {
    busy.add('json'); ctx.render();
    try {
      const out = { creato_il: new Date().toISOString(), origine: 'DELGROSSO gestionale nuovo' };
      for (const [k, [, table, cols]] of Object.entries(SETS)) out[k] = await getAll(table, { select: cols });
      download('DELGROSSO_BACKUP_' + today() + '.json', JSON.stringify(out, null, 1), 'application/json');
      toast('Copia scaricata');
    } catch (e) { toast(e.message, true); }
    busy.delete('json'); ctx.render();
  }
};
