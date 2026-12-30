# Stato progetto (aggiornare a fine fase, max ~30 righe)

**Aggiornato:** 26/12/2026. Fonte: cronologia Git e controlli in sola lettura.

**In produzione (ramo `main`)**
- Gestionale nuovo (`GESTIONALE/nuovo/`) come principale; versione web sempre disponibile.
- 23/12: quote e compensi per anno (azzeramento da gennaio 2027), rimborsi, clienti bloccati.
- 23/12: pagamento online dal sito con PayPal (funzione `dg-paypal`), registrato fuori dalle casse degli operatori.
- 23/12: prenotazioni dal sito confermate solo con pagamento intero online; posti bloccati 2 ore (20 minuti fino al 27/12), poi annullo automatico (regola attiva nel database, controllata il 25/12).
- 23/12: minimo 40 partecipanti, sotto il minimo rimborso completo.
- 24/12: gestionale riordinato, link di pagamento `paga.html`, file di verifica Apple Pay in `/.well-known`.

**Regole da non perdere**
- Repository pubblico: mai scrivere qui dati di clienti, importi personali o chiavi.
- I rami vecchi di inizio dicembre sono molto indietro rispetto a `main`: non unirli senza confronto.

**PayPal (25-26/12)**
- Conto PayPal dal sito provato con successo il 25/12. Il 26/12 il controllo dell'SDK sul dominio dà attivi per il conto: carta, pagamenti avanzati con carta, Apple Pay e Google Pay.
- Dal 26/12 sul sito: Apple Pay / Google Pay (se il telefono li supporta), poi carta, poi PayPal. Un wallet rifiutato si nasconde e il cliente continua con la carta. Interruttore: `WALLET` in `js/pagamento-online.js`.
- Carta: 4 campi direttamente sulla pagina (PayPal CardFields, provati il 26/12 con i campi veri), stessa commissione 1,20% + 0,35 €. La funzione `dg-paypal` v7 chiede la verifica della banca (SCA_WHEN_REQUIRED) e incassa solo se è riuscita. Se il modulo non si carica o si guasta, compare la vecchia strada: guida + finestra PayPal.
- Da fare: prova reale di carta, Apple Pay e Google Pay con carte di altre persone (chi incassa non può pagare se stesso: possibile causa del rifiuto del 24/12).
- Nessun sovrapprezzo legato al pagamento online (art. 62 Codice del consumo): il prezzo è uguale per tutti.

**Niente prenotazioni perse (27/12)**
- `js/ripresa.js`: chi ricarica o riapre il sito ritrova la prenotazione da pagare (barra «Paga ora», link da copiare o mandare su WhatsApp, avviso dentro Instagram/Facebook/TikTok). Dopo la prenotazione l'indirizzo diventa `paga.html#…`.
- Avvisi (`dg108-avvisi`): «DA PAGARE» appena prenota, «Pagati online» quando paga. Dal 28/12 li chiede il database (inneschi `dg108_avvisa_*`, patch `dg108_avvisi_pagamenti_20261228.sql` ESEGUITA): un avviso per ogni prenotazione (sito e gestionale) e uno per ogni pagamento, contanti compresi, anche a chi li registra (patch `dg108_avvisi_tutti_20261228.sql`). Per spegnerli: togliere i due inneschi.
- PayPal primo metodo, poi carta. Tempo: `dg_private.paypal_config.minuti_pagamento` = 120.
- Diario dei passaggi nei registri di `dg-paypal` (v8), righe che iniziano con «diario»: pagina-aperta, carta-inviata, banca-chiusa, carta-senza-esito, carta-approvata, finestra-chiusa, errore. Per i passaggi falliti c'è anche lo stato dell'ordine PayPal.
- Aperto: 3 tentativi con carta su 3 fermati prima dell'incasso; causa non ancora provata, guardare il diario al prossimo tentativo.

**Schermata del pagamento (29/12, approvata da Nicola)**
- `riepilogo` in `js/pagamento-online.js`: biglietto con gita, importo e scadenza, uguale in `prenota.html` e `paga.html`; dopo il pagamento diventa la conferma con il timbro «Pagato». Idee 1, 2 e 3 scelte da Nicola: foto (locandina della gita, `foto`), carta che si apre al tocco, piantina dei posti (`piantina`, solo sul telefono che ha prenotato). Importi e funzione `dg-paypal` non sono cambiati.
- Contro i blocchi (`js/pagamento-online.js`): tempo massimo su richieste e script PayPal; esito dell'incasso richiesto di nuovo sullo stesso ordine se cade la rete; dopo 60 s di silenzio della banca compare «Controlla e ricomincia»; il conto alla rovescia aspetta il pagamento in corso (massimo 10 minuti); l'ordine si ricorda sul telefono; neve spenta mentre si paga.

