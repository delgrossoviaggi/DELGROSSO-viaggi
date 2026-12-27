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
  const rip = window.DGDaPagare, mia = rip && rip.leggi(), q = new URLSearchParams(location.search);
  /* si torna dalla pagina di PayPal: ?ritorno=1&token=<ordine> oppure ?annullato=1. La prenotazione è quella ricordata su questo telefono. */
  const annullato = q.has('annullato'), ordineRitorno = q.has('ritorno') && /^[A-Z0-9]{8,40}$/.test(q.get('token') || '') ? q.get('token') : '';
  if (annullato || q.has('ritorno')) { try { history.replaceState(null, '', mia ? rip.link(mia) : 'paga.html'); } catch (e) { console.warn(e); } }
  const m = (annullato || ordineRitorno) && mia ? [0, mia.id, encodeURIComponent(mia.token)] : String(location.hash || '').replace(/^#/, '').match(/^([0-9a-f-]{36})\.(.+)$/i);
  if (!m && ordineRitorno) {
    /* tornato in un altro browser: si incassa lo stesso, senza mostrare la prenotazione */
    box.innerHTML = '<p>Controllo il pagamento con PayPal…</p>';
    window.DGPagaOnline.ritorno(ordineRitorno).then(d => d.success ? show('Pagamento ricevuto: ' + eur(d.importo), 'La prenotazione è confermata' + (d.ricevuta ? ', ricevuta n. ' + d.ricevuta : '') + '. Grazie!', 'ok') : show('Pagamento non completato', d.error || 'Riapri il link della prenotazione e riprova.', 'err'))
      .catch(() => show('Non riusciamo a controllare il pagamento', 'Non pagare di nuovo: ricarica la pagina tra un minuto oppure scrivici su WhatsApp.', 'err'));
    return;
  }
  if (!m) { show(MOTIVI.PRENOTAZIONE_NON_TROVATA[0], MOTIVI.PRENOTAZIONE_NON_TROVATA[1], 'err'); return; }
  const bookingId = m[1], token = decodeURIComponent(m[2]);
  const salvata = mia && mia.id === bookingId ? mia : null;
  /* prenotazione fatta dal sito e pagata da qui: conferma in PDF, copia nel gestionale e avviso agli operatori, come nella pagina di prenotazione */
  const avvisa = () => fetch('https://chkuayhbmitdmzmmvona.supabase.co/functions/v1/dg108-avvisi', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'pagata', bookingId, token }), cache: 'no-store', keepalive: true }).catch(e => console.warn('Avviso operatori non mandato', e));
  async function conferma(d, dove) {
    if (!salvata || !salvata.ricevuta || !window.DGReceipt) return;
    try {
      const blob = await window.DGReceipt.generate({ ...salvata.ricevuta, pagatoOnline: d });
      const a = document.createElement('a'); a.className = 'btn btn-oro'; a.href = URL.createObjectURL(blob); a.download = 'conferma-' + (salvata.ricevuta.riferimento || 'prenotazione') + '.pdf'; a.textContent = 'Scarica la conferma in PDF'; dove.appendChild(a);
      const raw = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < raw.length; i += 8192) s += String.fromCharCode(...raw.subarray(i, i + 8192));
      if (typeof gestBridge === 'function') await gestBridge('archive-booking', { bookingId, token, pdfBase64: btoa(s) });
    } catch (e) { console.warn('Conferma PDF', e); }
  }
  /* il codice sta dopo il «#»: non arriva a nessun server e la pagina non lo passa ad altri siti (no-referrer) */

  async function start() {
    box.innerHTML = `<div class="pay-sum" id="paySum" hidden></div><div class="pay-online" id="payPanel"><p class="muted">Preparo il pagamento…</p></div><div id="payLink"></div>${CONTATTI}`;
    const panel = document.getElementById('payPanel'), sum = document.getElementById('paySum');
    if (!window.DGPagaOnline) { show('Pagamento non disponibile', 'La pagina non si è caricata del tutto: ricaricala e riprova.', 'err'); return; }
    const pagato = d => {
        document.getElementById('payLink').innerHTML = '';
        if (rip) rip.togli(bookingId);
        avvisa();
        sum.hidden = false;
        sum.innerHTML = `<p class="pay-done">Grazie! Hai pagato ${esc(eur(d.importo))}${d.ricevuta ? ', ricevuta n. ' + esc(d.ricevuta) : ''}. Puoi chiudere questa pagina: DELGROSSO vede il pagamento subito.</p>`;
        conferma(d, sum);
    };
    /* ordine già approvato su PayPal (ritorno, o pagina chiusa dopo aver pagato): si incassa prima di proporre un altro pagamento */
    const ordine = ordineRitorno || (salvata && salvata.ordine) || '';
    let avviso = annullato ? 'Pagamento interrotto: non è stato preso nulla. Puoi riprovare.' : '';
    if (ordine && !annullato) {
      panel.innerHTML = '<p class="muted">Controllo il pagamento con PayPal…</p>';
      let d = null;
      for (let i = 0; i < 5; i++) {
        try { d = await window.DGPagaOnline.ritorno(ordine); } catch (e) { d = null; }
        if (d && d.motivo !== 'IN_CORSO') break;
        await new Promise(ok => setTimeout(ok, 2000));
      }
      if (!d) { panel.innerHTML = '<p class="err"><b>Non riusciamo a controllare il pagamento.</b> Non pagare di nuovo: ricarica la pagina tra un minuto.</p>'; return; }
      if (d.success) { panel.innerHTML = '<div class="ok-box"><b>Pagamento ricevuto. La prenotazione è confermata.</b></div>'; pagato(d); return; }
      if (d.attesa || d.fermo) { panel.innerHTML = `<p>${esc(d.error)}</p>`; return; }
      if (ordineRitorno) avviso = d.error || '';
    }
    const r = await window.DGPagaOnline.mount(panel, { bookingId, token, intero: true, link: true, onPaid: pagato });
    if (!r || !r.ok) {
      const k = r && r.motivo && MOTIVI[r.motivo];
      if (r && r.motivo === 'MANUTENZIONE') { box.innerHTML = window.DGManutenzione.riquadro('Pagamenti online in manutenzione', 'La tua prenotazione resta registrata. Per pagare scrivici su WhatsApp, oppure riprova più tardi con lo stesso link.', 'Buongiorno, devo pagare una prenotazione. Nome e cognome: …'); return; }
      if (k) { if (rip) rip.togli(bookingId); return show(k[0], k[1], k[2]); }
      if (r && r.enabled === false) return show('Pagamento online non disponibile', 'In questo momento il pagamento online è sospeso: contatta DELGROSSO per pagare.', 'err');
      return show('Pagamento non disponibile', (r && r.message) || 'Il pagamento online non si è caricato: controlla la connessione e ricarica la pagina.', 'err');
    }
    sum.hidden = false;
    sum.innerHTML = `${r.descrizione ? `<p class="pay-trip">${esc(nice(r.descrizione))}</p>` : ''}<p class="pay-due">Da pagare <b>${esc(eur(r.importo))}</b></p>${r.codice ? `<p class="muted small">Prenotazione ${esc(r.codice)}</p>` : ''}${r.scadeAlle && rip ? `<p class="pay-fine">Paga entro le <b>${esc(rip.ora(r.scadeAlle))}</b>, poi la prenotazione si annulla.</p>` : ''}`;
    if (avviso) { const a = document.createElement('p'); a.className = 'pay-msg err'; a.setAttribute('role', 'status'); a.textContent = avviso; panel.prepend(a); }
    if (rip) rip.riquadro(document.getElementById('payLink'), { id: bookingId, token });
  }
  start().catch(e => { console.error(e); show('Pagamento non disponibile', 'Qualcosa non ha funzionato: ricarica la pagina e riprova.', 'err'); });
})();
