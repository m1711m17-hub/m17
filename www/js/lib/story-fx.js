import { h, clear } from './dom.js';
import { SUPABASE_URL } from '../config.js';

// Story effects shared by the story editor (live preview + baking into photos) and the story viewer.
// A phone cannot re-encode a video, so for VIDEO stories the editor stores what was chosen (stories.overlay_data)
// and the viewer draws it live on top of the video with exactly this code. Photos are baked into the JPEG instead.

export const FRAME_W = 1080, FRAME_H = 1920;          // a template always lays the story out on a 9:16 canvas
export const MAX_STK = 12;
export const EMOJI_FONT = '"Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif';

// Colour filters (same CSS strings as the camera's colour filters; they work on <img>, <video> and canvas).
export const FILTERS = [
  { id: 'natural', name: 'طبيعي', css: 'none' },
  { id: 'soft', name: 'ناعم', css: 'brightness(1.08) contrast(.92) saturate(1.08)' },
  { id: 'rose', name: 'وردي', css: 'sepia(.18) hue-rotate(-32deg) saturate(1.45) brightness(1.03)' },
  { id: 'vivid', name: 'زاهي', css: 'saturate(1.55) contrast(1.1) brightness(1.02)' },
  { id: 'cool', name: 'بارد', css: 'saturate(1.08) hue-rotate(16deg) brightness(1.03) contrast(1.04)' },
  { id: 'warm', name: 'دافئ', css: 'sepia(.28) saturate(1.3) hue-rotate(-12deg) brightness(1.03)' },
  { id: 'cinematic', name: 'سينمائي', css: 'contrast(1.18) saturate(.82) sepia(.18) brightness(.94) hue-rotate(-6deg)' },
  { id: 'fade', name: 'باهت', css: 'contrast(.88) brightness(1.1) saturate(.78)' },
  { id: 'bw', name: 'أبيض وأسود', css: 'grayscale(1) contrast(1.12)' },
];
export const filterCss = (id) => { const f = FILTERS.find((x) => x.id === id); return f ? f.css : 'none'; };

// Templates (القوالب): the story is laid out on a 9:16 canvas with a background and a framed picture.
// inset = [top, right, bottom, left] as fractions of the canvas; r = corner radius as a fraction of the canvas WIDTH.
export const TEMPLATES = [
  { id: 'none', name: 'بدون' },
  { id: 'polaroid', name: 'بولارويد', bg: ['#f7f3ea'], inset: [0.06, 0.07, 0.2, 0.07], r: 0.006, shadow: true },
  { id: 'card', name: 'بطاقة', bg: ['#0a1226', '#27449a'], angle: 160, inset: [0.09, 0.09, 0.09, 0.09], r: 0.05 },
  { id: 'neon', name: 'نيون', bg: ['#04060d'], inset: [0.08, 0.07, 0.08, 0.07], r: 0.04, border: { w: 0.008, c: '#27d8ff', glow: true } },
  { id: 'sunset', name: 'غروب', bg: ['#ffa24a', '#ff4f8b', '#7b3fe4'], angle: 160, inset: [0.09, 0.09, 0.09, 0.09], r: 0.06, border: { w: 0.012, c: '#ffffff' } },
  { id: 'cinema', name: 'سينما', bg: ['#000000'], inset: [0.355, 0, 0.355, 0], r: 0 },
  // blurred copy of the photo as the background (needs a second copy of the picture, so photos only)
  { id: 'blur', name: 'ضبابي', blur: true, fit: 'contain', inset: [0, 0, 0, 0], r: 0, photoOnly: true },
];
export const tplById = (id) => TEMPLATES.find((t) => t.id === id) || TEMPLATES[0];
export const tplBg = (t) => (!t || !t.bg ? '' : t.bg.length === 1 ? t.bg[0] : 'linear-gradient(' + (t.angle == null ? 180 : t.angle) + 'deg,' + t.bg.join(',') + ')');
const pct = (f) => +(f * 100).toFixed(3) + '%';
const blurCss = (css, w) => (css && css !== 'none' ? css + ' ' : '') + 'blur(' + Math.max(2, Math.round(w * 0.03)) + 'px) brightness(.55) saturate(1.2)';

