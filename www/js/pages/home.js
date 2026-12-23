import { h, icon, clear, toast } from '../lib/dom.js';
import { sb, state, enrichPosts, followingIds, POST_SELECT, isStaff } from '../api.js';
import { postCard } from './postcard.js';
import { loadStoryGroups, storyBar } from './stories.js';
import { liveStrip } from './live.js';

export function headerBar(title, { back = false, right = [] } = {}) {
  return h('header', { class: 'topbar' },
    back ? h('button', { class: 'icon-btn', 'aria-label': 'رجوع', onclick: () => (history.length > 1 ? history.back() : (location.hash = '#/home')) }, icon('back', 22)) : null,
    h('div', { class: 'topbar-title' }, title), h('div', { class: 'row' }, right));
}
export function bellButton() {
  const dot = h('span', { class: 'dot', style: { display: 'none' } });
  const b = h('button', { class: 'icon-btn', 'aria-label': 'الإشعارات', onclick: () => (location.hash = '#/notifications') }, icon('bell', 23), dot);
  const upd = () => { dot.style.display = state.unreadNotifs ? 'flex' : 'none'; dot.textContent = state.unreadNotifs > 9 ? '9+' : state.unreadNotifs; };
  document.addEventListener('m17:badges', upd); upd();
  return b;
}

export async function homePage(root) {
  const feed = h('div', { class: 'feed' });
  const storiesBox = h('div'); const lives = liveStrip();
  const more = h('button', { class: 'btn ghost block', style: { display: 'none' } }, 'عرض المزيد');
  const searchButton = h('button', { class: 'icon-btn', 'aria-label': 'بحث', onclick: () => (location.hash = '#/people-search') }, icon('search', 23));
  const composer = h('button', { class: 'home-composer', type: 'button', onclick: () => (location.hash = '#/compose') },
    h('span', { class: 'home-composer-avatar' }, state.me?.avatar_url ? h('img', { src: state.me.avatar_url, alt: '' }) : icon('user', 22)),
    h('span', { class: 'home-composer-prompt' }, 'بم تفكر؟'),
    h('span', { class: 'home-composer-action' }, icon('edit', 21)));
  const homeTabs = h('nav', { class: 'home-feed-tabs', 'aria-label': 'أقسام الصفحة الرئيسية' },
    h('a', { class: 'home-feed-tab active', href: '#/home' }, icon('home', 18), 'الكل'),
    h('a', { class: 'home-feed-tab', href: '#/explore' }, icon('users', 18), 'متابعة'),
    h('a', { class: 'home-feed-tab', href: '#/explore' }, icon('star', 18), 'مقترحة'),
    h('a', { class: 'home-feed-tab', href: '#/reels' }, icon('play', 18), 'ريلز'));
  root.append(headerBar(h('span', { class: 'logo-text' }, 'NEXORA ', h('span', { class: 'logo-pro' }, 'PRO')), { right: [bellButton(), searchButton] }),
    h('div', { class: 'page home-page' }, lives, composer, storiesBox, homeTabs, feed, more));
  let ids = [], before = null, loading = false;
  const PAGE = 15;

  async function loadStories() {
    try { const groups = await loadStoryGroups(ids); clear(storiesBox).append(storyBar(groups, loadStories)); }
    catch { clear(storiesBox); }
  }
  async function loadMore() {
    if (loading) return; loading = true; more.disabled = true;
    try {
      let q = sb.from('posts').select(POST_SELECT).in('author_id', [state.me.id, ...ids]).or('media_type.is.null,media_type.neq.video').order('created_at', { ascending: false }).limit(PAGE);
      if (before) q = q.lt('created_at', before);
      const rows = await enrichPosts(await q);
      rows.forEach((p) => feed.append(postCard(p)));
      if (rows.length) before = rows.at(-1).created_at;
      more.style.display = rows.length === PAGE ? '' : 'none';
      if (!feed.children.length) feed.append(h('div', { class: 'empty' }, icon('users', 44), h('h3', null, 'صفحتك الرئيسية فارغة'), h('p', null, 'تابع الحسابات التي تحبها لتظهر منشوراتها هنا.'), h('a', { class: 'btn primary', href: '#/explore' }, 'استكشف الآن')));
    } catch (e) { toast(e.message, 'err'); } finally { loading = false; more.disabled = false; }
  }
  more.onclick = loadMore;
  feed.append(...[1, 2].map(() => h('div', { class: 'skeleton post-sk' })));
  try { ids = await followingIds(); } catch (e) { toast(e.message, 'err'); }
  clear(feed);
  await Promise.all([loadStories(), loadMore()]);
  const io = new IntersectionObserver((en) => { if (en[0].isIntersecting && more.style.display !== 'none') loadMore(); }, { rootMargin: '400px' });
  io.observe(more);
  return () => { io.disconnect(); lives.cleanup?.(); };
}
