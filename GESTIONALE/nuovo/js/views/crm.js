/* CLIENTI E CRM: le cose da fare con i clienti (richiamare, mandare un preventivo, ricordare una gita),
   la lista d'attesa di tutte le partenze in un posto solo e «Nuovo cliente».
   Come «CRM Clienti» della versione web: stessa tabella crm_attivita, stessi stati (Aperta, Completata, Annullata). */
import { S, tripById, tripName, busGroup, waitName, tripStats } from '../data.js';
import { get, post, patch } from '../api.js';
import { esc, today, addDays, dateShort, plural, titleCase, telHref, whenIt, daysBetween } from '../util.js';
import { ic, sheet, closeSheet, toast, empty } from '../ui.js';
import { waHref } from '../messaggi.js';
import { newClientSheet, nuovoClienteActions } from '../nuovocliente.js';

const TIPI = ['Richiamare', 'Preventivo', 'WhatsApp', 'Follow-up', 'Altro'];
const PRIO = [['Bassa', 'Bassa'], ['Normale', 'Normale'], ['Alta', 'Urgente']];
const D = { list: null, loading: false, error: '' };
const V = { tab: 'dafare', fatte: false };
async function load(ctx, force = false) {
  if (D.loading || (D.list && !force)) return;
  D.loading = true; D.error = '';
  try { D.list = await get('crm_attivita', { select: '*', order: 'created_at.desc', limit: '1000' }) || []; }
  catch (e) { D.error = e.message; }
  D.loading = false; if (ctx) ctx.render();
}
const open = a => a.stato === 'Aperta';
const due = a => a.scadenza ? daysBetween(today(), a.scadenza) : null;

