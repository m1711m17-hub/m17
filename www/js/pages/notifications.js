import { watchHost } from './live.js';
import { h, icon, avatar, clear, toast, timeAgo, dayLabel, verifiedBadge } from '../lib/dom.js';
import { sb, state, refreshBadges, bus, PROFILE_MINI } from '../api.js';
import { headerBar } from './home.js';
import { updateCard, updateState, checkForUpdates, getWhatsappUrl, openExternal } from '../update.js';

const FILTERS = [['all', 'الكل'], ['like', 'إعجابات'], ['comment', 'تعليقات'], ['follow', 'متابعات'], ['broadcast', 'الإدارة']];
const TEXT = { like: 'أعجب بمنشورك', comment: 'علّق على منشورك', follow: 'بدأ بمتابعتك', live: 'بدأ بثاً مباشراً' };
const ICON = { like: 'heart', comment: 'comment', follow: 'users', broadcast: 'megaphone', system: 'bell', live: 'live' };

export async function notificationsPage(root) {
  let filter = 'all', rows = [], waUrl = '', loading = false, disposed = false, request = 0;
  const chips = h('div', { class: 'chips scroll' });
  const list = h('div', { class: 'notifs' });
  const markAll = h('button', { class: 'btn ghost sm', onclick: async () => {
    try {
      await sb.from('notifications').update({ is_read: true }).eq('user_id', state.me.id).neq('type', 'message').eq('is_read', false);
      rows.forEach((n) => (n.is_read = true)); paint(); await refreshBadges();
    } catch (e) { toast(e.message, 'err'); }
  } }, 'تعليم الكل كمقروء');
  root.append(headerBar('الإشعارات', { right: [markAll] }), h('div', { class: 'page' }, chips, list));

  async function loadRows() {
    if (loading || disposed) return;
    loading = true; const seq = ++request;
    try {
      const result = await sb.from('notifications').select('*,actor:profiles!notifications_actor_id_fkey(id,username,display_name,avatar_url,role,is_verified)').eq('user_id', state.me.id).neq('type', 'message').order('created_at', { ascending: false }).limit(100);
      if (disposed || seq !== request) return;
      rows = (result || []).filter((n) => n.type !== 'system');
      paint();
      if (rows.some((n) => !n.is_read)) {
        await sb.from('notifications').update({ is_read: true }).eq('user_id', state.me.id).neq('type', 'message').eq('is_read', false);
        rows.forEach((n) => (n.is_read = true));
        await refreshBadges();
        if (!disposed) paint();
      }
    } catch (e) {
      if (!disposed) clear(list).append(h('div', { class: 'empty' }, e.message));
    } finally { loading = false; }
  }

  async function openNotification(n) {
    if (!n.is_read) {
      try {
        await sb.from('notifications').update({ is_read: true }).eq('id', n.id).eq('user_id', state.me.id);
        n.is_read = true; paint(); await refreshBadges();
      } catch (e) { toast(e.message, 'err'); }
    }
    if (n.type === 'like' || n.type === 'comment') location.hash = `#/post/${n.post_id}`;
    else if (n.type === 'follow' && n.actor) location.hash = `#/u/${n.actor.username}`;
    else if (n.type === 'live' && n.actor) watchHost(n.actor.id);
  }

  function paint() {
    clear(chips).append(...FILTERS.map(([k, l]) => h('button', { class: 'chip' + (k === filter ? ' on' : ''), onclick: () => { filter = k; paint(); } }, l)));
    clear(list);
    const uc = updateCard(h); if (uc) list.append(uc);
    if (waUrl) list.append(h('button', { class: 'upd-card wa', onclick: () => openExternal(waUrl) }, h('b', null, '💬 انضم إلى مجموعة NEXORA على واتساب'), h('div', { class: 'muted' }, 'للدعم والأخبار والتحديثات')));
    const items = rows.filter((n) => filter === 'all' || (filter === 'broadcast' ? ['broadcast', 'system'].includes(n.type) : n.type === filter));
    if (!items.length) return list.append(h('div', { class: 'empty' }, icon('bell', 44), h('h3', null, 'لا توجد إشعارات'), h('p', null, 'ستظهر هنا الإعجابات والتعليقات والمتابعات.')));
    let day = '';
    items.forEach((n) => {
      const d = dayLabel(n.created_at);
      if (d !== day) { day = d; list.append(h('div', { class: 'day-sep left' }, d)); }
      const a = n.actor;
      const text = n.type === 'broadcast' || n.type === 'system'
        ? h('div', null, h('b', null, n.title || 'إشعار من الإدارة'), h('div', { class: 'muted' }, n.body))
        : h('div', null, h('b', null, a?.display_name || a?.username || 'مستخدم', verifiedBadge(a?.is_verified)), ' ' + (TEXT[n.type] || 'أرسل إليك إشعاراً'), n.body && n.type !== 'follow' ? h('div', { class: 'muted ellipsis' }, '“' + n.body + '”') : null);
      list.append(h('button', { class: 'notif' + (n.is_read ? '' : ' unread'), onclick: () => openNotification(n) },
        h('div', { class: 'n-av' }, a ? avatar(a, 46) : h('div', { class: 'n-ico' }, icon(ICON[n.type] || 'bell', 22)), h('span', { class: 'n-type ' + n.type }, icon(ICON[n.type] || 'bell', 12))),
        h('div', { class: 'grow' }, text, h('div', { class: 'muted small' }, timeAgo(n.created_at)))));
    });
  }

  await loadRows();
  Promise.all([checkForUpdates(), getWhatsappUrl()]).then(([, w]) => { if (!disposed) { waUrl = w || ''; paint(); } }).catch(() => {});
  const onNotification = (e) => {
    if (!e.detail || e.detail.user_id === state.me.id) { loadRows(); refreshBadges(); }
  };
  const onResume = () => { loadRows(); refreshBadges(); };
  bus.addEventListener('rt:notification', onNotification);
  bus.addEventListener('m17:resume', onResume);
  return () => {
    disposed = true; bus.removeEventListener('rt:notification', onNotification); bus.removeEventListener('m17:resume', onResume);
  };
}


