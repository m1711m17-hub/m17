// NEXORA sound page — opens when the record (or the sound line) of a reel is tapped, like TikTok's sound page:
//   cover (tap = listen) · the sound's name and maker · «حفظ» (puts the sound in «المفضلات» of the camera's sound sheet)
//   · the videos made with this sound · «استخدم الصوت» (camera with the sound) · «النشر إلى قصة» (story editor with the sound as music).
// It is a full-screen layer on top of the page (not a route), so the reel underneath keeps its place and resumes when the page closes.
import { h, icon, avatar, clear, toast, compact } from '../lib/dom.js';
import { nx } from '../lib/nx-icons.js';
import { sb, state, enrichPosts, POST_SELECT } from '../api.js';
import { getSound, soundForPost, setSoundSaved, soundPreview, soundName, soundArtist, soundLine, postsLabel, soundsErrorText } from '../lib/sound-lib.js';
import { openSoundPicker, soundCover } from '../lib/sound-picker.js';
import { postUrl } from '../lib/postlink.js';
import { galleryPlugin } from '../lib/gallery.js';
import { pickFromGallery } from './gallery.js';
import { openRecorder } from './recorder.js';
import { openLive } from './live.js';
import { openStoryEditor } from './story-editor.js';
import { reelsView } from './reels.js';
import { hiddenReels, copyText } from './share.js';

const PAGE = 24;
const APK = 'https://github.com/m1711m17-hub/m17/releases/latest/download/NEXORA.apk';

/**
 * Opens the page of one sound. Give it a sound row (from list_sounds), a sound id, or a reel (post) whose sound to show.
 * Returns { close, el }.
 */
