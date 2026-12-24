/* FORNITORI E COSTI: l'elenco dei fornitori (ristoranti, guide, autisti, hotel…), i costi di ogni viaggio
   (previsti e pagati) e quanto resta a ogni gita. Come «Fornitori & Costi» della versione web: stesse tabelle
   (fornitori, dg11_costi_viaggio) e stessa funzione per salvare i costi (dg11_salva_costo_viaggio_v1).
   Un costo «Pagato» entra da solo tra le spese dell'Economia e non si modifica più. */
import { S, tripById, tripName, busGroup, active } from '../data.js';
import { get, post, patch, rpc } from '../api.js';
import { esc, eur, num, r2, today, addDays, dateShort, plural, titleCase, uuid, telHref, waNumber } from '../util.js';
import { ic, sheet, closeSheet, toast, empty } from '../ui.js';
import { CATS } from '../gita.js';

const FCATS = ['Ristorante', 'Guida', 'Autista', 'Hotel', 'Ingressi e biglietti', 'Carburante', 'Officina', 'Altro'];
const METODI = ['Contanti', 'POS', 'Bonifico'];
const D = { forn: null, costi: null, trips: new Map(), loading: false, error: '' };
const V = { tab: 'costi', q: '' };
async function load(ctx, force = false) {
  if (D.loading || (D.forn && !force)) return;
  D.loading = true; D.error = '';
  try {
    const [f, c] = await Promise.all([get('fornitori', { select: '*', order: 'ragione_sociale.asc', limit: '1000' }), get('dg11_costi_viaggio', { select: '*', order: 'data_costo.desc,created_at.desc', limit: '2000' })]);
    D.forn = f || []; D.costi = c || [];
    const miss = [...new Set(D.costi.map(x => x.viaggio_id).filter(id => id && !tripById(id)))];
    if (miss.length) { const t = await get('viaggi', { select: 'id,titolo,destinazione,data_partenza,bis_parent_id', id: 'in.(' + miss.join(',') + ')' }).catch(() => []); for (const x of t || []) D.trips.set(x.id, x); }
  } catch (e) { D.error = e.message; }
  D.loading = false; if (ctx) ctx.render();
}
const tripOf = id => tripById(id) || D.trips.get(id);
const fornOf = id => (D.forn || []).find(f => f.id === id);
const fname = f => f ? titleCase(f.ragione_sociale) : '';

