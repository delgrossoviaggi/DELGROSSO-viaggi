/* DELGROSSO Gestionale nuovo: AVVISI SUL TELEFONO.
   Questo servizio mostra solo le notifiche (nuove prenotazioni dal sito). Non salva pagine e non tocca
   le richieste: il gestionale si carica sempre dalla rete, come prima. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'DELGROSSO', {
    body: d.body || '',
    tag: d.tag || undefined,
    renotify: !!d.tag,
    icon: '../assets/delgrosso-app-icon-180.png',
    badge: '../assets/delgrosso-app-icon-152.png',
    data: { url: d.url || './' }
  }));
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL((e.notification.data && e.notification.data.url) || './', self.location.href).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = wins.find(c => c.url.includes('/GESTIONALE/nuovo/'));
    if (open) {
      await open.focus();
      try { await open.navigate(url); } catch { open.postMessage({ dgGo: url }); }
      return;
    }
    await self.clients.openWindow(url);
  })());
});
