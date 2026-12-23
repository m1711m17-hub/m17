// Full-screen media viewer (WhatsApp / TikTok style) shared by chats, group media, posts and profile photos.
//   tap            show / hide the top bar          double tap   zoom in / out
//   two fingers    pinch zoom (drag = pan)          drag up/down close; the picture follows the finger
//   swipe sideways previous / next media            ✕ · Esc · Android back · leaving the page: close
import { h, icon, dayLabel, hhmm } from './dom.js';

const MAX_SCALE = 6;
const DOUBLE_TAP_SCALE = 2.6;
const TAP_SLOP = 10;        // px a finger may move and still count as a tap
const TAP_MS = 400;         // longest touch that still counts as a tap
const DOUBLE_TAP_MS = 300;  // max gap between two taps
const DISMISS_PX = 120;     // drag distance that closes the viewer
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const rubber = (v, b) => (v > b ? b + (v - b) * 0.35 : v < -b ? -b + (v + b) * 0.35 : v);

/**
 * items: [{ src, type: 'image' | 'video', name?, when? }]   index: which one to show first
 * Returns { close } or null when there is nothing to show.
 */
export function openMediaViewer(opts = {}) {
  const items = (opts.items || []).filter((it) => it && it.src).map((it) => ({ ...it, type: it.type === 'video' ? 'video' : 'image' }));
  if (!items.length) return null;
  document.querySelectorAll('.mv').forEach((el) => el.__mvClose?.(0)); // only one viewer at a time
  try { document.activeElement?.blur?.(); } catch {} // hide the soft keyboard behind the picture

  let cur = clamp(Number(opts.index) || 0, 0, items.length - 1);
  let closed = false, barsHidden = false;
  const slides = new Map();                 // index -> { el, media, item }
  const view = { s: 1, x: 0, y: 0 };        // zoom / pan of the current picture
  const dis = { x: 0, y: 0, k: 1 };         // live "drag to close" offset

  const nameEl = h('b', { class: 'mv-name' });
  const whenEl = h('span', { class: 'mv-when' });
  const countEl = h('span', { class: 'mv-count', dir: 'ltr' });
  const closeBtn = h('button', { class: 'mv-close', type: 'button', 'aria-label': 'إغلاق', onclick: () => close(0) }, icon('close', 24));
  const top = h('div', { class: 'mv-top' }, closeBtn, h('div', { class: 'mv-title' }, nameEl, whenEl), countEl);
  const track = h('div', { class: 'mv-track' });
  const stage = h('div', { class: 'mv-stage' }, track);
  const root = h('div', { class: 'mv', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'عارض الوسائط', tabindex: '-1' }, stage, top);
  root.__mvClose = (dir) => close(dir);

  const W = () => stage.clientWidth || window.innerWidth;
  const H = () => stage.clientHeight || window.innerHeight;
  const setBg = (a) => { root.style.backgroundColor = `rgba(0,0,0,${clamp(a, 0, 1).toFixed(3)})`; };

  // ---------- slides ----------
  function showErr(el, text) { if (!el.querySelector('.mv-err')) el.append(h('div', { class: 'mv-err' }, text)); }
  function makeSlide(i) {
    const it = items[i];
    const el = h('div', { class: 'mv-slide' });
    el.style.transform = `translate3d(${-(i - cur) * W()}px,0,0)`;
    let media;
    if (it.type === 'video') {
      media = h('video', { class: 'mv-media', controls: true, playsinline: true, preload: i === cur ? 'metadata' : 'none', 'aria-label': 'فيديو' });
      media.addEventListener('error', () => showErr(el, 'تعذّر تشغيل الفيديو'));
      media.src = it.src;
      el.append(media);
    } else {
      media = h('img', { class: 'mv-media', alt: '', draggable: 'false' });
      const spin = h('i', { class: 'mv-spin' });
      media.addEventListener('load', () => spin.remove());
      media.addEventListener('error', () => { spin.remove(); showErr(el, 'تعذّر تحميل الصورة'); });
      media.src = it.src;
      el.append(media, media.complete && media.naturalWidth ? null : spin);
    }
    track.append(el);
    return { el, media, item: it };
  }
  function dropSlide(i, s) {
    if (s.item.type === 'video') { try { s.media.pause(); } catch {} s.media.removeAttribute('src'); try { s.media.load(); } catch {} }
    s.el.remove(); slides.delete(i);
  }
  function syncSlides() {
    [...slides].forEach(([i, s]) => { if (Math.abs(i - cur) > 1) dropSlide(i, s); });
    for (let i = Math.max(0, cur - 1); i <= Math.min(items.length - 1, cur + 1); i++) if (!slides.has(i)) slides.set(i, makeSlide(i));
    slides.forEach((s, i) => { s.el.classList.toggle('cur', i === cur); if (i !== cur) s.media.style.transform = ''; });
  }
  function layout(dragX = 0, animate = false) {
    const w = W();
    slides.forEach((s, i) => {
      s.el.style.transition = animate ? 'transform .26s cubic-bezier(.22,.8,.24,1)' : 'none';
      s.el.style.transform = `translate3d(${-(i - cur) * w + dragX}px,0,0)`;
    });
  }
  function applyMedia(animate = false) {
    const s = slides.get(cur); if (!s) return;
    s.media.style.transition = animate ? 'transform .24s cubic-bezier(.22,.8,.24,1)' : 'none';
    s.media.style.transform = `translate3d(${view.x + dis.x}px,${view.y + dis.y}px,0) scale(${(view.s * dis.k).toFixed(4)})`;
  }
  function updateInfo() {
    const it = items[cur];
    nameEl.textContent = it.name || '';
    whenEl.textContent = it.when || '';
    nameEl.hidden = !it.name; whenEl.hidden = !it.when;
    countEl.textContent = items.length > 1 ? `${cur + 1} / ${items.length}` : '';
    countEl.hidden = items.length < 2;
  }
  function playCurrent() {
    slides.forEach((s, i) => { if (s.item.type === 'video' && i !== cur) { try { s.media.pause(); } catch {} } });
    const s = slides.get(cur);
    if (s?.item.type === 'video') { s.media.preload = 'auto'; try { s.media.play()?.catch?.(() => {}); } catch {} }
  }
  function goTo(i, animate = true) {
    i = clamp(i, 0, items.length - 1);
    if (i !== cur) {
      cur = i; view.s = 1; view.x = 0; view.y = 0; dis.x = 0; dis.y = 0; dis.k = 1;
      syncSlides(); updateInfo(); playCurrent();
    }
    layout(0, animate); applyMedia(false);
  }

  // ---------- zoom helpers ----------
  function bounds() {
    const s = slides.get(cur); const w = W(), hh = H();
    const m = s?.media;
    const nw = m?.naturalWidth || m?.videoWidth || w, nh = m?.naturalHeight || m?.videoHeight || hh;
    const k = Math.min(w / nw, hh / nh);
    return { x: Math.max(0, (nw * k * view.s - w) / 2), y: Math.max(0, (nh * k * view.s - hh) / 2) };
  }
  function settleZoom() {
    if (view.s < 1.03) { view.s = 1; view.x = 0; view.y = 0; }
    else { const b = bounds(); view.x = clamp(view.x, -b.x, b.x); view.y = clamp(view.y, -b.y, b.y); }
    applyMedia(true);
  }
  function resetDismiss(animate) {
    dis.x = 0; dis.y = 0; dis.k = 1; setBg(1); top.style.opacity = '';
    applyMedia(animate);
  }
  function stageCenter() { const r = stage.getBoundingClientRect(); return { cx: r.left + r.width / 2, cy: r.top + r.height / 2 }; }
  function toggleZoom(x, y) {
    const { cx, cy } = stageCenter();
    if (view.s > 1.05) { view.s = 1; view.x = 0; view.y = 0; }
    else { view.s = DOUBLE_TAP_SCALE; view.x = -(x - cx) * (view.s - 1); view.y = -(y - cy) * (view.s - 1); const b = bounds(); view.x = clamp(view.x, -b.x, b.x); view.y = clamp(view.y, -b.y, b.y); }
    applyMedia(true);
  }
  function toggleBars() { barsHidden = !barsHidden; root.classList.toggle('mv-bars-off', barsHidden); }

  // ---------- gestures ----------
  const ptrs = new Map();
  let mode = null;                 // null (undecided) | 'pinch' | 'pan' | 'dismiss' | 'swipe'
  let sx = 0, sy = 0, st = 0, gx = 0, gy = 0, samples = [], pinch = null;
  let lastTap = { t: 0, x: 0, y: 0 }, tapTimer = null;

  function velocity() {
    const n = samples.length; if (n < 2) return { x: 0, y: 0 };
    const last = samples[n - 1]; let first = samples[0];
    for (const sm of samples) { if (last.t - sm.t <= 120) { first = sm; break; } }
    const dt = Math.max(1, last.t - first.t);
    return { x: (last.x - first.x) / dt, y: (last.y - first.y) / dt };
  }
  function tap(x, y) {
    const s = slides.get(cur); const now = performance.now();
    if (now - lastTap.t < DOUBLE_TAP_MS && Math.hypot(x - lastTap.x, y - lastTap.y) < 48) {
      clearTimeout(tapTimer); lastTap.t = 0;
      if (s && s.item.type !== 'video') toggleZoom(x, y);
      return;
    }
    lastTap = { t: now, x, y };
    clearTimeout(tapTimer); tapTimer = setTimeout(toggleBars, DOUBLE_TAP_MS - 20);
  }
  function startPinch() {
    const [a, b] = [...ptrs.values()];
    layout(0, false); resetDismiss(false);
    const { cx, cy } = stageCenter();
    pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y) || 1, s0: view.s, mx0: (a.x + b.x) / 2 - cx, my0: (a.y + b.y) / 2 - cy, x0: view.x, y0: view.y };
    mode = 'pinch'; clearTimeout(tapTimer);
  }

  stage.addEventListener('pointerdown', (e) => {
    if (closed || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const s = slides.get(cur); if (!s) return;
    if (s.item.type === 'video' && e.target === s.media) {
      const r = s.media.getBoundingClientRect();
      if (e.clientY > r.bottom - 76) return; // the native control strip handles its own touches
    }
    try { stage.setPointerCapture(e.pointerId); } catch {}
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (ptrs.size === 1) {
      mode = null; sx = e.clientX; sy = e.clientY; st = performance.now(); gx = view.x; gy = view.y;
      samples = [{ t: st, x: e.clientX, y: e.clientY }];
    } else if (ptrs.size === 2 && s.item.type !== 'video') startPinch();
  });
  stage.addEventListener('pointermove', (e) => {
    if (closed || !ptrs.has(e.pointerId)) return;
    ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (mode === 'pinch') {
      if (ptrs.size < 2) return;
      const [a, b] = [...ptrs.values()];
      const { cx, cy } = stageCenter();
      const ns = clamp(pinch.s0 * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d0, 0.8, MAX_SCALE);
      view.s = ns;
      view.x = (a.x + b.x) / 2 - cx - (pinch.mx0 - pinch.x0) * ns / pinch.s0;
      view.y = (a.y + b.y) / 2 - cy - (pinch.my0 - pinch.y0) * ns / pinch.s0;
      applyMedia(false);
      return;
    }
    if (ptrs.size !== 1) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    samples.push({ t: performance.now(), x: e.clientX, y: e.clientY }); if (samples.length > 8) samples.shift();
    if (!mode) {
      if (Math.hypot(dx, dy) < TAP_SLOP) return;
      clearTimeout(tapTimer);
      if (view.s > 1.02) mode = 'pan';
      else if (Math.abs(dy) > Math.abs(dx) * 1.15 || items.length < 2) mode = 'dismiss';
      else mode = 'swipe';
    }
    if (mode === 'pan') {
      const b = bounds(); view.x = rubber(gx + dx, b.x); view.y = rubber(gy + dy, b.y); applyMedia(false);
    } else if (mode === 'dismiss') {
      const k = Math.min(1, Math.abs(dy) / (H() * 0.5));
      dis.x = dx * 0.55; dis.y = dy; dis.k = 1 - k * 0.22;
      setBg(1 - k * 0.85);
      top.style.opacity = barsHidden ? '0' : String(Math.max(0, 1 - k * 2.2));
      applyMedia(false);
    } else if (mode === 'swipe') {
      // RTL carousel: finger to the right brings the NEXT item, finger to the left the previous one
      const blocked = (dx > 0 && cur >= items.length - 1) || (dx < 0 && cur <= 0);
      layout(blocked ? dx * 0.28 : dx, false);
    }
  });
  const end = (e) => {
    if (closed || !ptrs.has(e.pointerId)) return;
    ptrs.delete(e.pointerId);
    try { stage.releasePointerCapture(e.pointerId); } catch {}
    if (mode === 'pinch') {
      if (ptrs.size === 1) { const [p] = [...ptrs.values()]; sx = p.x; sy = p.y; gx = view.x; gy = view.y; samples = []; mode = 'pan'; }
      else if (!ptrs.size) { mode = null; settleZoom(); }
      return;
    }
    if (ptrs.size) return;
    const dx = e.clientX - sx, dy = e.clientY - sy, was = mode, v = velocity();
    mode = null;
    if (was === null) { if (e.type === 'pointerup' && Math.hypot(dx, dy) < TAP_SLOP && performance.now() - st < TAP_MS) tap(e.clientX, e.clientY); return; }
    if (was === 'pan') return settleZoom();
    if (was === 'dismiss') {
      if (Math.abs(dy) > DISMISS_PX || (Math.abs(v.y) > 0.8 && Math.abs(dy) > 30)) close(dy < 0 ? -1 : 1);
      else resetDismiss(true);
      return;
    }
    if (was === 'swipe') {
      const w = W();
      if ((dx > w * 0.2 || (v.x > 0.55 && dx > 24)) && cur < items.length - 1) goTo(cur + 1, true);
      else if ((dx < -w * 0.2 || (v.x < -0.55 && dx < -24)) && cur > 0) goTo(cur - 1, true);
      else layout(0, true);
    }
  };
  stage.addEventListener('pointerup', end);
  stage.addEventListener('pointercancel', end);
  stage.addEventListener('contextmenu', (e) => e.preventDefault());

  // ---------- close ----------
  const onKey = (e) => {
    if (e.key === 'Escape') close(0);
    else if (e.key === 'ArrowLeft') goTo(cur + 1);
    else if (e.key === 'ArrowRight') goTo(cur - 1);
  };
  const onResize = () => { layout(0, false); applyMedia(false); };
  const onHash = () => close(0);
  function close(dir = 0) {
    if (closed) return; closed = true;
    clearTimeout(tapTimer);
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('hashchange', onHash);
    slides.forEach((s) => { if (s.item.type === 'video') { try { s.media.pause(); } catch {} } });
    root.classList.add('mv-closing');
    root.style.transition = 'background-color .2s ease, opacity .2s ease';
    const s = slides.get(cur);
    if (s && dir) {
      s.media.style.transition = 'transform .2s ease-in';
      s.media.style.transform = `translate3d(${dis.x}px,${dir * window.innerHeight * 0.6}px,0) scale(${(view.s * 0.9).toFixed(3)})`;
    } else root.style.opacity = '0';
    setBg(0); top.style.opacity = '0';
    setTimeout(() => {
      [...slides].forEach(([i, sl]) => dropSlide(i, sl));
      root.remove();
      try { opts.onClose?.(); } catch {}
    }, 210);
  }
  root.addEventListener('m17:back', () => close(0));
  document.addEventListener('keydown', onKey);
  window.addEventListener('resize', onResize);
  window.addEventListener('hashchange', onHash);

  document.body.append(root);
  syncSlides(); updateInfo(); layout(0, false); applyMedia(false); playCurrent();
  try { root.focus({ preventScroll: true }); } catch {}
  return { close: () => close(0) };
}

