// Offline support: app shell cached on install, content cached as it is used.
const VERSION = 'v7';
const SHELL = ['./', 'index.html', 'css/app.css', 'css/layout.css', 'js/app.js', 'js/util.js', 'js/store.js', 'js/srs.js', 'js/content.js', 'js/plan.js',
  'js/components.js', 'js/listen.js', 'js/studio-voice.js', 'js/fx.js', 'js/game.js', 'js/views/play.js', 'js/views/random.js', 'js/views/bits.js', 'js/player.js', 'js/music.js', 'js/splash.js', 'data/quotes.json', 'js/views/today.js', 'js/views/papers.js', 'js/views/cases.js', 'js/views/recall.js', 'js/views/you.js', 'icon.svg', 'manifest.webmanifest'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (/youtube|ytimg|googlevideo|huggingface|hf\.co|kokoro-js|transformers/.test(url.hostname + url.pathname)) return; // videos and the voice model handle their own caching
  // Network first for our own files (so updates show up), falling back to cache offline.
  e.respondWith(fetch(e.request).then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(VERSION).then(c => c.put(e.request, copy)); }
    return res;
  }).catch(() => caches.match(e.request).then(r => r || (e.request.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
});
