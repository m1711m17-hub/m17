// NEXORA sound picker — the bottom sheet of the camera («الأصوات»): tabs المشهور / اختارنا لك / المفضلات / الأحدث, search,
// a save (favourite) button and a trim button on the selected sound, and «رفع صوت من الجهاز».
// It is also used from the sound page (mode 'browse'): tapping a sound opens that sound's page instead of selecting it.
import { h, toast, avatar } from './dom.js';
import { nx } from './nx-icons.js';
import {
  SOUND_TABS, listSounds, setSoundSaved, soundPreview, soundRowTitle, soundArtist, postsLabel, fmtSoundDur, eqBars, soundsErrorText,
} from './sound-lib.js';

const PAGE = 30;

/** the round/square cover of a sound: the maker's avatar (or a note when there is none) */
export function soundCover(s, size = 49) {
  const box = h('span', { class: 'snp-cov', style: { width: size + 'px', height: size + 'px' } });
  if (s.cover_url) box.append(h('img', { src: s.cover_url, alt: '', loading: 'lazy' }));
  else if (s.creator_avatar || s.creator_name || s.creator_username) box.append(avatar({ avatar_url: s.creator_avatar, display_name: s.creator_name, username: s.creator_username }, size));
  else box.append(nx('sdCover', Math.round(size * 0.5)));
  return box;
}

/**
 * opens the sheet. Returns close().
 *  mode 'pick'   : a tap selects the sound (and plays it); onPick(sound) is called at once
 *  mode 'browse' : a tap calls onPick(sound) and closes (used to open a sound's page)
 *  onUpload      : when given, a «رفع صوت من الجهاز» row is shown
 *  onTrim(sound) : when given, the selected sound shows a scissors button
 */
