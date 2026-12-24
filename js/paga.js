/* DELGROSSO Viaggi — PAGA CON IL LINK (paga.html#<prenotazione>.<codice>).
   Per le prenotazioni fatte al telefono, su WhatsApp o in ufficio: DELGROSSO manda il link al cliente,
   il cliente vede la gita e quanto resta da pagare e paga con carta (anche prepagata), PayPal, Apple Pay o Google Pay.
   L'importo lo decide il gestionale; il pagamento si registra da solo sulla prenotazione, con la ricevuta.
   Il link apre solo quella prenotazione: senza il codice giusto non si vede niente. */
(function () {
  'use strict';
  const esc = s => String(s ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
  /* titoli scritti in maiuscolo nel gestionale: si leggono meglio così («Napoli & Spaccanapoli 25/12/2026 - 3 posti») */
  const nice = t => /[a-zà-ù]/.test(String(t).replace(/posti?$/, '')) ? String(t) : String(t).toLowerCase().replace(/(^|[\s'(&/-])([a-zà-ù])/g, (m, a, c) => a + c.toUpperCase()).replace(/\b(E|Di|De|Del|Della|In|A|Al|Alla|Da|Con|Per|Posto|Posti)\b/g, w => w.toLowerCase());
  const eur = n => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(Number(n) || 0);
  const box = document.getElementById('pay');
  /* menu del sito e anno nel piè di pagina (come nelle altre pagine) */
  const hdr = document.querySelector('.site-header'), mb = document.querySelector('.menu-btn');
  if (mb && hdr) mb.addEventListener('click', () => { const o = hdr.classList.toggle('open'); mb.setAttribute('aria-expanded', String(o)); mb.setAttribute('aria-label', o ? 'Chiudi il menu' : 'Apri il menu'); });
  document.querySelectorAll('[data-year]').forEach(x => { x.textContent = new Date().getFullYear(); });
  if (!box) return;
  const CONTATTI = `<p class="muted small">Per informazioni: <a href="tel:+393205730466">Raffaele 320 573 0466</a> · <a href="tel:+393662127916">Nicola 366 212 7916</a> · <a href="https://wa.me/393208815899" target="_blank" rel="noopener">WhatsApp 320 881 5899</a></p>`;
  const MOTIVI = {
    GIA_PAGATA: ['Questa prenotazione è già pagata', 'Non devi pagare altro. Grazie e buon viaggio con DELGROSSO!', 'ok'],
    ANNULLATA: ['Questa prenotazione non è più attiva', 'Risulta annullata: se pensi che sia un errore scrivici o chiamaci.', 'err'],
    SCADUTA: ['Il tempo per pagare è scaduto', 'La prenotazione si è annullata e i posti sono tornati liberi. Puoi prenotare di nuovo dal sito.', 'err'],
    PARTITA: ['La gita è già partita', 'Per questa prenotazione non si può più pagare online.', 'err'],
    PRENOTAZIONE_NON_TROVATA: ['Link non valido', 'Il link è incompleto o non corrisponde a nessuna prenotazione. Chiedi a DELGROSSO di mandartelo di nuovo.', 'err']
  };
  const show = (title, text, kind) => {
    box.innerHTML = `<div class="${kind === 'ok' ? 'ok-box' : 'err'}"><b>${esc(title)}</b><br>${esc(text)}</div>${CONTATTI}`;
  };
  const m = String(location.hash || '').replace(/^#/, '').match(/^([0-9a-f-]{36})\.(.+)$/i);
  if (!m) { show(MOTIVI.PRENOTAZIONE_NON_TROVATA[0], MOTIVI.PRENOTAZIONE_NON_TROVATA[1], 'err'); return; }
  const bookingId = m[1], token = decodeURIComponent(m[2]);
  /* il codice sta dopo il «#»: non arriva a nessun server e la pagina non lo passa ad altri siti (no-referrer) */

  async function start() {
    box.innerHTML = `<div class="pay-sum" id="paySum" hidden></div><div class="pay-online" id="payPanel"><p class="muted">Preparo il pagamento…</p></div>${CONTATTI}`;
    const panel = document.getElementById('payPanel'), sum = document.getElementById('paySum');
    if (!window.DGPagaOnline) { show('Pagamento non disponibile', 'La pagina non si è caricata del tutto: ricaricala e riprova.', 'err'); return; }
    const r = await window.DGPagaOnline.mount(panel, {
      bookingId, token, intero: true, link: true,
      onPaid: d => {
        sum.hidden = false;
        sum.innerHTML = `<p class="pay-done">Grazie! Hai pagato ${esc(eur(d.importo))}${d.ricevuta ? ', ricevuta n. ' + esc(d.ricevuta) : ''}. Puoi chiudere questa pagina: DELGROSSO vede il pagamento subito.</p>`;
      }
    });
    if (!r || !r.ok) {
      const k = r && r.motivo && MOTIVI[r.motivo];
      if (k) return show(k[0], k[1], k[2]);
      if (r && r.enabled === false) return show('Pagamento online non disponibile', 'In questo momento il pagamento online è sospeso: contatta DELGROSSO per pagare.', 'err');
      return show('Pagamento non disponibile', (r && r.message) || 'Il pagamento online non si è caricato: controlla la connessione e ricarica la pagina.', 'err');
    }
    sum.hidden = false;
    sum.innerHTML = `${r.descrizione ? `<p class="pay-trip">${esc(nice(r.descrizione))}</p>` : ''}<p class="pay-due">Da pagare <b>${esc(eur(r.importo))}</b></p>${r.codice ? `<p class="muted small">Prenotazione ${esc(r.codice)}</p>` : ''}`;
  }
  start().catch(e => { console.error(e); show('Pagamento non disponibile', 'Qualcosa non ha funzionato: ricarica la pagina e riprova.', 'err'); });
})();