// Dedicated "new followers" screen, matching the reference layout.
export async function followersPage(root) {
  root.classList.add('inbox-sub');
  const page = h('div', { class: 'page social-notify-page followers-screen' });
  const recent = h('div', { class: 'followers-recent' });
  const suggestions = h('div', { class: 'followers-suggestions' });
  root.append(headerBar('متابعون جدد', { back: true }), page);
  page.append(recent, h('div', { class: 'followers-show-more' }), h('h3', { class: 'sec' }, 'حسابات مقترحة ⓘ'), suggestions);
  let expanded = false, followIds = new Set(), followerRows = [], suggestionRows = [];
  const showMore = page.querySelector('.followers-show-more');
  async function load() {
    try {
      const [notes, following] = await Promise.all([
        sb.from('notifications').select('id,type,created_at,actor:profiles!notifications_actor_id_fkey(id,username,display_name,avatar_url,role,is_verified)').eq('user_id', state.me.id).eq('type', 'follow').order('created_at', { ascending: false }).limit(30),
        sb.from('follows').select('following_id').eq('follower_id', state.me.id).limit(500)
      ]);
      followerRows = notes || []; followIds = new Set((following || []).map(x => x.following_id));
      const excluded = new Set([state.me.id, ...followIds, ...followerRows.map(n => n.actor?.id).filter(Boolean)]);
      const all = await sb.from('profiles').select(PROFILE_MINI).neq('id', state.me.id).limit(40);
      suggestionRows = (all || []).filter(p => !excluded.has(p.id)).slice(0, 15);
      paint();
    } catch (e) { clear(recent).append(h('div', { class: 'empty' }, e.message)); }
  }
  function paint() {
    clear(recent);
    const shown = expanded ? followerRows : followerRows.slice(0, 3);
    if (!shown.length) recent.append(h('div', { class: 'empty small' }, 'لا يوجد متابعون جدد حالياً'));
    shown.forEach(n => {
      const p = n.actor; if (!p) return;
      recent.append(h('div', { class: 'follower-line' },
        h('a', { href: '#/u/' + p.username, class: 'follower-person' }, avatar(p, 62), h('div', { class: 'grow' }, h('b', null, p.display_name || p.username, verifiedBadge(p.is_verified)), h('div', { class: 'muted' }, 'بدأ في متابعتك. ' + timeAgo(n.created_at)))),
        h('a', { class: 'btn sm follower-message', href: '#/chat/' + p.username }, 'مراسلة')));
    });
    clear(showMore);
    if (followerRows.length > 3) showMore.append(h('button', { class: 'followers-more-btn', onclick: () => { expanded = !expanded; paint(); } }, expanded ? 'عرض أقل⌃' : 'عرض الكل⌄'));
    clear(suggestions);
    if (!suggestionRows.length) suggestions.append(h('div', { class: 'empty small' }, 'لا توجد حسابات مقترحة حالياً'));
    suggestionRows.forEach(p => {
      const follow = h('button', { class: 'btn sm follow-action' + (followIds.has(p.id) ? ' following' : ''), onclick: async () => {
        follow.disabled = true;
        try {
          if (followIds.has(p.id)) { await sb.from('follows').delete().eq('follower_id', state.me.id).eq('following_id', p.id); followIds.delete(p.id); }
          else { await sb.from('follows').insert({ follower_id: state.me.id, following_id: p.id }); followIds.add(p.id); }
          follow.textContent = followIds.has(p.id) ? 'متابَع' : 'متابعة'; follow.classList.toggle('following', followIds.has(p.id));
        } catch (e) { toast(e.message, 'err'); }
        finally { follow.disabled = false; }
      } }, followIds.has(p.id) ? 'متابَع' : 'متابعة');
      suggestions.append(h('div', { class: 'suggestion-card' },
        h('button', { class: 'suggestion-dismiss', 'aria-label': 'إخفاء الاقتراح', onclick: () => { suggestionRows = suggestionRows.filter(x => x.id !== p.id); paint(); } }, icon('close', 22)),
        follow,
        h('a', { class: 'suggestion-info', href: '#/u/' + p.username }, avatar(p, 68), h('div', { class: 'grow' }, h('b', null, p.display_name || p.username, verifiedBadge(p.is_verified)), h('div', null, '@' + p.username), h('div', { class: 'muted small' }, 'حساب مقترح من NEXORA')))));
    });
  }
  await load();
  const refresh = () => load();
  bus.addEventListener('rt:notification', refresh); bus.addEventListener('m17:resume', refresh);
  return () => { root.classList.remove('inbox-sub'); bus.removeEventListener('rt:notification', refresh); bus.removeEventListener('m17:resume', refresh); };
}

