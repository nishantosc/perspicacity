// Full-screen theatre player: plays a list of videos back to back.
// Laptop: Space/K pause, N next, P previous, F fullscreen, Esc close. Phone: swipe up/down to change video.
import { h, icon, md, fmtTime, fmtMins, toast } from './util.js';
import { store } from './store.js';
import { duck } from './music.js';
import { keepAwake } from './keepawake.js';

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
// Items can also be text explainers: { type: 'read', title, slides: [{ h, text }] }, shown big and read aloud slide by slide.
// between(index, { next, close, hold, resume }) may return an element to show when an item ends, in place of the small
// "Up next" card. It can carry data-secs (countdown length; 0 means wait for a tap).
export async function openPlayer(items, startIndex = 0, { onWatched, onSkipped, onClose, between, nearEnough = false, title = '', maxMins = 0 } = {}) {
  if (open) open.close();
  const st = () => store.get().settings;
  let stopRead = null;
  let idx = startIndex, player = null, timer = null, countdown = null, segs = [], sbTimer = null, skippedOnce = false;
  const endedAt = new Set();
  const wrap = h('div', { class: 'theatre', role: 'dialog', 'aria-label': 'Video player' });
  const frame = h('div', { class: 'theatre-frame' }, h('div', { id: 'theatre-yt' }));
  const titleEl = h('div', { class: 'theatre-title' }), metaEl = h('div', { class: 'muted small' }), posEl = h('span', { class: 'muted small' });
  const upNext = h('div', { class: 'theatre-next' });
  const readBox = h('div', { class: 'theatre-read', hidden: true });
  const btn = (ic, label, fn) => h('button', { class: 'btn ghost theatre-btn', 'aria-label': label, title: label, onclick: fn }, icon(ic));
  const autoBtn = h('button', { class: 'btn small theatre-auto', onclick: () => { store.update(s => { s.settings.autoplayNext = !(s.settings.autoplayNext !== false); }); drawAuto(); } });
  const drawAuto = () => { const on = st().autoplayNext !== false; autoBtn.replaceChildren(icon(on ? 'player-track-next' : 'player-pause'), on ? ' Autoplay on' : ' Autoplay off'); autoBtn.classList.toggle('primary', on); };
  const bar = h('div', { class: 'theatre-bar' },
    btn('chevron-up', 'Previous video (P)', () => go(idx - 1)), btn('chevron-down', 'Next video (N)', () => go(idx + 1)),
    h('div', { class: 'grow theatre-info' }, titleEl, metaEl), posEl, autoBtn,
    btn('arrows-maximize', 'Fullscreen (F)', toggleFs), btn('x', 'Close (Esc)', () => close()));
  const hint = h('div', { class: 'theatre-hint muted small' }, 'Swipe up or down for the next video · Space pause · N/P next/previous · F fullscreen · Esc close');
  wrap.append(frame, readBox, bar, upNext, hint);
  document.body.append(wrap);
  document.body.classList.add('no-scroll');
  drawAuto();
  duck(true); keepAwake('theatre', true, () => wrap.isConnected);

  function toggleFs() {
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { });
    else wrap.requestFullscreen?.({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape').catch(() => { })).catch(() => { });
  }
  if (st().videoFullscreen !== false) toggleFs();

  // Leaving during the closing credits still counts as watched (only for callers that ask: tracks).
  function nearlyDone() {
    const it = items[idx]; if (!nearEnough || !it || endedAt.has(idx) || it.type === 'read') return;
    let t = 0, d = 0; try { t = player?.getCurrentTime?.() || 0; d = player?.getDuration?.() || 0; } catch { }
    if (d > 60 && t >= d * .88) { endedAt.add(idx); store.update(s => { s.video[resumeKey(it)] = 0; }); onWatched?.(idx); }
  }
  async function go(i) {
    if (i < 0 || i >= items.length) { if (i >= items.length) { toast(title ? `That's everything in ${title}` : 'That was the last video'); } return; }
    if (idx !== i && items[idx] && !endedAt.has(idx)) { let t = 0; try { t = player?.getCurrentTime?.() || 0; } catch { } const m = items[idx].mins; if (!m || t < m * 60 * 0.6) onSkipped?.(idx); else nearlyDone(); }
    idx = i; clearInterval(timer); clearInterval(countdown); upNext.replaceChildren(); wrap.classList.remove('resting');
    stopRead?.(); stopRead = null;
    const it = items[idx]; segs = [];
    if (it.type === 'read') { clearInterval(sbTimer); try { player?.pauseVideo?.(); } catch { } titleEl.textContent = it.title; metaEl.textContent = [it.by || 'Read aloud', it.mins ? fmtMins(it.mins) : ''].filter(Boolean).join(' · '); posEl.textContent = it.pos || (items.length > 1 ? `${idx + 1} / ${items.length}` : ''); showRead(it); return; }
    readBox.hidden = true; frame.hidden = false; segments(it.yt).then(g => { if (items[idx] === it) segs = g; });
    titleEl.textContent = it.title; metaEl.textContent = [it.by, it.mins ? fmtMins(it.mins) : ''].filter(Boolean).join(' · ');
    posEl.textContent = it.pos || (items.length > 1 ? `${idx + 1} / ${items.length}` : '');
    const saved = store.get().video[resumeKey(it)];
    const nearEnd = saved && it.mins && saved > it.mins * 60 - 25; // stopped in the last seconds: start over
    const startAt = Math.floor(Math.max(it.start || 0, nearEnd ? 0 : saved || 0));
    try {
      const YT = await loadYT();
      if (!player) {
        player = new YT.Player('theatre-yt', {
          videoId: it.yt, host: 'https://www.youtube-nocookie.com',
          playerVars: { start: startAt, end: it.end || undefined, autoplay: 1, rel: 0, playsinline: 1, modestbranding: 1, fs: 0 },
          events: {
            onReady: () => { const sp = st().videoSpeed || 1; if (sp !== 1) try { player.setPlaybackRate(sp); } catch { } },
            onStateChange: e => onState(e, YT),
            onError: e => onError(e),
          },
        });
      } else {
        player.loadVideoById({ videoId: it.yt, startSeconds: startAt, endSeconds: it.end || undefined });
      }
    } catch { frame.replaceChildren(h('div', { class: 'video-offline' }, icon('wifi-off'), ' You look offline. The video will play once you reconnect.')); }
  }
  // A video that can't start here (removed, not embeddable) is skipped. A hiccup in the middle never is: it picks up
  // from the same spot, and if that fails twice you choose.
  let hiccups = 0, hiccupIdx = -1;
  function onError(e) {
    const bad = idx, it = items[bad]; if (!it || !open) return;
    let t = 0; try { t = player.getCurrentTime?.() || 0; } catch { }
    t = Math.max(t, store.get().video[resumeKey(it)] || 0);
    if (hiccupIdx !== bad) { hiccupIdx = bad; hiccups = 0; }
    const more = bad < items.length - 1, again = () => { if (open && idx === bad) { upNext.replaceChildren(); player.loadVideoById({ videoId: it.yt, startSeconds: Math.floor(t), endSeconds: it.end || undefined }); } };
    if (t < 5 && [2, 100, 101, 150].includes(e?.data)) {
      toast('That video is not available right now.' + (more ? ' Playing the next one.' : ''));
      if (more) setTimeout(() => { if (open && idx === bad) { endedAt.add(bad); go(bad + 1); } }, 1800);
    } else if (++hiccups <= 2) setTimeout(again, 1500 * hiccups);
    else upNext.replaceChildren(h('div', { class: 'theatre-upnext card' }, h('strong', {}, 'YouTube stopped the video'), h('div', { class: 'muted small' }, 'Your place is saved.'),
      h('div', { class: 'row' }, h('button', { class: 'btn primary small', onclick: () => { hiccups = 0; again(); } }, icon('refresh'), 'Try again'), more ? h('button', { class: 'btn small', onclick: () => go(bad + 1) }, 'Next video') : null)));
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
      if (endedAt.has(idx) && upNext.childElementCount) return; // YouTube can report the end twice
      store.update(s => { s.video[resumeKey(it)] = it.start || 0; });
      ended();
    }
  }
  // An item finished (video or explainer): what comes next.
  function ended() {
      endedAt.add(idx);
      onWatched?.(idx);
      const at = idx, api = { next: () => { if (idx === at) go(at + 1); }, close: () => close(), hold: () => { clearInterval(countdown); upNext.querySelector('.countdown')?.remove(); }, resume: secs => tick(secs) };
      const tick = secs => {
        clearInterval(countdown); let n = secs; upNext.querySelector('.countdown')?.remove();
        const cd = h('span', { class: 'countdown', 'aria-hidden': 'true' }, String(n)); upNext.firstElementChild?.append(cd);
        countdown = setInterval(() => { n--; cd.textContent = String(n); if (n <= 0) { clearInterval(countdown); api.next(); } }, 1000);
      };
      const rest = between?.(idx, api);
      if (rest) {
        wrap.classList.add('resting'); upNext.replaceChildren(rest);
        rest.querySelector('.primary')?.focus({ preventScroll: true });
        const secs = +(rest.dataset.secs || 0);
        if (secs && idx < items.length - 1 && st().autoplayNext !== false) tick(secs);
        return;
      }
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
  // A text explainer: one big slide at a time, read aloud with the voice picked in Settings. Without a voice it moves at reading pace.
  async function showRead(it) {
    frame.hidden = true; readBox.hidden = false;
    const L = await import('./listen.js'); if (items[idx] !== it) return;
    let k = -1, t = 0, off = null, paused = false;
    const halt = () => { clearTimeout(t); const f = off; off = null; f?.(); };
    const show = n => {
      halt(); if (n >= it.slides.length) { readBox.classList.add('end'); ended(); return; }
      k = Math.max(0, n); const s = it.slides[k];
      readBox.classList.remove('end');
      readBox.replaceChildren(h('div', { class: 'tr-slide', onclick: () => read.toggle() }, h('h2', {}, s.h), h('p', { html: md(s.text) })),
        h('div', { class: 'tr-dots', 'aria-hidden': 'true' }, it.slides.map((_, j) => h('i', { class: j === k ? 'on' : j < k ? 'was' : '' }))));
      const words = `${s.h}. ${s.text}`.split(/\s+/).length, began = Date.now();
      const pace = ms => { t = setTimeout(() => { if (!paused) show(k + 1); }, ms); };
      if (!L.canSpeak() && L.engine() !== 'gemini') { pace(words / 2.6 * 1000 + 1200); return; }
      const mine = k;
      off = L.readText(`${s.h}. ${s.text}`, { label: it.title, onEnd: why => { off = null; if (why !== 'done' || mine !== k || items[idx] !== it || !wrap.isConnected) return; pace(Date.now() - began < 1500 ? words / 2.6 * 1000 : 700); } });
    };
    const read = { toggle() { paused = !paused; readBox.classList.toggle('paused', paused); if (paused) { if (off) L.pauseReading(); else clearTimeout(t); } else if (off) L.resumeReading(); else show(k + (k < 0 ? 1 : 0)); }, step: d => show(k + d) };
    readBox.ctl = read; stopRead = () => { halt(); readBox.ctl = null; };
    show(0);
  }

  // Keyboard
  const onKey = e => {
    if (e.target.closest?.('input, textarea, select')) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') { if (!document.fullscreenElement) close(); }
    else if (wrap.classList.contains('resting') && (k === ' ' || k === 'enter')) { if (!e.target.closest?.('button')) { e.preventDefault(); upNext.querySelector('.primary')?.click(); } }
    else if (readBox.ctl && !readBox.hidden && (k === ' ' || k === 'k')) { e.preventDefault(); readBox.ctl.toggle(); }
    else if (readBox.ctl && !readBox.hidden && (k === 'arrowright' || k === 'arrowleft')) { e.preventDefault(); readBox.ctl.step(k === 'arrowright' ? 1 : -1); }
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
  const down = e => { if (e.target.closest('button, .theatre-upnext, .rest')) return; y0 = e.clientY; t0 = Date.now(); };
  const up = e => { if (y0 == null) return; const dy = e.clientY - y0; y0 = null; if (Date.now() - t0 < 800 && Math.abs(dy) > 50) go(idx + (dy < 0 ? 1 : -1)); };
  wrap.addEventListener('pointerdown', down); wrap.addEventListener('pointerup', up);
  let wheelLock = 0;
  wrap.addEventListener('wheel', e => { if (wrap.classList.contains('resting') || Date.now() < wheelLock || Math.abs(e.deltaY) < 40) return; wheelLock = Date.now() + 900; go(idx + (e.deltaY > 0 ? 1 : -1)); }, { passive: true });
  const onFs = () => { if (!document.fullscreenElement && st().videoFullscreen !== false && wrap.isConnected) { /* stay in theatre view */ } };
  document.addEventListener('fullscreenchange', onFs);
  addEventListener('hashchange', close, { once: true });

  function close() {
    if (!open) return;
    nearlyDone();
    clearInterval(timer); clearInterval(countdown); clearInterval(sbTimer);
    stopRead?.(); stopRead = null;
    try { player?.destroy(); } catch { }
    document.removeEventListener('keydown', onKey, true);
    document.removeEventListener('fullscreenchange', onFs);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => { });
    try { screen.orientation?.unlock?.(); } catch { }
    wrap.remove(); document.body.classList.remove('no-scroll');
    duck(false); keepAwake('theatre', false);
    open = null;
    onClose?.();
  }
  open = { close };
  go(idx);
}
