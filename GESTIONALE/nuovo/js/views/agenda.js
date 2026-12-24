/* AGENDA: viaggi, noleggi, scadenze e attività in un calendario solo, come «Agenda» e «Agenda completa» della versione web.
   Le attività e le scadenze sono quelle di sempre (attivita_gestionale, scadenze_gestionale): si aggiungono,
   si segnano fatte e si riaprono. «Agenda completa» mostra anche quelle già fatte, senza limiti di data. */
import { S, tripName, tripGroups, groupStats } from '../data.js';
import { get, post, patch } from '../api.js';
import { esc, today, addDays, dateLong, dateShort, titleCase, plural, eur, num, fold } from '../util.js';
import { ic, sheet, closeSheet, toast, empty } from '../ui.js';

const KINDS = [['tutto', 'Tutto'], ['viaggi', 'Viaggi'], ['noleggi', 'Noleggi'], ['scadenze', 'Scadenze'], ['attivita', 'Attività']];
const PERIODS = [['prossimi', 'Da oggi in poi'], ['oggi', 'Oggi'], ['7', 'Prossimi 7 giorni'], ['mese', 'Questo mese'], ['scaduti', 'Scaduti'], ['tutte', 'Tutte le date']];
const V = { k: 'tutto', p: 'prossimi', done: false, q: '', att: null, sca: null, nol: null, err: '', busy: false, at: 0, hash: '' };
const D = { prio: 'normale', kind: 'attivita' };

async function load(ctx, force = false) {
  if (V.busy || (!force && V.att && Date.now() - V.at < 60000)) return;
  V.busy = true; V.err = '';
  try {
    const [a, s, n] = await Promise.all([
      get('attivita_gestionale', { select: 'id,titolo,descrizione,stato,priorita,scadenza,riferimento_tipo,riferimento_id,assegnata_a,created_at,completata_at', order: 'scadenza.asc.nullsfirst', limit: '2000' }),
      get('scadenze_gestionale', { select: 'id,titolo,descrizione,tipo,stato,priorita,data_scadenza,viaggio_id,importo,note,created_at,completata_at', order: 'data_scadenza.asc', limit: '2000' }),
      get('noleggi_bus', { select: 'id,referente,azienda,tratta_partenza,tratta_destinazione,data_partenza,ora_partenza,data_ritorno,passeggeri,stato_noleggio,archiviato_at', archiviato_at: 'is.null', order: 'data_partenza.asc', limit: '2000' }).catch(() => [])
    ]);
    V.att = a || []; V.sca = s || []; V.nol = n || []; V.at = Date.now();
  } catch (e) { V.err = e.message; }
  V.busy = false; if (ctx) ctx.render();
}
const isDone = x => !!x.completata_at || /complet|fatt|chius|risolt/i.test(String(x.stato || ''));

function events() {
  const t0 = today(), out = [];
  for (const g of tripGroups(S.trips)) { const st = groupStats(g.buses);
    out.push({ k: 'viaggi', date: g.main.data_partenza, title: tripName(g.main), sub: `${st.pax}/${st.cap} posti${g.buses.length > 1 ? ', ' + g.buses.length + ' bus' : ''}`, go: '#/viaggio/' + g.main.id, done: g.main.data_partenza < t0 }); }
  for (const r of V.nol || []) if (r.data_partenza && !/annull/i.test(String(r.stato_noleggio || '')))
    out.push({ k: 'noleggi', date: String(r.data_partenza).slice(0, 10), title: titleCase(r.referente || r.azienda || 'Noleggio'), sub: [r.tratta_partenza, r.tratta_destinazione].filter(Boolean).map(titleCase).join(' → ') + (r.passeggeri ? ', ' + plural(num(r.passeggeri), 'passeggero', 'passeggeri') : '') + (r.stato_noleggio ? ', ' + String(r.stato_noleggio).toLowerCase() : ''), go: '#/altro?tab=noleggi', done: String(r.data_partenza).slice(0, 10) < t0 });
  for (const x of V.sca || []) out.push({ k: 'scadenze', id: x.id, tbl: 'scadenze_gestionale', date: x.data_scadenza || '', title: titleCase(x.titolo || x.tipo || 'Scadenza'), sub: [x.tipo, x.descrizione, x.importo ? eur(x.importo) : ''].filter(Boolean).join(', '), alta: /alta|urgent/i.test(x.priorita), done: isDone(x), doneAt: x.completata_at });
  for (const x of V.att || []) out.push({ k: 'attivita', id: x.id, tbl: 'attivita_gestionale', date: x.scadenza || '', title: x.titolo || 'Attività', sub: [x.descrizione, x.assegnata_a ? 'per ' + titleCase(x.assegnata_a) : ''].filter(Boolean).join(', '), alta: /alta|urgent/i.test(x.priorita), done: isDone(x), doneAt: x.completata_at });
  return out;
}
function filtered() {
  const t0 = today(), mese = t0.slice(0, 7), q = fold(V.q.trim());
  return events().filter(e => {
    if (V.k !== 'tutto' && e.k !== V.k) return false;
    const editable = e.k === 'scadenze' || e.k === 'attivita';
    if (!V.done && editable && e.done) return false;
    if (q && !fold(e.title + ' ' + e.sub).includes(q)) return false;
    const d = e.date;
    if (V.p === 'tutte') return true;
    if (!d) return editable && !e.done && V.p !== 'scaduti' ? true : V.p === 'prossimi' && editable;
    if (V.p === 'prossimi') return d >= t0 || (editable && !e.done);
    if (V.p === 'oggi') return d === t0;
    if (V.p === '7') return d >= t0 && d <= addDays(t0, 6);
    if (V.p === 'mese') return d.startsWith(mese);
    if (V.p === 'scaduti') return d < t0 && editable && !e.done;
    return true;
  }).sort((a, b) => (a.date || '0000').localeCompare(b.date || '0000') || a.k.localeCompare(b.k));
}
const ICON = { viaggi: 'bus', noleggi: 'bus', scadenze: 'alert', attivita: 'check' };
const LABEL = { viaggi: 'Viaggio', noleggi: 'Noleggio', scadenze: 'Scadenza', attivita: 'Attività' };

