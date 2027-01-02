// NEXORA recorder — شاشة التصوير بأسلوب تيك توك، مطابقة لتصميم المستخدم:
// أعلى: «إضافة صوت» + إعدادات ⚙ + (قلب الكاميرا / الفلاش / المؤقت)، أسفل: أوضاع (نص/صورة/15ث/60ث/3د) +
// معرض + مؤثرات الوجه + زر التسجيل + تجميل الوجه + الفلاتر، وشريط LIVE / الكاميرا.
// مؤثرات الوجه والتجميل تعمل عبر MediaPipe Face Landmarker (محلي)؛ عند تعذّر المحرك تبقى الكاميرا والفلاتر الأساسية متاحة.
import { h, icon, avatar, toast, sheet } from '../lib/dom.js';
import { state } from '../api.js';
import { galleryPlugin } from '../lib/gallery.js';
import { pickFromGallery } from './gallery.js';
import { requestCameraAccess } from './camera.js';
import { pending } from './quickcompose.js';
import { openPublish } from './publish.js';
import { openSoundPicker, openSoundTrim } from '../lib/sound-picker.js';
import { soundLine, soundCleanTitle, soundPreview } from '../lib/sound-lib.js';
import { EFFECTS, LandmarkSmoother, buildFrame, drawEffect, drawBeauty, drawGlobalBeauty, hasBeauty, renderPreview } from '../lib/face-fx.js';

// Resolve recorder assets safely in both browser and Capacitor WebView contexts.
const RECORDER_ASSET_BASE = (() => {
  try { return new URL('./', import.meta.url); }
  catch { return new URL('js/pages/recorder.js', document.baseURI); }
})();
const recorderAsset = (path) => new URL(path, RECORDER_ASSET_BASE).href;