export const title = 'Fornitori e costi';
export function render(params, ctx) {
  if (params && params.tab && V.hash !== location.hash) { V.hash = location.hash; if (['costi', 'fornitori', 'margini'].includes(params.tab)) V.tab = params.tab; }
  if (!D.forn && !D.error) { load(ctx); return `<div class="page"><a class="back-menu" href="#/soldi?tab=conti">${ic('back')} Soldi</a><header class="page-head"><h1>Fornitori e costi</h1></header><div class="boot inline"><p>Carico fornitori e costi</p></div></div>`; }
  if (D.error) return `<div class="page"><a class="back-menu" href="#/soldi?tab=conti">${ic('back')} Soldi</a><header class="page-head"><h1>Fornitori e costi</h1></header>${empty('Non riesco a caricare', D.error)}<button class="btn ghost" data-act="foReload">${ic('refresh')} Riprova</button></div>`;
  const prev = D.costi.filter(c => c.stato === 'Previsto'), paid = D.costi.filter(c => c.stato === 'Pagato');
  const tabs = [['costi', 'Costi dei viaggi', D.costi.length], ['fornitori', 'Fornitori', D.forn.length], ['margini', 'Quanto resta', '']];
  let body = '';
  if (V.tab === 'fornitori') {
    const q = V.q.trim().toLowerCase(), list = D.forn.filter(f => !q || [f.ragione_sociale, f.categoria, f.citta, f.referente, f.telefono].join(' ').toLowerCase().includes(q));
    body = `<div class="toolbar"><label class="search">${ic('search')}<input type="search" data-input="foq" value="${esc(V.q)}" placeholder="Nome, categoria o città" aria-label="Cerca un fornitore"></label></div>
      ${list.length ? `<ul class="fo-list">${list.map(f => `<li class="${f.attivo === false ? 'off' : ''}"><button class="fo-main" data-act="foEdit" data-id="${f.id}"><b>${esc(fname(f))}</b><small>${esc([f.categoria, f.referente, f.citta].filter(Boolean).join(', ') || 'Tocca per completare')}${f.attivo === false ? ', non attivo' : ''}</small><small>${esc(plural(D.costi.filter(c => c.fornitore_id === f.id).length, 'costo', 'costi'))}, ${eur(D.costi.filter(c => c.fornitore_id === f.id).reduce((a, c) => a + num(c.importo_previsto), 0))}</small></button>
        ${f.telefono ? `<a class="call" href="${esc(telHref(f.telefono))}" aria-label="Chiama ${esc(fname(f))}">${ic('phone')}</a>` : ''}${/^\d{11,15}$/.test(waNumber(f.telefono)) ? `<a class="call wa-c" href="https://wa.me/${waNumber(f.telefono)}" target="_blank" rel="noopener" aria-label="WhatsApp a ${esc(fname(f))}">${ic('chat')}</a>` : ''}</li>`).join('')}</ul>`
        : empty(q ? 'Nessun fornitore trovato.' : 'Ancora nessun fornitore', 'Aggiungi ristoranti, guide, autisti e hotel con cui lavorate: li ritrovi quando segni i costi di un viaggio.')}`;
  } else if (V.tab === 'margini') {
    const t0 = today(), groups = new Map();
    for (const t of S.trips) { const m = busGroup(t)[0] || t; if (!groups.has(m.id)) groups.set(m.id, { m, ids: busGroup(m).map(x => x.id) }); }
    for (const c of D.costi) { const t = tripOf(c.viaggio_id); if (t && !groups.has(t.bis_parent_id || t.id)) groups.set(t.bis_parent_id || t.id, { m: t, ids: [t.id], old: true }); }
    const rows = [...groups.values()].map(g => {
      const bs = S.bookings.filter(b => g.ids.includes(b.viaggio_id) && active(b) && !b.riserva_aziendale);
      const ric = r2(bs.reduce((a, b) => a + num(b.totale), 0)), inc = r2(bs.reduce((a, b) => a + num(b.pagato), 0));
      const cs = D.costi.filter(c => g.ids.includes(c.viaggio_id) && c.stato !== 'Annullato'), cos = r2(cs.reduce((a, c) => a + num(c.importo_previsto), 0));
      return { g, ric, inc, cos, cs, ok: !g.old };
    }).filter(x => x.cs.length || (x.ric > 0 && x.g.m.data_partenza >= addDays(t0, -10))).sort((a, b) => String(a.g.m.data_partenza).localeCompare(String(b.g.m.data_partenza)));
    body = rows.length ? `<p class="muted small">Ricavi = totale delle prenotazioni; costi = costi dei fornitori segnati qui (previsti e pagati). Le spese fatte durante la gita sono nei Conti della gita.</p>
      <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Gita</th><th>Ricavi</th><th>Costi</th><th>Resta</th></tr></thead><tbody>${rows.map(x => `<tr><td>${x.ok ? `<a href="#/viaggio/${x.g.m.id}?tab=conti">` : ''}<b>${esc(tripName(x.g.m))}</b>${x.ok ? '</a>' : ''}<small>${esc(dateShort(x.g.m.data_partenza))}${x.cs.length ? ', ' + plural(x.cs.length, 'costo', 'costi') : ', nessun costo segnato'}</small></td><td>${x.ok ? eur(x.ric) : '—'}</td><td>${eur(x.cos)}</td><td><b class="${x.ric - x.cos >= 0 ? 'pos' : 'neg'}">${x.ok ? eur(r2(x.ric - x.cos)) : '—'}</b></td></tr>`).join('')}</tbody></table></div>`
      : empty('Niente da mostrare', 'Segna i costi dei fornitori per vedere quanto resta a ogni gita.');
  } else {
    body = `${D.costi.length ? `<div class="fo-sum"><div><small>Previsti da pagare</small><b class="neg">${eur(prev.reduce((a, c) => a + num(c.importo_previsto), 0))}</b><span>${plural(prev.length, 'costo', 'costi')}</span></div><div><small>Pagati</small><b>${eur(paid.reduce((a, c) => a + num(c.importo_previsto), 0))}</b><span>${plural(paid.length, 'costo', 'costi')}</span></div></div>
      <ul class="fo-list">${D.costi.map(c => { const t = tripOf(c.viaggio_id), f = fornOf(c.fornitore_id); return `<li class="${c.stato === 'Annullato' ? 'off' : ''}"><button class="fo-main" ${c.stato === 'Previsto' ? `data-act="coEdit" data-id="${c.id}"` : 'disabled'}><b>${esc(c.descrizione || c.categoria)}</b><small>${esc(c.categoria)}${f ? ', ' + esc(fname(f)) : ''}${c.numero_documento ? ', doc. ' + esc(c.numero_documento) : ''}</small><small>${t ? esc(tripName(t)) + ' ' + esc(dateShort(t.data_partenza)) : 'Viaggio'}</small></button>
        <span class="fo-amt"><b>${eur(c.importo_previsto)}</b><span class="chip ${c.stato === 'Pagato' ? 'ok' : c.stato === 'Annullato' ? '' : 'part'}">${esc(c.stato === 'Pagato' ? 'pagato' + (c.metodo ? ', ' + c.metodo.toLowerCase() : '') : c.stato === 'Annullato' ? 'annullato' : 'da pagare')}</span>${c.stato === 'Previsto' ? `<button class="btn ghost small" data-act="coPay" data-id="${c.id}">Pagato</button>` : ''}</span></li>`; }).join('')}</ul>`
      : empty('Ancora nessun costo segnato', 'Segna quanto costa ogni viaggio: ristorante, guida, ingressi, autista. Quando paghi, tocca «Pagato» e il costo entra nelle spese.')}`;
  }
  return `<div class="page fornitori">
    <a class="back-menu" href="#/soldi?tab=conti">${ic('back')} Soldi</a>
    <header class="page-head"><div><h1>Fornitori e costi</h1><p>${plural(D.forn.length, 'fornitore', 'fornitori')}, ${plural(D.costi.length, 'costo segnato', 'costi segnati')}</p></div>
      <div class="head-acts"><button class="btn ghost" data-act="foNew">${ic('plus')} Fornitore</button><button class="btn primary" data-act="coNew">${ic('plus')} Costo di un viaggio</button></div></header>
    <nav class="tabs" role="tablist">${tabs.map(([k, l, n]) => `<button role="tab" aria-selected="${V.tab === k}" class="${V.tab === k ? 'on' : ''}" data-act="foTab" data-v="${k}">${l}${n !== '' ? ` <small>${n}</small>` : ''}</button>`).join('')}</nav>
    ${body}
  </div>`;
}

