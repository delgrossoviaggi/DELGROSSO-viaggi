/* WHATSAPP: il numero ufficiale, i numeri dei clienti per creare i gruppi di ogni gita (copia, VCF, CSV)
   e il link del gruppo da mandare a chi accetta. Come «WhatsApp Business» e «Numeri WhatsApp gruppi» della versione web.
   Nessun invio automatico: si apre WhatsApp con il testo pronto e l'operatore preme invia.
   Un link d'invito per ogni bus (salvato sul viaggio di quel bus): ognuno riceve il link del gruppo del suo bus,
   senza salvare i numeri in rubrica e senza API.
   Il link del gruppo si manda solo a chi ha detto sì: il consenso viene registrato (dg_trip_group_consents_v65). */
import { S, tripName, tripGroups, nameOf, active, busNo, myName } from '../data.js';
import { get, post, auth } from '../api.js';
import { esc, today, dateShort, dayWords, plural, num } from '../util.js';
import { ic, sheet, closeSheet, toast, empty } from '../ui.js';
import { csv } from '../legacy.js';

const OFFICIAL = '393208815899';
const V = { trip: '', bus: 'all', sel: new Set(), links: null, cons: null, loading: false, lastTrip: '', applied: '' };

/* numeri come nella versione web: +39 per i cellulari e i fissi italiani, altrimenti serve il prefisso */
function normalize(v) {
  const raw = String(v || '').trim(); let d = raw.replace(/\D/g, '');
  if (!d) return '';
  const intl = raw.startsWith('+') || d.startsWith('00');
  if (d.startsWith('00')) d = d.slice(2);
  if (!intl) { if (/^3\d{9}$/.test(d)) d = '39' + d; else if (/^0\d{8,10}$/.test(d)) d = '39' + d; else if (!/^39\d{9,12}$/.test(d)) return ''; }
  return /^[1-9]\d{8,14}$/.test(d) ? d : '';
}
const groupsAll = () => {
  const t0 = today(), gs = tripGroups(S.trips);
  return gs.sort((a, b) => { const fa = a.main.data_partenza >= t0 ? 0 : 1, fb = b.main.data_partenza >= t0 ? 0 : 1; return fa - fb || (fa ? b.main.data_partenza.localeCompare(a.main.data_partenza) : a.main.data_partenza.localeCompare(b.main.data_partenza)); });
};
const currentGroup = () => groupsAll().find(g => g.main.id === V.trip) || groupsAll()[0] || null;

function read(g) {
  const buses = g.buses.filter(t => V.bus === 'all' || t.id === V.bus), map = new Map(), missing = [];
  let pax = 0, count = 0;
  for (const t of buses) for (const b of S.bookings.filter(x => x.viaggio_id === t.id && active(x) && !x.riserva_aziendale)) {
    count++; pax += Math.max(0, num(b.posti));
    const phone = normalize(b.telefono);
    if (!phone) { missing.push({ b, t }); continue; }
    let it = map.get(phone); if (!it) { it = { phone, names: [], bus: [], trips: [], stops: [], books: [], seats: 0 }; map.set(phone, it); }
    if (!it.names.includes(nameOf(b))) it.names.push(nameOf(b));
    const bl = 'Bus ' + busNo(t); if (!it.bus.includes(bl)) it.bus.push(bl); if (!it.trips.includes(t)) it.trips.push(t);
    if (b.fermata_partenza && !it.stops.includes(b.fermata_partenza)) it.stops.push(b.fermata_partenza);
    it.seats += Math.max(0, num(b.posti)); it.books.push(b);
  }
  return { items: [...map.values()].sort((a, b) => a.names[0].localeCompare(b.names[0], 'it')), missing, pax, count };
}

