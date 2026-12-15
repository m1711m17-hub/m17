import { h, icon, avatar, clear, toast, badge, verifiedBadge } from '../lib/dom.js';
import { sb, state, PROFILE_MINI } from '../api.js';
import { headerBar, bellButton } from './home.js';
import { followButton } from './profile.js';
import { reelsView } from './reels.js';
import { openWatch } from './live.js';

export function userRow(p, extra) {
  return h('a', { class: 'user-row', href: `#/u/${p.username}` }, avatar(p, 46),
    h('div', { class: 'grow' }, h('div', { class: 'p-name' }, p.display_name || p.username, badge(p.role), verifiedBadge(p.is_verified)), h('div', { class: 'muted small' }, '@' + p.username, p.is_private ? ' · 🔒' : '')), extra);
}

export async function explorePage(root) {
  const input = h('input', { class: 'input search', placeholder: 'ابحث عن مستخدمين...', type: 'search' });
  const results = h('div'), discover = h('div'), liveHost = h('div', { class: 'live-discover', hidden: true });
  const reelsHost = h('div', { class: 'reels-host', hidden: true });
  const wrap = h('div', { class: 'search-wrap' }, icon('search', 20), input);
  let tab = 'posts', stopReels = null, liveRows = [], liveProfiles = new Map(), liveCategory = 'الكل', liveLoaded = false;
  const liveCats = ['الكل', 'ألعاب', 'دردشة', 'موسيقى', 'متنوع'];
  const liveCatBar = h('div', { class: 'chips live-cats' });
  function liveCatOf(l) { const t = String(l.title || '').toLowerCase(); if (/لعب|game|pubg|ببجي|فري فاير/.test(t)) return 'ألعاب'; if (/موسيقى|غناء|music|أغاني/.test(t)) return 'موسيقى'; if (/دردشة|سوالف|chat|حديث/.test(t)) return 'دردشة'; return 'متنوع'; }
  function paintLiveCats() { clear(liveCatBar).append(...liveCats.map(c => h('button', { class: 'chip' + (liveCategory === c ? ' on' : ''), type: 'button', onclick: () => { liveCategory = c; paintLiveCats(); renderLives(); } }, c))); }
  async function loadLives(force = false) {
    if (liveLoaded && !force) return renderLives();
    try {
      liveRows = (await sb.rpc('live_now')) || [];
      const ids = [...new Set(liveRows.map(l => l.host_id).filter(Boolean))];
      const profiles = ids.length ? await sb.from('profiles').select(PROFILE_MINI).in('id', ids) : [];
      liveProfiles = new Map(profiles.map(p => [p.id, p])); liveLoaded = true; renderLives();
    } catch (e) { clear(liveHost).append(h('div', { class: 'empty' }, 'تعذّر تحميل البثوث الآن. ', h('button', { class: 'btn ghost', type: 'button', onclick: () => loadLives(true) }, 'إعادة المحاولة'))); }
  }
  function renderLives() {
    const q = input.value.trim().replace(/^@/, '').toLowerCase();
    const allTerm = ['لايف', 'live', 'بث', 'مباشر'].includes(q);
    const rows = liveRows.filter(l => l.host_id !== state.me.id).filter(l => {
      const p = liveProfiles.get(l.host_id) || {}; const text = [l.title, p.display_name, p.username].join(' ').toLowerCase();
      return (!q || allTerm || text.includes(q)) && (liveCategory === 'الكل' || liveCatOf(l) === liveCategory);
    });
    clear(liveHost).append(liveCatBar);
    if (!rows.length) { liveHost.append(h('div', { class: 'empty' }, icon('radio', 42), h('p', null, liveRows.length ? 'ما في بثوث مطابقة حالياً' : 'ما في بث مباشر حالياً'), h('button', { class: 'btn ghost', type: 'button', onclick: () => loadLives(true) }, 'تحديث البثوث'))); return; }
    liveHost.append(h('div', { class: 'live-discover-grid' }, ...rows.map(l => {
      const p = liveProfiles.get(l.host_id) || { id: l.host_id };
      return h('button', { class: 'live-discover-card', type: 'button', onclick: () => openWatch(l, p) },
        h('span', { class: 'live-discover-cover' }, h('span', { class: 'live-discover-avatar' }, avatar(p, 58)), h('span', { class: 'live-discover-badge' }, '● LIVE'), h('span', { class: 'live-discover-viewers' }, icon('eye', 13), ' ', Number(l.viewers || 0).toLocaleString('ar'))),
        h('span', { class: 'live-discover-meta' }, h('b', null, p.display_name || p.username || 'مضيف NEXORA'), h('small', null, l.title || 'بث مباشر الآن')));
    })));
  }
  const tabs = h('div', { class: 'chips explore-tabs' });
  function paintTabs() {
    clear(tabs).append(...[['posts', 'الأشخاص', 'users'], ['live', 'LIVE', 'radio'], ['reels', 'ريلز', 'video']].map(([k, l, ic]) => h('button', { class: 'chip' + (tab === k ? ' on' : ''), type: 'button', onclick: () => setTab(k) }, icon(ic, 16), l)));
  }
  function setTab(k) {
    tab = k; paintTabs();
    const r = k === 'reels', l = k === 'live';
    wrap.hidden = r; results.hidden = r || l; discover.hidden = r || l; liveHost.hidden = !l; reelsHost.hidden = !r;
    document.body.classList.toggle('reels-on', r);
    if (r && !stopReels) stopReels = reelsView(reelsHost);
    if (!r && stopReels) { stopReels(); stopReels = null; }
    if (l) { input.placeholder = 'ابحث عن بث أو مذيع... اكتب لايف لعرض الكل'; paintLiveCats(); loadLives(); }
    else input.placeholder = 'ابحث عن مستخدمين...';
  }
  root.append(headerBar('استكشاف', { right: [h('button', { class: 'icon-btn accent', 'aria-label': 'NEXORA AI', title: 'NEXORA AI', onclick: () => (location.hash = '#/ai') }, icon('bolt', 22)), bellButton()] }),
    h('div', { class: 'page' }, tabs, wrap, results, discover, liveHost, reelsHost));
  paintTabs();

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
    if (tab === 'live') { renderLives(); return; }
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
  const liveRefresh = setInterval(() => { if (tab === 'live' && !document.hidden) loadLives(true); }, 12000);
  return () => { clearInterval(liveRefresh); stopReels?.(); document.body.classList.remove('reels-on'); };
}