**Attestazione PayPal (28/12)**
- PDF «pagato / non pagato / rimborsato / in verifica» letto da PayPal in quel momento: azione `attesta` di `dg-paypal` (solo operatori, sola lettura), `GESTIONALE/nuovo/js/attestazione.js`. Pulsante nella scheda prenotazione e in Soldi, riquadro PayPal, elenco «Prenotazioni dal sito». Test `tests/dg113-attestazione-paypal.mjs`.
- Da fare: eliminare le 9 prenotazioni di prova di Nicola (autorizzato, ma la conferma di Supabase non arriva sul telefono).

**Carta sul nostro sito (28/12)**
- Pagina PayPal provata con carta vera il 28/12: funziona (21 €, commissione 1,06 = 3,4% + 0,35), ma PayPal fa registrare il cliente anche con «Conto PayPal opzionale» attivo.
- Quindi `CARTA_SUL_SITO = true`: prima i 4 campi sul sito, la pagina PayPal compare sotto se qualcosa non va. Provata il 28/12 con carta vera: riuscita dopo `SCA_ALWAYS` (prima un rifiuto DECLINED). Il diario in `dg-paypal` dice dove si ferma e perché la banca rifiuta. Se si blocca dopo la banca: sospetto `X-Frame-Options` sulla pagina di ritorno.

**Carta sulla pagina intera di PayPal (27/12 sera)**
- Pulsante «Paga … con la carta» → pagina PayPal (`landing_page: GUEST_CHECKOUT`) → ritorno su `paga.html?ritorno=1&token=<ordine>`; azione `ritorno` di `dg-paypal` incassa solo ordini nostri già approvati, anche da un altro browser. Interruttore `CARTA_PAGINA` in `js/pagamento-online.js`; i 4 campi sulla pagina restano come riserva.
- Chi approva e non torna: si recupera riaprendo il link, o alla prima visita del sito (`recupera()`, al massimo ogni 2 minuti).
- Da provare con una carta vera di un'altra persona; controllare anche la commissione applicata.

**Pagamenti riaperti il 28/12.** Per rimettere la manutenzione: `MANUTENZIONE = true` in `js/ripresa.js` e cambiare `?v=`. Contatti dell'avviso: solo WhatsApp 366 212 7916 e 320 881 5899.

**Sicurezza (29/12)**
- Funzioni Supabase `send-noleggio-payment-receipt` e `delgrosso-ai360-v3` (non usate dalle pagine): ora solo operatori attivi. Prima bastava la chiave pubblica o un accesso qualsiasi.
- Intestazioni di sicurezza in `vercel.json`: online.
- Patch `supabase/patches/dg116_limiti_richieste_sito_20261229.sql` (limiti a prenotazioni e preventivi dal sito): NON ATTIVA e DA NON ESEGUIRE. Nicola il 29/12 ha scritto che sul sito non vuole limiti. Serve una sua nuova richiesta esplicita.
- Se il repository diventa privato, su Vercel Hobby vanno online solo i commit di Nicola: pubblicare sempre unendo la PR da GitHub.

**Prezzi e locandine (26/12)**
- +1 € su tutte le fermate: Campitello 3 e 10/1 a 21/31 €, Roma 6/1 a 51/61 €. Prenotazioni precedenti invariate.
- Locandine aggiornate in `assets/locandine/`, collegate alle tre gite (`viaggi.locandina`).

**Nota test:** `tests/booking-page-smoke.mjs` fallisce da prima (cerca la vecchia pagina di prenotazione).

**Conta di cassa rifatta (29/12)**
- Patch `supabase/patches/dg117_conta_cassa_rifatta_20261229.sql` ESEGUITA con il sì di Nicola: la seconda conta del giorno aggiorna anche `created_at`, quindi il giorno dopo i movimenti non si contano due volte. Conte già salvate invariate. Test: `node --test tests/dg117-conta-cassa.mjs` (serve PostgreSQL sul computer).

