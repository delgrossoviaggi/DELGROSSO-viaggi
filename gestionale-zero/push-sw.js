/* AVVISI SUL TELEFONO del gestionale nuovo. Mostra solo le notifiche: non salva pagine e non tocca le richieste, il gestionale si carica sempre dalla rete.
   Il server scrive negli avvisi l'indirizzo del gestionale vecchio: qui si traduce nella pagina giusta di quello nuovo, così il server serve tutti e due. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
const ID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
function dove(url, tag) {
  const u = String(url || ''), t = String(tag || ''), cerca = (x, r) => (x.match(new RegExp(r, 'i')) || [])[1];
  const prev = cerca(t, `^prev-(${ID})$`); if (prev) return 'apri-preventivo-' + prev;
  const pren = cerca(u, `[?&]b=(${ID})(?:&|$)`); if (pren) return 'apri-prenotazione-' + pren;
  const gita = cerca(u, `#/viaggio/(${ID})(?:\\?|$)`); if (gita) return 'apri-gita-' + gita;
  return /tab=preventivi/.test(u) ? 'preventivi' : /^sera-/.test(t) ? 'sera' : 'oggi';
}
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'DELGROSSO', { body: d.body || '', tag: d.tag || undefined, renotify: !!d.tag, icon: '../GESTIONALE/assets/delgrosso-app-icon-180.png', badge: '../GESTIONALE/assets/delgrosso-app-icon-152.png', data: { dove: dove(d.url, d.tag) } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close(); const k = (e.notification.data && e.notification.data.dove) || 'oggi';
  e.waitUntil((async () => {
    /* già aperto: si dice alla pagina dove andare, senza ricaricarla: chi sta scrivendo non perde niente */
    const aperta = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).find(c => new URL(c.url).pathname.startsWith('/gestionale-zero/studio'));
    if (aperta) { await aperta.focus(); aperta.postMessage({ dgVai: k }); return; }
    await self.clients.openWindow('/gestionale-zero/studio.html#' + k);
  })());
});
