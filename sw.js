// 画面を変えたら VERSION を上げる
const VERSION = 'hikidashi-12';
const FILES = ['./', 'index.html', 'app.css', 'manifest.webmanifest', 'js/app.js', 'js/ai.js', 'js/db.js',
  'js/parse.js', 'js/file.js', 'js/plan.js', 'js/shelf.js', 'js/formats.js', 'js/wiki.js', 'js/map.js', 'js/dom.js', 'js/looks.js', 'js/card.js', 'js/timeline.js', 'data/world.json', 'js/starter.js', 'vendor/anthropic.js', 'icons/drawer-180.png', 'icons/drawer-192.png', 'icons/drawer-512.png'];

self.addEventListener('install', (e) => e.waitUntil(
  caches.open(VERSION)
    .then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()),
));
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys()
    .then((ks) => Promise.all(ks.filter((k) => k.startsWith('hikidashi-') && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()),
));
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET' || !e.request.url.startsWith(self.registration.scope)) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