// فلاتر الألوان (تصنيفات مثل تيك توك): البورتريه / المناظر / الأجواء
const FILTER_CATS = [['all', 'الكل'], ['portrait', 'البورتريه'], ['landscape', 'المناظر'], ['vibe', 'الأجواء']];
const FILTERS = [
  { id: 'natural', name: 'طبيعي', cat: 'portrait', css: 'none', vig: 0 },
  { id: 'soft', name: 'ناعم', cat: 'portrait', css: 'brightness(1.08) contrast(.92) saturate(1.08)', vig: 0 },
  { id: 'clean', name: 'نقي', cat: 'portrait', css: 'brightness(1.055) contrast(.97) saturate(1.12)', vig: 0 },
  { id: 'porcelain', name: 'صفاء', cat: 'portrait', css: 'brightness(1.075) contrast(.94) saturate(1.04)', vig: 0 },
  { id: 'rose', name: 'وردي', cat: 'portrait', css: 'sepia(.18) hue-rotate(-32deg) saturate(1.45) brightness(1.03)', vig: 0.12 },
  { id: 'cream', name: 'كريمي', cat: 'portrait', css: 'sepia(.14) brightness(1.07) saturate(1.08) contrast(.95)', vig: 0 },
  { id: 'peach', name: 'خوخي', cat: 'portrait', css: 'sepia(.2) saturate(1.22) hue-rotate(-14deg) brightness(1.05) contrast(.96)', vig: 0.05 },
  { id: 'fresh', name: 'منعش', cat: 'landscape', css: 'saturate(1.32) brightness(1.06) contrast(1.04) hue-rotate(-4deg)', vig: 0 },
  { id: 'vivid', name: 'زاهي', cat: 'landscape', css: 'saturate(1.55) contrast(1.1) brightness(1.02)', vig: 0 },
  { id: 'cool', name: 'بارد', cat: 'landscape', css: 'saturate(1.08) hue-rotate(16deg) brightness(1.03) contrast(1.04)', vig: 0.1 },
  { id: 'warm', name: 'دافئ', cat: 'landscape', css: 'sepia(.28) saturate(1.3) hue-rotate(-12deg) brightness(1.03)', vig: 0.15 },
  { id: 'sunset', name: 'غروب', cat: 'landscape', css: 'sepia(.22) saturate(1.32) hue-rotate(-18deg) brightness(1.04)', vig: 0.08 },
  { id: 'gold', name: 'ذهبي', cat: 'landscape', css: 'sepia(.32) saturate(1.28) hue-rotate(-8deg) brightness(1.08) contrast(1.04)', vig: 0.08 },
  { id: 'cinematic', name: 'سينمائي', cat: 'vibe', css: 'contrast(1.18) saturate(.82) sepia(.18) brightness(.94) hue-rotate(-6deg)', vig: 0.55 },
  { id: 'film', name: 'فيلم', cat: 'vibe', css: 'contrast(1.12) saturate(.88) sepia(.12) brightness(1.01)', vig: 0.18 },
  { id: 'fade', name: 'باهت', cat: 'vibe', css: 'contrast(.88) brightness(1.1) saturate(.78)', vig: 0.1 },
  { id: 'night', name: 'ليلي', cat: 'vibe', css: 'brightness(.9) contrast(1.22) hue-rotate(190deg) saturate(1.25)', vig: 0.45 },
  { id: 'red', name: 'أحمر', cat: 'vibe', css: 'sepia(.28) saturate(1.75) hue-rotate(320deg) contrast(1.08) brightness(1.02)', vig: 0.12 },
  { id: 'bw', name: 'أبيض وأسود', cat: 'vibe', css: 'grayscale(1) contrast(1.12)', vig: 0.3 },
];
// أوضاع التصوير بترتيب العرض من اليسار لليمين كما في التصميم: نص | صورة | 15ث | 60ث | 3د
const MODES = [
  { id: 'text', label: 'نص' }, { id: 'photo', label: 'صورة' },
  { id: 'v15', label: '15 ث', ms: 15000 }, { id: 'v60', label: '60 ث', ms: 60000 }, { id: 'v3m', label: '3 د', ms: 180000 },
];
const QUICK_FX = ['none', 'sunglasses', 'cat'];   // الدوائر الثلاث بجانب «الفلاتر»
const TIMERS = [0, 3, 10];
const SPEEDS = [['بطيء', 14], ['متوسط', 28], ['سريع', 55]]; // بكسل بالثانية
const BEAUTY_OPTS = [['smooth', 'تنعيم'], ['bright', 'تفتيح'], ['blush', 'أحمر الخدود'], ['lips', 'أحمر الشفاه']];
const BEAUTY_PRESETS = [['إيقاف', { smooth: 0, bright: 0, blush: 0, lips: 0 }], ['طبيعي', { smooth: 0.35, bright: 0.18, blush: 0.15, lips: 0 }], ['ناعم', { smooth: 0.6, bright: 0.3, blush: 0.25, lips: 0.2 }], ['لامع', { smooth: 0.5, bright: 0.4, blush: 0.35, lips: 0.45 }]];
const BEAUTY_KEY = 'nx.cam.beauty';
const MAX_AUDIO = 10 * 1024 * 1024;
const OUT_W = 720, OUT_H = 1280;
const fmt = (ms) => { const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const NS = 'http://www.w3.org/2000/svg';
const ico = (paths, size = 28, sw = 1.8) => {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', sw); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.innerHTML = paths; return s;
};
const P = {
  flip: '<path d="M4.4 10.4A7.8 7.8 0 0 1 18.3 7.2"/><path d="M19.6 13.6A7.8 7.8 0 0 1 5.7 16.8"/><path d="M18.8 3.3v4.3h-4.3"/><path d="M5.2 20.7v-4.3h4.3"/><circle cx="12" cy="12" r="2.4"/>',
  bolt: '<path d="M13.4 2.6 5.2 13.5h6.1l-1.3 7.9 8.8-11.3h-6.3z"/>',
  timer: '<circle cx="12" cy="13.6" r="7.7"/><path d="M12 9.3v4.6l2.8 1.7M9.8 2.9h4.4M12 2.9v3M18.5 6.5l1.3-1.3"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
  fxface: '<circle cx="10.8" cy="13.4" r="7.5"/><path d="M7.5 14.8c1.2 1.6 4.8 1.6 6.1 0M8.4 11.4h.01M13.2 11.4h.01"/><path d="M19.7 2.4v5.2M17.1 5h5.2"/>',
  beauty: '<path d="M6.3 11.4c0-3.8 2.6-6.6 5.9-6.6s5.9 2.8 5.9 6.6c0 4.4-2.6 7.9-5.9 7.9s-5.9-3.5-5.9-7.9z"/><path d="M6.6 10.6c3.6.2 6.5-1.4 8.2-3.8.9 1.8 1.9 2.8 3.2 3.4"/><path d="M10 13.8h.01M14.4 13.8h.01M10.4 16.2c.9.8 2.7.8 3.6 0"/><path d="M20 2.6v4.8M17.6 5h4.8"/>',
  gallery: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="m4.5 16 4.2-4.2 3.3 3.3 2.2-2.2 5.3 5.3"/>',
  tele: '<rect x="4" y="4" width="16" height="16" rx="3.2"/><path d="M8 9h8M8 13h5.5M8 17h3"/>',
  grid: '<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M9.3 4v16M14.7 4v16M4 9.3h16M4 14.7h16"/>',
  chevron: '<path d="m6 9 6 6 6-6"/>',
};
const FILTER_ICON = '<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="8.6" cy="14.4" r="5.4" fill="#ff5b9e" fill-opacity=".92"/><circle cx="15.4" cy="14.4" r="5.4" fill="#35a5ff" fill-opacity=".92"/><circle cx="12" cy="8.6" r="5.4" fill="#ffd23f" fill-opacity=".92"/></svg>';

const loadBeauty = () => {
  try { const o = JSON.parse(localStorage.getItem(BEAUTY_KEY) || 'null'); if (o) return { smooth: +o.smooth || 0, bright: +o.bright || 0, blush: +o.blush || 0, lips: +o.lips || 0 }; } catch { /* */ }
  return { smooth: 0, bright: 0, blush: 0, lips: 0 };
};
const saveBeauty = (b) => { try { localStorage.setItem(BEAUTY_KEY, JSON.stringify(b)); } catch { /* */ } };

/**
 * يفتح شاشة التصوير. onLive: العودة لشاشة البث؛ onClose: عند الإغلاق. يرجع دالة close().
 * sound: صوت من مكتبة الأصوات يبدأ به التسجيل (زر «استخدم الصوت» في صفحة الصوت)؛ onPublished: بعد نجاح النشر.
 */
export function openRecorder({ onLive, onClose, sound = null, onPublished } = {}) {
  let hasTorch = false, stream = null, raf = 0, closed = false, facing = 'user', fi = 0, torch = false, timerIdx = 0;
  let mode = 'v15', rec = null, chunks = [], recState = 'idle', activeMs = 0, tickAt = 0, tickT = 0, discard = false, countT = null;
  let result = null, resultMeta = { durationMs: 0, fromGallery: false }, publishClose = null, resultUrl = null, music = null, script = '', speedIdx = 1, teleRaf = 0, thumbT = 0;
  let audioCtx = null;
  let fxId = 'none', beauty = loadBeauty(), filterAmt = 1, panel = null, showGrid = false, catId = 'all', beautyKey = 'smooth', nameT = 0;
  // محرك الوجه
  const engine = { state: 'idle', lm: null, promise: null, error: '' };
  const smoother = new LandmarkSmoother(), Pbuf = new Float32Array(478 * 2);
  let faceF = null, presence = 0, lastSeen = 0, lastDetect = 0, lastVT = -1, lastFrameT = performance.now(), lastThumbPaint = 0;
  const faceImg = new Image(); faceImg.decoding = 'async'; faceImg.src = recorderAsset('../../assets/cam-face.webp');

  // ---------- DOM ----------
  const video = h('video', { playsinline: true, autoplay: true, muted: true, style: { display: 'none' } }); video.muted = true; video.volume = 0;
  const canvas = h('canvas', { class: 'rc-canvas', width: OUT_W, height: OUT_H });
  const ctx = canvas.getContext('2d');
  const msg = h('div', { class: 'rc-msg', hidden: true });
  const count = h('div', { class: 'rc-count', hidden: true });
  const gridEl = h('div', { class: 'rc-grid', hidden: true }, h('i'), h('i'), h('i'), h('i'));
  const hint = h('div', { class: 'rc-hint', hidden: true }, 'وجّه الكاميرا نحو وجهك');
  const fxName = h('div', { class: 'rc-fxname', hidden: true });
  const teleText = h('div', { class: 'rc-tele-t' });
  const tele = h('div', { class: 'rc-tele', hidden: true }, h('button', { class: 'rc-tele-x', type: 'button', 'aria-label': 'إخفاء الملقّن', onclick: () => { tele.hidden = true; stopTele(); paintTools(); } }, icon('close', 16)), teleText);

  const soundTitle = h('span', null, 'إضافة صوت');
  const soundX = h('button', { class: 'rc-sound-x', type: 'button', 'aria-label': 'إزالة الصوت', hidden: true, onclick: (e) => { e.stopPropagation(); clearMusic(); } }, icon('close', 15));
  const soundPill = h('button', { class: 'rc-sound', type: 'button', onclick: () => openSound() }, soundX, soundTitle, icon('music', 18));
  const gearBtn = h('button', { class: 'rc-gear', type: 'button', 'aria-label': 'إعدادات الكاميرا', onclick: () => openSettings() }, ico(P.gear, 30, 1.7));

  const flipBtn = h('button', { class: 'rc-tool', type: 'button', 'aria-label': 'تبديل الكاميرا', onclick: () => flip() }, ico(P.flip, 34, 1.6));
  // الفلاش: كشّاف حقيقي إن دعمته الكاميرا (غالباً الخلفية)، وإلا إضاءة الشاشة (للكاميرا الأمامية) — بدون تسجيلها داخل الفيديو
  const screenLight = h('div', { class: 'rc-light', hidden: true });
  const flashBtn = h('button', { class: 'rc-tool', type: 'button', 'aria-label': 'الفلاش', onclick: async () => {
    torch = !torch; flashBtn.classList.toggle('on', torch);
    const tr = stream?.getVideoTracks()[0];
    if (hasTorch && tr) { try { await tr.applyConstraints({ advanced: [{ torch }] }); screenLight.hidden = true; return; } catch { /* نكمل بإضاءة الشاشة */ } }
    screenLight.hidden = !torch;
  } }, ico(P.bolt, 34, 1.6));
  const timerLabel = h('span', null, 'المؤقت');
  const timerBtn = h('button', { class: 'rc-timer', type: 'button', 'aria-label': 'المؤقت', onclick: () => { timerIdx = (timerIdx + 1) % TIMERS.length; paintTools(); toast(TIMERS[timerIdx] ? `سيبدأ التسجيل بعد ${TIMERS[timerIdx]} ثوانٍ` : 'المؤقت متوقف'); } }, ico(P.timer, 30, 1.7), timerLabel);
  const rail = h('div', { class: 'rc-rail' }, flipBtn, flashBtn, timerBtn);

  // أوضاع التصوير: شريط أفقي، الوضع المختار في المنتصف
  const modeEls = MODES.map((m) => h('button', { class: 'rc-mode', type: 'button', 'data-m': m.id, onclick: () => setMode(m.id) }, m.label));
  const modeTrack = h('div', { class: 'rc-mode-track' }, ...modeEls);
  const modes = h('div', { class: 'rc-modes' }, modeTrack);

  const galImg = h('img', { alt: '', draggable: 'false' });
  const galBtn = h('button', { class: 'rc-gal', type: 'button', 'aria-label': 'فتح الاستديو', onclick: () => openGallery() }, galImg, h('span', null, ico(P.gallery, 24)));
  const tEffects = h('button', { class: 'rc-capture-tool rc-capture-effects', type: 'button', 'aria-label': 'مؤثرات الوجه', onclick: () => openPanel('effects') }, h('span', { class: 'rc-capture-icon' }, ico(P.fxface, 30, 1.7)), h('span', { class: 'rc-capture-label' }, 'مؤثرات الوجه'));
  const ring = h('button', { class: 'rc-ring', type: 'button', 'aria-label': 'تسجيل', onclick: () => onRing() }, h('i'));
  const tBeauty = h('button', { class: 'rc-capture-tool rc-capture-beauty', type: 'button', 'aria-label': 'تجميل الوجه', onclick: () => openPanel('beauty') }, h('span', { class: 'rc-capture-icon' }, ico(P.beauty, 30, 1.7)), h('span', { class: 'rc-capture-label' }, 'تجميل الوجه'));
  // ثلاث دوائر معاينة (طبيعي / نظارة / أذنا قطة) + زر «الفلاتر» — نفس صور التصميم المرجعي
  const quickBtns = QUICK_FX.map((id, i) => h('button', { class: 'rc-qfx', type: 'button', 'data-fx': id, 'aria-label': EFFECTS.find((e) => e.id === id)?.name || id, onclick: () => setEffect(fxId === id ? 'none' : id) },
    h('img', { alt: '', draggable: 'false', decoding: 'async', src: recorderAsset(`../../assets/cam-q${i + 1}.webp`) })));
  const filterPill = h('button', { class: 'rc-filter-pill', type: 'button', 'aria-label': 'الفلاتر', onclick: () => openPanel('filters') }, h('span', { class: 'rc-filter-ico', html: FILTER_ICON }), h('span', null, 'الفلاتر'));
  const qstack = h('div', { class: 'rc-qstack' }, ...quickBtns);
  const main = h('div', { class: 'rc-main' }, galBtn, tEffects, ring, tBeauty, qstack, filterPill);

  const camTab = h('button', { class: 'on', type: 'button', 'aria-current': 'page' }, h('span', null, 'الكاميرا'));
  const liveTab = h('button', { type: 'button', onclick: () => { if (recState !== 'idle') abortRec(); close(); onLive?.(); } }, h('span', null, 'LIVE'));
  const strip = h('div', { class: 'rc-tabbar' }, h('div', { class: 'rc-neon' }), liveTab, camTab);
  const fileIn = h('input', { type: 'file', accept: 'image/*,video/*', style: { display: 'none' } });
  const audioIn = h('input', { type: 'file', accept: 'audio/*', style: { display: 'none' } });

  // حالة التسجيل
  const stopBtn = h('button', { class: 'rc-stop', type: 'button', 'aria-label': 'إنهاء التسجيل', onclick: () => finishRec() }, h('i'));
  const pauseBtn = h('button', { class: 'rc-pause', type: 'button', 'aria-label': 'إيقاف مؤقت', onclick: () => togglePause() }, icon('pause', 22));
  const timerTxt = h('span', { class: 'rc-time' }, '00:00');
  const recTop = h('div', { class: 'rc-rec-top', hidden: true }, stopBtn, pauseBtn, h('span', { class: 'rc-grow' }), timerTxt, h('i', { class: 'rc-recdot' }));
  const bar = h('div', { class: 'rc-progress', hidden: true }, h('i'));

  // لوحة سفلية (مؤثرات / تجميل / فلاتر)
  const panelBody = h('div', { class: 'rc-panel-body' });
  const panelTitle = h('b', { class: 'rc-panel-title' });
  const panelStatus = h('button', { class: 'rc-panel-status', type: 'button', hidden: true, onclick: () => { if (engine.state === 'failed') ensureEngine(); } });
  const panelEl = h('div', { class: 'rc-panel', hidden: true, role: 'dialog' },
    h('div', { class: 'rc-panel-head' }, panelTitle, h('button', { class: 'rc-panel-x', type: 'button', 'aria-label': 'إغلاق اللوحة', onclick: () => closePanel() }, ico(P.chevron, 22, 2.2))),
    panelStatus, panelBody);

  const gest = h('div', { class: 'rc-gest' });
  const live = h('div', { class: 'rc-live' },
    gest,
    h('div', { class: 'rc-top' }, soundPill), gearBtn, rail, recTop, hint, fxName,
    h('div', { class: 'rc-bottom' }, modes, main, strip),
    panelEl);

  // شاشة النتيجة
  const pvMedia = h('div', { class: 'rc-pv-media' });
  const pv = h('div', { class: 'rc-pv', hidden: true },
    pvMedia,
    h('button', { class: 'rc-top-btn rc-pv-back', type: 'button', 'aria-label': 'رجوع', onclick: () => retake() }, icon('close', 26)),
    h('div', { class: 'rc-pv-bar' },
      h('button', { class: 'rc-pv-story', type: 'button', onclick: () => next(true) }, 'قصتك', h('span', { class: 'rc-pv-av' }, avatar(state.me, 30))),
      h('button', { class: 'rc-pv-next', type: 'button', onclick: () => next(false) }, 'التالي')));

  const el = h('div', { class: 'rc-screen', role: 'dialog', 'aria-label': 'تصوير' }, canvas, video, screenLight, gridEl, msg, tele, count, bar, live, pv, fileIn, audioIn);
  document.body.append(el);

  // ---------- helpers ----------
  const maxMs = () => MODES.find((m) => m.id === mode)?.ms || 0;
  const isVideo = () => mode.startsWith('v');
  const beautyOn = () => hasBeauty(beauty);
  const needFace = () => fxId !== 'none' || beautyOn();

  function paintTools() {
    timerBtn.classList.toggle('on', TIMERS[timerIdx] > 0);
    timerLabel.textContent = TIMERS[timerIdx] ? `${TIMERS[timerIdx]} ث` : 'المؤقت';
    tBeauty.classList.toggle('on', beautyOn());
    tEffects.classList.toggle('on', fxId !== 'none');
    modeEls.forEach((b2) => b2.classList.toggle('on', b2.dataset.m === mode));
    centerMode();
    soundPill.classList.toggle('off', !isVideo());
    quickBtns.forEach((b) => b.classList.toggle('on', b.dataset.fx !== 'none' && b.dataset.fx === fxId));
    filterPill.classList.toggle('on', fi !== 0);
    gridEl.hidden = !showGrid;
  }
  function centerMode() {
    const i = MODES.findIndex((m) => m.id === mode), sel = modeEls[i]; if (!sel) return;
    const w = modes.clientWidth || el.clientWidth || 390;
    modeTrack.style.transform = `translateX(${Math.round(w / 2 - (sel.offsetLeft + sel.offsetWidth / 2))}px)`;
  }
  function setRecUi(on) { live.classList.toggle('recording', on); recTop.hidden = !on; bar.hidden = !on; }
  function flip() {
    if (recState !== 'idle' || countT) return;
    facing = facing === 'user' ? 'environment' : 'user'; smoother.reset(); faceF = null; presence = 0; start();
  }
  function setMode(m) {
    if (recState !== 'idle' || countT) return;
    if (m === 'text') { close(); location.hash = '#/story-create?kind=text'; return; }
    mode = m; paintTools();
    ring.classList.toggle('photo', m === 'photo');
  }
  function flashName(text) {
    fxName.textContent = text; fxName.hidden = false; fxName.classList.remove('show'); void fxName.offsetWidth; fxName.classList.add('show');
    clearTimeout(nameT); nameT = setTimeout(() => { fxName.hidden = true; }, 1200);
  }

  // ---------- camera ----------
  async function start() {
    stopStream(); msg.hidden = true;
    try {
      await requestCameraAccess();
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('الكاميرا غير مدعومة في إصدار WebView الحالي.');
      const vid = { facingMode: { ideal: facing }, width: { ideal: 720 }, height: { ideal: 1280 }, frameRate: { ideal: 30, max: 30 } };
      try { stream = await navigator.mediaDevices.getUserMedia({ video: vid, audio: { echoCancellation: true, noiseSuppression: true } }); }
      catch (audioError) {
        // A denied microphone must not block photo capture or silent video recording.
        try {
          stream = await navigator.mediaDevices.getUserMedia({ video: vid, audio: false });
          toast('إذن الميكروفون غير متاح: سيُسجَّل الفيديو بدون صوت', 'err');
        } catch (cameraError) {
          throw cameraError || audioError;
        }
      }
    } catch (e) {
      msg.hidden = false;
      msg.textContent = e?.name === 'NotAllowedError' || e?.message?.includes('صلاحية') ? 'لم تُمنح صلاحية الكاميرا. فعّلها من إعدادات التطبيق ثم أعد المحاولة.' : (e?.message || 'تعذّر فتح الكاميرا');
      return;
    }
    if (closed) { stopStream(); return; }
    video.srcObject = stream; try { await video.play(); } catch { /* يبدأ تلقائياً */ }
    const tr = stream.getVideoTracks()[0]; const caps = tr?.getCapabilities ? tr.getCapabilities() : {};
    // Some Android WebViews retain a digital zoom level on the camera track.
    // Reset it to the camera's minimum supported zoom (normally 1x) on every open/flip.
    if (tr?.applyConstraints && caps.zoom) {
      const minZoom = Number.isFinite(caps.zoom.min) ? caps.zoom.min : 1;
      try { await tr.applyConstraints({ advanced: [{ zoom: minZoom }] }); } catch { /* device does not expose controllable zoom */ }
    }
    hasTorch = !!caps.torch; torch = false; flashBtn.classList.remove('on'); screenLight.hidden = true;
    const used = tr?.getSettings?.().facingMode; if (used) facing = used === 'user' ? 'user' : 'environment';
    lastVT = -1; paintTools(); cancelAnimationFrame(raf); lastFrameT = performance.now(); draw();
  }
  function stopStream() { cancelAnimationFrame(raf); try { stream?.getTracks().forEach((t) => t.stop()); } catch { /* */ } stream = null; }

  function srcRect() {
    const vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return null;
    // Preserve the complete sensor frame; center-cropping made both cameras look zoomed.
    const scale = Math.min(OUT_W / vw, OUT_H / vh);
    const dw = Math.round(vw * scale), dh = Math.round(vh * scale);
    return {
      sx: 0, sy: 0, sw: vw, sh: vh,
      cw: OUT_W, ch: OUT_H,
      dx: Math.round((OUT_W - dw) / 2),
      dy: Math.round((OUT_H - dh) / 2),
      dw, dh
    };
  }

  // ---------- face engine ----------
  async function ensureEngine() {
    if (engine.state === 'ready') return true;
    if (engine.promise) return engine.promise;
    engine.state = 'loading'; paintPanelStatus();
    engine.promise = (async () => {
      let runtimeFailure = '';
      const captureRuntimeFailure = (event) => {
        const detail = event?.error || event?.reason;
        const message = detail?.message || event?.message;
        const source = event?.filename || event?.target?.src || event?.target?.href || '';
        const line = event?.lineno ? ':' + event.lineno + (event?.colno ? ':' + event.colno : '') : '';
        runtimeFailure = [message, source ? source + line : '', !message && !source ? event?.type : ''].filter(Boolean).join(' | ').slice(0, 220);
      };
      window.addEventListener('error', captureRuntimeFailure, true);
      window.addEventListener('unhandledrejection', captureRuntimeFailure, true);
      try {
        const mp = await import('../vendor/face-landmarker.bundle.mjs');
        const wasmPath = recorderAsset('../../mediapipe/wasm').replace(/\/$/, '');
        const modelPath = recorderAsset('../../models/face_landmarker.task');
        const fileset = await mp.FilesetResolver.forVisionTasks(wasmPath);
        const options = { runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: false };
        try {
          engine.lm = await mp.FaceLandmarker.createFromOptions(fileset, { ...options, baseOptions: { modelAssetPath: modelPath, delegate: 'GPU' } });
        } catch (gpuError) {
          console.warn('[NEXORA face effects] GPU unavailable; trying CPU', gpuError);
          engine.lm = await mp.FaceLandmarker.createFromOptions(fileset, { ...options, baseOptions: { modelAssetPath: modelPath, delegate: 'CPU' } });
        }
        if (closed) { try { engine.lm?.close?.(); } catch { /* */ } engine.lm = null; return false; }
        engine.state = 'ready'; engine.error = ''; return true;
      } catch (err) {
        const detail = err?.error || err?.reason || err;
        const message = detail?.message || err?.message || runtimeFailure || (err?.type ? 'حدث ' + err.type : 'سبب غير معروف');
        console.error('[NEXORA face effects] initialization failed', { error: err, detail, runtimeFailure });
        engine.lm = null; engine.state = 'failed';
        engine.error = String(message).slice(0, 220);
        if (!closed) toast('تعذّر تشغيل محرك الوجه محلياً: ' + engine.error, 'err');
        return false;
      } finally {
        window.removeEventListener('error', captureRuntimeFailure, true);
        window.removeEventListener('unhandledrejection', captureRuntimeFailure, true);
        engine.promise = null; paintPanelStatus();
      }
    })();
    return engine.promise;
  }
  function updateFace(now) {
    if (!needFace() || engine.state !== 'ready' || !engine.lm || video.readyState < 2) return;
    if (now - lastDetect < 66 || video.currentTime === lastVT) return;
    lastDetect = now; lastVT = video.currentTime;
    try {
      const res = engine.lm.detectForVideo(video, now);
      const lm = res.faceLandmarks && res.faceLandmarks[0];
      if (lm && lm.length >= 468) {
        const v = new Float32Array(lm.length * 2);
        for (let i = 0; i < lm.length; i++) { v[2 * i] = lm[i].x; v[2 * i + 1] = lm[i].y; }
        if (now - lastSeen > 700) smoother.reset();
        smoother.update(v, now / 1000); lastSeen = now;
      }
    } catch (err) { console.warn('[NEXORA face tracking frame]', err); }
  }
  /** يحوّل المعالم المنعّمة (نسب الفيديو) إلى إحداثيات لوحة الرسم مع مراعاة قلب الكاميرا الأمامية. */
  function frameFromSmoother(r, now, dt) {
    if (!smoother.ready) return null;
    const present = now - lastSeen < 280;
    presence += ((present ? 1 : 0) - presence) * (1 - Math.exp(-dt / (present ? 0.05 : 0.09)));
    if (presence < 0.02 && !present) { faceF = null; return null; }
    smoother.step(dt);
    const d = smoother.disp, n = Math.min(d.length / 2, 478);
    for (let i = 0; i < n; i++) {
      let x = r.dx + d[2 * i] * r.dw; if (facing === 'user') x = r.cw - x;
      Pbuf[2 * i] = x; Pbuf[2 * i + 1] = r.dy + d[2 * i + 1] * r.dh;
    }
    faceF = buildFrame(Pbuf);
    return faceF;
  }

  function draw() {
    raf = requestAnimationFrame(draw);
    const r = srcRect(); if (!r) return;
    if (canvas.width !== r.cw || canvas.height !== r.ch) { canvas.width = r.cw; canvas.height = r.ch; }
    const now = performance.now(), dt = Math.min(0.1, Math.max(0.001, (now - lastFrameT) / 1000)); lastFrameT = now;
    const f = FILTERS[fi];
    if (panel === 'filters' && now - lastThumbPaint > 400) { lastThumbPaint = now; paintFilterThumbs(r); }
    ctx.save();
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, r.cw, r.ch);
    if (facing === 'user') { ctx.translate(r.cw, 0); ctx.scale(-1, 1); }
    const drawVideo = () => ctx.drawImage(video, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
    if (f.css === 'none' || filterAmt <= 0.01) drawVideo();
    else if (filterAmt >= 0.99) { ctx.filter = f.css; drawVideo(); ctx.filter = 'none'; }
    else { drawVideo(); ctx.globalAlpha = filterAmt; ctx.filter = f.css; drawVideo(); ctx.filter = 'none'; ctx.globalAlpha = 1; }
    ctx.restore(); ctx.filter = 'none';
    if (f.vig) { const v = f.vig * filterAmt, g = ctx.createRadialGradient(r.cw / 2, r.ch / 2, Math.min(r.cw, r.ch) * 0.35, r.cw / 2, r.ch / 2, Math.max(r.cw, r.ch) * 0.75); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${v})`); ctx.fillStyle = g; ctx.fillRect(0, 0, r.cw, r.ch); }

    // الوجه: تجميل ثم مؤثر
    if (needFace()) {
      updateFace(now);
      const F = engine.state === 'ready' ? frameFromSmoother(r, now, dt) : null;
      if (F && presence > 0.02) {
        if (beautyOn()) drawBeauty(ctx, canvas, F, { smooth: beauty.smooth * presence, bright: beauty.bright * presence, blush: beauty.blush * presence, lips: beauty.lips * presence });
        if (fxId !== 'none') { ctx.save(); ctx.globalAlpha = Math.min(1, presence); drawEffect(ctx, fxId, F, now / 1000); ctx.restore(); }
      } else if (beautyOn() && engine.state === 'failed') drawGlobalBeauty(ctx, canvas, beauty);
      const lost = engine.state === 'ready' && now - lastSeen > 1500 && recState === 'idle' && !panel;
      if (hint.hidden === lost) hint.hidden = !lost;
    } else if (!hint.hidden) hint.hidden = true;
  }

  // ---------- gestures: سحب يمين/يسار لتبديل الفلتر، ضغطتان لقلب الكاميرا، ضغطة لإغلاق اللوحة ----------
  let g0 = null, lastTap = 0, lastTapX = 0, lastTapY = 0;
  gest.addEventListener('pointerdown', (e) => { g0 = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; });
  gest.addEventListener('pointercancel', () => { g0 = null; });
  gest.addEventListener('pointerup', (e) => {
    if (!g0 || e.pointerId !== g0.id) return;
    const dx = e.clientX - g0.x, dy = e.clientY - g0.y, dt = performance.now() - g0.t, dist = Math.hypot(dx, dy); g0 = null;
    if (panel) { if (dist < 14) closePanel(); return; }
    if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.6 && dt < 800) { cycleFilter(dx < 0 ? 1 : -1); return; }
    if (dist < 14 && dt < 380) {
      const n = performance.now();
      if (n - lastTap < 320 && Math.hypot(e.clientX - lastTapX, e.clientY - lastTapY) < 60) { lastTap = 0; flip(); }
      else { lastTap = n; lastTapX = e.clientX; lastTapY = e.clientY; }
    }
  });
  function cycleFilter(dir) {
    const i = (fi + dir + FILTERS.length) % FILTERS.length; setFilter(i); flashName(FILTERS[i].name);
  }
  function setFilter(i) { fi = i; paintTools(); if (panel === 'filters') paintPanelSelection(); }

  // ---------- panels ----------
  function openPanel(kind) {
    if (recState !== 'idle' || countT) return;
    panel = kind; live.classList.add('panel-open'); panelEl.hidden = false;
    panelEl.dataset.kind = kind; panelEl.classList.remove('open'); void panelEl.offsetWidth; panelEl.classList.add('open');
    if (kind === 'effects') buildEffects(); else if (kind === 'beauty') buildBeauty(); else buildFilters();
    if (kind !== 'filters' && engine.state === 'idle') ensureEngine();
    paintPanelStatus();
  }
  function closePanel() {
    if (!panel) return;
    panel = null; live.classList.remove('panel-open'); panelEl.classList.remove('open'); panelEl.hidden = true; panelBody.replaceChildren();
  }
  function paintPanelStatus() {
    if (!panel || panel === 'filters') { panelStatus.hidden = true; return; }
    if (engine.state === 'loading') { panelStatus.hidden = false; panelStatus.textContent = 'جارٍ تجهيز محرك الوجه…'; panelStatus.classList.remove('err'); }
    else if (engine.state === 'failed') { panelStatus.hidden = false; panelStatus.textContent = panel === 'beauty' ? 'تعذّر تشغيل محرك الوجه — يعمل التنعيم والتفتيح على كامل الصورة. اضغط لإعادة المحاولة' : 'تعذّر تشغيل محرك الوجه — اضغط لإعادة المحاولة'; panelStatus.classList.add('err'); }
    else panelStatus.hidden = true;
  }
  function paintPanelSelection() {
    panelBody.querySelectorAll('[data-fx]').forEach((b) => b.classList.toggle('on', b.dataset.fx === fxId));
    panelBody.querySelectorAll('[data-fi]').forEach((b) => b.classList.toggle('on', +b.dataset.fi === fi));
    const amt = panelBody.querySelector('.rc-amt'); if (amt) amt.hidden = fi === 0;
  }

  async function setEffect(id) {
    fxId = id; faceF = null; paintTools(); if (panel === 'effects') paintPanelSelection();
    if (id === 'none') return;
    const ok = await ensureEngine();
    if (!ok && fxId === id) { fxId = 'none'; paintTools(); if (panel === 'effects') paintPanelSelection(); }
  }
  function buildEffects() {
    panelTitle.textContent = 'مؤثرات الوجه';
    const tiles = EFFECTS.map((e) => {
      const pic = e.id === 'none' ? h('span', { class: 'rc-none-ico' }) : h('canvas', { width: 128, height: 128 });
      if (e.id !== 'none') { const draw1 = () => renderPreview(pic, faceImg, e.id); if (faceImg.complete) draw1(); else faceImg.addEventListener('load', draw1, { once: true }); }
      return h('button', { class: 'rc-tile' + (fxId === e.id ? ' on' : ''), type: 'button', 'data-fx': e.id, 'aria-label': e.name, onclick: () => setEffect(fxId === e.id ? 'none' : e.id) }, h('span', { class: 'rc-tile-pic' }, pic), h('span', { class: 'rc-tile-name' }, e.name));
    });
    panelBody.replaceChildren(h('div', { class: 'rc-tiles' }, ...tiles));
  }

  function setBeauty(key, val, persist = true) {
    beauty = { ...beauty, [key]: Math.max(0, Math.min(1, val)) };
    if (persist) saveBeauty(beauty);
    paintTools();
    if (beautyOn() && engine.state === 'idle') ensureEngine();
  }
  function buildBeauty() {
    panelTitle.textContent = 'تجميل الوجه';
    const presets = h('div', { class: 'rc-chips' }, ...BEAUTY_PRESETS.map(([label, v]) => h('button', { class: 'rc-chip', type: 'button', onclick: () => { beauty = { ...v }; saveBeauty(beauty); paintTools(); if (beautyOn() && engine.state === 'idle') ensureEngine(); sync(); } }, label)));
    const slider = h('input', { class: 'rc-range', type: 'range', min: 0, max: 100, step: 1, 'aria-label': 'الشدة' });
    const val = h('span', { class: 'rc-range-val' });
    const opts = h('div', { class: 'rc-bopts' }, ...BEAUTY_OPTS.map(([key, label]) => h('button', { class: 'rc-bopt', type: 'button', 'data-k': key, onclick: () => { beautyKey = key; sync(); } }, h('b', null), h('span', null, label))));
    slider.addEventListener('input', () => { setBeauty(beautyKey, slider.value / 100); sync(true); });
    function sync(keepSlider) {
      opts.querySelectorAll('.rc-bopt').forEach((b) => { b.classList.toggle('on', b.dataset.k === beautyKey); b.querySelector('b').textContent = Math.round(beauty[b.dataset.k] * 100); });
      if (!keepSlider) slider.value = Math.round(beauty[beautyKey] * 100);
      val.textContent = Math.round(beauty[beautyKey] * 100);
      slider.style.setProperty('--p', slider.value + '%');
    }
    panelBody.replaceChildren(presets, h('div', { class: 'rc-range-row' }, h('span', { class: 'rc-range-lbl' }, 'الشدة'), slider, val), opts);
    sync();
  }

  const filterThumbs = [];
  function buildFilters() {
    panelTitle.textContent = 'الفلاتر';
    filterThumbs.length = 0;
    const chips = h('div', { class: 'rc-chips' }, ...FILTER_CATS.map(([id, label]) => h('button', { class: 'rc-chip' + (catId === id ? ' on' : ''), type: 'button', onclick: (e) => { catId = id; chips.querySelectorAll('.rc-chip').forEach((c) => c.classList.toggle('on', c === e.currentTarget)); fillList(); } }, label)));
    const slider = h('input', { class: 'rc-range', type: 'range', min: 0, max: 100, step: 1, value: Math.round(filterAmt * 100), 'aria-label': 'شدة الفلتر' });
    const val = h('span', { class: 'rc-range-val' }, Math.round(filterAmt * 100));
    slider.style.setProperty('--p', slider.value + '%');
    slider.addEventListener('input', () => { filterAmt = slider.value / 100; val.textContent = slider.value; slider.style.setProperty('--p', slider.value + '%'); });
    const amt = h('div', { class: 'rc-range-row rc-amt' }, h('span', { class: 'rc-range-lbl' }, 'الشدة'), slider, val);
    amt.hidden = fi === 0;
    const list = h('div', { class: 'rc-tiles round' });
    let scrollQueued = false;
    list.addEventListener('scroll', () => {
      // عند السحب نرسم الصور التي دخلت الشاشة فوراً (بدون انتظار دورة الرسم البطيئة)
      if (scrollQueued) return; scrollQueued = true;
      requestAnimationFrame(() => { scrollQueued = false; const r = srcRect(); if (r) paintFilterThumbs(r); });
    }, { passive: true });
    function fillList() {
      filterThumbs.length = 0;
      list.replaceChildren(...FILTERS.map((f, i) => ({ f, i })).filter(({ f }) => catId === 'all' || f.cat === catId).map(({ f, i }) => {
        const c = h('canvas', { width: 128, height: 128 }); filterThumbs.push({ c, i });
        return h('button', { class: 'rc-tile' + (fi === i ? ' on' : ''), type: 'button', 'data-fi': i, 'aria-label': f.name, onclick: () => { setFilter(i); if (i !== 0 && filterAmt < 0.05) { filterAmt = 1; slider.value = 100; val.textContent = 100; slider.style.setProperty('--p', '100%'); } } }, h('span', { class: 'rc-tile-pic' }, c), h('span', { class: 'rc-tile-name' }, f.name));
      }));
      const r = srcRect(); if (r) paintFilterThumbs(r);
    }
    panelBody.replaceChildren(chips, amt, list);
    fillList();
  }
  function paintFilterThumbs(r) {
    if (!r || video.readyState < 2) return;
    const side = Math.min(r.sw, r.sh), sx = r.sx + (r.sw - side) / 2, sy = r.sy + (r.sh - side) / 2 - (r.sh > r.sw ? side * 0.08 : 0);
    // نرسم فقط الصور الظاهرة داخل اللوحة لتخفيف الحمل (19 فلتر دفعة واحدة تُبطئ الكاميرا)
    const view = panelBody.getBoundingClientRect();
    for (const { c, i } of filterThumbs) {
      const b = c.getBoundingClientRect();
      if (b.width && (b.right < view.left - 24 || b.left > view.right + 24) && i !== fi) continue;
      const g = c.getContext('2d'), S = c.width;
      g.save(); g.clearRect(0, 0, S, S);
      if (facing === 'user') { g.translate(S, 0); g.scale(-1, 1); }
      g.filter = FILTERS[i].css || 'none';
      g.drawImage(video, sx, Math.max(0, sy), side, side, 0, 0, S, S);
      g.filter = 'none'; g.restore();
    }
  }

  // ---------- sound: مكتبة الأصوات (public.sounds) أو ملف صوتي من الجهاز ----------
  // music = { file, url, el, title, sound, start, durationMs, node, dest }
  //   file  : ملف من الجهاز (رابط blob)      sound : صف من مكتبة الأصوات (ملفه على الإنترنت)
  //   start : من أي ثانية يبدأ الصوت داخل الفيديو («قص الصوت»)
  function clearMusic() {
    if (music) { try { music.el.pause(); } catch { /* */ } if (music.file) URL.revokeObjectURL(music.url); }
    music = null; soundTitle.textContent = 'إضافة صوت'; soundX.hidden = true; soundPill.classList.remove('has');
  }
  function installMusic(m) {
    clearMusic();
    const el2 = new Audio(); el2.preload = 'auto'; el2.loop = false;
    if (!m.file) el2.crossOrigin = 'anonymous'; // لدمج ملف من الخادم داخل التسجيل يلزم CORS (الخادم يرسله)
    el2.src = m.url;
    const mine = { start: 0, durationMs: 0, ...m, el: el2 }; music = mine;
    // أثناء التسجيل يتكرر الصوت من نقطة البداية المختارة
    el2.addEventListener('ended', () => { if (music === mine && recState === 'recording') { try { el2.currentTime = mine.start || 0; el2.play().catch(() => {}); } catch { /* */ } } });
    el2.addEventListener('loadedmetadata', () => { if (isFinite(el2.duration) && el2.duration > 0) mine.durationMs = Math.round(el2.duration * 1000); });
    el2.addEventListener('error', () => { if (music === mine && recState === 'idle') { toast('تعذّر تحميل هذا الصوت', 'err'); clearMusic(); } });
    soundTitle.textContent = mine.title; soundX.hidden = false; soundPill.classList.add('has');
  }
  function setMusic(file) { installMusic({ file, url: URL.createObjectURL(file), title: file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'صوت', sound: null }); }
  function setSound(s) { installMusic({ file: null, url: s.audio_url, title: soundCleanTitle(soundLine(s)).slice(0, 40), sound: s, durationMs: s.duration_ms || 0 }); }
  audioIn.onchange = () => {
    const f = audioIn.files[0]; audioIn.value = ''; if (!f) return;
    if (!/^audio\//.test(f.type)) return toast('اختر ملفاً صوتياً', 'err');
    if (f.size > MAX_AUDIO) return toast('حجم الملف الصوتي كبير (الحد 10 ميغابايت)', 'err');
    setMusic(f); toast('تمت إضافة الصوت: سيُسجَّل مع الفيديو بدل الميكروفون', 'ok');
  };
  // الضغط على شريط «إضافة صوت»: ورقة الأصوات (المشهور / اختارنا لك / المفضلات / الأحدث + بحث + حفظ + قص)
  function openSound() {
    if (!isVideo()) return toast('الصوت متاح عند تصوير الفيديو', 'err');
    if (recState !== 'idle' || countT) return;
    openSoundPicker({
      currentId: music && music.sound ? music.sound.id : null,
      onPick: (s) => setSound(s),
      onUpload: () => audioIn.click(),
      onTrim: (s) => openSoundTrim({
        sound: s, start: music && music.sound && music.sound.id === s.id ? music.start : 0,
        onDone: (v) => { if (music && music.sound && music.sound.id === s.id) music.start = v; },
      }),
    });
  }
  function recordingAudioTrack() {
    if (music) {
      try {
        audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === 'suspended') audioCtx.resume();
        if (!music.node) { music.node = audioCtx.createMediaElementSource(music.el); music.dest = audioCtx.createMediaStreamDestination(); music.node.connect(music.dest); music.node.connect(audioCtx.destination); }
        return music.dest.stream.getAudioTracks()[0] || null;
      } catch { toast('تعذّر استخدام الصوت المختار: سيُسجَّل صوت الميكروفون', 'err'); }
    }
    return stream?.getAudioTracks()[0] || null;
  }

  // ---------- settings (⚙) ----------
  function openSettings() {
    sheet('إعدادات الكاميرا', (body, done) => {
      const sw = h('button', { class: 'switch' + (showGrid ? ' on' : ''), type: 'button', role: 'switch', 'aria-checked': String(showGrid), 'aria-label': 'خطوط الشبكة' }, h('i'));
      sw.onclick = () => { showGrid = !showGrid; sw.classList.toggle('on', showGrid); sw.setAttribute('aria-checked', String(showGrid)); paintTools(); };
      body.append(
        h('div', { class: 'menu-item rc-set-row' }, ico(P.grid, 22), h('span', { class: 'rc-set-grow' }, 'خطوط الشبكة'), sw),
        h('button', { class: 'menu-item', type: 'button', onclick: () => { done(); openTele(); } }, ico(P.tele, 22), 'الملقّن (نص يتحرك أثناء التصوير)'),
        h('button', { class: 'menu-item danger', type: 'button', onclick: () => { done(); requestBack(true); } }, icon('close', 22), 'إغلاق الكاميرا'));
    });
  }

  // ---------- teleprompter ----------
  function paintTele() { teleText.textContent = script; tele.hidden = !script; teleText.style.transform = 'translateY(0)'; paintTools(); }
  function startTele() {
    stopTele(); if (!script || tele.hidden) return; let y = 0, last = performance.now();
    const tick = (now) => { teleRaf = requestAnimationFrame(tick); const dt = Math.min(0.1, (now - last) / 1000); last = now; if (recState !== 'recording') return; y += SPEEDS[speedIdx][1] * dt; teleText.style.transform = `translateY(${-y}px)`; };
    teleRaf = requestAnimationFrame(tick);
  }
  function stopTele() { cancelAnimationFrame(teleRaf); teleRaf = 0; teleText.style.transform = 'translateY(0)'; }
  function openTele() {
    sheet('الملقّن', (body, done) => {
      const ta = h('textarea', { class: 'input', rows: 6, maxlength: 1500, placeholder: 'اكتب النص الذي تريد قراءته أثناء التصوير…', dir: 'auto' }); ta.value = script;
      const chips = h('div', { class: 'chips' }, SPEEDS.map(([l], i) => h('button', { class: 'chip' + (i === speedIdx ? ' on' : ''), type: 'button', onclick: () => { speedIdx = i; [...chips.children].forEach((c, k) => c.classList.toggle('on', k === i)); } }, l)));
      body.append(h('p', { class: 'muted small' }, 'يظهر النص على الشاشة ويتحرك أثناء التسجيل، ولا يظهر داخل الفيديو المسجَّل.'), ta, h('div', { class: 'muted small' }, 'سرعة الحركة'), chips,
        h('button', { class: 'btn primary block lg', type: 'button', onclick: () => { script = ta.value.trim(); done(); paintTele(); startTele(); } }, 'حفظ'),
        script ? h('button', { class: 'btn ghost block', type: 'button', onclick: () => { script = ''; done(); paintTele(); stopTele(); } }, 'حذف النص') : null);
    });
  }

  // ---------- recording ----------
  function onRing() {
    if (countT) { clearInterval(countT); countT = null; count.hidden = true; return; }
    if (recState === 'recording') return togglePause();
    if (recState === 'paused') return togglePause();
    if (!stream) return toast('الكاميرا غير جاهزة بعد', 'err');
    closePanel();
    const secs = TIMERS[timerIdx];
    const go = () => (mode === 'photo' ? takePhoto() : startRec());
    if (!secs) return go();
    let n = secs; count.hidden = false; count.textContent = n;
    countT = setInterval(() => { n -= 1; if (n <= 0) { clearInterval(countT); countT = null; count.hidden = true; go(); } else count.textContent = n; }, 1000);
  }
  function takePhoto() {
    if (!canvas.width) return toast('الكاميرا غير جاهزة بعد', 'err');
    canvas.toBlob((b) => { if (!b) return toast('تعذّر التقاط الصورة', 'err'); showResult(new File([b], `photo_${Date.now()}.jpg`, { type: 'image/jpeg' }), { durationMs: 0, fromGallery: false }); }, 'image/jpeg', 0.9);
  }
  function startRec() {
    if (!window.MediaRecorder || !canvas.captureStream) return toast('تسجيل الفيديو غير مدعوم على هذا الجهاز', 'err');
    const out = canvas.captureStream(30);
    const a = recordingAudioTrack(); if (a) out.addTrack(a);
    const mime = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
    const long = mode === 'v3m';
    chunks = []; discard = false;
    try { rec = new MediaRecorder(out, { ...(mime ? { mimeType: mime } : {}), videoBitsPerSecond: long ? 1_300_000 : 2_000_000, audioBitsPerSecond: 96000 }); }
    catch { rec = null; return toast('تعذّر بدء التسجيل على هذا الجهاز', 'err'); }
    rec.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data); };
    rec.onstop = () => {
      clearInterval(tickT); setRecUi(false); ring.classList.remove('rec'); stopTele(); music?.el.pause();
      const type = (rec?.mimeType || 'video/webm').split(';')[0]; const blob = new Blob(chunks, { type }); rec = null; recState = 'idle'; chunks = [];
      if (discard || closed) return;
      if (blob.size < 500) { toast('الفيديو قصير جداً، أعد المحاولة', 'err'); return; }
      showResult(new File([blob], `video_${Date.now()}.${type.includes('mp4') ? 'mp4' : 'webm'}`, { type }), { durationMs: activeMs, fromGallery: false });
    };
    rec.start(500); recState = 'recording'; activeMs = 0; tickAt = performance.now();
    setRecUi(true); ring.classList.add('rec'); pauseBtn.replaceChildren(icon('pause', 22));
    soundPreview.stop();
    if (music) { try { music.el.currentTime = music.start || 0; music.el.play().catch(() => {}); } catch { /* */ } }
    startTele();
    clearInterval(tickT);
    tickT = setInterval(() => {
      const now = performance.now(); if (recState === 'recording') activeMs += now - tickAt; tickAt = now;
      timerTxt.textContent = fmt(activeMs); bar.firstChild.style.width = Math.min(100, (activeMs / maxMs()) * 100) + '%';
      if (activeMs >= maxMs()) finishRec();
    }, 200);
  }
  function togglePause() {
    if (!rec) return;
    if (recState === 'recording') { try { rec.pause(); } catch { return; } recState = 'paused'; music?.el.pause(); pauseBtn.replaceChildren(icon('play', 22)); ring.classList.remove('rec'); }
    else if (recState === 'paused') { try { rec.resume(); } catch { return; } recState = 'recording'; tickAt = performance.now(); if (music) { try { music.el.play(); } catch { /* */ } } pauseBtn.replaceChildren(icon('pause', 22)); ring.classList.add('rec'); }
  }
  function finishRec() { try { rec && rec.state !== 'inactive' && rec.stop(); } catch { /* */ } }
  function abortRec() { discard = true; finishRec(); }

  // ---------- result ----------
  function showResult(file, meta = {}) {
    result = file; resultMeta = { durationMs: meta.durationMs || 0, fromGallery: !!meta.fromGallery }; if (resultUrl) URL.revokeObjectURL(resultUrl); resultUrl = URL.createObjectURL(file);
    pvMedia.replaceChildren(file.type.startsWith('video') ? h('video', { src: resultUrl, playsinline: true, autoplay: true, loop: true, muted: false }) : h('img', { src: resultUrl, alt: '' }));
    closePanel(); stopStream(); clearInterval(thumbT); live.hidden = true; pv.hidden = false; tele.hidden = true; stopTele(); hint.hidden = true;
  }
  function retake() {
    result = null; pvMedia.replaceChildren(); pv.hidden = true; live.hidden = false; paintTele();
    start();
  }
  function next(story) {
    if (!result) return;
    if (story) { pending.file = result; pending.story = true; close(); location.hash = '#/story-create'; return; }
    // «التالي»: شاشة النشر بأسلوب تيك توك فوق المعاينة؛ الرجوع منها يعيدك للمعاينة، والنشر الناجح يغلق كل شيء.
    pvMedia.querySelector('video')?.pause();
    // الصوت المختار يُربط بالمنشور فقط إذا سُجّل الفيديو معه (لا فيديو من المعرض ولا صورة)
    const soundInfo = music && !resultMeta.fromGallery && /^video\//.test(result.type)
      ? (music.sound ? { id: music.sound.id } : { file: music.file, title: music.title, durationMs: music.durationMs })
      : null;
    publishClose = openPublish({
      file: result, durationMs: resultMeta.durationMs, fromGallery: resultMeta.fromGallery, sound: soundInfo,
      onBack: () => { publishClose = null; pvMedia.querySelector('video')?.play?.().catch(() => {}); },
      onDone: () => { publishClose = null; close(); onPublished?.(); location.hash = '#/home'; },
    });
  }

  // ---------- gallery ----------
  async function loadRecent() {
    const G = galleryPlugin(); if (!G) return;
    try {
      let st = await G.status(); if (st.status !== 'granted' && st.status !== 'limited') st = await G.requestAccess();
      if (st.status !== 'granted' && st.status !== 'limited') return;
      const page = await G.list({ type: 'all', limit: 1, offset: 0 }); const item = page.items && page.items[0]; if (!item || closed) return;
      const t = await G.thumb({ id: String(item.id), type: item.type, size: 180 }); if (!closed) { galImg.src = t.data; galBtn.classList.add('has'); }
    } catch { /* بدون صورة مصغّرة */ }
  }
  async function openGallery() {
    if (recState !== 'idle' || countT) return;
    if (!galleryPlugin()) { fileIn.click(); return; } // خارج التطبيق: منتقي الملفات العادي
    stopStream();
    try {
      const picked = await pickFromGallery({ image: true, video: true, multiple: false, label: 'اختيار' });
      if (closed) return;
      if (picked === 'system') { fileIn.click(); return; }
      if (picked && picked[0]) showResult(picked[0], { durationMs: 0, fromGallery: true }); else start();
    } catch { if (!closed) start(); }
  }
  fileIn.onchange = () => { const f = fileIn.files[0]; fileIn.value = ''; if (f) showResult(f, { durationMs: 0, fromGallery: true }); else if (!stream) start(); };

  // ---------- lifecycle ----------
  function close() {
    if (closed) return; closed = true;
    try { publishClose?.(); } catch { /* */ } publishClose = null;
    window.removeEventListener('resize', centerMode);
    abortRec(); clearInterval(tickT); clearInterval(thumbT); clearInterval(countT); clearTimeout(nameT); stopTele(); stopStream(); clearMusic();
    try { engine.lm?.close?.(); } catch { /* */ } engine.lm = null;
    try { audioCtx?.close(); } catch { /* */ }
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    el.remove(); onClose?.();
  }
  function requestBack(force) {
    if (force) { if (recState !== 'idle') abortRec(); return close(); }
    if (!pv.hidden) return retake();
    if (panel) return closePanel();
    if (countT) { clearInterval(countT); countT = null; count.hidden = true; return; }
    if (recState !== 'idle') return abortRec();
    close();
  }
  el.addEventListener('m17:back', () => { if (el.isConnected) requestBack(); });
  window.addEventListener('resize', centerMode);

  ring.classList.toggle('photo', mode === 'photo');
  paintTools(); paintTele();
  requestAnimationFrame(centerMode);
  if (sound && sound.audio_url) setSound(sound); // opened from «استخدم الصوت»
  start(); loadRecent();
  if (beautyOn()) ensureEngine();
  return close;
}
