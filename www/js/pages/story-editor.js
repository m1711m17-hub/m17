import { h, clear, toast, avatar, sheet, confirmBox } from '../lib/dom.js';
import { sb, state, uploadMedia, uploadAudio, feature } from '../api.js';
import { nx } from '../lib/nx-icons.js';
import { VIS_LABEL } from './stories.js';
import { pickPeople } from './people.js';
import { stickerPanel } from './stickers.js';

// Story editor shown right after a photo/video is chosen for a story (home "+", camera «قصتك», gallery).
// Layout follows the reference screens: dark rounded canvas, tool column on the left (collapsible, with labels),
// back arrow on the right, and two pills at the bottom: «قصتك» and «الأصدقاء المقربون».
// Every tool does something real with the data the app already has — see the comments on each tool.

// Photo filters (same CSS strings as the camera's colour filters).
const FILTERS = [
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
const CAN_FILTER = (() => { try { const c = document.createElement('canvas').getContext('2d'); return !!c && 'filter' in c; } catch { return false; } })();
const NATIVE = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const MAX_MUSIC = 10 * 1024 * 1024;
const VIDEO_NOTE = 'الملصقات والفلاتر متاحة للصور حالياً';

const CF_KEY = () => 'nexora_close_friends_' + (state.me?.id || 'guest');
const readCloseFriends = () => { try { const v = JSON.parse(localStorage.getItem(CF_KEY()) || '[]'); return new Set(Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []); } catch { return new Set(); } };
const writeCloseFriends = (set) => { try { localStorage.setItem(CF_KEY(), JSON.stringify([...set])); } catch { /* storage blocked */ } };

const loadImg = (src, cors) => new Promise((resolve, reject) => {
  const i = new Image(); if (cors) i.crossOrigin = 'anonymous';
  i.onload = () => resolve(i); i.onerror = () => reject(new Error('تعذر تحميل الصورة')); i.src = src;
});

export function openStoryEditor({ file, onExit } = {}) {
  const isVideo = /^video\//.test(file.type);
  const url = URL.createObjectURL(file);
  let filterId = 'natural', overlayText = '', music = null, musicAudio = null;
  let vis = ['everyone', 'followers', 'custom'].includes(state.me?.story_default) ? state.me.story_default : 'everyone';
  let allowed = new Set();
  let stickers = [], selected = null, stkSeq = 0;
  let busy = false, destroyed = false, expanded = false;
  let layer = null;   // the open drawer / text overlay (only one at a time)

  // ---------- stage ----------
  const media = isVideo
    ? h('video', { src: url, autoplay: true, loop: true, muted: true, playsinline: true, 'webkit-playsinline': true })
    : h('img', { src: url, alt: '', draggable: false });
  if (isVideo) { media.muted = true; media.setAttribute('muted', ''); }
  const mbox = h('div', { class: 'se-mbox' }, media);
  const clip = h('div', { class: 'se-clip' }, mbox);
  const textEl = h('div', { class: 'sv-overlay se-text', hidden: true, role: 'button', 'aria-label': 'تعديل النص', onclick: () => openText() });
  const stage = h('div', { class: 'se-stage' }, clip, textEl);
  const fit = () => {
    const sw = clip.clientWidth, sh = clip.clientHeight;
    const nw = media.naturalWidth || media.videoWidth, nh = media.naturalHeight || media.videoHeight;
    if (!sw || !sh || !nw || !nh) return;
    const k = Math.min(sw / nw, sh / nh);
    mbox.style.width = Math.round(nw * k) + 'px'; mbox.style.height = Math.round(nh * k) + 'px';
    stickers.forEach(paintSticker);
  };
  media.addEventListener(isVideo ? 'loadedmetadata' : 'load', fit);
  window.addEventListener('resize', fit);
  stage.addEventListener('pointerdown', (e) => { if (e.target === stage || e.target === clip || e.target === mbox || e.target === media) select(null); });
  const cssOf = (id) => (FILTERS.find((f) => f.id === id) || FILTERS[0]).css;
  const applyFilter = () => { const c = cssOf(filterId); media.style.filter = c === 'none' ? '' : c; };

  // ---------- text (stored as stories.overlay_text, shown by the viewer exactly like this) ----------
  function paintText() { textEl.hidden = !overlayText; textEl.textContent = overlayText; }

  // ---------- stickers (photos only: they are drawn into the picture when publishing) ----------
  function select(id) {
    selected = id;
    stickers.forEach((s) => s.el && s.el.classList.toggle('sel', s.id === id));
  }
  function paintSticker(s) {
    if (!s.el) return;
    const w = mbox.clientWidth || 300;
    s.el.style.left = (s.x * 100) + '%'; s.el.style.top = (s.y * 100) + '%';
    const px = Math.round(s.size * w);
    const art = s.el.firstChild;
    if (s.kind === 'url') { art.style.width = px + 'px'; art.style.height = px + 'px'; } else { art.style.fontSize = px + 'px'; }
  }
  function addSticker(item) {
    const s = { id: ++stkSeq, kind: item.url ? 'url' : 'emoji', value: item.url || item.emoji, x: 0.5, y: 0.5, size: item.url ? 0.34 : 0.26, el: null };
    const art = s.kind === 'url' ? h('img', { src: s.value, alt: '', draggable: false }) : h('span', { class: 'se-stk-emoji' }, s.value);
    const resize = (f) => (ev) => { ev.stopPropagation(); s.size = Math.max(0.08, Math.min(0.8, s.size * f)); paintSticker(s); };
    const ctl = h('div', { class: 'se-stk-ctl' },
      h('button', { type: 'button', 'aria-label': 'تصغير', onpointerdown: (e) => e.stopPropagation(), onclick: resize(0.84) }, nx('minus', 16)),
      h('button', { type: 'button', 'aria-label': 'تكبير', onpointerdown: (e) => e.stopPropagation(), onclick: resize(1.19) }, nx('plus', 16)),
      h('button', { type: 'button', 'aria-label': 'حذف الملصق', class: 'del', onpointerdown: (e) => e.stopPropagation(), onclick: (e) => { e.stopPropagation(); stickers = stickers.filter((x) => x !== s); s.el.remove(); selected = null; } }, nx('trash', 16)));
    s.el = h('div', { class: 'se-stk', role: 'img', 'aria-label': 'ملصق' }, art, ctl);
    let drag = null;
    s.el.addEventListener('pointerdown', (e) => {
      if (e.target.closest && e.target.closest('.se-stk-ctl')) return;
      select(s.id); drag = { px: e.clientX, py: e.clientY, x: s.x, y: s.y };
      try { s.el.setPointerCapture(e.pointerId); } catch { /* */ }
      e.preventDefault();
    });
    s.el.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const r = mbox.getBoundingClientRect(); if (!r.width || !r.height) return;
      s.x = Math.max(0, Math.min(1, drag.x + (e.clientX - drag.px) / r.width));
      s.y = Math.max(0, Math.min(1, drag.y + (e.clientY - drag.py) / r.height));
      paintSticker(s);
    });
    const end = () => { drag = null; };
    s.el.addEventListener('pointerup', end); s.el.addEventListener('pointercancel', end);
    stickers.push(s); mbox.append(s.el); paintSticker(s); select(s.id);
  }

  // ---------- music (stories.music_url / music_title) ----------
  const musicIn = h('input', { type: 'file', accept: 'audio/*', hidden: true, onchange: () => {
    const f = musicIn.files[0]; musicIn.value = ''; if (!f) return;
    if (!/^audio\//.test(f.type)) return toast('اختر ملفاً صوتياً', 'err');
    if (f.size > MAX_MUSIC) return toast('حجم الملف الصوتي كبير (الحد 10 ميغابايت)', 'err');
    stopMusic(); music = { file: f, title: f.name.replace(/\.[^.]+$/, '').slice(0, 60) };
    if (layer && layer.kind === 'music') openMusic();
  } });
  function stopMusic() { if (musicAudio) { try { musicAudio.pause(); } catch { /* */ } if (musicAudio.dataset.u) URL.revokeObjectURL(musicAudio.dataset.u); musicAudio = null; } }

  // ---------- layers (bottom drawers + the text screen) ----------
  function closeLayer() { if (!layer) return; if (layer.cleanup) layer.cleanup(); layer.node.remove(); layer = null; }
  function openDrawer(kind, build) {
    closeLayer();
    const body = h('div', { class: 'se-drawer', role: 'dialog' });
    const scrim = h('div', { class: 'se-scrim', onclick: closeLayer });
    const node = h('div', { class: 'se-layer' }, scrim, body);
    screen.append(node); layer = { kind, node };
    const cleanup = build(body);
    if (typeof cleanup === 'function') layer.cleanup = cleanup;
  }
  function openFilters() {
    if (isVideo) return toast(VIDEO_NOTE);
    if (!CAN_FILTER) return toast('الفلاتر غير مدعومة على هذا الجهاز', 'err');
    openDrawer('filters', (body) => {
      const row = h('div', { class: 'se-fxrow' }, FILTERS.map((f) => h('button', { type: 'button', class: 'se-fx' + (f.id === filterId ? ' on' : ''), 'aria-label': 'فلتر ' + f.name, onclick: (e) => {
        filterId = f.id; applyFilter(); row.querySelectorAll('.se-fx').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on');
      } }, h('span', { class: 'se-fx-thumb' }, h('img', { src: url, alt: '', style: { filter: f.css === 'none' ? '' : f.css } })), h('span', { class: 'se-fx-name' }, f.name))));
      body.append(h('div', { class: 'se-dh' }, h('b', null, 'الفلاتر'), h('button', { type: 'button', class: 'se-done', onclick: closeLayer }, 'تم')), row);
    });
  }
  function openStickers() {
    if (isVideo) return toast(VIDEO_NOTE);
    openDrawer('stickers', (body) => {
      const panel = stickerPanel({ onKeyboard: () => {}, onPick: (st) => { addSticker(st); closeLayer(); } });
      body.classList.add('se-drawer-stickers'); body.append(panel); panel.open();
      return () => { try { panel.close(); } catch { /* */ } };
    });
  }
  function openMusic() {
    openDrawer('music', (body) => {
      body.append(h('div', { class: 'se-dh' }, h('b', null, 'الأصوات'), h('button', { type: 'button', class: 'se-done', onclick: closeLayer }, 'تم')));
      if (!music) {
        body.append(h('button', { type: 'button', class: 'se-bigbtn', onclick: () => musicIn.click() }, nx('note', 22), 'اختيار ملف صوتي من جهازك'), h('p', { class: 'se-hint' }, 'يُشغَّل الصوت مع القصة. الحد الأقصى 10 ميغابايت.'));
        return;
      }
      const title = h('input', { class: 'se-input', value: music.title, maxlength: 60, placeholder: 'اسم المقطع', oninput: () => { music.title = title.value; } });
      const playBtn = h('button', { type: 'button', class: 'se-roundbtn', 'aria-label': 'تشغيل المعاينة' }, nx('play', 20));
      playBtn.addEventListener('click', () => {
        if (musicAudio && !musicAudio.paused) { musicAudio.pause(); clear(playBtn).append(nx('play', 20)); return; }
        if (!musicAudio) { const u = URL.createObjectURL(music.file); musicAudio = new Audio(u); musicAudio.dataset.u = u; musicAudio.onended = () => clear(playBtn).append(nx('play', 20)); }
        musicAudio.play().then(() => clear(playBtn).append(nx('pause', 20))).catch(() => toast('تعذر تشغيل الملف', 'err'));
      });
      body.append(h('div', { class: 'se-musicrow' }, playBtn, title, h('button', { type: 'button', class: 'se-roundbtn', 'aria-label': 'إزالة الصوت', onclick: () => { stopMusic(); music = null; openMusic(); } }, nx('trash', 20))),
        h('button', { type: 'button', class: 'se-linkbtn', onclick: () => musicIn.click() }, 'تغيير الملف'));
      return () => stopMusic();
    });
  }
  function openText() {
    closeLayer();
    const area = h('textarea', { class: 'se-textarea', rows: 4, maxlength: 120, placeholder: 'اكتب نصاً فوق القصة…', dir: 'rtl' }); area.value = overlayText;
    const apply = () => { overlayText = area.value.trim(); paintText(); closeLayer(); };
    const node = h('div', { class: 'se-layer se-textmode' },
      h('div', { class: 'se-textbar' },
        h('button', { type: 'button', class: 'se-done', onclick: apply }, 'تم'),
        overlayText ? h('button', { type: 'button', class: 'se-linkbtn', onclick: () => { overlayText = ''; paintText(); closeLayer(); } }, 'حذف النص') : null),
      area);
    screen.append(node); layer = { kind: 'text', node };
    setTimeout(() => { try { area.focus(); area.setSelectionRange(area.value.length, area.value.length); } catch { /* */ } }, 60);
  }

  // ---------- audience ----------
  function openSettings() {
    closeLayer();
    sheet('إعدادات القصة', (body) => {
      const box = h('div', { class: 'se-settings' });
      const paint = () => {
        clear(box);
        box.append(h('div', { class: 'muted small' }, 'من يستطيع رؤية القصة؟'),
          h('div', { class: 'chips' }, Object.entries(VIS_LABEL).map(([k, l]) => h('button', { type: 'button', class: 'chip' + (vis === k ? ' on' : ''), onclick: async () => {
            vis = k;
            if (k === 'custom') { const r = await pickPeople('اختر من يرى القصة', allowed); if (r) allowed = r; if (!allowed.size) toast('اختر شخصاً واحداً على الأقل', 'err'); }
            paint();
          } }, l + (k === 'custom' && allowed.size ? ` (${allowed.size})` : '')))),
          h('div', { class: 'muted small' }, 'يمكنك إخفاء قصصك عن أشخاص محددين من الإعدادات ← خصوصية الحالات.'));
      };
      paint(); body.append(box);
    });
  }

  // ---------- baking (photos): filter + stickers become part of the uploaded picture ----------
  const needsBake = () => !isVideo && (filterId !== 'natural' || stickers.length > 0);
  async function bakeImage() {
    const img = await loadImg(url);
    const k = Math.min(1, 1440 / Math.max(img.naturalWidth, img.naturalHeight));
    const W = Math.max(1, Math.round(img.naturalWidth * k)), H = Math.max(1, Math.round(img.naturalHeight * k));
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const css = cssOf(filterId);
    if (css !== 'none') g.filter = css;
    g.drawImage(img, 0, 0, W, H); g.filter = 'none';
    for (const s of stickers) {
      const px = s.size * W;
      if (s.kind === 'url') {
        try { const im = await loadImg(s.value, true); g.drawImage(im, s.x * W - px / 2, s.y * H - px / 2, px, px); } catch { toast('تعذر إضافة أحد الملصقات المصوّرة', 'err'); }
      } else {
        g.font = Math.round(px) + 'px "Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(s.value, s.x * W, s.y * H + px * 0.06);
      }
    }
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) throw new Error('تعذر تجهيز الصورة');
    return new File([blob], 'story.jpg', { type: 'image/jpeg' });
  }

  // ---------- save to device (only where the platform can really do it) ----------
  const canSave = () => !NATIVE() || (typeof navigator.canShare === 'function' && typeof navigator.share === 'function');
  async function saveToDevice() {
    if (busy) return;
    try {
      let f = file;
      if (needsBake()) f = await bakeImage();
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [f] })) {
        try { await navigator.share({ files: [f] }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
      }
      const a = h('a', { href: URL.createObjectURL(f), download: 'NEXORA_story.' + (f.type.indexOf('video') === 0 ? (f.type.split('/')[1] || 'mp4').split(';')[0].replace('quicktime', 'mov') : 'jpg') });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      toast('تم تجهيز الملف للحفظ', 'ok');
    } catch (e) { toast(e.message || 'تعذر الحفظ', 'err'); }
  }

  // ---------- publish ----------
  const busyLabel = h('div', { class: 'se-busy-label' }, 'جارٍ النشر…');
  const busyBar = h('i');
  const busyEl = h('div', { class: 'se-busy' }, h('div', { class: 'se-spin' }), busyLabel, h('div', { class: 'se-progress' }, busyBar));
  const progress = (label, pct) => { busyLabel.textContent = label; busyBar.style.width = pct + '%'; };
  async function publish(visibility, audience) {
    if (busy) return;
    if (!feature('stories')) return toast('الحالات متوقفة حالياً', 'err');
    if (visibility === 'custom' && !audience.size) { toast('اختر الأشخاص الذين يرون القصة', 'err'); openSettings(); return; }
    closeLayer(); busy = true; screen.classList.add('busy'); progress('جارٍ التجهيز…', 8);
    try {
      let upload = file;
      if (needsBake()) { progress('جارٍ تجهيز الصورة…', 15); upload = await bakeImage(); }
      progress('جارٍ رفع القصة…', 30);
      const up = await uploadMedia('stories', upload, { onProgress: (f) => progress('جارٍ رفع القصة…', 30 + Math.round(f * 45)) });
      const row = { author_id: state.me.id, visibility, kind: 'media', media_url: up.url, media_type: up.type, caption: '', overlay_text: overlayText || null };
      if (music) {
        progress('جارٍ رفع الصوت…', 78);
        const ext = (music.file.type.split('/')[1] || 'mp3').replace('mpeg', 'mp3').replace('x-m4a', 'm4a').split(';')[0];
        row.music_url = await uploadAudio('stories', music.file, ext); row.music_title = music.title || null;
      }
      progress('جارٍ النشر…', 90);
      const created = await sb.from('stories').insert(row).select('id');
      const sid = created && created[0] && created[0].id;
      if (visibility === 'custom' && sid) await sb.from('story_allowed').insert([...audience].map((u) => ({ story_id: sid, user_id: u })));
      progress('تم', 100);
      toast('تمت إضافة الحالة', 'ok');
      destroy(); location.hash = '#/home';
    } catch (e) {
      toast((e && e.message) || 'تعذر نشر القصة', 'err');
      busy = false; screen.classList.remove('busy');
    }
  }
  // «الأصدقاء المقربون»: the app has no stored close-friends list, so this uses the existing "specific people" audience.
  // The chosen list is remembered on this device and always shown before publishing, so you see who will get the story.
  async function toCloseFriends() {
    if (busy) return;
    const r = await pickPeople('الأصدقاء المقربون', readCloseFriends());
    if (!r) return;
    if (!r.size) return toast('اختر صديقاً واحداً على الأقل', 'err');
    writeCloseFriends(r);
    publish('custom', r);
  }

  // ---------- leaving ----------
  const dirty = () => !!(overlayText || music || stickers.length || filterId !== 'natural');
  async function leave() {
    if (busy) return;
    if (layer) { closeLayer(); return; }
    if (dirty() && !(await confirmBox('تجاهل التعديلات والعودة؟', 'تجاهل', true))) return;
    destroy();
    if (onExit) onExit(); else if (history.length > 1) history.back(); else location.hash = '#/home';
  }

  // ---------- chrome ----------
  const tool = (id, label, ico, run, { off = false } = {}) => h('button', { type: 'button', class: 'se-tool' + (off ? ' off' : ''), 'data-tool': id, 'aria-label': label, 'aria-disabled': off ? 'true' : null, onclick: run },
    h('span', { class: 'se-ic' }, nx(ico, 30)), h('span', { class: 'se-lbl' }, label));
  const tools = h('div', { class: 'se-tools' });
  const moreBtn = h('button', { type: 'button', class: 'se-more', 'aria-label': 'عرض الأدوات', 'aria-expanded': 'false', onclick: () => { expanded = !expanded; paintTools(); } });
  function paintTools() {
    clear(tools); tools.classList.toggle('open', expanded);
    tools.append(
      tool('settings', 'الإعدادات', 'sun', openSettings),
      tool('text', 'نص', 'aa', () => openText()),
      tool('stickers', 'ملصقات', 'sticker', openStickers, { off: isVideo }),
      tool('music', 'الأصوات', 'note', openMusic),
      tool('filters', 'فلاتر', 'filters', openFilters, { off: isVideo || !CAN_FILTER }),
      expanded && canSave() ? tool('save', 'حفظ', 'download', saveToDevice) : null);
    clear(moreBtn).append(nx(expanded ? 'chevu' : 'chevd', 28));
    moreBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false'); moreBtn.setAttribute('aria-label', expanded ? 'إخفاء أسماء الأدوات' : 'عرض أسماء الأدوات');
    tools.append(moreBtn);
  }
  const back = h('button', { type: 'button', class: 'se-back', 'aria-label': 'رجوع', onclick: leave }, nx('arrowr', 30));
  const storyPill = h('button', { type: 'button', class: 'se-pill story', 'aria-label': 'نشر في قصتك', onclick: () => publish(vis, allowed) },
    h('span', { class: 'se-ava' }, h('span', { class: 'se-ava-in' }, avatar(state.me, 26))), h('span', null, 'قصتك'));
  const cfPill = h('button', { type: 'button', class: 'se-pill close', 'aria-label': 'نشر للأصدقاء المقربين', onclick: toCloseFriends },
    h('span', { class: 'se-star' }, nx('starfill', 17)), h('span', null, 'الأصدقاء المقربون'));
  const bottom = h('div', { class: 'se-bottom' }, storyPill, cfPill);
  stage.append(back, tools);
  const screen = h('div', { class: 'se-screen', role: 'dialog', 'aria-label': 'محرر القصة' }, stage, bottom, busyEl, musicIn);
  document.body.append(screen);
  paintTools(); paintText(); applyFilter();
  // The pill labels must never be cut off, whatever Arabic font the phone uses: shrink the text until it fits.
  const fitPills = () => {
    [storyPill, cfPill].forEach((p) => {
      const t = p.lastElementChild; p.style.fontSize = '';
      let fs = parseFloat(getComputedStyle(p).fontSize) || 16.5;
      while (t.scrollWidth > t.clientWidth + 1 && fs > 11.5) { fs -= 0.5; p.style.fontSize = fs + 'px'; }
    });
  };
  fitPills(); window.addEventListener('resize', fitPills);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (!destroyed) fitPills(); });

  function destroy() {
    if (destroyed) return; destroyed = true;
    closeLayer(); stopMusic();
    window.removeEventListener('resize', fit); window.removeEventListener('resize', fitPills);
    try { URL.revokeObjectURL(url); } catch { /* */ }
    screen.remove();
  }
  return { destroy, el: screen };
}