export const title = 'Clienti e CRM';
export function render(params, ctx) {
  if (params && params.tab && V.hash !== location.hash) { V.hash = location.hash; if (['dafare', 'attesa'].includes(params.tab)) V.tab = params.tab; }
  if (!D.list && !D.error) load(ctx);
  const head = `<a class="back-menu" href="#/clienti">${ic('back')} Clienti</a>
    <header class="page-head"><div><h1>Clienti e CRM</h1><p>Le cose da fare con i clienti e chi aspetta un posto</p></div>
      <div class="head-acts"><button class="btn ghost" data-act="crmCliente">${ic('plus')} Nuovo cliente</button><button class="btn primary" data-act="crmNew">${ic('plus')} Cosa da fare</button></div></header>`;
  const openN = (D.list || []).filter(open).length, waitN = S.wait.length;
  const nav = `<nav class="tabs" role="tablist">${[['dafare', 'Da fare', openN], ['attesa', 'Lista d’attesa', waitN]].map(([k, l, n]) => `<button role="tab" aria-selected="${V.tab === k}" class="${V.tab === k ? 'on' : ''}" data-act="crmTab" data-v="${k}">${l} <small>${n}</small></button>`).join('')}</nav>`;
  let body = '';
  if (V.tab === 'attesa') {
    const groups = new Map();
    for (const w of S.wait) { const t = tripById(w.viaggio_id); if (!t) continue; const m = busGroup(t)[0] || t; if (!groups.has(m.id)) groups.set(m.id, { m, ws: [] }); groups.get(m.id).ws.push(w); }
    const gs = [...groups.values()].sort((a, b) => a.m.data_partenza.localeCompare(b.m.data_partenza));
    body = gs.length ? gs.map(({ m, ws }) => { const free = busGroup(m).reduce((a, t) => a + Math.max(0, tripStats(t).free || 0), 0); return `<section class="card cr-trip"><header class="sec-row"><h3>${esc(tripName(m))} <small>${esc(dateShort(m.data_partenza))}</small></h3><span class="chip ${free > 0 ? 'ok' : ''}">${free > 0 ? plural(free, 'posto libero', 'posti liberi') : 'pieno'}</span></header>
      <ul class="cr-list">${ws.map(w => { const wa = waHref(w.telefono, `Buongiorno ${waitName(w).split(' ')[0]}, si è liberato un posto per ${tripName(m)} del ${dateShort(m.data_partenza)}. Lo vuole ancora? DELGROSSO Viaggi`); return `<li><a href="#/viaggio/${w.viaggio_id}?tab=passeggeri"><b>${esc(waitName(w))}</b><small>${plural(Number(w.posti) || 1, 'posto', 'posti')}${w.fermata_partenza ? ', da ' + esc(w.fermata_partenza) : ''}, in attesa da ${esc(whenIt(w.created_at))}${w.contattato_at ? ', già sentito' : ''}</small></a>
        ${w.telefono ? `<a class="call" href="${esc(telHref(w.telefono))}" aria-label="Chiama ${esc(waitName(w))}">${ic('phone')}</a>` : ''}${wa && free > 0 ? `<a class="btn wa small" href="${esc(wa)}" target="_blank" rel="noopener">${ic('chat')} Posto libero</a>` : ''}</li>`; }).join('')}</ul></section>`; }).join('')
      : empty('Nessuno in lista d’attesa', 'Quando una gita è piena, chi chiama si mette in lista dalla scheda Passeggeri della gita; dal sito arriva da solo.');
  } else if (!D.list) body = D.error ? `${empty('Non riesco a caricare', D.error)}<button class="btn ghost" data-act="crmReload">${ic('refresh')} Riprova</button>` : '<div class="boot inline"><p>Carico</p></div>';
  else {
    const list = D.list.filter(a => V.fatte ? !open(a) : open(a)).sort((a, b) => V.fatte ? String(b.completata_at || b.updated_at).localeCompare(String(a.completata_at || a.updated_at)) : (a.scadenza || '9999').localeCompare(b.scadenza || '9999') || PRIO.findIndex(p => p[0] === b.priorita) - PRIO.findIndex(p => p[0] === a.priorita));
    body = `<div class="filters" role="group" aria-label="Quali"><button class="${!V.fatte ? 'on' : ''}" aria-pressed="${!V.fatte}" data-act="crmFatte" data-v="0">Da fare</button><button class="${V.fatte ? 'on' : ''}" aria-pressed="${V.fatte}" data-act="crmFatte" data-v="1">Già fatte</button></div>
      ${list.length ? `<ul class="cr-list cr-todo">${list.map(a => { const d = due(a), t = a.viaggio_id && tripById(a.viaggio_id); return `<li class="${a.priorita === 'Alta' ? 'hi' : ''} ${open(a) && d != null && d < 0 ? 'late' : ''}">
        ${open(a) ? `<button class="cr-tick" data-act="crmDone" data-id="${a.id}" aria-label="Fatto: ${esc(a.oggetto)}"></button>` : `<span class="cr-tick done" aria-hidden="true">${ic('check')}</span>`}
        <button class="cr-main" data-act="crmEdit" data-id="${a.id}"><b>${esc(a.oggetto)}</b><small>${esc([a.tipo !== 'Follow-up' ? a.tipo : '', a.nome_cliente ? titleCase(a.nome_cliente) : '', t ? tripName(t) + ' ' + dateShort(t.data_partenza) : ''].filter(Boolean).join(', '))}</small>${a.note ? `<small class="muted">${esc(a.note)}</small>` : ''}</button>
        <span class="cr-when">${open(a) ? (d == null ? '' : d < 0 ? `<span class="chip none">in ritardo</span>` : d === 0 ? '<span class="chip part">oggi</span>' : d === 1 ? '<span class="chip part">domani</span>' : `<small>${esc(dateShort(a.scadenza))}</small>`) : `<small>${a.stato === 'Annullata' ? 'annullata' : 'fatta ' + esc(whenIt(a.completata_at || a.updated_at))}</small>`}</span></li>`; }).join('')}</ul>`
        : empty(V.fatte ? 'Nessuna cosa fatta' : 'Niente da fare', V.fatte ? '' : 'Segna chi richiamare, a chi mandare un preventivo o cosa ricordare: lo ritrovi qui con la data.')}`;
  }
  return `<div class="page crm">${head}${nav}${body}</div>`;
}

