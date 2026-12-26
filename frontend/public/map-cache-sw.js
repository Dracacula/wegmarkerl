/*
 * Only for the Android app while trips are kept on the phone: maps that were seen once stay visible without a
 * connection. It never touches the app's own files, so an app update is complete at once.
 * Google map tiles come through the app's own address and may not be stored, which leaves them out here.
 */
const CACHE = 'wegmarkerl-map-v1';
const SAVED_AT = 'x-wegmarkerl-saved-at';
const FRESH_MS = 14 * 24 * 60 * 60 * 1000;
const DESCRIPTION_TIMEOUT_MS = 4000;
const MAX_ENTRIES = 2500;
const TRIM_EVERY = 100;
// Android ends an idle worker within a minute, so the first piece after every start counts as due.
let savedSinceTrim = TRIM_EVERY;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  if (isMapData(event.request)) event.respondWith(answer(event));
});

function isMapData(request) {
  const url = new URL(request.url);
  return (
    request.method === 'GET' &&
    request.mode === 'cors' &&
    url.protocol === 'https:' &&
    url.origin !== self.location.origin &&
    // Parts of one large file (PMTiles) cannot be stored one by one.
    !request.headers.has('range')
  );
}

/** Styles and tile lists name the current tiles, so a newer one wins. Tiles, fonts and icons rarely change. */
function isDescription(url) {
  const file = new URL(url).pathname.split('/').pop();
  return !file.includes('.') || file.endsWith('.json');
}

async function answer(event) {
  const { request } = event;
  const cache = await caches.open(CACHE);
  const saved = await cache.match(request.url);
  const description = isDescription(request.url);
  if (saved && !description && Date.now() - Number(saved.headers.get(SAVED_AT)) < FRESH_MS) return saved;

  try {
    const signal = saved && description ? AbortSignal.timeout(DESCRIPTION_TIMEOUT_MS) : undefined;
    const response = await fetch(request, { signal });
    if (response.status === 200) event.waitUntil(save(cache, request.url, response.clone()));
    else if (saved && response.status >= 500) return saved;
    return response;
  } catch (error) {
    if (saved) return saved;
    throw error;
  }
}

async function save(cache, url, response) {
  const headers = new Headers(response.headers);
  // The browser has already unpacked the content.
  headers.delete('content-encoding');
  headers.delete('content-length');
  headers.set(SAVED_AT, String(Date.now()));
  try {
    await cache.put(url, new Response(response.body, { headers }));
    savedSinceTrim += 1;
    if (savedSinceTrim >= TRIM_EVERY) await trim(cache);
  } catch (error) {
    // The phone is full: make room and go on without this piece.
    console.warn('Map piece not stored', error);
    await trim(cache);
  }
}

async function trim(cache) {
  savedSinceTrim = 0;
  const keys = await cache.keys();
  await Promise.all(keys.slice(0, Math.max(0, keys.length - MAX_ENTRIES)).map((key) => cache.delete(key)));
}
