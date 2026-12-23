/* COPIA DI SICUREZZA SUL DISPOSITIVO: l'ultimo caricamento riuscito, per consultare gite, passeggeri e piantine senza linea.
   Vale 3 giorni, è legata all'operatore e si cancella quando si esce. Non contiene la password. */
const DB = 'dg-nuovo-copia', STORE = 'copia', MAX = 3 * 864e5;
const open = () => new Promise((ok, ko) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); r.onblocked = () => ko(new Error('bloccato'));
});
async function run(mode, fn) {
  const db = await open();
  try {
    return await new Promise((ok, ko) => {
      const t = db.transaction(STORE, mode), q = fn(t.objectStore(STORE));
      t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => ko(t.error);
    });
  } finally { db.close(); }
}
export async function putCopy(user, data) { try { await run('readwrite', s => s.put({ user, at: Date.now(), data }, 'ultima')); } catch {} }
export async function getCopy(user) {
  try { const c = await run('readonly', s => s.get('ultima')); return c && c.user === user && Date.now() - c.at < MAX ? c : null; } catch { return null; }
}
export async function dropCopy() { try { await run('readwrite', s => s.clear()); } catch {} }
