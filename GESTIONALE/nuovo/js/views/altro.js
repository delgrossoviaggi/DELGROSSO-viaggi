/* ALTRO: i bus della flotta con le loro scadenze (assicurazione, revisione, bollo, tachigrafo…).
   Le scadenze sono i «Documenti» del gestionale attuale (documenti_gestionali con bus e data di scadenza),
   più le prossime manutenzioni. In Oggi compare un avviso un mese prima. */
import { S } from '../data.js';
import { post, patch, upload } from '../api.js';
import { esc, today, addDays, daysBetween, dateShort, titleCase, plural } from '../util.js';
import { ic, sheet, closeSheet, toast, empty } from '../ui.js';
import { photoUrl, photoTag } from '../livrea.js';
import { F, loadFleetLog, lastOf, fleetActions } from '../flotta.js';
import { sharedActions } from '../prenota.js';
import { L, loadLavori, noleggiTab, preventiviTab, lavoriActions } from '../lavori.js';
const V = { tab: 'bus' };
const TABS = [['bus', 'Bus e scadenze'], ['calendario', 'Calendario'], ['noleggi', 'Noleggi'], ['preventivi', 'Preventivi'], ['calcolatore', 'Calcolatore']];
import { calcTab, calcActions, calcInputs } from '../calcolo.js';
import { CAL, loadCal, calTab } from '../calendario.js';

export const TIPI = ['Assicurazione', 'Revisione', 'Bollo', 'Tachigrafo', 'Tagliando', 'Altro'];
const D = { bus: '', tipo: 'Assicurazione', file: null, edit: '' };
export const fleetName = f => f ? titleCase(f.titolo || [f.marca, f.modello].filter(Boolean).join(' ')) : 'Bus';
/* stato di una scadenza: scaduta, entro 30 giorni, a posto */
export function scadState(x) {
  const d = daysBetween(today(), x.data);
  if (d < 0) return { k: 'none', t: 'scaduta da ' + plural(-d, 'giorno', 'giorni') };
  if (d === 0) return { k: 'none', t: 'scade oggi' };
  if (d <= 30) return { k: 'part', t: 'tra ' + plural(d, 'giorno', 'giorni') };
  return { k: 'ok', t: dateShort(x.data) };
}
export const dueSoon = () => S.scad.filter(x => x.data <= addDays(today(), 30));

