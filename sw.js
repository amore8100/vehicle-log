/* 오프라인에서도 앱이 열리도록 파일을 저장해 둔다. 새 버전을 올리면 VERSION을 바꾼다. */
var VERSION = 'vl-3';
var FILES = ['./', 'index.html', 'app.js', 'hwpx.js', 'config.js', 'vendor/jszip.min.js',
  'template/template.hwpx', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES); }));
  self.skipWaiting();
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); }));
  }));
  self.clients.claim();
});
// 인터넷이 되면 새 파일을, 안 되면 저장해 둔 파일을 쓴다
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(function (res) {
    var copy = res.clone();
    caches.open(VERSION).then(function (c) { c.put(e.request, copy); });
    return res;
  }).catch(function () { return caches.match(e.request, { ignoreSearch: true }); }));
});