export function openSoundPage({ sound = null, soundId = null, post = null } = {}) {
  let snd = sound, closed = false, saved = !!(sound && sound.saved), saving = false, storyBusy = false;
  let posts = [], before = null, loadingPosts = false, donePosts = false, postsFailed = null, viewerClose = null;

  // ---------- top bar ----------
  const back = h('button', { class: 'sd-ib', type: 'button', 'aria-label': 'رجوع', onclick: () => close() }, nx('arrowr', 26));
  const searchBtn = h('button', { class: 'sd-ib', type: 'button', 'aria-label': 'بحث عن صوت', onclick: () => searchSounds() }, nx('rvSearch', 24));
  const shareBtn = h('button', { class: 'sd-ib', type: 'button', 'aria-label': 'مشاركة الصوت', onclick: () => share() }, nx('sdShare', 24));
  const barTitle = h('div', { class: 'sd-bar-t', dir: 'auto' });
  const bar = h('div', { class: 'sd-bar' }, back, barTitle, h('div', { class: 'sd-bar-l' }, searchBtn, shareBtn));

  // ---------- body ----------
  const hero = h('div', { class: 'sd-hero' });
  const gridEl = h('div', { class: 'sd-grid' });
  const foot = h('div', { class: 'sd-foot' });
  const scroll = h('div', { class: 'sd-scroll' }, hero, gridEl, foot);
  scroll.addEventListener('scroll', () => bar.classList.toggle('solid', scroll.scrollTop > 150), { passive: true });

  // ---------- bottom buttons ----------
  const storyBtn = h('button', { class: 'sd-story', type: 'button', disabled: true, onclick: () => toStory() }, h('span', { class: 'sd-sav' }, avatar(state.me, 28)), h('span', null, 'النشر إلى قصة'));
  const useBtn = h('button', { class: 'sd-use', type: 'button', disabled: true, onclick: () => useSound() }, nx('sdCamera', 24), h('span', null, 'استخدم الصوت'));
  const cta = h('div', { class: 'sd-cta' }, storyBtn, useBtn);
  const fileIn = h('input', { type: 'file', accept: 'image/*,video/*', style: { display: 'none' }, onchange: () => { const f = fileIn.files[0]; fileIn.value = ''; if (f) startStory(f); } });

  const el = h('div', { class: 'sd-screen', role: 'dialog', 'aria-label': 'صفحة الصوت' }, scroll, bar, cta, fileIn);
  document.body.append(el);

  // ---------- life cycle ----------
  const onHash = () => close(); // the route changed (a profile was opened, …): the page goes away with it
  window.addEventListener('hashchange', onHash);
  const offPreview = soundPreview.on(() => paintPlay());
  const lazy = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      if (!en.isIntersecting) return;
      lazy.unobserve(en.target);
      const v = en.target.querySelector('video');
      if (v && !v.getAttribute('src') && v.dataset.src) { v.preload = 'metadata'; v.src = v.dataset.src; }
    });
  }, { root: scroll, rootMargin: '600px 0px' }) : null;
  const more = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => { if (entries.some((x) => x.isIntersecting)) loadPosts(); }, { root: scroll, rootMargin: '400px 0px' }) : null;

  function close() {
    if (closed) return; closed = true;
    window.removeEventListener('hashchange', onHash);
    offPreview(); soundPreview.stop();
    if (lazy) lazy.disconnect(); if (more) more.disconnect();
    if (viewerClose) viewerClose();
    el.remove();
  }
  el.addEventListener('m17:back', () => { if (!closed) close(); });

  // ---------- painting ----------
  let coverBtn = null;
  const playing = () => !!(snd && soundPreview.id === snd.id && soundPreview.playing);
  function paintPlay() {
    if (!coverBtn) return;
    const on = playing();
    coverBtn.classList.toggle('playing', on);
    const slot = coverBtn.querySelector('.sd-play');
    if (slot) clear(slot).append(nx(on ? 'pause' : 'sdPlay', on ? 30 : 34));
    coverBtn.setAttribute('aria-label', on ? 'إيقاف الصوت' : 'تشغيل الصوت');
  }
  function paintSkeleton() {
    barTitle.textContent = '';
    clear(hero).append(
      h('div', { class: 'sd-cover-wrap' }, h('span', { class: 'sd-sk', style: { width: '90px', height: '90px', borderRadius: '50%' } })),
      h('div', { style: { margin: '16px auto 0', width: '150px', height: '24px' }, class: 'sd-sk' }),
      h('div', { style: { margin: '10px auto 0', width: '210px', height: '16px' }, class: 'sd-sk' }),
      h('div', { class: 'sd-line' }),
      h('div', { style: { margin: '16px 0 18px', height: '44px', borderRadius: '22px' }, class: 'sd-sk' }));
  }
  function paintError(text, retry) {
    useBtn.disabled = true; storyBtn.disabled = true;
    clear(hero); clear(gridEl); clear(foot);
    hero.style.background = 'none';
    foot.append(h('div', { class: 'sd-err' }, nx('sdCover', 34), h('p', null, text), retry ? h('button', { type: 'button', onclick: () => { hero.style.background = ''; loadSound(); } }, 'إعادة المحاولة') : null));
  }
  const saveBtn = h('button', { class: 'sd-save', type: 'button', onclick: () => toggleSave() });
  function paintSave() {
    clear(saveBtn).append(nx(saved ? 'sdBookmarkOn' : 'sdBookmark', 20), h('span', null, saved ? 'محفوظ' : 'حفظ'));
    saveBtn.classList.toggle('on', saved);
    saveBtn.setAttribute('aria-pressed', saved ? 'true' : 'false');
    saveBtn.setAttribute('aria-label', saved ? 'إزالة الصوت من المفضلات' : 'حفظ الصوت في المفضلات');
  }
  function paintHero() {
    const s = snd, name = soundArtist(s);
    barTitle.textContent = soundName(s);
    coverBtn = h('button', { class: 'sd-cover', type: 'button', 'aria-label': 'تشغيل الصوت', onclick: () => soundPreview.toggle(s) }, soundCover(s, 90), h('span', { class: 'sd-play' }));
    const mini = s.creator_username || s.creator_name
      ? h('a', { class: 'sd-cav', href: s.creator_username ? '#/u/' + s.creator_username : null, 'aria-label': 'صاحب الصوت' }, avatar({ avatar_url: s.creator_avatar, display_name: s.creator_name, username: s.creator_username }, 26))
      : null;
    const who = name ? (s.creator_username ? h('a', { href: '#/u/' + s.creator_username, dir: 'auto' }, name) : h('span', { dir: 'auto' }, name)) : null;
    clear(hero).append(
      h('div', { class: 'sd-cover-wrap' }, coverBtn, mini),
      h('h1', { class: 'sd-title', dir: 'auto' }, soundName(s)),
      h('div', { class: 'sd-sub' }, who, who ? h('i', { class: 'sd-sep' }) : null, h('span', null, postsLabel(s.posts_count))),
      h('div', { class: 'sd-line' }),
      saveBtn);
    paintPlay(); paintSave();
  }
  function paintFoot() {
    clear(foot);
    if (loadingPosts) foot.append(h('div', { class: 'sd-spin', role: 'status', 'aria-label': 'جارٍ التحميل' }));
    else if (postsFailed) foot.append(h('div', { class: 'sd-err', style: { padding: '14px' } }, h('p', null, 'تعذّر تحميل الفيديوهات: ' + (postsFailed.message || '')), h('button', { type: 'button', onclick: () => loadPosts() }, 'إعادة المحاولة')));
    else if (!posts.length) foot.append(h('div', { class: 'sd-empty' }, h('span', { class: 'sd-empty-ic' }, nx('sdCover', 30)), h('p', null, 'ما في فيديوهات بهذا الصوت بعد. كن أول من يستخدمه!')));
  }

  // ---------- data ----------
  async function loadSound() {
    paintSkeleton(); paintFoot();
    try {
      if (!snd) {
        if (soundId) snd = await getSound(soundId);
        else if (post) snd = await soundForPost(post);
      }
      if (closed) return;
      if (!snd) { paintError('هذا الصوت غير متوفر حالياً.', false); return; }
      saved = !!snd.saved;
      paintHero();
      useBtn.disabled = false; storyBtn.disabled = false;
      loadPosts();
    } catch (e) {
      if (!closed) paintError('تعذّر تحميل الصوت: ' + soundsErrorText(e), true);
    }
  }
  const embedOf = () => ({ id: snd.id, title: snd.title, artist: snd.artist, kind: snd.kind, created_by: snd.created_by });
  async function loadPosts() {
    if (!snd || loadingPosts || donePosts || closed) return;
    loadingPosts = true; postsFailed = null; paintFoot();
    const my = snd.id;
    try {
      const first = !posts.length && !before;
      let rows = [];
      if (first && snd.source_post_id) { // the video the sound came from comes first («الأصلي»)
        try { rows = await sb.from('posts').select(POST_SELECT).eq('id', snd.source_post_id).eq('is_hidden', false).limit(1); } catch { rows = []; }
      }
      let q = sb.from('posts').select(POST_SELECT).eq('sound_id', snd.id).eq('media_type', 'video').eq('is_hidden', false).order('created_at', { ascending: false }).limit(PAGE);
      if (snd.source_post_id) q = q.neq('id', snd.source_post_id);
      if (before) q = q.lt('created_at', before);
      const page = await q;
      if (closed || snd.id !== my) return;
      donePosts = page.length < PAGE;
      if (page.length) before = page[page.length - 1].created_at;
      const fresh = await enrichPosts([...(rows || []), ...page]);
      const hid = hiddenReels(), have = new Set(posts.map((p) => p.id));
      fresh.filter((p) => p.media_url && p.author && !hid.has(p.id) && !have.has(p.id)).forEach((p) => {
        p.sound = p.sound || embedOf();
        posts.push(p); gridEl.append(cellFor(p));
      });
    } catch (e) { if (!closed) postsFailed = e; }
    loadingPosts = false;
    if (closed) return;
    paintFoot();
    if (more) { more.disconnect(); if (!donePosts && !postsFailed) more.observe(foot); }
  }
  function cellFor(p) {
    const orig = !!snd.source_post_id && p.id === snd.source_post_id;
    const vid = h('video', { playsinline: true, preload: 'none', tabindex: '-1' }); vid.muted = true; vid.setAttribute('muted', '');
    vid.dataset.src = p.media_url + '#t=0.1';
    const cell = h('button', { class: 'sd-cell', type: 'button', 'aria-label': 'فيديو من ' + (p.author.display_name || p.author.username), onclick: () => openViewer(p.id) },
      h('span', { class: 'sd-ph' }, nx('sdPlay', 22)), vid,
      orig ? h('span', { class: 'sd-tag' }, 'الأصلي') : null,
      h('span', { class: 'sd-likes' }, nx('rvHeart', 13), String(compact(p.nLikes || 0))));
    vid.addEventListener('loadeddata', () => cell.classList.add('ready'));
    if (lazy) lazy.observe(cell); else { vid.src = vid.dataset.src; }
    return cell;
  }

  // ---------- actions ----------
  async function toggleSave() {
    if (!snd || saving) return;
    saving = true; const want = !saved; saved = want; snd.saved = want; paintSave();
    try {
      await setSoundSaved(snd.id, want);
      toast(want ? 'تمت إضافة الصوت إلى المفضلات' : 'أُزيل الصوت من المفضلات', want ? 'ok' : '');
    } catch (e) {
      saved = !want; snd.saved = saved; paintSave(); toast((e && e.message) || 'تعذّر تحديث المفضلات', 'err');
    }
    saving = false;
  }
  async function share() {
    if (!snd) return toast('انتظر حتى يُحمَّل الصوت', '');
    const postId = snd.source_post_id || (posts[0] && posts[0].id);
    const link = postId ? postUrl(postId) : APK;
    const line = 'استمع إلى «' + soundLine(snd) + '» على NEXORA';
    try {
      if (navigator.share) { await navigator.share({ title: 'NEXORA', text: line, url: link }); return; }
    } catch (e) { if (e && e.name === 'AbortError') return; }
    try { await copyText(line + '\n' + link); toast('تم نسخ رابط الصوت', 'ok'); }
    catch { toast('تعذّر نسخ الرابط', 'err'); }
  }
  function searchSounds() {
    soundPreview.stop();
    openSoundPicker({ mode: 'browse', startSearch: true, onPick: (s) => { close(); openSoundPage({ sound: s }); } });
  }
  function useSound() {
    if (!snd) return;
    soundPreview.stop();
    openRecorder({ sound: snd, onLive: () => { close(); openLive(); }, onPublished: () => close() });
  }
  async function toStory() {
    if (!snd || storyBusy) return;
    soundPreview.stop();
    if (!galleryPlugin()) { fileIn.click(); return; } // outside the app: the browser's file picker
    storyBusy = true;
    try {
      const picked = await pickFromGallery({ image: true, video: true, multiple: false, label: 'اختيار' });
      if (closed) return;
      if (picked === 'system') fileIn.click();
      else if (picked && picked[0]) startStory(picked[0]);
    } catch (e) { if (!closed) toast((e && e.message) || 'تعذّر فتح المعرض', 'err'); }
    finally { storyBusy = false; }
  }
  function startStory(file) {
    if (closed || !snd) return;
    if (!/^(image|video)\//.test(file.type || '')) return toast('اختر صورة أو فيديو', 'err');
    openStoryEditor({ file, sound: snd, onExit: () => {}, onPublished: () => close() });
  }

  // ---------- the videos of this sound, full screen ----------
  function openViewer(startId) {
    if (viewerClose || !posts.length) return;
    soundPreview.stop();
    let stop = null;
    const host = h('div', { class: 'sdv-host' });
    const muteBtn = h('button', { class: 'sdv-mute', type: 'button', onclick: () => stop && stop.toggleMute() });
    const paintMute = (m) => { clear(muteBtn).append(icon(m ? 'micoff' : 'speaker', 19)); muteBtn.setAttribute('aria-label', m ? 'تشغيل الصوت' : 'كتم الصوت'); };
    paintMute(false);
    const backBtn = h('button', { class: 'sdv-back', type: 'button', 'aria-label': 'رجوع إلى صفحة الصوت', onclick: () => closeViewer() }, nx('arrowr', 24));
    const v = h('div', { class: 'sdv-screen', role: 'dialog', 'aria-label': 'فيديوهات هذا الصوت' }, host, backBtn, muteBtn);
    v.addEventListener('m17:back', () => closeViewer());
    document.body.append(v);
    // every video here uses this sound: tapping its line / record goes back to this page instead of opening it again
    stop = reelsView(host, { posts, startId, noAds: true, onMuteChange: paintMute, onSoundTap: () => closeViewer() });
    function closeViewer() {
      if (viewerClose !== closeViewer) return; viewerClose = null;
      try { stop && stop(); } catch { /* */ }
      v.remove();
    }
    viewerClose = closeViewer;
  }

  loadSound();
  return { close, el };
}