export function render(params, ctx) {
  if (params && params.tab && TABS.some(t => t[0] === params.tab) && V.hash !== location.hash) { V.hash = location.hash; V.tab = params.tab; }
  const nav = `<nav class="tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" aria-selected="${V.tab === k}" class="${V.tab === k ? 'on' : ''}" data-act="aTab" data-v="${k}">${l}</button>`).join('')}</nav>`;
  if (V.tab === 'calendario') { if (!CAL.mezzi) loadCal(ctx); return `<div class="page altro"><a class="back-menu" href="#/menu">${ic('back')} Altro</a><header class="page-head"><h1>Bus e lavori</h1><p>Flotta, calendario, noleggi, preventivi e calcolatore</p></header>${nav}<div class="tab-body">${calTab()}</div></div>`; }
  if (V.tab === 'calcolatore') return `<div class="page altro"><a class="back-menu" href="#/menu">${ic('back')} Altro</a><header class="page-head"><h1>Bus e lavori</h1><p>Flotta, calendario, noleggi, preventivi e calcolatore</p></header>${nav}<div class="tab-body">${calcTab(ctx)}</div></div>`;
  if (V.tab !== 'bus') {
    let body;
    if (L.error) body = empty('Non disponibile', L.error);
    else if (!L.ren) { loadLavori(ctx); body = '<div class="boot inline"><p>Carico</p></div>'; }
    else body = V.tab === 'noleggi' ? noleggiTab() : preventiviTab();
    return `<div class="page altro"><a class="back-menu" href="#/menu">${ic('back')} Altro</a><header class="page-head"><h1>Bus e lavori</h1><p>Flotta, calendario, noleggi, preventivi e calcolatore</p></header>${nav}<div class="tab-body">${body}</div></div>`;
  }
  loadFleetLog(ctx);
  const fleet = S.fleet.slice().sort((a, b) => fleetName(a).localeCompare(fleetName(b), 'it'));
  const soon = dueSoon();
  return `<div class="page altro">
    <a class="back-menu" href="#/menu">${ic('back')} Altro</a><header class="page-head"><h1>Bus e lavori</h1><p>Flotta, calendario, noleggi, preventivi e calcolatore</p></header>${nav}
    <div class="fleet-bar"><button class="btn primary small" data-act="fbNew">${ic('plus')} Nuovo mezzo</button><button class="btn ghost small" data-act="fuNew">Rifornimento</button><button class="btn ghost small" data-act="maNew">Manutenzione</button></div>
    ${soon.length ? `<div class="banner warn-b">${ic('alert')}<span><b>${plural(soon.length, 'scadenza', 'scadenze')} entro 30 giorni</b>: ${soon.slice(0, 3).map(x => esc(x.tipo) + ' ' + esc(fleetName(S.fleet.find(f => f.id === x.flotta_id)))).join(', ')}${soon.length > 3 ? '…' : ''}</span></div>` : ''}
    <div class="bus-grid">${fleet.map(f => { const xs = S.scad.filter(x => x.flotta_id === f.id), ph = photoUrl(f, 640, 360);
      return `<section class="card bus-card">
        <div class="bc-top">${ph ? photoTag(ph, fleetName(f), 'bc-photo') : `<span class="bc-ph">${ic('bus')}</span>`}<div><h3>${esc(fleetName(f))}</h3><small>${esc(f.targa || 'senza targa')}${f.posti ? ', ' + f.posti + ' posti' : ''}</small>${lastOf(f.id) ? `<small class="bc-last">${esc(lastOf(f.id))}</small>` : ''}</div><button class="btn ghost small bc-edit" data-act="fbEdit" data-id="${f.id}">${ic('edit')} Dati</button></div>
        ${xs.length ? `<ul class="scad-list">${xs.map(x => { const s = scadState(x); return `<li><button class="scad" ${x.kind === 'doc' ? `data-act="scadEdit" data-id="${x.id}"` : 'disabled'}><span><b>${esc(x.tipo)}</b>${x.note ? `<small>${esc(x.note)}</small>` : ''}</span><span class="chip ${s.k}">${esc(s.t)}</span></button></li>`; }).join('')}</ul>` : '<p class="muted small">Nessuna scadenza segnata.</p>'}
        <div class="bc-acts"><button class="btn ghost small add-scad" data-act="scadNew" data-id="${f.id}">${ic('plus')} Aggiungi scadenza</button><button class="btn ghost small" data-act="fuNew" data-id="${f.id}">Rifornimento</button><button class="btn ghost small" data-act="maNew" data-id="${f.id}">Manutenzione</button></div>
      </section>`; }).join('') || empty('Nessun bus nella flotta')}</div>
    <p class="muted small">Il sito (gite online, sold out, locandine) si gestisce dalla pagina di ogni viaggio, in «Fermate e info». Tutte le voci della versione web sono nel Menu.</p>
  </div>`;
}
export const title = 'Bus e lavori';

function scadSheet(busId, editId = '') {
  const f = S.fleet.find(x => x.id === busId), x = editId ? S.scad.find(s => s.id === editId) : null;
  D.bus = busId; D.edit = editId; D.file = null; if (x) D.tipo = TIPI.includes(x.tipo) ? x.tipo : 'Altro';
  sheet(`${x ? `<p class="big-q">${esc(x.tipo)}: scadenza attuale <b>${esc(dateShort(x.data))}</b></p><p class="muted">Rinnovata? Metti la nuova data di scadenza.</p>`
      : `<div class="chips" role="group" aria-label="Che scadenza">${TIPI.map(t => `<button class="chip pick ${t === D.tipo ? 'on' : ''}" data-act="scadTipo" data-v="${t}" aria-pressed="${t === D.tipo}">${t}</button>`).join('')}</div>`}
    <label class="field">${x ? 'Nuova data di scadenza' : 'Data di scadenza'}<input id="scData" type="date" value="${x ? '' : ''}" min="${addDays(today(), -365)}"></label>
    <label class="field">Nota (facoltativa)<input id="scNote" value="${esc(x ? x.note : '')}" placeholder="es. compagnia, numero polizza" autocomplete="off"></label>
    <label class="btn ghost filebtn">${ic('doc')}<span id="scFileL">Foto o PDF del documento (facoltativo)</span><input id="scFile" type="file" accept="image/*,application/pdf"></label>
    <button class="btn primary" data-act="scadSave">${x ? 'Salva la nuova data' : 'Aggiungi la scadenza'}</button>`, { title: (x ? 'Rinnova, ' : 'Scadenza, ') + fleetName(f) });
  const fi = document.getElementById('scFile');
  if (fi) fi.onchange = () => { D.file = fi.files && fi.files[0] || null; document.getElementById('scFileL').textContent = D.file ? D.file.name : 'Foto o PDF del documento (facoltativo)'; };
}
async function scadSave(el, ctx) {
  const data = (document.getElementById('scData') || {}).value || '', note = ((document.getElementById('scNote') || {}).value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return toast('Scegli la data di scadenza.', true);
  const f = S.fleet.find(x => x.id === D.bus);
  el.disabled = true; el.textContent = 'Salvo…';
  try {
    const row = { scadenza: data, note: note || null };
    if (D.file) {
      const ext = D.file.type === 'application/pdf' ? 'pdf' : D.file.type === 'image/png' ? 'png' : 'jpg';
      const path = 'documenti/' + today().slice(0, 4) + '/' + Date.now() + '-' + D.tipo.toLowerCase() + '.' + ext;
      if (D.file.size > 15 * 1024 * 1024) throw new Error('Il file è troppo grande (massimo 15 MB).');
      await upload('gestionale-documenti', path, D.file);
      Object.assign(row, { storage_bucket: 'gestionale-documenti', storage_path: path, mime_type: D.file.type || null, dimensione: D.file.size });
    }
    if (D.edit) await patch('documenti_gestionali', { id: 'eq.' + D.edit }, row);
    else await post('documenti_gestionali', { ...row, categoria: D.tipo, titolo: D.tipo + ' ' + fleetName(f), flotta_id: D.bus });
    closeSheet(); toast(D.edit ? 'Nuova data salvata' : 'Scadenza aggiunta'); ctx.refresh();
  } catch (e) { el.disabled = false; el.textContent = 'Riprova'; toast(e.message, true); }
}
export const actions = {
  ...sharedActions,
  ...lavoriActions,
  ...calcActions,
  ...fleetActions,
  aTab(el, ctx) { V.tab = el.dataset.v; if (V.tab === 'calendario') { CAL.mezzi = null; loadCal(ctx); } else if (V.tab !== 'bus' && V.tab !== 'calcolatore') loadLavori(null, true).then(() => ctx.render()); ctx.go('#/altro?tab=' + V.tab, { replace: true }); },
  scadNew(el) { D.tipo = 'Assicurazione'; scadSheet(el.dataset.id); },
  scadEdit(el) { const x = S.scad.find(s => s.id === el.dataset.id); if (x) scadSheet(x.flotta_id, x.id); },
  scadTipo(el) { D.tipo = el.dataset.v; document.querySelectorAll('#sheet [data-act=scadTipo]').forEach(b => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); },
  scadSave(el, ctx) { return scadSave(el, ctx); }
};
export const inputs = { ...calcInputs };
