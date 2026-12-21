// Permite abrir el juego sin conexión. Los archivos propios se piden primero a la red,
// para tener siempre la última versión; los de la CDN llevan versión fija y salen de la caché.
const CACHE = 'duelo-v4';
const FILES = ['./', 'manifest.webmanifest', 'sim.js', 'fighter.js', 'arena.js', 'world.js', 'sound.js', 'input.js', 'net.js', 'main.js', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-180.png',
  'textures/cielo.jpg', 'textures/arena-color.jpg', 'textures/arena-relieve.jpg', 'textures/arena-rugosidad.jpg', 'textures/arenisca-color.jpg', 'textures/arenisca-relieve.jpg', 'textures/arenisca-rugosidad.jpg', 'textures/marmol-color.jpg', 'textures/marmol-relieve.jpg', 'textures/marmol-rugosidad.jpg', 'textures/enlucido-color.jpg', 'textures/enlucido-relieve.jpg', 'textures/enlucido-rugosidad.jpg'];
const THREE = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js';
const FONTS = 'https://fonts.googleapis.com/css2?family=Barlow:wght@500;700&family=Bowlby+One&display=swap';
const CDN = ['cdnjs.cloudflare.com', 'fonts.googleapis.com', 'fonts.gstatic.com'];
const PATIENCE = 4000; // ms de espera a la red antes de usar la copia guardada

self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await cache.addAll([...FILES.map(f => new Request(f, { cache: 'reload' })), THREE]);
  // Las tipografías son opcionales: si fallan, el juego usa las del sistema.
  try {
    await cache.add(FONTS);
    const css = await (await cache.match(FONTS)).text();
    await cache.addAll([...css.matchAll(/url\((https:[^)]+)\)/g)].map(m => m[1]));
  } catch { /* se guardarán al usarlas */ }
  await self.skipWaiting();
})()));

self.addEventListener('activate', event => event.waitUntil((async () => {
  // Otros proyectos pueden compartir dominio: solo se borran las cachés de este juego.
  for (const key of await caches.keys()) if (key.startsWith('duelo-') && key !== CACHE) await caches.delete(key);
  await self.clients.claim();
})()));

async function fromNetwork(event, request) {
  const response = await fetch(request);
  if (response.ok) {
    const copy = response.clone();
    event.waitUntil(caches.open(CACHE).then(cache => cache.put(request, copy)));
  }
  return response;
}
async function own(event) {
  const saved = await caches.match(event.request, { ignoreSearch: true }) || (event.request.mode === 'navigate' ? await caches.match('./') : undefined);
  const network = fromNetwork(event, event.request);
  if (!saved) return network;
  const late = new Promise(resolve => setTimeout(resolve, PATIENCE, saved));
  return Promise.race([network.catch(() => saved), late]);
}
const shared = async event => await caches.match(event.request.url) || fromNetwork(event, new Request(event.request.url, { mode: 'cors', credentials: 'omit' }));

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin === location.origin) event.respondWith(own(event));
  else if (CDN.includes(url.hostname)) event.respondWith(shared(event));
});
