/* Ao alterar qualquer arquivo, mude VERSAO: é isso que faz o aparelho baixar a versão nova. */
const VERSAO = 'cercas-v16';
const FILES = ['./', 'index.html', 'app.css', 'app.js', 'geo.js', 'divisa.js', 'kml.js', 'libs.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  'manual.html', 'manual/cantos.jpg', 'manual/volta.jpg', 'manual/pronto.jpg', 'manual/lado.jpg', 'manual/repassar.jpg', 'manual/corredor.jpg'];
self.addEventListener('install', e => e.waitUntil(caches.open(VERSAO).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('cercas-') && n !== VERSAO).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true, cacheName: VERSAO }).then(r => r || fetch(e.request).catch(() => e.request.mode === 'navigate' ? caches.match('index.html') : Response.error())));
});
