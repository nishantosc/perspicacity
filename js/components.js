// Reusable interactive pieces: recall quiz, embedded video, flashcard swiper.
import { h, md, icon, fmtMins, fmtTime, shuffle, toast } from './util.js';
import { store } from './store.js';
import { grade } from './srs.js';
import { speakOnce, canSpeak } from './listen.js';
import { sfx, buzz } from './fx.js';

// ---------- Recall quiz: answers persist per owner key ----------
export function recallQuiz(ownerKey, questions, onAllAnswered) {
  const wrap = h('div', { class: 'stack' });
  const saved = store.get().answers[ownerKey] || [];
  questions.forEach((q, qi) => {
    const box = h('div', { class: 'card quiz' });
    box.append(h('p', { class: 'q', html: `<span class="muted">${qi + 1}.</span> ${md(q.q)}` }));
    const opts = h('div', { class: 'stack opts' });
    const fb = h('p', { class: 'why muted', hidden: true });
    const show = chosen => {
      [...opts.children].forEach((b, i) => {
        b.disabled = true;
        b.classList.toggle('right', i === q.answer);
        b.classList.toggle('wrong', i === chosen && chosen !== q.answer);
      });
      fb.hidden = false;
      fb.innerHTML = (chosen === q.answer ? '<strong class="good">Right.</strong> ' : '<strong class="bad">Not quite.</strong> ') + md(q.why);
    };
    q.options.forEach((o, oi) => opts.append(h('button', {
      class: 'btn opt', onclick: () => {
        store.update(s => { (s.answers[ownerKey] ||= [])[qi] = oi; s.xp += oi === q.answer ? 2 : 0; });
        if (oi === q.answer) { sfx.right(); buzz(8); } else { sfx.wrong(); buzz([20, 30, 20]); }
        show(oi);
        const a = store.get().answers[ownerKey] || [];
        if (questions.every((_, i) => a[i] != null)) onAllAnswered?.();
      },
    }, h('span', { html: md(o) }))));
    box.append(opts, fb);
    if (saved[qi] != null) show(saved[qi]);
    wrap.append(box);
  });
  return wrap;
}
export const quizComplete = (ownerKey, n) => { const a = store.get().answers[ownerKey] || []; return a.length >= n && [...Array(n).keys()].every(i => a[i] != null); };

