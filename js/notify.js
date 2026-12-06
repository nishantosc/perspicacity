// One daily notification (opt-in, off by default): the fact of the moment or "Today's puzzle is ready".
// There is no server, so delivery is best effort:
//  (a) Periodic Background Sync (installed app in Chrome/Edge, Android and desktop): sw.js wakes up roughly twice a day
//      and shows the notification once it is past the chosen time and none was shown today.
//  (b) Everywhere else: the first time the app is open after the chosen time each day (or when that time arrives
//      while it is open), the page shows it through the service worker so it lands in the notification centre.
// The chosen time and the last-shown date live in IndexedDB (readable by the service worker) and the date also in localStorage.
import { h, icon, toast, todayKey } from './util.js';
import { store } from './store.js';

const TAG = 'daily-nudge', LS_LAST = 'pp.notify.last';
const DEF = { on: false, time: '09:00' };
const cfg = () => ({ ...DEF, ...(store.get().settings.notify || {}) });
const supported = () => 'Notification' in window;

// ---------- Tiny IndexedDB key-value store, shared with sw.js (same db/store names) ----------
function idb(mode, fn) {
  return new Promise((res, rej) => {
    if (!('indexedDB' in window)) return rej(new Error('no idb'));
    const open = indexedDB.open('pp-notify', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('kv');
    open.onerror = () => rej(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction('kv', mode), st = tx.objectStore('kv');
      const r = fn(st);
      tx.oncomplete = () => { db.close(); res(r?.result); };
      tx.onerror = () => { db.close(); rej(tx.error); };
    };
  });
}
const idbGet = k => idb('readonly', st => st.get(k)).catch(() => undefined);
const idbSet = (k, v) => idb('readwrite', st => st.put(v, k)).catch(() => { });

const minutes = t => { const [hh, mm] = String(t || '09:00').split(':').map(Number); return (hh || 0) * 60 + (mm || 0); };
const pastTime = (t, d = new Date()) => d.getHours() * 60 + d.getMinutes() >= minutes(t);

async function lastShown() {
  const a = localStorage.getItem(LS_LAST) || '', b = (await idbGet('last')) || '';
  return a > b ? a : b;
}
async function markShown(day) { try { localStorage.setItem(LS_LAST, day); } catch { } await idbSet('last', day); }

// Keep the service worker's copy of the settings in step.
async function syncConfig() { const c = cfg(); await idbSet('config', { on: !!c.on, time: c.time }); }

async function periodicState() {
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (!reg || !('periodicSync' in reg)) return 'unsupported';
    const p = await navigator.permissions.query({ name: 'periodic-background-sync' });
    return p.state === 'granted' ? 'granted' : 'denied';
  } catch { return 'unsupported'; }
}
async function registerPeriodic(on) {
  try {
    const reg = await navigator.serviceWorker?.ready;
    if (!reg || !('periodicSync' in reg)) return false;
    if (!on) { await reg.periodicSync.unregister(TAG); return false; }
    if ((await periodicState()) !== 'granted') return false;
    await reg.periodicSync.register(TAG, { minInterval: 12 * 60 * 60 * 1000 });
    return true;
  } catch { return false; }
}

// What to say today: alternate between the fact and the puzzle; the fact if today's puzzle is already solved.
async function payload() {
  const day = Math.floor(Date.now() / 86400000), puzzleDone = !!store.get().brain?.daily?.[todayKey()];
  if (day % 2 && !puzzleDone) return { title: 'Today’s puzzle is ready', body: 'One try, a few minutes. Keep your daily streak going.', url: '#/brain/daily' };
  try {
    const { factOfTheMoment } = await import('./views/fun.js');
    const f = await factOfTheMoment();
    if (f) return { title: `Fact of the moment · ${f.year}`, body: `${f.title}. ${f.text}`, url: '#/' };
  } catch { }
  return { title: 'Today’s puzzle is ready', body: 'One try, a few minutes.', url: '#/brain/daily' };
}

async function show(p, test = false) {
  const opts = { body: p.body, tag: TAG, icon: 'icon-192.png', badge: 'icon-192.png', data: { url: p.url }, renotify: test };
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg?.showNotification) { await reg.showNotification(p.title, opts); return true; }
  } catch { }
  try { const n = new Notification(p.title, opts); n.onclick = () => { focus(); location.hash = p.url; n.close(); }; return true; } catch { return false; }
}