export function openSoundPicker({ currentId = null, mode = 'pick', onPick, onUpload, onTrim, onClose, startSearch = false } = {}) {
  let tab = 'popular', q = '', items = [], loading = false, done = false, failed = null, token = 0, closed = false;
  let selId = currentId, searching = false, dragY = 0, dragging = false, dragStart = 0;
  let debounce = 0;

  const tabBtns = SOUND_TABS.map(([k, label]) => h('button', {
    class: 'snp-tab' + (k === tab ? ' on' : ''), type: 'button', role: 'tab', 'aria-selected': k === tab ? 'true' : 'false', 'data-tab': k,
    onclick: () => setTab(k),
  }, h('span', null, label)));
  const tabsEl = h('div', { class: 'snp-tabs', role: 'tablist' }, ...tabBtns);
  const searchBtn = h('button', { class: 'snp-srch', type: 'button', 'aria-label': 'بحث عن صوت', onclick: () => toggleSearch(true) }, nx('rvSearch', 22));
  const input = h('input', { class: 'snp-input', type: 'search', placeholder: 'ابحث عن صوت أو فنان', enterkeyhint: 'search', autocomplete: 'off', maxlength: 60, 'aria-label': 'بحث' });
  const cancelBtn = h('button', { class: 'snp-cancel', type: 'button', onclick: () => toggleSearch(false) }, 'إلغاء');
  const headTabs = h('div', { class: 'snp-head' }, tabsEl, searchBtn);
  const headSearch = h('div', { class: 'snp-head snp-head-s', hidden: true }, h('span', { class: 'snp-srch-ic' }, nx('rvSearch', 20)), input, cancelBtn);
  const list = h('div', { class: 'snp-list', role: 'list' });
  const grab = h('div', { class: 'snp-grab', 'aria-hidden': 'true' }, h('i'));
  const sheetEl = h('div', { class: 'snp-sheet' }, grab, headTabs, headSearch, list);
  const el = h('div', { class: 'snp-screen', role: 'dialog', 'aria-label': 'الأصوات' }, h('div', { class: 'snp-bd', onclick: () => close() }), sheetEl);
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add('in'));

  // ---------- drag the handle down to close ----------
  const startDrag = (e) => { dragging = true; dragStart = e.clientY; dragY = 0; sheetEl.style.transition = 'none'; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* */ } };
  const moveDrag = (e) => { if (!dragging) return; dragY = Math.max(0, e.clientY - dragStart); sheetEl.style.transform = 'translateY(' + dragY + 'px)'; };
  const endDrag = () => {
    if (!dragging) return; dragging = false; sheetEl.style.transition = '';
    if (dragY > 90) close(); else sheetEl.style.transform = '';
  };
  for (const z of [grab, headTabs]) { z.addEventListener('pointerdown', (e) => { if (e.target.closest('button, input')) return; startDrag(e); }); z.addEventListener('pointermove', moveDrag); z.addEventListener('pointerup', endDrag); z.addEventListener('pointercancel', endDrag); }

  // ---------- tabs / search ----------
  function setTab(k) {
    if (k === tab && !searching) return;
    tab = k;
    tabBtns.forEach((b) => { const on = b.dataset.tab === k; b.classList.toggle('on', on); b.setAttribute('aria-selected', on ? 'true' : 'false'); });
    load(true);
  }
  function toggleSearch(on) {
    searching = on; headTabs.hidden = on; headSearch.hidden = !on; sheetEl.classList.toggle('srch', on);
    if (on) { setTimeout(() => input.focus(), 30); }
    else { input.value = ''; if (q) { q = ''; load(true); } }
  }
  input.addEventListener('input', () => {
    clearTimeout(debounce);
    debounce = setTimeout(() => { const v = input.value.trim(); if (v !== q) { q = v; load(true); } }, 350);
  });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(debounce); const v = input.value.trim(); if (v !== q) { q = v; load(true); } input.blur(); } });

  // ---------- loading ----------
  async function load(reset) {
    if (closed) return;
    if (reset) { token++; items = []; done = false; failed = null; loading = false; paint(); }
    if (loading || done) return;
    loading = true; failed = null; const my = token; paintFoot();
    try {
      const rows = await listSounds({ tab: q ? 'popular' : tab, q, limit: PAGE, offset: items.length });
      if (my !== token || closed) return;
      items.push(...rows); done = rows.length < PAGE;
    } catch (e) {
      if (my !== token || closed) return;
      failed = e;
    }
    loading = false; paint();
  }

  // ---------- painting ----------
  const foot = h('div', { class: 'snp-foot' });
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((es) => { if (es.some((x) => x.isIntersecting) && items.length) load(false); }, { root: list, rootMargin: '200px' }) : null;
  function paintFoot() {
    foot.replaceChildren();
    if (loading) foot.append(h('div', { class: 'snp-spin', role: 'status', 'aria-label': 'جارٍ التحميل' }));
    else if (failed) foot.append(h('div', { class: 'snp-msg' }, h('p', null, 'تعذّر تحميل الأصوات: ' + soundsErrorText(failed)), h('button', { class: 'snp-retry', type: 'button', onclick: () => load(false) }, 'إعادة المحاولة')));
  }
  function emptyText() {
    if (q) return 'ما في أصوات تطابق «' + q + '»';
    if (tab === 'favorites') return 'ما عندك أصوات محفوظة بعد. اضغط على علامة الحفظ بجانب أي صوت ليظهر هنا.';
    return 'ما في أصوات بعد. سجّل فيديو أو ارفع صوتاً ليظهر هنا.';
  }
  function paint() {
    list.replaceChildren();
    if (onUpload && !q) {
      list.append(h('button', { class: 'snp-up', type: 'button', onclick: () => { close(); onUpload(); } },
        h('span', { class: 'snp-up-ic' }, nx('upload', 22)),
        h('span', { class: 'snp-txt' }, h('b', { class: 'snp-t' }, 'رفع صوت من الجهاز'), h('span', { class: 'snp-m' }, 'ملف صوتي حتى 10 ميغابايت'))));
    }
    items.forEach((s) => list.append(rowFor(s)));
    if (!items.length && !loading && !failed) list.append(h('div', { class: 'snp-empty' }, h('span', { class: 'snp-empty-ic' }, nx('note', 30)), h('p', null, emptyText())));
    list.append(foot); paintFoot();
    if (io) { io.disconnect(); io.observe(foot); }
  }

  function metaOf(s) {
    const parts = [];
    const d = fmtSoundDur(s.duration_ms); if (d) parts.push(d);
    parts.push(postsLabel(s.posts_count));
    if (s.kind !== 'original') { const a = soundArtist(s); if (a) parts.push(a); }
    return parts.join(' · ');
  }
  function rowFor(s) {
    const on = mode === 'pick' && selId === s.id;
    const playing = on && soundPreview.id === s.id && soundPreview.playing;
    const save = h('button', { class: 'snp-act snp-save' + (s.saved ? ' on' : ''), type: 'button', 'aria-label': s.saved ? 'إزالة من المفضلات' : 'حفظ في المفضلات', 'aria-pressed': s.saved ? 'true' : 'false', onclick: (e) => { e.stopPropagation(); toggleSave(s); } }, nx(s.saved ? 'sdBookmarkOn' : 'sdBookmark', 24));
    const acts = [save];
    if (on && onTrim) acts.push(h('button', { class: 'snp-act snp-trim', type: 'button', 'aria-label': 'قص الصوت', onclick: (e) => { e.stopPropagation(); close(); onTrim(s); } }, nx('sdScissors', 24)));
    const title = h('b', { class: 'snp-t' }, h('span', { class: 'snp-tt', dir: 'auto' }, soundRowTitle(s)), on ? eqBars() : null);
    return h('div', { class: 'snp-row' + (on ? ' on' : '') + (playing ? ' playing' : ''), role: 'listitem', 'data-id': s.id },
      h('button', { class: 'snp-main', type: 'button', onclick: () => choose(s) },
        soundCover(s, 49),
        h('span', { class: 'snp-txt' }, title, h('span', { class: 'snp-m', dir: 'auto' }, metaOf(s)))),
      on || s.saved ? h('span', { class: 'snp-acts' }, ...acts) : null);
  }
  function repaintRow(s) {
    const old = list.querySelector('.snp-row[data-id="' + s.id + '"]'); if (old) old.replaceWith(rowFor(s));
  }

  // ---------- actions ----------
  function choose(s) {
    if (mode === 'browse') { soundPreview.stop(); close(); onPick && onPick(s); return; }
    if (selId === s.id) { soundPreview.toggle(s); return; }
    const prev = items.find((x) => x.id === selId);
    selId = s.id; soundPreview.play(s);
    if (prev) repaintRow(prev);
    repaintRow(s);
    onPick && onPick(s);
  }
  async function toggleSave(s) {
    const want = !s.saved; s.saved = want; repaintRow(s);
    try {
      await setSoundSaved(s.id, want);
      toast(want ? 'تمت إضافة الصوت إلى المفضلات' : 'أُزيل الصوت من المفضلات', want ? 'ok' : '');
      if (!want && tab === 'favorites' && !q) { items = items.filter((x) => x.id !== s.id); const row = list.querySelector('.snp-row[data-id="' + s.id + '"]'); if (row) row.remove(); if (!items.length) paint(); }
    } catch (e) {
      s.saved = !want; repaintRow(s); toast((e && e.message) || 'تعذّر تحديث المفضلات', 'err');
    }
  }
  const offPreview = soundPreview.on(() => {
    // keep the equalizer in step with the preview (only the selected row animates)
    list.querySelectorAll('.snp-row.on').forEach((r) => r.classList.toggle('playing', soundPreview.id === r.dataset.id && soundPreview.playing));
  });

  // ---------- life cycle ----------
  function close() {
    if (closed) return; closed = true; clearTimeout(debounce);
    offPreview(); if (io) io.disconnect();
    soundPreview.stop();
    el.classList.remove('in'); el.classList.add('out');
    setTimeout(() => el.remove(), 180);
    onClose && onClose();
  }
  el.addEventListener('m17:back', () => { if (closed) return; if (searching) toggleSearch(false); else close(); });

  paint(); load(true);
  if (startSearch) toggleSearch(true);
  return close;
}

