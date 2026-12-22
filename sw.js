// Offline support and speed: serve from cache instantly, refresh from the network in the background.
const VERSION = 'v105';
const SHELL = ['./', 'index.html', 'css/app.css', 'css/layout.css', 'css/recap.css', 'css/lightbox.css', 'css/selection.css', 'css/desk.css', 'css/crossword.css', 'css/reels.css', 'css/looks.css', 'css/feel.css', 'css/design.css', 'css/polish.css', 'css/welcome.css', 'js/feel.js', 'js/views/reels.js', 'css/boss.css', 'css/ai.css', 'css/scam.css', 'css/logicrush.css', 'css/incident.css', 'css/connections.css', 'css/timelinedrop.css', 'js/views/incident.js', 'js/views/connections.js', 'js/views/timelinedrop.js', 'data/connections.json', 'js/views/scam.js', 'js/views/logicrush.js', 'data/scams.json', 'js/views/boss.js', 'data/bosses.json', 'js/selection.js', 'js/notify.js', 'js/lightbox.js', 'js/app.js', 'js/util.js', 'js/store.js', 'js/srs.js', 'js/content.js', 'js/plan.js',
  'js/components.js', 'js/listen.js', 'js/readbar.js', 'js/readaloud.js', 'js/voicepick.js', 'js/keepawake.js', 'js/nowplaying.js', 'js/queue.js', 'js/answerfx.js', 'js/polish.js', 'js/onboard.js', 'js/tabs.js', 'js/edgedock.js', 'js/clean.js', 'js/terms.js', 'js/tips.js', 'js/keys.js', 'js/views/watch.js', 'css/watch.css', 'data/howto.json', 'js/sync.js', 'js/fx.js', 'js/looks.js', 'js/game.js', 'js/music.js', 'js/splash.js', 'js/player.js',
  'js/views/today.js', 'js/views/tracks.js', 'js/trackplay.js', 'js/oldtracks.js', 'css/tracks.css', 'icon.svg', 'manifest.webmanifest', 'data/index.json', 'data/quotes.json'];
self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
// The widget's data is generated here from the timeline (registered before the caching handler so it answers first).
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || !new URL(e.request.url).pathname.endsWith('/widgets/fact-data.json')) return;
  e.stopImmediatePropagation();
  e.respondWith(factData().then(d => new Response(JSON.stringify(d), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } })));
});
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

// ---------- Shared helpers for the daily notification and the widget ----------
const SCOPE = new URL('./', self.registration.scope).href;
const dayKey = (d = new Date()) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
// Same tiny IndexedDB key-value store as js/notify.js (localStorage is not available here).
function kv(mode, fn) {
  return new Promise((res, rej) => {
    const open = indexedDB.open('pp-notify', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction('kv', mode), r = fn(tx.objectStore('kv'));
      tx.oncomplete = () => { db.close(); res(r && r.result); };
      tx.onerror = () => { db.close(); rej(tx.error); };
    };
  });
}
const kvGet = k => kv('readonly', s => s.get(k)).catch(() => undefined);
const kvSet = (k, v) => kv('readwrite', s => s.put(v, k)).catch(() => { });

// The fact of the moment, picked exactly as the app does: timeline[floor(now / 1 day) % length].
async function loadTimeline() {
  const url = SCOPE + 'data/timeline.json';
  try { const r = await fetch(url, { cache: 'no-cache' }); if (r.ok) { const copy = r.clone(); caches.open(VERSION).then(c => c.put(url, copy)); return await r.json(); } } catch { }
  try { const r = await caches.match(url); if (r) return await r.json(); } catch { }
  try { const r = await caches.match(SCOPE + 'data/parts/timeline.json', { ignoreSearch: true }); if (r) return (await r.json()) || []; } catch { }
  return [];
}
async function factOfTheMoment() {
  const list = await loadTimeline();
  return list.length ? list[Math.floor(Date.now() / 86400000) % list.length] : null;
}
async function factData() {
  const f = await factOfTheMoment();
  return f ? { year: String(f.year), title: f.title, text: f.text, label: 'Fact of the moment · ' + f.year, url: SCOPE + '#/' }
    : { year: '', title: 'Perspicacity', text: 'Open the app for today’s fact.', label: 'Fact of the moment', url: SCOPE + '#/' };
}