let laterTimer = 0;
async function maybeShow() {
  const c = cfg(), today = todayKey();
  if (!c.on || !supported() || Notification.permission !== 'granted') return;
  if (pastTime(c.time) && (await lastShown()) !== today) {
    await markShown(today); // mark first, so a periodic sync firing at the same moment does not double up
    if (!(await show(await payload()))) { try { localStorage.removeItem(LS_LAST); } catch { } await idbSet('last', ''); }
  }
  // If the app stays open across the chosen time, show it then.
  clearTimeout(laterTimer);
  const now = new Date(), wait = (minutes(c.time) - (now.getHours() * 60 + now.getMinutes())) * 60000 - now.getSeconds() * 1000;
  if (wait > 0 && wait < 86400000) laterTimer = setTimeout(maybeShow, wait + 1000);
}

// Called once at startup.
export function initNotify() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('message', e => { if (e.data?.type === 'open' && typeof e.data.url === 'string' && e.data.url.startsWith('#/')) location.hash = e.data.url; });
  }
  if (!supported()) return;
  syncConfig();
  if (cfg().on) { registerPeriodic(true); setTimeout(maybeShow, 3000); }
}

// ---------- Settings block ----------
export function notifySettings() {
  const c = cfg();
  const status = h('p', { class: 'muted small' });
  const set = patch => store.update(s => { s.settings.notify = { ...DEF, ...(s.settings.notify || {}), ...patch }; });
  const describe = async () => {
    if (!supported()) { status.textContent = 'This browser does not support notifications.'; return; }
    const perm = Notification.permission, ps = await periodicState(), on = cfg().on;
    if (perm === 'denied') status.textContent = 'Notifications are blocked for this site. Allow them in your browser’s site settings, then switch this on.';
    else if (!on) status.textContent = 'Off.';
    else if (ps === 'granted') status.textContent = `On. This device gets scheduled delivery: it arrives at or after ${cfg().time} even when the app is closed (timing is up to the browser, usually within a few hours).`;
    else status.textContent = `On. This device has no background scheduling, so it appears the first time you open the app after ${cfg().time} each day (or at ${cfg().time} if the app is already open).`;
  };
  const cb = h('input', { type: 'checkbox', role: 'switch', checked: !!c.on, onchange: async e => {
    if (e.target.checked) {
      if (!supported()) { e.target.checked = false; toast('This browser does not support notifications.'); return; }
      const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission().catch(() => 'denied');
      if (perm !== 'granted') { e.target.checked = false; toast('Notifications were not allowed.'); describe(); return; }
      set({ on: true }); await syncConfig(); await registerPeriodic(true); maybeShow();
    } else { set({ on: false }); await syncConfig(); await registerPeriodic(false); clearTimeout(laterTimer); }
    describe();
  } });
  const time = h('input', { type: 'time', value: c.time, 'aria-label': 'Preferred time', onchange: async e => { if (!e.target.value) return; set({ time: e.target.value }); await syncConfig(); describe(); if (cfg().on) maybeShow(); } });
  const test = h('button', { class: 'btn small', onclick: async () => {
    if (!supported() || Notification.permission !== 'granted') { toast('Switch notifications on first.'); return; }
    if (!(await show(await payload(), true))) toast('Could not show a notification here.');
  } }, icon('bell'), 'Send a test');
  describe();
  return h('section', { class: 'card stack settings' },
    h('h2', {}, 'Daily notification'),
    h('p', { class: 'muted small' }, 'At most one a day: the fact of the moment, or a nudge that today’s puzzle is ready. Off unless you switch it on.'),
    h('label', { class: 'set-row' }, h('div', {}, h('div', {}, 'Daily notification')), cb),
    h('label', { class: 'set-row' }, h('div', {}, h('div', {}, 'Preferred time'), h('div', { class: 'muted small' }, 'It never arrives before this time.')), time),
    h('p', { class: 'muted small' }, 'Scheduled delivery (even with the app closed) works only when Perspicacity is installed as an app in Chrome or Edge on Android, Windows, macOS or Linux, where the browser supports periodic background sync. Everywhere else, including iPhone, iPad, Safari and Firefox, it appears on your first visit of the day after your chosen time.'),
    status,
    h('div', { class: 'row' }, test));
}
