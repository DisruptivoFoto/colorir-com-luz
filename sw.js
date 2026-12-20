// Service worker: deixa o app funcionar 100% offline depois da primeira abertura.
// Só o essencial é pré-carregado; os desenhos (/pages e /thumbs) são guardados ao serem abertos
// ou todos de uma vez pelo botão "Baixar tudo". Ao mudar arquivos, aumente a versão do cache.
const CACHE = 'colorir-luz-v5';
const ASSETS = [
  './', 'index.html', 'style.css', 'app.js', 'gate.js', 'pages.js', 'manifest.webmanifest',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png',
];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request).then((r) => {
    const copy = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return r;
  }).catch(() => caches.match('index.html'))));
});
