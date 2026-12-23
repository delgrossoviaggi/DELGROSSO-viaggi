/* QUOTE NETTE: usato sia dal gestionale nuovo sia dalla versione web, così i conti sono identici.
   Quota = incasso, più o meno i passaggi tra operatori, meno quello che è stato rimborsato al cliente.
   Un rimborso toglie prima dalla quota di chi l'ha pagato; se la quota è del collega, toglie da quella e lo si scrive
   («anticipato»). Non cambia nessun dato: è solo il modo di contare. */
(function () {
  'use strict';
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const isRef = p => /rimbors/i.test(String(p.tipo || '')) || Number(p.importo) < 0;
  const isVoid = p => /annull|storn|rifiutat|failed|bozza/i.test(String(p.tipo || '') + ' ' + String(p.stato || ''));
  const keyOf = p => p.noleggio_id ? 'n:' + p.noleggio_id : p.prenotazione_id ? 'p:' + p.prenotazione_id : 'v:' + (p.viaggio_id || '') + '|' + norm(p.cliente);
  globalThis.dgQuoteNette = function (pays, transfers, tipo, ownerOf) {
    const own = ownerOf || (p => p.incassato_da_user_id || '');
    const tx = new Map();
    for (const t of transfers || []) { if (t.tipo_origine && t.tipo_origine !== tipo) continue; if (!tx.has(t.pagamento_id)) tx.set(t.pagamento_id, []); tx.get(t.pagamento_id).push(t); }
    const rows = [], byKey = new Map(), refunds = [];
    for (const p of pays || []) {
      if (isVoid(p)) continue;
      if (isRef(p)) { refunds.push({ p, by: own(p), amount: Math.abs(r2(p.importo)), from: {}, advanced: 0 }); continue; }
      if (!(Number(p.importo) > 0)) continue;
      const q = {}; q[own(p)] = r2(p.importo);
      for (const t of tx.get(p.id) || []) { q[t.da_operatore_user_id] = r2((q[t.da_operatore_user_id] || 0) - Number(t.importo)); q[t.a_operatore_user_id] = r2((q[t.a_operatore_user_id] || 0) + Number(t.importo)); }
      const row = { p, q, refunded: 0 }; rows.push(row);
      const k = keyOf(p); if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(row);
    }
    for (const x of refunds) {
      let left = x.amount; const list = byKey.get(keyOf(x.p)) || [];
      const take = (row, op) => { const n = r2(Math.min(left, row.q[op] || 0)); if (!(n > 0)) return; row.q[op] = r2(row.q[op] - n); row.refunded = r2(row.refunded + n); x.from[op] = r2((x.from[op] || 0) + n); left = r2(left - n); };
      for (const row of list) take(row, x.by);
      for (const row of list) for (const op of Object.keys(row.q)) if (op !== x.by) take(row, op);
      x.advanced = r2(Object.entries(x.from).reduce((a, e) => a + (e[0] === x.by ? 0 : e[1]), 0));
    }
    return { rows, refunds };
  };
})();
