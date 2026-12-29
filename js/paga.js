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
  /* «Napoli 17/01/2027 - 2 posti» → titolo, giorno e posti separati; se il testo è diverso resta com'è */
  const dividi = t => {
    const m = String(t || '').match(/^(.*?)\s+(\d{2})\/(\d{2})\/(\d{4}) - (\d+ posti?)$/i);
    if (!m) return { gita: nice(t || '') };
    const g = new Date(+m[4], m[3] - 1, +m[2], 12).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    return { gita: nice(m[1].replace(/\s*[-–—]?\s*\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4}$/, '')), data: g.charAt(0).toUpperCase() + g.slice(1), posti: m[5].toLowerCase().replace(/ posti?$/, ''), giorno: `${m[4]}-${m[3]}-${m[2]}` };
  };
  const eur = n => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(Number(n) || 0);
  const box = document.getElementById('pay');
  /* menu del sito e anno nel piè di pagina (come nelle altre pagine) */
  const hdr = document.querySelector('.site-header'), mb = document.querySelector('.menu-btn');
  if (mb && hdr) mb.addEventListener('click', () => { const o = hdr.classList.toggle('open'); mb.setAttribute('aria-expanded', String(o)); mb.setAttribute('aria-label', o ? 'Chiudi il menu' : 'Apri il menu'); });
  document.querySelectorAll('[data-year]').forEach(x => { x.textContent = new Date().getFullYear(); });
  if (!box) return;
  const CONTATTI = `<p class="muted small">Per informazioni: <a href="https://wa.me/393208815899" target="_blank" rel="noopener">WhatsApp 320 881 5899</a> (solo messaggi)</p>`;
  const MOTIVI = {
    GIA_PAGATA: ['Questa prenotazione è già pagata', 'Non devi pagare altro. Grazie e buon viaggio con DELGROSSO!', 'ok'],
    ANNULLATA: ['Questa prenotazione non è più attiva', 'Risulta annullata: se pensi che sia un errore scrivici su WhatsApp.', 'err'],
    SCADUTA: ['Il tempo per pagare è scaduto', 'La prenotazione si è annullata e i posti sono tornati liberi. Puoi prenotare di nuovo dal sito.', 'err'],
    PARTITA: ['La gita è già partita', 'Per questa prenotazione non si può più pagare online.', 'err'],
    PRENOTAZIONE_NON_TROVATA: ['Link non valido', 'Il link è incompleto o non corrisponde a nessuna prenotazione. Chiedi a DELGROSSO di mandartelo di nuovo.', 'err']
  };
  const show = (title, text, kind) => {
    box.innerHTML = `<div class="${kind === 'ok' ? 'ok-box' : 'err'}"><b>${esc(title)}</b><br>${esc(text)}</div>${title === MOTIVI.SCADUTA[0] ? '<p style="margin-top:14px"><a class="btn btn-oro btn-largo" href="viaggi.html">Vedi le partenze</a></p>' : ''}${CONTATTI}`;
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
    let gita = salvata ? salvata.biglietto || { gita: salvata.viaggio, codice: salvata.ricevuta && salvata.ricevuta.riferimento } : {};
    const pagato = d => {
        document.getElementById('payLink').innerHTML = '';
        if (rip) rip.togli(bookingId);
        avvisa();
        /* una sola conferma: il riquadro dei pagamenti sparisce e il biglietto diventa «pagato» */
        panel.hidden = true; sum.hidden = false;
        sum.innerHTML = window.DGPagaOnline.riepilogo({ ...gita, importo: d.importo, ricevuta: d.ricevuta, pagata: true }) + '<p class="pay-done">Grazie! La prenotazione è confermata. Puoi chiudere questa pagina: DELGROSSO vede il pagamento subito.</p>';
        const h = document.querySelector('.page-top h1'); if (h) h.textContent = 'Prenotazione pagata';
        window.scrollTo({ top: 0, behavior: 'smooth' });
        conferma(d, sum);
    };
    /* ordine già approvato su PayPal (ritorno, o pagina chiusa dopo aver pagato): si incassa prima di proporre un altro pagamento */
    const ordine = ordineRitorno || (salvata && salvata.ordine) || '';
    let avviso = annullato ? 'Pagamento interrotto: non è stato preso nulla. Puoi riprovare.' : '';
    const dinuovo = t => { panel.innerHTML = `<p class="pay-msg">${esc(t)}</p><button type="button" class="pay-card-go">Controlla di nuovo</button>`; panel.querySelector('button').addEventListener('click', () => location.reload()); };
    if (ordine && !annullato) {
      panel.innerHTML = '<p class="muted">Controllo il pagamento con PayPal…</p>';
      let d = null;
      for (let i = 0; i < 4; i++) {
        try { d = await window.DGPagaOnline.ritorno(ordine); } catch (e) { d = null; }
        if (d && d.motivo !== 'IN_CORSO') break;
        await new Promise(ok => setTimeout(ok, 2000));
      }
      if (!d) { dinuovo('Non riusciamo a controllare il pagamento. Non pagare di nuovo: aspetta un minuto e tocca il pulsante.'); return; }
      if (d.success) { panel.innerHTML = '<div class="ok-box"><b>Pagamento ricevuto. La prenotazione è confermata.</b></div>'; pagato(d); return; }
      if (d.attesa || d.fermo || d.motivo === 'IN_CORSO') { dinuovo(d.error); return; }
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
    /* da questo telefono si sa tutto (fermata, posti, piantina); con il link aperto altrove restano gita, giorno, quanti posti e codice */
    const letto = dividi(r.descrizione);
    gita = salvata && salvata.biglietto ? { ...salvata.biglietto, codice: r.codice || salvata.biglietto.codice } : { ...letto, posti: '', quanti: letto.posti, codice: r.codice };
    const mostra = () => {
    sum.innerHTML = window.DGPagaOnline.riepilogo({ ...gita, importo: r.importo, tempo: r.scadeAlle && rip ? `<p class="pay-tk-t">entro le <b>${esc(rip.ora(r.scadeAlle))}</b></p>` : '' });
    };
    mostra();
    /* foto della gita per chi apre il link da un altro telefono: si cerca tra le partenze pubbliche, senza far aspettare il pagamento */
    if (!gita.foto && typeof getGestionaleTrips === 'function') getGestionaleTrips().then(tt => {
      const stesse = (tt || []).filter(t => String(t.data_partenza).slice(0, 10) === letto.giorno), t = stesse.find(x => dividi(`${x.titolo || x.destinazione} ${letto.giorno.split('-').reverse().join('/')} - 1 posto`).gita === letto.gita) || (stesse.length === 1 ? stesse[0] : null);
      gita.foto = window.DGPagaOnline.foto(t);
      const f = sum.querySelector('.pay-tk-f'); if (f) { f.querySelector('img').src = gita.foto; f.hidden = false; }
    }).catch(e => console.warn('Foto della gita', e));
    if (avviso) { const a = document.createElement('p'); a.className = 'pay-msg err'; a.setAttribute('role', 'status'); a.textContent = avviso; panel.prepend(a); }
    if (rip) rip.riquadro(document.getElementById('payLink'), { id: bookingId, token });
  }
  start().catch(e => { console.error(e); show('Pagamento non disponibile', 'Qualcosa non ha funzionato: ricarica la pagina e riprova.', 'err'); });
})();
