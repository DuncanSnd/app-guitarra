/**
 * Guarda o app inteiro para funcionar sem internet. O `vite.config.ts` troca `__FILES__` pela
 * lista de arquivos da versão: endereço e impressão digital do conteúdo.
 *
 * Cada versão de um arquivo tem a sua própria chave. Assim, baixar uma versão nova não mexe na que
 * está aberta, e os sons, que quase nunca mudam, não são baixados de novo.
 */
const FILES = __FILES__;
const CACHE = 'app-guitarra';
const ROOT = new URL('./', self.location).href;
const keyOf = (path) => `${ROOT}${path}?v=${FILES[path]}`;

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const pending = [];
      for (const path of Object.keys(FILES)) if (!(await cache.match(keyOf(path)))) pending.push(path);
      // Poucos por vez, para não disputar a rede com a página.
      const work = async () => {
        for (let path = pending.pop(); path !== undefined; path = pending.pop()) {
          const response = await fetch(ROOT + path, { cache: 'no-cache' });
          if (!response.ok) throw new Error(`${path}: ${response.status}`);
          await cache.put(keyOf(path), response);
        }
      };
      await Promise.all(Array.from({ length: 6 }, work));
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      const current = new Set(Object.keys(FILES).map(keyOf));
      for (const request of await cache.keys()) if (!current.has(request.url)) await cache.delete(request);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'ativar') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || !request.url.startsWith(ROOT)) return;
  const path = request.mode === 'navigate' ? 'index.html' : request.url.slice(ROOT.length).split(/[?#]/)[0];
  if (!Object.hasOwn(FILES, path)) return;
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(keyOf(path)))
      .then((cached) => cached ?? fetch(request)),
  );
});
