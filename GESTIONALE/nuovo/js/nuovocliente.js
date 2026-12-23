/* NUOVO CLIENTE: aggiunge un cliente in rubrica anche senza prenotazione (come «+ Nuovo cliente» della versione web).
   Se il telefono c'è già, lo dice prima di salvare: niente doppioni. */
import { get, post } from './api.js';
import { esc, titleCase, phoneDigits } from './util.js';
import { sheet, closeSheet, toast } from './ui.js';

let after = null;
export function newClientSheet(done = null, pre = {}) {
  after = done;
  sheet(`<div class="row2 tight"><label class="field">Nome<input id="ncNome" value="${esc(pre.nome || '')}" autocomplete="off" autocapitalize="words"></label><label class="field">Cognome<input id="ncCogn" value="${esc(pre.cognome || '')}" autocomplete="off" autocapitalize="words"></label></div>
    <div class="row2 tight"><label class="field">Telefono<input id="ncTel" type="tel" inputmode="tel" value="${esc(pre.telefono || '')}"></label><label class="field">Paese<input id="ncCitta" value="${esc(pre.citta || '')}" autocomplete="off"></label></div>
    <label class="field">Email (facoltativa)<input id="ncMail" type="email" autocomplete="off"></label>
    <label class="field">Note<input id="ncNote" placeholder="es. preferisce i posti davanti" autocomplete="off"></label>
    <p id="ncWarn" class="muted small" hidden></p>
    <button class="btn primary" data-act="ncOk">Aggiungi il cliente</button>`, { title: 'Nuovo cliente' });
  setTimeout(() => { const i = document.getElementById('ncNome'); if (i) i.focus(); }, 60);
}
async function save(el, force) {
  const v = id => ((document.getElementById(id) || {}).value || '').trim();
  const nome = titleCase(v('ncNome')), cognome = titleCase(v('ncCogn')), tel = v('ncTel'), d = phoneDigits(tel);
  if (nome.length < 2) return toast('Scrivi il nome.', true);
  if (tel && d.length < 9) return toast('Il telefono sembra incompleto.', true);
  el.disabled = true;
  try {
    if (d.length >= 9 && !force) {
      const k = d.slice(-9).split('').join('[^0-9]*');
      const ex = await get('clienti', { select: 'id,nome,cognome,telefono', telefono: 'match.' + k + '$', limit: '3' }).catch(() => []);
      if (ex && ex.length) {
        const w = document.getElementById('ncWarn'); el.disabled = false;
        if (w) { w.hidden = false; w.innerHTML = `Con questo numero c’è già <b>${esc(titleCase([ex[0].nome, ex[0].cognome].join(' ')))}</b>. Tocca di nuovo per aggiungerlo lo stesso.`; }
        el.dataset.force = '1'; el.textContent = 'Aggiungi lo stesso'; return;
      }
    }
    await post('clienti', { nome, cognome, telefono: tel || null, email: v('ncMail') || null, citta: v('ncCitta') || null, note: v('ncNote') || null, provenienza: 'Gestionale' }, 'return=minimal');
    closeSheet(); toast(nome + ' aggiunto ai clienti');
    if (after) after();
  } catch (e) { el.disabled = false; toast(/permission|policy|42501/i.test(e.message) ? 'Non hai il permesso di aggiungere clienti.' : e.message, true); }
}
export const nuovoClienteActions = {
  ncOk(el) { return save(el, el.dataset.force === '1'); }
};