/**
 * «قص الصوت»: choose where the sound starts. onDone(startSeconds) is called with the chosen start.
 * The preview plays from the chosen point. Returns close().
 */
export function openSoundTrim({ sound, start = 0, onDone } = {}) {
  let closed = false, dur = sound.duration_ms > 0 ? sound.duration_ms / 1000 : 0, val = Math.max(0, start || 0);
  soundPreview.stop();
  const a = new Audio(); a.preload = 'auto'; a.src = sound.audio_url;
  const fmt = (x) => { x = Math.max(0, Math.floor(x)); return Math.floor(x / 60) + ':' + String(x % 60).padStart(2, '0'); };
  const shown = h('b', { class: 'snp-trim-t' }, fmt(val));
  const total = h('span', { class: 'snp-trim-d' }, dur ? 'من ' + fmt(dur) : 'جارٍ قراءة الصوت…');
  const range = h('input', { class: 'snp-range', type: 'range', min: 0, max: Math.max(0, Math.floor(dur)), step: 1, value: Math.floor(val), disabled: !dur, 'aria-label': 'نقطة بداية الصوت' });
  const playBtn = h('button', { class: 'snp-trim-play', type: 'button', 'aria-label': 'تشغيل من هذه النقطة', onclick: () => toggle() }, nx('play', 26));
  const okBtn = h('button', { class: 'snp-ok', type: 'button', onclick: () => { const v = val; close(); onDone && onDone(v); } }, 'تم');
  const sheetEl = h('div', { class: 'snp-sheet snp-trim-sheet' },
    h('div', { class: 'snp-grab', 'aria-hidden': 'true' }, h('i')),
    h('h3', { class: 'snp-trim-h' }, 'قص الصوت'),
    h('p', { class: 'snp-trim-p' }, 'اختر من أين يبدأ الصوت في الفيديو.'),
    h('div', { class: 'snp-trim-row' }, playBtn, h('div', { class: 'snp-trim-mid' }, h('div', { class: 'snp-trim-time' }, shown, total), range)),
    okBtn);
  const el = h('div', { class: 'snp-screen snp-trim-screen', role: 'dialog', 'aria-label': 'قص الصوت' }, h('div', { class: 'snp-bd', onclick: () => close() }), sheetEl);
  document.body.append(el); requestAnimationFrame(() => el.classList.add('in'));

  const paintPlay = () => { playBtn.replaceChildren(nx(a.paused ? 'play' : 'pause', 26)); playBtn.classList.toggle('on', !a.paused); };
  function toggle() {
    if (!a.paused) { a.pause(); return; }
    try { a.currentTime = val; } catch { /* metadata not ready yet */ }
    a.play().catch(() => toast('تعذّر تشغيل الصوت', 'err'));
  }
  a.addEventListener('play', paintPlay); a.addEventListener('pause', paintPlay);
  a.addEventListener('error', () => { if (!closed) toast('تعذّر تحميل الصوت', 'err'); });
  a.addEventListener('loadedmetadata', () => {
    if (!isFinite(a.duration) || !(a.duration > 0)) return;
    dur = a.duration; range.max = Math.max(0, Math.floor(dur) - 1); range.disabled = false;
    if (val > +range.max) { val = +range.max; range.value = String(val); shown.textContent = fmt(val); }
    total.textContent = 'من ' + fmt(dur);
  });
  range.addEventListener('input', () => {
    val = +range.value; shown.textContent = fmt(val);
    try { a.currentTime = val; } catch { /* */ }
  });
  function close() {
    if (closed) return; closed = true;
    try { a.pause(); a.removeAttribute('src'); a.load(); } catch { /* */ }
    el.classList.remove('in'); el.classList.add('out'); setTimeout(() => el.remove(), 180);
  }
  el.addEventListener('m17:back', () => close());
  paintPlay();
  return close;
}

