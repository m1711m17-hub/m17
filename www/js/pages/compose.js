import { h, icon, clear, toast } from '../lib/dom.js';
import { sb, state, uploadMedia, uploadAudio, feature } from '../api.js';
import { headerBar } from './home.js';
import { pending } from './quickcompose.js';
import { STORY_BGS, bgCss, VIS_LABEL } from './stories.js';
import { pickPeople } from './people.js';
import { openStoryEditor } from './story-editor.js';
import { inspectCapCutExport } from '../lib/capcut-metadata.js';
import { suggestCapCutSearch } from '../lib/capcut-visual-match.js';

export function composePage(root, params) {
  let mode = params.story ? 'story' : 'post';
  let sKind = params.kind === 'text' ? 'text' : 'media';                       // story: 'media' | 'text'
  let file = null, previewUrl = null, music = null, bg = 'g1';
  let capcutInspection = null, capcutGeneration = 0, capcutSearchQuery = '', capcutSearchPromise = null;
  let vis = ['everyone', 'followers', 'custom'].includes(state.me.story_default) ? state.me.story_default : 'everyone';
  let allowed = new Set();
  let directStory = false;
  const text = h('textarea', { class: 'input big', rows: 5, maxlength: 2000, placeholder: 'بماذا تفكر؟' });
  const overlay = h('input', { class: 'input', maxlength: 120, placeholder: 'نص فوق الصورة/الفيديو (اختياري)' });
  const textStory = h('textarea', { class: 'sv-compose-text', rows: 5, maxlength: 280, placeholder: 'اكتب حالتك...' });
  const prev = h('div', { class: 'media-prev' });
  const capcutStatus = h('div', { class: 'muted small', style: { display: 'none', padding: '8px 2px' } });
  function paintCapCutStatus(message, visible = true) { capcutStatus.textContent = message || ''; capcutStatus.style.display = visible ? '' : 'none'; }
  const fileIn = h('input', { type: 'file', accept: 'image/*,video/*', style: { display: 'none' }, onchange: () => {
    const f = fileIn.files[0]; if (!f) return;
    if (!/^(image|video)\//.test(f.type)) return toast('اختر صورة أو فيديو', 'err');
    file = f; capcutInspection = null; capcutSearchQuery = ''; capcutSearchPromise = null; const checkId = ++capcutGeneration;
    if (previewUrl) URL.revokeObjectURL(previewUrl); previewUrl = URL.createObjectURL(f); paintPrev();
    paintCapCutStatus('', false);
    if (mode === 'post' && f.type.startsWith('video/')) {
      paintCapCutStatus('جارٍ تحليل الفيديو تلقائياً للتعرّف على قالب CapCut…');
      inspectCapCutExport(f).catch((error) => {
        // Metadata parsing is best-effort; visual analysis must still run.
        console.warn('[NEXORA CapCut metadata scan]', error);
        return { isCapCut: false, templateUrl: '', evidence: '' };
      }).then((result) => {
        if (checkId !== capcutGeneration || file !== f) return;
        capcutInspection = result;
        if (result.templateUrl) {
          paintCapCutStatus('تم العثور على رابط قالب CapCut الأصلي؛ سيظهر زر التجربة بعد النشر.');
        } else {
          // Exported videos often omit CapCut metadata. Analyze visual style anyway,
          // but never claim the suggestion is the original template.
          paintCapCutStatus('جارٍ تحليل أسلوب الفيديو للعثور على قوالب CapCut مشابهة…');
          capcutSearchPromise = suggestCapCutSearch(f, { accessToken: sb.session?.access_token, caption: text.value }).then((match) => {
            if (checkId !== capcutGeneration || file !== f) return null;
            capcutSearchQuery = match.query;
            paintCapCutStatus('تم تحليل الفيديو وتجهيز بحث عن قوالب مشابهة. هذا ليس رابط القالب الأصلي.');
            return match;
          }).catch((error) => {
            if (checkId === capcutGeneration && file === f) paintCapCutStatus('تعذّر تحليل الفيديو بصرياً حالياً؛ يمكنك متابعة النشر.');
            console.warn('[NEXORA CapCut visual match]', error);
            return null;
          });
        }
      }).catch((error) => {
        if (checkId !== capcutGeneration || file !== f) return;
        paintCapCutStatus('تعذّر تحليل بيانات الفيديو؛ يمكنك متابعة النشر.');
        console.warn('[NEXORA CapCut metadata]', error);
      });
    }
  } });
  const musicIn = h('input', { type: 'file', accept: 'audio/*', style: { display: 'none' }, onchange: () => {
    const f = musicIn.files[0]; musicIn.value = ''; if (!f) return;
    if (!/^audio\//.test(f.type)) return toast('اختر ملفاً صوتياً', 'err');
    if (f.size > 10 * 1024 * 1024) return toast('حجم الملف الصوتي كبير (الحد 10 ميغابايت)', 'err');
    music = { file: f, title: f.name.replace(/\.[^.]+$/, '').slice(0, 60) }; paintMusic();
  } });
  const bar = h('div', { class: 'progress', style: { display: 'none' } }, h('i'));
  const publish = h('button', { class: 'btn primary lg', onclick: submit }, 'نشر');
  const tabP = h('button', { class: 'seg-btn', onclick: () => set('post') }, 'منشور');
  const tabS = h('button', { class: 'seg-btn', onclick: () => set('story') }, 'حالة (24 ساعة)');
  const kMedia = h('button', { class: 'seg-btn', onclick: () => setKind('media') }, 'صورة / فيديو');
  const kText = h('button', { class: 'seg-btn', onclick: () => setKind('text') }, 'نص');
  const storyBox = h('div', { class: 'story-opts' });
  const textBox = h('div', { class: 'sv-compose', style: { display: 'none' } });
  const musicBox = h('div', { class: 'music-box' });
  const visBox = h('div', { class: 'vis-box' });
  const mediaBtns = h('div', { class: 'row gap' }, h('button', { class: 'btn ghost', onclick: () => { fileIn.accept = 'image/*'; fileIn.click(); } }, icon('image', 20), 'صورة'),
    h('button', { class: 'btn ghost', onclick: () => { fileIn.accept = 'video/*'; fileIn.click(); } }, icon('video', 20), 'فيديو'), fileIn);

  function paintPrev() {
    clear(prev);
    if (!file) return;
    prev.append(file.type.startsWith('video/') ? h('video', { src: previewUrl, controls: true, playsinline: true }) : h('img', { src: previewUrl, alt: '' }),
      overlay.value && mode === 'story' ? h('div', { class: 'sv-overlay static' }, overlay.value) : null,
      h('button', { class: 'icon-btn prev-x', 'aria-label': 'إزالة', onclick: () => { file = null; capcutInspection = null; capcutSearchQuery = ''; capcutSearchPromise = null; ++capcutGeneration; paintCapCutStatus('', false); fileIn.value = ''; paintPrev(); } }, icon('close', 18)));
  }
  function paintMusic() {
    clear(musicBox);
    if (!music) { musicBox.append(h('button', { class: 'btn ghost', onclick: () => musicIn.click() }, icon('music', 20), 'إضافة موسيقى'), musicIn); return; }
    const title = h('input', { class: 'input', value: music.title, maxlength: 60, placeholder: 'اسم المقطع', oninput: () => { music.title = title.value; } });
    musicBox.append(h('div', { class: 'row gap' }, h('span', { class: 'music-ico' }, icon('music', 18)), title, h('button', { class: 'icon-btn', 'aria-label': 'إزالة الموسيقى', onclick: () => { music = null; paintMusic(); } }, icon('close', 18))), musicIn);
  }
  function paintVis() {
    clear(visBox);
    visBox.append(h('div', { class: 'muted small' }, 'من يستطيع رؤية الحالة؟'), h('div', { class: 'chips' }, Object.entries(VIS_LABEL).map(([k, l]) => h('button', { class: 'chip' + (vis === k ? ' on' : ''), onclick: async () => {
      vis = k; if (k === 'custom') { const r = await pickPeople('اختر من يرى الحالة', allowed); if (r) allowed = r; if (!allowed.size) { toast('اختر شخصاً واحداً على الأقل', 'err'); } }
      paintVis();
    } }, l + (k === 'custom' && allowed.size ? ` (${allowed.size})` : '')))),
      h('div', { class: 'muted small' }, 'يمكنك إخفاء حالاتك عن أشخاص محددين من الإعدادات ← خصوصية الحالات.'));
  }
  function paintBg() {
    clear(textBox);
    textBox.style.background = bgCss(bg);
    textBox.append(textStory, h('div', { class: 'bg-picks' }, Object.keys(STORY_BGS).map((k) => h('button', { class: 'bg-pick' + (bg === k ? ' on' : ''), 'aria-label': 'خلفية', style: { background: STORY_BGS[k] }, onclick: () => { bg = k; paintBg(); } }))));
  }
  function setKind(k) {
    sKind = k; kMedia.classList.toggle('on', k === 'media'); kText.classList.toggle('on', k === 'text');
    textBox.style.display = k === 'text' ? '' : 'none'; mediaBtns.style.display = k === 'media' ? '' : 'none'; prev.style.display = k === 'media' ? '' : 'none';
    overlay.style.display = k === 'media' ? '' : 'none'; text.style.display = k === 'media' ? '' : 'none';
  }
  function set(m) {
    mode = m; tabP.classList.toggle('on', m === 'post'); tabS.classList.toggle('on', m === 'story');
    storyBox.style.display = m === 'story' ? '' : 'none';
    text.placeholder = m === 'post' ? 'بماذا تفكر؟' : 'أضف تعليقاً على حالتك (اختياري)';
    text.maxLength = m === 'post' ? 2000 : 200; text.rows = m === 'post' ? 5 : 2;
    if (m === 'post') { mediaBtns.style.display = ''; prev.style.display = ''; text.style.display = ''; overlay.style.display = 'none'; textBox.style.display = 'none'; }
    else setKind(sKind);
    paintPrev();
  }
  overlay.addEventListener('input', paintPrev);

  async function submit() {
    const body = text.value.trim();
    if (mode === 'post' && !feature('posts')) return toast('النشر متوقف حالياً', 'err');
    if (mode === 'story' && !feature('stories')) return toast('الحالات متوقفة حالياً', 'err');
    if (mode === 'story' && sKind === 'media' && !file) return toast('اختر صورة أو فيديو للحالة', 'err');
    if (mode === 'story' && sKind === 'text' && !textStory.value.trim()) return toast('اكتب نص الحالة', 'err');
    if (mode === 'story' && vis === 'custom' && !allowed.size) return toast('اختر الأشخاص الذين يرون الحالة', 'err');
    if (mode === 'post' && !body && !file) return toast('اكتب شيئاً أو أضف وسائط', 'err');
    let capcutUrl = null;
    if (mode === 'post' && file?.type.startsWith('video/')) {
      try {
        const inspection = capcutInspection || await inspectCapCutExport(file);
        capcutUrl = inspection.templateUrl || null;
        if (!capcutUrl && !capcutSearchQuery) {
          const match = capcutSearchPromise ? await capcutSearchPromise : null;
          if (match?.query) capcutSearchQuery = match.query;
          else {
            try {
              const suggestion = await suggestCapCutSearch(file, { accessToken: sb.session?.access_token, caption: body });
              capcutSearchQuery = suggestion.query;
            } catch (searchError) { console.warn('[NEXORA CapCut visual match]', searchError); }
          }
        }
      } catch (error) {
        console.warn('[NEXORA CapCut metadata]', error);
      }
    }
    publish.disabled = true; publish.classList.add('loading'); bar.style.display = '';
    bar.firstChild.style.width = '30%';
    try {
      if (mode === 'post') {
        const media = file ? await uploadMedia('posts', file, { onProgress: (f) => { bar.firstChild.style.width = (30 + Math.round(f * 50)) + '%'; publish.dataset.pct = Math.round(f * 100); } }) : null;
        bar.firstChild.style.width = '80%';
        await sb.from('posts').insert({ author_id: state.me.id, body, media_url: media?.url || null, media_type: media?.type || null, capcut_template_url: capcutUrl, capcut_search_query: capcutSearchQuery || null });
      } else {
        const row = { author_id: state.me.id, visibility: vis };
        if (sKind === 'text') Object.assign(row, { kind: 'text', text_content: textStory.value.trim(), bg });
        else { const media = await uploadMedia('stories', file); Object.assign(row, { kind: 'media', media_url: media.url, media_type: media.type, caption: body || '', overlay_text: overlay.value.trim() || null }); }
        if (music) { bar.firstChild.style.width = '60%'; const ext = (music.file.type.split('/')[1] || 'mp3').replace('mpeg', 'mp3').replace('x-m4a', 'm4a').split(';')[0]; row.music_url = await uploadAudio('stories', music.file, ext); row.music_title = music.title || null; }
        bar.firstChild.style.width = '80%';
        const created = await sb.from('stories').insert(row).select('id');
        const sid = created?.[0]?.id;
        if (vis === 'custom' && sid) await sb.from('story_allowed').insert([...allowed].map((u) => ({ story_id: sid, user_id: u })));
      }
      bar.firstChild.style.width = '100%';
      toast(mode === 'post' ? 'تم نشر المنشور' : 'تمت إضافة الحالة', 'ok');
      location.hash = '#/home';
    } catch (e) { toast(e.message, 'err'); bar.style.display = 'none'; if (directStory) root.hidden = false; }
    finally { publish.disabled = false; publish.classList.remove('loading'); }
  }
  storyBox.append(h('div', { class: 'seg' }, kMedia, kText), textBox, musicBox, visBox);
  if (mode === 'story') { tabP.hidden = true; tabS.hidden = true; publish.textContent = 'إضافة القصة'; }
  // A photo/video picked for a story (home "+", camera «قصتك», gallery) opens the story editor instead of publishing blindly.
  directStory = mode === 'story' && !!pending.story && !!pending.file && feature('stories');
  if (mode === 'story') pending.story = false;
  root.append(headerBar(mode === 'story' ? 'إضافة قصة' : 'نشر', { right: [publish] }),
    h('div', { class: 'page' }, h('div', { class: 'seg', hidden: mode === 'story' }, tabP, tabS), storyBox,
      h('div', { class: 'row gap top' }, text), overlay, prev, capcutStatus, bar, mediaBtns,
      h('p', { class: 'muted small' }, 'الصور حتى 15 ميغابايت، والفيديو حتى 50 ميغابايت.')));
  paintMusic(); paintVis(); paintBg(); set(mode);
  if (pending.file) { file = pending.file; pending.file = null; sKind = 'media'; setKind('media'); previewUrl = URL.createObjectURL(file); paintPrev(); }
  let editor = null;
  if (directStory) { root.hidden = true; editor = openStoryEditor({ file }); }

  return () => { if (editor) editor.destroy(); if (previewUrl) URL.revokeObjectURL(previewUrl); };
}
