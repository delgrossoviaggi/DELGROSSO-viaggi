/* ALTRO: tutto quello che non si usa ogni giorno, diviso per argomento. Ogni funzione compare UNA volta sola.
   Le cose di ogni giorno sono nel tasto «+» (prenotare, incassare, spese, contanti, gita nuova) e nelle sezioni in basso:
   piantina, liste, imbarco e conti della gita sono dentro la scheda della gita; cassa e quote in Soldi; clienti in Clienti.
   Cercando il nome di una voce del vecchio menu si vede dove si trova adesso. */
import { toWeb } from '../api.js';
import { esc, fold } from '../util.js';
import { ic } from '../ui.js';
import { messageSheet } from '../messaggio.js';
import { openSearch } from '../cerca.js';
import { sharedActions } from '../prenota.js';
import { actions as prenotazioniActions } from './prenotazioni.js';
import { newClientSheet, nuovoClienteActions } from '../nuovocliente.js';

/* voce: [nome, icona, dove porta, a cosa serve] — '#/…' pagina · 'fn:<azione>' */
const GROUPS = [
  ['gite', 'Gite', [
    ['Centro partenze', 'bus', '#/partenze', 'Semaforo delle prossime partenze e briefing da stampare'],
    ['Tutte le prenotazioni', 'doc', '#/prenotazioni', 'Elenco unico delle partenze in programma'],
    ['Weekend scoperti', 'today', '#/weekend', 'Fine settimana e ponti ancora senza gita'],
    ['Gite passate', 'clock', '#/viaggi?v=past', 'Ultimi giorni, con conti e liste'],
    ['Gite non sul sito', 'globe', '#/viaggi?v=nascosti', 'Pronte ma non in vendita'],
    ['Gite annullate e archiviate', 'close', '#/viaggi?v=annullati', 'Per controllare rimborsi e storico'],
    ['Classifica delle gite', 'check', '#/viaggi?v=classifica', 'Quali rendono di più e si riempiono prima'],
    ['Calcolatore della gita', 'money', '#/altro?tab=calcolatore', 'Prezzo minimo e passeggeri per non perderci']
  ]],
  ['bus', 'Bus e mezzi', [
    ['Flotta e scadenze', 'bus', '#/altro?tab=bus', 'Assicurazioni, revisioni, rifornimenti, manutenzioni'],
    ['Calendario dei bus', 'today', '#/altro?tab=calendario', 'Quale bus è occupato e quando'],
    ['Piantine dei bus', 'seat', '#/piantine', 'Disegna i posti di ogni bus e pubblicali'],
    ['Guasti e problemi', 'alert', '#/mezzi?tab=anomalie', 'Finché non sono risolti'],
    ['Controllo prima di partire', 'check', '#/mezzi?tab=checklist', 'La checklist del bus']
  ]],
  ['lavori', 'Noleggi e preventivi', [
    ['Noleggi', 'bus', '#/altro?tab=noleggi', 'Noleggi con conducente e Limousine Bus'],
    ['Preventivi', 'doc', '#/altro?tab=preventivi', 'Richieste e preventivi in PDF']
  ]],
  ['promo', 'WhatsApp e promozione', [
    ['WhatsApp e gruppi', 'chat', '#/whatsapp', 'Numero ufficiale, gruppi delle gite, numeri da copiare'],
    ['Volantino del mese', 'doc', '#/volantino', 'Tutte le gite del mese in un’immagine'],
    ['Raccogli il sì', 'chat', '#/clienti?f=chiedi', 'Chiedi ai clienti se vogliono le gite su WhatsApp'],
    ['Clienti da riconquistare', 'people', '#/clienti?f=persi', 'Chi non viaggia da un po’'],
    ['Da dove vengono i clienti', 'pin', '#/clienti?f=paesi', 'Paese per paese, per la pubblicità']
  ]],
  ['agenda', 'Agenda e documenti', [
    ['Agenda', 'today', '#/agenda', 'Gite, noleggi, scadenze e attività'],
    ['Notifiche', 'alert', '#/notifiche', 'Prenotazioni dal sito, preventivi e avvisi'],
    ['Documenti e archivio', 'doc', '#/documenti', 'Ricevute, conferme e file caricati']
  ]],
  ['controlli', 'Controlli e numeri', [
    ['Controllo delle gite', 'check', '#/controllo', 'Posti non assegnati, numeri mancanti, sotto il minimo'],
    ['Sentinella', 'alert', '#/sentinella', 'Dati sani e chi ha fatto cosa'],
    ['Numeri dell’attività', 'money', '#/centropro', 'Incassi, redditività, clienti migliori, bus']
  ]],
  ['sistema', 'Sistema', [
    ['Impostazioni e avvisi', 'grid', '#/impostazioni', 'Accesso, collegamento, aspetto, avvisi sul telefono'],
    ['Operatori e permessi', 'people', '#/amministrazione', 'Chi può fare cosa'],
    ['Assistente AI', 'chat', '#/assistente', 'Scrivi o incolla un messaggio: prepara le operazioni'],
    ['Backup ed esportazione', 'down', '#/backup', 'CSV per Excel e copia di sicurezza'],
    ['Versione web (vecchia)', 'old', 'fn:web', 'Resta disponibile come riserva']
  ]]
];
/* dove sono finite le voci del vecchio menu */
const MOVED = [
  ['Piantina dei posti', 'Scheda della gita, Posti'], ['Sposta gruppi nello stesso bus', 'Scheda della gita, Posti'], ['Piantina con i nomi e fermate', 'Scheda della gita, Posti'],
  ['Liste prenotati PDF', 'Scheda della gita, Partenza'], ['Passeggeri per fermata (CSV)', 'Scheda della gita, Partenza'], ['Link per l’autista', 'Scheda della gita, Partenza'],
  ['Imbarco e check-in', 'Scheda della gita, Partenza, Andata'], ['Appello al rientro', 'Scheda della gita, Partenza, Rientro'], ['Promemoria e messaggi', 'Scheda della gita, Partenza, Prima'],
  ['Conti di una gita', 'Scheda della gita, Conti'], ['Riepilogo viaggio, incassi', 'Scheda della gita, Conti'], ['Gestione posti BUS / BIS', 'Scheda della gita, Riepilogo'], ['Locandina', 'Scheda della gita, Riepilogo'],
  ['Lista d’attesa', 'Clienti, Cose da fare e lista d’attesa'], ['CRM Clienti', 'Clienti, Cose da fare e lista d’attesa'], ['Radar prenotati', 'Clienti, Cerca in tutte le prenotazioni'], ['Scheda cliente', 'Clienti, tocca il nome'],
  ['Cassa operatori', 'Soldi, Cassa'], ['Chiudi la cassa', 'Soldi, Cassa'], ['Quote Nicola / Raffaele', 'Soldi, Da passare'], ['Compenso Nicola, il mio credito', 'Soldi, Da passare'],
  ['Contabilità Nicola', 'Soldi, Conti'], ['Contabilità Raffaele', 'Soldi, Conti'], ['Economia, analisi per categoria', 'Soldi, Conti'], ['Excel per il commercialista', 'Soldi, Conti'], ['Pagamenti e ricevute', 'Soldi, Conti'], ['Fornitori & Costi', 'Soldi, Conti'], ['Pagamenti online PayPal', 'Soldi, Conti'],
  ['Libera i posti non pagati', 'Oggi, Da fare adesso'], ['Notifiche prenotazioni', 'Oggi, Ultime prenotazioni'], ['Scrivania', 'Oggi'], ['Operativo', 'Oggi e Agenda'],
  ['Nuova prenotazione', 'Tasto +'], ['Registra pagamento, incassa acconto o saldo', 'Tasto +'], ['Nuova entrata', 'Tasto +'], ['Nuova spesa', 'Tasto +'], ['Consegna contanti', 'Tasto +'], ['Nuovo cliente', 'Tasto +'], ['Nuova gita, caricamento viaggi', 'Tasto +'], ['Prenota da un messaggio WhatsApp', 'Tasto +'], ['Cerca in tutto il gestionale', 'Lente in alto, o tasto +']
];
const V = { q: '' };

