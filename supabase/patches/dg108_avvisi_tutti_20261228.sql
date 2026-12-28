-- 28/12/2026 - AVVISI ANCHE PER LE PRENOTAZIONI INSERITE DAL GESTIONALE (prima solo dal sito). ESEGUITA il 28/12/2026. Non rieseguire.
-- Segue dg108_avvisi_pagamenti_20261228.sql e la versione 5 della funzione dg108-avvisi. Restano esclusi i posti riservati aziendali.
create or replace trigger dg108_avvisa_prenotazione after insert on public.prenotazioni
  for each row when (not coalesce(new.riserva_aziendale, false)) execute function dg_private.dg108_avvisa();
