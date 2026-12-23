/* GESTIONE FLOTTA: dati dei mezzi, rifornimenti e manutenzioni, come nella versione web.
   Rifornimenti e manutenzioni finiscono da soli anche in Economia (lo fa il database, come prima). */
import { S } from './data.js';
import { get, post, patch } from './api.js';
import { esc, today, eur, num, dateShort, titleCase } from './util.js';
import { sheet, closeSheet, toast } from './ui.js';

export const F = { log: null, busy: false, edit: null };
export async function loadFleetLog(ctx) {
  if (F.busy || F.log) return; F.busy = true;
  try {
    const [fu, ma] = await Promise.all([
      get('carburante_flotta', { select: 'id,flotta_id,data_rifornimento,km,litri,importo,distributore', order: 'data_rifornimento.desc', limit: '300' }).catch(() => []),
      get('manutenzioni_flotta', { select: 'id,flotta_id,tipo,data_intervento,costo,officina,prossima_data,descrizione', order: 'data_intervento.desc', limit: '300' }).catch(() => [])
    ]);
    F.log = { fu: fu || [], ma: ma || [] };
  } catch { F.log = { fu: [], ma: [] }; }
  F.busy = false; if (ctx) ctx.render();
}
export function lastOf(id) {
  if (!F.log) return '';
  const f = F.log.fu.find(x => x.flotta_id === id), m = F.log.ma.find(x => x.flotta_id === id);
  return [f ? `Ultimo rifornimento ${dateShort(f.data_rifornimento)}${f.km ? ', ' + f.km + ' km' : ''}, ${eur(f.importo)}` : '', m ? `Ultima manutenzione ${dateShort(m.data_intervento)}: ${titleCase(m.tipo || '')}` : ''].filter(Boolean).join(' · ');
}
const opts = sel => S.fleet.map(f => `<option value="${f.id}" ${f.id === sel ? 'selected' : ''}>${esc(titleCase(f.titolo || [f.marca, f.modello].join(' ')))}${f.targa ? ' · ' + esc(f.targa) : ''}</option>`).join('');
const val = id => ((document.getElementById(id) || {}).value || '').trim();

