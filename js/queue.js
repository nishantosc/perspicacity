// Listening queue: play a list of things back to back, like a podcast playlist.
// Next and previous work from the mini-player, the lock screen and headphone buttons; the studio voice
// fetches the next item while this one plays; and stopping remembers where you were.
import { toast } from './util.js';
import { store } from './store.js';
import { readText, stopSpeaking, prefetchSpeech } from './listen.js';

let q = null; // { key, album, items: [{ id, title, text, el }], i }

const remember = () => { if (q?.key) store.update(s => { s.listenAt ||= {}; s.listenAt[q.key] = q.items[q.i]?.id; }); };
export const queueState = () => q ? { album: q.album, i: q.i, n: q.items.length } : null;

function play(i) {
  if (!q) return;
  if (i < 0) i = 0;
  if (i >= q.items.length) { const done = q; q = null; if (done.key) store.update(s => { if (s.listenAt) delete s.listenAt[done.key]; }); toast(`Finished: ${done.album}`); return; }
  q.i = i; remember();
  const it = q.items[i], mine = q;
  document.querySelectorAll('.q-speaking').forEach(e => e.classList.remove('q-speaking'));
  if (it.el?.isConnected) { it.el.classList.add('q-speaking'); it.el.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
  readText(it.label ? it.text : (it.title ? `${it.title}. ${it.text}` : it.text), {
    label: `${i + 1}/${mine.items.length} · ${it.title || mine.album}`, album: mine.album,
    next: i + 1 < mine.items.length ? () => play(i + 1) : null,
    prev: i > 0 ? () => play(i - 1) : null,
    onEnd: why => {
      if (q !== mine) return;
      if (why === 'done') setTimeout(() => { if (q === mine && q.i === i) play(i + 1); }, 500);
      else { it.el?.classList.remove('q-speaking'); q = null; }
    },
  });
  const nx = mine.items[i + 1]; if (nx) prefetchSpeech(nx.label ? nx.text : (nx.title ? `${nx.title}. ${nx.text}` : nx.text));
}

// items: [{ id, title, text, el?, label? }] (label: the title is already the start of the text, so it isn't read twice). `key` lets a later play of the same list pick up where you stopped.
export function playQueue(items, { album = 'Listening', key = '', from } = {}) {
  items = items.filter(x => x.text && x.text.trim().length > 20);
  if (!items.length) { toast('Nothing to listen to here yet'); return; }
  stopSpeaking();
  let start = 0;
  const at = key && from == null ? store.get().listenAt?.[key] : null;
  if (from != null) start = from;
  else if (at) { const k = items.findIndex(x => x.id === at); if (k > 0) { start = k; toast(`Picking up where you stopped (${k + 1} of ${items.length})`); } }
  q = { key, album, items, i: start };
  play(start);
}
export function stopQueue() { if (q) { q = null; stopSpeaking(); } }
