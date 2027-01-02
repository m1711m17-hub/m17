import { h, clear, toast, avatar, sheet, confirmBox } from '../lib/dom.js';
import { sb, state, uploadMedia, uploadAudio, feature } from '../api.js';
import { nx } from '../lib/nx-icons.js';
import { VIS_LABEL } from './stories.js';
import { pickPeople } from './people.js';
import { stickerPanel } from './stickers.js';
import { FILTERS, filterCss, TEMPLATES, tplById, createFxBox, drawFramed, FRAME_W, FRAME_H, EMOJI_FONT, MAX_STK } from '../lib/story-fx.js';
import { soundLine, soundCleanTitle } from '../lib/sound-lib.js';
import { openSoundPicker } from '../lib/sound-picker.js';

// Story editor shown right after a photo/video is chosen for a story (home "+", camera «قصتك», gallery).
// Layout follows the reference screens: dark rounded canvas, tool column on the left (collapsible, with labels),
// back arrow on the right, and two pills at the bottom: «قصتك» and «الأصدقاء المقربون».
// Every tool does something real with the data the app already has — see the comments on each tool.
//   photos : filter, template and stickers are baked into the uploaded JPEG
//   videos : a phone cannot re-encode a video, so the choice is stored in stories.overlay_data and the viewer draws it live

const CAN_FILTER = (() => { try { const c = document.createElement('canvas').getContext('2d'); return !!c && 'filter' in c; } catch { return false; } })();
const NATIVE = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const MAX_MUSIC = 10 * 1024 * 1024;
const AUDIENCES = Object.entries(VIS_LABEL).concat([['close', 'الأصدقاء المقربون']]);
const NO_TABLE = /close_friends|schema cache|does not exist|relation/i;

const loadImg = (src, cors) => new Promise((resolve, reject) => {
  const i = new Image(); if (cors) i.crossOrigin = 'anonymous';
  i.onload = () => resolve(i); i.onerror = () => reject(new Error('تعذر تحميل الصورة')); i.src = src;
});
// First frame of a video as a small picture (used for the filter / template thumbnails). null = could not be decoded.
function posterOf(src) {
  return new Promise((resolve) => {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
    let fin = false;
    const done = (val) => { if (fin) return; fin = true; clearTimeout(timer); try { v.removeAttribute('src'); v.load(); } catch { /* */ } resolve(val); };
    const timer = setTimeout(() => done(null), 5000);
    v.addEventListener('loadeddata', () => { try { v.currentTime = Math.min(0.1, (v.duration || 1) / 2); } catch { /* */ } });
    v.addEventListener('seeked', () => {
      try {
        const k = 200 / Math.max(v.videoWidth, v.videoHeight, 1), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(v.videoWidth * k)); c.height = Math.max(1, Math.round(v.videoHeight * k));
        c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); done(c.toDataURL('image/jpeg', 0.72));
      } catch { done(null); }
    });
    v.addEventListener('error', () => done(null));
    v.src = src;
  });
}

