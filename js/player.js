// Full-screen theatre player: plays a list of videos back to back.
// Laptop: Space/K pause, N next, P previous, F fullscreen, Esc close. Phone: swipe up/down to change video.
import { h, icon, fmtTime, fmtMins, toast } from './util.js';
import { store } from './store.js';
import { duck } from './music.js';

let ytApi = null;
function loadYT() {
  if (ytApi) return ytApi;
  ytApi = new Promise((res, rej) => {
    if (window.YT?.Player) return res(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); res(window.YT); };
    const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytApi = null; rej(new Error('offline')); }; document.head.append(s);
  });
  return ytApi;
}
const resumeKey = it => it.yt + (it.start ? '@' + it.start : '');

let open = null; // the active player instance
export const playerOpen = () => !!open;
export function closePlayer() { open?.close(); }

// items: [{yt, title, by, mins, start?, end?}], onWatched(index)
// Sponsor segments, intros and "like and subscribe" bits, from the community SponsorBlock database (no key).
const sbCache = new Map();
function segments(yt) {
  if (!sbCache.has(yt)) sbCache.set(yt, fetch(`https://sponsor.ajay.app/api/skipSegments?videoID=${yt}&categories=${encodeURIComponent('["sponsor","selfpromo","interaction","intro","outro"]')}`)
    .then(r => r.ok ? r.json() : []).then(a => (a || []).map(x => x.segment).filter(g => g?.length === 2 && g[1] - g[0] > 1)).catch(() => []));
  return sbCache.get(yt);
}
export async function openPlayer(items, startIndex = 0, { onWatched, onSkipped, title = '', maxMins = 0 } = {}) {
  if (open) open.close();
  const st = () => store.get().settings;
  let idx = startIndex, player = null, timer = null, countdown = null, segs = [], sbTimer = null, skippedOnce = false;
  const endedAt = new Set();
  const wrap = h('div', { class: 'theatre', role: 'dialog', 'aria-label': 'Video player' });
  const frame = h('div', { class: 'theatre-frame' }, h('div', { id: 'theatre-yt' }));
  const titleEl = h('div', { class: 'theatre-title' }), metaEl = h('div', { class: 'muted small' }), posEl = h('span', { class: 'muted small' });
  const upNext = h('div', { class: 'theatre-next' });
  const btn = (ic, label, fn) => h('button', { class: 'btn ghost theatre-btn', 'aria-label': label, title: label, onclick: fn }, icon(ic));
  const autoBtn = h('button', { class: 'btn small theatre-auto', onclick: () => { store.update(s => { s.settings.autoplayNext = !(s.settings.autoplayNext !== false); }); drawAuto(); } });
  const drawAuto = () => { const on = st().autoplayNext !== false; autoBtn.replaceChildren(icon(on ? 'player-track-next' : 'player-pause'), on ? ' Autoplay on' : ' Autoplay off'); autoBtn.classList.toggle('primary', on); };
  const bar = h('div', { class: 'theatre-bar' },
    btn('chevron-up', 'Previous video (P)', () => go(idx - 1)), btn('chevron-down', 'Next video (N)', () => go(idx + 1)),
    h('div', { class: 'grow theatre-info' }, titleEl, metaEl), posEl, autoBtn,
    btn('arrows-maximize', 'Fullscreen (F)', toggleFs), btn('x', 'Close (Esc)', () => close()));
  const hint = h('div', { class: 'theatre-hint muted small' }, 'Swipe up or down for the next video · Space pause · N/P next/previous · F fullscreen · Esc close');
  wrap.append(frame, bar, upNext, hint);
  document.body.append(wrap);
  document.body.classList.add('no-scroll');
  drawAuto();
  duck(true);

  function toggleFs() {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { });
    else wrap.requestFullscreen?.({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape').catch(() => { })).catch(() => { });
  }
  if (st().videoFullscreen !== false) toggleFs();

  async function go(i) {
    if (i < 0 || i >= items.length) { if (i >= items.length) { toast(title ? `That's everything in ${title}` : 'That was the last video'); } return; }
    if (idx !== i && items[idx] && !endedAt.has(idx)) { let t = 0; try { t = player?.getCurrentTime?.() || 0; } catch { } const m = items[idx].mins; if (!m || t < m * 60 * 0.6) onSkipped?.(idx); }
    idx = i; clearInterval(timer); clearInterval(countdown); upNext.replaceChildren();
    const it = items[idx]; segs = []; segments(it.yt).then(g => { if (items[idx] === it) segs = g; });
    titleEl.textContent = it.title; metaEl.textContent = [it.by, it.mins ? fmtMins(it.mins) : ''].filter(Boolean).join(' · ');
    posEl.textContent = items.length > 1 ? `${idx + 1} / ${items.length}` : '';
    const saved = store.get().video[resumeKey(it)];
    const startAt = Math.floor(Math.max(it.start || 0, saved || 0));
    try {
      const YT = await loadYT();
      if (!player) {
        player = new YT.Player('theatre-yt', {
          videoId: it.yt, host: 'https://www.youtube-nocookie.com',
          playerVars: { start: startAt, end: it.end || undefined, autoplay: 1, rel: 0, playsinline: 1, modestbranding: 1, fs: 0 },
          events: {
            onReady: () => { const sp = st().videoSpeed || 1; if (sp !== 1) try { player.setPlaybackRate(sp); } catch { } },
            onStateChange: e => onState(e, YT),
          },
        });
      } else {
        player.loadVideoById({ videoId: it.yt, startSeconds: startAt, endSeconds: it.end || undefined });
      }
    } catch { frame.replaceChildren(h('div', { class: 'video-offline' }, icon('wifi-off'), ' You look offline. The video will play once you reconnect.')); }
  }
  function onState(e, YT) {
    clearInterval(timer);
    const it = items[idx];
    clearInterval(sbTimer);
    if (e.data === YT.PlayerState.PLAYING) {
      sbTimer = setInterval(() => { let t = 0; try { t = player.getCurrentTime(); } catch { return; } const g = segs.find(([a, b]) => t >= a && t < b - 0.5); if (g) { try { player.seekTo(g[1], true); } catch { } if (!skippedOnce) { skippedOnce = true; toast('Skipped a sponsor or intro (SponsorBlock)'); } } }, 700);
      // A video whose length was unknown is skipped if it turns out to be longer than the limit.
      const dur = (() => { try { return player.getDuration?.() || 0; } catch { return 0; } })();
      if (maxMins && !it.mins && dur > maxMins * 60 && idx < items.length - 1) { toast(`Skipped a video over ${maxMins} minutes`); go(idx + 1); return; }
      const sp = st().videoSpeed || 1; try { if (player.getPlaybackRate() !== sp) player.setPlaybackRate(sp); } catch { }
      timer = setInterval(() => { store.get().video[resumeKey(it)] = player.getCurrentTime?.() || 0; try { localStorage.setItem('perspicacity.v1', JSON.stringify(store.get())); } catch { } }, 5000);
    }
    if (e.data === YT.PlayerState.ENDED) {
      endedAt.add(idx);
      store.update(s => { s.video[resumeKey(it)] = it.start || 0; });
      onWatched?.(idx);
      if (st().autoplayNext !== false && idx < items.length - 1) {
        let n = 4;
        const next = items[idx + 1];
        const card = h('div', { class: 'theatre-upnext card' }, h('div', { class: 'muted small' }, 'Up next'), h('strong', {}, next.title), h('div', { class: 'muted small' }, next.by || ''),
          h('div', { class: 'row' }, h('button', { class: 'btn primary small', onclick: () => go(idx + 1) }, icon('player-play'), 'Play now'), h('button', { class: 'btn small', onclick: () => { clearInterval(countdown); card.remove(); } }, 'Cancel')));
        const cd = h('span', { class: 'countdown' }, String(n)); card.prepend(cd);
        upNext.replaceChildren(card);
        countdown = setInterval(() => { n--; cd.textContent = String(n); if (n <= 0) { clearInterval(countdown); go(idx + 1); } }, 1000);
      } else if (idx >= items.length - 1) {
        upNext.replaceChildren(h('div', { class: 'theatre-upnext card' }, h('strong', {}, 'All done here'), h('div', { class: 'row' }, h('button', { class: 'btn primary small', onclick: () => close() }, icon('check'), 'Back to the page'))));
      }
    }
  }

  // Keyboard
  const onKey = e => {
    if (e.target.closest?.('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { if (!document.fullscreenElement) close(); }
    else if (k === ' ' || k === 'k') { e.preventDefault(); try { player?.getPlayerState() === 1 ? player.pauseVideo() : player.playVideo(); } catch { } }
    else if (k === 'n' || k === 'arrowdown') { e.preventDefault(); go(idx + 1); }
    else if (k === 'p' || k === 'arrowup') { e.preventDefault(); go(idx - 1); }
    else if (k === 'f') toggleFs();
    else if (k === 'arrowright') { try { player.seekTo(player.getCurrentTime() + 10, true); } catch { } }
    else if (k === 'arrowleft') { try { player.seekTo(player.getCurrentTime() - 10, true); } catch { } }
  };
  document.addEventListener('keydown', onKey, true);
  // Swipe (on everything except the video itself, which swallows touches)
  let y0 = null, t0 = 0;
  const down = e => { if (e.target.closest('button, .theatre-upnext')) return; y0 = e.clientY; t0 = Date.now(); };
  const up = e => { if (y0 == null) return; const dy = e.clientY - y0; y0 = null; if (Date.now() - t0 < 800 && Math.abs(dy) > 50) go(idx + (dy < 0 ? 1 : -1)); };
  wrap.addEventListener('pointerdown', down); wrap.addEventListener('pointerup', up);
  let wheelLock = 0;
  wrap.addEventListener('wheel', e => { if (Date.now() < wheelLock || Math.abs(e.deltaY) < 40) return; wheelLock = Date.now() + 900; go(idx + (e.deltaY > 0 ? 1 : -1)); }, { passive: true });
  const onFs = () => { if (!document.fullscreenElement && st().videoFullscreen !== false && wrap.isConnected) { /* stay in theatre view */ } };
  document.addEventListener('fullscreenchange', onFs);
  addEventListener('hashchange', close, { once: true });

  function close() {
    if (!open) return;
    clearInterval(timer); clearInterval(countdown); clearInterval(sbTimer);
    try { player?.destroy(); } catch { }
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('fullscreenchange', onFs);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { });
    try { screen.orientation?.unlock?.(); } catch { }
    wrap.remove(); document.body.classList.remove('no-scroll');
    duck(false);
    open = null;
  }
  open = { close };
  go(idx);
}