export function render(params, ctx) {
  if (V.hash !== location.hash) { V.hash = location.hash; V.done = !!(params && params.tutto); if (V.done) V.p = 'tutte'; else if (V.p === 'tutte' && !(params && params.p)) V.p = 'prossimi'; }
  load(ctx);
  const head = `<a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>${V.done ? 'Agenda completa' : 'Agenda'}</h1><p>Viaggi, noleggi, scadenze e attività${V.done ? ', anche quelle già fatte' : ''}</p></div>
    <div class="ag-new"><button class="btn primary" data-act="agNew" data-v="attivita">${ic('plus')} Nuova attività</button><button class="btn ghost" data-act="agNew" data-v="scadenze">${ic('plus')} Nuova scadenza</button></div></header>`;
  if (V.err) return `<div class="page agenda">${head}${empty('Agenda non disponibile', V.err)}<button class="btn ghost" data-act="agReload">${ic('refresh')} Riprova</button></div>`;
  if (!V.att) return `<div class="page agenda">${head}<div class="boot inline"><p>Carico l’agenda</p></div></div>`;
  const list = filtered(), t0 = today();
  const open = events().filter(e => (e.k === 'attivita' || e.k === 'scadenze') && !e.done), late = open.filter(e => e.date && e.date < t0);
  const days = new Map(); for (const e of list) { const k = e.date || ''; if (!days.has(k)) days.set(k, []); days.get(k).push(e); }
  return `<div class="page agenda">${head}
    ${late.length ? `<div class="banner warn-b">${ic('alert')}<span><b>${plural(late.length, 'cosa scaduta', 'cose scadute')}</b> da fare: ${late.slice(0, 3).map(e => esc(e.title)).join(', ')}${late.length > 3 ? '…' : ''}</span><button class="btn ghost small" data-act="agP" data-v="scaduti">Vedi</button></div>` : ''}
    <div class="toolbar"><label class="search">${ic('search')}<input type="search" data-input="agQ" value="${esc(V.q)}" placeholder="Cerca nell’agenda" aria-label="Cerca nell’agenda"></label></div>
    <div class="filters" role="group" aria-label="Cosa">${KINDS.map(([k, l]) => `<button class="${V.k === k ? 'on' : ''}" aria-pressed="${V.k === k}" data-act="agK" data-v="${k}">${l}</button>`).join('')}</div>
    <div class="filters" role="group" aria-label="Quando">${PERIODS.map(([k, l]) => `<button class="${V.p === k ? 'on' : ''}" aria-pressed="${V.p === k}" data-act="agP" data-v="${k}">${l}</button>`).join('')}
      <button class="${V.done ? 'on' : ''}" aria-pressed="${V.done}" data-act="agDone">Anche le fatte</button></div>
    ${list.length ? [...days].map(([d, es]) => `<section class="ag-day${d === t0 ? ' today' : d && d < t0 ? ' past' : ''}"><h3>${d ? esc(dateLong(d)) + (d === t0 ? ' · oggi' : '') : 'Senza data'}</h3><ul class="ag-list">${es.map(e => `<li class="ag-ev ${e.k}${e.done ? ' done' : ''}${e.alta ? ' alta' : ''}">
        <span class="ag-ic">${ic(ICON[e.k])}</span>
        ${e.go ? `<a class="ag-t" href="${e.go}">` : '<span class="ag-t">'}<small>${LABEL[e.k]}${e.alta ? ' · priorità alta' : ''}${e.done && e.doneAt ? ' · fatta il ' + esc(dateShort(String(e.doneAt).slice(0, 10))) : e.done && e.id ? ' · fatta' : ''}</small><b>${esc(e.title)}</b>${e.sub ? `<span>${esc(e.sub)}</span>` : ''}${e.go ? '</a>' : '</span>'}
        ${e.id ? (e.done ? `<button class="btn ghost small" data-act="agRe" data-id="${e.id}" data-t="${e.tbl}">Riapri</button>` : `<button class="btn ghost small" data-act="agOk" data-id="${e.id}" data-t="${e.tbl}">${ic('check')} Fatta</button>`) : ''}
      </li>`).join('')}</ul></section>`).join('') : empty('Niente in agenda con questi filtri.')}
    <p class="muted small">${plural(open.length, 'attività o scadenza aperta', 'attività e scadenze aperte')}. Le scadenze dei bus (assicurazione, revisione…) sono in Gestione flotta.</p>
  </div>`;
}
export const title = 'Agenda';

