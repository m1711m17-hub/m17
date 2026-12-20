import { h, icon, avatar, clear, toast, compact, badge, verifiedBadge, sheet } from '../lib/dom.js';
import { sb, state, enrichPosts, POST_SELECT } from '../api.js';
import { openComments } from './postcard.js';
import { sharePostSheet, hiddenReels } from './share.js';
import { openLive } from './live.js';

// NEXORA Reels: CapCut integration is disabled.

// Reels: vertical, full-height, snap-scrolling video feed (videos only). Used inside the Explore page.
// Build metadata: keep the user-facing release label at 1.0.483.
export function reelsView(host, opts = {}) {
  const box = h('div', { class: 'reels-shell' });
  const feed = h('div', { class: 'reels' });
  const searchInput = h('input', { class: 'reels-search-input', type: 'search', placeholder: 'ابحث في مقاطع الريلز...', hidden: true });
  const followTab = h('button', { class: 'reels-top-tab', type: 'button', onclick: () => switchFeed('following') }, 'أتابعه');
  const reelsTab = h('button', { class: 'reels-top-tab active', type: 'button', onclick: () => switchFeed('reels') }, 'ريلز');
  const topbar = h('div', { class: 'reels-topbar' },
    h('a', { class: 'reels-brand', href: '#/home', 'aria-label': 'NEXORA الرئيسية' }, h('span', { class: 'reels-brand-mark' }, 'N'), h('b', null, 'NEXORA')),
    h('div', { class: 'reels-top-tabs' }, followTab, reelsTab),
    h('div', { class: 'reels-top-actions' },
      h('button', { class: 'reels-search-btn', type: 'button', 'aria-label': 'بحث', onclick: () => { location.hash = '#/people-search'; } }, icon('search', 25)))
  );
  const searchPanel = h('div', { class: 'reels-search-panel' }, searchInput);
  const messagesBadge = h('span', { class: 'reels-msg-badge', hidden: !(state.unreadChats > 0) }, state.unreadChats > 9 ? '9+' : String(state.unreadChats || ''));
  const bottomNav = h('nav', { class: 'reels-bottom-nav', 'aria-label': 'التنقل' },
    h('a', { class: 'reels-nav-item', href: '#/home' }, icon('house', 27), h('span', null, 'الرئيسية')),
    h('a', { class: 'reels-nav-item active', href: '#/explore' }, icon('clapperboard', 27), h('span', null, 'ريلز')),
    h('a', { class: 'reels-nav-create', href: '#/compose', 'aria-label': 'نشر فيديو', title: 'نشر فيديو' }, icon('plus', 30)),
    h('a', { class: 'reels-nav-item reels-nav-messages', href: '#/messages' }, icon('message-circle', 27), h('span', null, 'الرسائل'), messagesBadge),
    h('a', { class: 'reels-nav-item', href: '#/profile' }, icon('user-round', 27), h('span', null, 'حسابي'))
  );
  box.append(topbar, searchPanel, bottomNav, feed);
  host.append(box);
  let before = null, loading = false, done = false, stopped = false, muted = false, current = null;
  let mode = opts.mode || 'all', activeFeedTab = mode === 'following' ? 'following' : 'reels', followingIds = null, generation = 0;
  const savedPostIds = new Set();
  sb.from('saved_reels').select('post_id').eq('user_id', state.me.id).then((rows) => {
    (rows || []).forEach((r) => savedPostIds.add(r.post_id));
    feed.querySelectorAll('[data-saved-post]').forEach((btn) => {
      const saved = savedPostIds.has(btn.dataset.savedPost);
      clear(btn).append(icon(saved ? 'bookmark-check' : 'bookmark', 27), h('span', null, compact(Number(btn.dataset.saveCount || 0))));
      btn.classList.toggle('on', saved);
    });
  }).catch((e) => console.warn('[NEXORA saved reels]', e));

  async function openSavedReels() {
    sheet('المفضلة', async (body) => {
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
          const remove = h('button', { class: 'icon-btn saved-reel-remove', type: 'button', 'aria-label': 'إزالة من المفضلة', onclick: async () => {
            remove.disabled = true;
            try { await sb.from('saved_reels').delete().eq('user_id', state.me.id).eq('post_id', id); savedPostIds.delete(id); row.remove(); if (!body.querySelector('.saved-reel-row')) clear(body).append(h('div', { class: 'empty small' }, 'لا توجد فيديوهات محفوظة')); }
            catch (e) { remove.disabled = false; toast(e.message, 'err'); }
          } }, icon('bookmark-check', 19));
          const row = h('div', { class: 'saved-reel-row' }, h('div', { class: 'saved-reel-thumb' }, icon('video', 25)), h('div', { class: 'grow' }, h('b', null, p.author?.display_name || p.author?.username || 'فيديو محفوظ'), h('div', { class: 'muted small' }, (p.body || 'فيديو بدون وصف').slice(0, 90))), remove);
          body.append(row);
        });
      } catch (e) { clear(body).append(h('div', { class: 'empty small' }, 'تعذّر تحميل المفضلة: ' + e.message)); }
    }, { full: true });
  }
  const PAGE = 8;
  const AD_EVERY = 5;
  let organicCount = 0;
  const shownAds = new Set();
  function paintFeedTabs() {
    followTab.classList.toggle('active', activeFeedTab === 'following');
    reelsTab.classList.toggle('active', activeFeedTab === 'reels');
  }
  function switchFeed(tab) {
    activeFeedTab = tab;
    const nextMode = tab === 'following' ? 'following' : 'all';
    paintFeedTabs();
    if (mode === nextMode) return;
    mode = nextMode; generation++; loading = false; before = null; done = false; followingIds = null;
    feed.querySelectorAll('.reel,.reels-empty,.skeleton').forEach((el) => { io.unobserve(el); el.remove(); });
    feed.append(h('div', { class: 'skeleton post-sk' }));
    loadMore().then(() => feed.querySelector('.skeleton')?.remove());
  }
  searchInput.addEventListener('input', () => {
    const term = searchInput.value.trim().toLowerCase();
    feed.querySelectorAll('.reel:not(.reel-ad)').forEach((el) => {
      el.hidden = !!term && !(el.dataset.search || '').includes(term);
    });
  });
  // Campaigns are supplied only by the approved ads configuration; never show demo/fake advertisers.
  function activeReelsAds() {
    const list = Array.isArray(window.NEXORA_REELS_ADS) ? window.NEXORA_REELS_ADS : [];
    return list.filter((ad) => ad && ad.status === 'active' && typeof ad.video_url === 'string' && /^https:\/\//i.test(ad.video_url));
  }

  function sponsoredReel(ad) {
    const video = h('video', { class: 'reel-video', src: ad.video_url, poster: /^https:\/\//i.test(ad.poster_url || '') ? ad.poster_url : '', playsinline: true, preload: 'metadata' });
    const brand = String(ad.brand || 'إعلان ممول').slice(0, 48);
    const headline = String(ad.headline || '').slice(0, 120);
    const ctaLabel = String(ad.cta_label || 'اكتشف الآن').slice(0, 24);
    const ctaUrl = /^https:\/\//i.test(ad.cta_url || '') ? ad.cta_url : '';
    const skip = h('button', { class: 'reel-ad-skip', type: 'button', hidden: true }, 'تخطي الإعلان');
    const cta = ctaUrl ? h('a', { class: 'reel-ad-cta', href: ctaUrl, target: '_blank', rel: 'noopener noreferrer' }, ctaLabel, icon('arrow-up-left', 16)) : null;
    const info = h('div', { class: 'reel-info reel-ad-info' },
      h('div', { class: 'reel-ad-label' }, 'إعلان ممول'),
      h('b', { class: 'reel-ad-brand' }, brand),
      headline ? h('div', { class: 'reel-cap' }, headline) : null,
      cta);
    const el = h('section', { class: 'reel reel-ad' }, video,
      h('div', { class: 'reel-ad-top' }, 'محتوى إعلاني'),
      h('div', { class: 'reel-ad-bottom' }, skip), info);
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


  function fit() { box.style.height = window.innerHeight + 'px'; }
  const onResize = () => fit(); window.addEventListener('resize', onResize); setTimeout(fit, 0); requestAnimationFrame(fit);

  const io = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      const v = en.target.querySelector('video'); if (!v) return;
      if (en.isIntersecting && en.intersectionRatio >= 0.7) {
        if (current && current !== v) current.pause();
        current = v; v.muted = muted;
        v.play().catch(() => { v.muted = true; muted = true; syncMute(); v.play().catch(() => {}); });
        const reels = [...feed.querySelectorAll('.reel')]; if (reels.indexOf(en.target) >= reels.length - 2) loadMore();
      } else { v.pause(); if (current === v) current = null; }
    });
  }, { root: feed, threshold: [0, 0.7] });

  function syncMute() { feed.querySelectorAll('video').forEach((v) => (v.muted = muted)); feed.querySelectorAll('.reel-mute').forEach((b) => { clear(b).append(icon(muted ? 'micoff' : 'speaker', 20)); b.setAttribute('aria-label', muted ? 'تشغيل الصوت' : 'كتم الصوت'); }); }

  function reel(post) {
    const a = post.author;
    const v = h('video', { class: 'reel-video', src: post.media_url, loop: true, playsinline: true, preload: 'metadata' });
    v.addEventListener('loadedmetadata', () => {
      const frameRatio = v.videoWidth / Math.max(1, v.videoHeight);
      const screenRatio = box.clientWidth / Math.max(1, box.clientHeight);
      v.classList.toggle('reel-video-wide', frameRatio > screenRatio * 1.08);
    });
    const likeBtn = h('button', { class: 'reel-act reel-like', type: 'button', 'aria-label': 'إعجاب' }), cBtn = h('button', { class: 'reel-act reel-comment', type: 'button', 'aria-label': 'التعليقات' }), saveBtn = h('button', { class: 'reel-act reel-save', type: 'button', 'aria-label': 'حفظ الفيديو' }), sBtn = h('button', { class: 'reel-act reel-share', type: 'button', 'aria-label': 'مشاركة' });
    const paint = () => {
      clear(likeBtn).append(icon('heart', 34), h('span', null, compact(post.nLikes))); likeBtn.classList.toggle('on', post.liked);
      clear(cBtn).append(icon('message-circle', 34), h('span', null, compact(post.nComments)));
      clear(saveBtn).append(icon(savedPostIds.has(post.id) ? 'bookmark-check' : 'bookmark', 33), h('span', null, compact(Number(post.nSaves || 0)))); saveBtn.classList.toggle('on', savedPostIds.has(post.id));
      clear(sBtn).append(icon('share-forward', 34), h('span', null, compact(post.nShares)));
    };
    likeBtn.onclick = async () => {
      const was = post.liked; post.liked = !was; post.nLikes += was ? -1 : 1; paint();
      try { if (was) await sb.from('likes').delete().eq('post_id', post.id).eq('user_id', state.me.id); else await sb.from('likes').insert({ post_id: post.id, user_id: state.me.id }); }
      catch (e) { post.liked = was; post.nLikes += was ? 1 : -1; paint(); toast(e.message, 'err'); }
    };
    cBtn.onclick = () => openComments(post, (d) => { post.nComments += d; paint(); });
    saveBtn.dataset.savedPost = post.id;
    saveBtn.setAttribute('aria-label', 'إضافة إلى المفضلة');
    saveBtn.onclick = async () => {
      const was = savedPostIds.has(post.id); saveBtn.disabled = true;
      try {
        if (was) { await sb.from('saved_reels').delete().eq('user_id', state.me.id).eq('post_id', post.id); savedPostIds.delete(post.id); toast('أُزيل من المفضلة'); }
        else { await sb.from('saved_reels').insert({ user_id: state.me.id, post_id: post.id }); savedPostIds.add(post.id); toast('تمت الإضافة إلى المفضلة'); }
        paint();
      } catch (e) { toast(e.message, 'err'); }
      finally { saveBtn.disabled = false; }
    };
    let shareOpenedAt = 0;
    const openShare = (e) => {
      e.preventDefault();
      e.stopPropagation();
      const now = Date.now();
      if (now - shareOpenedAt < 650) return;
      shareOpenedAt = now;
      try {
        sharePostSheet(post, { onShared: paint, onHidden: () => { el.remove(); io.unobserve(el); if (!feed.querySelector('.reel')) loadMore(); } });
      } catch (error) {
        console.error('[NEXORA reel share]', error);
        toast('خطأ المشاركة: ' + (error?.stack || error?.message || String(error)).split('\n').slice(0,3).join(' | '), 'err');
      }
    };
    sBtn.type = 'button';
    sBtn.setAttribute('aria-label', 'مشاركة الفيديو');
    sBtn.addEventListener('click', openShare);
    const playIcon = h('div', { class: 'reel-pause', hidden: true }, icon('play', 54));
    const muteBtn = h('button', { class: 'reel-mute', type: 'button', onclick: (e) => { e.stopPropagation(); muted = !muted; syncMute(); } }, icon(muted ? 'micoff' : 'speaker', 20));
    const userLink = h('a', { class: 'reel-user', href: '#/u/' + a.username }, avatar(a, 42), h('b', null, a.display_name || a.username, badge(a.role), verifiedBadge(a.is_verified)));
    let followButtons = [];
    const syncFollow = (following) => {
      if (followRail) {
        followRail.textContent = '';
        followRail.className = 'btn sm reel-plus' + (following ? ' following' : '');
        followRail.setAttribute('aria-label', following ? 'إلغاء متابعة صاحب الفيديو' : 'متابعة صاحب الفيديو');
        followRail.title = following ? 'إلغاء المتابعة' : 'متابعة';
      }
    };
    let railFollowing = false;
    const followRail = a.id !== state.me.id ? h('button', { class: 'btn sm reel-plus', type: 'button', 'aria-label': 'متابعة صاحب الفيديو' }) : null;
    const followInfo = null;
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
    followButtons = [followRail].filter(Boolean);
    const hashtags = [...new Set((String(post.body || '').match(/#[\p{L}\p{N}_]+/gu) || []))].slice(0, 6);
    const captionText = String(post.body || '').replace(/#[\p{L}\p{N}_]+/gu, '').trim();
    const soundName = post.sound_title || post.audio_title || 'الصوت الأصلي';
    const soundDisc = h('button', { class: 'reel-disc', type: 'button', 'aria-label': 'الصوت الأصلي', onclick: (e) => { e.stopPropagation(); muted = !muted; syncMute(); } }, icon('music', 25));
    saveBtn.dataset.saveCount = String(Number(post.nSaves || 0));
    sb.from('saved_reels').select('post_id').eq('post_id', post.id).count()
      .then((count) => { post.nSaves = Number(count || 0); saveBtn.dataset.saveCount = String(post.nSaves); paint(); })
      .catch((err) => console.warn('[NEXORA reel save count]', err));
    const el = h('section', { class: 'reel reel-full' }, v, h('div', { class: 'nexora-video-watermark', 'aria-hidden': 'true' }, h('b', null, 'NEXORA'), h('span', null, 'ياسر')), playIcon, muteBtn,
      h('div', { class: 'reel-side' },
        h('div', { class: 'reel-av-wrap' }, h('a', { class: 'reel-av', href: '#/u/' + a.username, 'aria-label': 'الملف الشخصي' }, avatar(a, 52)), followRail),
        likeBtn, cBtn, sBtn, saveBtn, soundDisc),
      h('div', { class: 'reel-meta' },
        h('div', { class: 'reel-user-row' }, userLink),
        captionText ? h('div', { class: 'reel-cap' }, captionText) : null,
        hashtags.length ? h('div', { class: 'reel-tags' }, hashtags.join('  ')) : null,
        h('div', { class: 'reel-music' }, icon('music', 15), h('span', null, soundName))
      ));
    el.dataset.search = [a.display_name, a.username, post.body].filter(Boolean).join(' ').toLowerCase();
    if (searchInput.value.trim() && !el.dataset.search.includes(searchInput.value.trim().toLowerCase())) el.hidden = true;
    const likeBurst = h('div', { class: 'reel-like-burst', 'aria-hidden': 'true' }, icon('heart', 76));
    el.append(likeBurst);
    let lastTapAt = 0, lastTapX = 0, lastTapY = 0, burstTimer = 0;
    el.addEventListener('pointerup', (e) => {
      if (e.target.closest('button,a')) return;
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
    el.addEventListener('click', (e) => { if (e.target.closest('button,a')) return; if (v.paused) { v.play().catch(() => {}); playIcon.hidden = true; } else { v.pause(); playIcon.hidden = false; } });
    v.addEventListener('play', () => (playIcon.hidden = true));
    v.addEventListener('error', () => { el.classList.add('bad'); });
    paint(); io.observe(el);
    return el;
  }

  async function loadMore() {
    if (loading || done || stopped) return; loading = true;
    const run = generation;
    try {
      let q = sb.from('posts').select(POST_SELECT).eq('media_type', 'video').order('created_at', { ascending: false }).limit(PAGE);
      if (mode === 'following') {
        if (followingIds === null) {
          const follows = await sb.from('follows').select('following_id').eq('follower_id', state.me.id);
          followingIds = (follows || []).map((r) => r.following_id).filter(Boolean);
        }
        if (!followingIds.length) {
          if (run === generation && !feed.querySelector('.reel')) {
            feed.append(h('div', { class: 'empty reels-empty' }, icon('users', 46), h('h3', null, 'تابع حسابات لتشاهد ريلزهم'), h('p', null, 'ستظهر مقاطع الأشخاص الذين تتابعهم هنا.')));
            done = true;
          }
          return;
        }
        q = q.in('author_id', followingIds);
      }
      if (before) q = q.lt('created_at', before);
      const rows = await enrichPosts(await q);
      if (run !== generation) return;
      const hid = hiddenReels();
      rows.filter((p) => p.media_url && !hid.has(p.id)).forEach((p) => {
        feed.append(reel(p));
        organicCount++;
        if (organicCount % AD_EVERY === 0) {
          const ad = activeReelsAds().find((item) => item.id && !shownAds.has(item.id));
          if (ad) { shownAds.add(ad.id); feed.append(sponsoredReel(ad)); }
        }
      });
      if (rows.length) before = rows.at(-1).created_at;
      if (rows.length < PAGE) done = true;
      if (!feed.querySelector('.reel') && !feed.querySelector('.reels-empty')) feed.append(h('div', { class: 'empty reels-empty' }, icon('video', 46), h('h3', null, mode === 'following' ? 'لا توجد ريلز من الحسابات التي تتابعها' : 'لا توجد فيديوهات بعد'), h('p', null, 'انشر أول فيديو من زر + وسيظهر هنا.')));
    } catch (e) {
      if (run === generation && !feed.querySelector('.reel')) {
        feed.querySelector('.reels-empty')?.remove();
        feed.append(h('div', { class: 'empty reels-empty' }, icon('alert-circle', 42), h('p', null, e.message)));
      }
    } finally { if (run === generation) loading = false; }
  }
  feed.append(h('div', { class: 'skeleton post-sk' }));
  loadMore().then(() => feed.querySelector('.skeleton')?.remove());

  const paintReelsBadge = () => {
    const count = Number(state.unreadChats || 0);
    messagesBadge.textContent = count > 9 ? '9+' : String(count);
    messagesBadge.hidden = !count;
  };
  document.addEventListener('m17:badges', paintReelsBadge);
  paintReelsBadge();

  return () => { stopped = true; io.disconnect(); document.removeEventListener('m17:badges', paintReelsBadge); window.removeEventListener('resize', onResize); feed.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); }); box.remove(); };
}

 
// Full-screen Reels page: ZIP design shell, retaining the existing live feed and interactions.
export function reelsPage(root) {
  document.body.classList.add('reels-on');
  root.classList.add('reels-view');
  let mode = 'all', stop = null;
  const host = h('div', { class: 'reels-host-full' });
  const tabAll = h('button', { class: 'reels-tab on', type: 'button', onclick: () => setMode('all') }, 'ريلز');
  const tabFol = h('button', { class: 'reels-tab', type: 'button', onclick: () => setMode('following') }, 'أتابعه');
  const head = h('header', { class: 'reels-head' },
    h('a', { class: 'reels-logo', href: '#/home', 'aria-label': 'NEXORA الرئيسية' }, h('b', null, 'N'), 'EXORA'),
    h('div', { class: 'reels-tabs' }, tabAll, tabFol),
    h('button', { class: 'reels-search', type: 'button', 'aria-label': 'بحث', onclick: () => (location.hash = '#/people-search') }, icon('search', 26)));
  function mount() { stop?.(); stop = reelsView(host, { full: true, mode }); }
  function setMode(next) {
    if (next === mode) return;
    mode = next;
    tabAll.classList.toggle('on', mode === 'all');
    tabFol.classList.toggle('on', mode === 'following');
    mount();
  }
  root.append(h('div', { class: 'reels-page' }, host, head));
  mount();
  return () => { stop?.(); stop = null; document.body.classList.remove('reels-on'); root.classList.remove('reels-view'); };
}
