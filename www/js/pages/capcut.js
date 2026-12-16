import { h, icon, avatar, clear, toast } from '../lib/dom.js';
import { openCapCutTemplateSearch } from '../lib/capcut-visual-match.js';
import { sb, enrichPosts, POST_SELECT } from '../api.js';

// CapCut design gallery: videos from the community, with a template action only
// when a real template URL was detected and stored with the post.
export async function capcutPage(root) {
  const page = h('section', { class: 'capcut-page' });
  const head = h('header', { class: 'capcut-head' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'رجوع', onclick: () => { location.hash = '#/home'; } }, icon('arrow-right', 22)),
    h('div', { class: 'grow' }, h('h2', null, 'تصميمات CapCut'), h('p', null, 'استعرض الفيديوهات والقوالب الإبداعية')),
    h('span', { class: 'capcut-logo' }, 'C'));
  const grid = h('div', { class: 'capcut-grid' });
  const status = h('div', { class: 'capcut-status' }, h('span', { class: 'capcut-loader' }), ' جارٍ تحميل التصميمات...');
  page.append(head, status, grid);
  root.append(page);
  let stopped = false;
  try {
    const rows = await sb.from('posts').select(POST_SELECT).eq('media_type', 'video').order('created_at', { ascending: false }).limit(60);
    if (stopped) return;
    const posts = await enrichPosts(rows || []);
    if (stopped) return;
    clear(status);
    if (!posts.length) {
      status.append(icon('clapperboard', 38), h('b', null, 'لسه ما في تصميمات'), h('span', null, 'أول فيديوهات المجتمع رح تظهر هون.'));
      return () => { stopped = true; };
    }
    status.remove();
    for (const post of posts) {
      if (!post.media_url) continue;
      const video = h('video', { class: 'capcut-video', src: post.media_url, playsinline: true, preload: 'metadata', controls: true });
      const author = post.author || {};
      const info = h('div', { class: 'capcut-author' }, avatar(author, 34),
        h('div', { class: 'grow' }, h('b', null, author.display_name || author.username || 'مستخدم'), h('small', null, (post.body || 'تصميم فيديو').slice(0, 72))));
      const actions = h('div', { class: 'capcut-actions' });
      if (post.capcut_template_url && /^https:\/\//i.test(post.capcut_template_url)) {
        const tryBtn = h('button', { class: 'capcut-try', type: 'button', onclick: () => {
          const url = post.capcut_template_url;
          try {
            const browser = window.Capacitor?.Plugins?.Browser;
            const opening = browser?.open ? browser.open({ url }) : Promise.reject(new Error('Browser plugin unavailable'));
            opening.catch(() => { window.location.href = url; });
          } catch { window.location.href = url; }
        } }, icon('external-link', 16), 'جرّب القالب على CapCut');
        actions.append(tryBtn);
      } else if (post.capcut_search_query) {
        actions.append(h('button', { class: 'capcut-try capcut-similar', type: 'button', onclick: () => {
          openCapCutTemplateSearch(post.capcut_search_query);
          toast('نسخنا كلمات البحث. الصقها في بحث القوالب داخل CapCut.');
        } }, icon('search', 16), 'ابحث عن قالب مشابه'));
      } else {
        actions.append(h('span', { class: 'capcut-no-template' }, 'فيديو تصميم'));
      }
      grid.append(h('article', { class: 'capcut-card' }, video, info, actions));
    }
    if (!grid.children.length) status.textContent = 'لا توجد فيديوهات قابلة للعرض حالياً.';
  } catch (error) {
    clear(status).append(icon('alert-circle', 28), h('b', null, 'تعذّر تحميل التصميمات'), h('span', null, error.message || 'تحقق من اتصال الإنترنت'));
  }
  return () => { stopped = true; grid.querySelectorAll('video').forEach(v => { v.pause(); v.removeAttribute('src'); v.load(); }); };
}