export async function busSheet(id = '') {
  let x = {};
  if (id) { try { x = (await get('flotta', { select: 'id,titolo,marca,modello,targa,categoria,anno,posti,stato,immagine,descrizione,climatizzatore,wifi,toilette,usb,frigorifero,tv', id: 'eq.' + id }))[0] || {}; } catch (e) { return toast(e.message, true); } }
  F.edit = id;
  const box = (k, l) => `<label class="chk"><input type="checkbox" id="fb_${k}" ${x[k] ? 'checked' : ''}> ${l}</label>`;
  sheet(`<label class="field">Nome del mezzo<input id="fb_titolo" value="${esc(x.titolo || '')}" placeholder="es. IRIZAR SCANIA PB FW"></label>
    <div class="row2"><label class="field">Marca<input id="fb_marca" value="${esc(x.marca || '')}"></label><label class="field">Modello<input id="fb_modello" value="${esc(x.modello || '')}"></label></div>
    <div class="row2"><label class="field">Targa<input id="fb_targa" value="${esc(x.targa || '')}" autocapitalize="characters"></label><label class="field">Posti<input id="fb_posti" type="number" inputmode="numeric" min="1" max="99" value="${esc(x.posti || '')}"></label></div>
    <div class="row2"><label class="field">Categoria<input id="fb_categoria" value="${esc(x.categoria || '')}" placeholder="es. GT, Limousine"></label><label class="field">Anno<input id="fb_anno" type="number" inputmode="numeric" min="1980" max="2100" value="${esc(x.anno || '')}"></label></div>
    <label class="field">Stato<select id="fb_stato">${['Disponibile', 'In servizio', 'In manutenzione', 'Fuori servizio'].map(s => `<option ${String(x.stato || 'Disponibile').toLowerCase() === s.toLowerCase() ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
    <label class="field">Descrizione<input id="fb_descrizione" value="${esc(x.descrizione || '')}"></label>
    <label class="field">Foto principale (indirizzo dell’immagine)<input id="fb_immagine" type="url" value="${esc(x.immagine || '')}" placeholder="https://…"></label>
    <div class="chk-row">${box('climatizzatore', 'Aria condizionata')}${box('wifi', 'Wi-Fi')}${box('toilette', 'Toilette')}${box('usb', 'Prese USB')}${box('frigorifero', 'Frigo')}${box('tv', 'TV')}</div>
    <button class="btn primary" data-act="fbSave">${id ? 'Salva le modifiche' : 'Aggiungi il mezzo'}</button>
    <p class="muted small">Le foto della galleria del sito si cambiano dall’Admin del sito.</p>`, { title: id ? 'Modifica ' + titleCase(x.titolo || 'mezzo') : 'Nuovo mezzo' });
}
export function fuelSheet(bus = '') {
  sheet(`<label class="field">Mezzo<select id="fu_bus">${opts(bus)}</select></label>
    <div class="row2"><label class="field">Data<input id="fu_data" type="date" value="${today()}"></label><label class="field">Costo (€)<input id="fu_imp" type="number" inputmode="decimal" min="0.01" step="0.01"></label></div>
    <div class="row2"><label class="field">Litri<input id="fu_lt" type="number" inputmode="decimal" min="0" step="0.01"></label><label class="field">Km del mezzo<input id="fu_km" type="number" inputmode="numeric" min="0"></label></div>
    <label class="field">Distributore<input id="fu_dist" autocomplete="off"></label>
    <label class="field">Nota<input id="fu_note" autocomplete="off"></label>
    <button class="btn primary" data-act="fuSave">Registra il rifornimento</button>
    <p class="muted small">Va anche in Economia come spesa, da solo.</p>`, { title: 'Rifornimento' });
}
export function maintSheet(bus = '') {
  sheet(`<label class="field">Mezzo<select id="ma_bus">${opts(bus)}</select></label>
    <div class="row2"><label class="field">Che intervento<input id="ma_tipo" placeholder="es. Tagliando, gomme" autocomplete="off"></label><label class="field">Data<input id="ma_data" type="date" value="${today()}"></label></div>
    <div class="row2"><label class="field">Costo (€)<input id="ma_costo" type="number" inputmode="decimal" min="0" step="0.01"></label><label class="field">Km<input id="ma_km" type="number" inputmode="numeric" min="0"></label></div>
    <label class="field">Officina<input id="ma_off" autocomplete="off"></label>
    <div class="row2"><label class="field">Prossimo intervento il<input id="ma_next" type="date"></label><label class="field">o ai km<input id="ma_nextkm" type="number" inputmode="numeric" min="0"></label></div>
    <label class="field">Descrizione<input id="ma_desc" autocomplete="off"></label>
    <button class="btn primary" data-act="maSave">Registra la manutenzione</button>
    <p class="muted small">Va anche in Economia come spesa. La data del prossimo intervento compare tra le scadenze del bus.</p>`, { title: 'Manutenzione' });
}
export const fleetActions = {
  fbNew() { busSheet(''); },
  fbEdit(el) { return busSheet(el.dataset.id); },
  fuNew(el) { fuelSheet(el.dataset.id || ''); },
  maNew(el) { maintSheet(el.dataset.id || ''); },
  async fbSave(el, ctx) {
    const titolo = val('fb_titolo'), posti = num(val('fb_posti'));
    if (titolo.length < 2 && !val('fb_marca')) return toast('Scrivi il nome del mezzo.', true);
    if (!(posti > 0)) return toast('Scrivi quanti posti ha.', true);
    const row = { titolo: titolo || (val('fb_marca') + ' ' + val('fb_modello')).trim(), marca: val('fb_marca') || null, modello: val('fb_modello') || null, targa: val('fb_targa').toUpperCase() || null, posti, categoria: val('fb_categoria') || null, anno: num(val('fb_anno')) || null, stato: val('fb_stato'), descrizione: val('fb_descrizione') || null, immagine: val('fb_immagine') || null };
    for (const k of ['climatizzatore', 'wifi', 'toilette', 'usb', 'frigorifero', 'tv']) row[k] = !!(document.getElementById('fb_' + k) || {}).checked;
    el.disabled = true;
    try { if (F.edit) await patch('flotta', { id: 'eq.' + F.edit }, row); else await post('flotta', { ...row, attivo: true }, 'return=minimal'); closeSheet(); toast('Mezzo salvato'); ctx.refresh(); }
    catch (e) { el.disabled = false; toast(e.message, true); }
  },
  async fuSave(el, ctx) {
    const imp = num(val('fu_imp')); if (!(imp > 0)) return toast('Scrivi quanto è costato.', true);
    el.disabled = true;
    try { await post('carburante_flotta', { flotta_id: val('fu_bus'), data_rifornimento: val('fu_data') || today(), importo: Math.round(imp * 100) / 100, litri: num(val('fu_lt')) || null, prezzo_litro: num(val('fu_lt')) ? Math.round(imp / num(val('fu_lt')) * 1000) / 1000 : null, km: num(val('fu_km')) || null, distributore: val('fu_dist') || null, note: val('fu_note') || null, metodo: 'Carta' }, 'return=minimal'); F.log = null; closeSheet(); toast('Rifornimento registrato'); loadFleetLog(ctx); }
    catch (e) { el.disabled = false; toast(e.message, true); }
  },
  async maSave(el, ctx) {
    if (!val('ma_tipo')) return toast('Scrivi che intervento è.', true);
    el.disabled = true;
    try { await post('manutenzioni_flotta', { flotta_id: val('ma_bus'), tipo: val('ma_tipo'), data_intervento: val('ma_data') || today(), costo: Math.round(num(val('ma_costo')) * 100) / 100, km: num(val('ma_km')) || null, officina: val('ma_off') || null, prossima_data: val('ma_next') || null, prossimi_km: num(val('ma_nextkm')) || null, descrizione: val('ma_desc') || null, stato: 'Completata' }, 'return=minimal'); F.log = null; closeSheet(); toast('Manutenzione registrata'); ctx.refresh(); loadFleetLog(ctx); }
    catch (e) { el.disabled = false; toast(e.message, true); }
  }
};
