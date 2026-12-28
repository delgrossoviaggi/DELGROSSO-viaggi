/* DELGROSSO Viaggi — PRENOTAZIONE DA PAGARE: chi chiude o ricarica la pagina ritrova il pagamento.
   Il sito ricorda, solo su questo telefono, il link di pagamento della prenotazione appena fatta e lo ripropone in ogni pagina.
   Si cancella da solo quando la prenotazione è pagata, annullata o scaduta. */
(function () {
  'use strict';
  /* MANUTENZIONE DEI PAGAMENTI, per tutto il sito: «true» = non si prenota e non si paga, si scrive su WhatsApp. «false» = tutto attivo.
     Prova durante la manutenzione: prenota.html?prova=pagamenti riapre tutto per 24 ore, solo su quel telefono. */
  const MANUTENZIONE = false;
  const NUMERI = [['393662127916', '366 212 7916'], ['393208815899', '320 881 5899']];
  window.DGManutenzione = {
    attiva() {
      if (!MANUTENZIONE) return false;
      try {
        if (new URLSearchParams(location.search).get('prova') === 'pagamenti') localStorage.setItem('dg-prova-pagamenti', String(Date.now() + 86400000));
        return !(Number(localStorage.getItem('dg-prova-pagamenti')) > Date.now());
      } catch { return true; }
    },
    riquadro(titolo, testo, messaggio) {
      return `<div class="card stack manut" style="max-width:720px"><h2>${titolo}</h2><p>${testo}</p>
        <div class="manut-b">${NUMERI.map(([n, t]) => `<a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/${n}?text=${encodeURIComponent(messaggio)}">WhatsApp ${t}</a>`).join('')}</div>
        <p class="muted small">Solo messaggi WhatsApp, niente chiamate.</p></div>`;
    }
  };
  const K = 'dg-da-pagare';
  const leggi = () => { try { const d = JSON.parse(localStorage.getItem(K) || 'null'); if (!d || !d.id || !d.token) return null; if (d.fine && d.fine < Date.now()) { localStorage.removeItem(K); return null; } return d; } catch { return null; } };
  const salva = d => { try { localStorage.setItem(K, JSON.stringify(d)); } catch { /* memoria del telefono non disponibile: resta il link */ } };
  const togli = id => { try { const d = JSON.parse(localStorage.getItem(K) || 'null'); if (!id || (d && d.id === id)) localStorage.removeItem(K); } catch { } const b = document.getElementById('dgRipresa'); if (b) { b.remove(); document.body.classList.remove('con-ripresa'); } };
  const link = d => `paga.html#${d.id}.${encodeURIComponent(d.token)}`;
  const linkIntero = d => new URL(link(d), location.href).href;
  const ora = t => new Date(t).toLocaleTimeString('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' });
  /* browser dentro Instagram, Facebook, TikTok: Apple Pay e la conferma della banca spesso non funzionano */
  const app = () => { const m = navigator.userAgent.match(/Instagram|FBAN|FBAV|FB_IAB|musical_ly|TikTok/i); return m ? (/insta/i.test(m[0]) ? 'Instagram' : /tik|musical/i.test(m[0]) ? 'TikTok' : 'Facebook') : ''; };
  async function copia(t) { try { await navigator.clipboard.writeText(t); return true; } catch { try { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a); a.select(); const ok = document.execCommand('copy'); a.remove(); return ok; } catch { return false; } } }
  /* riquadro «salva il link»: serve a chi non può pagare subito o è dentro Instagram/Facebook */
  function riquadro(el, d) {
    if (!el) return; const url = linkIntero(d), a = app();
    const pan = document.querySelector('.pay-online'); if (a && pan) pan.before(el);
    el.innerHTML = `<div class="pay-link${a ? ' forte' : ''}">${a ? `<b>Sei dentro ${a}: qui il pagamento può bloccarsi.</b><p>Copia il link e incollalo in Safari o Chrome: ritrovi la prenotazione e paghi da lì.</p>` : `<b>Non riesci a pagare adesso?</b><p>Salva il link: riapri la prenotazione e paghi quando vuoi, prima della scadenza.</p>`}
      <div class="pay-link-b"><button type="button" class="btn btn-chiaro btn-piccolo" data-copia>Copia il link</button><a class="btn btn-wa btn-piccolo" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent('Pagamento della prenotazione DELGROSSO Viaggi: ' + url)}">Invialo su WhatsApp</a></div></div>`;
    const b = el.querySelector('[data-copia]'); b.addEventListener('click', async () => { b.textContent = await copia(url) ? 'Link copiato' : 'Tieni premuto il link qui sotto'; if (b.textContent !== 'Link copiato' && !el.querySelector('.pay-link-u')) { const p = document.createElement('p'); p.className = 'pay-link-u'; p.textContent = url; el.firstElementChild.appendChild(p); } });
  }
  window.DGDaPagare = { leggi, salva, togli, link, linkIntero, riquadro, app, ora };
  if (document.getElementById('pay')) return;
  const mostra = () => {
    const d = leggi(), m = document.getElementById('main'); if (window.DGManutenzione.attiva() || !d || !m || document.getElementById('dgRipresa')) return;
    const s = document.createElement('aside'); s.id = 'dgRipresa'; s.className = 'ripresa'; s.setAttribute('aria-label', 'Prenotazione da pagare');
    s.innerHTML = '<div class="wrap"><p><b>Hai una prenotazione da pagare</b><span></span></p><a class="btn btn-oro btn-piccolo">Paga ora</a></div>';
    s.querySelector('span').textContent = [d.viaggio, d.posti && d.posti.length ? (d.posti.length === 1 ? '1 posto' : d.posti.length + ' posti') : '', d.fine ? 'entro le ' + ora(d.fine) : ''].filter(Boolean).join(' · ');
    s.querySelector('a').href = link(d); m.after(s); document.body.classList.add('con-ripresa');
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mostra); else mostra();
  window.addEventListener('pageshow', e => { if (e.persisted && !leggi()) togli(); });
})();
