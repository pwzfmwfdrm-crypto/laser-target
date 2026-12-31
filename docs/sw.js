// Legt die ganze App auf dem Gerät ab, damit sie ohne Internet startet. Neue Fassungen gelten ab dem nächsten Start.
const CACHE = 'schiesstraining-2e031daab2', FILES = ["./", "app.js", "fonts/Barlow-400-latin-ext.woff2", "fonts/Barlow-400-latin.woff2", "fonts/Barlow-500-latin-ext.woff2", "fonts/Barlow-500-latin.woff2", "fonts/Barlow-600-latin-ext.woff2", "fonts/Barlow-600-latin.woff2", "fonts/BarlowCondensed-600-latin-ext.woff2", "fonts/BarlowCondensed-600-latin.woff2", "fonts/BarlowCondensed-700-latin-ext.woff2", "fonts/BarlowCondensed-700-latin.woff2", "fonts/OFL.txt", "fonts/fonts.css", "icons/180.png", "icons/192.png", "icons/512.png", "index.html", "manifest.webmanifest", "style.css", "targets.js", "vision.js"];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('schiesstraining-') && n !== CACHE).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(c => c.match(e.request, { ignoreSearch: true })).then(r => r || fetch(e.request)));
});
