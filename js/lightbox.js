// Full-screen image viewer: thumbnail first, swaps to full resolution, pinch/wheel zoom, pan, swipe, keyboard.
import { h, icon } from './util.js';

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
let current = null; // only one viewer at a time

// Best-effort full-resolution URL for known thumbnail patterns; null when unsure.
export function fullFor(src) {
  if (!src || typeof src !== 'string') return null;
  // Wikimedia: https://upload.wikimedia.org/wikipedia/commons/thumb/a/ab/Name.jpg/320px-Name.jpg -> .../commons/a/ab/Name.jpg
  const w = src.match(/^((?:https?:)?\/\/upload\.wikimedia\.org\/[^?#]+?)\/thumb\/([0-9a-f]\/[0-9a-f]{2}\/([^/?#]+))\/\d+px-[^/?#]+$/i);
  if (w && /\.(jpe?g|png|gif|webp|svg)$/i.test(w[3])) return `${w[1]}/${w[2]}`;
  // NASA image library: ...~thumb.jpg / ~small.jpg / ~medium.jpg -> ~large.jpg
  const n = src.match(/^(https:\/\/images-assets\.nasa\.gov\/image\/[^?#]+)~(thumb|small|medium)\.jpg$/i);
  if (n) return `${n[1]}~large.jpg`;
  return null;
}

const hostName = url => { try { return new URL(url, location.href).hostname.replace(/^(www|en|m)\./, ''); } catch { return ''; } };

export function openLightbox(items, index = 0) {
  if (typeof items === 'string') items = [{ src: items }];
  items = (Array.isArray(items) ? items : [items]).filter(it => it && it.src);
  if (!items.length) return;
  current?.close(true);

  const n = items.length, multi = n > 1;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const opener = document.activeElement;
  let i = clamp(index | 0, 0, n - 1), token = 0, closed = false;
  let s = 1, tx = 0, ty = 0, fw = 0, fh = 0, maxS = 4, pendingFull = null;

  // ---- DOM ----
  const img = h('img', { class: 'lbx-img pending', alt: '', draggable: 'false', decoding: 'async' });
  const err = h('p', { class: 'lbx-err', hidden: true }, 'This image could not be loaded.');
  const prev = h('button', { type: 'button', class: 'lbx-nav lbx-prev', 'aria-label': 'Previous image', hidden: !multi, onclick: () => go(-1) }, icon('chevron-left'));
  const next = h('button', { type: 'button', class: 'lbx-nav lbx-next', 'aria-label': 'Next image', hidden: !multi, onclick: () => go(1) }, icon('chevron-right'));
  const stage = h('div', { class: 'lbx-stage' }, h('div', { class: 'lbx-load', 'aria-hidden': 'true' }), img, err, prev, next);
  const titleEl = h('p', { class: 'lbx-title' });
  const creditEl = h('p', { class: 'lbx-credit' });
  const count = h('span', { class: 'lbx-count', hidden: !multi });
  const live = h('span', { class: 'lbx-sr', 'aria-live': 'polite' });
  const zoomBtn = h('button', { type: 'button', class: 'lbx-btn lbx-zoom', 'aria-label': 'Zoom in', onclick: () => toggleZoom(0, 0) }, icon('zoom-in'));
  const closeBtn = h('button', { type: 'button', class: 'lbx-btn lbx-close', 'aria-label': 'Close image viewer', onclick: () => close() }, icon('x'), h('span', {}, 'Close'));
  const bar = h('div', { class: 'lbx-bar' }, h('div', { class: 'lbx-cap' }, titleEl, creditEl), count, zoomBtn, closeBtn, live);
  // keeps the old `.lightbox` class so existing feed handlers (wheel etc.) ignore events inside it
  const root = h('div', { class: 'lightbox lbx', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Image viewer' }, stage, bar);

  // ---- geometry ----
  const W = () => stage.clientWidth, H = () => stage.clientHeight;
  function fit() {
    const nw = img.naturalWidth || 4, nh = img.naturalHeight || 3;
    const pad = W() < 600 ? 0 : 24;
    let k = Math.min(Math.max(1, W() - pad * 2) / nw, Math.max(1, H() - pad * 2) / nh);
    if (!pendingFull && img.naturalWidth) k = Math.min(k, 2); // nothing sharper coming: don't blow a small image up too far
    fw = nw * k; fh = nh * k;
    img.style.width = fw + 'px'; img.style.height = fh + 'px';
    maxS = clamp((nw / fw) * 2, 3, 8);
    s = Math.min(s, maxS);
  }
  function clampPan() {
    const ex = Math.max(0, (fw * s - W()) / 2), ey = Math.max(0, (fh * s - H()) / 2);
    tx = clamp(tx, -ex, ex); ty = clamp(ty, -ey, ey);
  }
  function apply(anim) {
    img.classList.toggle('lbx-anim', !!anim && !reduce);
    img.style.transform = `translate(-50%,-50%) translate3d(${tx}px,${ty}px,0) scale(${s})`;
    const z = s > 1.01;
    root.classList.toggle('zoomed', z);
    zoomBtn.setAttribute('aria-label', z ? 'Zoom out to fit' : 'Zoom in');
    zoomBtn.replaceChildren(icon(z ? 'zoom-out' : 'zoom-in'));
  }
  function zoomTo(ns, px, py, anim) { // px, py: point relative to the stage centre that stays put
    ns = clamp(ns, 1, maxS);
    const r = ns / s;
    tx = px - (px - tx) * r; ty = py - (py - ty) * r; s = ns;
    if (s <= 1.001) { s = 1; tx = 0; ty = 0; }
    clampPan(); apply(anim);
  }
  const toggleZoom = (px, py) => s > 1.01 ? zoomTo(1, 0, 0, true) : zoomTo(2, px, py, true);
  const toStage = (x, y) => { const r = stage.getBoundingClientRect(); return [x - r.left - r.width / 2, y - r.top - r.height / 2]; };
  const fade = v => root.style.setProperty('--lbx-fade', String(v));
  const springBack = () => { if (s <= 1.01) { s = 1; tx = 0; ty = 0; } clampPan(); fade(1); apply(true); };

  // ---- content ----
  function show(k) {
    i = clamp(k, 0, n - 1);
    const it = items[i], tok = ++token;
    s = 1; tx = 0; ty = 0; fade(1);
    const full = it.full || fullFor(it.src);
    pendingFull = full && full !== it.src ? full : null;
    root.classList.toggle('loading', !!pendingFull);
    err.hidden = true;
    img.classList.add('pending');
    img.onload = () => { if (tok !== token) return; img.classList.remove('pending'); fit(); clampPan(); apply(); };
    img.onerror = () => { if (tok !== token || pendingFull) return; img.classList.add('pending'); err.hidden = false; root.classList.remove('loading'); };
    img.alt = it.title || '';
    img.src = it.src;
    apply();

    titleEl.textContent = it.title || '';
    titleEl.hidden = !it.title;
    const credit = it.credit || (it.url ? hostName(it.url) : '');
    creditEl.replaceChildren(it.url
      ? h('a', { href: it.url, target: '_blank', rel: 'noopener' }, icon('external-link'), ' ', credit || 'Source')
      : (credit || ''));
    creditEl.hidden = !credit && !it.url;
    count.textContent = `${i + 1} / ${n}`;
    count.setAttribute('aria-label', `Image ${i + 1} of ${n}`);
    prev.disabled = i === 0; next.disabled = i === n - 1;
    root.setAttribute('aria-label', it.title ? `Image: ${it.title}` : 'Image viewer');
    live.textContent = multi ? `Image ${i + 1} of ${n}${it.title ? ': ' + it.title : ''}` : '';

    if (pendingFull) {
      const pre = new Image(); pre.decoding = 'async'; pre.src = pendingFull;
      const done = ok => {
        if (tok !== token || closed) return;
        pendingFull = null; root.classList.remove('loading');
        if (ok) { img.src = pre.src; err.hidden = true; } // onload refits and keeps the current zoom
        else if (img.naturalWidth) { fit(); clampPan(); apply(); }
        else { err.hidden = false; }
      };
      (pre.decode ? pre.decode() : new Promise((res, rej) => { pre.onload = res; pre.onerror = rej; })).then(() => done(true), () => done(false));
    }
    for (const j of [i - 1, i + 1]) if (items[j]) { const p = new Image(); p.src = items[j].src; } // warm neighbours
  }
  function go(d) {
    const k = i + d;
    if (k < 0 || k >= n) { springBack(); return; }
    show(k);
  }

  // ---- pointers: pan, pinch, swipe, (double) tap ----
  const pts = new Map();
  let g = null, lastTap = null, tapTimer = 0;
  const two = () => { const [a, b] = [...pts.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; };
  stage.addEventListener('pointerdown', e => {
    if (e.button > 0 || e.target.closest('button')) return;
    e.preventDefault();
    try { stage.setPointerCapture(e.pointerId); } catch {}
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    img.classList.remove('lbx-anim');
    if (pts.size === 1) {
      g = { mode: s > 1.01 ? 'pan' : 'swipe', x0: e.clientX, y0: e.clientY, lx: e.clientX, ly: e.clientY, t0: performance.now(), moved: false, type: e.pointerType, axis: null, onImg: e.target === img };
      if (g.mode === 'pan') root.classList.add('panning');
    } else if (pts.size === 2) {
      if (s <= 1.01) { tx = 0; ty = 0; fade(1); }
      g = { mode: 'pinch', ...two(), moved: true };
    }
  });
  stage.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId) || !g) return;
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (g.mode === 'pinch') {
      if (pts.size < 2) return;
      const t = two(), [px, py] = toStage(t.mx, t.my), [ox, oy] = toStage(g.mx, g.my);
      tx += px - ox; ty += py - oy;
      zoomTo(s * t.d / g.d, px, py);
      Object.assign(g, t);
      return;
    }
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0;
    if (!g.moved && Math.hypot(dx, dy) > 8) g.moved = true;
    if (g.mode === 'pan') { tx += e.clientX - g.lx; ty += e.clientY - g.ly; clampPan(); apply(); }
    else if (g.mode === 'swipe' && g.moved && g.type !== 'mouse') {
      g.axis ||= Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (g.axis === 'y') { tx = 0; ty = Math.max(0, dy); fade(Math.max(.3, 1 - ty / 420)); }
      else { ty = 0; tx = multi && !((dx > 0 && i === 0) || (dx < 0 && i === n - 1)) ? dx : dx * .25; }
      apply();
    }
    g.lx = e.clientX; g.ly = e.clientY;
  });
  const end = e => {
    if (!pts.has(e.pointerId)) return;
    pts.delete(e.pointerId);
    const was = g;
    if (pts.size === 1 && was?.mode === 'pinch') { // one finger left after a pinch: carry on panning, never tap/swipe
      const [p] = pts.values();
      g = { mode: s > 1.01 ? 'pan' : 'none', lx: p.x, ly: p.y, x0: p.x, y0: p.y, moved: true };
      return;
    }
    if (pts.size) return;
    g = null; root.classList.remove('panning');
    if (!was || closed) return;
    if (e.type === 'pointercancel') { springBack(); return; }
    if (was.mode === 'pinch' || was.mode === 'none') { clampPan(); apply(); return; }
    const dx = e.clientX - was.x0, dy = e.clientY - was.y0, dt = Math.max(1, performance.now() - was.t0);
    if (was.mode === 'swipe' && was.moved && was.type !== 'mouse') {
      if (was.axis === 'y' && (dy > 110 || (dy > 40 && dy / dt > .6))) { close(); return; }
      if (was.axis === 'x' && multi && (Math.abs(dx) > 70 || (Math.abs(dx) > 30 && Math.abs(dx) / dt > .5))) { go(dx < 0 ? 1 : -1); return; }
      springBack(); return;
    }
    if (was.moved) return;
    // tap / double tap (also double click with a mouse)
    const now = performance.now();
    if (lastTap && now - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 40) {
      clearTimeout(tapTimer); lastTap = null;
      const [px, py] = toStage(e.clientX, e.clientY); toggleZoom(px, py);
      return;
    }
    lastTap = { t: now, x: e.clientX, y: e.clientY };
    clearTimeout(tapTimer);
    if (!was.onImg && s <= 1.01) tapTimer = setTimeout(() => close(), 320); // single tap on the dark backdrop closes
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('dragstart', e => e.preventDefault());
  stage.addEventListener('wheel', e => {
    e.preventDefault(); e.stopPropagation();
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    const [px, py] = toStage(e.clientX, e.clientY);
    zoomTo(s * Math.exp(-dy * (e.ctrlKey ? .01 : .0022)), px, py);
  }, { passive: false });
  root.addEventListener('wheel', e => { if (!stage.contains(e.target)) { e.preventDefault(); e.stopPropagation(); } }, { passive: false });
  root.addEventListener('touchmove', e => { if (!stage.contains(e.target)) e.preventDefault(); }, { passive: false });

  // ---- keyboard + focus trap (capture on window so page-level shortcuts don't also fire) ----
  const focusables = () => [...root.querySelectorAll('button, a[href]')].filter(el => !el.disabled && !el.hidden && el.getClientRects().length);
  const onKey = e => {
    if (closed) return;
    e.stopPropagation();
    const k = e.key;
    if (k === 'Escape') { e.preventDefault(); close(); }
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { if (multi) { e.preventDefault(); go(k === 'ArrowLeft' ? -1 : 1); } }
    else if (k === '+' || k === '=') { e.preventDefault(); zoomTo(s * 1.5, 0, 0, true); }
    else if (k === '-' || k === '_') { e.preventDefault(); zoomTo(s / 1.5, 0, 0, true); }
    else if (k === '0') { e.preventDefault(); zoomTo(1, 0, 0, true); }
    else if (k === 'Tab') {
      const f = focusables(); if (!f.length) { e.preventDefault(); return; }
      const a = document.activeElement, first = f[0], last = f[f.length - 1];
      if (!root.contains(a)) { e.preventDefault(); first.focus(); }
      else if (e.shiftKey && a === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && a === last) { e.preventDefault(); first.focus(); }
    }
  };
  const onFocus = e => { if (!closed && !root.contains(e.target)) closeBtn.focus({ preventScroll: true }); };
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { if (img.naturalWidth) { fit(); clampPan(); apply(); } }) : null;
  const onResize = () => { if (!ro && img.naturalWidth) { fit(); clampPan(); apply(); } };

  // ---- open: lock scroll, make the page inert, focus ----
  const de = document.documentElement, body = document.body;
  const saved = { html: de.style.overflow, body: body.style.overflow, pad: body.style.paddingRight };
  const sbw = innerWidth - de.clientWidth;
  de.style.overflow = 'hidden'; body.style.overflow = 'hidden';
  if (sbw > 0) body.style.paddingRight = `calc(${getComputedStyle(body).paddingRight} + ${sbw}px)`;
  const inerted = [...body.children].filter(el => el !== root && !el.inert && !/^(SCRIPT|STYLE|LINK)$/.test(el.tagName));
  inerted.forEach(el => { el.inert = true; });
  body.append(root);
  addEventListener('keydown', onKey, true);
  document.addEventListener('focusin', onFocus);
  addEventListener('resize', onResize);
  ro?.observe(stage);
  show(i);
  closeBtn.focus({ preventScroll: true });

  function close(instant) {
    if (closed) return;
    closed = true; token++; clearTimeout(tapTimer);
    removeEventListener('keydown', onKey, true);
    document.removeEventListener('focusin', onFocus);
    removeEventListener('resize', onResize);
    ro?.disconnect();
    inerted.forEach(el => { el.inert = false; });
    de.style.overflow = saved.html; body.style.overflow = saved.body; body.style.paddingRight = saved.pad;
    if (instant || reduce) root.remove();
    else { root.classList.add('closing'); setTimeout(() => root.remove(), 160); }
    if (current?.root === root) current = null;
    if (opener && opener.isConnected && typeof opener.focus === 'function') opener.focus({ preventScroll: true });
  }
  current = { root, close };
  return { close, go, show };
}

// Gather every image in the clicked image's Bits feed as viewer items, with the clicked one's index.
export function collectFeedImages(fromEl) {
  const one = el => {
    const card = el.closest('.bit') || el.parentElement;
    const title = (card?.querySelector('.bit-big')?.textContent || el.alt || '').trim();
    const link = card && [...card.querySelectorAll('a[href]')].find(a => /^https?:/i.test(a.getAttribute('href') || '') && (a.target === '_blank' || hostName(a.href) !== location.hostname.replace(/^www\./, '')));
    const linkText = (link?.textContent || '').replace(/\s+/g, ' ').trim();
    const readOn = linkText.match(/^Read on\s+(.+)$/i);
    const line = card && [...card.querySelectorAll('p.muted.tiny:not(.bit-note)')].map(p => p.textContent.trim()).filter(t => t && t.length < 120).pop();
    const credit = readOn ? readOn[1] : line || (/ on Wikipedia$/i.test(linkText) ? 'Wikipedia' : link ? hostName(link.href) : '');
    return { src: el.currentSrc || el.src, title: title || undefined, credit: credit || undefined, url: link?.href || undefined };
  };
  if (!fromEl) return { items: [], index: 0 };
  const feed = fromEl.closest?.('.bits-feed');
  const imgs = feed ? [...feed.querySelectorAll('img.bit-img')].filter(el => el === fromEl || !(el.complete && el.naturalWidth === 0)) : [];
  if (!imgs.includes(fromEl)) return { items: [one(fromEl)], index: 0 };
  return { items: imgs.map(one), index: imgs.indexOf(fromEl) };
}