// ---------- what the viewer is allowed to draw (never trust a row blindly) ----------
const num = (v, lo, hi) => (typeof v === 'number' && isFinite(v) ? Math.min(hi, Math.max(lo, v)) : null);
const OK_URL = SUPABASE_URL + '/storage/v1/object/public/';
export function cleanOverlay(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const filter = FILTERS.some((f) => f.id === raw.filter) ? raw.filter : 'natural';
  const t = TEMPLATES.find((x) => x.id === raw.tpl);
  const stk = [];
  if (Array.isArray(raw.stk)) {
    for (const s of raw.stk.slice(0, MAX_STK)) {
      if (!s || typeof s !== 'object') continue;
      const x = num(s.x, 0, 1), y = num(s.y, 0, 1), z = num(s.s, 0.05, 1);
      if (x == null || y == null || z == null) continue;
      if (typeof s.e === 'string' && s.e && [...s.e].length <= 8) stk.push({ e: s.e, x, y, s: z });
      else if (typeof s.u === 'string' && s.u.length < 400 && s.u.indexOf(OK_URL) === 0) stk.push({ u: s.u, x, y, s: z });
    }
  }
  return { filter, tpl: t && !t.photoOnly ? t.id : 'none', stk };
}
export const hasFx = (o) => !!o && (o.filter !== 'natural' || o.tpl !== 'none' || o.stk.length > 0);

// ---------- live frame: [blurred background] + [picture holder] + [sticker layer] ----------
export function createFxBox(media, { stickerLayer = true } = {}) {
  const bgClip = h('div', { class: 'fx-bgclip' });
  const holder = h('div', { class: 'fx-media' }, media);
  const stks = stickerLayer ? h('div', { class: 'fx-stks' }) : null;
  const box = h('div', { class: 'fx-mbox' }, bgClip, holder, stks);
  let blurImg = null, css = 'none', lastW = 0;
  const api = {
    box, holder, media, stks,
    setFilter(c) { css = c || 'none'; media.style.filter = css === 'none' ? '' : css; if (blurImg) blurImg.style.filter = blurCss(css, lastW || 300); },
    setBlur(on, src) {
      if (on && !blurImg) { blurImg = h('img', { class: 'fx-blur', src, alt: '', draggable: false }); bgClip.append(blurImg); blurImg.style.filter = blurCss(css, lastW || 300); }
      else if (!on && blurImg) { blurImg.remove(); blurImg = null; }
    },
    // Sizes the box inside an area of aw×ah px and lays the picture out for the template. Returns the box width in px (0 = not measurable yet).
    layout(aw, ah, nw, nh, tpl) {
      const framed = !!tpl && tpl.id !== 'none';
      let w, hh;
      if (framed) { const k = Math.min(aw / FRAME_W, ah / FRAME_H); w = Math.round(FRAME_W * k); hh = Math.round(FRAME_H * k); }
      else { if (!aw || !ah || !nw || !nh) return 0; const k = Math.min(aw / nw, ah / nh); w = Math.round(nw * k); hh = Math.round(nh * k); }
      if (!w || !hh) return 0;
      lastW = w;
      box.style.width = w + 'px'; box.style.height = hh + 'px';
      box.style.background = framed ? tplBg(tpl) : '';
      box.classList.toggle('has-tpl', framed);
      const i = framed ? tpl.inset : [0, 0, 0, 0];
      holder.style.top = pct(i[0]); holder.style.right = pct(i[1]); holder.style.bottom = pct(i[2]); holder.style.left = pct(i[3]);
      const rad = framed ? Math.round(tpl.r * w * 10) / 10 : 0;
      const bw = framed && tpl.border ? Math.max(1, Math.round(tpl.border.w * w)) : 0;
      holder.style.borderRadius = rad ? rad + 'px' : '';
      holder.style.border = bw ? bw + 'px solid ' + tpl.border.c : '';
      holder.style.boxShadow = framed && tpl.shadow ? '0 ' + Math.round(w * 0.012) + 'px ' + Math.round(w * 0.04) + 'px rgba(0,0,0,.28)'
        : framed && tpl.border && tpl.border.glow ? '0 0 ' + Math.round(w * 0.035) + 'px ' + tpl.border.c : '';
      media.style.objectFit = framed ? (tpl.fit || 'cover') : 'fill';
      if (blurImg) blurImg.style.filter = blurCss(css, w);
      return w;
    },
  };
  return api;
}

// Draws the stickers (viewer): coordinates are fractions of the box, size is a fraction of the box width.
export function paintFxStickers(layer, list, w) {
  if (!layer) return;
  clear(layer);
  for (const s of list) {
    const pos = { left: pct(s.x), top: pct(s.y) };
    if (s.u) layer.append(h('img', { class: 'fx-stk fx-stk-img', src: s.u, alt: '', draggable: false, style: { ...pos, width: Math.round(s.s * w) + 'px', height: Math.round(s.s * w) + 'px' } }));
    else layer.append(h('span', { class: 'fx-stk', style: { ...pos, fontSize: Math.round(s.s * w) + 'px' } }, s.e));
  }
}

