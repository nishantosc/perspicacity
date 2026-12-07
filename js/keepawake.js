// Keep awake: while something is being read aloud, stop the phone's screen from dimming and locking,
// because a locked screen suspends the page and the voice stops with it.
// Uses the Screen Wake Lock API (Chrome, Edge, Samsung Internet, Safari 16.4+).
import { store } from './store.js';

const holders = new Map(); // id -> still needed? (a Listen bar that left the page no longer counts)
let lock = null, asking = false;

const wanted = () => {
  for (const [id, alive] of holders) if (!alive()) holders.delete(id);
  return holders.size > 0 && store.get().settings.keepAwake !== false;
};

async function grab() {
  if (!wanted() || document.visibilityState !== 'visible') return;
  if ('wakeLock' in navigator) {
    if ((lock && !lock.released) || asking) return;
    asking = true;
    try { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } catch { }
    asking = false;
    if (!wanted()) drop();
  }
}
function drop() {
  try { lock?.release(); } catch { }
  lock = null;
}

// Something starts or stops needing the screen. `id` names the reader so overlapping readers don't clash.
export function keepAwake(id, on, alive = () => true) {
  if (on) holders.set(id, alive); else holders.delete(id);
  if (wanted()) grab(); else drop();
}
export const awakeActive = () => !!lock;
export function recheckAwake() { if (wanted()) grab(); else drop(); }

// The browser drops the lock whenever the page is hidden; take it again on return.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') grab(); });
if (typeof window !== 'undefined') window.addEventListener('hashchange', () => setTimeout(recheckAwake, 300));
