/* Sezioni che arrivano nelle prossime fasi: si dice chiaramente cosa ci sarà e dove farlo intanto. */
import { esc } from '../util.js';
import { ic } from '../ui.js';

const PLAN = {
  clienti: { title: 'Clienti', phase: 'Fase 3', items: ['Scheda di ogni cliente: viaggi fatti, pagamenti, telefono', 'Consenso WhatsApp e «Avvisa i clienti» delle nuove gite', 'Clienti abituali e gruppi'] },
  soldi: { title: 'Soldi', phase: 'Fase 2', items: ['Registra acconto e saldo con ricevuta PDF col logo DELGROSSO', 'La tua cassa: contanti in mano, consegne a Raffaele, chiusura di cassa', 'Quote per viaggio e compensi', 'Contabilità per anno: dal 1° gennaio 2027 si riparte da zero, il 2026 resta consultabile'] },
  altro: { title: 'Altro', phase: 'Fase 4', items: ['Flotta: bus, carburante, manutenzioni', 'Noleggi e preventivi', 'Documenti e locandine', 'Gestione del sito: gite online, foto, sold out', 'Notifiche e impostazioni'] }
};

export function render(params, ctx) {
  const k = ctx.route, p = PLAN[k] || PLAN.altro;
  return `<div class="page soon">
    <header class="page-head"><h1>${esc(p.title)}</h1><p>Arriva con la ${esc(p.phase.toLowerCase())}</p></header>
    <section class="card"><h3>Cosa troverai qui</h3><ul class="soon-list">${p.items.map(i => `<li>${ic('check')}<span>${esc(i)}</span></li>`).join('')}</ul></section>
    <section class="card quiet"><p>Fino ad allora queste operazioni si fanno dal gestionale attuale, sugli stessi dati.</p>
    <div class="row2"><a class="btn ghost" href="../semplice/index.html">${ic('old')} Gestionale semplice</a><a class="btn ghost" href="../index.html">${ic('old')} Versione web</a></div></section>
  </div>`;
}
export const title = 'In costruzione';