// ---------- YouTube embed with resume ----------
let ytApi = null;
function loadYT() {
  if (ytApi) return ytApi;
  ytApi = new Promise((res, rej) => {
    if (window.YT?.Player) return res(window.YT);
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { prev?.(); res(window.YT); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { ytApi = null; rej(new Error('offline')); };
    document.head.append(s);
  });
  return ytApi;
}
const activePlayers = new Set();
export function stopAllVideos() { activePlayers.forEach(p => { try { p.cleanup(); } catch { } }); activePlayers.clear(); }

export function videoBlock(item, { onWatched, playlist, index = 0, onWatchedAt, title } = {}) {
  const resumeKey = item.yt + (item.start ? '@' + item.start : '');
  const saved = store.get().video[resumeKey];
  const startAt = Math.max(item.start || 0, saved || 0);
  const wrap = h('div', { class: 'video' });
  const frame = h('div', { class: 'video-frame' });
  const range = item.start || item.end ? ` · ${fmtTime(item.start || 0)} → ${item.end ? fmtTime(item.end) : 'end'}` : '';
  const poster = h('button', { class: 'video-poster', 'aria-label': `Play ${item.title}` },
    h('img', { src: `https://i.ytimg.com/vi/${item.yt}/mqdefault.jpg`, alt: '', loading: 'lazy' }),
    h('span', { class: 'play' }, icon('player-play')),
    saved ? h('span', { class: 'resume chip' }, `Resume at ${fmtTime(saved)}`) : null);
  frame.append(poster);
  wrap.append(frame, h('div', { class: 'video-meta' },
    h('div', {}, h('strong', {}, item.title), h('div', { class: 'muted small' }, `${item.by} · ${fmtMins(item.mins)}${range}`)),
    h('a', { class: 'btn ghost small', href: `https://www.youtube.com/watch?v=${item.yt}${startAt ? `&t=${Math.floor(startAt)}s` : ''}`, target: '_blank', rel: 'noopener' }, icon('external-link'), 'YouTube')));

  poster.onclick = async () => {
    if (store.get().settings.theatre !== false) {
      const { openPlayer } = await import('./player.js');
      const list = playlist || [item];
      openPlayer(list, playlist ? index : 0, { title, onWatched: i => { if (onWatchedAt) onWatchedAt(i); else if (i === (playlist ? index : 0)) onWatched?.(); } });
      return;
    }
    const holder = h('div', { id: 'yt-' + Math.random().toString(36).slice(2) });
    frame.replaceChildren(holder);
    try {
      const YT = await loadYT();
      let timer = null, player;
      const rec = { cleanup() { clearInterval(timer); try { player?.destroy(); } catch { } } };
      activePlayers.add(rec);
      player = new YT.Player(holder.id, {
        videoId: item.yt, host: 'https://www.youtube-nocookie.com',
        playerVars: { start: Math.floor(startAt), end: item.end || undefined, autoplay: store.get().settings.autoplay === false ? 0 : 1, rel: 0, playsinline: 1, modestbranding: 1 },
        events: {
          onReady: () => { const sp = store.get().settings.videoSpeed || 1; if (sp !== 1) try { player.setPlaybackRate(sp); } catch { } },
          onStateChange: e => {
            clearInterval(timer);
            if (e.data === YT.PlayerState.PLAYING) timer = setInterval(() => {
              const t = player.getCurrentTime?.() || 0;
              store.get().video[resumeKey] = t;
              store.flush?.(); try { localStorage.setItem('perspicacity.v1', JSON.stringify(store.get())); } catch { }
            }, 5000);
            if (e.data === YT.PlayerState.ENDED) { store.update(s => { s.video[resumeKey] = item.start || 0; }); onWatched?.(); }
          },
        },
      });
    } catch {
      frame.replaceChildren(h('div', { class: 'video-offline muted' }, icon('wifi-off'), ' You look offline. The video will play once you reconnect.'));
    }
  };
  return wrap;
}

// ---------- Swipe flashcards ----------
export function swipeDeck(cards, { onEmpty } = {}) {
  const wrap = h('div', { class: 'deck' });
  let queue = shuffle(cards), flipped = false;
  const counter = h('div', { class: 'muted small center' });
  const stage = h('div', { class: 'deck-stage' });
  const btnNo = h('button', { class: 'btn', onclick: () => next(false) }, icon('x'), 'Forgot');
  const btnYes = h('button', { class: 'btn primary', onclick: () => next(true) }, icon('check'), 'Knew it');
  const controls = h('div', { class: 'row center' }, btnNo, btnYes);
  wrap.append(counter, stage, controls, h('p', { class: 'muted small center' }, 'Tap the card to flip. Swipe right if you knew it, left if not.'));

  function render() {
    if (!queue.length) { stage.replaceChildren(h('div', { class: 'card center deck-done' }, icon('confetti'), h('p', {}, 'Deck cleared for today.'))); controls.hidden = true; counter.textContent = ''; onEmpty?.(); return; }
    controls.hidden = false;
    const c = queue[0]; flipped = false;
    counter.textContent = `${queue.length} left`;
    const card = h('div', { class: 'flash card', tabindex: 0, role: 'button', 'aria-label': 'Flip card' },
      h('div', { class: 'face front', html: md(c.front) }),
      h('div', { class: 'face back', html: md(c.back) }),
      c.src ? h('div', { class: 'src muted small' }, c.src) : null,
      canSpeak() ? h('button', { class: 'btn ghost small speak', 'aria-label': 'Read card aloud', onpointerdown: e => e.stopPropagation(), onclick: e => { e.stopPropagation(); speakOnce(flipped ? c.back : c.front); } }, icon('volume')) : null);
    let x0 = null, dx = 0;
    card.addEventListener('pointerdown', e => { x0 = e.clientX; dx = 0; card.setPointerCapture(e.pointerId); });
    card.addEventListener('pointermove', e => { if (x0 == null) return; dx = e.clientX - x0; card.style.transform = `translateX(${dx}px) rotate(${dx / 20}deg)`; card.dataset.lean = dx > 40 ? 'yes' : dx < -40 ? 'no' : ''; });
    const end = () => { if (x0 == null) return; x0 = null; if (Math.abs(dx) > 90) next(dx > 0); else { card.style.transform = ''; card.dataset.lean = ''; if (Math.abs(dx) < 6) flip(card); } };
    card.addEventListener('pointerup', end); card.addEventListener('pointercancel', end);
    card.addEventListener('keydown', e => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(card); } if (e.key === 'ArrowRight') next(true); if (e.key === 'ArrowLeft') next(false); });
    stage.replaceChildren(card);
  }
  function flip(card) { flipped = !flipped; card.classList.toggle('flipped', flipped); }
  function next(knew) {
    const c = queue.shift(); if (!c) return;
    grade(c.id, knew); knew ? sfx.right() : sfx.tap();
    if (!knew) queue.push(c);   // see it again later in this session
    render();
  }
  render();
  return wrap;
}

export function journalBox(ref, prompt) {
  const existing = store.get().journal.find(j => j.ref === ref);
  const ta = h('textarea', { placeholder: prompt || 'One line: what surprised you?', 'aria-label': 'Journal entry' }, existing?.text || '');
  const btn = h('button', {
    class: 'btn', onclick: () => {
      const text = ta.value.trim();
      if (!text) { toast('Write a line first'); return; }
      store.update(s => {
        const e = s.journal.find(j => j.ref === ref);
        if (e) e.text = text; else { s.journal.unshift({ id: Date.now(), date: new Date().toISOString().slice(0, 10), ref, text }); s.xp += 3; }
      });
      toast('Saved to your journal');
    },
  }, icon('device-floppy'), 'Save');
  return h('div', { class: 'stack' }, h('label', { class: 'muted small' }, prompt || 'What surprised you?'), ta, h('div', { class: 'row' }, btn));
}
