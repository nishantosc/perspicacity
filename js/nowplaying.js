// Now playing: what is being read shows on the lock screen, the notification shade and headphone buttons
// (Media Session API), with play, pause, stop, next and previous wired to the reader.
const ms = typeof navigator !== 'undefined' && 'mediaSession' in navigator ? navigator.mediaSession : null;
const ACTIONS = { play: 'play', pause: 'pause', stop: 'stop', next: 'nexttrack', prev: 'previoustrack' };
let owner = null;

export function nowPlaying(who, { title, album = 'Perspicacity', playing = true, actions = {} }) {
  if (!ms) return;
  owner = who;
  try {
    ms.metadata = new MediaMetadata({ title: (title || 'Reading aloud').slice(0, 120), artist: 'Perspicacity · read aloud', album,
      artwork: [192, 512].map(s => ({ src: new URL(`icon-${s}.png`, location.href).href, sizes: `${s}x${s}`, type: 'image/png' })) });
  } catch { }
  for (const [k, name] of Object.entries(ACTIONS)) { try { ms.setActionHandler(name, actions[k] || null); } catch { } }
  ms.playbackState = playing ? 'playing' : 'paused';
}
export function playState(who, playing) { if (ms && owner === who) ms.playbackState = playing ? 'playing' : 'paused'; }
export function clearNowPlaying(who) {
  if (!ms || (who && owner !== who)) return;
  owner = null;
  try { ms.metadata = null; } catch { }
  for (const name of Object.values(ACTIONS)) { try { ms.setActionHandler(name, null); } catch { } }
  ms.playbackState = 'none';
}
