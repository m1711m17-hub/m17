// NEXORA recorder — شاشة تصوير بأسلوب تيك توك: معاينة كاملة الشاشة، أدوات على اليسار، مدد 15ث/60ث/3د/صورة/نص،
// فلاتر حول زر التسجيل، إضافة صوت (ملف من الجهاز)، ملقّن، مؤقت، تنميق، ثم «قصتك» / «التالي».
// مؤثرات الوجه الواقعية تعمل عبر MediaPipe Face Landmarker؛ عند تعذر تحميل المحرك تبقى الكاميرا والفلاتر الأساسية متاحة.
import { h, icon, avatar, toast, sheet } from '../lib/dom.js';
import { state } from '../api.js';
import { galleryPlugin } from '../lib/gallery.js';
import { pickFromGallery } from './gallery.js';
import { FILTERS as BASE_FILTERS, requestCameraAccess } from './camera.js';
import { pending } from './quickcompose.js';
import { openPublish } from './publish.js';

const FILTERS = [
  ...BASE_FILTERS,
  { id: 'red', name: 'أحمر', css: 'sepia(.28) saturate(1.75) hue-rotate(320deg) contrast(1.08) brightness(1.02)', vig: 0.12 },
  { id: 'gold', name: 'ذهبي', css: 'sepia(.32) saturate(1.28) hue-rotate(-8deg) brightness(1.08) contrast(1.04)', vig: 0.08 },
  { id: 'soft', name: 'ناعم', css: 'brightness(1.08) contrast(.92) saturate(1.08)', vig: 0 },
  { id: 'fresh', name: 'منعش', css: 'saturate(1.32) brightness(1.06) contrast(1.04) hue-rotate(-4deg)', vig: 0 },
  { id: 'vivid', name: 'زاهي', css: 'saturate(1.55) contrast(1.1) brightness(1.02)', vig: 0 },
  { id: 'fade', name: 'باهت', css: 'contrast(.88) brightness(1.1) saturate(.78)', vig: 0.1 },
  { id: 'rose', name: 'وردي', css: 'sepia(.18) hue-rotate(-32deg) saturate(1.45) brightness(1.03)', vig: 0.12 },
  { id: 'night', name: 'ليلي', css: 'brightness(.9) contrast(1.22) hue-rotate(190deg) saturate(1.25)', vig: 0.45 },
  { id: 'clean', name: 'نقي', css: 'brightness(1.055) contrast(.97) saturate(1.12)', vig: 0 },
  { id: 'porcelain', name: 'صفاء', css: 'brightness(1.075) contrast(.94) saturate(1.04)', vig: 0 },
  { id: 'sunset', name: 'غروب', css: 'sepia(.22) saturate(1.32) hue-rotate(-18deg) brightness(1.04)', vig: 0.08 },
  { id: 'film', name: 'فيلم', css: 'contrast(1.12) saturate(.88) sepia(.12) brightness(1.01)', vig: 0.18 },
];
const MODES = [
  { id: 'v3m', label: '3 د', ms: 180000 }, { id: 'v60', label: '60 ث', ms: 60000 }, { id: 'v15', label: '15 ث', ms: 15000 },
  { id: 'photo', label: 'صورة' }, { id: 'text', label: 'نص' },
];
const TIMERS = [0, 3, 10];
const SPEEDS = [['بطيء', 14], ['متوسط', 28], ['سريع', 55]]; // بكسل بالثانية
const MAX_AUDIO = 10 * 1024 * 1024;
const OUT_W = 720, OUT_H = 1280;
const fmt = (ms) => { const s = Math.floor(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const NS = 'http://www.w3.org/2000/svg';
const ico = (paths, size = 28) => {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('fill', 'none');
  s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', '1.9'); s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round');
  s.innerHTML = paths; return s;
};
const P = {
  timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4.2l2.6 1.6M9.5 3h5"/>',
  beauty: '<circle cx="10.5" cy="12.5" r="6.8"/><path d="M8.2 14c1 1.3 3.8 1.3 4.8 0M8.4 10.6h.01M12.6 10.6h.01M19 3.5v4M17 5.5h4"/>',
  tele: '<rect x="4" y="4" width="16" height="16" rx="3.2"/><path d="M8 9h8M8 13h5.5M8 17h3"/>',
  gallery: '<rect x="4" y="4" width="16" height="16" rx="3.5"/><path d="m4.5 16 4.2-4.2 3.3 3.3 2.2-2.2 5.3 5.3"/>',
};

/**
 * يفتح شاشة التصوير. onLive: العودة لشاشة البث؛ onClose: عند الإغلاق. يرجع دالة close().
 */
export function openRecorder({ onLive, onClose } = {}) {
  let hasTorch = false, stream = null, raf = 0, closed = false, facing = 'user', fi = 0, beauty = false, torch = false, timerIdx = 0;
  let effectMode = 'none', faceLandmarker = null, faceInitPromise = null, facePoints = null, lastFaceTime = -1, lastFaceDetectAt = 0, faceErrorShown = false;
  let mode = 'v15', rec = null, chunks = [], recState = 'idle', activeMs = 0, tickAt = 0, tickT = 0, discard = false, countT = null;
  let result = null, resultMeta = { durationMs: 0, fromGallery: false }, publishClose = null, resultUrl = null, music = null, script = '', speedIdx = 1, teleRaf = 0, thumbT = 0;
  let audioCtx = null;

  // ---------- DOM ----------
  const video = h('video', { playsinline: true, autoplay: true, muted: true, style: { display: 'none' } }); video.muted = true; video.volume = 0;
  const canvas = h('canvas', { class: 'rc-canvas', width: OUT_W, height: OUT_H });
  const ctx = canvas.getContext('2d');
  const msg = h('div', { class: 'rc-msg', hidden: true });
  const count = h('div', { class: 'rc-count', hidden: true });
  const teleText = h('div', { class: 'rc-tele-t' });
  const tele = h('div', { class: 'rc-tele', hidden: true }, h('button', { class: 'rc-tele-x', type: 'button', 'aria-label': 'إخفاء الملقّن', onclick: () => { tele.hidden = true; stopTele(); paintTools(); } }, icon('close', 16)), teleText);

  const closeBtn = h('button', { class: 'rc-top-btn', type: 'button', 'aria-label': 'إغلاق', onclick: () => requestBack() }, icon('close', 26));
  const soundTitle = h('span', null, 'إضافة صوت');
  const soundX = h('button', { class: 'rc-sound-x', type: 'button', 'aria-label': 'إزالة الصوت', hidden: true, onclick: (e) => { e.stopPropagation(); clearMusic(); } }, icon('close', 15));
  const soundPill = h('button', { class: 'rc-sound', type: 'button', onclick: () => openSound() }, soundX, soundTitle, icon('music', 17));

  const flipBtn = h('button', { class: 'rc-tool', type: 'button', 'aria-label': 'تبديل الكاميرا', onclick: () => { facing = facing === 'user' ? 'environment' : 'user'; start(); } }, icon('flip', 30));
  // الفلاش: كشّاف حقيقي إن دعمته الكاميرا (غالباً الخلفية)، وإلا إضاءة الشاشة (للكاميرا الأمامية) — بدون تسجيلها داخل الفيديو
  const screenLight = h('div', { class: 'rc-light', hidden: true });
  const flashBtn = h('button', { class: 'rc-tool', type: 'button', 'aria-label': 'الفلاش', onclick: async () => {
    torch = !torch; flashBtn.classList.toggle('on', torch);
    const tr = stream?.getVideoTracks()[0];
    if (hasTorch && tr) { try { await tr.applyConstraints({ advanced: [{ torch }] }); screenLight.hidden = true; return; } catch { /* نكمل بإضاءة الشاشة */ } }
    screenLight.hidden = !torch;
  } }, icon('bolt', 30));
  const tool = (cls, ic, label, fn) => h('button', { class: 'rc-tool lbl ' + cls, type: 'button', onclick: fn }, ic, h('span', null, label), h('i', { class: 'rc-badge', hidden: true }));
  const tTimer = tool('t-timer', ico(P.timer), 'المؤقت', () => { timerIdx = (timerIdx + 1) % TIMERS.length; paintTools(); toast(TIMERS[timerIdx] ? `سيبدأ التسجيل بعد ${TIMERS[timerIdx]} ثوانٍ` : 'المؤقت متوقف'); });
  const tBeauty = h('button', { class: 'rc-capture-tool rc-capture-beauty', type: 'button', 'aria-label': 'تجميل الوجه', title: 'تجميل الوجه', onclick: async () => {
    if (effectMode === 'skin') { effectMode = 'none'; }
    else if (await initFaceTracker()) { effectMode = 'skin'; }
    beauty = false; facePoints = null; paintTools();
  } }, h('span', { class: 'rc-capture-icon' }, ico(P.beauty, 25)), h('span', { class: 'rc-capture-label' }, 'تجميل الوجه'));
  const tEffects = h('button', { class: 'rc-capture-tool rc-capture-effects', type: 'button', 'aria-label': 'مؤثرات الوجه', title: 'مؤثرات الوجه', onclick: () => openEffects() }, h('span', { class: 'rc-capture-icon' }, ico(P.beauty, 25)), h('span', { class: 'rc-capture-label' }, 'مؤثرات الوجه'));
  const tTele = tool('t-tele', ico(P.tele), 'الملقّن', () => openTele());
  const rail = h('div', { class: 'rc-rail' }, flipBtn, flashBtn, h('hr'), tTimer, tTele);

  const modeEls = MODES.map((m) => h('button', { class: 'rc-mode', type: 'button', 'data-m': m.id, onclick: () => setMode(m.id) }, m.label));
  const modes = h('div', { class: 'rc-modes' }, ...modeEls);

  // carousel of filters (each item is a live thumbnail); the centre item sits under the record button
  const thumbs = FILTERS.map(() => h('canvas', { width: 92, height: 92 }));
  const items = FILTERS.map((f, i) => h('button', { class: 'rc-fxi', type: 'button', 'aria-label': 'فلتر ' + f.name, onclick: () => goFilter(i, true) }, thumbs[i]));
  const fx = h('div', { class: 'rc-fx', dir: 'ltr' }, ...items);
  const ring = h('button', { class: 'rc-ring', type: 'button', 'aria-label': 'تسجيل', onclick: () => onRing() }, h('i'));
  const fxName = h('div', { class: 'rc-fxname' });
  const galImg = h('img', { alt: '', draggable: 'false' });
  const galBtn = h('button', { class: 'rc-gal', type: 'button', 'aria-label': 'فتح الاستديو', onclick: () => openGallery() }, galImg, h('span', null, ico(P.gallery, 22)));
  const strip = h('div', { class: 'rc-strip' },
    h('button', { class: 'on', type: 'button', 'aria-current': 'page' }, 'الكاميرا'),
    h('button', { type: 'button', onclick: () => { if (recState !== 'idle') abortRec(); close(); onLive?.(); } }, 'LIVE'));
  const fileIn = h('input', { type: 'file', accept: 'image/*,video/*', style: { display: 'none' } });
  const audioIn = h('input', { type: 'file', accept: 'audio/*', style: { display: 'none' } });

  // recording-state header
  const stopBtn = h('button', { class: 'rc-stop', type: 'button', 'aria-label': 'إنهاء التسجيل', onclick: () => finishRec() }, h('i'));
  const pauseBtn = h('button', { class: 'rc-pause', type: 'button', 'aria-label': 'إيقاف مؤقت', onclick: () => togglePause() }, icon('pause', 22));
  const timerTxt = h('span', { class: 'rc-time' }, '00:00');
  const recTop = h('div', { class: 'rc-rec-top', hidden: true }, stopBtn, pauseBtn, h('span', { class: 'rc-grow' }), timerTxt, h('i', { class: 'rc-recdot' }));
  const bar = h('div', { class: 'rc-progress', hidden: true }, h('i'));

  const live = h('div', { class: 'rc-live' },
    h('div', { class: 'rc-top' }, closeBtn, soundPill), rail, recTop,
    h('div', { class: 'rc-bottom' }, fxName, modes, h('div', { class: 'rc-fxwrap' }, fx, h('span', { class: 'rc-filter-label' }, 'الفلاتر'), ring, tBeauty, tEffects), h('div', { class: 'rc-row' }, galBtn), strip));

  // result (preview) screen
  const pvMedia = h('div', { class: 'rc-pv-media' });
  const pv = h('div', { class: 'rc-pv', hidden: true },
    pvMedia,
    h('button', { class: 'rc-top-btn rc-pv-back', type: 'button', 'aria-label': 'رجوع', onclick: () => retake() }, icon('close', 26)),
    h('div', { class: 'rc-pv-bar' },
      h('button', { class: 'rc-pv-story', type: 'button', onclick: () => next(true) }, 'قصتك', h('span', { class: 'rc-pv-av' }, avatar(state.me, 30))),
      h('button', { class: 'rc-pv-next', type: 'button', onclick: () => next(false) }, 'التالي')));

  const el = h('div', { class: 'rc-screen', role: 'dialog', 'aria-label': 'تصوير' }, canvas, video, screenLight, msg, tele, count, bar, live, pv, fileIn, audioIn);
  document.body.append(el);

  // ---------- helpers ----------
  const maxMs = () => MODES.find((m) => m.id === mode)?.ms || 0;
  const isVideo = () => mode.startsWith('v');

  function paintTools() {
    flipBtn.classList.toggle('mirror', facing === 'user');
    tTimer.classList.toggle('on', TIMERS[timerIdx] > 0);
    const b = tTimer.querySelector('.rc-badge'); b.hidden = !TIMERS[timerIdx]; b.textContent = TIMERS[timerIdx] || '';
    tBeauty.classList.toggle('on', effectMode === 'skin');
    tEffects.classList.toggle('on', effectMode !== 'none');
    tTele.classList.toggle('on', !!script && !tele.hidden);
    canvas.classList.remove('mirror');
    modeEls.forEach((b2) => b2.classList.toggle('on', b2.dataset.m === mode));
    soundPill.classList.toggle('off', !isVideo());
    fxName.textContent = '';
    items.forEach((it, i) => it.classList.toggle('on', i === fi));
  }
  function setRecUi(on) {
    live.classList.toggle('recording', on);
    recTop.hidden = !on; bar.hidden = !on;
  }

  function setMode(m) {
    if (recState !== 'idle' || countT) return;
    if (m === 'text') { close(); location.hash = '#/story-create?kind=text'; return; }
    mode = m; paintTools();
    ring.classList.toggle('photo', m === 'photo');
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
    paintTools(); cancelAnimationFrame(raf); draw();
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
  function draw() {
    raf = requestAnimationFrame(draw);
    const r = srcRect(); if (!r) return;
    if (canvas.width !== r.cw || canvas.height !== r.ch) { canvas.width = r.cw; canvas.height = r.ch; }
    const f = FILTERS[fi];
    const thumbNow = Date.now();
    if (thumbNow - lastThumbPaint > 500) { lastThumbPaint = thumbNow; paintThumbs(r); }
    ctx.save();
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, r.cw, r.ch);
    if (facing === 'user') { ctx.translate(r.cw, 0); ctx.scale(-1, 1); }
    ctx.filter = f.css; ctx.drawImage(video, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
    if (beauty) { ctx.globalAlpha = 0.5; ctx.filter = (f.css === 'none' ? '' : f.css + ' ') + 'blur(4px) brightness(1.08) saturate(1.06)'; ctx.drawImage(video, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh); ctx.globalAlpha = 1; }
    ctx.restore(); ctx.filter = 'none';
    if (f.vig) { const g = ctx.createRadialGradient(r.cw / 2, r.ch / 2, Math.min(r.cw, r.ch) * 0.35, r.cw / 2, r.ch / 2, Math.max(r.cw, r.ch) * 0.75); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, `rgba(0,0,0,${f.vig})`); ctx.fillStyle = g; ctx.fillRect(0, 0, r.cw, r.ch); }
    updateFaceTracking();
    drawFaceEffect(r);
  }
  let lastThumbPaint = 0;
  function paintThumbs(r) {
    if (!r || recState !== 'idle' || video.readyState < 2) return;
    const side = Math.min(r.sw, r.sh), sx = r.sx + (r.sw - side) / 2, sy = r.sy + (r.sh - side) / 2;
    const view = fx.getBoundingClientRect();
    thumbs.forEach((c, i) => {
      const itemRect = items[i].getBoundingClientRect();
      const visible = itemRect.right > view.left - 24 && itemRect.left < view.right + 24;
      if (!visible && i !== fi) return;
      const g = c.getContext('2d');
      g.save(); g.clearRect(0, 0, 92, 92);
      if (facing === 'user') { g.translate(92, 0); g.scale(-1, 1); }
      g.filter = FILTERS[i].css || 'none';
      g.drawImage(video, sx, sy, side, side, 0, 0, 92, 92);
      g.filter = 'none';
      if (FILTERS[i].vig) {
        const v = g.createRadialGradient(46, 46, 24, 46, 46, 62);
        v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, `rgba(0,0,0,${FILTERS[i].vig})`);
        g.fillStyle = v; g.fillRect(0, 0, 92, 92);
      }
      g.restore();
    });
  }

  // ---------- filter carousel ----------
  const step = () => (items[1]?.offsetLeft || 60) - (items[0]?.offsetLeft || 0) || 60;
  function goFilter(i, smooth) { fi = Math.max(0, Math.min(FILTERS.length - 1, i)); fx.scrollTo({ left: fi * step(), behavior: smooth ? 'smooth' : 'auto' }); paintTools(); }
  let scrollT = 0;
  fx.addEventListener('scroll', () => {
    clearTimeout(scrollT);
    scrollT = setTimeout(() => { const i = Math.max(0, Math.min(FILTERS.length - 1, Math.round(fx.scrollLeft / step()))); if (i !== fi) { fi = i; paintTools(); } }, 60);
  }, { passive: true });

  // ---------- sound (ملف صوتي من الجهاز) ----------
  function clearMusic() {
    if (music) { try { music.el.pause(); } catch { /* */ } URL.revokeObjectURL(music.url); }
    music = null; soundTitle.textContent = 'إضافة صوت'; soundX.hidden = true; soundPill.classList.remove('has');
  }
  function setMusic(file) {
    clearMusic();
    const url = URL.createObjectURL(file); const el = new Audio(url); el.loop = true; el.preload = 'auto';
    music = { file, url, el, title: file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'صوت' };
    soundTitle.textContent = music.title; soundX.hidden = false; soundPill.classList.add('has');
  }
  audioIn.onchange = () => {
    const f = audioIn.files[0]; audioIn.value = ''; if (!f) return;
    if (!/^audio\//.test(f.type)) return toast('اختر ملفاً صوتياً', 'err');
    if (f.size > MAX_AUDIO) return toast('حجم الملف الصوتي كبير (الحد 10 ميغابايت)', 'err');
    setMusic(f); toast('تمت إضافة الصوت: سيُسجَّل مع الفيديو بدل الميكروفون', 'ok');
  };
  function openSound() {
    if (!isVideo()) return toast('الصوت متاح عند تصوير الفيديو', 'err');
    sheet('إضافة صوت', (body, done) => {
      body.append(
        h('p', { class: 'muted small' }, 'مكتبة الأصوات الجاهزة غير متوفرة حالياً. اختر ملفاً صوتياً من جهازك (حتى 10 ميغابايت)، وسيُسجَّل مع الفيديو بدل صوت الميكروفون.'),
        h('button', { class: 'btn primary block lg', type: 'button', onclick: () => { done(); audioIn.click(); } }, icon('music', 20), music ? 'تغيير الملف الصوتي' : 'اختيار من الجهاز'),
        music ? h('button', { class: 'btn ghost block', type: 'button', onclick: () => { clearMusic(); done(); } }, 'إزالة الصوت: ' + music.title) : null);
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

  // ---------- teleprompter ----------
  function paintTele() { teleText.textContent = script; tele.hidden = !script; teleText.style.transform = 'translateY(0)'; paintTools(); }
  function startTele() {
    stopTele(); if (!script || tele.hidden) return; let y = 0, last = performance.now();
    const tick = (now) => { teleRaf = requestAnimationFrame(tick); const dt = Math.min(0.1, (now - last) / 1000); last = now; if (recState !== 'recording') return; y += SPEEDS[speedIdx][1] * dt; teleText.style.transform = `translateY(${-y}px)`; };
    teleRaf = requestAnimationFrame(tick);
  }
  function stopTele() { cancelAnimationFrame(teleRaf); teleRaf = 0; teleText.style.transform = 'translateY(0)'; }
  function openEffects() {
    const choices = [
      ['none', 'بدون مؤثر'], ['skin', 'تنعيم البشرة'], ['glow', 'إضاءة ناعمة'],
      ['makeup', 'مكياج ناعم'], ['glasses', 'نظارات واقعية'], ['hearts', 'قلوب خفيفة']
    ];
    sheet('مؤثرات الوجه', (body, done) => {
      body.append(h('p', { class: 'muted small' }, 'تتبع مباشر لمعالم الوجه. المؤثرات تظهر في المعاينة وتُحفظ داخل الصورة والفيديو.'),
        h('div', { class: 'rc-effect-grid' }, ...choices.map(([id, label]) => h('button', {
          class: 'rc-effect-choice' + (effectMode === id ? ' on' : ''), type: 'button',
          onclick: async () => {
            if (id !== 'none') {
              const ok = await initFaceTracker();
              if (!ok) return;
            }
            effectMode = id; facePoints = null; paintTools(); done();
          }
        }, h('span', { class: 'rc-effect-preview' }, id === 'glasses' ? '👓' : id === 'hearts' ? '♡' : id === 'glow' ? '✧' : id === 'skin' ? '◉' : '○'), h('b', null, label)))));
    });
  }

  async function initFaceTracker() {
    if (faceLandmarker) return true;
    if (faceInitPromise) return faceInitPromise;
    faceInitPromise = (async () => {
      try {
        const mp = await import('../vendor/face-landmarker.bundle.mjs');
        const wasmPath = new URL('../../mediapipe/wasm/', import.meta.url).href;
        const modelPath = new URL('../../models/face_landmarker.task', import.meta.url).href;
        const fileset = await mp.FilesetResolver.forVisionTasks(wasmPath);
        const options = { runningMode: 'VIDEO', numFaces: 1, outputFaceBlendshapes: false };
        try {
          faceLandmarker = await mp.FaceLandmarker.createFromOptions(fileset, {
            ...options, baseOptions: { modelAssetPath: modelPath, delegate: 'GPU' }
          });
        } catch (gpuError) {
          console.warn('[NEXORA face effects] GPU unavailable; trying CPU', gpuError);
          faceLandmarker = await mp.FaceLandmarker.createFromOptions(fileset, {
            ...options, baseOptions: { modelAssetPath: modelPath, delegate: 'CPU' }
          });
        }
        return true;
      } catch (err) {
        console.warn('[NEXORA face effects]', err);
        faceLandmarker = null;
        if (!faceErrorShown) {
          faceErrorShown = true;
          const detail = String(err?.message || err || 'سبب غير معروف').slice(0, 150);
          toast('تعذّر تشغيل محرك الوجه محلياً: ' + detail, 'err');
        }
        return false;
      } finally { faceInitPromise = null; }
    })();
    return faceInitPromise;
  }

  function updateFaceTracking() {
    if (effectMode === 'none' || !faceLandmarker || video.readyState < 2) { facePoints = null; return; }
    const now = performance.now();
    if (now - lastFaceDetectAt < 75 || video.currentTime === lastFaceTime) return;
    lastFaceDetectAt = now; lastFaceTime = video.currentTime;
    try {
      const result = faceLandmarker.detectForVideo(video, now);
      facePoints = result.faceLandmarks && result.faceLandmarks[0] ? result.faceLandmarks[0] : null;
    } catch (err) { console.warn('[NEXORA face tracking frame]', err); facePoints = null; }
  }

  function drawFaceEffect(r) {
    if (!facePoints || effectMode === 'none') return;
    const p = (i) => {
      const q = facePoints[i]; if (!q) return null;
      let x = r.dx + q.x * r.dw;
      if (facing === 'user') x = r.cw - x;
      return { x, y: r.dy + q.y * r.dh };
    };
    const path = (ids, close = true) => {
      const pts = ids.map(p).filter(Boolean); if (pts.length < 3) return;
      ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      if (close) ctx.closePath();
    };
    const oval = [10,338,297,332,284,251,389,356,454,323,361,288,397,365,379,378,400,377,152,148,176,149,150,136,172,58,132,93,234,127,162,21,54,103,67,109];
    const leftA=p(33), leftB=p(133), rightA=p(362), rightB=p(263), bridge=p(168);
    ctx.save();
    if (effectMode === 'skin' || effectMode === 'glow' || effectMode === 'makeup') {
      if (effectMode === 'skin') {
        path(oval); ctx.clip();
        if (facing === 'user') { ctx.translate(r.cw, 0); ctx.scale(-1, 1); }
        ctx.filter = 'blur(1.15px) saturate(1.045) brightness(1.008)';
        ctx.drawImage(video, r.sx, r.sy, r.sw, r.sh, r.dx, r.dy, r.dw, r.dh);
        ctx.filter = 'none';
      } else {
        path(oval); ctx.fillStyle = effectMode === 'glow' ? 'rgba(255,236,218,.13)' : 'rgba(255,224,205,.055)'; ctx.fill();
      }
      const cheekL=p(205), cheekR=p(425);
      [cheekL,cheekR].forEach((q) => { if(!q) return; const g=ctx.createRadialGradient(q.x,q.y,2,q.x,q.y,Math.max(18,r.dw*.055)); g.addColorStop(0,'rgba(255,155,145,.17)');g.addColorStop(1,'rgba(255,155,145,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(q.x,q.y,Math.max(18,r.dw*.055),0,Math.PI*2);ctx.fill(); });
      if (effectMode === 'glow') { path(oval); ctx.strokeStyle='rgba(255,236,215,.32)';ctx.lineWidth=Math.max(2,r.dw*.003);ctx.stroke(); }
      if (effectMode === 'makeup') {
        const mouth = [61,146,91,181,84,17,314,405,321,375,291,308,324,318,402,317,14,87,178,88,95,78];
        path(mouth); ctx.fillStyle = 'rgba(210,72,105,.22)'; ctx.fill();
        const blushL=p(205), blushR=p(425);
        [blushL,blushR].forEach((q) => { if(!q) return; const g=ctx.createRadialGradient(q.x,q.y,1,q.x,q.y,Math.max(15,r.dw*.035)); g.addColorStop(0,'rgba(239,105,132,.24)');g.addColorStop(1,'rgba(239,105,132,0)');ctx.fillStyle=g;ctx.beginPath();ctx.arc(q.x,q.y,Math.max(15,r.dw*.035),0,Math.PI*2);ctx.fill(); });
      }
    } else if (effectMode === 'glasses' && leftA && leftB && rightA && rightB && bridge) {
      const lens = (a,b) => { const cx=(a.x+b.x)/2, cy=(a.y+b.y)/2, rx=Math.max(12,Math.abs(b.x-a.x)*.66), ry=Math.max(9,Math.abs(b.y-a.y)*2.1);ctx.beginPath();ctx.ellipse(cx,cy,rx,ry,0,0,Math.PI*2); };
      ctx.lineWidth=Math.max(2.5,r.dw*.004);ctx.strokeStyle='rgba(22,28,40,.94)';lens(leftA,leftB);ctx.stroke();lens(rightA,rightB);ctx.stroke();
      ctx.beginPath();ctx.moveTo((leftA.x+leftB.x)/2 + Math.abs(leftB.x-leftA.x)*.55,(leftA.y+leftB.y)/2);ctx.quadraticCurveTo(bridge.x,bridge.y-3,(rightA.x+rightB.x)/2-Math.abs(rightB.x-rightA.x)*.55,(rightA.y+rightB.y)/2);ctx.stroke();
      ctx.strokeStyle='rgba(255,255,255,.38)';ctx.lineWidth=1.2;lens(leftA,leftB);ctx.stroke();lens(rightA,rightB);ctx.stroke();
    } else if (effectMode === 'hearts') {
      const top=p(10); if(top){const size=Math.max(12,r.dw*.035);ctx.font='bold '+size+'px system-ui';ctx.textAlign='center';ctx.fillStyle='#ff557d';ctx.shadowColor='rgba(255,70,120,.45)';ctx.shadowBlur=9;ctx.fillText('♥',top.x-size*1.35,top.y-size*.55);ctx.fillText('♥',top.x+size*1.35,top.y-size*.55);}
    }
    ctx.restore();
  }

  function openTele() {
    sheet('الملقّن', (body, done) => {
      const ta = h('textarea', { class: 'input', rows: 6, maxlength: 1500, placeholder: 'اكتب النص الذي تريد قراءته أثناء التصوير…', dir: 'auto' }); ta.value = script;
      const chips = h('div', { class: 'chips' }, SPEEDS.map(([l], i) => h('button', { class: 'chip' + (i === speedIdx ? ' on' : ''), type: 'button', onclick: (e) => { speedIdx = i; [...chips.children].forEach((c, k) => c.classList.toggle('on', k === i)); } }, l)));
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
    if (music) { try { music.el.currentTime = 0; music.el.play(); } catch { /* */ } }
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
    stopStream(); clearInterval(thumbT); live.hidden = true; pv.hidden = false; tele.hidden = true; stopTele();
  }
  function retake() {
    result = null; pvMedia.replaceChildren(); pv.hidden = true; live.hidden = false; paintTele();
    start(); thumbT = setInterval(paintThumbs, 700);
  }
  function next(story) {
    if (!result) return;
    if (story) { pending.file = result; pending.story = true; close(); location.hash = '#/story-create'; return; }
    // «التالي»: شاشة النشر بأسلوب تيك توك فوق المعاينة؛ الرجوع منها يعيدك للمعاينة، والنشر الناجح يغلق كل شيء.
    pvMedia.querySelector('video')?.pause();
    publishClose = openPublish({
      file: result, durationMs: resultMeta.durationMs, fromGallery: resultMeta.fromGallery,
      onBack: () => { publishClose = null; pvMedia.querySelector('video')?.play?.().catch(() => {}); },
      onDone: () => { publishClose = null; close(); location.hash = '#/home'; },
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
    abortRec(); clearInterval(tickT); clearInterval(thumbT); clearInterval(countT); stopTele(); stopStream(); clearMusic();
    try { audioCtx?.close(); } catch { /* */ }
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    el.remove(); onClose?.();
  }
  function requestBack() {
    if (!pv.hidden) return retake();
    if (countT) { clearInterval(countT); countT = null; count.hidden = true; return; }
    if (recState !== 'idle') return abortRec();
    close();
  }
  el.addEventListener('m17:back', () => { if (el.isConnected) requestBack(); });

  ring.classList.toggle('photo', mode === 'photo');
  paintTools(); paintTele();
  requestAnimationFrame(() => goFilter(0, false));
  start(); loadRecent(); thumbT = setInterval(paintThumbs, 700);
  return close;
}
