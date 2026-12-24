/* DOCUMENTI: dove si trovano ricevute, conferme, preventivi e liste, più l'archivio dei documenti caricati
   (documenti_gestionali, cartella privata «gestionale-documenti»), come «Documenti» della versione web. */
import { S, tripName, tripGroups } from '../data.js';
import { get, post, upload, signed } from '../api.js';
import { esc, today, dateShort, titleCase, plural, fold } from '../util.js';
import { ic, sheet, closeSheet, toast, empty } from '../ui.js';

const CATS = ['Contratto', 'Fattura', 'Assicurazione', 'Revisione', 'Permesso', 'Preventivo', 'Altro'];
const V = { list: null, err: '', busy: false, q: '', cat: 'Altro', file: null };
async function load(ctx, force = false) {
  if (V.busy || (V.list && !force)) return; V.busy = true; V.err = '';
  try { V.list = await get('documenti_gestionali', { select: 'id,categoria,titolo,descrizione,viaggio_id,flotta_id,storage_bucket,storage_path,url,mime_type,dimensione,scadenza,note,created_at', order: 'created_at.desc', limit: '1000' }) || []; }
  catch (e) { V.err = e.message; }
  V.busy = false; if (ctx) ctx.render();
}
const LINKS = [
  ['doc', 'Ricevute dei pagamenti', 'Ogni acconto, saldo e rimborso ha la sua ricevuta PDF con il logo DELGROSSO.', '#/pagamenti', 'Apri i pagamenti'],
  ['seat', 'Conferme di prenotazione', 'Tocca il cliente nella sua gita: «Conferma» prepara il PDF da mandare.', '#/prenotazioni', 'Apri le prenotazioni'],
  ['doc', 'Preventivi', 'I preventivi per i noleggi, con PDF.', '#/altro?tab=preventivi', 'Apri i preventivi'],
  ['people', 'Liste dei passeggeri', 'Nella gita, «Imbarco»: Lista in PDF per l’autista.', '#/viaggi', 'Apri i viaggi'],
  ['money', 'Contabilità in PDF', 'Contabilità Nicola e Raffaele: PDF di tutto o di una gita.', '#/contabilita', 'Apri la contabilità']
];
export function render(params, ctx) {
  load(ctx);
  const q = fold(V.q.trim()), list = (V.list || []).filter(d => !q || fold([d.titolo, d.categoria, d.descrizione, d.note].join(' ')).includes(q));
  const tName = id => { const t = S.trips.find(x => x.id === id); return t ? tripName(t) + ' ' + dateShort(t.data_partenza) : ''; };
  return `<div class="page documenti">
    <a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>Documenti</h1><p>Ricevute, conferme, preventivi, liste e archivio dei documenti</p></div><button class="btn primary" data-act="dNew">${ic('plus')} Carica un documento</button></header>
    <div class="doc-links">${LINKS.map(([i, t, d, h, b]) => `<a class="doc-link" href="${h}"><span class="mi-ic">${ic(i)}</span><span><b>${esc(t)}</b><small>${esc(d)}</small></span>${ic('next', 'mi-go')}</a>`).join('')}</div>
    <section class="card"><h3>Archivio documenti</h3>
      ${V.err ? empty('Archivio non disponibile', V.err) : !V.list ? '<p class="muted">Carico…</p>' : `
      <div class="toolbar"><label class="search">${ic('search')}<input type="search" data-input="dQ" value="${esc(V.q)}" placeholder="Cerca un documento" aria-label="Cerca un documento"></label></div>
      ${list.length ? `<ul class="op-list">${list.map(d => `<li><button class="doc-row" data-act="dOpen" data-id="${d.id}"><span><b>${esc(d.titolo || 'Documento')}</b><small>${esc(d.categoria || '')}${d.viaggio_id && tName(d.viaggio_id) ? ', ' + esc(tName(d.viaggio_id)) : ''}${d.scadenza ? ', scade ' + esc(dateShort(d.scadenza)) : ''}, caricato ${esc(dateShort(String(d.created_at).slice(0, 10)))}</small></span>${ic('doc')}</button></li>`).join('')}</ul>` : '<p class="muted">Nessun documento caricato. Usa «Carica un documento» per contratti, fatture, permessi.</p>'}`}
      <p class="muted small">Le scadenze dei bus (assicurazione, revisione, bollo) si caricano in Gestione flotta.</p></section>
  </div>`;
}
export const title = 'Documenti';

