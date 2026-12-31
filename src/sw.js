// Keeps the built app on the device so it opens without a connection.
// The build fills in the version and file list (see vite.config.ts).
// A new deployment downloads in the background and appears the next time the app opens,
// or when the pianist taps the notice on the start screen.
const PREFIX = 'prima-vista-'; // Other sites on the same github.io address have their own caches.
const CACHE = PREFIX + __VERSION__;

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE).then(cache =>
      cache.addAll(__FILES__.map(file => new Request(file, { cache: 'reload' })))
    )
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)))
    )
  );
});

self.addEventListener('fetch', event => {
  event.respondWith(
    caches.open(CACHE).then(cache => cache.match(event.request)).then(hit => hit || fetch(event.request))
  );
});
