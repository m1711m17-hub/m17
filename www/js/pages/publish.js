// NEXORA publish — شاشة النشر بعد التصوير والضغط على «التالي» (أسلوب تيك توك).
// ما فيها زر وهمي: معاينة الفيديو، مصغّرة الوسائط، الوصف مع زر # للهاشتاغ، نشر حقيقي بشريط تقدّم،
// و«المشاريع» (مسودات محلية على الجهاز). غير موجود عمداً لأنه يحتاج دعماً بقاعدة البيانات:
// الغلاف المخصّص، الخصوصية، إيقاف التعليقات، المنشن، العنوان المنفصل.
import { h, icon, toast, sheet, confirmBox } from '../lib/dom.js';
import { sb, state, uploadMedia, feature, MAX_VID } from '../api.js';
import { inspectCapCutExport } from '../lib/capcut-metadata.js';
import { suggestCapCutSearch } from '../lib/capcut-visual-match.js';
import { listDrafts, putDraft, deleteDraft, draftFile, MAX_DRAFTS } from '../lib/drafts.js';
import { createUploadSound } from '../lib/sound-lib.js';

const MAX_TEXT = 2000;
const fmtDur = (ms) => { const s = Math.round(ms / 1000); return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); };
const fmtSize = (b) => (b >= 1048576 ? (b / 1048576).toFixed(1) + ' ميغابايت' : Math.max(1, Math.round(b / 1024)) + ' كيلوبايت');
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : 'd' + Date.now() + Math.random().toString(36).slice(2, 8));

/**
 * يفتح شاشة النشر فوق المسجّل.
 *  file: الصورة/الفيديو، durationMs: مدة التسجيل (إن عُرفت)، fromGallery: الملف جاء من المعرض (قد يكون تصدير CapCut)
 *  sound: الصوت الذي سُجّل به الفيديو — { id } لصوت من المكتبة، أو { file, title, durationMs } لملف من الجهاز (يُضاف للمكتبة عند النشر)
 *  onBack: عند الرجوع للمعاينة، onDone: بعد نجاح النشر. يرجع دالة close().
 */