function newSheet() {
  V.file = null; V.cat = 'Altro';
  const groups = tripGroups(S.trips);
  sheet(`<div class="chips" role="group" aria-label="Che documento">${CATS.map(c => `<button class="chip pick ${c === V.cat ? 'on' : ''}" data-act="dCat" data-v="${c}" aria-pressed="${c === V.cat}">${c}</button>`).join('')}</div>
    <label class="field">Titolo<input id="dTit" autocomplete="off" placeholder="es. contratto hotel Napoli"></label>
    <label class="field">Gita (facoltativa)<select id="dTrip"><option value="">Nessuna</option>${groups.map(g => `<option value="${g.main.id}">${esc(dateShort(g.main.data_partenza))}, ${esc(tripName(g.main))}</option>`).join('')}</select></label>
    <label class="field">Scadenza (facoltativa)<input id="dScad" type="date"></label>
    <label class="field">Nota (facoltativa)<input id="dNote" autocomplete="off"></label>
    <label class="btn ghost filebtn">${ic('doc')}<span id="dFileL">Scegli il file (PDF o foto, massimo 15 MB)</span><input id="dFile" type="file" accept="image/*,application/pdf"></label>
    <button class="btn primary" data-act="dSave">Carica</button>`, { title: 'Carica un documento' });
  const fi = document.getElementById('dFile');
  if (fi) fi.onchange = () => { V.file = fi.files && fi.files[0] || null; document.getElementById('dFileL').textContent = V.file ? V.file.name : 'Scegli il file'; };
}
export const actions = {
  dNew() { newSheet(); },
  dCat(el) { V.cat = el.dataset.v; document.querySelectorAll('#sheet [data-act=dCat]').forEach(b => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); },
  async dSave(el, ctx) {
    const v = id => ((document.getElementById(id) || {}).value || '').trim();
    const tit = v('dTit') || V.cat;
    if (!V.file) return toast('Scegli il file da caricare.', true);
    if (V.file.size > 15 * 1024 * 1024) return toast('Il file è troppo grande (massimo 15 MB).', true);
    el.disabled = true; el.textContent = 'Carico…';
    try {
      const ext = V.file.type === 'application/pdf' ? 'pdf' : V.file.type === 'image/png' ? 'png' : 'jpg';
      const path = 'documenti/' + today().slice(0, 4) + '/' + Date.now() + '-' + V.cat.toLowerCase() + '.' + ext;
      await upload('gestionale-documenti', path, V.file);
      await post('documenti_gestionali', { categoria: V.cat, titolo: tit, viaggio_id: v('dTrip') || null, scadenza: v('dScad') || null, note: v('dNote') || null, storage_bucket: 'gestionale-documenti', storage_path: path, mime_type: V.file.type || null, dimensione: V.file.size }, 'return=minimal');
      closeSheet(); toast('Documento caricato'); load(ctx, true);
    } catch (e) { el.disabled = false; el.textContent = 'Riprova'; toast(e.message, true); }
  },
  async dOpen(el) {
    const d = (V.list || []).find(x => x.id === el.dataset.id); if (!d) return;
    const w = window.open('', '_blank');
    try {
      const url = d.storage_path ? await signed(d.storage_bucket || 'gestionale-documenti', d.storage_path) : d.url;
      if (!url) throw new Error('Documento senza file.');
      if (w) w.location = url; else location.href = url;
    } catch (e) { if (w) w.close(); toast(e.message, true); }
  }
};
export const inputs = { dQ(el, ctx) { V.q = el.value; ctx.render(); } };
export { titleCase, plural };