// Viewer: dress a <video> with what the author chose. Returns { destroy }.
export function mountFx(stage, media, o) {
  const fx = createFxBox(media);
  const tpl = tplById(o.tpl);
  stage.append(fx.box);
  fx.setFilter(filterCss(o.filter));
  const fit = () => { const w = fx.layout(stage.clientWidth, stage.clientHeight, media.videoWidth, media.videoHeight, tpl); if (w) paintFxStickers(fx.stks, o.stk, w); };
  media.addEventListener('loadedmetadata', fit);
  window.addEventListener('resize', fit);
  fit(); requestAnimationFrame(fit); setTimeout(fit, 80);
  return { destroy() { window.removeEventListener('resize', fit); media.removeEventListener('loadedmetadata', fit); } };
}

// ---------- baking a photo (editor): same layout as the live frame, drawn on a canvas ----------
function roundRect(g, x, y, w, hh, r) {
  r = Math.max(0, Math.min(r, w / 2, hh / 2));
  g.beginPath(); g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + hh, r); g.arcTo(x + w, y + hh, x, y + hh, r); g.arcTo(x, y + hh, x, y, r); g.arcTo(x, y, x + w, y, r);
  g.closePath();
}
const natOf = (img) => [img.naturalWidth || img.videoWidth || img.width, img.naturalHeight || img.videoHeight || img.height];
function drawFit(g, img, x, y, w, hh, mode, extra = 1) {
  const [iw, ih] = natOf(img);
  const k = (mode === 'contain' ? Math.min(w / iw, hh / ih) : Math.max(w / iw, hh / ih)) * extra;
  const dw = iw * k, dh = ih * k;
  g.drawImage(img, x + (w - dw) / 2, y + (hh - dh) / 2, dw, dh);
}
// CSS-style gradient line for an angle (0deg = to top, clockwise).
function gradLine(W, H, deg) {
  const a = (deg * Math.PI) / 180, sx = Math.sin(a), sy = -Math.cos(a), len = Math.abs(W * sx) + Math.abs(H * sy);
  return [W / 2 - (sx * len) / 2, H / 2 - (sy * len) / 2, W / 2 + (sx * len) / 2, H / 2 + (sy * len) / 2];
}
// Paints the whole W×H canvas: background, framed picture (with the colour filter), border / glow.
export function drawFramed(g, W, H, tpl, img, css) {
  const filt = css && css !== 'none' ? css : '';
  if (tpl.blur) {
    g.save(); g.filter = blurCss(css, W); drawFit(g, img, 0, 0, W, H, 'cover', 1.2); g.restore();
  } else {
    if (tpl.bg.length === 1) g.fillStyle = tpl.bg[0];
    else { const [x0, y0, x1, y1] = gradLine(W, H, tpl.angle == null ? 180 : tpl.angle); const gr = g.createLinearGradient(x0, y0, x1, y1); tpl.bg.forEach((c, i) => gr.addColorStop(i / (tpl.bg.length - 1), c)); g.fillStyle = gr; }
    g.fillRect(0, 0, W, H);
  }
  const [t, r, b, l] = tpl.inset;
  const x = l * W, y = t * H, w = W - (l + r) * W, hh = H - (t + b) * H;
  const rad = tpl.r * W, bw = tpl.border ? Math.max(1, Math.round(tpl.border.w * W)) : 0;
  if (!tpl.blur) {
    g.save();
    if (tpl.shadow) { g.shadowColor = 'rgba(0,0,0,.28)'; g.shadowBlur = W * 0.04; g.shadowOffsetY = W * 0.012; }
    if (tpl.border && tpl.border.glow) { g.shadowColor = tpl.border.c; g.shadowBlur = W * 0.035; }
    roundRect(g, x, y, w, hh, rad); g.fillStyle = bw ? tpl.border.c : '#000'; g.fill();
    g.restore();
  }
  g.save();
  roundRect(g, x + bw, y + bw, w - 2 * bw, hh - 2 * bw, Math.max(0, rad - bw)); g.clip();
  if (filt) g.filter = filt;
  drawFit(g, img, x + bw, y + bw, w - 2 * bw, hh - 2 * bw, tpl.fit || 'cover');
  g.restore();
}