async function loadLinks(ctx) {
  if (V.loading) return; V.loading = true;
  try {
    const [l, c] = await Promise.all([get('dg_whatsapp_trip_invites_v61', { select: 'trip_id,invite_url,updated_at' }).catch(() => []), get('dg_trip_group_consents_v65', { select: 'booking_id,trip_id,accepted_at,revoked_at' }).catch(() => [])]);
    V.links = new Map((l || []).filter(x => x.invite_url).map(x => [x.trip_id, x.invite_url])); V.cons = c || [];
  } catch { V.links = new Map(); V.cons = []; }
  V.loading = false; if (ctx) ctx.render();
}
/* il link d'invito di un bus: ogni bus ha il suo gruppo (con un bus solo è il link della gita) */
const linkOfBus = t => (V.links && t && V.links.get(t.id)) || '';
const consented = b => (V.cons || []).some(x => x.booking_id === b.id && !x.revoked_at);
const invited = x => x.books.some(consented);
/* i link che riceve un numero: quelli dei bus su cui ha posti */
const linksOf = x => x.trips.map(t => ({ t, url: linkOfBus(t) })).filter(l => l.url);

export function render(params, ctx) {
  if (params && params.sez && V.hash !== location.hash) { V.hash = location.hash; setTimeout(() => { const el = document.getElementById('wa-numeri'); if (el) el.scrollIntoView(); }, 30); }
  if (params && params.trip && V.applied !== location.hash) { V.applied = location.hash; V.trip = params.trip; V.lastTrip = params.trip; V.sel.clear(); V.bus = params.bus || 'all'; }
  if (!V.links) loadLinks(ctx);
  const gs = groupsAll(), g = currentGroup();
  if (g && V.trip !== g.main.id) V.trip = g.main.id;
  if (V.lastTrip !== V.trip) { V.sel.clear(); V.lastTrip = V.trip; V.bus = 'all'; }
  const r = g ? read(g) : { items: [], missing: [], pax: 0, count: 0 };
  for (const p of [...V.sel]) if (!r.items.some(x => x.phone === p)) V.sel.delete(p);
  const multi = !!g && g.buses.length > 1, shown = g ? g.buses.filter(t => V.bus === 'all' || t.id === V.bus) : [];
  const nInv = r.items.filter(invited).length;
  const busStat = t => { const its = r.items.filter(x => x.trips.includes(t)); return its.filter(invited).length + '/' + its.length; };
  return `<div class="page wa-page">
    <a class="back-menu" href="#/menu">${ic('back')} Altro</a>
    <header class="page-head"><div><h1>WhatsApp</h1><p>Numero ufficiale +39 320 881 5899: richieste, conferme, acconti, saldi e gruppi</p></div>
      <a class="btn primary wa-open" href="https://wa.me/${OFFICIAL}" target="_blank" rel="noopener">${ic('chat')} Apri WhatsApp ufficiale</a></header>
    <p class="note">Nessun messaggio parte da solo: il gestionale apre WhatsApp con il testo pronto e tu premi invia. Una richiesta arrivata su WhatsApp non blocca posti finché non la registri come prenotazione.</p>
    <section class="card" id="wa-numeri"><h3>Gruppi WhatsApp della gita</h3>
      ${gs.length ? `<div class="wa-pick"><label class="field">Viaggio<select data-input="waTrip">${gs.map(x => `<option value="${x.main.id}" ${x.main.id === V.trip ? 'selected' : ''}>${esc(dateShort(x.main.data_partenza))}, ${esc(tripName(x.main))}</option>`).join('')}</select></label>
        ${g && g.buses.length > 1 ? `<label class="field">Autobus<select data-input="waBus"><option value="all">Tutti i bus</option>${g.buses.map(t => `<option value="${t.id}" ${V.bus === t.id ? 'selected' : ''}>Bus ${busNo(t)}</option>`).join('')}</select></label>` : ''}</div>
      <ol class="wa-steps">
        <li>In WhatsApp crea il gruppo${multi ? ' di ogni bus (un gruppo per il bus 1, uno per il bus 2…)' : ''}. Se WhatsApp chiede almeno un partecipante, metti un collega.</li>
        <li>Nel gruppo: tocca il nome del gruppo, poi <b>Invita tramite link</b> e <b>Copia link</b>.</li>
        <li>Incolla il link qui sotto e salva.</li>
        <li>Nella lista, <b>Invita nel gruppo</b> apre WhatsApp con l'invito pronto per quel cliente: premi invia. Il numero non finisce in rubrica.</li>
      </ol>
      <div class="wa-links">${shown.map(t => { const u = linkOfBus(t);
        return `<div class="wa-link"><label for="waLink-${t.id}">${multi ? 'Link del gruppo del bus ' + busNo(t) : 'Link del gruppo'}<small>${u ? busStat(t) + ' invitati' : 'non ancora salvato'}</small></label><input id="waLink-${t.id}" type="url" inputmode="url" placeholder="https://chat.whatsapp.com/…" value="${esc(u)}" autocomplete="off"><button class="btn ${u ? 'ghost' : 'primary'} small" data-act="waLinkSave" data-t="${t.id}">Salva</button></div>`; }).join('')}</div>
      ${multi ? '<p class="muted small">Ognuno riceve il link del gruppo del suo bus. Se fai un gruppo solo per tutta la gita, incolla lo stesso link in ogni bus.</p>' : ''}
      <p class="wa-stats"><span><b>${r.count}</b> prenotazioni</span><span><b>${r.pax}</b> posti</span><span><b>${r.items.length}</b> numeri</span><span><b>${r.missing.length}</b> senza numero valido</span><span><b>${nInv}</b> invitati nel gruppo</span><span><b>${V.sel.size}</b> scelti</span></p>
      <div class="wa-acts"><button class="btn ghost small" data-act="waAll">Seleziona tutti</button><button class="btn ghost small" data-act="waNone">Deseleziona</button>
        <button class="btn ghost small" data-act="waCopy" ${V.sel.size ? '' : 'disabled'}>${ic('doc')} Copia i numeri scelti</button>
        <button class="btn ghost small" data-act="waVcf" ${V.sel.size ? '' : 'disabled'}>${ic('people')} Contatti VCF</button>
        <button class="btn ghost small" data-act="waCsv" ${r.items.length ? '' : 'disabled'}>${ic('down')} CSV</button></div>
      ${r.items.length ? `<ul class="wa-list">${r.items.map(x => { const on = V.sel.has(x.phone), ok = invited(x), ls = linksOf(x), miss = x.trips.filter(t => !linkOfBus(t));
        return `<li class="${on ? 'on' : ''}"><button class="wa-check" data-act="waTog" data-p="${x.phone}" aria-pressed="${on}" aria-label="Scegli ${esc(x.names.join(' e '))}">${on ? ic('check') : ''}</button>
          <span class="wa-who"><b>${esc(x.names.join(' / '))}</b><small>+${x.phone}</small><small>${esc(x.bus.join(', '))}, ${plural(x.seats, 'posto', 'posti')}${x.stops.length ? ', ' + esc(x.stops.join(', ')) : ''}</small>${ok ? `<small class="wa-ok">${ic('check')} invito mandato</small>` : ''}</span>
          <span class="wa-row-acts"><button class="btn ghost small" data-act="waCopyOne" data-p="${x.phone}">Copia</button><a class="btn ghost small" href="https://wa.me/${x.phone}" target="_blank" rel="noopener">Chat</a>${ls.length ? `<button class="btn ${ok ? 'ghost' : 'wa'} small" data-act="waInvite" data-p="${x.phone}">${ic('chat')} ${ok ? 'Invita di nuovo' : 'Invita nel gruppo'}</button>` : `<span class="chip">manca il link${multi ? ' del ' + esc(miss.map(t => 'bus ' + busNo(t)).join(' e ')) : ''}</span>`}</span></li>`; }).join('')}</ul>` : empty('Nessun numero per questo viaggio.')}
      ${r.missing.length ? `<ul class="wa-missing">${r.missing.map(({ b, t }) => `<li>${ic('alert')} ${esc(nameOf(b))}, bus ${busNo(t)}, ${plural(num(b.posti), 'posto', 'posti')}: numero ${esc(b.telefono || 'non inserito')}</li>`).join('')}</ul>` : ''}
      <p class="muted small">Con il link d'invito non serve salvare i numeri. Se invece preferisci aggiungerli tu al gruppo, «Contatti VCF» li mette nella rubrica del telefono.</p>` : empty('Nessun viaggio da mostrare.')}
    </section>
  </div>`;
}
export const title = 'WhatsApp';

function copy(text, n) {
  let done = false;
  try { const a = document.createElement('textarea'); a.value = text; a.setAttribute('readonly', ''); a.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'; document.body.appendChild(a); a.select(); done = document.execCommand('copy'); a.remove(); } catch {}
  if (done) return toast(n === 1 ? 'Numero copiato' : plural(n, 'numero copiato', 'numeri copiati'));
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(() => toast(plural(n, 'numero copiato', 'numeri copiati'))).catch(() => sheet(`<p class="muted">Tieni premuto e copia:</p><textarea class="wa-manual" readonly>${esc(text)}</textarea>`, { title: 'Copia i numeri' }));
  else sheet(`<p class="muted">Tieni premuto e copia:</p><textarea class="wa-manual" readonly>${esc(text)}</textarea>`, { title: 'Copia i numeri' });
}
const vEsc = x => String(x || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
const fileSafe = v => String(v || 'viaggio').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9-]+/gi, '_').slice(0, 45);

export const actions = {
  waTog(el, ctx) { const p = el.dataset.p; if (V.sel.has(p)) V.sel.delete(p); else V.sel.add(p); ctx.render(); },
  waAll(el, ctx) { const g = currentGroup(); if (g) read(g).items.forEach(x => V.sel.add(x.phone)); ctx.render(); },
  waNone(el, ctx) { V.sel.clear(); ctx.render(); },
  waCopy() { const ps = [...V.sel].map(p => '+' + p); if (ps.length) copy(ps.join('\n'), ps.length); },
  waCopyOne(el) { copy('+' + el.dataset.p, 1); },
  async waVcf() {
    const g = currentGroup(); if (!g) return;
    const items = read(g).items.filter(x => V.sel.has(x.phone)); if (!items.length) return toast('Scegli i contatti.', true);
    const d = g.main.data_partenza.split('-').reverse().join('/');
    const body = items.map(x => { const nm = 'DG ' + d + ' ' + x.names.join(' / ');
      return ['BEGIN:VCARD', 'VERSION:3.0', 'FN:' + vEsc(nm), 'N:' + vEsc(nm) + ';;;;', 'TEL;TYPE=CELL:+' + x.phone, 'NOTE:' + vEsc(tripName(g.main) + ' ' + d + ' | ' + x.bus.join(', ') + ' | ' + x.seats + ' posti'), 'END:VCARD'].join('\r\n'); }).join('\r\n') + '\r\n';
    const name = 'DELGROSSO_' + fileSafe(tripName(g.main)) + '_' + fileSafe(d) + '_CONTATTI.vcf';
    const file = new File([body], name, { type: 'text/vcard' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: 'Contatti DELGROSSO' }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const url = URL.createObjectURL(file), a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast(plural(items.length, 'contatto pronto', 'contatti pronti') + ': apri il file per metterli in rubrica');
  },
  waCsv() {
    const g = currentGroup(); if (!g) return; const r = read(g);
    csv([['Nome', 'Telefono', 'Autobus', 'Posti', 'Fermata'], ...r.items.map(x => [x.names.join(' / '), '+' + x.phone, x.bus.join(', '), x.seats, x.stops.join(', ')]), ...r.missing.map(({ b, t }) => [nameOf(b), b.telefono || '', 'Bus ' + busNo(t), num(b.posti), b.fermata_partenza || ''])], 'DELGROSSO_' + fileSafe(tripName(g.main)) + '_NUMERI');
  },
  async waLinkSave(el, ctx) {
    const g = currentGroup(); if (!g) return;
    const t = g.buses.find(x => x.id === el.dataset.t); if (!t) return;
    /* il link copiato da WhatsApp a volte ha spazi o parametri in fondo: si tiene solo l'invito */
    let url = ((document.getElementById('waLink-' + t.id) || {}).value || '').trim();
    const m = url.match(/https:\/\/chat\.whatsapp\.com\/(?:invite\/)?([A-Za-z0-9_-]{8,})/); if (m) url = 'https://chat.whatsapp.com/' + m[1];
    if (url && !/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9_-]{8,}$/.test(url)) return toast('Il link deve essere quello d’invito: https://chat.whatsapp.com/…', true);
    el.disabled = true;
    try {
      await post('dg_whatsapp_trip_invites_v61?on_conflict=trip_id', { trip_id: t.id, invite_url: url || null, updated_by: auth.me && auth.me.user_id }, 'resolution=merge-duplicates,return=minimal');
      if (!V.links) V.links = new Map();
      if (url) V.links.set(t.id, url); else V.links.delete(t.id);
      toast(url ? (g.buses.length > 1 ? 'Link del bus ' + busNo(t) + ' salvato' : 'Link del gruppo salvato') : 'Link tolto'); ctx.render();
    } catch (e) { el.disabled = false; toast(e.message, true); }
  },
  waInvite(el) {
    const g = currentGroup(); if (!g) return;
    const x = read(g).items.find(i => i.phone === el.dataset.p); if (!x) return;
    const ls = linksOf(x); if (!ls.length) return toast('Prima salva il link del gruppo.', true);
    const multi = g.buses.length > 1, first = x.names[0].split(' ')[0];
    const dove = !multi ? '' : ls.length === 1 ? ' del bus ' + busNo(ls[0].t) : ' dei bus ' + ls.map(l => busNo(l.t)).join(' e ');
    const links = ls.length === 1 ? ls[0].url : ls.map(l => 'Bus ' + busNo(l.t) + ': ' + l.url).join('\n');
    const text = `Ciao ${first}! Questo è il gruppo WhatsApp${dove} della gita «${tripName(g.main)}» di ${dayWords(g.main.data_partenza)}: qui trovi orari, fermate e aggiornamenti.\nEntra da qui:\n${links}\n${myName() ? myName() + ', ' : ''}DELGROSSO Viaggi`;
    sheet(`<p class="big-q">${esc(x.names.join(' / '))} vuole entrare nel gruppo WhatsApp${esc(dove)}?</p>
      <p class="muted">Il link si manda solo a chi ha detto sì. Premendo il pulsante registri il suo consenso e si apre WhatsApp con l’invito pronto.</p>
      <a class="btn wa" href="https://wa.me/${x.phone}?text=${encodeURIComponent(text)}" target="_blank" rel="noopener" data-log="invite" data-p="${x.phone}">${ic('chat')} Sì, manda l’invito</a>
      <button class="btn ghost" data-act="closeSheet">No, non ancora</button>`, { title: 'Link del gruppo' });
  }
};
export const inputs = {
  waTrip(el, ctx) { V.trip = el.value; ctx.render(); },
  waBus(el, ctx) { V.bus = el.value; V.sel.clear(); ctx.render(); }
};
/* clic su «Sì, manda l'invito»: WhatsApp si apre normalmente, qui si registra il consenso */
export async function log(a, ctx) {
  const g = currentGroup(); if (!g) return;
  const x = read(g).items.find(i => i.phone === a.dataset.p); if (!x) return;
  closeSheet();
  const rows = x.books.filter(b => !consented(b)).map(b => ({ booking_id: b.id, trip_id: b.viaggio_id, accepted_at: new Date().toISOString(), consent_source: 'operatore · gestionale nuovo', revoked_at: null, recorded_by: auth.me && auth.me.user_id }));
  if (!rows.length) return;
  try { await post('dg_trip_group_consents_v65?on_conflict=booking_id', rows, 'resolution=merge-duplicates,return=minimal'); V.cons.push(...rows); ctx.render(); } catch (e) { toast('Invito aperto, ma il consenso non è stato registrato: ' + e.message, true); }
}
