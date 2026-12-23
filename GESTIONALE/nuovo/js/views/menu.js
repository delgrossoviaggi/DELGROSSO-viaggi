/* MENU: le stesse voci della versione web, con gli stessi nomi e gli stessi gruppi, così si sa sempre dove sono.
   Ogni voce porta al posto giusto di questo gestionale. (Se servisse ancora, una voce 'web:<pagina>'
   aprirebbe quella pagina della versione web senza rifare l'accesso.) */
import { S, tripName, tripGroups, groupStats } from '../data.js';
import { toWeb } from '../api.js';
import { esc, fold, today, dateShort } from '../util.js';
import { ic, sheet, closeSheet } from '../ui.js';
import { messageSheet } from '../messaggio.js';
import { openSearch } from '../cerca.js';
import { sharedActions } from '../prenota.js';
import { actions as viaggiActions } from './viaggi.js';
import { actions as prenotazioniActions } from './prenotazioni.js';
import { newClientSheet, nuovoClienteActions } from '../nuovocliente.js';

/* voce: [nome come nella versione web, icona, destinazione, dove si trova nel nuovo]
   destinazione: '#/…' pagina di questo gestionale · 'trip:<scheda>' prima si sceglie il viaggio · 'web:<pagina>' versione web · 'fn:<azione>' */