// Activity page: likes, comments, follows and other social interactions.
export async function activityPage(root) {
  root.classList.add('inbox-sub');
  let filter = 'all', rows = [];
  const chips = h('div', { class: 'chips scroll activity-filters' });
  const list = h('div', { class: 'activity-list' });
  const filters = [['all','الكل'],['comment','تعليقات'],['like','إعجابات'],['follow','الذكر'],['other','أخرى']];
  root.append(headerBar('النشاط', { back: true }), h('div', { class: 'page social-notify-page' }, chips, list));
  async function load() {
    try {
      rows = await sb.from('notifications').select('*,actor:profiles!notifications_actor_id_fkey(id,username,display_name,avatar_url,role,is_verified)').eq('user_id', state.me.id).neq('type','message').order('created_at',{ascending:false}).limit(150) || [];
      paint();
    } catch(e) { clear(list).append(h('div',{class:'empty'},e.message)); }
  }
  function paint() {
    clear(chips).append(...filters.map(([k,l])=>h('button',{class:'chip'+(filter===k?' on':''),onclick:()=>{filter=k;paint();}},l)));
    clear(list);
    const items = rows.filter(n => {
      if (['system','broadcast'].includes(n.type)) return false;
      if (filter==='all') return true;
      if (filter==='other') return !['like','comment','follow'].includes(n.type);
      return n.type===filter;
    });
    if (!items.length) return list.append(h('div',{class:'empty'},icon('heart',42),h('h3',null,'لا يوجد نشاط جديد'),h('p',null,'ستظهر هنا تفاعلات أصدقائك معك.')));
    items.forEach(n=>{
      const a=n.actor, typeText=TEXT[n.type]||'تفاعل معك';
      const body=n.type==='follow'?'بدأ بمتابعتك':(n.body||typeText);
      const row=h('button',{class:'activity-item',onclick:async()=>{
        if(!n.is_read){await sb.from('notifications').update({is_read:true}).eq('id',n.id).eq('user_id',state.me.id);n.is_read=true;await refreshBadges();}
        if(n.type==='follow'&&a)location.hash='#/u/'+a.username;
        else if(n.post_id)location.hash='#/post/'+n.post_id;
      }},
        h('span',{class:'activity-avatar'},a?avatar(a,58):h('span',{class:'n-ico'},icon(ICON[n.type]||'bell',22))),
        h('span',{class:'activity-copy'},h('b',null,a?.display_name||a?.username||'NEXORA',verifiedBadge(a?.is_verified)),h('span',null,body),h('small',null,timeAgo(n.created_at))),
        n.post_id?h('span',{class:'activity-preview'},icon('image',25)):null,
        !n.is_read?h('i',{class:'inbox-alert-dot'}):null);
      list.append(row);
    });
  }
  await load();
  const refresh=()=>load(); bus.addEventListener('rt:notification',refresh); bus.addEventListener('m17:resume',refresh);
  return()=>{root.classList.remove('inbox-sub');bus.removeEventListener('rt:notification',refresh);bus.removeEventListener('m17:resume',refresh);};
}