// `sound`: a sound of the library (public.sounds row) to start with — used by «النشر إلى قصة» on the sound page.
// music = { file, title } for a file from the phone, or { file: null, url, title } for a library sound (its file is already online).
export function openStoryEditor({ file, onExit, onPublished, sound = null } = {}) {
  const isVideo = /^video\//.test(file.type);
  const url = URL.createObjectURL(file);
  let filterId = 'natural', tplId = 'none', overlayText = '', musicAudio = null;
  let music = sound && sound.audio_url ? { file: null, url: sound.audio_url, title: soundCleanTitle(soundLine(sound)), sound } : null;
  const presetMusic = music; // arriving with a sound is not an "edit": leaving with only that sound chosen does not ask to confirm
  let vis = ['everyone', 'followers', 'custom'].includes(state.me?.story_default) ? state.me.story_default : 'everyone';
  let allowed = new Set(), closeSet = null;
  let stickers = [], selected = null, stkSeq = 0, posterP = null;
  let busy = false, destroyed = false, expanded = false;
  let layer = null;   // the open drawer / text overlay (only one at a time)

  // ---------- stage ----------
  const media = isVideo
    ? h('video', { src: url, autoplay: true, loop: true, muted: true, playsinline: true, 'webkit-playsinline': true })
    : h('img', { src: url, alt: '', draggable: false });
  if (isVideo) { media.muted = true; media.setAttribute('muted', ''); }
  const fx = createFxBox(media, { stickerLayer: false });
  const mbox = fx.box; mbox.classList.add('se-mbox');
  const clip = h('div', { class: 'se-clip' }, mbox);
  const textEl = h('div', { class: 'sv-overlay se-text', hidden: true, role: 'button', 'aria-label': 'تعديل النص', onclick: () => openText() });
  const stage = h('div', { class: 'se-stage' }, clip, textEl);
  const fit = () => {
    const w = fx.layout(clip.clientWidth, clip.clientHeight, media.naturalWidth || media.videoWidth, media.naturalHeight || media.videoHeight, tplById(tplId));
    if (w) stickers.forEach(paintSticker);
  };
  media.addEventListener(isVideo ? 'loadedmetadata' : 'load', fit);
  window.addEventListener('resize', fit);
  stage.addEventListener('pointerdown', (e) => { if (e.target === stage || e.target === clip || e.target === mbox || e.target === fx.holder || e.target === media) select(null); });
  const applyFilter = () => fx.setFilter(filterCss(filterId));
  const applyTemplate = () => { fx.setBlur(!!tplById(tplId).blur && !isVideo, url); applyFilter(); fit(); };

  // ---------- text (stored as stories.overlay_text, shown by the viewer exactly like this) ----------
  function paintText() { textEl.hidden = !overlayText; textEl.textContent = overlayText; }

  // ---------- stickers: photos get them baked in, videos get them drawn live by the viewer ----------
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
    if (stickers.length >= MAX_STK) return toast('الحد الأقصى ' + MAX_STK + ' ملصقاً للقصة الواحدة', 'err');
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
  const thumbSrc = () => { if (!isVideo) return Promise.resolve(url); posterP = posterP || posterOf(url); return posterP; };
  function openFilters() {
    if (!isVideo && !CAN_FILTER) return toast('الفلاتر غير مدعومة على هذا الجهاز', 'err');
    openDrawer('filters', (body) => {
      const imgs = [];
      const row = h('div', { class: 'se-fxrow' }, FILTERS.map((f) => {
        const im = h('img', { alt: '', style: { filter: f.css === 'none' ? '' : f.css } }); imgs.push(im);
        return h('button', { type: 'button', class: 'se-fx' + (f.id === filterId ? ' on' : ''), 'aria-label': 'فلتر ' + f.name, onclick: (e) => {
          filterId = f.id; applyFilter(); row.querySelectorAll('.se-fx').forEach((b) => b.classList.remove('on')); e.currentTarget.classList.add('on');
        } }, h('span', { class: 'se-fx-thumb' }, im), h('span', { class: 'se-fx-name' }, f.name));
      }));
      thumbSrc().then((src) => { if (src && row.isConnected) imgs.forEach((im) => { im.src = src; }); });
      body.append(h('div', { class: 'se-dh' }, h('b', null, 'الفلاتر'), h('button', { type: 'button', class: 'se-done', onclick: closeLayer }, 'تم')), row);
    });
  }
  function miniFrame(t, src) {
    const im = h('img', { src, alt: '', draggable: false });
    const f = createFxBox(im, { stickerLayer: false });
    if (t.id === 'none') { f.box.style.width = '54px'; f.box.style.height = '96px'; f.box.style.background = '#0d0d0d'; im.style.objectFit = 'contain'; }
    else { f.setBlur(!!t.blur, src); f.layout(54, 96, FRAME_W, FRAME_H, t); }
    return f.box;
  }
  function openTemplates() {
    openDrawer('templates', (body) => {
      const list = TEMPLATES.filter((t) => !(isVideo && t.photoOnly));
      const row = h('div', { class: 'se-fxrow' });
      const btns = list.map((t) => {
        const thumb = h('span', { class: 'se-tpl-thumb' });
        const b = h('button', { type: 'button', class: 'se-tpl' + (t.id === tplId ? ' on' : ''), 'data-tpl': t.id, 'aria-label': 'قالب ' + t.name, onclick: () => {
          tplId = t.id; applyTemplate(); row.querySelectorAll('.se-tpl').forEach((x) => x.classList.remove('on')); b.classList.add('on');
        } }, thumb, h('span', { class: 'se-fx-name' }, t.name));
        b.thumb = thumb; b.tpl = t; return b;
      });
      row.append(...btns);
      thumbSrc().then((src) => { if (src && row.isConnected) btns.forEach((b) => b.thumb.append(miniFrame(b.tpl, src))); });
      body.append(h('div', { class: 'se-dh' }, h('b', null, 'القوالب'), h('button', { type: 'button', class: 'se-done', onclick: closeLayer }, 'تم')), row);
    });
  }
  function openStickers() {
    openDrawer('stickers', (body) => {
      const panel = stickerPanel({ onKeyboard: () => {}, onPick: (st) => { addSticker(st); closeLayer(); } });
      body.classList.add('se-drawer-stickers'); body.append(panel); panel.open();
      return () => { try { panel.close(); } catch { /* */ } };
    });
  }
  // the sounds library (same sheet as the camera): picking a sound sets it as the story's music
  function openLibrary() {
    openSoundPicker({
      currentId: music && music.sound ? music.sound.id : null,
      onPick: (s) => { stopMusic(); music = { file: null, url: s.audio_url, title: soundCleanTitle(soundLine(s)), sound: s }; },
      onUpload: () => musicIn.click(),
      onClose: () => { if (!destroyed && music && layer && layer.kind === 'music') openMusic(); },
    });
  }
  function openMusic() {
    openDrawer('music', (body) => {
      body.append(h('div', { class: 'se-dh' }, h('b', null, 'الأصوات'), h('button', { type: 'button', class: 'se-done', onclick: closeLayer }, 'تم')));
      if (!music) {
        body.append(h('button', { type: 'button', class: 'se-bigbtn', 'data-act': 'library', onclick: openLibrary }, nx('note', 22), 'مكتبة الأصوات'),
          h('button', { type: 'button', class: 'se-linkbtn', 'data-act': 'device', onclick: () => musicIn.click() }, 'أو اختيار ملف صوتي من جهازك'),
          h('p', { class: 'se-hint' }, 'يُشغَّل الصوت مع القصة. الحد الأقصى لملف الجهاز 10 ميغابايت.'));
        return;
      }
      const title = h('input', { class: 'se-input', value: music.title, maxlength: 60, placeholder: 'اسم المقطع', oninput: () => { music.title = title.value; } });
      const playBtn = h('button', { type: 'button', class: 'se-roundbtn', 'aria-label': 'تشغيل المعاينة' }, nx('play', 20));
      playBtn.addEventListener('click', () => {
        if (musicAudio && !musicAudio.paused) { musicAudio.pause(); clear(playBtn).append(nx('play', 20)); return; }
        if (!musicAudio) {
          const u = music.file ? URL.createObjectURL(music.file) : music.url;
          musicAudio = new Audio(u); if (music.file) musicAudio.dataset.u = u;
          musicAudio.onended = () => clear(playBtn).append(nx('play', 20));
        }
        musicAudio.play().then(() => clear(playBtn).append(nx('pause', 20))).catch(() => toast('تعذر تشغيل الملف', 'err'));
      });
      body.append(h('div', { class: 'se-musicrow' }, playBtn, title, h('button', { type: 'button', class: 'se-roundbtn', 'aria-label': 'إزالة الصوت', onclick: () => { stopMusic(); music = null; openMusic(); } }, nx('trash', 20))),
        h('button', { type: 'button', class: 'se-linkbtn', 'data-act': 'library', onclick: openLibrary }, 'تغيير الصوت من المكتبة'),
        h('button', { type: 'button', class: 'se-linkbtn', 'data-act': 'device', onclick: () => musicIn.click() }, 'اختيار ملف من جهازك'));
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

  // ---------- close friends: the real list lives in the close_friends table (only its owner can read it) ----------
  async function loadCloseFriends() {
    if (closeSet) return closeSet;
    const rows = await sb.from('close_friends').select('friend_id').eq('owner_id', state.me.id).limit(5000);
    closeSet = new Set(rows.map((r) => r.friend_id));
    return closeSet;
  }
  async function saveCloseFriends(next) {
    const prev = await loadCloseFriends();
    const add = [...next].filter((x) => !prev.has(x)), del = [...prev].filter((x) => !next.has(x));
    if (add.length) await sb.from('close_friends').insert(add.map((f) => ({ owner_id: state.me.id, friend_id: f })));
    if (del.length) await sb.from('close_friends').delete().eq('owner_id', state.me.id).in('friend_id', del);
    closeSet = new Set(next);
  }
  const cfError = (e) => toast(NO_TABLE.test((e && e.message) || '') ? 'قائمة الأصدقاء المقربين غير جاهزة على الخادم بعد' : ((e && e.message) || 'تعذر الوصول لقائمة الأصدقاء المقربين'), 'err');
  async function editCloseFriends() {
    let cur;
    try { cur = await loadCloseFriends(); } catch (e) { cfError(e); return false; }
    const r = await pickPeople('الأصدقاء المقربون', new Set(cur));
    if (!r) return false;
    try { await saveCloseFriends(r); toast('تم حفظ قائمة الأصدقاء المقربين', 'ok'); return true; } catch (e) { cfError(e); return false; }
  }
  // true when there is a non-empty list to publish to (asks the owner to pick the first friends when it is empty)
  async function ensureCloseList() {
    try { await loadCloseFriends(); } catch (e) { cfError(e); return false; }
    if (!closeSet.size) { if (!(await editCloseFriends())) return false; }
    if (!closeSet.size) { toast('اختر صديقاً واحداً على الأقل', 'err'); return false; }
    return true;
  }

  // ---------- audience ----------
  function openSettings() {
    closeLayer();
    sheet('إعدادات القصة', (body) => {
      const box = h('div', { class: 'se-settings' });
      const paint = () => {
        clear(box);
        box.append(h('div', { class: 'muted small' }, 'من يستطيع رؤية القصة؟'),
          h('div', { class: 'chips' }, AUDIENCES.map(([k, l]) => h('button', { type: 'button', class: 'chip' + (vis === k ? ' on' : ''), 'data-vis': k, onclick: async () => {
            const prev = vis; vis = k;
            if (k === 'custom') { const r = await pickPeople('اختر من يرى القصة', allowed); if (r) allowed = r; if (!allowed.size) toast('اختر شخصاً واحداً على الأقل', 'err'); }
            if (k === 'close' && !(await ensureCloseList())) vis = prev;
            paint();
          } }, l + (k === 'custom' && allowed.size ? ` (${allowed.size})` : '') + (k === 'close' && closeSet && closeSet.size ? ` (${closeSet.size})` : '')))),
          vis === 'close' ? h('button', { type: 'button', class: 'se-linkbtn', onclick: async () => { await editCloseFriends(); paint(); } }, 'تعديل قائمة الأصدقاء المقربين') : null,
          h('div', { class: 'muted small' }, 'يمكنك إخفاء قصصك عن أشخاص محددين من الإعدادات ← خصوصية الحالات.'));
      };
      paint(); body.append(box);
    });
  }

  // ---------- baking (photos): filter + template + stickers become part of the uploaded picture ----------
  const needsBake = () => !isVideo && (filterId !== 'natural' || tplId !== 'none' || stickers.length > 0);
  async function bakeImage() {
    const img = await loadImg(url);
    const tpl = tplById(tplId), framed = tpl.id !== 'none';
    let W, H;
    if (framed) { W = FRAME_W; H = FRAME_H; }
    else {
      const k = Math.min(1, 1440 / Math.max(img.naturalWidth, img.naturalHeight));
      W = Math.max(1, Math.round(img.naturalWidth * k)); H = Math.max(1, Math.round(img.naturalHeight * k));
    }
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const css = filterCss(filterId);
    if (framed) drawFramed(g, W, H, tpl, img, css);
    else { if (css !== 'none') g.filter = css; g.drawImage(img, 0, 0, W, H); g.filter = 'none'; }
    for (const s of stickers) {
      const px = s.size * W;
      if (s.kind === 'url') {
        try { const im = await loadImg(s.value, true); g.drawImage(im, s.x * W - px / 2, s.y * H - px / 2, px, px); } catch { toast('تعذر إضافة أحد الملصقات المصوّرة', 'err'); }
      } else {
        g.font = Math.round(px) + 'px ' + EMOJI_FONT;
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(s.value, s.x * W, s.y * H + px * 0.06);
      }
    }
    const blob = await new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.92));
    if (!blob) throw new Error('تعذر تجهيز الصورة');
    return new File([blob], 'story.jpg', { type: 'image/jpeg' });
  }
  // What the viewer must draw over a VIDEO story (null = nothing to draw).
  const r3 = (n) => Math.round(n * 1000) / 1000;
  function overlayPayload() {
    if (!isVideo) return null;
    const stk = stickers.map((s) => (s.kind === 'url' ? { u: s.value, x: r3(s.x), y: r3(s.y), s: r3(s.size) } : { e: s.value, x: r3(s.x), y: r3(s.y), s: r3(s.size) }));
    if (filterId === 'natural' && tplId === 'none' && !stk.length) return null;
    return { v: 1, filter: filterId, tpl: tplId, stk };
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
      toast(isVideo && overlayPayload() ? 'حُفظ الفيديو الأصلي. الفلاتر والملصقات تظهر داخل القصة فقط' : 'تم تجهيز الملف للحفظ', 'ok');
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
    if (visibility === 'close' && !(audience && audience.size)) { toCloseFriends(); return; }
    if (visibility === 'custom' && !audience.size) { toast('اختر الأشخاص الذين يرون القصة', 'err'); openSettings(); return; }
    closeLayer(); busy = true; screen.classList.add('busy'); progress('جارٍ التجهيز…', 8);
    try {
      let upload = file;
      if (needsBake()) { progress('جارٍ تجهيز الصورة…', 15); upload = await bakeImage(); }
      progress('جارٍ رفع القصة…', 30);
      const up = await uploadMedia('stories', upload, { onProgress: (f) => progress('جارٍ رفع القصة…', 30 + Math.round(f * 45)) });
      const row = { author_id: state.me.id, visibility, kind: 'media', media_url: up.url, media_type: up.type, caption: '', overlay_text: overlayText || null };
      const ov = overlayPayload(); if (ov) row.overlay_data = ov;
      if (music) {
        if (music.file) {
          progress('جارٍ رفع الصوت…', 78);
          const ext = (music.file.type.split('/')[1] || 'mp3').replace('mpeg', 'mp3').replace('x-m4a', 'm4a').split(';')[0];
          row.music_url = await uploadAudio('stories', music.file, ext);
        } else row.music_url = music.url; // a library sound is already online
        row.music_title = (music.title || '').slice(0, 80) || null;
      }
      progress('جارٍ النشر…', 90);
      const created = await sb.from('stories').insert(row).select('id');
      const sid = created && created[0] && created[0].id;
      if (visibility === 'custom' && sid) await sb.from('story_allowed').insert([...audience].map((u) => ({ story_id: sid, user_id: u })));
      progress('تم', 100);
      toast('تمت إضافة الحالة', 'ok');
      destroy(); if (onPublished) onPublished(); location.hash = '#/home';
    } catch (e) {
      toast((e && e.message) || 'تعذر نشر القصة', 'err');
      busy = false; screen.classList.remove('busy');
    }
  }
  // «الأصدقاء المقربون»: publishes to the saved close-friends list (visibility 'close' — the server checks the list itself).
  async function toCloseFriends() {
    if (busy) return;
    if (!(await ensureCloseList())) return;
    sheet('الأصدقاء المقربون', (body, close) => {
      body.append(h('div', { class: 'se-cf' },
        h('div', { class: 'se-cf-ico' }, nx('starfill', 26)),
        h('p', null, `ستُنشر القصة لـ ${closeSet.size} من أصدقائك المقربين فقط.`),
        h('button', { type: 'button', class: 'btn primary', 'data-act': 'publish', onclick: () => { close(); publish('close', closeSet); } }, 'نشر الآن'),
        h('button', { type: 'button', class: 'btn ghost', 'data-act': 'edit', onclick: async () => { close(); if ((await editCloseFriends()) && closeSet.size) toCloseFriends(); } }, 'تعديل القائمة')));
    });
  }

  // ---------- leaving ----------
  const dirty = () => !!(overlayText || (music && music !== presetMusic) || (presetMusic && !music) || stickers.length || filterId !== 'natural' || tplId !== 'none');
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
    // like the reference: five tools while collapsed; «القوالب» and «حفظ» show up next to their names once expanded
    tools.append(
      tool('settings', 'الإعدادات', 'sun', openSettings),
      tool('text', 'نص', 'aa', () => openText()),
      tool('stickers', 'ملصقات', 'sticker', openStickers),
      tool('music', 'الأصوات', 'note', openMusic),
      tool('filters', 'فلاتر', 'filters', openFilters, { off: !isVideo && !CAN_FILTER }),
      expanded ? tool('templates', 'القوالب', 'templates', openTemplates) : null,
      expanded && canSave() ? tool('save', 'حفظ', 'download', saveToDevice) : null);
    clear(moreBtn).append(nx(expanded ? 'chevu' : 'chevd', 28));
    moreBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false'); moreBtn.setAttribute('aria-label', expanded ? 'إخفاء أسماء الأدوات' : 'عرض أسماء الأدوات');
    tools.append(moreBtn);
  }
  const back = h('button', { type: 'button', class: 'se-back', 'aria-label': 'رجوع', onclick: leave }, nx('arrowr', 30));
  const storyPill = h('button', { type: 'button', class: 'se-pill story', 'aria-label': 'نشر في قصتك', onclick: () => publish(vis, vis === 'close' ? closeSet : allowed) },
    h('span', { class: 'se-ava' }, h('span', { class: 'se-ava-in' }, avatar(state.me, 26))), h('span', null, 'قصتك'));
  const cfPill = h('button', { type: 'button', class: 'se-pill close', 'aria-label': 'نشر للأصدقاء المقربين', onclick: toCloseFriends },
    h('span', { class: 'se-star' }, nx('starfill', 17)), h('span', null, 'الأصدقاء المقربون'));
  const bottom = h('div', { class: 'se-bottom' }, storyPill, cfPill);
  stage.append(back, tools);
  const screen = h('div', { class: 'se-screen', role: 'dialog', 'aria-label': 'محرر القصة' }, stage, bottom, busyEl, musicIn);
  screen.addEventListener('m17:back', () => { if (!destroyed) leave(); }); // Android back button = the arrow (app.js picks the top-most screen)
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
