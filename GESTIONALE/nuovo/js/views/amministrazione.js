/* AMMINISTRAZIONE: chi può entrare nel gestionale e cosa può fare. Solo da guardare:
   password e ruoli non si cambiano da qui (come deciso: si cambiano solo in casi estremi, a parte).
   La tabella dei permessi segue la stessa regola del database (dg_private.has_permission). */
import { get, auth } from '../api.js';
import { esc, titleCase, whenIt } from '../util.js';
import { ic, empty } from '../ui.js';

const AREE = [['operazioni', 'Gite e prenotazioni'], ['cassa', 'Soldi e cassa'], ['crm', 'Clienti e CRM'], ['flotta', 'Bus'], ['documenti', 'Documenti'], ['admin', 'Amministrazione']];
const AZ = [['read', 'vede'], ['write', 'modifica'], ['delete', 'cancella']];
const RUOLI = { admin: 'Amministratore', operatore: 'Operatore', cassa: 'Cassa', lettura: 'Solo lettura' };
export function can(o, mod, act) {
  const ex = o.permessi && o.permessi[mod] && o.permessi[mod][act]; if (ex != null) return ex === true || ex === 'true';
  const r = o.ruolo;
  if (r === 'admin') return true;
  if (act === 'read') { if (r === 'lettura') return mod !== 'admin'; if (r === 'operatore') return ['operazioni', 'cassa', 'flotta', 'crm', 'documenti'].includes(mod); if (r === 'cassa') return ['operazioni', 'cassa', 'crm', 'documenti'].includes(mod); }
  if (r === 'operatore') return ['operazioni', 'cassa', 'flotta', 'crm', 'documenti'].includes(mod);
  if (r === 'cassa') return ['cassa', 'crm', 'documenti'].includes(mod);
  return false;
}
const D = { ops: null, error: '' };
async function load(ctx) {
  try { D.ops = await get('operatori_gestionale', { select: 'user_id,username,nome,attivo,ruolo,permessi,ultimo_accesso_at', order: 'nome.asc' }) || []; }
  catch (e) { D.error = e.message; D.ops = (auth.all || []).map(o => ({ ...o, permessi: {} })); }
  ctx.render();
}
export const title = 'Amministrazione';
export function render(params, ctx) {
  if (!D.ops) { load(ctx); }
  const ops = D.ops || auth.all || [];
  return `<div class="page amministrazione">
    <a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>Amministrazione</h1><p>Chi entra nel gestionale e cosa può fare</p></div></header>
    <section class="card"><h3>Operatori</h3>${ops.length ? `<ul class="ad-ops">${ops.map(o => `<li class="${o.attivo === false ? 'off' : ''}"><span class="avatar">${esc(String(o.nome || o.username || '?').slice(0, 1).toUpperCase())}</span><span><b>${esc(titleCase(o.nome || o.username))}${auth.me && auth.me.user_id === o.user_id ? ' <small class="muted">(sei tu)</small>' : ''}</b><small>${esc(o.username || '')}${o.username ? ', ' : ''}${esc(RUOLI[o.ruolo] || o.ruolo || '')}${o.attivo === false ? ', non attivo' : ''}</small><small class="muted">${o.ultimo_accesso_at ? 'ultimo accesso ' + esc(whenIt(o.ultimo_accesso_at)) : ''}</small></span></li>`).join('')}</ul>` : empty('Nessun operatore')}
      <p class="muted small">Password e ruoli restano quelli di adesso: da qui non si cambiano.</p></section>
    <section class="card"><h3>Cosa può fare ognuno</h3><div class="tbl-wrap"><table class="tbl ad-perm"><thead><tr><th>Area</th>${ops.filter(o => o.attivo !== false).map(o => `<th>${esc(titleCase(String(o.nome || o.username).split(' ')[0]))}</th>`).join('')}</tr></thead>
      <tbody>${AREE.map(([k, l]) => `<tr><td><b>${esc(l)}</b></td>${ops.filter(o => o.attivo !== false).map(o => { const ok = AZ.filter(([a]) => can(o, k, a)).map(([, w]) => w); return `<td>${ok.length === 3 ? '<span class="chip ok">tutto</span>' : ok.length ? esc(ok.join(', ')) : '<span class="muted">no</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div></section>
    <section class="card"><h3>Sicurezza e dati</h3><div class="ad-links">
      <a class="li-btn" href="#/sentinella">${ic('check')}<span><b>Sentinella</b><small>Controlli sui dati e chi ha fatto cosa</small></span></a>
      <a class="li-btn" href="#/backup">${ic('down')}<span><b>Backup e esportazione</b><small>CSV per Excel e copia di sicurezza</small></span></a>
      <a class="li-btn" href="#/impostazioni">${ic('grid')}<span><b>Impostazioni</b><small>Accesso, aspetto, avvisi sul telefono</small></span></a>
    </div></section>
  </div>`;
}
export const actions = {};
