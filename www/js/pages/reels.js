import { h, icon, avatar, clear, toast, compact, badge, verifiedBadge, sheet } from '../lib/dom.js';
import { nx } from '../lib/nx-icons.js';
import { sb, state, enrichPosts, POST_SELECT, PROFILE_MINI, followingIds } from '../api.js';
import { openComments } from './postcard.js';
import { sharePostSheet, hiddenReels } from './share.js';
import { openLive, openWatch } from './live.js';
import { openSoundPage } from './sound.js';
import { soundLine } from '../lib/sound-lib.js';

// NEXORA Reels: CapCut integration is disabled.
// Build metadata: keep the user-facing release label at 1.0.483.

// Reels page: black header (logo · «أتابعه»/«لك» · search) / vertical full-height video feed. The bottom bar is the app's own tab bar, unchanged.
// Every class of this page starts with `rv-` on purpose: the older reels rules in app.css (`.reel*`, `.reels*`, `body.reels-on …`)
// are layered with !important and must not leak into the new layout.

const SEEN_KEY = 'nx.reels.following.seen';
const WEEK = 7 * 24 * 3600 * 1000;
const readSeen = () => { try { return localStorage.getItem(SEEN_KEY) || ''; } catch { return ''; } };
const writeSeen = (v) => { try { localStorage.setItem(SEEN_KEY, v); } catch { /* private mode / blocked storage */ } };
const OVERLAYS = '.rc-screen,.live-screen,.pb-screen,.se-screen,.sd-screen,.sdv-screen,.snp-screen'; // full-screen layers appended to <body> (camera, live, publish, story editor, sound page / its viewer / sound picker)

// Every reel shows its sound under the name. The embed needs public.sounds (database/sounds_library.sql); a database without it
// still works: the first failed request turns the embed off for the rest of the session and the old text is used.
const SOUND_EMBED = ',sound:sounds!posts_sound_id_fkey(id,title,artist,kind,created_by)';
let soundEmbedOk = true;