// ---------- Daily notification via Periodic Background Sync ----------
async function dailyNudge() {
  const cfg = await kvGet('config');
  if (!cfg || !cfg.on || (self.Notification && Notification.permission !== 'granted')) return;
  const now = new Date(), [hh, mm] = String(cfg.time || '09:00').split(':').map(Number), today = dayKey(now);
  if (now.getHours() * 60 + now.getMinutes() < (hh || 0) * 60 + (mm || 0)) return;
  if ((await kvGet('last')) === today) return;
  await kvSet('last', today);
  // Alternate like the page does: puzzle on odd days, fact on even days.
  const day = Math.floor(Date.now() / 86400000);
  let title = 'Today’s puzzle is ready', body = 'One try, a few minutes. Keep your daily streak going.', url = '#/brain/daily';
  if (day % 2 === 0) { const f = await factOfTheMoment(); if (f) { title = 'Fact of the moment · ' + f.year; body = f.title + '. ' + f.text; url = '#/'; } }
  await self.registration.showNotification(title, { body, tag: 'daily-nudge', icon: SCOPE + 'icon-192.png', badge: SCOPE + 'icon-192.png', data: { url } });
}
self.addEventListener('periodicsync', e => {
  if (e.tag === 'daily-nudge') e.waitUntil(Promise.all([dailyNudge(), updateWidgets()]));
  else if (e.tag === 'widget-fact') e.waitUntil(updateWidgets());
});

// Open or focus the app at the notification's page.
async function openApp(hash) {
  hash = typeof hash === 'string' && hash.startsWith('#/') ? hash : '#/';
  const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const win = wins.find(c => c.url.startsWith(SCOPE));
  if (win) { try { await win.focus(); } catch { } win.postMessage({ type: 'open', url: hash }); return; }
  await self.clients.openWindow(SCOPE + hash);
}
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(openApp(e.notification.data && e.notification.data.url));
});

// ---------- Windows 11 widget (installed PWA in Edge) ----------
async function renderWidget(widget) {
  if (!self.widgets || !widget || !widget.definition) return;
  const def = widget.definition;
  const template = await (await fetch(new URL(def.msAcTemplate, SCOPE).href)).text();
  await self.widgets.updateByTag(def.tag, { template, data: JSON.stringify(await factData()) });
}
async function updateWidgets() {
  if (!self.widgets) return;
  try { const w = await self.widgets.getByTag('fact'); if (w && w.instances && w.instances.length) await renderWidget(w); } catch { }
}
self.addEventListener('widgetinstall', e => e.waitUntil((async () => {
  await renderWidget(e.widget);
  const secs = e.widget.definition.update;
  if (secs && self.registration.periodicSync) { try { await self.registration.periodicSync.register('widget-fact', { minInterval: secs * 1000 }); } catch { } }
})()));
self.addEventListener('widgetresume', e => e.waitUntil(renderWidget(e.widget)));
self.addEventListener('widgetclick', e => {
  if (e.action === 'open') e.waitUntil(openApp('#/'));
  else if (e.action === 'refresh') e.waitUntil(renderWidget(e.widget));
});
self.addEventListener('widgetuninstall', e => e.waitUntil((async () => {
  if (e.widget && e.widget.instances && e.widget.instances.length > 1) return; // other copies are still pinned
  try { await self.registration.periodicSync.unregister('widget-fact'); } catch { }
})()));
self.addEventListener('activate', e => { e.waitUntil(updateWidgets()); });
