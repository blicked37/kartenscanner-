// Alte Adresse: Service Worker entfernt sich selbst
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('ta-')) {}
  await self.registration.unregister();
  for (const c of await self.clients.matchAll()) c.navigate('https://blicked37.github.io/taubenakte/');
})()));