/* ---------- fornitore: nuovo o modifica ---------- */
const F = { id: '', cat: '' };
function fornSheet(id) {
  const f = id ? fornOf(id) : null; F.id = id || ''; F.cat = f ? f.categoria || '' : '';
  const v = k => esc(f && f[k] != null ? f[k] : '');
  sheet(`<label class="field">Nome o ragione sociale<input id="foNome" value="${v('ragione_sociale')}" autocomplete="off"></label>
    <span class="field-l">Categoria</span><div class="chips">${FCATS.map(c => `<button class="chip pick ${F.cat === c ? 'on' : ''}" aria-pressed="${F.cat === c}" data-act="foCat" data-v="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="row2 tight"><label class="field">Referente<input id="foRef" value="${v('referente')}" autocomplete="off"></label><label class="field">Telefono<input id="foTel" type="tel" inputmode="tel" value="${v('telefono')}"></label></div>
    <div class="row2 tight"><label class="field">Email<input id="foMail" type="email" value="${v('email')}"></label><label class="field">Città<input id="foCitta" value="${v('citta')}"></label></div>
    <div class="row2 tight"><label class="field">Partita IVA<input id="foPiva" value="${v('partita_iva')}" inputmode="numeric"></label><label class="field">Indirizzo<input id="foInd" value="${v('indirizzo')}"></label></div>
    <label class="field">Note<input id="foNote" value="${v('note')}" autocomplete="off"></label>
    ${f ? `<label class="check"><input type="checkbox" id="foAtt" ${f.attivo === false ? '' : 'checked'}><span>Fornitore attivo (si può scegliere nei costi)</span></label>` : ''}
    <button class="btn primary" data-act="foOk">${f ? 'Salva le modifiche' : 'Aggiungi il fornitore'}</button>`, { title: f ? fname(f) : 'Nuovo fornitore' });
}
async function fornSave(el, ctx) {
  const v = id => ((document.getElementById(id) || {}).value || '').trim();
  const row = { ragione_sociale: v('foNome'), categoria: F.cat || 'Altro', referente: v('foRef') || null, telefono: v('foTel') || null, email: v('foMail') || null, citta: v('foCitta') || null, partita_iva: v('foPiva') || null, indirizzo: v('foInd') || null, note: v('foNote') || null };
  if (row.ragione_sociale.length < 2) return toast('Scrivi il nome del fornitore.', true);
  const att = document.getElementById('foAtt'); if (att) row.attivo = att.checked;
  el.disabled = true;
  try {
    if (F.id) await patch('fornitori', { id: 'eq.' + F.id }, { ...row, updated_at: new Date().toISOString() });
    else await post('fornitori', { ...row, attivo: true }, 'return=minimal');
    closeSheet(); toast(F.id ? 'Fornitore aggiornato' : 'Fornitore aggiunto'); await load(ctx, true);
  } catch (e) { el.disabled = false; toast(e.message, true); }
}

/* ---------- costo di un viaggio ---------- */
const C = { id: '', cat: '', stato: 'Previsto', met: 'Contanti' };
function tripChoices(sel) {
  const t0 = addDays(today(), -60), seen = new Set(), list = [];
  for (const t of S.trips) { const m = busGroup(t)[0] || t; if (seen.has(m.id) || m.data_partenza < t0) continue; seen.add(m.id); list.push(m); }
  if (sel && !seen.has(sel)) { const t = tripOf(sel); if (t) list.push(t); }
  return list.sort((a, b) => a.data_partenza.localeCompare(b.data_partenza));
}
function costSheet(id, tripId = '') {
  const c = id ? D.costi.find(x => x.id === id) : null;
  Object.assign(C, { id: id || '', cat: c ? c.categoria : '', stato: 'Previsto', met: 'Contanti' });
  const tsel = c ? c.viaggio_id : tripId;
  sheet(`<label class="field">Viaggio<select id="coTrip"><option value="">Scegli il viaggio</option>${tripChoices(tsel).map(t => `<option value="${t.id}" ${t.id === tsel ? 'selected' : ''}>${esc(dateShort(t.data_partenza))}, ${esc(tripName(t))}</option>`).join('')}</select></label>
    <span class="field-l">Che costo è</span><div class="chips">${CATS.map(k => `<button class="chip pick ${C.cat === k ? 'on' : ''}" aria-pressed="${C.cat === k}" data-act="coCat" data-v="${esc(k)}">${esc(k)}</button>`).join('')}</div>
    <label class="field">Descrizione<input id="coDesc" value="${esc(c ? c.descrizione : '')}" placeholder="es. Pranzo 50 persone da Mario" autocomplete="off"></label>
    <div class="row2 tight"><label class="field">Importo (€)<input id="coImp" type="number" inputmode="decimal" min="0" step="0.01" value="${esc(c ? String(num(c.importo_previsto)) : '')}"></label><label class="field">Data<input id="coData" type="date" value="${esc(c ? c.data_costo : today())}"></label></div>
    <label class="field">Fornitore (facoltativo)<select id="coForn"><option value="">Nessuno</option>${D.forn.filter(f => f.attivo !== false).map(f => `<option value="${f.id}" ${c && c.fornitore_id === f.id ? 'selected' : ''}>${esc(fname(f))}${f.categoria ? ', ' + esc(f.categoria) : ''}</option>`).join('')}</select></label>
    <div class="row2 tight"><label class="field">N. documento<input id="coDoc" value="${esc(c && c.numero_documento || '')}" autocomplete="off"></label><label class="field">Note<input id="coNote" value="${esc(c && c.note || '')}" autocomplete="off"></label></div>
    <span class="field-l">È già pagato?</span><div class="seg" role="group" aria-label="Stato">${['Previsto', 'Pagato'].map(s => `<button class="${C.stato === s ? 'on' : ''}" aria-pressed="${C.stato === s}" data-act="coStato" data-v="${s}">${s === 'Previsto' ? 'Da pagare' : 'Pagato'}</button>`).join('')}</div>
    <div id="coMetBox" ${C.stato === 'Pagato' ? '' : 'hidden'}><div class="seg met" role="group" aria-label="Come">${METODI.map(m => `<button class="${C.met === m ? 'on' : ''}" aria-pressed="${C.met === m}" data-act="coMet" data-v="${m}">${m}</button>`).join('')}</div><p class="muted small">Pagato: entra nelle spese (in contanti, dalla tua cassa) e non si modifica più.</p></div>
    <button class="btn primary" data-act="coOk">${c ? 'Salva il costo' : 'Segna il costo'}</button>`, { title: c ? 'Modifica costo' : 'Costo di un viaggio', wide: true });
}
function pick(group, v) { document.querySelectorAll(`#sheet [data-act=${group}]`).forEach(b => { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
async function costSave(el, ctx, override = null) {
  const v = id => ((document.getElementById(id) || {}).value || '').trim();
  const c = override || { viaggio_id: v('coTrip'), fornitore_id: v('coForn') || null, categoria: C.cat, descrizione: v('coDesc') || C.cat, importo_previsto: r2(num(v('coImp'))), stato: C.stato, metodo: C.stato === 'Pagato' ? C.met : null, data_costo: v('coData') || today(), numero_documento: v('coDoc') || null, note: v('coNote') || null };
  if (!c.viaggio_id) return toast('Scegli il viaggio.', true);
  if (!c.categoria || c.categoria.length < 3) return toast('Scegli che costo è.', true);
  if (String(c.descrizione).length < 3) return toast('Scrivi una descrizione.', true);
  if (!(c.importo_previsto > 0)) return toast('Scrivi l’importo.', true);
  if (c.stato === 'Pagato' && c.data_costo > today()) return toast('Un pagamento non può avere una data futura.', true);
  el.disabled = true;
  try {
    await rpc('dg11_salva_costo_viaggio_v1', { p_id: (override && override.id) || C.id || uuid(), p_dati: c });
    closeSheet(); toast(c.stato === 'Pagato' ? 'Costo pagato: è nelle spese' : 'Costo segnato'); await load(ctx, true);
  } catch (e) { el.disabled = false; toast(/CASSA_GIA_CHIUSA/.test(e.message) ? 'La tua cassa di quel giorno è già chiusa: usa la data di oggi.' : /NON_AUTORIZZATO/.test(e.message) ? 'Non hai il permesso di segnare costi.' : e.message, true); }
}
function paySheet(id) {
  const c = D.costi.find(x => x.id === id); if (!c) return;
  C.id = id; C.met = 'Contanti';
  sheet(`<p class="nb-trip"><b>${esc(c.descrizione)}</b>: ${eur(c.importo_previsto)}</p>
    <div class="seg met" role="group" aria-label="Come hai pagato">${METODI.map(m => `<button class="${C.met === m ? 'on' : ''}" aria-pressed="${C.met === m}" data-act="coMet" data-v="${m}">${m}</button>`).join('')}</div>
    <label class="field">Data del pagamento<input id="cpData" type="date" value="${today()}" max="${today()}"></label>
    <p class="muted small">Il costo entra nelle spese dell’Economia${'' /* contanti */} e non si modifica più.</p>
    <button class="btn primary" data-act="coPayOk">Segna pagato</button>`, { title: 'Costo pagato' });
}
export const actions = {
  foReload(el, ctx) { D.forn = null; D.error = ''; load(ctx, true); },
  foTab(el, ctx) { V.tab = el.dataset.v; ctx.render(); },
  foNew() { fornSheet(''); }, foEdit(el) { return fornSheet(el.dataset.id); },
  foCat(el) { F.cat = F.cat === el.dataset.v ? '' : el.dataset.v; pick('foCat', F.cat); },
  foOk(el, ctx) { return fornSave(el, ctx); },
  coNew(el) { costSheet('', el.dataset.t || ''); }, coEdit(el) { return costSheet(el.dataset.id); },
  coCat(el) { C.cat = el.dataset.v; pick('coCat', C.cat); },
  coStato(el) { C.stato = el.dataset.v; pick('coStato', C.stato); const b = document.getElementById('coMetBox'); if (b) b.hidden = C.stato !== 'Pagato'; },
  coMet(el) { C.met = el.dataset.v; pick('coMet', C.met); },
  coOk(el, ctx) { return costSave(el, ctx); },
  coPay(el) { return paySheet(el.dataset.id); },
  coPayOk(el, ctx) {
    const c = D.costi.find(x => x.id === C.id); if (!c) return;
    const d = (document.getElementById('cpData') || {}).value || today();
    costSave(el, ctx, { id: c.id, viaggio_id: c.viaggio_id, fornitore_id: c.fornitore_id, categoria: c.categoria, descrizione: c.descrizione, importo_previsto: num(c.importo_previsto), stato: 'Pagato', metodo: C.met, data_costo: d, numero_documento: c.numero_documento, note: c.note });
  }
};
export const inputs = { foq(el, ctx) { V.q = el.value; ctx.render({ keepFocus: el }); } };
