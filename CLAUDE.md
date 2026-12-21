# DELGROSSO Viaggi – istruzioni per Claude

Sito pubblico (radice, deploy Vercel da `main`) + gestionale (`GESTIONALE/`) + Supabase (`supabase/`, progetto `chkuayhbmitdmzmmvona`). Test: `node tests/<file>.mjs` (workflow in `.github/workflows/`).

## Regole permanenti
- Zero costi aggiuntivi: niente API a pagamento, Extra Usage, crediti, abbonamenti, modifiche di fatturazione. Su Supabase non usare `create_project`, `create_branch` o qualunque azione con `confirm_cost`.
- Non modificare dati reali di produzione senza richiesta esplicita; le patch SQL in `supabase/patches/` non si eseguono automaticamente.
- Preservare tutte le funzionalità esistenti. Documenti (conferme, ricevute) sempre in PDF con il solo logo ufficiale DELGROSSO.
- Non dichiarare eseguiti comandi che richiedono l'intervento dell'utente.

## Risparmio token
- Leggere solo i file necessari; usare ricerche mirate (grep/glob), non esplorare tutto il repo. `GESTIONALE/` contiene molti README/VERSIONE storici: ignorarli se non servono.
- Leggere prima `PROJECT_STATE.md` per riprendere il lavoro senza rifare analisi.
- Modificare solo le porzioni interessate; non stampare file o log interi.
- Risposte brevi, in italiano semplice, senza ripetizioni.
- Agenti paralleli solo quando danno un vantaggio reale.

## Contesto e ragionamento
- Lavori complessi in fasi; a fine fase importante aggiornare `PROJECT_STATE.md` (breve).
- Suggerire `/compact` quando il contesto è lungo (dopo aver aggiornato PROJECT_STATE.md) e `/clear` quando l'utente cambia attività.
- Effort ordinario: medium. Suggerire high solo per sicurezza, architettura, database, pagamenti o bug complessi; poi suggerire il ritorno a medium.
- Evitare tentativi ripetitivi: dopo 2 fallimenti uguali, fermarsi e cambiare approccio.

## Autonomia e qualità
- Procedere senza conferme superflue sulle attività autorizzate.
- Dopo ogni modifica eseguire i test mirati pertinenti; verifiche complete quando il rischio è alto.
- La qualità viene prima del risparmio di token.
