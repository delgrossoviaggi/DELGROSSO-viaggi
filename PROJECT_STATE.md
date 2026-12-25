# Stato progetto (aggiornare a fine fase, max ~30 righe)

**Aggiornato:** 25/12/2026. Fonte: cronologia Git e controlli in sola lettura.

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

**Da verificare:** pagamento reale completo dal sito (nessuna prova registrata qui).

**Ultima fase (25/12):** aggiunti `CLAUDE.md`, `.claude/settings.json`, `.vercelignore`, `PROJECT_STATE.md`; nessun codice di sito o gestionale toccato.
**Prossimi passi:** da concordare con Nicola.