// ---------- chat helpers ----------
// Opens the viewer on message `m`, with every other photo/video of the loaded conversation as swipeable neighbours (oldest first).
export function openMessageMedia(rows, m, nameOf) {
  const list = [...rows];
  if (!list.some((r) => String(r.id) === String(m.id))) list.push(m);
  const media = list.filter((r) => r && r.media_url && !r.deleted_all).sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  const items = media.map((r) => ({
    src: r.media_url, type: r.media_type === 'video' ? 'video' : 'image',
    name: nameOf ? nameOf(r) : '', when: r.created_at ? dayLabel(r.created_at) + ' · ' + hhmm(r.created_at) : '',
  }));
  return openMediaViewer({ items, index: Math.max(0, media.findIndex((r) => String(r.id) === String(m.id))) });
}

// The photo / video tile of a chat message. `meta` (the time element) is drawn on top of the picture when given;
// `onLoad` runs when the picture's real size is known so the chat can keep itself scrolled to the bottom.
export function chatMediaTile(m, { open, meta, onLoad } = {}) {
  const video = m.media_type === 'video';
  const media = video
    ? h('video', { src: m.media_url + '#t=0.1', preload: 'metadata', playsinline: true, tabindex: '-1', 'aria-hidden': 'true' })
    : h('img', { src: m.media_url, alt: 'صورة', draggable: 'false' });
  const tile = h('button', { class: 'chat-media' + (video ? ' is-video' : ''), type: 'button', 'aria-label': video ? 'تشغيل الفيديو' : 'فتح الصورة', onclick: () => open?.() },
    media, video ? h('span', { class: 'chat-media-play', 'aria-hidden': 'true' }, icon('play', 24)) : null, meta || null);
  media.addEventListener('error', () => tile.classList.add('bad'));
  media.addEventListener(video ? 'loadedmetadata' : 'load', () => { try { onLoad?.(); } catch {} }); // the tile grows once the real size is known
  tile.__open = () => open?.();
  return tile;
}