export function openPublish({ file, durationMs = 0, fromGallery = false, draftId = null, caption = '', sound = null, onBack, onDone } = {}) {
  let cur = { file, durationMs, fromGallery, draftId, sound };
  let busy = false, closed = false, urls = [], pvEl = null;

  const text = h('textarea', { class: 'pb-text', maxlength: MAX_TEXT, rows: 6, placeholder: 'اكتب وصفاً لمنشورك… اضغط # لإضافة هاشتاغ' });
  text.value = caption;
  const count = h('span', { class: 'pb-count' });
  const thumb = h('div', { class: 'pb-thumb' });
  const note = h('div', { class: 'pb-note' });
  const bar = h('div', { class: 'pb-prog', hidden: true }, h('i'));
  const backBtn = h('button', { class: 'pb-back', type: 'button', 'aria-label': 'رجوع', onclick: () => requestBack() }, icon('back', 26));
  const prevBtn = h('button', { class: 'pb-prevbtn', type: 'button', onclick: () => openPreview() }, 'معاينة');
  const hashBtn = h('button', { class: 'pb-chip', type: 'button', 'aria-label': 'إضافة هاشتاغ', onclick: () => addHash() }, '#', h('span', null, 'هاشتاغ'));
  const publishBtn = h('button', { class: 'pb-publish', type: 'button', onclick: () => publish() }, icon('send', 20), h('span', null, 'نشر'));
  const draftsBtn = h('button', { class: 'pb-drafts', type: 'button', onclick: () => openDrafts() }, icon('list', 20), h('span', null, 'المشاريع'));

  const el = h('div', { class: 'pb-screen', role: 'dialog', 'aria-label': 'نشر' },
    h('div', { class: 'pb-head' }, backBtn, prevBtn),
    h('div', { class: 'pb-body' },
      h('div', { class: 'pb-media' }, thumb),
      h('div', { class: 'pb-field' }, text, h('div', { class: 'pb-tools' }, hashBtn, count)),
      note, bar),
    h('div', { class: 'pb-actions' }, draftsBtn, publishBtn));
  document.body.append(el);

  // ---------- الوسائط ----------
  const isVideo = () => cur.file.type.startsWith('video/');
  const tooBig = () => isVideo() && cur.file.size > MAX_VID;
  function paintMedia() {
    urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
    const u = URL.createObjectURL(cur.file); urls.push(u);
    thumb.replaceChildren();
    if (isVideo()) {
      const v = h('video', { src: u + '#t=0.1', muted: true, playsinline: true, preload: 'metadata' }); v.muted = true;
      const dur = h('span', { class: 'pb-dur', hidden: true });
      const show = (ms) => { if (ms > 0 && isFinite(ms)) { dur.textContent = fmtDur(ms); dur.hidden = false; } };
      if (cur.durationMs > 0) show(cur.durationMs);
      else v.addEventListener('loadedmetadata', () => { show(v.duration * 1000); if (!(cur.durationMs > 0) && v.duration > 0 && isFinite(v.duration)) cur.durationMs = Math.round(v.duration * 1000); }, { once: true });
      thumb.append(v, dur);
    } else thumb.append(h('img', { src: u, alt: '' }));
    note.className = 'pb-note' + (tooBig() ? ' bad' : '');
    note.textContent = tooBig()
      ? `حجم الفيديو ${fmtSize(cur.file.size)} أكبر من الحد المسموح (${Math.round(MAX_VID / 1048576)} ميغابايت). صوّر مدة أقصر ثم جرّب مجدداً.`
      : (isVideo() ? 'فيديو' : 'صورة') + ' · ' + fmtSize(cur.file.size);
    publishBtn.disabled = tooBig();
  }
  function paintCount() { count.textContent = `${text.value.length}/${MAX_TEXT}`; }
  text.addEventListener('input', paintCount);

  function addHash() {
    if (busy) return;
    const s = text.selectionStart ?? text.value.length, e = text.selectionEnd ?? s;
    const before = text.value.slice(0, s), after = text.value.slice(e);
    const ins = (before && !/\s$/.test(before) ? ' ' : '') + '#';
    if (text.value.length - (e - s) + ins.length > MAX_TEXT) return toast('وصلت للحد الأقصى للنص', 'err');
    text.value = before + ins + after; const pos = s + ins.length;
    text.focus(); try { text.setSelectionRange(pos, pos); } catch { /* */ }
    paintCount();
  }

  // ---------- معاينة ----------
  function openPreview() {
    if (pvEl) return;
    const u = URL.createObjectURL(cur.file); urls.push(u);
    const media = isVideo() ? h('video', { src: u, controls: true, autoplay: true, loop: true, playsinline: true }) : h('img', { src: u, alt: '' });
    pvEl = h('div', { class: 'pb-pv' }, media, h('button', { class: 'pb-pv-x', type: 'button', 'aria-label': 'إغلاق المعاينة', onclick: () => closePreview() }, icon('close', 26)));
    el.append(pvEl);
  }
  function closePreview() { if (!pvEl) return; pvEl.querySelector('video')?.pause(); pvEl.remove(); pvEl = null; }

  // ---------- المشاريع (مسودات) ----------
  async function saveDraft() {
    const id = cur.draftId || newId();
    const all = await listDrafts(state.me.id);
    if (!cur.draftId && all.length >= MAX_DRAFTS) throw new Error(`وصلت للحد الأقصى (${MAX_DRAFTS} مشاريع). احذف مشروعاً أولاً.`);
    await putDraft({ id, uid: state.me.id, file: cur.file, caption: text.value, durationMs: cur.durationMs, fromGallery: cur.fromGallery, soundId: cur.sound && cur.sound.id ? cur.sound.id : null, created: all.find((d) => d.id === id)?.created });
    cur.draftId = id;
  }
  function openDrafts() {
    if (busy) return;
    sheet('المشاريع', (body, close) => {
      const list = h('div', { class: 'pb-dl' });
      const saveB = h('button', { class: 'btn primary block', type: 'button', onclick: async () => {
        saveB.disabled = true;
        try { await saveDraft(); saveB.textContent = 'تحديث هذا المشروع'; toast('تم حفظ المنشور في المشاريع', 'ok'); await paint(); }
        catch (e) { toast(e?.name === 'QuotaExceededError' ? 'مساحة التخزين ممتلئة، لا يمكن الحفظ' : (e.message || 'تعذّر الحفظ'), 'err'); }
        finally { saveB.disabled = false; }
      } }, cur.draftId ? 'تحديث هذا المشروع' : 'حفظ هذا المنشور كمسودة');
      body.append(saveB, h('p', { class: 'muted small' }, 'المشاريع محفوظة على جهازك فقط، ولا تُرفع حتى تضغط «نشر».'), list);
      async function paint() {
        let items = [];
        try { items = await listDrafts(state.me.id); } catch (e) { list.replaceChildren(h('p', { class: 'muted' }, e.message || 'تعذّر قراءة المشاريع')); return; }
        if (!items.length) { list.replaceChildren(h('p', { class: 'muted pb-empty' }, 'ما في مشاريع محفوظة بعد.')); return; }
        list.replaceChildren(...items.map((d) => {
          const u = URL.createObjectURL(d.file); const vid = (d.type || '').startsWith('video/');
          const tile = h('div', { class: 'pb-dl-t' }, vid ? h('video', { src: u + '#t=0.1', muted: true, playsinline: true, preload: 'metadata' }) : h('img', { src: u, alt: '' }));
          tile.firstChild.addEventListener(vid ? 'loadeddata' : 'load', () => URL.revokeObjectURL(u), { once: true });
          return h('div', { class: 'pb-dl-i' + (d.id === cur.draftId ? ' on' : '') },
            h('button', { class: 'pb-dl-open', type: 'button', onclick: () => { openDraft(d); close(); } },
              tile, h('div', { class: 'pb-dl-m' }, h('b', null, (d.caption || '').trim().slice(0, 60) || 'بدون وصف'), h('span', null, new Date(d.updated).toLocaleString('ar', { dateStyle: 'medium', timeStyle: 'short' }) + ' · ' + fmtSize(d.file.size)))),
            h('button', { class: 'pb-dl-x', type: 'button', 'aria-label': 'حذف المشروع', onclick: async () => {
              if (!await confirmBox('حذف هذا المشروع نهائياً؟', 'حذف', true)) return;
              try { await deleteDraft(d.id); if (cur.draftId === d.id) cur.draftId = null; await paint(); } catch (e) { toast(e.message || 'تعذّر الحذف', 'err'); }
            } }, icon('trash', 20)));
        }));
      }
      paint();
    });
  }
  function openDraft(d) {
    cur = { file: draftFile(d), durationMs: d.durationMs || 0, fromGallery: !!d.fromGallery, draftId: d.id, sound: d.soundId ? { id: d.soundId } : null };
    text.value = d.caption || ''; paintCount(); paintMedia();
    toast('تم فتح المشروع', 'ok');
  }

  // ---------- النشر ----------
  // «الصوت الأصلي» الذي ينشئه الخادم للفيديو الجديد لا يعرف مدته: نسجّلها (مرة واحدة، لصاحبه فقط). محاولة اختيارية وصامتة.
  function noteSoundDuration(mediaUrl) {
    const ms = Math.round(cur.durationMs || (cur.sound && cur.sound.durationMs) || 0);
    if (!(ms > 0)) return;
    (async () => {
      try {
        const rows = await sb.from('posts').select('sound_id').eq('author_id', state.me.id).eq('media_url', mediaUrl).limit(1);
        const sid = rows && rows[0] && rows[0].sound_id;
        if (sid) await sb.rpc('set_sound_duration', { p_sound_id: sid, p_ms: ms });
      } catch { /* لا يؤثر على النشر */ }
    })();
  }
  function setBusy(on, pct = 0) {
    busy = on; el.classList.toggle('busy', on); bar.hidden = !on; bar.firstChild.style.width = pct + '%';
    publishBtn.querySelector('span').textContent = on ? (pct ? `جارٍ النشر ${pct}%` : 'جارٍ النشر…') : 'نشر';
    publishBtn.disabled = on || tooBig(); draftsBtn.disabled = on; hashBtn.disabled = on; text.readOnly = on;
  }
  async function publish() {
    if (busy || closed) return;
    if (!feature('posts')) return toast('النشر متوقف حالياً', 'err');
    if (tooBig()) return toast('حجم الفيديو أكبر من 50 ميغابايت', 'err');
    const body = text.value.trim(), f = cur.file;
    setBusy(true, 3);
    try {
      // تحليل CapCut للملفات القادمة من المعرض فقط (فيديو مصوَّر بالتطبيق لا يمكن أن يكون تصدير CapCut)
      let capUrl = null, capQuery = null;
      if (isVideo() && cur.fromGallery) {
        try {
          const ins = await withTimeout(inspectCapCutExport(f), 6000);
          capUrl = ins.templateUrl || null;
          if (!capUrl) { try { const m = await withTimeout(suggestCapCutSearch(f, { accessToken: sb.session?.access_token, caption: body }), 8000); capQuery = m?.query || null; } catch { /* اختياري */ } }
        } catch { /* اختياري */ }
      }
      const media = await uploadMedia('posts', f, { onProgress: (p) => { if (!closed) setBusy(true, 5 + Math.round(p * 85)); } });
      if (!closed) setBusy(true, 95);
      // صوت الفيديو: صوت من المكتبة (id) أو ملف من الجهاز يُضاف أولاً للمكتبة. أي فشل هنا لا يمنع النشر.
      let soundId = null;
      if (media.type === 'video' && cur.sound) {
        if (cur.sound.id) soundId = cur.sound.id;
        else if (cur.sound.file) {
          try { soundId = await createUploadSound({ file: cur.sound.file, title: cur.sound.title, durationMs: cur.sound.durationMs }); }
          catch (e) { toast('تعذّر إضافة الصوت إلى المكتبة، سيُنشر الفيديو بدونه', 'err'); }
        }
      }
      const row = { author_id: state.me.id, body, media_url: media.url, media_type: media.type, capcut_template_url: capUrl, capcut_search_query: capQuery };
      if (soundId) row.sound_id = soundId;
      try { await sb.from('posts').insert(row); }
      catch (e) {
        // قاعدة بيانات بلا عمود sound_id بعد (قبل تطبيق ملف المكتبة): ننشر الفيديو بدون ربطه بالصوت بدل أن يفشل النشر
        if (row.sound_id && /sound_id|schema cache|column/i.test(String((e && e.message) || '') + String((e && e.raw && e.raw.message) || ''))) { delete row.sound_id; await sb.from('posts').insert(row); }
        else throw e;
      }
      if (media.type === 'video' && !soundId) noteSoundDuration(media.url); // only the video's own «الصوت الأصلي» (its audio is the video itself)
      if (cur.draftId) { try { await deleteDraft(cur.draftId); } catch { /* */ } }
      toast('تم نشر المنشور', 'ok');
      closeAll(); onDone?.();
    } catch (e) {
      if (!closed) { setBusy(false); toast(e?.message || 'تعذّر النشر، حاول مجدداً', 'err'); }
    }
  }

  // ---------- دورة الحياة ----------
  function closeAll() {
    if (closed) return; closed = true;
    closePreview(); urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; el.remove();
  }
  function requestBack() {
    if (pvEl) return closePreview();
    if (busy) return toast('جارٍ النشر… انتظر قليلاً', '');
    closeAll(); onBack?.();
  }
  el.addEventListener('m17:back', () => { if (el.isConnected) requestBack(); });

  paintMedia(); paintCount();
  return () => closeAll();
}