function item([label, icon, to, where]) {
  return `<li><button class="mi" data-act="mGo" data-to="${esc(to)}" data-l="${esc(label)}">
    <span class="mi-ic">${ic(icon)}</span>
    <span class="mi-t"><b>${esc(label)}</b><small>${esc(where)}</small></span>${ic('next', 'mi-go')}
  </button></li>`;
}

export function render() {
  const q = fold(V.q.trim());
  const head = `<header class="page-head"><h1>Altro</h1><p>Tutto il resto, una voce per ogni cosa</p></header>
    <div class="toolbar"><label class="search">${ic('search')}<input type="search" data-input="mq" value="${esc(V.q)}" placeholder="Cerca una funzione (anche con il vecchio nome)" aria-label="Cerca una funzione"></label></div>`;
  if (q) {
    const hits = GROUPS.flatMap(([, g, xs]) => xs.filter(x => fold(x[0] + ' ' + x[3] + ' ' + g).includes(q)).map(x => [x[0], x[1], x[2], g + ': ' + x[3]]));
    const moved = MOVED.filter(([l, w]) => fold(l + ' ' + w).includes(q));
    return `<div class="page menu">${head}${hits.length ? `<ul class="mlist">${hits.map(item).join('')}</ul>` : ''}${moved.length ? `<h2 class="sec">Adesso si trova qui</h2><ul class="moved">${moved.map(([l, w]) => `<li><b>${esc(l)}</b><span>${esc(w)}</span></li>`).join('')}</ul>` : ''}${!hits.length && !moved.length ? `<p class="muted">Nessuna voce con «${esc(V.q)}». La lente in alto cerca anche gite, clienti e ricevute.</p>` : ''}</div>`;
  }
  return `<div class="page menu">${head}
    <div class="mgrid">${GROUPS.map(([k, label, xs]) => `<section class="card mcard" data-g="${k}"><h2>${esc(label)}</h2><ul class="mlist">${xs.map(item).join('')}</ul></section>`).join('')}</div>
    <p class="muted small">Le cose di ogni giorno sono nel tasto «+» in basso. Piantina, liste, imbarco e conti sono nella scheda della gita; cassa e quote in Soldi.</p>
  </div>`;
}
export const title = 'Altro';

export const actions = {
  ...sharedActions,
  ...nuovoClienteActions,
  mGo(el, ctx) {
    const to = el.dataset.to;
    if (to.startsWith('#/')) return ctx.go(to);
    if (to === 'fn:web') { el.disabled = true; toWeb(); return; }
    if (to === 'fn:daMsg') return messageSheet();
    if (to === 'fn:prenota') return prenotazioniActions.pNew(el, ctx);
    if (to === 'fn:cerca') return openSearch();
    if (to === 'fn:nuovoCliente') return newClientSheet();
  },
  pNewGo: prenotazioniActions.pNewGo
};
export const inputs = {
  mq(el, ctx) { V.q = el.value; ctx.render({ keepFocus: el }); }
};
