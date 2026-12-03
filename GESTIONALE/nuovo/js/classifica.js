/* CLASSIFICA DELLE GITE: quali gite rendono di più, si riempiono prima e conviene ripetere. */
import { tripById } from './data.js';
import { esc, eur, today, addDays, dateShort, plural } from './util.js';
import { ic, empty } from './ui.js';
import { H, loadStorico, pastTrips, destinations } from './storico.js';

export const CL = { sort: 'guadagno', period: 'anno' };
const SORTS = [['guadagno', 'Guadagno'], ['fill', 'Riempimento'], ['speed', 'Velocità']];
const pct = x => Math.round(x * 100) + '%';
const speed = x => x.fullDays == null ? 'non si è riempita' : x.fullDays <= 1 ? 'piena in 1 giorno' : 'piena in ' + x.fullDays + ' giorni';

export function classificaTab(ctx) {
  if (H.error) return `${empty('Classifica non disponibile', H.error)}<button class="btn ghost" data-act="clReload">${ic('refresh')} Riprova</button>`;
  if (!H.list) { loadStorico(ctx); return '<div class="boot inline"><p>Carico le gite fatte</p></div>'; }
  const all = pastTrips(), list = CL.period === 'anno' ? all.filter(x => x.date >= addDays(today(), -365)) : all;
  const periodSeg = `<div class="seg small" role="group" aria-label="Periodo"><button class="${CL.period === 'anno' ? 'on' : ''}" aria-pressed="${CL.period === 'anno'}" data-act="clPeriod" data-v="anno">Ultimi 12 mesi</button><button class="${CL.period === 'tutto' ? 'on' : ''}" aria-pressed="${CL.period === 'tutto'}" data-act="clPeriod" data-v="tutto">Tutte</button></div>`;
  if (!list.length) return `${periodSeg}${empty('Ancora nessuna gita fatta', 'Dopo la prima gita qui vedi quale rende di più e quale si riempie prima.')}`;
  const best = list.slice().sort((a, b) => b.guadagno - a.guadagno)[0];
  const fast = list.filter(x => x.fullDays != null).sort((a, b) => a.fullDays - b.fullDays)[0];
  const most = list.slice().sort((a, b) => b.pax - a.pax)[0];
  const rows = list.slice().sort((a, b) => CL.sort === 'fill' ? b.fill - a.fill || b.guadagno - a.guadagno
    : CL.sort === 'speed' ? (a.fullDays ?? 1e9) - (b.fullDays ?? 1e9) || b.fill - a.fill : b.guadagno - a.guadagno);
  const dests = destinations(list);
  const card = (label, x, big, sub) => x ? `<div class="cl-top"><small>${label}</small><b>${esc(big)}</b><span>${esc(x.name)}, ${esc(dateShort(x.date))}</span>${sub ? `<em>${esc(sub)}</em>` : ''}</div>` : '';
  const noSp = list.filter(x => x.noSpese).length;
  return `${periodSeg}
    <div class="cl-tops">${card('Ha reso di più', best, eur(best.guadagno), plural(best.pax, 'passeggero', 'passeggeri'))}${card('Si è riempita prima', fast, fast ? speed(fast) : '', fast ? pct(fast.fill) + ' dei posti' : '')}${card('Più passeggeri', most, String(most.pax), pct(most.fill) + ' dei posti')}</div>
    <section class="card"><h3>Destinazioni</h3>
      <table class="tbl cl-dest"><thead><tr><th>Destinazione</th><th>Volte</th><th>Pieno</th><th>Guadagno medio</th></tr></thead><tbody>
      ${dests.map(d => `<tr><td><b>${esc(d.dest)}</b>${d.repeat ? '<span class="chip ok">da ripetere</span>' : ''}<small>ultima ${esc(dateShort(d.last))}, in media ${plural(d.pax, 'passeggero', 'passeggeri')}</small></td><td>${d.n}</td><td>${pct(d.fill)}</td><td class="${d.guadagno < 0 ? 'neg' : ''}"><b>${eur(d.guadagno)}</b></td></tr>`).join('')}
      </tbody></table>
      <p class="muted small">«Da ripetere»: in media si riempie almeno al 90% e ci si guadagna.</p></section>
    <section class="card"><div class="sec-row"><h3>Gita per gita</h3><div class="seg small" role="group" aria-label="Ordina per">${SORTS.map(([k, l]) => `<button class="${CL.sort === k ? 'on' : ''}" aria-pressed="${CL.sort === k}" data-act="clSort" data-v="${k}">${l}</button>`).join('')}</div></div>
      <ol class="cl-list">${rows.map((x, i) => { const here = tripById(x.id);
        return `<li>${here ? `<a href="#/viaggio/${x.id}?tab=conti">` : '<div>'}<span class="cl-n">${i + 1}</span>
          <span class="cl-who"><b>${esc(x.name)}</b><small>${esc(dateShort(x.date))}${x.buses.length > 1 ? ', ' + x.buses.length + ' bus' : ''}, ${eur(x.prezzo)} a persona</small></span>
          <span class="cl-meter" aria-label="${x.pax} passeggeri su ${x.cap}"><i style="--w:${Math.min(100, Math.round(x.fill * 100))}%"></i><small>${x.pax}/${x.cap}</small></span>
          <span class="cl-sp"><small>${esc(speed(x))}</small></span>
          <span class="cl-g"><b class="${x.guadagno < 0 ? 'neg' : ''}">${eur(x.guadagno)}</b><small>${x.noSpese ? 'spese non segnate' : 'spese ' + eur(x.spese + x.comp)}</small></span>
        ${here ? '</a>' : '</div>'}</li>`; }).join('')}</ol>
      <p class="muted small">Guadagno = incassato meno le spese della gita e il compenso di Nicola.${noSp ? ` ${noSp === 1 ? 'Una gita non ha' : noSp + ' gite non hanno'} spese segnate: ${noSp === 1 ? 'il suo guadagno è' : 'il loro guadagno è'} più alto del vero.` : ''}</p></section>`;
}
export const classificaActions = {
  clSort(el, ctx) { CL.sort = el.dataset.v; ctx.render(); },
  clPeriod(el, ctx) { CL.period = el.dataset.v; ctx.render(); },
  clReload(el, ctx) { H.error = ''; loadStorico(ctx, true); }
};
