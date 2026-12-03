// 온라인이면 항상 최신 파일을 받고, 오프라인이면 캐시로 동작
const VERSION = 'hangry-v10';
const ASSETS = [
  './', './index.html', './style.css', './art.js', './manifest.webmanifest',
  './js/core.js', './js/setup.js', './js/editor.js', './js/timer.js', './js/history.js', './js/main.js',
  './icons/icon-180.png', './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// 네트워크 우선, 오프라인이면 캐시
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then(res => {
        if (res.ok && res.status === 200 && new URL(res.url).origin === self.location.origin) {
          const copy = res.clone();
          e.waitUntil(caches.open(VERSION).then(c => c.put(e.request, copy)));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })),
  );
});