// The caption keeps its hashtags inline (bold), like the supplied design.
function captionNodes(text) {
  const out = [], re = /#[\p{L}\p{N}_]+/gu;
  let last = 0, m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(h('span', { class: 'rv-tag' }, m[0]));
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

// Vertical, full-height, snap-scrolling video feed (videos only).
export function reelsView(host, opts = {}) {
  const box = h('div', { class: 'rv-shell' });
  const feed = h('div', { class: 'rv-feed' });
  const loader = h('div', { class: 'rv-loading', 'aria-label': 'جارٍ التحميل' }, h('i'));
  box.append(feed, loader);
  host.append(box);
  let before = null, loading = false, done = false, stopped = false, muted = false, current = null;
  const mode = opts.mode === 'following' ? 'following' : 'all';
  let followIds = null;
  const savedPostIds = new Set();
  const loadedPosts = new Map(); // id → post object of every reel on screen (to keep the saved counts right when a video is removed from the list)
  // opts.posts: a fixed list of reels (the viewer of the sound page) — no paging, no ads; opts.startId: the reel to open on
  const fixed = Array.isArray(opts.posts) ? opts.posts : null;
  const PAGE = 8;
  const AD_EVERY = fixed || opts.noAds ? Infinity : 5;
  let organicCount = 0;
  const shownAds = new Set();

  const paintSaved = () => feed.querySelectorAll('[data-saved-post]').forEach((btn) => btn.dispatchEvent(new CustomEvent('rv:paint')));
  sb.from('saved_reels').select('post_id').eq('user_id', state.me.id).then((rows) => {
    (rows || []).forEach((r) => savedPostIds.add(r.post_id));
    paintSaved();
  }).catch((e) => console.warn('[NEXORA saved reels]', e));

  // The list of saved videos (long-press on the bookmark opens it).
  async function openSavedReels() {
    sheet('المحفوظات', async (body) => {
      body.append(h('div', { class: 'skeleton post-sk' }));
      try {
        const saved = await sb.from('saved_reels').select('post_id,created_at').eq('user_id', state.me.id).order('created_at', { ascending: false }).limit(200);
        clear(body);
        const ids = (saved || []).map((r) => r.post_id).filter(Boolean);
        if (!ids.length) { body.append(h('div', { class: 'empty small' }, icon('bookmark', 34), h('p', null, 'الفيديوهات التي تحفظها ستظهر هنا'))); return; }
        const posts = await enrichPosts(await sb.from('posts').select(POST_SELECT).in('id', ids));
        const byId = new Map(posts.map((p) => [p.id, p]));
        ids.forEach((id) => {
          const p = byId.get(id); if (!p) return;
          const remove = h('button', { class: 'icon-btn saved-reel-remove', type: 'button', 'aria-label': 'إزالة من المحفوظات', onclick: async () => {
            remove.disabled = true;
            try {
              await sb.from('saved_reels').delete().eq('user_id', state.me.id).eq('post_id', id);
              savedPostIds.delete(id);
              const live = loadedPosts.get(id); if (live) live.nSaves = Math.max(0, Number(live.nSaves || 0) - 1);
              paintSaved(); row.remove();
              if (!body.querySelector('.saved-reel-row')) clear(body).append(h('div', { class: 'empty small' }, 'لا توجد فيديوهات محفوظة'));
            } catch (e) { remove.disabled = false; toast(e.message, 'err'); }
          } }, icon('bookmark-check', 19));
          const row = h('div', { class: 'saved-reel-row' }, h('div', { class: 'saved-reel-thumb' }, icon('video', 25)), h('div', { class: 'grow' }, h('b', null, p.author?.display_name || p.author?.username || 'فيديو محفوظ'), h('div', { class: 'muted small' }, (p.body || 'فيديو بدون وصف').slice(0, 90))), remove);
          body.append(row);
        });
      } catch (e) { clear(body).append(h('div', { class: 'empty small' }, 'تعذّر تحميل المحفوظات: ' + e.message)); }
    }, { full: true });
  }

  // Campaigns are supplied only by the approved ads configuration; never show demo/fake advertisers.
  function activeReelsAds() {
    const list = Array.isArray(window.NEXORA_REELS_ADS) ? window.NEXORA_REELS_ADS : [];
    return list.filter((ad) => ad && ad.status === 'active' && typeof ad.video_url === 'string' && /^https:\/\//i.test(ad.video_url));
  }

  function sponsoredReel(ad) {
    const video = h('video', { class: 'rv-video', src: ad.video_url, poster: /^https:\/\//i.test(ad.poster_url || '') ? ad.poster_url : '', playsinline: true, preload: 'metadata' });
    const brand = String(ad.brand || 'إعلان ممول').slice(0, 48);
    const headline = String(ad.headline || '').slice(0, 120);
    const ctaLabel = String(ad.cta_label || 'اكتشف الآن').slice(0, 24);
    const ctaUrl = /^https:\/\//i.test(ad.cta_url || '') ? ad.cta_url : '';
    const skip = h('button', { class: 'rv-ad-skip', type: 'button', hidden: true }, 'تخطي الإعلان');
    const cta = ctaUrl ? h('a', { class: 'rv-ad-cta', href: ctaUrl, target: '_blank', rel: 'noopener noreferrer' }, ctaLabel, icon('arrow-up-left', 16)) : null;
    const info = h('div', { class: 'rv-info rv-ad-info' },
      h('div', { class: 'rv-ad-label' }, 'إعلان ممول'),
      h('b', { class: 'rv-ad-brand', dir: 'auto' }, brand),
      headline ? h('div', { class: 'rv-cap open', dir: 'auto' }, headline) : null,
      cta);
    const el = h('section', { class: 'rv-item rv-ad' }, video, h('div', { class: 'rv-shade' }),
      h('div', { class: 'rv-ad-top' }, 'محتوى إعلاني'), skip, info);
    video.addEventListener('timeupdate', () => { if (video.currentTime >= 5) skip.hidden = false; });
    skip.addEventListener('click', (e) => {
      e.stopPropagation();
      video.pause();
      const next = el.nextElementSibling;
      if (next) next.scrollIntoView({ behavior: 'smooth', block: 'start' });
      else loadMore();
    });
    video.addEventListener('ended', () => { skip.hidden = false; });
    io.observe(el);
    return el;
  }

  // A feed on the page itself stops while ANY full-screen layer is open. A feed that lives inside a layer (the sound page viewer)
  // stops only when another layer was opened on top of it.
  const mine = host.closest ? host.closest(OVERLAYS) : null;
  const overlayOpen = () => {
    const all = document.querySelectorAll(OVERLAYS);
    if (!mine) return all.length > 0;
    return [...all].some((o) => o !== mine && (mine.compareDocumentPosition(o) & 4)); // 4 = DOCUMENT_POSITION_FOLLOWING
  };
  let heldByOverlay = null;
  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      const v = en.target.querySelector('video'); if (!v) return;
      if (en.isIntersecting && en.intersectionRatio >= 0.7) {
        if (current && current !== v) current.pause();
        current = v; v.muted = muted;
        if (overlayOpen()) { heldByOverlay = v; return; }
        v.play().catch(() => { v.muted = true; muted = true; syncMute(); v.play().catch(() => {}); });
        const reels = [...feed.querySelectorAll('.rv-item')]; if (reels.indexOf(en.target) >= reels.length - 2) loadMore();
      } else { v.pause(); if (current === v) current = null; if (heldByOverlay === v) heldByOverlay = null; }
    });
  }, { root: feed, threshold: [0, 0.7] });

  // The camera / live / publish screens sit on top of the page: stop the video underneath while one is open, resume when it closes.
  const syncOverlay = () => {
    if (overlayOpen()) { if (current && !current.paused) { heldByOverlay = current; current.pause(); } }
    else if (heldByOverlay) { const v = heldByOverlay; heldByOverlay = null; if (v === current) v.play().catch(() => {}); }
  };
  const mo = new MutationObserver(syncOverlay);
  mo.observe(document.body, { childList: true });

  function syncMute() {
    feed.querySelectorAll('video').forEach((v) => (v.muted = muted));
    opts.onMuteChange?.(muted);
  }
  const toggleMute = () => { muted = !muted; syncMute(); };

  function reel(post) {
    const a = post.author;
    const v = h('video', { class: 'rv-video', src: post.media_url, loop: true, playsinline: true, preload: 'metadata' });
    v.addEventListener('loadedmetadata', () => { v.classList.toggle('rv-video-wide', v.videoWidth / Math.max(1, v.videoHeight) > 1); });

    const mkAct = (cls, label, glyph) => {
      const n = h('span', { class: 'rv-n' }, '0');
      const btn = h('button', { class: 'rv-act ' + cls, type: 'button', 'aria-label': label }, h('span', { class: 'rv-ic' }, glyph), n);
      btn.n = n;
      return btn;
    };
    const likeBtn = mkAct('rv-like', 'إعجاب', nx('rvHeart', 30));
    const cBtn = mkAct('rv-comment', 'التعليقات', nx('rvComment', 30));
    const saveBtn = mkAct('rv-save', 'حفظ الفيديو', nx('rvSave', 23));
    const sBtn = mkAct('rv-share', 'مشاركة الفيديو', nx('rvShare', 29.5));
    const paint = () => {
      likeBtn.n.textContent = compact(post.nLikes); likeBtn.classList.toggle('on', !!post.liked); likeBtn.setAttribute('aria-pressed', post.liked ? 'true' : 'false');
      cBtn.n.textContent = compact(post.nComments);
      const saved = savedPostIds.has(post.id);
      saveBtn.n.textContent = compact(Number(post.nSaves || 0)); saveBtn.classList.toggle('on', saved); saveBtn.setAttribute('aria-pressed', saved ? 'true' : 'false');
      saveBtn.setAttribute('aria-label', saved ? 'إزالة من المحفوظات' : 'حفظ الفيديو');
      sBtn.n.textContent = compact(post.nShares);
    };
    likeBtn.onclick = async () => {
      const was = post.liked; post.liked = !was; post.nLikes += was ? -1 : 1; paint();
      try { if (was) await sb.from('likes').delete().eq('post_id', post.id).eq('user_id', state.me.id); else await sb.from('likes').insert({ post_id: post.id, user_id: state.me.id }); }
      catch (e) { post.liked = was; post.nLikes += was ? 1 : -1; paint(); toast(e.message, 'err'); }
    };
    cBtn.onclick = () => openComments(post, (d) => { post.nComments += d; paint(); });

    // bookmark: tap = save / unsave, long-press = the list of saved videos
    saveBtn.dataset.savedPost = post.id;
    saveBtn.addEventListener('rv:paint', paint);
    let pressTimer = 0, pressed = false, pressX = 0, pressY = 0;
    const cancelPress = () => { clearTimeout(pressTimer); pressTimer = 0; };
    saveBtn.addEventListener('pointerdown', (e) => {
      pressed = false; pressX = e.clientX; pressY = e.clientY; cancelPress();
      pressTimer = setTimeout(() => { pressed = true; pressTimer = 0; openSavedReels(); }, 600);
    });
    saveBtn.addEventListener('pointermove', (e) => { if (pressTimer && (Math.abs(e.clientX - pressX) > 10 || Math.abs(e.clientY - pressY) > 10)) cancelPress(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => saveBtn.addEventListener(t, cancelPress));
    saveBtn.addEventListener('contextmenu', (e) => e.preventDefault());
    saveBtn.addEventListener('click', async (e) => {
      if (pressed) { pressed = false; e.preventDefault(); return; }
      const was = savedPostIds.has(post.id); saveBtn.disabled = true;
      try {
        if (was) { await sb.from('saved_reels').delete().eq('user_id', state.me.id).eq('post_id', post.id); savedPostIds.delete(post.id); post.nSaves = Math.max(0, Number(post.nSaves || 0) - 1); toast('أُزيل من المحفوظات'); }
        else { await sb.from('saved_reels').insert({ user_id: state.me.id, post_id: post.id }); savedPostIds.add(post.id); post.nSaves = Number(post.nSaves || 0) + 1; toast('تمت الإضافة إلى المحفوظات · اضغط مطولاً على الزر لعرضها'); }
        paint();
      } catch (err) { toast(err.message, 'err'); }
      finally { saveBtn.disabled = false; }
    });

    let shareOpenedAt = 0;
    const openShare = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      if (now - shareOpenedAt < 650) return;
      shareOpenedAt = now;
      try {
        sharePostSheet(post, { onShared: paint, onHidden: () => { el.remove(); io.unobserve(el); if (!feed.querySelector('.rv-item')) loadMore(); } });
      } catch (error) {
        console.error('[NEXORA reel share]', error);
        toast('خطأ المشاركة: ' + (error?.stack || error?.message || String(error)).split('\n').slice(0, 3).join(' | '), 'err');
      }
    };
    sBtn.addEventListener('click', openShare);

    const playIcon = h('div', { class: 'rv-pause', hidden: true }, nx('play', 56));

    // creator avatar + the pink "+" (follow / unfollow)
    let railFollowing = false;
    const followRail = a.id !== state.me.id ? h('button', { class: 'rv-follow', type: 'button', 'aria-label': 'متابعة صاحب الفيديو' }, nx('rvPlus', 14)) : null;
    const syncFollow = (following) => {
      if (!followRail) return;
      clear(followRail).append(following ? nx('rvCheck', 13) : nx('rvPlus', 14));
      followRail.classList.toggle('following', following);
      followRail.setAttribute('aria-label', following ? 'إلغاء متابعة صاحب الفيديو' : 'متابعة صاحب الفيديو');
    };
    if (followRail) {
      followRail.onclick = async (e) => {
        e.preventDefault(); e.stopPropagation();
        if (followRail.disabled) return;
        followRail.disabled = true;
        try {
          if (railFollowing) await sb.from('follows').delete().eq('follower_id', state.me.id).eq('following_id', a.id);
          else await sb.from('follows').insert({ follower_id: state.me.id, following_id: a.id });
          railFollowing = !railFollowing;
          syncFollow(railFollowing);
        } catch (err) { toast(err.message || 'تعذّرت المتابعة', 'err'); }
        finally { followRail.disabled = false; }
      };
      sb.from('follows').select('follower_id').eq('follower_id', state.me.id).eq('following_id', a.id)
        .then((rows) => { railFollowing = !!(rows || []).length; syncFollow(railFollowing); })
        .catch(() => { railFollowing = false; followRail.disabled = false; syncFollow(false); });
    }

    // the record at the bottom of the rail (the creator's picture on the label) and the sound line under the name:
    // tap = the sound page (save it, see the videos made with it, use it). Muting is the round button at the top of the page.
    const openSound = (e) => { e.preventDefault(); e.stopPropagation(); if (opts.onSoundTap) opts.onSoundTap(post); else openSoundPage({ post }); };
    const disc = h('button', { class: 'rv-disc', type: 'button', 'aria-label': 'صفحة الصوت', onclick: openSound },
      h('span', { class: 'rv-disc-in' }, h('span', { class: 'rv-label' }, avatar(a, 23))),
      nx('rvNote', 12, 'rv-disc-note'));

    post.nSaves = Number(post.nSaves || 0);
    loadedPosts.set(post.id, post);
    sb.from('saved_reels').select('post_id').eq('post_id', post.id).count()
      .then((count) => { post.nSaves = Number(count || 0); paint(); })
      .catch((err) => console.warn('[NEXORA reel save count]', err));

    const captionText = String(post.body || '').trim();
    const cap = captionText ? h('div', { class: 'rv-cap', dir: 'auto' }, captionNodes(captionText)) : null;
    if (cap) cap.addEventListener('click', () => cap.classList.toggle('open'));
    // «الصوت الأصلي - محمد» (the sound's creator is shown by his live name when he is the author of this very reel)
    const sd = post.sound;
    const soundText = sd && sd.id
      ? soundLine(sd.created_by === a.id ? { ...sd, creator_name: a.display_name, creator_username: a.username } : sd)
      : (post.sound_title || post.audio_title || ('الصوت الأصلي - ' + (a.display_name || a.username)));
    const soundRow = h('button', { class: 'rv-sound', type: 'button', 'aria-label': 'صفحة الصوت: ' + soundText, onclick: openSound }, nx('note', 17), h('span', { dir: 'auto' }, soundText));
    const info = h('div', { class: 'rv-info' },
      h('a', { class: 'rv-name', href: '#/u/' + a.username }, h('b', { dir: 'auto' }, a.display_name || a.username), badge(a.role), verifiedBadge(a.is_verified)),
      cap,
      soundRow);

    const el = h('section', { class: 'rv-item' }, v, h('div', { class: 'rv-shade' }), playIcon,
      h('div', { class: 'rv-rail' },
        h('div', { class: 'rv-av-wrap' }, h('a', { class: 'rv-av', href: '#/u/' + a.username, 'aria-label': 'الملف الشخصي' }, avatar(a, 50)), followRail),
        likeBtn, cBtn, saveBtn, sBtn, disc),
      info);
    const likeBurst = h('div', { class: 'rv-burst', 'aria-hidden': 'true' }, nx('rvHeart', 76));
    el.append(likeBurst);
    let lastTapAt = 0, lastTapX = 0, lastTapY = 0, burstTimer = 0;
    el.addEventListener('pointerup', (e) => {
      if (e.target.closest('button,a,.rv-cap')) return;
      const now = Date.now(), dx = Math.abs(e.clientX - lastTapX), dy = Math.abs(e.clientY - lastTapY);
      if (now - lastTapAt < 320 && dx < 44 && dy < 44) {
        if (!post.liked) likeBtn.click();
        likeBurst.classList.remove('show');
        void likeBurst.offsetWidth;
        likeBurst.style.left = e.clientX + 'px';
        likeBurst.style.top = e.clientY + 'px';
        likeBurst.classList.add('show');
        clearTimeout(burstTimer);
        burstTimer = setTimeout(() => likeBurst.classList.remove('show'), 720);
        lastTapAt = 0;
        return;
      }
      lastTapAt = now; lastTapX = e.clientX; lastTapY = e.clientY;
    });
    el.addEventListener('click', (e) => { if (e.target.closest('button,a,.rv-cap')) return; if (v.paused) { v.play().catch(() => {}); playIcon.hidden = true; } else { v.pause(); playIcon.hidden = false; } });
    v.addEventListener('play', () => { playIcon.hidden = true; el.classList.add('playing'); });
    v.addEventListener('pause', () => el.classList.remove('playing'));
    v.addEventListener('error', () => { el.classList.add('bad'); });
    paint(); io.observe(el);
    return el;
  }

  // One page of reels, each with its sound. A database without public.sounds (database/sounds_library.sql not applied yet) refuses the embed:
  // then the reels are requested without it, for the rest of the session.
  const pageQuery = (select) => {
    let q = sb.from('posts').select(select).eq('media_type', 'video').order('created_at', { ascending: false }).limit(PAGE);
    if (mode === 'following') q = q.in('author_id', followIds);
    if (before) q = q.lt('created_at', before);
    return q;
  };
  async function fetchPage() {
    if (soundEmbedOk) {
      try { return await enrichPosts(await pageQuery(POST_SELECT + SOUND_EMBED)); }
      catch (e) {
        const why = String((e && e.message) || '') + ' ' + String((e && e.raw && (e.raw.message || e.raw.details || e.raw.code)) || '');
        if (!/relationship|schema cache|sounds|sound_id|PGRST200|PGRST204|42P01|42703/i.test(why)) throw e;
        soundEmbedOk = false;
      }
    }
    return enrichPosts(await pageQuery(POST_SELECT));
  }

  async function loadMore() {
    if (loading || done || stopped) return;
    if (fixed) { // the viewer of the sound page: exactly the videos it was given, opened on the one that was tapped
      done = true; loader.hidden = true;
      const hid = hiddenReels();
      const list = fixed.filter((p) => p.media_url && p.author && !hid.has(p.id));
      list.forEach((p) => feed.append(reel(p)));
      if (!list.length) feed.append(h('div', { class: 'rv-empty' }, icon('video', 46), h('h3', null, 'لا توجد فيديوهات'), h('p', null, 'لا توجد فيديوهات متاحة لهذا الصوت.')));
      else if (opts.startId) { const at = feed.children[list.findIndex((p) => p.id === opts.startId)]; if (at) feed.scrollTop = at.offsetTop; }
      return;
    }
    loading = true;
    try {
      if (mode === 'following') {
        if (followIds === null) followIds = (await followingIds()).filter(Boolean);
        if (!followIds.length) {
          if (!feed.querySelector('.rv-item')) {
            feed.append(h('div', { class: 'rv-empty' }, icon('users', 46), h('h3', null, 'تابع حسابات لتشاهد ريلزهم'), h('p', null, 'ستظهر مقاطع الأشخاص الذين تتابعهم هنا.')));
            done = true;
          }
          return;
        }
      }
      const rows = await fetchPage();
      if (stopped) return;
      const hid = hiddenReels();
      rows.filter((p) => p.media_url && p.author && !hid.has(p.id)).forEach((p) => {
        feed.append(reel(p));
        organicCount++;
        if (organicCount % AD_EVERY === 0) {
          const ad = activeReelsAds().find((item) => item.id && !shownAds.has(item.id));
          if (ad) { shownAds.add(ad.id); feed.append(sponsoredReel(ad)); }
        }
      });
      if (rows.length) before = rows.at(-1).created_at;
      if (rows.length < PAGE) done = true;
      if (!feed.querySelector('.rv-item') && !feed.querySelector('.rv-empty')) feed.append(h('div', { class: 'rv-empty' }, icon('video', 46), h('h3', null, mode === 'following' ? 'لا توجد ريلز من الحسابات التي تتابعها' : 'لا توجد فيديوهات بعد'), h('p', null, 'انشر أول فيديو من زر + وسيظهر هنا.')));
    } catch (e) {
      if (!stopped && !feed.querySelector('.rv-item')) {
        feed.querySelector('.rv-empty')?.remove();
        feed.append(h('div', { class: 'rv-empty' }, icon('alert-circle', 42), h('p', null, e.message)));
      }
    } finally { loading = false; loader.hidden = true; }
  }
  loadMore();

  const cleanup = () => {
    stopped = true; io.disconnect(); mo.disconnect();
    feed.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); });
    box.remove();
  };
  cleanup.toggleMute = toggleMute;
  return cleanup;
}

