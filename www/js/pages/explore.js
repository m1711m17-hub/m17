import { h, icon, avatar, clear, toast, badge } from '../lib/dom.js';
import { sb, state, PROFILE_MINI, enrichPosts, POST_SELECT } from '../api.js';
import { headerBar, bellButton } from './home.js';
import { followButton, tile, postsViewer } from './profile.js';
import { reelsView } from './reels.js';

export function userRow(p, extra) {
  return h('a', { class: 'user-row', href: `#/u/${p.username}` }, avatar(p, 46),
    h('div', { class: 'grow' }, h('div', { class: 'p-name' }, p.display_name || p.username, badge(p.role)), h('div', { class: 'muted small' }, '@' + p.username, p.is_private ? ' · 🔒' : '')), extra);
}

export async function explorePage(root) {
  const input = h('input', { class: 'input search', placeholder: 'ابحث عن مستخدمين...', type: 'search' });
  const results = h('div'), discover = h('div');
  const reelsHost = h('div', { class: 'reels-host', hidden: true });
  const wrap = h('div', { class: 'search-wrap' }, icon('search', 20), input);
  let tab = 'all', stopReels = null, media = null;
  const tabs = h('div', { class: 'chips explore-tabs' });
  const grid = h('div', { class: 'pg-grid ex-grid' });
  const TABS_EX = [['all', 'الكل', 'grid'], ['reels', 'الريلز', 'video'], ['posts', 'المنشورات', 'image'], ['clips', 'المقاطع', 'play'], ['people', 'الأشخاص', 'users']];
  function paintTabs() {
    clear(tabs).append(...TABS_EX.map(([k, l, ic]) => h('button', { class: 'chip' + (tab === k ? ' on' : ''), type: 'button', onclick: () => setTab(k) }, icon(ic, 16), l)));
  }
  async function paintGrid() {
    clear(grid);
    if (!media) {
      grid.append(h('div', { class: 'skeleton post-sk' }));
      try { media = (await enrichPosts(await sb.from('posts').select(POST_SELECT).order('created_at', { ascending: false }).limit(90))).filter((r) => r.media_url); }
      catch (e) { return clear(grid).append(h('div', { class: 'empty small' }, e.message)); }
    }
    const list = media.filter((r) => tab === 'all' || (tab === 'clips' ? r.media_type === 'video' : r.media_type !== 'video'));
    clear(grid);
    if (!list.length) return grid.append(h('div', { class: 'empty small' }, 'لا يوجد محتوى بعد'));
    list.forEach((r, i) => grid.append(tile(r, () => postsViewer(list, i))));
  }
  function setTab(k) {
    tab = k; paintTabs();
    const r = k === 'reels', ppl = k === 'people', g = !r && !ppl;
    wrap.hidden = !ppl; results.hidden = !ppl; discover.hidden = !ppl; reelsHost.hidden = !r; grid.hidden = !g;
    document.body.classList.toggle('reels-on', r);
    if (r && !stopReels) stopReels = reelsView(reelsHost);
    if (!r && stopReels) { stopReels(); stopReels = null; }
    if (g) paintGrid();
    if (ppl) input.focus();
  }
  root.append(headerBar('استكشاف', { right: [h('button', { class: 'icon-btn', 'aria-label': 'بحث', onclick: () => setTab('people') }, icon('search', 22)), h('button', { class: 'icon-btn accent', 'aria-label': 'NEXORA AI', title: 'NEXORA AI', onclick: () => (location.hash = '#/ai') }, icon('bolt', 22)), bellButton()] }),
    h('div', { class: 'page' }, tabs, wrap, results, discover, grid, reelsHost));
  wrap.hidden = true; results.hidden = true; discover.hidden = true;
  paintTabs(); paintGrid();

  async function loadDiscover() {
    try {
      const fol = (await sb.from('follows').select('following_id').eq('follower_id', state.me.id)).map((r) => r.following_id);
      const exclude = new Set([state.me.id, ...fol]);
      const users = await sb.from('profiles').select(PROFILE_MINI).order('created_at', { ascending: false }).limit(60);
      const sugg = users.filter((u) => !exclude.has(u.id)).slice(0, 40);
      clear(discover);
      if (sugg.length) discover.append(h('h3', { class: 'sec' }, 'أشخاص قد تعرفهم'), h('div', { class: 'card-list' }, sugg.map((u) => userRow(u, followButton(u, { small: true })))));
      else discover.append(h('div', { class: 'empty' }, icon('users', 44), h('p', null, 'تتابع جميع المستخدمين حالياً')));
    } catch (e) { clear(discover).append(h('div', { class: 'empty' }, e.message)); }
  }

  let t = null, seq = 0;
  input.addEventListener('input', () => {
    clearTimeout(t);
    const q = input.value.trim().replace(/^@/, '');
    if (!q) { clear(results); discover.style.display = ''; return; }
    discover.style.display = 'none';
    t = setTimeout(async () => {
      const my = ++seq;
      try {
        const safe = q.replace(/[%*,()\\]/g, ' ').trim(); if (!safe) return;
        const users = await sb.from('profiles').select(PROFILE_MINI).or(`username.ilike.*${safe}*,display_name.ilike.*${safe}*`).limit(30);
        if (my !== seq) return;
        users.sort((a, b) => (b.username === safe.toLowerCase()) - (a.username === safe.toLowerCase()));
        clear(results);
        if (!users.length) return results.append(h('div', { class: 'empty' }, icon('search', 44), h('p', null, 'لا نتائج مطابقة')));
        if (users.length) results.append(h('h3', { class: 'sec' }, 'المستخدمون'), h('div', { class: 'card-list' }, users.filter((u) => u.id !== state.me.id || true).map((u) => userRow(u, u.id === state.me.id ? null : followButton(u, { small: true })))));
      } catch (e) { toast(e.message, 'err'); }
    }, 350);
  });
  await loadDiscover();
  return () => { stopReels?.(); document.body.classList.remove('reels-on'); };
}
