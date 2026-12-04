/* Moduli già usati dalla versione web (stessi calcoli, stessi PDF): si caricano una volta sola quando servono.
   suite/operator-ledger.js → window.DG2OperatorLedger (contabilità per operatore)
   suite/pdf-report.js     → window.DG2Pdf (PDF con il logo ufficiale DELGROSSO) */
const loaded = new Map();
export function script(src) {
  if (!loaded.has(src)) loaded.set(src, new Promise((ok, ko) => {
    const s = document.createElement('script'); s.src = src; s.async = true;
    s.onload = () => ok(); s.onerror = () => { loaded.delete(src); ko(new Error('Modulo non caricato: controlla la connessione e riprova.')); };
    document.head.appendChild(s);
  }));
  return loaded.get(src);
}
export const ledgerLib = () => script('../suite/operator-ledger.js?v=1').then(() => window.DG2OperatorLedger);
export const pdfLib = () => script('../suite/pdf-report.js?v=20261204-contatti').then(() => window.DG2Pdf);
/* CSV come nella versione web: separatore «;», adatto a Excel italiano */
export function csv(rows, name) {
  const clean = v => { let s = String(v ?? '').replace(/\r?\n/g, ' ').trim(); if (/^[=+@\-]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  const blob = new Blob(['﻿' + rows.map(r => r.map(clean).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name + '.csv'; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000);
}
