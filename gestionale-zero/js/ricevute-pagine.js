/* A CONTATTO CON PAYPAL: il controllo continuo e i documenti che ne dipendono. Legge soltanto: non incassa, non rimborsa, non corregge i conti. */
import * as R from './regole.js';
import * as PP from './paypal.js';
import * as RC from './ricevute.js';
import { pdf } from './pdf.js';
import { attesta } from './veri.js';
const COLORI = { si: [.07, .45, .25], parte: [.7, .38, .02], attesa: [.7, .38, .02], reso: [.7, .38, .02], no: [.72, .14, .14] }, CLASSE = { si: 'ok', attesa: 'att', reso: 'att', no: 'no' };
export function ricevutePagine(K) {
  const { A, bott, foglio, esc, eur, scarica } = K, s = () => A.s, letti = new Map(), st = { quando: 0, corre: false, errore: '', detti: new Set() }, ora = q => new Date(q).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' });
  const chiedi = async id => { const r = A.vero ? await attesta(id) : RC.attestaProva(s(), id, new Date().toISOString()); const l = { r, x: RC.confronta(s(), id, r), quando: Date.now() }; letti.set(id, l); return l; };
  const tocca = id => seguita(id), seguita = id => RC.seguite(s()).includes(id) || s().movimenti.some(m => m.pren === id && m.metodo === 'PayPal'), nome = id => s().prenotazioni.find(p => p.id === id)?.nome || 'Cliente';
  const ridisegna = () => { const e = document.querySelector('#ppContatto'); if (e) e.outerHTML = striscia(); };
  /* un giro: due richieste alla volta. Se PayPal non risponde ci si ferma e lo si dice */
  async function giro(tutte) {
    if (st.corre) return; st.corre = true; st.errore = ''; if (tutte) for (const l of letti.values()) l.quando = 0; ridisegna(); const Q = RC.daControllare(s(), letti, Date.now(), tutte ? 40 : 12), nuove = [];
    const uno = async () => { for (let id; !st.errore && (id = Q.shift());) try { const l = await chiedi(id); if (!l.x.ok && !st.detti.has(id + l.x.t)) { st.detti.add(id + l.x.t); nuove.push(id); } } catch (e) { st.errore = e.message; if (e.fuori) A.esci(); } };
    try { await Promise.all([uno(), uno()]); if (!st.errore) st.quando = Date.now(); } finally { st.corre = false; ridisegna(); }
    if (nuove.length) A.avviso(nuove.length === 1 ? `PayPal, ${nome(nuove[0])}: ${letti.get(nuove[0]).x.t}` : `PayPal: ${nuove.length} pagamenti da controllare`);
  }
  setTimeout(giro, A.vero ? 4000 : 1500); if (A.vero) { setInterval(() => { if (!document.hidden) giro(); }, 180000); }
  /* dopo una rilettura dei dati il confronto si rifà sui conti nuovi, senza richiedere a PayPal */
  const rifai = () => { for (const [id, l] of letti) if (!s().prenotazioni.some(p => p.id === id)) letti.delete(id); else { if (!A.vero) l.r = RC.attestaProva(s(), id, l.r.letto); l.x = RC.confronta(s(), id, l.r); } };
  function striscia() {
    rifai(); const L = [...letti], no = L.filter(([, l]) => !l.x.ok), fuori = L.filter(([, l]) => l.x.ok && ['no', 'attesa'].includes(l.x.E.k)), comm = L.reduce((a, [, l]) => a + l.x.E.comm, 0), tot = RC.seguite(s()).length, voce = ([id, l]) => `<button data-az="ppEsito" data-id="${id}"><span><b>${esc(nome(id))}</b><small>${esc(l.x.ok ? l.x.E.d : l.x.t)}</small></span><span class="q ${l.x.ok ? CLASSE[l.x.E.k] : 'no'}">${l.x.ok ? l.x.E.k === 'attesa' ? 'in verifica' : 'non incassato' : 'controlla'}</span></button>`;
    return `<div id="ppContatto" class="pan"><h2>In contatto con PayPal</h2><p class="${st.errore || no.length ? 'no' : 'nota'}">${st.corre ? 'Chiedo a PayPal…' : st.errore ? esc(st.errore) : !letti.size ? 'Non ho ancora chiesto a PayPal.' : no.length ? `${no.length === 1 ? 'Un pagamento non torna' : no.length + ' pagamenti non tornano'} con il gestionale.` : `Controllati ${letti.size} clienti su ${tot}: tutto torna.`}</p>${letti.size ? `<p class="nota">${st.quando ? `Ultimo controllo alle ${ora(st.quando)}. ` : ''}${A.vero ? `Si ripete da solo ogni 3 minuti finché la pagina è aperta. Commissioni lette da PayPal: ${eur(comm)}.` : 'Qui PayPal è finto.'}</p>` : ''}${no.length ? `<div class="el">${no.map(voce).join('')}</div>` : ''}${fuori.length ? `<h3 style="margin:18px 0 6px">Soldi non arrivati</h3><div class="el">${fuori.map(voce).join('')}</div>` : ''}<div class="fila">${bott('ppControlla', 'Controlla adesso', '', st.corre ? 'disabled' : '')}</div></div>`;
  }
  const stampa = D => pdf(D.titolo, D.sotto, d => {
    d.fascia(D.fascia, COLORI[D.k]); for (const [a, b] of D.righe) { d.testo(a, 42, d.y, 11, { grigio: 1, max: 140 }); d.testo(b, 190, d.y, 12, { b: 1, max: 360 }); d.riga(d.y + 9, .88); d.giu(27); } d.giu(8); for (const n of D.note) { d.testo(n, 42, d.y, 10, { grigio: 1, max: 510 }); d.giu(15); }
  }).then(b => scarica(D.nome, b));
  const errore = (t, e, id) => foglio(`<h2>${t}</h2><p class="no">${esc(e.message)}</p><div class="fila">${id ? bott('ppEsito', 'Guarda che cosa dice PayPal', 'acc', `data-id="${id}"`) : ''}${bott('chiudi', 'Chiudi', 'si')}</div>`);
  const attendi = t => foglio(`<h2>${t}</h2><p role="status">Chiedo a PayPal…</p>`);
  async function ricevuta(id) {
    const m = s().movimenti.find(m => m.id === id); if (!m) return; let r;
    try { if (m.metodo === 'PayPal' && m.pren) { attendi('Ricevuta'); r = (await chiedi(m.pren)).r; } const D = RC.ricevuta(s(), m, r); await stampa(D); if (r) K.chiudi(); } catch (e) { errore('Ricevuta non fatta', e, m.pren && m.metodo === 'PayPal' ? m.pren : ''); }
  }
  async function situazione(id) { try { let r; if (tocca(id)) { attendi('Pagato o non pagato'); r = (await chiedi(id)).r; } await stampa(RC.situazione(s(), id, r)); if (r) K.chiudi(); } catch (e) { errore('Documento non fatto', e); } }
  async function esito(id) {
    attendi(esc(nome(id))); let l; try { l = await chiedi(id); } catch (e) { return errore('PayPal non risponde', e); } const E = l.x.E, tr = (a, b, c = '') => `<tr class="${c}"><td>${a}</td><td>${b}</td></tr>`;
    foglio(`<h2>${esc(nome(id))}</h2><p style="font-weight:650"><span class="${CLASSE[E.k]}">${E.t}</span></p><p>${esc(E.d)}</p><table class="scala">${tr('Incassato da PayPal', eur(E.preso))}${E.comm ? tr('Commissione', '−' + eur(E.comm)) : ''}${E.reso ? tr('Restituito', '−' + eur(E.reso)) : ''}${tr('Segnato nel gestionale', eur(l.x.scritto), 'tot')}</table>${l.x.ok ? '<p><span class="ok">PayPal e gestionale dicono la stessa cosa.</span></p>' : `<p><span class="no">${esc(l.x.t)}.</span></p>`}<div class="fila">${bott('esitoPdf', 'PDF pagato o non pagato', 'acc', `data-id="${id}"`)}${bott('passeggero', 'Apri la prenotazione', '', `data-id="${id}"`)}${bott('chiudi', 'Chiudi', '')}</div>`); ridisegna();
  }
  return { striscia, letto: id => letti.get(id), AZ: { ppControlla: () => giro(true), ppEsito: d => esito(d.id), esitoPdf: d => situazione(d.id), ricevutaPag: d => ricevuta(d.id) }, giro };
}