/* le cose di ogni giorno, dette come si dicono: un tocco e si comincia */
const TASKS = [
  ['Nuova prenotazione', 'plus', 'fn:prenota', 'Scegli la gita, poi nome e posti'],
  ['Incassa acconto o saldo', 'money', '#/prenotazioni?f=dapagare', 'Chi deve ancora pagare'],
  ['Lista passeggeri', 'people', 'trip:passeggeri', 'Chi c’è su una gita, telefoni e pagamenti'],
  ['Piantina dei posti', 'seat', 'trip:piantina', 'Chi è seduto dove'],
  ['Conti di una gita', 'money', 'trip:conti', 'Incassi, spese e quote di una gita'],
  ['Quote Nicola / Raffaele', 'swap', '#/soldi?tab=quote', 'Di quest’anno, gita per gita'],
  ['Chiudi la cassa', 'check', '#/soldi?tab=oggi', 'Contanti di oggi e chiusura della sera'],
  ['Nuova gita', 'bus', 'fn:nuovoViaggio', 'Crea una partenza e mettila sul sito']
];
const DAILY = [
  ['Scrivania', 'today', '#/oggi', 'Oggi'],
  ['Control Room · Posti e passeggeri', 'seat', 'trip:piantina', 'Scegli il viaggio, poi Piantina'],
  ['Sposta gruppi nello stesso bus', 'swap', '#/sposta', 'Sulla piantina: tocca il gruppo e i nuovi posti, anche con scambio'],
  ['Partenze', 'bus', '#/viaggi', 'Viaggi'],
  ['Riepilogo viaggio · incassi', 'money', 'trip:conti', 'Scegli il viaggio, poi Conti'],
  ['Prenotazioni', 'doc', '#/prenotazioni', 'Tutte le prenotazioni'],
  ['Pagamenti', 'money', '#/pagamenti', 'Tutti i pagamenti, con le ricevute'],
  ['Cassa operatori', 'money', '#/soldi?tab=oggi', 'Soldi, la tua cassa'],
  ['Clienti', 'people', '#/clienti', 'Clienti']
];
const GROUPS = [
  ['viaggi', 'Viaggi e posti', [
    ['Crea / Modifica piantine', 'seat', '#/piantine', 'Disegna i posti, salva e pubblica per bus o viaggio'],
    ['Sposta clienti · Scegli posti', 'swap', 'trip:passeggeri', 'Scegli il viaggio, tocca il cliente, poi Sposta'],
    ['Prenotazioni con piantina', 'seat', 'trip:piantina', 'Scegli il viaggio, poi Piantina'],
    ['Caricamento viaggi', 'plus', 'fn:nuovoViaggio', 'Viaggi, Nuovo viaggio'],
    ['Liste prenotati PDF', 'doc', 'trip:imbarco', 'Scegli il viaggio, poi Lista in PDF'],
    ['Gestione posti BUS / BIS', 'bus', 'trip:piantina', 'Scegli il viaggio, poi Bus 1 / Bus 2'],
    ['Sposta gruppi nello stesso bus', 'swap', '#/sposta', 'Scegli la gita e il bus, poi tocca il gruppo sulla piantina'],
    ['Operativo', 'grid', '#/operativo', 'Check-in, viaggi, attività, scadenze e noleggi'],
    ['Centro partenze', 'bus', '#/partenze', 'Semaforo delle prossime partenze, acconti da recuperare, briefing da stampare'],
    ['Viaggi non pubblicati', 'globe', '#/viaggi?v=nascosti', 'Viaggi, Non sul sito'],
    ['Viaggi annullati', 'close', '#/viaggi?v=annullati', 'Viaggi, Annullati']
  ]],
  ['vendite', 'Clienti e vendite', [
    ['Noleggi', 'bus', '#/altro?tab=noleggi', 'Noleggi'],
    ['Scheda cliente · Viaggi e pagamenti', 'people', '#/clienti', 'Clienti, tocca il nome'],
    ['Preventivi', 'doc', '#/altro?tab=preventivi', 'Preventivi'],
    ['CRM Clienti', 'check', '#/crm', 'Cose da fare con i clienti e lista d’attesa di tutte le gite'],
    ['Nuovo cliente', 'plus', 'fn:nuovoCliente', 'Aggiungi un cliente anche senza prenotazione'],
    ['Radar prenotati', 'search', '#/radar', 'Cerca in tutte le prenotazioni, anche delle gite passate e annullate']
  ]],
  ['soldi', 'Soldi e contabilità', [
    ['Contabilità Nicola', 'money', '#/contabilita?chi=nicola', 'Movimenti, saldo, PDF e CSV'],
    ['Il mio credito · Compenso Nicola', 'money', '#/soldi?tab=compensi', 'Soldi, Compensi'],
    ['Contabilità Raffaele', 'money', '#/contabilita?chi=raffaele', 'Movimenti, saldo, PDF e CSV'],
    ['Registra pagamento', 'plus', '#/prenotazioni?f=dapagare', 'Prenotazioni da incassare, poi Incassa'],
    ['Economia', 'money', '#/soldi?tab=anno', 'Soldi, Contabilità'],
    ['Quote Nicola / Raffaele', 'swap', '#/soldi?tab=quote', 'Soldi, Quote'],
    ['Fornitori & Costi', 'money', '#/fornitori', 'Fornitori, costi di ogni viaggio e quanto resta'],
    ['Nuova entrata', 'plus', '#/soldi?tab=oggi', 'Soldi, la tua cassa, Nuova entrata'],
    ['Analisi per categoria', 'money', '#/soldi?tab=anno', 'Soldi, Contabilità, Spese per categoria']
  ]],
  ['messaggi', 'Messaggi e notifiche', [
    ['Notifiche prenotazioni', 'clock', '#/prenotazioni?f=nuove', 'Prenotazioni, le ultime arrivate'],
    ['Numeri WhatsApp gruppi', 'chat', '#/whatsapp?sez=numeri', 'Scegli la gita: copia i numeri o scarica i contatti'],
    ['WhatsApp Business', 'chat', '#/whatsapp', 'Numero ufficiale, gruppi e link d’invito'],
    ['Notifiche', 'alert', '#/notifiche', 'Nuove prenotazioni, preventivi e avvisi'],
    ['Assistente AI', 'chat', '#/assistente', 'Scrivi o incolla un messaggio: prepara le operazioni']
  ]],
  ['documenti', 'Documenti, agenda e report', [
    ['Agenda completa', 'today', '#/agenda?tutto=1', 'Tutto, anche le cose già fatte'],
    ['Ricevute e documenti', 'doc', '#/pagamenti', 'Pagamenti, tocca Ricevuta'],
    ['Documenti', 'doc', '#/documenti', 'Ricevute, conferme, preventivi e archivio'],
    ['Controllo', 'check', '#/controllo', 'Riepilogo delle gite e controlli sui dati'],
    ['Agenda', 'today', '#/agenda', 'Viaggi, noleggi, scadenze e attività'],
    ['Backup e esportazione', 'down', '#/backup', 'CSV per Excel e copia di sicurezza'],
    ['Passeggeri per fermata (CSV)', 'down', 'trip:imbarco', 'Scegli il viaggio, poi Imbarco, CSV per fermata']
  ]],
  ['mezzi', 'Mezzi', [
    ['Gestione flotta', 'bus', '#/altro?tab=bus', 'Mezzi, scadenze, rifornimenti e manutenzioni'],
    ['Anomalie', 'alert', '#/mezzi?tab=anomalie', 'Guasti e problemi dei bus, finché non sono risolti'],
    ['Checklist mezzi', 'check', '#/mezzi?tab=checklist', 'Il controllo del bus prima di partire']
  ]],
  ['sistema', 'Sistema', [
    ['Impostazioni', 'grid', '#/impostazioni', 'Accesso, collegamento, aspetto, telefono'],
    ['Centro Pro', 'grid', '#/centropro', 'Incassi, redditività, clienti migliori e bus'],
    ['Amministrazione', 'people', '#/amministrazione', 'Operatori e cosa può fare ognuno'],
    ['Sentinella', 'alert', '#/sentinella', 'Controlli sui dati e chi ha fatto cosa'],
    ['Diagnostica', 'grid', '#/impostazioni', 'Impostazioni, Questo telefono o computer']
  ]],
  ['nuovo', 'In più nel gestionale nuovo', [
    ['Raccogli il sì', 'chat', '#/clienti?f=chiedi', 'Chiedi ai clienti se vogliono le gite su WhatsApp'],
    ['Weekend scoperti', 'today', '#/weekend', 'Fine settimana, festivi e ponti ancora senza gita: ripeti una gita'],
    ['Volantino del mese', 'doc', '#/volantino', 'Le gite del mese in un’immagine per i gruppi e lo stato WhatsApp'],
    ['Prenota da un messaggio WhatsApp', 'chat', 'fn:daMsg', 'Incolli il messaggio del cliente'],
    ['Libera i posti senza acconto', 'seat', '#/prenotazioni?f=scaduti', 'Senza acconto da più di 2 giorni'],
    ['Piantina con i nomi e fermate', 'seat', 'trip:piantina', 'Nomi sui posti, chi sale a ogni fermata e le note, in PDF'],
    ['Lista d’attesa', 'clock', 'trip:passeggeri', 'Scegli il viaggio, poi Passeggeri'],
    ['Link per l’autista', 'phone', 'trip:imbarco', 'Scegli il viaggio, poi Imbarco'],
    ['Calendario dei bus', 'today', '#/altro?tab=calendario', 'Quale bus è occupato e quando'],
    ['Calcolatore della gita', 'money', '#/altro?tab=calcolatore', 'Quanto costa e quanto rende'],
    ['Classifica delle gite', 'check', '#/viaggi?v=classifica', 'Viaggi, Classifica'],
    ['Viaggi passati', 'bus', '#/viaggi?v=past', 'Viaggi, Passati'],
    ['Clienti da riconquistare', 'people', '#/clienti?f=persi', 'Clienti, Da riconquistare'],
    ['Da dove vengono i clienti', 'pin', '#/clienti?f=paesi', 'Clienti, Da dove vengono'],
    ['Excel per il commercialista', 'down', '#/soldi?tab=anno', 'Soldi, Contabilità'],
    ['Cerca in tutto il gestionale', 'search', 'fn:cerca', 'Anche con il tasto /']
  ]]
];
const TRIP_TAB = { piantina: 'Piantina', conti: 'Conti', passeggeri: 'Passeggeri', imbarco: 'Imbarco' };
const KEY = 'dg-nuovo-menu-open';
const V = { q: '', open: (() => { try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]')); } catch { return new Set(); } })() };
const saveOpen = () => { try { localStorage.setItem(KEY, JSON.stringify([...V.open])); } catch {} };

const isWeb = to => to.startsWith('web:');
function item([label, icon, to, where], i) {
  return `<li><button class="mi" data-act="mGo" data-to="${esc(to)}" data-l="${esc(label)}">
    <span class="mi-ic">${ic(icon)}</span>
    <span class="mi-t"><b>${esc(label)}</b><small>${isWeb(to) ? 'Si apre nella versione web, senza rifare l’accesso' : esc(where)}</small></span>
    ${isWeb(to) ? '<span class="mi-web">web</span>' : ''}${ic('next', 'mi-go')}
  </button></li>`;
}

export function render() {
  const q = fold(V.q.trim());
  const head = `<header class="page-head"><h1>Menu</h1><p>Cosa devi fare?</p></header>
    <div class="toolbar"><label class="search">${ic('search')}<input type="search" data-input="mq" value="${esc(V.q)}" placeholder="Cerca una voce del menu" aria-label="Cerca una voce del menu"></label></div>`;
  if (q) {
    const all = [...TASKS.map(x => [x, 'Ogni giorno']), ...DAILY.map(x => [x, 'Uso quotidiano']), ...GROUPS.flatMap(([, g, xs]) => xs.map(x => [x, g]))];
    const seen = new Set(), hits = all.filter(([x, g]) => fold(x[0] + ' ' + x[3] + ' ' + g).includes(q) && !seen.has(x[0] + x[2]) && seen.add(x[0] + x[2]));
    return `<div class="page menu">${head}${hits.length ? `<ul class="mlist">${hits.map(([x, g]) => item([x[0], x[1], x[2], g + (x[3] ? ', ' + x[3] : '')])).join('')}</ul>` : `<p class="muted">Nessuna voce con «${esc(V.q)}».</p>`}</div>`;
  }
  return `<div class="page menu">${head}
    <ul class="mtasks">${TASKS.map(([l, i, to, w]) => `<li><button data-act="mGo" data-to="${esc(to)}" data-l="${esc(l)}"><span class="mi-ic">${ic(i)}</span><b>${esc(l)}</b><small>${esc(w)}</small></button></li>`).join('')}</ul>
    <details class="mall" data-g="tutto" ${V.open.has('tutto') ? 'open' : ''}><summary><span>Tutte le altre funzioni</span><small>Con gli stessi nomi della versione web</small>${ic('next', 'mchev')}</summary>
    <details class="mgroup" data-g="uso" ${V.open.has('uso') ? 'open' : ''}><summary><span>Uso quotidiano</span><span class="mcount">${DAILY.length}</span>${ic('next', 'mchev')}</summary><ul class="mlist">${DAILY.map(item).join('')}</ul></details>
    ${GROUPS.map(([k, label, xs]) => `<details class="mgroup${k === 'nuovo' ? ' extra' : ''}" data-g="${k}" ${V.open.has(k) ? 'open' : ''}>
      <summary><span>${esc(label)}</span><span class="mcount">${xs.length}</span>${ic('next', 'mchev')}</summary>
      <ul class="mlist">${xs.map(item).join('')}</ul></details>`).join('')}
    <p class="muted small">Tutto quello che c’era nella versione web è qui, con gli stessi nomi. La versione web resta comunque disponibile dal menu con l’iniziale, in alto a destra.</p></details>
  </div>`;
}
export const title = 'Menu';

/* scelta del viaggio per le voci che riguardano una partenza */
function tripPicker(tab, label) {
  const t0 = today(), groups = tripGroups(S.trips.filter(t => t.data_partenza >= t0));
  sheet(groups.length ? `<p class="muted">${esc(label)}: per quale viaggio?</p><ul class="pick-trips">${groups.map(g => { const st = groupStats(g.buses);
    return `<li><button class="pt" data-act="mTrip" data-id="${g.main.id}" data-tab="${tab}"><span class="pt-d">${esc(dateShort(g.main.data_partenza))}</span><span class="pt-t"><b>${esc(tripName(g.main))}</b><small>${st.pax}/${st.cap} posti${g.buses.length > 1 ? ', ' + g.buses.length + ' bus' : ''}</small></span>${ic('next')}</button></li>`; }).join('')}</ul>
    <a class="btn ghost" href="#/viaggi?v=past" data-act="closeSheet">Un viaggio già fatto</a>`
    : `<p class="muted">Nessuna partenza in programma.</p><a class="btn ghost" href="#/viaggi?v=past" data-act="closeSheet">Viaggi passati</a>`, { title: TRIP_TAB[tab] ? label : 'Scegli il viaggio' });
}

export const actions = {
  ...sharedActions,
  ...nuovoClienteActions,
  mGo(el, ctx) {
    const to = el.dataset.to, label = el.dataset.l;
    if (to.startsWith('#/')) return ctx.go(to);
    if (to.startsWith('trip:')) return tripPicker(to.slice(5), label);
    if (isWeb(to)) { el.disabled = true; toWeb(to.slice(4)); return; }
    if (to === 'fn:daMsg') return messageSheet();
    if (to === 'fn:prenota') return prenotazioniActions.pNew(el, ctx);
    if (to === 'fn:cerca') return openSearch();
    if (to === 'fn:nuovoCliente') return newClientSheet();
    if (to === 'fn:nuovoViaggio') { ctx.go('#/viaggi'); setTimeout(() => viaggiActions.nuovoViaggio(el, ctx), 60); }
  },
  pNewGo: prenotazioniActions.pNewGo,
  mTrip(el, ctx) { closeSheet(); ctx.go('#/viaggio/' + el.dataset.id + '?tab=' + el.dataset.tab); }
};
export const inputs = {
  mq(el, ctx) { V.q = el.value; ctx.render(); }
};
/* gruppi aperti o chiusi: restano come li hai lasciati */
document.addEventListener('toggle', e => {
  const d = e.target; if (!(d instanceof HTMLDetailsElement) || !(d.classList.contains('mgroup') || d.classList.contains('mall'))) return;
  if (d.open) V.open.add(d.dataset.g); else V.open.delete(d.dataset.g); saveOpen();
}, true);