## Nuovo gestionale (`gestionale-zero/`, online dal 28/12/2026)
- Salvataggio ACCESO e tabella `dg_zero_extra` creata il 28/12/2026 con il sì di Nicola. Per spegnere: `ATTIVO = false` in `js/scrivi.js`. Le righe sotto che dicono «spento» o «non eseguita» sono la storia precedente.
- Prova con dati finti: `studio.html`. Dati veri in sola lettura: `studio.html?dati=veri`.
- `js/scrivi.js`: salvataggio vero con le stesse funzioni del gestionale attuale, SPENTO (`ATTIVO = false`). Si accende solo con il sì di Nicola. Salva: prenotazioni, incassi, rimborsi in contanti/POS/bonifico, annullamenti, cambi posto, spostamenti, note, appello, spese ed entrate, consegne, lista d'attesa. Seconda parte in `js/scrivi-gestione.js` (stesso interruttore): gite (nuove fuori dal sito), prezzi, orari, secondo bus, sul sito/fuori, chiusura e riapertura, annullo gita, noleggi (si confermano con l'acconto), soste, scadenze, guasti, attività, clienti bloccati; provata solo con database finto. DA FARE: la prova sul database vero sempre annullata, in particolare `dg_register_rental_payment` (sospetto: scrive uno `stato_pagamento` che il vincolo di `noleggi_bus` rifiuta). Restano fuori: capigruppo, ritorno in altro giorno, autisti, km, fornitori, PayPal: il resto viene rifiutato.
- 28/12/2026: stesse chiamate provate sul database vero dentro un blocco annullato (nessuna riga rimasta): prenota, posto doppio rifiutato, acconto, saldo, cambio posto, spostamento, appello, annullamento, rimborso, spesa, attesa. Non provate: accesso vero dalla pagina, consegna contanti.
- Terza parte (`js/scrivi-altro.js`, stesso interruttore): quote, compensi, conta di cassa (una al giorno), fornitori e costi, controllo del bus, ritorno, posti DELGROSSO, piantine, locandine, archivio, cambio bus, capigruppo, consensi, spese annullate con la registrazione contraria (`origine = 'storno'`).
- PayPal nei conti: funzione `dg114-paypal-conti` (attiva) + patch `dg114_paypal_conti_20261228.sql` (eseguita). Commissioni in `economia_movimenti` (origine `paypal_commissione`), rimborso totale dal nuovo gestionale, rimborsi fatti su PayPal letti e collegati. Lettura automatica accesa (cron `dg114-paypal-conti`, ogni 5 minuti). Un rimborso segnato a mano non si conta due volte. Senza permesso «Transaction Search» non si leggono saldo e altri movimenti del conto.
- `js/extra.js` + `supabase/patches/dg_zero_extra_20261228.sql` (ESEGUITA il 28/12): tabella unica per ciò che non ha un posto (capigruppo, ritorno in altro giorno, messaggi mandati, avvisi, traguardo, banca, partenze).
- 28/12/2026: seconda e terza parte provate sul database vero in un blocco annullato, nessuna riga rimasta. Il sospetto sull'incasso dei noleggi era infondato. Non provati: accesso vero dalla pagina, caricamento dei file, cancellazioni (sosta, sblocco cliente, file, appello del ritorno annullato).
- Cambio bus in un'operazione sola: patch `supabase/patches/dg119_cambio_bus_unico_20261229.sql` (funzione nuova `dg_cambia_bus_v1`), ESEGUITA il 29/12/2026 con il sì di Nicola. Non ancora provata con un cambio vero. Se si toglie la funzione, prima rimettere online la pagina di prima. Test: `node --test tests/dg119-cambio-bus.mjs`.
- Nel gestionale attuale una seconda conta di cassa nello stesso giorno non aggiorna `created_at`: letto nel codice, dal giorno dopo può contare due volte i movimenti fra le due conte. Il nuovo ne permette una al giorno.
- Restano spenti: rimborsi e classificazione PayPal, posto accanto all'autista (nel database non esiste).
- 28/12/2026, controllo generale prima della pubblicazione: appello senza linea che aspetta e riprova (`inviaAppello`), fermate scritte solo in una prenotazione mai aggiunte al viaggio, controllo leggero ogni minuto (`spia`) al posto della rilettura intera, testi e immagini della tabella in più ripuliti, ricarica a mezzanotte, tolti i vecchi prototipi. Su `www.delgrossoviaggi.it` si aprono da soli i dati veri, la prova resta con `?dati=prova`. Letture provate con i permessi veri di Nicola e Raffaele; senza accesso prenotazioni e pagamenti sono rifiutati.
- «Operatori e permessi», «Impostazioni» e «Altro»: con i dati veri niente più scritte della prova. Ruoli e permessi si leggono da `operatori_gestionale` (`U.puo` ricalca `dg_private.has_permission`: se cambia una, cambiare l'altra). 
- «Link per pagare» (`codicePaga` in `js/veri.js`, `linkPaga` in `js/posti.js`): legge `confirmation_token` e chiede a `dg-paypal` (azione `config`, sola lettura) se si può pagare e quanto; se la cifra non è uguale il link non si mostra. Stessa pagina `paga.html` del gestionale attuale.
- «Modifica» nella scheda della prenotazione (`R.modifica`): nome, telefono, fermata, posti e totale, con `dg_save_booking_v13` come il gestionale attuale. Si scrive solo ciò che cambia.
- «Richieste di preventivo» (`js/preventivi.js`, `js/preventivi-pagine.js`, tabella `preventivi`): richieste dal sito con avviso, prezzo e offerta, stato, PDF ufficiale con `professional-quotes`. Al cliente non parte niente da solo. Prima di scrivere controlla `updated_at`; si scrive solo ciò che cambia. Non ancora provate con una richiesta vera.
- Avvisi sul telefono nel nuovo (`js/avvisi.js`, `push-sw.js`, `manifest.webmanifest`): stesso servizio `dg108-avvisi`, server non toccato. `push-sw.js` traduce gli indirizzi del vecchio (`dove`): se cambiano nel server, cambiarla. Su iPhone serve una nuova icona Home e gli avvisi del vecchio si spengono a mano. Il PDF di un preventivo non parte senza offerta scritta.
- Bus esterno (di un collega): in «Cambia bus» e in «Aggiungi un bus», con nome, posti e piantina. Usa la patch `dg120_bus_esterno_20261229.sql`, ESEGUITA il 29/12 con il sì di Nicola. Manca la prova su una gita vera. Test: `tests/gestionale-zero-esterno.mjs`, `tests/dg120-bus-esterno.mjs`.
- «Gruppo WhatsApp» (gita, «Altro»; `js/gruppi-wa.js`, `js/gruppi-wa-pagine.js`): link d'invito di ogni bus (`dg_whatsapp_trip_invites_v61`), inviti solo a chi ha detto sì (`dg_trip_group_consents_v65`), numeri e contatti da copiare. Si apre WhatsApp, l'invio è a mano. Salvando, gli inneschi del database scrivono anche nella coda `dg_comms_queue_v65`, che al 29/12 nessuno spedisce: chi la attivasse manderebbe gli inviti una seconda volta. Il link si cambia ma non si toglie (la tabella non lo permette). Test: `tests/gestionale-zero-gruppi-wa.mjs`.
- Dal 30/12, su richiesta di Nicola, «Entra nel Gestionale» in `area-riservata.html` apre `gestionale-zero/studio.html`. Sotto restano i collegamenti al gestionale vecchio (`GESTIONALE/nuovo/`) e alla versione web.
- Pronte nel ramo `claude/quattro-funzioni`, NON pubblicate: correzione e cancellazione di un incasso, gruppi tra i bus della stessa gita, rimborso di una parte (non PayPal), numero sulla ricevuta. File `gestionale-zero/js/correzioni*.js`. Usano funzioni già nel database: nessuna patch SQL. Prove: `tests/gestionale-zero-correzioni.mjs`, `tests/dg121-gruppi-bus.mjs`.
- Test: `node --test tests/gestionale-zero*.mjs`.
- Ricevute (`js/ricevute.js`, `js/ricevute-pagine.js`): per PayPal il PDF dice «incassato» solo se lo conferma l'azione «attesta» di `dg-paypal` (sola lettura, già attiva nel gestionale attuale). Confronto con PayPal all'apertura e ogni 3 minuti. Autisti (anagrafica) e chilometri tolti su richiesta di Nicola; resta il foglio con fermate e appello.
- 28/12/2026, PayPal diviso per viaggio: `perViaggio` e `viaggiExcel` in `js/paypal.js`, elenco e scheda in `js/ufficio-pagine.js`. Sola lettura; i gruppi sommati danno sempre `saldo`.