const F = { id: '', tipo: 'Richiamare', prio: 'Normale' };
function pick(group, v) { document.querySelectorAll(`#sheet [data-act=${group}]`).forEach(b => { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); }
function editSheet(id) {
  const a = id ? (D.list || []).find(x => x.id === id) : null;
  Object.assign(F, { id: id || '', tipo: a ? a.tipo : 'Richiamare', prio: a ? a.priorita : 'Normale' });
  const t0 = today(), seen = new Set(), trips = [];
  for (const t of S.trips) { const m = busGroup(t)[0] || t; if (!seen.has(m.id) && m.data_partenza >= t0) { seen.add(m.id); trips.push(m); } }
  sheet(`<span class="field-l">Cosa</span><div class="chips">${TIPI.map(k => `<button class="chip pick ${F.tipo === k ? 'on' : ''}" aria-pressed="${F.tipo === k}" data-act="crmTipo" data-v="${k}">${k}</button>`).join('')}</div>
    <label class="field">Cosa fare<input id="crOgg" value="${esc(a ? a.oggetto : '')}" placeholder="es. Richiamare per la gita a Napoli" autocomplete="off"></label>
    <div class="row2 tight"><label class="field">Cliente<input id="crNome" value="${esc(a && a.nome_cliente || '')}" list="crNomi" autocomplete="off"></label><label class="field">Entro il<input id="crData" type="date" value="${esc(a ? a.scadenza || '' : addDays(today(), 1))}"></label></div>
    <datalist id="crNomi">${[...new Set(S.bookings.map(b => titleCase(b.cliente_nome || b.cliente || '')).filter(Boolean))].slice(0, 400).map(n => `<option value="${esc(n)}">`).join('')}</datalist>
    <label class="field">Gita (facoltativa)<select id="crTrip"><option value="">Nessuna</option>${trips.sort((x, y) => x.data_partenza.localeCompare(y.data_partenza)).map(t => `<option value="${t.id}" ${a && a.viaggio_id === t.id ? 'selected' : ''}>${esc(dateShort(t.data_partenza))}, ${esc(tripName(t))}</option>`).join('')}</select></label>
    <label class="field">Note<input id="crNote" value="${esc(a && a.note || '')}" autocomplete="off"></label>
    <span class="field-l">Quanto è urgente</span><div class="seg" role="group" aria-label="Urgenza">${PRIO.map(([k, l]) => `<button class="${F.prio === k ? 'on' : ''}" aria-pressed="${F.prio === k}" data-act="crmPrio" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="sheet-acts"><button class="btn primary" data-act="crmOk">${a ? 'Salva' : 'Aggiungi'}</button>${a && open(a) ? `<button class="btn ghost" data-act="crmCancel" data-id="${a.id}">Non serve più</button>` : a ? `<button class="btn ghost" data-act="crmReopen" data-id="${a.id}">Riapri</button>` : ''}</div>`, { title: a ? 'Cosa da fare' : 'Nuova cosa da fare' });
}
async function setStato(id, stato, ctx) {
  const now = new Date().toISOString();
  const a = (D.list || []).find(x => x.id === id); if (a) Object.assign(a, { stato, completata_at: stato === 'Completata' ? now : null, updated_at: now });
  ctx.render();
  try { await patch('crm_attivita', { id: 'eq.' + id }, { stato, completata_at: stato === 'Completata' ? now : null, updated_at: now }); toast(stato === 'Completata' ? 'Fatto' : stato === 'Aperta' ? 'Riaperta' : 'Tolta'); }
  catch (e) { toast(e.message, true); load(ctx, true); }
}
export const actions = {
  ...nuovoClienteActions,
  crmTab(el, ctx) { V.tab = el.dataset.v; ctx.render(); },
  crmFatte(el, ctx) { V.fatte = el.dataset.v === '1'; ctx.render(); },
  crmReload(el, ctx) { D.error = ''; load(ctx, true); },
  crmCliente() { newClientSheet(); },
  crmNew() { editSheet(''); }, crmEdit(el) { return editSheet(el.dataset.id); },
  crmTipo(el) { F.tipo = el.dataset.v; pick('crmTipo', F.tipo); },
  crmPrio(el) { F.prio = el.dataset.v; pick('crmPrio', F.prio); },
  async crmOk(el, ctx) {
    const v = id => ((document.getElementById(id) || {}).value || '').trim();
    const row = { tipo: F.tipo, oggetto: v('crOgg') || (F.tipo + (v('crNome') ? ' ' + v('crNome') : '')), nome_cliente: v('crNome') || null, scadenza: v('crData') || null, viaggio_id: v('crTrip') || null, note: v('crNote') || null, priorita: F.prio };
    if (row.oggetto.length < 3) return toast('Scrivi cosa fare.', true);
    el.disabled = true;
    try {
      if (F.id) await patch('crm_attivita', { id: 'eq.' + F.id }, { ...row, updated_at: new Date().toISOString() });
      else await post('crm_attivita', { ...row, stato: 'Aperta' }, 'return=minimal');
      closeSheet(); toast(F.id ? 'Salvato' : 'Aggiunto alle cose da fare'); await load(ctx, true);
    } catch (e) { el.disabled = false; toast(/permission|policy|42501/i.test(e.message) ? 'Non hai il permesso per il CRM.' : e.message, true); }
  },
  crmDone(el, ctx) { return setStato(el.dataset.id, 'Completata', ctx); },
  crmCancel(el, ctx) { closeSheet(); setStato(el.dataset.id, 'Annullata', ctx); },
  crmReopen(el, ctx) { closeSheet(); setStato(el.dataset.id, 'Aperta', ctx); }
};
