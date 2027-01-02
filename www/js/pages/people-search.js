import { h, icon, avatar, clear, badge, verifiedBadge, memberRankBadge } from '../lib/dom.js';
import { sb, state, PROFILE_MINI, POST_SELECT, enrichPosts } from '../api.js';

// Standalone people search opened from the Reels search icon.
export async function peopleSearchPage(root) {
  document.body.classList.add('people-search-on');
  let stopped = false, timer = null, seq = 0;
  const videoObservers = [];
  const videoSources = new WeakMap();
  const videoObserver = 'IntersectionObserver' in window ? new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      const video = entry.target;
      const source = videoSources.get(video);
      if (!source || stopped) return;
      if (entry.isIntersecting) {
        if (!source.loaded) {
          video.src = source.url;
          video.load();
          source.loaded = true;
        }
        video.play().catch(() => {});
      } else video.pause();
    });
  }, { rootMargin: '160px 0px' }) : null;
  const back = h('button', { class: 'ps-back', type: 'button', 'aria-label': 'رجوع', onclick: () => { location.hash = '#/reels'; } }, icon('arrow-right', 22));
  const input = h('input', { class: 'ps-input', type: 'search', placeholder: 'ابحث عن الأشخاص بالاسم أو اسم المستخدم...', autocomplete: 'off' });
  const people = h('div', { class: 'ps-people-grid' });
  const peopleStatus = h('div', { class: 'ps-status' }, 'أشخاص قد تعرفهم');
  const videos = h('div', { class: 'ps-video-grid' });
  const page = h('section', { class: 'people-search-page' },
    h('header', { class: 'ps-header' }, back, h('h2', null, 'البحث عن الأشخاص')),
    h('label', { class: 'ps-searchbox' }, icon('search', 21), input),
    h('div', { class: 'ps-section-head' }, h('b', null, 'الأشخاص'), h('span', { class: 'ps-muted' }, 'حتى 6 أشخاص')),
    people, peopleStatus,
    h('div', { class: 'ps-section-head ps-video-title' }, h('b', null, 'فيديوهات عشوائية'), h('span', { class: 'ps-muted' }, 'من منشورات المجتمع')),
    videos);
  root.append(page);

  function personCard(p) {
    return h('a', { class: 'ps-person', href: '#/u/' + encodeURIComponent(p.username || '') },
      avatar(p, 58),
      h('b', null, p.display_name || p.username || 'مستخدم', badge(p.role), memberRankBadge(p.member_rank), verifiedBadge(p.is_verified)),
      h('small', null, '@' + (p.username || '')));
  }
  async function searchPeople(term = '') {
    const id = ++seq;
    clear(people); clear(peopleStatus);
    peopleStatus.textContent = term ? 'جارٍ البحث...' : 'جارٍ تحميل الأشخاص...';
    try {
      let q = sb.from('profiles').select(PROFILE_MINI).neq('id', state.me.id).limit(6);
      if (term) {
        const safe = term.replace(/[^a-z0-9_\u0600-\u06FF\s]/gi, ' ').replace(/\s+/g, ' ').trim();
        if (!safe) { peopleStatus.textContent = 'اكتب اسم الشخص للبحث'; return; }
        q = sb.from('profiles').select(PROFILE_MINI).or(`username.ilike.*${safe}*,display_name.ilike.*${safe}*`).neq('id', state.me.id).limit(6);
      } else q = q.order('created_at', { ascending: false });
      const rows = await q;
      if (stopped || id !== seq) return;
      clear(peopleStatus);
      if (!rows?.length) { peopleStatus.textContent = term ? 'لم نعثر على أشخاص بهذا الاسم' : 'لا يوجد أشخاص لعرضهم حالياً'; return; }
      rows.slice(0, 6).forEach((p) => people.append(personCard(p)));
    } catch (e) {
      if (!stopped && id === seq) { clear(peopleStatus); peopleStatus.textContent = 'تعذّر تحميل الأشخاص'; }
    }
  }
  async function loadRandomVideos() {
    try {
      const rows = await enrichPosts(await sb.from('posts').select(POST_SELECT).eq('media_type', 'video').order('created_at', { ascending: false }).limit(24));
      if (stopped) return;
      const shuffled = [...(rows || [])].filter((p) => p.media_url).sort(() => Math.random() - 0.5).slice(0, 8);
      clear(videos);
      if (!shuffled.length) { videos.append(h('div', { class: 'ps-empty' }, 'لا توجد فيديوهات حالياً')); return; }
      shuffled.forEach((p) => {
        const video = h('video', { class: 'ps-video-preview', muted: true, loop: true, playsinline: true, preload: 'none' });
        const fallback = h('div', { class: 'ps-video-fallback', hidden: true }, icon('video', 32));
        const card = h('a', { class: 'ps-video-card', href: '#/post/' + p.id }, video, fallback,
          h('span', null, p.author?.display_name || p.author?.username || 'M17'));
        video.addEventListener('error', () => { video.hidden = true; fallback.hidden = false; });
        if (videoObserver) {
          videoSources.set(video, { url: p.media_url, loaded: false });
          videoObserver.observe(video);
        } else {
          video.src = p.media_url;
          video.load();
          video.play().catch(() => {});
        }
        videos.append(card);
      });
    } catch { if (!stopped) videos.append(h('div', { class: 'ps-empty' }, 'تعذّر تحميل الفيديوهات')); }
  }
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => searchPeople(input.value.trim()), 280); });
  await Promise.all([searchPeople(), loadRandomVideos()]);
  return () => { stopped = true; ++seq; clearTimeout(timer); videoObserver?.disconnect(); document.body.classList.remove('people-search-on'); videos.querySelectorAll('video').forEach((v) => { v.pause(); v.removeAttribute('src'); v.load(); }); page.remove(); };
}
