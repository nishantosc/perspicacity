// Offline support and speed: serve from cache instantly, refresh from the network in the background.
const VERSION = 'v64';
const SHELL = ['./', 'index.html', 'css/app.css', 'css/layout.css', 'js/app.js', 'js/util.js', 'js/store.js', 'js/srs.js', 'js/content.js', 'js/plan.js',
  'js/components.js', 'js/listen.js', 'js/readbar.js', 'js/readaloud.js', 'js/sync.js', 'js/fx.js', 'js/looks.js', 'js/game.js', 'js/music.js', 'js/splash.js', 'js/player.js',
  'js/views/today.js', 'icon.svg', 'manifest.webmanifest', 'data/index.json', 'data/bundle.json', 'data/quotes.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (/youtube|ytimg|googlevideo|huggingface|hf\.co|kokoro-js|transformers/.test(url.hostname + url.pathname)) return;
  const live = req.mode === 'navigate' || url.pathname.endsWith('.js') || url.pathname.endsWith('.css') || url.pathname.endsWith('.html') || url.pathname.includes('/data/');
  const fresh = fetch(req, live ? { cache: 'no-cache' } : undefined).then(res => { if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return res; });
  // Pages and the content index: network first (so new content shows up), cache when offline.
  if (live) {
    e.respondWith(fresh.catch(() => caches.match(req).then(r => r || caches.match('index.html'))));
    return;
  }
  // Everything else: cached copy immediately, refreshed in the background.
  e.respondWith(caches.match(req).then(hit => { if (hit) { e.waitUntil(fresh.catch(() => { })); return hit; } return fresh; }));
});
