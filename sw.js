/* Guarda la app para que abra sin señal. Sólo borra sus propias copias
   (prefijo 'pedidos-'): dentro del Centro de Control comparte sitio con otras
   apps. La nube (/api/) nunca se guarda. */
const CACHE = 'pedidos-V.2026.33';
const ARCHIVOS = ['./', './index.html', './manifest.webmanifest', './css/app.css', './js/jszip.min.js', './js/catalogo.js',
  './js/excel.js', './js/datos.js', './js/util.js', './js/sistema.js', './js/crudos.js', './js/espera.js', './js/vistas.js', './js/preparacion.js', './js/productos.js', './js/app.js', './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARCHIVOS)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('pedidos-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then((k) => k.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html'))));
});
