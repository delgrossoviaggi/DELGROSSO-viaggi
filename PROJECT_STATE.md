# Stato progetto (aggiornare a fine fase, max ~30 righe)

**Aggiornato:** 26/12/2026. Fonte: cronologia Git e controlli in sola lettura.

**In produzione (ramo `main`)**
- Gestionale nuovo (`GESTIONALE/nuovo/`) come principale; versione web sempre disponibile.
- 23/12: quote e compensi per anno (azzeramento da gennaio 2027), rimborsi, clienti bloccati.
- 23/12: pagamento online dal sito con PayPal (funzione `dg-paypal`), registrato fuori dalle casse degli operatori.
- 23/12: prenotazioni dal sito confermate solo con pagamento intero online; posti bloccati 20 minuti, poi annullo automatico (regola attiva nel database, controllata il 25/12).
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

**Prezzi e locandine (26/12)**
- +1 € su tutte le fermate: Campitello 3 e 10/1 a 21/31 €, Roma 6/1 a 51/61 €. Prenotazioni precedenti invariate.
- Locandine aggiornate in `assets/locandine/`, collegate alle tre gite (`viaggi.locandina`).

**Nota test:** `tests/booking-page-smoke.mjs` fallisce da prima (cerca la vecchia pagina di prenotazione).
