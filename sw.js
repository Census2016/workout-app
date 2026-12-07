const CACHE_NAME = 'elevate-tracker-cache';
const ASSETS = [
  './',
  './index.html',
  './workouts.js',
  './workout-ux.js',
  './bodycomp.js',
  './calories.js',
  './platecalc.js',
  './library.js',
  './active-pill.js',
  './manifest.json',
  './icon.png',
  './splash.png'
];

self.addEventListener('install', function(e) {
  self.skipWaiting();
  e.waitUntil(
    caches.open(CACHE_NAME).then(function(cache) {
      return Promise.all(ASSETS.map(function(url) {
        return fetch(url, { cache: 'no-store' })
          .then(function(res) {
            if (res && res.status === 200) {
              return cache.put(url, res);
            }
          })
          .catch(function() {
            return cache.add(url).catch(function() {});
          });
      }));
    })
  );
});

self.addEventListener('activate', function(e) {
  e.waitUntil(
    caches.keys().then(function(keys) {
      return Promise.all(keys.map(function(k) {
        if (k !== CACHE_NAME) return caches.delete(k);
      }));
    }).then(function() {
      return self.clients.claim();
    })
  );
});

self.addEventListener('fetch', function(e) {
  if (e.request.method !== 'GET') return;

  e.respondWith(
    fetch(e.request, { cache: 'no-store' })
      .then(function(res) {
        if (res && res.status === 200) {
          var copy = res.clone();
          caches.open(CACHE_NAME).then(function(cache) {
            cache.put(e.request, copy);
          });
        }
        return res;
      })
      .catch(function() {
        return caches.match(e.request, { ignoreSearch: true }).then(function(cached) {
          if (cached) return cached;
          if (e.request.mode === 'navigate') {
            return caches.match('./index.html');
          }
        });
      })
  );
});
