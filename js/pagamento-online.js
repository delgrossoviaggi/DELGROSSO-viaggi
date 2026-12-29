/* DELGROSSO Viaggi — pagamento online della prenotazione (carta anche prepagata, Apple Pay, Google Pay e conto PayPal).
   Tutti i soldi arrivano sul conto PayPal Business. L'importo lo decide il gestionale (quello che manca da pagare).
   Se il pagamento online non è attivo, o PayPal non si carica, il riquadro resta nascosto e vale il pagamento in contanti. */
(function () {
  'use strict';
  const API = 'https://chkuayhbmitdmzmmvona.supabase.co/functions/v1/dg-paypal';
  const eur = n => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(Number(n) || 0);
  const esc = s => String(s ?? '').replace(/[&<>'"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[c]));
  /* Apple Pay e Google Pay: compaiono solo se PayPal li dichiara attivi per il conto e il telefono li supporta.
     Se PayPal ne rifiuta uno, il pulsante si nasconde e restano carta e PayPal. «false» li spegne tutti e due. */
  const WALLET = true;
  /* Carta sulla pagina intera di PayPal: il cliente va su PayPal, scrive la carta, conferma con la banca e torna qui da solo.
     Funziona anche dentro Instagram e se il resto di PayPal non si carica. «false» = quattro campi sulla pagina (MODULO_CARTA),
     che restano anche come riserva se PayPal non dà il link. */
  const CARTA_PAGINA = true;
  /* «true» = prima i quattro campi sul nostro sito, senza conto PayPal né registrazione; la pagina PayPal compare sotto solo se qualcosa
     non va. «false» = subito la pagina PayPal. */
  const CARTA_SUL_SITO = true;
  const manutenzione = () => !!(window.DGManutenzione && window.DGManutenzione.attiva()); /* interruttore in js/ripresa.js */
  const PAGINA_CARTA = eur => `<div class="pay-form"><button type="button" class="pay-card-go" id="dgCartaVai">Paga ${eur} con la carta</button>
      <p class="muted small">Anche prepagata, senza conto PayPal. Si apre la pagina sicura di PayPal: scrivi email e dati della carta, conferma e torni qui da solo. Se ti chiede di accedere, scegli <b>«Paga con una carta»</b>.</p></div>`;
  /* Carta scritta direttamente sulla pagina: i quattro campi sono riquadri di PayPal, il sito non vede i dati. */
  const ICONA_CARTA = '<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/></svg>';
  /* chiuso finché non si sceglie la carta: i campi si preparano subito, così all'apertura sono già pronti e della misura giusta */
  const MODULO_CARTA = eur => `<button type="button" class="pay-scelta" id="dgCartaApri" aria-expanded="false" aria-controls="dgCartaCampi">${ICONA_CARTA}<span><b>Paga con la carta</b>Anche prepagata</span></button>
      <div class="pay-form" id="dgCartaCampi" data-aperta="no">
      <label>Numero della carta</label><div class="pf" id="dgNumero"></div>
      <div class="pf-due"><div><label>Scadenza</label><div class="pf" id="dgScadenza"></div></div><div><label>CVV <span class="small">(sul retro)</span></label><div class="pf" id="dgCvv"></div></div></div>
      <label>Nome e cognome sulla carta</label><div class="pf" id="dgNome"></div>
      <button type="button" class="pay-card-go" id="dgCardVai">Paga ${eur}</button>
      <p class="muted small">Se la banca lo chiede, approva il pagamento dalla sua app.</p></div>`;
  /* Riserva, se il modulo sulla pagina non è disponibile. Guida per chi paga con la carta. La finestra di PayPal copre la pagina: la guida si legge prima, poi si tocca il pulsante PayPal.
     Le voci tra «» sono quelle del modulo PayPal in italiano (controllate il 26/12/2026). */
  const GUIDA_CARTA = `<button type="button" class="pay-card-open" id="dgCardOpen" aria-expanded="false" aria-controls="dgCardGuida"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/></svg>Paga con la carta</button>
    <div class="pay-guide" id="dgCardGuida" hidden>
      <h4>Come pagare con la carta</h4>
      <p class="muted small">Non serve avere un conto PayPal. Tieni la carta a portata di mano.</p>
      <ol>
        <li>Tocca il pulsante nero <b>«Carta di debito o credito»</b> qui sotto: si apre la pagina sicura di PayPal.</li>
        <li>Controlla che il paese sia <b>Italia</b>, poi scrivi email e numero di telefono.</li>
        <li>Scegli il tipo di carta e scrivi <b>numero, scadenza e CVV</b> (di solito le 3 cifre sul retro).</li>
        <li>Scrivi nome, cognome e indirizzo dell’intestatario della carta.</li>
        <li>Non vuoi un conto PayPal? <b>Spegni</b> la voce «Salva dati e crea un conto PayPal».</li>
        <li>Tocca il pulsante in fondo per pagare. Se la tua banca lo chiede, approva dall’app o con il codice.</li>
      </ol>
      <p class="pay-guide-ok">Poi torna qui: quando vedi <b>«Pagamento ricevuto»</b> il posto è confermato.</p>
      <div id="dgCardBtn"></div>
      <p class="muted small">Se la pagina di PayPal non si apre, tocca «Continua» nella schermata scura.</p>
    </div>`;
  const LUCCHETTO = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4.5" y="10.5" width="15" height="10" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/></svg>';
  const NOMI = { paypal: 'PayPal', card: 'carta', applepay: 'Apple Pay', googlepay: 'Google Pay' };

  async function call(action, body) {
    /* tempo massimo: con la rete debole una richiesta senza risposta lascerebbe la schermata ferma per sempre */
    const stop = typeof AbortController === 'function' ? new AbortController() : null, t = stop && setTimeout(() => stop.abort(), action === 'capture' || action === 'ritorno' ? 30000 : 20000);
    let r, d = null;
    try {
      r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...body }), cache: 'no-store', keepalive: action === 'report', ...(stop ? { signal: stop.signal } : {}) });
      d = await r.json().catch(() => null);
    } catch { throw new Error('Connessione interrotta. Controlla la rete e riprova.'); }
    finally { if (stop) clearTimeout(t); }
    if (d && r.status >= 500 && action === 'capture') throw new Error(d.error || 'Servizio non raggiungibile.');
    if (!d) throw new Error('Servizio di pagamento non raggiungibile. Riprova tra qualche secondo.');
    return d;
  }
  const APPROVA = 'Se la tua banca chiede la conferma, approvala e poi torna qui senza chiudere la pagina.';
  const ATTESA_SCRIPT = 15000, ATTESA_CAMPI = 12000, ATTESA_BANCA = 60000, ATTESA_RITORNO = 8000, MAX_IN_CORSO = 10 * 60000;
  /* pagamento avviato e non ancora concluso: finché dura, il conto alla rovescia non deve togliere la schermata al cliente */
  let inCorsoDa = 0;
  const inCorso = () => !!inCorsoDa && Date.now() - inCorsoDa < MAX_IN_CORSO;
  const pausa = ms => new Promise(ok => setTimeout(ok, ms));
  const scripts = {};
  function load(src, attrs) {
    if (!scripts[src]) scripts[src] = new Promise((ok, ko) => {
      const s = document.createElement('script'); s.src = src; s.async = true;
      Object.entries(attrs || {}).forEach(([k, v]) => s.setAttribute(k, v));
      const via = e => { delete scripts[src]; if (s.remove) s.remove(); ko(e); };
      /* se PayPal non risponde non si aspetta all'infinito: si prosegue con la carta sulla pagina di PayPal */
      const t = setTimeout(() => via(Object.assign(new Error('troppo lento'), { lento: true })), ATTESA_SCRIPT);
      s.onload = () => { clearTimeout(t); ok(); }; s.onerror = () => { clearTimeout(t); via(new Error('script')); }; document.head.appendChild(s);
    });
    return scripts[src];
  }

  /* DIARIO DEL PAGAMENTO: ogni passaggio finisce nei registri della funzione dg-paypal, così se qualcosa si ferma si sa dove.
     Mai dati della carta o personali: solo il nome del passaggio, il metodo e il numero dell'ordine PayPal. */
  const traccia = (o, evento, source, orderId, dettaglio) => { call('report', { bookingId: o.bookingId, token: o.token, evento, source, orderId: orderId || '', dettaglio: String((dettaglio && dettaglio.message) || dettaglio || '').slice(0, 200) }).catch(() => {}); };
  /* el: contenitore; o: { bookingId, token, onPaid(result), obbligatorio, intero, link (pagamento dal link mandato da DELGROSSO) } */
  async function mount(el, o) {
    if (!el || !o || !o.bookingId || !o.token) return { ok: false };
    /* niente neve e animazioni mentre si paga: sui telefoni rallentano la pagina e distraggono */
    if (document.documentElement) document.documentElement.classList.add('festa-leggera');
    let cfg;
    const chiedi = () => call('config', { bookingId: o.bookingId, token: o.token });
    try { cfg = await chiedi().catch(() => pausa(1000).then(chiedi)); } catch (e) { return { ok: false, message: e.message }; }
    const no = { ok: false, motivo: cfg && cfg.motivo, message: cfg && cfg.message, scadeAlle: cfg && cfg.scadeAlle, enabled: !!(cfg && cfg.enabled) };
    if (!cfg || !cfg.enabled || !cfg.clientId || !cfg.payable || !(cfg.importo > 0)) return no;
    if (manutenzione()) return { ...no, motivo: 'MANUTENZIONE', message: 'I pagamenti online sono in manutenzione.' };
    const amount = Number(cfg.importo);
    const sdk = c => `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(cfg.clientId)}&currency=EUR&intent=capture&components=${c}&enable-funding=card&locale=it_IT`;
    const tutti = sdk(WALLET ? 'buttons,applepay,googlepay,card-fields' : 'buttons,card-fields'), pt = { 'data-page-type': 'checkout' };
    try { await load(tutti, pt).catch(e => { if (e.lento) throw e; return new Promise(r => setTimeout(r, 700)).then(() => load(tutti, pt)); }); /* secondo tentativo: a volte PayPal non risponde al primo */ }
    catch (lento) { /* conto non abilitato ad Apple Pay / Google Pay: restano PayPal e carta */
      try { if (lento && lento.lento) throw lento; await load(sdk('buttons'), { 'data-page-type': 'checkout' }); } catch (e) { traccia(o, 'paypal-non-caricato', '', '', e); if (!CARTA_PAGINA) return { ...no, message: 'Il pagamento online non si è caricato: controlla la connessione e riprova.' }; } }
    const paypal = window.paypal && window.paypal.Buttons ? window.paypal : null;
    if (!paypal && !CARTA_PAGINA) return { ...no, message: 'Il pagamento online non si è caricato: riprova.' };

    el.innerHTML = `<h3>${o.intero || o.obbligatorio ? 'Scegli come pagare' : 'Vuoi pagare subito tutto online? ' + esc(eur(amount))}</h3>
      ${o.intero || o.obbligatorio ? '' : '<p class="muted small">Così non devi versare l’acconto in contanti.</p>'}
      <div class="pay-wallets"><div id="dgApple" hidden></div><div id="dgGoogle" hidden></div></div>
        ${paypal ? '<div id="dgPayPal"></div>' : ''}
      <div id="dgModulo" hidden></div>
      <p class="pay-msg" id="dgPayMsg" role="status" hidden></p>
      <div class="pay-aiuto" id="dgAiuto" hidden></div>
      <div id="dgCard" hidden>${GUIDA_CARTA}</div>
      <p class="pay-sicuro">${LUCCHETTO}<span>Pagamento sicuro gestito da PayPal: noi non vediamo i dati della carta. Non serve un conto PayPal.</span></p>`;
    el.hidden = false;
    const msgBox = el.querySelector('#dgPayMsg');
    const say = (t, bad) => { msgBox.textContent = t; msgBox.className = 'pay-msg' + (bad ? ' err' : ''); msgBox.hidden = !t;
      /* sul telefono il messaggio può restare fuori schermo: lo si porta in vista */
      if (t && bad && msgBox.scrollIntoView) msgBox.scrollIntoView({ behavior: 'smooth', block: 'center' }); };
    let finished = false, ultimo = '';
    const KO = o.obbligatorio ? 'Pagamento non riuscito. Riprova o usa un altro metodo.' : 'Pagamento non riuscito. Riprova o paga in contanti.';
    const createOrder = async (source, carta) => {
      say('');
      const d = await call('create', { bookingId: o.bookingId, token: o.token, source, carta: carta === true });
      if (!d.success || !d.orderId) throw new Error(d.error || 'Pagamento non avviato.');
      ultimo = d.orderId; inCorsoDa = Date.now();
      /* si ricorda l'ordine su questo telefono: se la pagina si ricarica (succede tornando dall'app della banca), prima di riproporre il pagamento si controlla com'è andato */
      const rip = window.DGDaPagare;
      if (rip) { const m = rip.leggi(); rip.salva({ ...(m && m.id === o.bookingId ? m : { id: o.bookingId, token: o.token, fine: Date.parse(cfg.scadeAlle || '') || Date.now() + 86400000 }), ordine: d.orderId }); }
      return d.orderId;
    };
    /* gli errori dentro la finestra di PayPal non passano dal server: si segnalano per poterli capire */
    const segnala = (source, e) => traccia(o, 'errore', source, ultimo, e);
    const passo = (evento, source, dettaglio) => traccia(o, evento, source, ultimo, dettaglio);
    const capture = async (orderId, source) => {
      say('Registro il pagamento…'); aiuto('');
      /* tornando dall'app della banca la rete può cadere proprio qui: si richiede l'esito dello stesso ordine, che si incassa una volta sola */
      for (let i = 0; i < 4; i++) {
        if (i) { say('Controllo l’esito del pagamento: non chiudere la pagina…'); await pausa(3000); }
        const d = await call('capture', { bookingId: o.bookingId, token: o.token, orderId, source }).catch(() => null);
        if (d && d.motivo !== 'IN_CORSO') { inCorsoDa = 0; return d; }
      }
      inCorsoDa = 0; passo('esito-incerto', source);
      return { success: false, incerto: true, orderId, source };
    };
    /* aiuto sotto il messaggio: un testo e un pulsante che fa sempre andare avanti il cliente */
    const aiuto = (testo, pulsante, fai) => {
      const box = el.querySelector('#dgAiuto'); if (!box) return;
      box.innerHTML = testo ? `<p>${esc(testo)}</p><button type="button" class="btn btn-chiaro" id="dgAiutoVai">${esc(pulsante)}</button>` : ''; box.hidden = !testo;
      if (!testo) return;
      const b = el.querySelector('#dgAiutoVai');
      b.addEventListener('click', async () => { if (b.disabled) return; b.disabled = true; b.textContent = 'Controllo…'; try { await fai(); } finally { b.disabled = false; b.textContent = pulsante; } });
    };
    const blocca = () => { if (el.classList) el.classList.add('fermo'); ['#dgApple', '#dgGoogle', '#dgPayPal', '#dgModulo', '#dgCard'].forEach(q => { const b = el.querySelector(q); if (b) b.hidden = true; }); };
    /* il cliente chiede di ricominciare: prima si guarda se PayPal ha già il pagamento, poi si riapre la schermata pulita */
    const ricomincia = async () => {
      if (ultimo) {
        const d = await call('ritorno', { orderId: ultimo }).catch(() => null);
        if (finished) return;
        if (d && d.success) return paid(d, d.fonte || 'card');
        if (!d || d.attesa || d.fermo || d.motivo === 'IN_CORSO') { say((d && d.error) || 'Non riusciamo a controllare: verifica la rete e tocca di nuovo il pulsante.', true); return; }
      }
      inCorsoDa = 0;
      try { window.history.replaceState(null, '', `paga.html#${o.bookingId}.${encodeURIComponent(o.token)}`); } catch (e) { console.warn(e); }
      window.location.reload();
    };
    const paid = (d, source) => {
      if (finished) return; finished = true; inCorsoDa = 0;
      if (window.DGDaPagare && DGDaPagare.togli) DGDaPagare.togli(o.bookingId);
      const via = NOMI[d.fonte || source] || 'PayPal';
      el.innerHTML = `<div class="ok-box"><b>Pagamento ricevuto: ${esc(eur(d.importo || amount))} con ${esc(via)}.</b> ${o.link ? 'La prenotazione risulta pagata.' : 'I posti sono bloccati per te.'}${d.ricevuta ? ` Ricevuta n. ${esc(d.ricevuta)}.` : ''}</div>`;
      try { o.onPaid && o.onPaid({ importo: Number(d.importo || amount), ricevuta: d.ricevuta || '', fonte: d.fonte || source }); } catch (e) { console.error(e); }
    };
    const fail = d => {
      /* esito sconosciuto, oppure denaro arrivato ma non registrato: niente secondo pagamento */
      if (d && (d.incerto || /non pagare di nuovo/i.test(d.error || ''))) {
        blocca(); say(d.incerto ? 'Non sappiamo ancora se il pagamento è riuscito. Non pagare di nuovo.' : d.error, true);
        if (d.incerto) aiuto('Controlla la rete, poi chiedi l’esito.', 'Controlla il pagamento', async () => { const r = await capture(d.orderId, d.source); if (r.success) paid(r, d.source); else if (r.incerto || r.attesa || /non pagare di nuovo/i.test(r.error || '')) fail(r); else await ricomincia(); });
        return;
      }
      if (d && d.attesa) say(d.error || 'PayPal sta verificando il pagamento: riceverai la conferma appena è approvato.', false);
      else say((d && d.error) || KO, true);
    };

    /* Apple Pay / Google Pay rifiutati: si nasconde il pulsante, il cliente continua con carta o PayPal */
    const senza = (sel, nome) => { const b = el.querySelector(sel); if (b) b.hidden = true; say(nome + ' non è riuscito: nessun posto confermato. Paga con la carta o con PayPal.', true); };
    /* Carta (per prima: commissione più bassa) e PayPal: pulsanti ufficiali PayPal, stesso prezzo per il cliente */
    const button = (fundingSource, sel, source, quando) => {
      try {
        const b = paypal.Buttons({
          fundingSource,
          style: { layout: 'vertical', shape: 'rect', height: 48, label: 'pay' },
          createOrder: () => createOrder(source).catch(e => { say(e.message, true); throw e; }),
          onApprove: async (data, actions) => {
            const d = await capture(data.orderID, source);
            if (d.retry && actions && actions.restart) { say(d.error, true); return actions.restart(); }
            if (d.success) paid(d, source); else fail(d);
          },
          onCancel: () => { inCorsoDa = 0; passo('finestra-chiusa', source); say('Pagamento annullato. Puoi riprovare quando vuoi.'); },
          onError: e => { console.error('PayPal', e); if (finished) return; inCorsoDa = 0; segnala(source, e); if (!msgBox.textContent) say(KO, true); },
        });
        if (b.isEligible && !b.isEligible()) return;
        const mostra = () => b.render(el.querySelector(sel)).catch(e => console.warn('PayPal render', e));
        if (quando) quando(mostra); else mostra();
      } catch (e) { console.warn('PayPal', e); }
    };
    let guidaPronta = false;
    const guidaCarta = () => { if (guidaPronta) return; guidaPronta = true; button(paypal.FUNDING.CARD, '#dgCardBtn', 'card', mostra => {
      /* il pulsante PayPal si disegna alla prima apertura: dentro un riquadro nascosto avrebbe misure sbagliate */
      const apri = el.querySelector('#dgCardOpen'), guida = el.querySelector('#dgCardGuida'); let fatto = false;
      el.querySelector('#dgCard').hidden = false;
      apri.addEventListener('click', () => {
        guida.hidden = !guida.hidden; apri.setAttribute('aria-expanded', String(!guida.hidden));
        if (guida.hidden) return;
        if (!fatto) { fatto = true; mostra(); }
        if (apri.scrollIntoView) apri.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }); };
    /* Modulo carta sulla pagina */
    const moduloCarta = () => {
      if (!paypal || !paypal.CardFields) return false;
      let attesa = 0, vai, occupato = false, detto = false, incasso = false, approvato = false;
      /* mentre si registra l'incasso il pulsante resta bloccato: un secondo tocco non deve creare un secondo pagamento */
      const libero = () => { clearTimeout(attesa); if (incasso) return; aiuto(''); occupato = false; if (vai) { vai.disabled = false; vai.textContent = 'Paga ' + eur(amount); } };
      const guasto = e => { if (finished || detto) return; detto = true; inCorsoDa = 0; segnala('card', e); say('Pagamento con la carta non riuscito: il posto non è ancora confermato. Controlla i dati e riprova, oppure usa il pulsante qui sotto.', true); riserva(); };
      const cf = paypal.CardFields({
        style: { input: { 'font-size': '16px', 'font-family': 'system-ui, sans-serif', color: '#141826' }, '.invalid': { color: '#A3231B' } },
        createOrder: () => createOrder('card', true).then(id => { say(APPROVA); return id; }).catch(e => { detto = true; say(e.message, true); throw e; }),
        onApprove: async data => { incasso = true; approvato = true; passo('carta-approvata', 'card'); clearTimeout(attesa); const d = await capture(data.orderID, 'card'); if (d.success) return paid(d, 'card'); detto = true; fail(d); if (d.attesa || d.incerto || /non pagare di nuovo/i.test(d.error || '')) return; riserva(); incasso = false; libero(); },
        onCancel: () => { detto = true; inCorsoDa = 0; passo('banca-chiusa', 'card'); say('La conferma della banca non è arrivata: non è stato pagato nulla. Riprova oppure usa il pulsante qui sotto.', true); riserva(); libero(); },
        onError: e => { console.error('Carta', e); guasto(e); libero(); },
      });
      if (!cf.isEligible()) return false;
      const box = el.querySelector('#dgModulo'); box.innerHTML = MODULO_CARTA(esc(eur(amount))); box.hidden = false;
      const apri = el.querySelector('#dgCartaApri'), corpo = el.querySelector('#dgCartaCampi'); let aperta = false;
      apri.addEventListener('click', () => { if (occupato) return; aperta = !aperta; corpo.setAttribute('data-aperta', aperta ? 'si' : 'no'); apri.setAttribute('aria-expanded', String(aperta)); if (aperta) { say(''); if (apri.scrollIntoView) apri.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
      /* i campi li disegna PayPal: se non arrivano, compare comunque un modo per pagare */
      let campi = false; const lenti = setTimeout(() => { if (campi || finished) return; passo('campi-lenti', 'card'); if (!aperta) box.hidden = true; riserva(); }, ATTESA_CAMPI);
      Promise.all([cf.NumberField({ placeholder: '1234 5678 9012 3456' }).render('#dgNumero'), cf.ExpiryField({ placeholder: 'MM/AA' }).render('#dgScadenza'), cf.CVVField({ placeholder: '123' }).render('#dgCvv'), cf.NameField({ placeholder: 'Mario Rossi' }).render('#dgNome')])
        .then(() => { campi = true; clearTimeout(lenti); })
        .catch(e => { clearTimeout(lenti); console.warn('Modulo carta', e); segnala('card', e); box.hidden = true; riserva(); });
      vai = el.querySelector('#dgCardVai');
      vai.addEventListener('click', async () => {
        if (occupato || finished) return;
        occupato = true; detto = false; approvato = false; say('');
        try {
          const st = await cf.getState();
          if (st && st.isFormValid === false) { passo('carta-dati-incompleti', 'card', Object.entries(st.fields || {}).filter(([, f]) => f && f.isValid === false).map(([k]) => k).join(' ')); say('Controlla i dati della carta: numero, scadenza, CVV e nome devono essere completi.', true); return; }
          vai.disabled = true; vai.textContent = 'Pagamento in corso…';
          say(APPROVA);
          passo('carta-inviata', 'card');
          /* la banca può non rispondere mai: dopo un po', o poco dopo il ritorno dalla sua app, si offre una via d'uscita */
          const offri = () => { if (finished || incasso || !occupato) return; passo('attesa-banca', 'card'); aiuto('La banca non ha ancora risposto? Apri la sua app e approva il pagamento. Se la richiesta non arriva, ricomincia: prima controlliamo che non risulti già pagato.', 'Controlla e ricomincia', ricomincia); };
          attesa = setTimeout(offri, ATTESA_BANCA); suRitorno = () => { clearTimeout(attesa); attesa = setTimeout(offri, ATTESA_RITORNO); };
          await cf.submit({});
          if (!approvato && !detto && !finished) { detto = true; passo('carta-senza-esito', 'card'); say('La banca non ha completato il pagamento: non è stato confermato nulla. Riprova oppure usa il pulsante qui sotto.', true); riserva(); }
        } catch (e) { guasto(e); }
        finally { suRitorno = null; clearTimeout(attesa); if (!finished) libero(); }
      });
      return true;
    };
    let conModulo = false, suRitorno = null;
    if (document.addEventListener) document.addEventListener('visibilitychange', () => { if (!document.hidden && suRitorno) suRitorno(); });
    const riservaCarta = () => { try { conModulo = moduloCarta(); } catch (e) { console.warn('Modulo carta', e); } if (!conModulo && paypal) guidaCarta(); return conModulo || !!paypal; };
    /* Carta sulla pagina di PayPal: si ricorda la prenotazione su questo telefono, poi si va; al ritorno la riprende paga.js */
    const cartaPagina = (dove = '#dgModulo') => {
      const box = el.querySelector(dove); box.innerHTML = PAGINA_CARTA(esc(eur(amount))); box.hidden = false;
      const b = el.querySelector('#dgCartaVai'), testo = b.textContent; let via = false;
      const pronto = () => { via = false; b.disabled = false; b.textContent = testo; };
      window.addEventListener('pageshow', e => { if (e.persisted) pronto(); });
      b.addEventListener('click', async () => {
        if (via || finished) return; via = true; b.disabled = true; b.textContent = 'Apro la pagina sicura…'; say('');
        let d;
        try { d = await call('create', { bookingId: o.bookingId, token: o.token, source: 'card', pagina: true }); }
        catch (e) { say(e.message, true); return pronto(); }
        if (!d.success) { say(d.error || KO, true); return pronto(); }
        ultimo = d.orderId;
        if (!d.vai) { passo('pagina-carta-senza-link', 'card'); box.innerHTML = ''; box.hidden = true; if (!riservaCarta()) say(KO, true); return; }
        const rip = window.DGDaPagare;
        if (rip) { const m = rip.leggi(); rip.salva({ ...(m && m.id === o.bookingId ? m : { id: o.bookingId, token: o.token, fine: Date.parse(cfg.scadeAlle || '') || Date.now() + 86400000 }), ordine: d.orderId }); }
        passo('vai-a-paypal', 'card');
        window.location.assign(d.vai);
      });
    };
    let conRiserva = false;
    const riserva = () => { if (conRiserva) return; conRiserva = true; if (CARTA_PAGINA) cartaPagina('#dgCard'); else guidaCarta(); };
    if (CARTA_PAGINA && !CARTA_SUL_SITO) cartaPagina();
    else { try { conModulo = moduloCarta(); } catch (e) { console.warn('Modulo carta', e); } }
    passo('pagina-aperta', '', (conModulo ? 'modulo carta' : CARTA_PAGINA ? 'carta su PayPal' : 'guida carta') + (paypal ? '' : ' senza SDK') + (window.DGDaPagare && DGDaPagare.app() ? ' dentro ' + DGDaPagare.app() : ''));
    if (!conModulo && (CARTA_SUL_SITO || !CARTA_PAGINA)) { if (CARTA_PAGINA) cartaPagina(); else guidaCarta(); }
    if (paypal) button(paypal.FUNDING.PAYPAL, '#dgPayPal', 'paypal');

    /* Apple Pay: solo su iPhone, iPad e Mac con Safari */
    (async () => {
      try {
        if (!WALLET || !window.ApplePaySession || !ApplePaySession.canMakePayments || !ApplePaySession.canMakePayments() || !paypal || !paypal.Applepay) return;
        await load('https://applepay.cdn-apple.com/jsapi/1.latest/apple-pay-sdk.js', { crossorigin: '' });
        const ap = paypal.Applepay(), c = await ap.config();
        if (!c || !c.isEligible) return;
        const box = el.querySelector('#dgApple');
        box.innerHTML = '<apple-pay-button buttonstyle="black" type="pay" locale="it-IT"></apple-pay-button>';
        box.hidden = false;
        box.firstChild.addEventListener('click', () => {
          if (finished) return;
          const total = { label: 'DELGROSSO VIAGGI', type: 'final', amount: amount.toFixed(2) };
          const s = new ApplePaySession(4, { countryCode: c.countryCode, merchantCapabilities: c.merchantCapabilities, supportedNetworks: c.supportedNetworks, currencyCode: 'EUR', requiredBillingContactFields: ['name', 'postalAddress'], total });
          s.onvalidatemerchant = e => ap.validateMerchant({ validationUrl: e.validationURL, displayName: 'DELGROSSO VIAGGI' }).then(v => s.completeMerchantValidation(v.merchantSession)).catch(err => { console.warn('Apple Pay', err); segnala('applepay', err); s.abort(); say('Apple Pay non disponibile ora. Usa la carta o PayPal.', true); });
          s.onpaymentmethodselected = () => s.completePaymentMethodSelection({ newTotal: total });
          s.onpaymentauthorized = async e => {
            try {
              const id = await createOrder('applepay');
              await ap.confirmOrder({ orderId: id, token: e.payment.token, billingContact: e.payment.billingContact });
              const d = await capture(id, 'applepay');
              s.completePayment(d.success ? ApplePaySession.STATUS_SUCCESS : ApplePaySession.STATUS_FAILURE);
              inCorsoDa = 0; if (d.success) paid(d, 'applepay'); else if (d.attesa || d.incerto) fail(d); else senza('#dgApple', 'Apple Pay');
            } catch (err) { console.warn('Apple Pay', err); inCorsoDa = 0; segnala('applepay', err); s.completePayment(ApplePaySession.STATUS_FAILURE); senza('#dgApple', 'Apple Pay'); }
          };
          s.oncancel = () => { if (finished) return; inCorsoDa = 0; say('Pagamento annullato. Puoi riprovare quando vuoi.'); };
          s.begin();
        });
      } catch (e) { console.warn('Apple Pay', e); }
    })();

    /* Google Pay: su Android e Chrome con una carta salvata */
    (async () => {
      try {
        if (!WALLET || !paypal || !paypal.Googlepay) return;
        await load('https://pay.google.com/gp/p/js/pay.js');
        if (!window.google || !google.payments || !google.payments.api) return;
        const gp = paypal.Googlepay(), c = await gp.config();
        if (!c || !c.isEligible) return;
        const base = { apiVersion: c.apiVersion, apiVersionMinor: c.apiVersionMinor };
        const client = new google.payments.api.PaymentsClient({
          environment: cfg.env === 'sandbox' ? 'TEST' : 'PRODUCTION',
          paymentDataCallbacks: {
            onPaymentAuthorized: async pd => {
              try {
                const id = await createOrder('googlepay');
                const r = await gp.confirmOrder({ orderId: id, paymentMethodData: pd.paymentMethodData });
                if (r && r.status === 'PAYER_ACTION_REQUIRED') await gp.initiatePayerAction({ orderId: id });
                const d = await capture(id, 'googlepay');
                if (d.success) { paid(d, 'googlepay'); return { transactionState: 'SUCCESS' }; }
                if (d.attesa || d.incerto) fail(d); else senza('#dgGoogle', 'Google Pay');
                return { transactionState: 'ERROR', error: { intent: 'PAYMENT_AUTHORIZATION', message: d.error || 'Pagamento non riuscito', reason: 'PAYMENT_DATA_INVALID' } };
              } catch (err) {
                console.warn('Google Pay', err); inCorsoDa = 0; segnala('googlepay', err); senza('#dgGoogle', 'Google Pay');
                return { transactionState: 'ERROR', error: { intent: 'PAYMENT_AUTHORIZATION', message: 'Pagamento non riuscito', reason: 'PAYMENT_DATA_INVALID' } };
              }
            },
          },
        });
        const ready = await client.isReadyToPay({ ...base, allowedPaymentMethods: c.allowedPaymentMethods });
        if (!ready || !ready.result) return;
        const box = el.querySelector('#dgGoogle');
        box.appendChild(client.createButton({
          buttonColor: 'black', buttonType: 'pay', buttonLocale: 'it', buttonSizeMode: 'fill',
          onClick: () => {
            if (finished) return;
            client.loadPaymentData({ ...base, allowedPaymentMethods: c.allowedPaymentMethods, merchantInfo: c.merchantInfo, callbackIntents: ['PAYMENT_AUTHORIZATION'],
              transactionInfo: { countryCode: c.countryCode || 'IT', currencyCode: 'EUR', totalPriceStatus: 'FINAL', totalPrice: amount.toFixed(2), totalPriceLabel: 'Totale' } })
              .catch(err => { if (err && err.statusCode !== 'CANCELED') { console.warn('Google Pay', err); say('Google Pay non disponibile ora. Usa la carta o PayPal.', true); } });
          },
        }));
        box.hidden = false;
      } catch (e) { console.warn('Google Pay', e); }
    })();
    return { ok: true, scadeAlle: cfg.scadeAlle, importo: amount, descrizione: cfg.descrizione || '', codice: cfg.codice || '' };
  }

  /* regole senza prenotazione: pagamento online attivo? obbligatorio? minuti per pagare */
  async function regole() {
    try { const c = await call('config', {}); return { enabled: !!(c && c.enabled), obbligatorio: !!(c && c.obbligatorio), minuti: Number(c && c.minuti) || 20 }; }
    catch { return { enabled: false, obbligatorio: false, minuti: 20 }; }
  }

  /* ritorno dalla pagina di PayPal: la funzione chiede a PayPal com'è andata e, se il cliente ha approvato, incassa */
  const ritorno = orderId => call('ritorno', { orderId });

  /* BIGLIETTO in cima alla schermata, uguale in prenota.html e paga.html. «tempo» è HTML già pronto, il resto è testo.
     I dati che mancano (per esempio la fermata, per chi apre il link da un altro telefono) non si mostrano. */
  const riepilogo = r => {
    const voce = (n, v) => v ? `<div><dt>${n}</dt><dd>${esc(v)}</dd></div>` : '';
    return `<article class="pay-tk${r.pagata ? ' pagata' : ''}">
      <div class="pay-tk-f"${r.foto ? '' : ' hidden'}><img src="${esc(r.foto || '')}" alt="" decoding="async" onerror="this.parentNode.hidden=true">${r.pagata ? '<span class="pay-tk-b" aria-hidden="true">Pagato</span>' : ''}</div>
      <div class="pay-tk-i">${r.pagata ? '<p class="pay-tk-ok"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>Pagamento ricevuto</p>' : ''}
      ${r.gita ? `<h2>${esc(r.gita)}</h2>` : ''}${r.data ? `<p class="pay-tk-d">${esc(r.data)}</p>` : ''}
      <dl class="pay-tk-g">${voce('Sali a', r.fermata)}${voce('Orario', r.orario)}${voce(/^\d+$/.test(r.posti || '') ? 'Posto' : 'Posti', r.posti)}${voce('Persone', r.quanti)}${voce('Prenotazione', r.codice)}${voce('Ricevuta', r.ricevuta)}</dl>${piantina(r.mappa, r.pagata)}</div>
      <div class="pay-tk-r"><div><span>${r.pagata ? 'Hai pagato' : 'Da pagare'}</span>${r.tempo || ''}</div><b>${esc(eur(r.importo))}</b></div></article>`;
  };
  /* PIANTINA: solo le file dei posti scelti e quelle vicine. mappa = { file: [[1, 2, 0, 3, 4], …], miei: ['5', '6'] }, 0 = corridoio o porta */
  function piantina(m, pagata) {
    if (!m || !Array.isArray(m.file) || !Array.isArray(m.miei) || !m.miei.length) return '';
    const miei = new Set(m.miei.map(String)), mia = i => (m.file[i] || []).some(c => c && miei.has(String(c)));
    const vedi = m.file.map((_, i) => mia(i - 1) || mia(i) || mia(i + 1)); if (!vedi.includes(true)) return '';
    let righe = '', prima = -1;
    vedi.forEach((si, i) => { if (!si) return; if (prima >= 0 && i > prima + 1) righe += '<div class="pay-bus-s"></div>'; prima = i;
      righe += `<div class="pay-bus-r" style="grid-template-columns:repeat(${m.file[i].length},1fr)">${m.file[i].map(c => !c ? '<span></span>' : miei.has(String(c)) ? `<i class="mio">${esc(c)}</i>` : '<i></i>').join('')}</div>`; });
    const n = m.miei.length;
    return `<div class="pay-bus"><p>Fronte del pullman</p><div aria-hidden="true">${righe}</div><p><b>${pagata ? (n === 1 ? 'Il posto è tuo' : 'I posti sono tuoi') : (n === 1 ? 'Il tuo posto' : 'I tuoi posti')}</b></p></div>`;
  }
  /* foto del biglietto: la locandina della gita; se manca, un nostro pullman */
  const FOTO_BUS = 'assets/bus-bianco-reale-1400.jpg';
  const foto = t => {
    const u = String((t && (t.locandina || t.immagine)) || ''), x = /assets\/locandine\/([\w-]+)\.jpg$/.exec(u);
    return x ? `assets/locandine/${x[1]}${/^(campitello-neve-gennaio-2027-21(?:-foggia)?|epifania-roma-2027-51)$/.test(x[1]) ? '-leggera.webp' : '.jpg'}` : /^https:\/\//.test(u) ? u : FOTO_BUS;
  };

  window.DGPagaOnline = { mount, regole, ritorno, manutenzione, riepilogo, foto, inCorso };
})();