// System notifications are rendered as standalone announcement cards, not chat rows.
export async function systemNotificationsPage(root) {
  root.classList.add('inbox-sub');
  let filter='all', rows=[], expanded=new Set();
  const chips=h('div',{class:'chips scroll system-filters'});
  const list=h('div',{class:'system-notice-list'});
  const filters=[['all','الكل'],['live','LIVE'],['tiktok','TikTok'],['other','أخرى']];
  root.append(headerBar('إشعارات النظام',{back:true}),h('div',{class:'page social-notify-page'},chips,list));
  async function load(){
    try{
      rows=await sb.from('notifications').select('*').eq('user_id',state.me.id).in('type',['broadcast','live']).order('created_at',{ascending:false}).limit(100)||[];
      paint();
    }catch(e){clear(list).append(h('div',{class:'empty'},e.message));}
  }
  function paint(){
    clear(chips).append(...filters.map(([k,l])=>h('button',{class:'chip'+(filter===k?' on':''),onclick:()=>{filter=k;paint();}},l)));
    clear(list);
    const items=rows.filter(n=>{
      const t=((n.title||'')+' '+(n.body||'')).toLowerCase();
      if(filter==='all')return true;
      if(filter==='live')return n.type==='live'||t.includes('live');
      if(filter==='tiktok')return t.includes('tiktok');
      return !t.includes('live')&&!t.includes('tiktok');
    });
    if(!items.length)return list.append(h('div',{class:'empty'},icon('bell',44),h('h3',null,'لا توجد إشعارات نظام'),h('p',null,'ستظهر هنا تنبيهات LIVE والإعلانات والتحديثات.')));
    items.forEach(n=>{
      const isOpen=expanded.has(n.id), title=n.title|| (n.type==='live'?'تذكير لفعالية على LIVE':'إشعار من NEXORA');
      const category=n.type==='live'||String(n.title||'').toLowerCase().includes('live')?'LIVE':String(n.title||'').toLowerCase().includes('tiktok')?'TikTok':'الإشعارات';
      const card=h('article',{class:'system-notice-card'},
        h('div',{class:'system-notice-meta'},h('b',null,category+' · الإشعارات'),h('span',{class:'system-notice-dot'}),h('small',null,timeAgo(n.created_at))),
        h('h3',null,title),
        h('p',null,n.body||'لديك إشعار جديد من NEXORA PRO.'),
        h('button',{class:'system-notice-more',onclick:()=>{expanded.has(n.id)?expanded.delete(n.id):expanded.add(n.id);paint();}},isOpen?'عرض أقل':'عرض المزيد'),
        isOpen?h('p',{class:'system-notice-expanded'},n.body||title):null);
      list.append(card);
    });
  }
  await load();
  const refresh=()=>load();bus.addEventListener('rt:notification',refresh);bus.addEventListener('m17:resume',refresh);
  return()=>{root.classList.remove('inbox-sub');bus.removeEventListener('rt:notification',refresh);bus.removeEventListener('m17:resume',refresh);};
}
