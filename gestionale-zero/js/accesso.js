/* ACCESSO, come nel gestionale attuale: nome operatore e password, si resta dentro finché non si esce.
   Qui è una prova: la password è una parola finta, non si manda niente in rete e quella vera non va scritta.
   Con i dati veri si userà la stessa funzione di adesso (dg2-operator-login) e la stessa sessione vale per la versione app e per quella web. */
export const GESTIONALE_ATTUALE = 'https://www.delgrossoviaggi.it/GESTIONALE/index.html', AVVISI_TELEFONO = 'https://www.delgrossoviaggi.it/GESTIONALE/nuovo/#/impostazioni';
const K = 'dg-zero-dentro', PAROLA = 'prova';
export const dentro = operatori => { try { const c = localStorage.getItem(K); return operatori.includes(c) ? c : ''; } catch { return ''; } };
export function verifica(operatori, nome, password) { const o = operatori.find(o => o.toLowerCase() === String(nome).trim().toLowerCase()); if (!o || String(password).trim().toLowerCase() !== PAROLA) throw new Error('Nome o password non corretti.'); return o; }
export const esci = () => { try { localStorage.removeItem(K); } catch {} };
export function schermata(el, operatori, entra) {
  el.innerHTML = `<div class="ac-foto"><img src="img/bus-rosso.webp" alt=""></div><form autocomplete="off"><img src="img/logo.png" alt="DELGROSSO Viaggi"><h1>Gestionale</h1><p>Entra con il tuo nome operatore.</p><label>Nome operatore<input name="nome" autocapitalize="none" autocomplete="off" required></label><label>Password<input name="pw" type="password" autocomplete="off" required></label><p class="err" role="alert"></p><button class="bt acc">Entra</button><button class="bt web" name="web" value="1">Entra nella versione web</button><p class="ac-nota">È una prova: scrivi <b>nicola</b> o <b>raffaele</b> e la password <b>prova</b>. Non usare quella vera.</p></form>`;
  el.hidden = false; el.querySelector('form').onsubmit = e => { e.preventDefault(); const f = e.target; try { const o = verifica(operatori, f.nome.value, f.pw.value); try { localStorage.setItem(K, o); } catch {} el.hidden = true; el.innerHTML = ''; entra(o, e.submitter?.name === 'web'); } catch (x) { f.querySelector('.err').textContent = x.message; } };
}
