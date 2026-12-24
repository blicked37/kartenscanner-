// Offline-Speicher: alles einmal laden, danach aus dem Cache
const V = 'ks-v28';
const FILES = ['./', 'index.html', 'app.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png',
  'data/pokemon.json', 'data/magic.json', 'tess/tesseract.min.js', 'tess/worker.min.js',
  'tess/core/tesseract-core-lstm.wasm.js', 'tess/core/tesseract-core-simd-lstm.wasm.js',
  'tess/lang/eng.traineddata.gz', 'tess/lang/deu.traineddata.gz'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('ks-') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const u = new URL(e.request.url);
  // Yu-Gi-Oh!-Bilder: YGOPRODeck bittet, Bilder nicht dauerhaft direkt zu laden → jedes Bild nur einmal holen und auf dem Gerät behalten
  if (u.hostname === 'images.ygoprodeck.com') {
    e.respondWith(caches.open('kimg-ygo').then(async c => {
      const hit = await c.match(e.request.url); if (hit) return hit;
      // nur echte (CORS-)Antworten speichern: undurchsichtige Antworten zählen im Speicher je mehrere MB und könnten den gemeinsamen Speicher füllen
      try { const r = await fetch(e.request.url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' }); if (r.ok) { c.put(e.request.url, r.clone()); return r; } } catch {}
      return fetch(e.request);
    }));
    return;
  }
  if (u.origin !== location.origin) return; // übrige Kartenbilder & APIs direkt vom Browser laden lassen
  const fresh = e.request.mode === 'navigate' || /\.(html|js|webmanifest)$/.test(u.pathname) && !u.pathname.includes('/tess/');
  if (fresh) {
    // Seite und Programm: erst online neu holen, sonst aus dem Cache (so kommen Updates sofort an)
    e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => { const c = r.clone(); caches.open(V).then(k => k.put(e.request, c)); return r; })
      .catch(() => caches.match(e.request, { ignoreSearch: true })));
  } else {
    // übrige Dateien: aus dem Cache, sonst laden und für offline merken (z. B. Regeltexte)
    e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(r => r || fetch(e.request).then(res => {
      if (res.ok && u.origin === location.origin) { const c = res.clone(); caches.open(V).then(k => k.put(e.request, c)); }
      return res;
    })));
  }
});