function newSheet(kind) {
  D.kind = kind; D.prio = 'normale';
  sheet(`<label class="field">${kind === 'attivita' ? 'Cosa c’è da fare' : 'Scadenza'}<input id="agTit" autocomplete="off" placeholder="${kind === 'attivita' ? 'es. chiamare l’hotel di Napoli' : 'es. estintori bus GT'}"></label>
    ${kind === 'scadenze' ? '<label class="field">Tipo (facoltativo)<input id="agTipo" autocomplete="off" placeholder="es. Estintori, amministrativa"></label>' : ''}
    <label class="field">Note (facoltative)<input id="agDesc" autocomplete="off"></label>
    <label class="field">${kind === 'attivita' ? 'Entro il (facoltativo)' : 'Data di scadenza'}<input id="agData" type="date" value="${kind === 'scadenze' ? addDays(today(), 7) : ''}"></label>
    ${kind === 'scadenze' ? '<label class="field">Importo (facoltativo, €)<input id="agImp" type="number" inputmode="decimal" min="0" step="0.01"></label>' : ''}
    <div class="seg" role="group" aria-label="Priorità"><button class="on" aria-pressed="true" data-act="agPrio" data-v="normale">Normale</button><button aria-pressed="false" data-act="agPrio" data-v="alta">Alta</button></div>
    <button class="btn primary" data-act="agSave">${kind === 'attivita' ? 'Aggiungi l’attività' : 'Aggiungi la scadenza'}</button>`, { title: kind === 'attivita' ? 'Nuova attività' : 'Nuova scadenza' });
  const f = document.getElementById('agTit'); if (f) f.focus();
}
async function setDone(el, ctx, done) {
  el.disabled = true;
  try {
    await patch(el.dataset.t, { id: 'eq.' + el.dataset.id }, done ? { stato: 'completata', completata_at: new Date().toISOString() } : { stato: 'aperta', completata_at: null });
    const list = el.dataset.t === 'attivita_gestionale' ? V.att : V.sca, x = list.find(r => r.id === el.dataset.id);
    if (x) { x.stato = done ? 'completata' : 'aperta'; x.completata_at = done ? new Date().toISOString() : null; }
    toast(done ? 'Segnata come fatta' : 'Riaperta'); ctx.render();
  } catch (e) { el.disabled = false; toast(e.message, true); }
}
export const actions = {
  agK(el, ctx) { V.k = el.dataset.v; ctx.render(); },
  agP(el, ctx) { V.p = el.dataset.v; ctx.render(); },
  agDone(el, ctx) { V.done = !V.done; ctx.render(); },
  agReload(el, ctx) { load(ctx, true); },
  agNew(el) { newSheet(el.dataset.v); },
  agPrio(el) { D.prio = el.dataset.v; document.querySelectorAll('#sheet [data-act=agPrio]').forEach(b => { const on = b === el; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }); },
  agOk(el, ctx) { return setDone(el, ctx, true); },
  agRe(el, ctx) { return setDone(el, ctx, false); },
  async agSave(el, ctx) {
    const v = id => ((document.getElementById(id) || {}).value || '').trim();
    const tit = v('agTit'), data = v('agData');
    if (tit.length < 3) return toast('Scrivi cosa c’è da fare.', true);
    if (D.kind === 'scadenze' && !/^\d{4}-\d{2}-\d{2}$/.test(data)) return toast('Scegli la data di scadenza.', true);
    el.disabled = true;
    try {
      if (D.kind === 'attivita') await post('attivita_gestionale', { titolo: tit, descrizione: v('agDesc') || null, stato: 'aperta', priorita: D.prio, scadenza: data || null }, 'return=minimal');
      else await post('scadenze_gestionale', { titolo: tit, tipo: v('agTipo') || null, descrizione: v('agDesc') || null, stato: 'aperta', priorita: D.prio, data_scadenza: data, importo: v('agImp') ? num(v('agImp')) : null }, 'return=minimal');
      closeSheet(); toast(D.kind === 'attivita' ? 'Attività aggiunta' : 'Scadenza aggiunta'); load(ctx, true);
    } catch (e) { el.disabled = false; toast(e.message, true); }
  }
};
export const inputs = { agQ(el, ctx) { V.q = el.value; ctx.render(); } };
