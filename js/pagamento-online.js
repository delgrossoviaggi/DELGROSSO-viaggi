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
  const NOMI = { paypal: 'PayPal', card: 'carta', applepay: 'Apple Pay', googlepay: 'Google Pay' };

  async function call(action, body) {
    let r;
    try { r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, ...body }), cache: 'no-store' }); }
    catch { throw new Error('Connessione interrotta. Controlla la rete e riprova.'); }
    const d = await r.json().catch(() => null);
    if (!d) throw new Error('Servizio di pagamento non raggiungibile. Riprova tra qualche secondo.');
    return d;
  }
  const scripts = {};
  function load(src, attrs) {
    if (!scripts[src]) scripts[src] = new Promise((ok, ko) => {
      const s = document.createElement('script'); s.src = src; s.async = true;
      Object.entries(attrs || {}).forEach(([k, v]) => s.setAttribute(k, v));
      s.onload = ok; s.onerror = () => { delete scripts[src]; ko(new Error('script')); }; document.head.appendChild(s);
    });
    return scripts[src];
  }

  /* el: contenitore; o: { bookingId, token, onPaid(result), obbligatorio, intero, link (pagamento dal link mandato da DELGROSSO) } */
  async function mount(el, o) {
    if (!el || !o || !o.bookingId || !o.token) return { ok: false };
    let cfg;
    try { cfg = await call('config', { bookingId: o.bookingId, token: o.token }); } catch (e) { return { ok: false, message: e.message }; }
    const no = { ok: false, motivo: cfg && cfg.motivo, message: cfg && cfg.message, scadeAlle: cfg && cfg.scadeAlle, enabled: !!(cfg && cfg.enabled) };
    if (!cfg || !cfg.enabled || !cfg.clientId || !cfg.payable || !(cfg.importo > 0)) return no;
    const amount = Number(cfg.importo);
    const sdk = c => `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(cfg.clientId)}&currency=EUR&intent=capture&components=${c}&enable-funding=card&locale=it_IT`;
    const tutti = sdk(WALLET ? 'buttons,applepay,googlepay' : 'buttons'), pt = { 'data-page-type': 'checkout' };
    try { await load(tutti, pt).catch(() => new Promise(r => setTimeout(r, 700)).then(() => load(tutti, pt))); /* secondo tentativo: a volte PayPal non risponde al primo */ }
    catch { /* conto non abilitato ad Apple Pay / Google Pay: restano PayPal e carta */
      try { await load(sdk('buttons'), { 'data-page-type': 'checkout' }); } catch { return { ...no, message: 'Il pagamento online non si è caricato: controlla la connessione e riprova.' }; } }
    const paypal = window.paypal;
    if (!paypal || !paypal.Buttons) return { ...no, message: 'Il pagamento online non si è caricato: riprova.' };

    el.innerHTML = `<h3>${o.obbligatorio ? 'Paga ' + esc(eur(amount)) + ' per confermare' : o.intero ? 'Paga ora online ' + esc(eur(amount)) : 'Vuoi pagare subito tutto online? ' + esc(eur(amount))}</h3>
      <p class="muted small">${o.intero || o.obbligatorio ? '' : 'Così non devi versare l’acconto in contanti. '}Con carta di credito, debito o prepagata, Apple Pay, Google Pay o conto PayPal. Il pagamento è gestito da PayPal: noi non vediamo i dati della carta.</p>
      <div class="pay-wallets"><div id="dgApple" hidden></div><div id="dgGoogle" hidden></div></div>
      <div id="dgCard"></div><div id="dgPayPal"></div>
      <p class="pay-msg" id="dgPayMsg" role="status" hidden></p>`;
    el.hidden = false;
    const msgBox = el.querySelector('#dgPayMsg');
    const say = (t, bad) => { msgBox.textContent = t; msgBox.className = 'pay-msg' + (bad ? ' err' : ''); msgBox.hidden = !t; };
    let finished = false, ultimo = '';
    const KO = o.obbligatorio ? 'Pagamento non riuscito. Riprova o usa un altro metodo.' : 'Pagamento non riuscito. Riprova o paga in contanti.';
    const createOrder = async source => {
      say('');
      const d = await call('create', { bookingId: o.bookingId, token: o.token, source });
      if (!d.success || !d.orderId) throw new Error(d.error || 'Pagamento non avviato.');
      ultimo = d.orderId;
      return d.orderId;
    };
    /* gli errori dentro la finestra di PayPal non passano dal server: si segnalano per poterli capire */
    const segnala = (source, e) => { call('report', { bookingId: o.bookingId, token: o.token, orderId: ultimo, source, dettaglio: String((e && e.message) || e || '').slice(0, 200) }).catch(() => {}); };
    const capture = async (orderId, source) => {
      say('Registro il pagamento…');
      const d = await call('capture', { bookingId: o.bookingId, token: o.token, orderId, source });
      return d;
    };
    const paid = (d, source) => {
      if (finished) return; finished = true;
      const via = NOMI[d.fonte || source] || 'PayPal';
      el.innerHTML = `<div class="ok-box"><b>Pagamento ricevuto: ${esc(eur(d.importo || amount))} con ${esc(via)}.</b> ${o.link ? 'La prenotazione risulta pagata.' : 'I posti sono bloccati per te.'}${d.ricevuta ? ` Ricevuta n. ${esc(d.ricevuta)}.` : ''}</div>`;
      try { o.onPaid && o.onPaid({ importo: Number(d.importo || amount), ricevuta: d.ricevuta || '', fonte: d.fonte || source }); } catch (e) { console.error(e); }
    };
    const fail = d => {
      if (d && d.attesa) say(d.error || 'PayPal sta verificando il pagamento: riceverai la conferma appena è approvato.', false);
      else say((d && d.error) || KO, true);
    };

    /* Apple Pay / Google Pay rifiutati: si nasconde il pulsante, il cliente continua con carta o PayPal */
    const senza = (sel, nome) => { const b = el.querySelector(sel); if (b) b.hidden = true; say(nome + ' non è riuscito: nessun posto confermato. Paga con la carta o con PayPal qui sotto.', true); };
    /* Carta (per prima: commissione più bassa) e PayPal: pulsanti ufficiali PayPal, stesso prezzo per il cliente */
    const button = (fundingSource, sel, source) => {
      try {
        const b = paypal.Buttons({
          fundingSource,
          style: { layout: 'vertical', shape: 'rect', height: 48, label: 'pay' },
          createOrder: () => createOrder(source).catch(e => { say(e.message, true); throw e; }),
          onApprove: async (data, actions) => {
            const d = await capture(data.orderID, source).catch(e => ({ success: false, error: e.message }));
            if (d.retry && actions && actions.restart) { say(d.error, true); return actions.restart(); }
            if (d.success) paid(d, source); else fail(d);
          },
          onCancel: () => say('Pagamento annullato. Puoi riprovare quando vuoi.'),
          onError: e => { console.error('PayPal', e); if (finished) return; segnala(source, e); if (!msgBox.textContent) say(KO, true); },
        });
        if (b.isEligible && !b.isEligible()) return;
        b.render(el.querySelector(sel)).catch(e => console.warn('PayPal render', e));
      } catch (e) { console.warn('PayPal', e); }
    };
    button(paypal.FUNDING.CARD, '#dgCard', 'card');
    button(paypal.FUNDING.PAYPAL, '#dgPayPal', 'paypal');

    /* Apple Pay: solo su iPhone, iPad e Mac con Safari */
    (async () => {
      try {
        if (!WALLET || !window.ApplePaySession || !ApplePaySession.canMakePayments || !ApplePaySession.canMakePayments() || !paypal.Applepay) return;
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
              if (d.success) paid(d, 'applepay'); else if (d.attesa) fail(d); else senza('#dgApple', 'Apple Pay');
            } catch (err) { console.warn('Apple Pay', err); segnala('applepay', err); s.completePayment(ApplePaySession.STATUS_FAILURE); senza('#dgApple', 'Apple Pay'); }
          };
          s.oncancel = () => say('Pagamento annullato. Puoi riprovare quando vuoi.');
          s.begin();
        });
      } catch (e) { console.warn('Apple Pay', e); }
    })();

    /* Google Pay: su Android e Chrome con una carta salvata */
    (async () => {
      try {
        if (!WALLET || !paypal.Googlepay) return;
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
                if (d.attesa) fail(d); else senza('#dgGoogle', 'Google Pay');
                return { transactionState: 'ERROR', error: { intent: 'PAYMENT_AUTHORIZATION', message: d.error || 'Pagamento non riuscito', reason: 'PAYMENT_DATA_INVALID' } };
              } catch (err) {
                console.warn('Google Pay', err); segnala('googlepay', err); senza('#dgGoogle', 'Google Pay');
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

  window.DGPagaOnline = { mount, regole };
})();