// Full-screen Reels page.
export function reelsPage(root) {
  document.body.classList.add('rv-on');
  root.classList.add('rv-view');
  let mode = 'all', stop = null, newestFollowing = '', gone = false;
  const host = h('div', { class: 'rv-host' });

  // ---- header: logo · tabs · search ----
  const dot = h('i', { class: 'rv-dot', hidden: true, 'aria-hidden': 'true' });
  const tabFollow = h('button', { class: 'rv-tab', type: 'button', role: 'tab', 'aria-selected': 'false', onclick: () => setMode('following') }, 'أتابعه', dot);
  const tabAll = h('button', { class: 'rv-tab on', type: 'button', role: 'tab', 'aria-selected': 'true', onclick: () => setMode('all') }, 'لك');
  const head = h('header', { class: 'rv-head' },
    h('a', { class: 'rv-logo', href: '#/home', 'aria-label': 'NEXORA الرئيسية' }, h('b', null, 'N'), 'EXORA'),
    h('div', { class: 'rv-tabs', role: 'tablist' }, tabFollow, tabAll),
    h('button', { class: 'rv-search', type: 'button', 'aria-label': 'بحث', onclick: () => (location.hash = '#/people-search') }, nx('rvSearch', 24)));

  // ---- LIVE pill (top-left of the video area): the lives happening now, or start your own ----
  const livePill = h('button', { class: 'rv-live', type: 'button', 'aria-label': 'البث المباشر', onclick: () => openLiveList() }, nx('rvLive', 18.4), h('b', null, 'LIVE'));
  const muteTop = h('button', { class: 'rv-mute', type: 'button', onclick: () => stop?.toggleMute() });
  host.append(livePill, muteTop);
  const paintTopMute = (m) => {
    clear(muteTop).append(icon(m ? 'micoff' : 'speaker', 19));
    muteTop.setAttribute('aria-label', m ? 'تشغيل الصوت' : 'كتم الصوت');
  };
  paintTopMute(false);

  function openLiveList() {
    sheet('مباشر الآن', async (body, close) => {
      body.append(h('div', { class: 'rv-sheet-wait' }, h('i')));
      const startBtn = () => h('button', { class: 'btn primary rv-golive', type: 'button', onclick: () => { close(); openLive(); } }, 'ابدأ بثك المباشر');
      try {
        const rows = ((await sb.rpc('live_now')) || []).filter((l) => l.host_id !== state.me.id);
        const ps = rows.length ? new Map(((await sb.from('profiles').select(PROFILE_MINI).in('id', rows.map((l) => l.host_id))) || []).map((p) => [p.id, p])) : new Map();
        clear(body);
        if (!rows.length) body.append(h('div', { class: 'rv-live-empty' }, nx('rvLive', 40), h('p', null, 'لا يوجد بث مباشر الآن')));
        rows.forEach((l) => {
          const p = ps.get(l.host_id);
          body.append(h('button', { class: 'rv-live-row', type: 'button', onclick: () => { close(); openWatch(l, p); } },
            avatar(p, 46),
            h('span', { class: 'rv-live-who' }, h('b', null, p?.display_name || p?.username || 'بث مباشر', verifiedBadge(p?.is_verified)), h('small', null, l.title || 'بث مباشر')),
            h('span', { class: 'rv-live-tag' }, 'LIVE')));
        });
        body.append(startBtn());
      } catch (e) {
        clear(body).append(h('div', { class: 'rv-live-empty' }, h('p', null, 'تعذّر تحميل البث المباشر: ' + (e.message || ''))), startBtn());
      }
    });
  }

  // ---- the pink dot on «أتابعه»: videos from the people you follow that you have not looked at yet ----
  async function checkFollowingDot() {
    try {
      const ids = (await followingIds()).filter(Boolean);
      if (gone || !ids.length) return;
      const rows = await sb.from('posts').select('created_at').eq('media_type', 'video').in('author_id', ids).order('created_at', { ascending: false }).limit(1);
      if (gone) return;
      newestFollowing = (rows || []).map((r) => r.created_at).filter(Boolean).sort().pop() || '';
      const seen = readSeen(), t = Date.parse(newestFollowing);
      const fresh = !!newestFollowing && Date.now() - t < WEEK && (!seen || t > Date.parse(seen));
      dot.hidden = !fresh || mode === 'following';
    } catch { /* the dot is only a hint */ }
  }

  function mount() {
    stop?.();
    paintTopMute(false);
    stop = reelsView(host, { mode, onMuteChange: paintTopMute });
  }
  function setMode(next) {
    if (next === mode) return;
    mode = next;
    tabAll.classList.toggle('on', mode === 'all');
    tabFollow.classList.toggle('on', mode === 'following');
    tabAll.setAttribute('aria-selected', mode === 'all' ? 'true' : 'false');
    tabFollow.setAttribute('aria-selected', mode === 'following' ? 'true' : 'false');
    if (mode === 'following') { dot.hidden = true; writeSeen(newestFollowing || new Date().toISOString()); }
    else checkFollowingDot();
    mount();
  }
  const page = h('div', { class: 'rv-page' }, head, host);
  root.append(page);

  // The app's own tab bar floats over the bottom of the screen (it is NOT part of this page and is left exactly as it is):
  // measure it and end the video area just above it (including the round LIVE button that rises above the bar).
  function fitBar() {
    const bar = document.querySelector('.tabbar');
    let top = window.innerHeight;
    if (bar && getComputedStyle(bar).display !== 'none') {
      const tops = [bar, ...bar.querySelectorAll('.tab-fab')].map((e) => e.getBoundingClientRect()).filter((r) => r.height > 0).map((r) => r.top);
      if (tops.length) top = Math.min(...tops);
    }
    page.style.setProperty('--rv-bar', Math.max(0, Math.round(window.innerHeight - top)) + 'px');
  }
  fitBar(); requestAnimationFrame(fitBar);
  window.addEventListener('resize', fitBar);

  mount();
  checkFollowingDot();
  return () => {
    gone = true;
    stop?.(); stop = null;
    window.removeEventListener('resize', fitBar);
    document.body.classList.remove('rv-on'); root.classList.remove('rv-view');
  };
}
