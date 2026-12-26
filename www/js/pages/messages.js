// NEXORA 1.0.5806: remove the duplicate favorite control from the chat header; inbox favorites remain available.
import { h, icon, avatar, clear, toast, timeAgo, hhmm, dayLabel, sheet, actionSheet, confirmBox, verifiedBadge } from '../lib/dom.js';
import { sb, state, uploadMedia, uploadAudio, refreshBadges, PROFILE_MINI, verifiedSet, feature, bus, rt, rtLive, pairName, presenceOf, presenceMany, watchPresence, followingIds, touchPresence, goOffline } from '../api.js';
import { POLL_CHAT_MS } from '../config.js';
import { headerBar, bellButton } from './home.js';
import { userRow } from './explore.js';
import { blockUser, reportDialog } from './postcard.js';
import { openMessageMedia, chatMediaTile } from '../lib/media-viewer.js';
import { createRecorder, recorderSupported, voiceBubble, fmtDur, decodeWave } from '../lib/voice.js';
import { stickerPanel, customStickerUrl, customStickerBubble } from './stickers.js';
import { openCamera, cameraSupported } from './camera.js';
import { groupAvatar, loadMyGroups, previewOf, openCreateGroup, openJoinGroup } from './groups.js';
import { placeCall } from './calls.js';
import { openWatch } from './live.js';
import { postLinkRe, postIdOfMatch, rawMediaRe, isVideoUrl, friendlyBody } from '../lib/postlink.js';
import { openExternal } from '../update.js';
import { loadStoryGroups, storyBar } from './stories.js';

function readLiveShare(body) {
  const hit = /^NEXORA_LIVE\|([^|]+)\|([^|]+)\|([^|]*)\|([^|]*)(?:\n([\s\S]*))?$/.exec(String(body || ''));
  if (!hit) return null;
  const dec = (v) => { try { return decodeURIComponent(v || ''); } catch { return ''; } };
  return { id: hit[1], hostId: hit[2], name: dec(hit[3]), avatar: dec(hit[4]), note: hit[5] || '' };
}
function readCallEvent(body) {
  const m = /^NEXORA_CALL\|([^|]+)\|(audio|video)\|(completed|missed|rejected|cancelled)\|(\d+)$/.exec(String(body || ''));
  return m ? { id: m[1], kind: m[2], outcome: m[3], duration: Number(m[4]) } : null;
}
function callEventPreview(e) {
  if (!e) return '';
  const kind = e.kind === 'video' ? 'مكالمة فيديو' : 'مكالمة صوتية';
  const state = e.outcome === 'completed' ? 'تمت' : e.outcome === 'missed' ? 'فائتة' : e.outcome === 'rejected' ? 'مرفوضة' : 'ملغاة';
  const duration = e.duration ? ' · ' + String(Math.floor(e.duration / 60)).padStart(2, '0') + ':' + String(e.duration % 60).padStart(2, '0') : '';
  return '📞 ' + kind + ' · ' + state + duration;
}
function lastText(c) {
  const live = readLiveShare(c.last_body); if (live) return '🔴 بث مباشر على NEXORA';
  const call = readCallEvent(c.last_body);
  if (call) return callEventPreview(call);
  if (c.last_kind === 'deleted') return '🚫 تم حذف هذه الرسالة';
  if (c.last_kind === 'audio') return '🎙️ رسالة صوتية';
  if (c.last_kind === 'sticker') return '🙂 ملصق';
  if (c.last_kind === 'story_reply') return '↩️ رد على حالة' + (c.last_body ? ': ' + c.last_body : '');
  return friendlyBody(c.last_body) || (c.last_media_type === 'video' ? '🎬 فيديو' : '🖼️ صورة');
}

// A shared-post link (public page link or legacy "nexora://post/<id>") becomes a tappable in-app button;
// a raw storage URL from older versions becomes a "watch" button instead of a long ugly address.
function bodyParts(text) {
  const out = []; const re = new RegExp(postLinkRe().source + '|' + rawMediaRe().source, 'gi'); let last = 0, x;
  while ((x = re.exec(text))) {
    if (x.index > last) out.push(text.slice(last, x.index));
    const url = x[0];
    if (x[1] || x[2] || x[3]) { const id = postIdOfMatch(x); out.push(id ? h('a', { class: 'post-link', href: '#/post/' + id }, 'عرض المنشور ›') : url); }
    else out.push(h('a', { class: 'post-link', href: url, onclick: (e) => { e.preventDefault(); openExternal(url).catch(() => {}); } }, isVideoUrl(url) ? '▶ مشاهدة الفيديو ›' : '🖼️ عرض الصورة ›'));
    last = x.index + url.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}
// Compact Arabic "time ago" used inside inbox rows: الآن / 4 د / 3 س / أمس / 5 ي / date.
function shortAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'الآن';
  if (s < 3600) return Math.floor(s / 60) + ' د';
  if (s < 86400) return Math.floor(s / 3600) + ' س';
  if (s < 86400 * 2) return 'أمس';
  if (s < 86400 * 7) return Math.floor(s / 86400) + ' ي';
  return new Date(iso).toLocaleDateString('ar', { day: 'numeric', month: 'short' });
}
// Small inline SVG glyphs that the shared icon set does not have.
function glyph(markup, size = 24, { fill = 'none', sw = 1.9 } = {}) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', size); s.setAttribute('height', size);
  s.setAttribute('fill', fill); s.setAttribute('stroke', 'currentColor'); s.setAttribute('stroke-width', sw);
  s.setAttribute('stroke-linecap', 'round'); s.setAttribute('stroke-linejoin', 'round'); s.setAttribute('class', 'ico'); s.innerHTML = markup;
  return s;
}
const GLYPH = {
  groupAdd: '<circle cx="8" cy="8" r="3"/><circle cx="16.5" cy="9" r="2.4"/><path d="M2 19a6 6 0 0 1 12 0"/><path d="M17 15.5v5M14.5 18h5"/>',
  usersPlus: '<circle cx="9" cy="8" r="3.4" fill="currentColor"/><path d="M2.5 19.5a6.5 6.5 0 0 1 13 0z" fill="currentColor"/><path d="M19 7.5v6M16 10.5h6"/>',
  heart: '<path d="M12 21s-7.6-4.7-9.7-9.4C.8 8.2 2.9 5 6.2 5c1.9 0 3.5 1 4.4 2.5h.8C12.3 6 13.9 5 15.8 5c3.3 0 5.4 3.2 3.9 6.6C19.6 16.3 12 21 12 21z" fill="currentColor"/>',
  tray: '<path d="M3.5 13.5 6 5.5h12l2.5 8"/><path d="M3.5 13.5V18a1.5 1.5 0 0 0 1.5 1.5h14a1.5 1.5 0 0 0 1.5-1.5v-4.5h-5.2a3.8 3.8 0 0 1-7.6 0z"/>',
  sliders: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
};
export async function messagesPage(root) {
  root.classList.add('messages-page');
  const storiesBox = h('section', { class: 'inbox-stories-wrap' });
  const tabsBox = h('nav', { class: 'inbox-tabs', 'aria-label': 'فلاتر صندوق الوارد' });
  const tabNames = ['الرئيسية', 'الطلبات', 'غير مقروءة', 'تم وضع نجمة'];
  let activeInboxTab = 0;
  let inboxRows = [];
  let requestRows = [];
  let starredIds = new Set();
  let groupRows = [];
  let searchQ = '';
  let extraFilter = 'all'; // all | online | verified | groups | dms
  const unreadTotal = () => inboxRows.reduce((n, c) => n + Number(c.unread_count || 0), 0);
  function paintInboxTabs() {
    tabsBox.querySelectorAll('.inbox-tab').forEach((b, i) => {
      b.classList.toggle('on', i === activeInboxTab);
      b.setAttribute('aria-pressed', i === activeInboxTab ? 'true' : 'false');
      const count = i === 0 || i === 2 ? unreadTotal() : i === 1 ? requestRows.length : 0;
      let badge = b.querySelector('.inbox-tab-count');
      if (count > 0) {
        if (!badge) { badge = h('span', { class: 'inbox-tab-count' }); b.append(badge); }
        badge.textContent = count > 99 ? '99+' : String(count);
      } else if (badge) badge.remove();
    });
    filterBtn.classList.toggle('active', extraFilter !== 'all');
    alertsBox.hidden = activeInboxTab !== 0 || !!searchQ || !alertsBox.childElementCount;
  }
  const toggleStar = async (c) => {
    const next = !starredIds.has(c.partner_id);
    try { await sb.rpc('set_conversation_star', { p_partner_id: c.partner_id, p_starred: next }); if (next) starredIds.add(c.partner_id); else starredIds.delete(c.partner_id); paintInboxTabs(); paintConversations(); toast(next ? 'تم تمييز المحادثة بنجمة' : 'تمت إزالة النجمة'); } catch (e) { toast(e.message, 'err'); }
  };
  // Long-press on a row opens its menu (star / open) without also following the link on release.
  function longPress(el, fn) {
    let t = null, x0 = 0, y0 = 0, fired = false;
    const stop = () => { clearTimeout(t); t = null; };
    el.addEventListener('pointerdown', (e) => { fired = false; x0 = e.clientX; y0 = e.clientY; stop(); t = setTimeout(() => { fired = true; fn(); }, 480); });
    el.addEventListener('pointermove', (e) => { if (t && Math.hypot(e.clientX - x0, e.clientY - y0) > 9) stop(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((n) => el.addEventListener(n, stop));
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); if (!fired) { fired = true; fn(); } });
    el.addEventListener('click', (e) => { if (fired) { e.preventDefault(); e.stopPropagation(); fired = false; } }, true);
  }
  function rowMenu(c) {
    const starred = starredIds.has(c.partner_id);
    actionSheet(c.display_name || c.username, [
      { icon: 'chat', label: 'فتح المحادثة', run: () => (location.hash = `#/chat/${c.username}`) },
      { icon: 'star', label: starred ? 'إزالة النجمة' : 'تمييز بنجمة', run: () => toggleStar(c) },
    ]);
  }
  // The little camera on a row: take a photo/video and send it straight to that person.
  function replyCamera(c) {
    openCamera({ onSend: async (f) => {
      try {
        toast('جارٍ الرفع...');
        const m = await uploadMedia('chat', f);
        await sb.from('messages').insert({ sender_id: state.me.id, receiver_id: c.partner_id, body: '', media_url: m.url, media_type: m.type });
        toast('تم الإرسال'); load();
      } catch (e) { toast(e.message, 'err'); }
    } });
  }
  function convRow(c) {
    const unread = Number(c.unread_count) > 0, starred = starredIds.has(c.partner_id);
    const preview = (c.last_from_me ? 'أنت: ' : '') + lastText(c);
    const link = h('a', { class: 'inb-link', href: `#/chat/${c.username}` },
      h('span', { class: 'av-wrap' }, avatar(c, 60), h('i', { class: 'online-dot', 'data-uid': c.partner_id, hidden: !inboxPresence.get(c.partner_id)?.online })),
      h('div', { class: 'inb-text' },
        h('div', { class: 'inb-name' }, h('b', null, c.display_name || c.username), verifiedBadge(inboxVerified.has(c.partner_id)), starred ? h('span', { class: 'inb-star', 'aria-label': 'محادثة مميزة' }, icon('star', 15)) : null),
        h('div', { class: 'inb-sub' }, h('span', { class: 'ellipsis' }, preview), h('span', { class: 'inb-time' }, '· ' + shortAgo(c.last_at)))));
    const item = h('div', { class: 'inb-item conv' + (unread ? ' unread' : '') }, link,
      unread ? h('i', { class: 'inb-dot', 'aria-label': 'رسائل غير مقروءة' }) : null,
      h('button', { class: 'inb-cam', type: 'button', 'aria-label': 'إرسال صورة أو فيديو إلى ' + (c.display_name || c.username), onclick: () => replyCamera(c) }, icon('camera', 27)));
    longPress(item, () => rowMenu(c));
    return item;
  }
  // ---- groups live in the inbox, mixed with private chats by latest activity ----
  const groupAt = (r) => new Date(r.last?.created_at || r.group.updated_at || r.group.created_at).getTime();
  async function setGroupFlag(r, field, value) {
    try {
      await sb.from('group_members').update({ [field]: value }).eq('group_id', r.group.id).eq('user_id', state.me.id);
      // the list is refreshed every few seconds, so update the live entry (not the one captured by the menu)
      const cur = groupRows.find((x) => x.group.id === r.group.id) || r; cur.me[field] = value; r.me[field] = value; paintConversations();
      toast(field === 'pinned' ? (value ? 'تم تثبيت المجموعة في الأعلى' : 'تم إلغاء التثبيت') : (value ? 'تم كتم إشعارات المجموعة' : 'تم تفعيل إشعارات المجموعة'));
    } catch (e) { toast(e.message, 'err'); }
  }
  function groupMenu(r) {
    const cur = groupRows.find((x) => x.group.id === r.group.id) || r; r = cur;
    actionSheet(r.group.name, [
      { icon: 'chat', label: 'فتح المجموعة', run: () => (location.hash = '#/group/' + r.group.id) },
      { icon: 'pin', label: r.me.pinned ? 'إلغاء التثبيت' : 'تثبيت في الأعلى', run: () => setGroupFlag(r, 'pinned', !r.me.pinned) },
      { icon: 'bell', label: r.me.muted ? 'تفعيل الإشعارات' : 'كتم الإشعارات', run: () => setGroupFlag(r, 'muted', !r.me.muted) },
      { icon: 'users', label: 'معلومات المجموعة', run: () => (location.hash = '#/group/' + r.group.id + '/info') },
    ]);
  }
  function groupCamera(r) {
    openCamera({ onSend: async (f) => {
      try {
        toast('جارٍ الرفع...');
        const m = await uploadMedia('chat', f);
        await sb.from('group_messages').insert({ group_id: r.group.id, sender_id: state.me.id, body: '', media_url: m.url, media_type: m.type });
        toast('تم الإرسال'); loadGroups();
      } catch (e) { toast(e.message, 'err'); }
    } });
  }
  function groupRowEl(r) {
    const g = r.group, last = r.last;
    const preview = last ? (last.sender_id === state.me.id ? 'أنت: ' : '') + previewOf(last) : (g.description || 'ابدأ أول رسالة في المجموعة');
    const link = h('a', { class: 'inb-link', href: '#/group/' + g.id },
      h('span', { class: 'av-wrap' }, groupAvatar(g, 50)),
      h('div', { class: 'inb-text' },
        h('div', { class: 'inb-name' }, h('b', null, g.name),
          h('span', { class: 'inb-grp', 'aria-label': 'مجموعة' }, icon('users', 15)),
          r.me.pinned ? h('span', { class: 'inb-pin', 'aria-label': 'مثبتة' }, icon('pin', 14)) : null,
          r.me.muted ? h('span', { class: 'inb-mute', 'aria-label': 'مكتومة' }, '🔕') : null),
        h('div', { class: 'inb-sub' }, h('span', { class: 'ellipsis' }, preview), h('span', { class: 'inb-time' }, '· ' + shortAgo(last?.created_at || g.updated_at || g.created_at)))));
    const item = h('div', { class: 'inb-item group' }, link,
      h('button', { class: 'inb-cam', type: 'button', 'aria-label': 'إرسال صورة أو فيديو إلى ' + g.name, onclick: () => groupCamera(r) }, icon('camera', 27)));
    longPress(item, () => groupMenu(r));
    return item;
  }
  async function loadGroups() {
    try { groupRows = await loadMyGroups(); } catch { groupRows = []; }
    paintConversations();
  }
  function paintConversations() {
    clear(list);
    if (activeInboxTab === 1) {
      if (!requestRows.length) return list.append(h('div', { class: 'empty' }, icon('mail', 42), h('h3', null, 'لا توجد طلبات رسائل'), h('p', null, 'ستظهر هنا رسائل الأشخاص الذين لا تتابعهم.')));
      requestRows.forEach((r) => {
        const item = h('div', { class: 'user-row conv inbox-request-row' },
          h('span', { class: 'av-wrap' }, avatar(r, 52)),
          h('div', { class: 'grow' }, h('b', null, r.display_name || r.username),
            h('div', { class: 'muted ellipsis' }, r.last_body || (r.last_media_type ? 'أرسل وسائط' : 'طلب مراسلة')),
            h('div', { class: 'row inbox-request-actions' },
              h('button', { class: 'btn primary', type: 'button', onclick: async (e) => { e.stopPropagation(); try { const ok = await sb.rpc('respond_to_message_request', { p_sender_id: r.sender_id, p_accept: true }); if (ok === false) throw new Error('تعذر قبول الطلب'); toast('تم قبول طلب المراسلة'); await load(); } catch (err) { toast(err.message, 'err'); } } }, 'قبول'),
              h('button', { class: 'btn ghost', type: 'button', onclick: async (e) => { e.stopPropagation(); try { const ok = await sb.rpc('respond_to_message_request', { p_sender_id: r.sender_id, p_accept: false }); if (ok === false) throw new Error('تعذر رفض الطلب'); toast('تم رفض الطلب'); await load(); } catch (err) { toast(err.message, 'err'); } } }, 'رفض'))));
        list.append(item);
      });
      return;
    }
    let visible = activeInboxTab === 2 ? inboxRows.filter((c) => Number(c.unread_count) > 0) : inboxRows;
    if (activeInboxTab === 3) visible = inboxRows.filter((c) => starredIds.has(c.partner_id));
    if (extraFilter === 'online') visible = visible.filter((c) => inboxPresence.get(c.partner_id)?.online);
    if (extraFilter === 'verified') visible = visible.filter((c) => inboxVerified.has(c.partner_id));
    if (extraFilter === 'groups') visible = [];
    const q = searchQ.toLowerCase();
    if (searchQ) visible = visible.filter((c) => ((c.display_name || '') + ' ' + (c.username || '')).toLowerCase().includes(q));
    // Groups appear only on the main tab (groups have no unread/star state), mixed with chats by newest activity.
    let gv = activeInboxTab === 0 && ['all', 'groups'].includes(extraFilter) ? groupRows : [];
    if (searchQ) gv = gv.filter((r) => (r.group.name || '').toLowerCase().includes(q));
    if (extraFilter === 'dms') gv = [];
    const entries = [...visible.map((c) => ({ k: 'dm', c, at: new Date(c.last_at).getTime() })), ...gv.map((r) => ({ k: 'group', r, at: groupAt(r) }))]
      .sort((a, b) => ((b.r?.me.pinned ? 1 : 0) - (a.r?.me.pinned ? 1 : 0)) || b.at - a.at);
    if (!entries.length) {
      const filtered = !!searchQ || extraFilter !== 'all';
      const title = searchQ ? 'لا توجد نتائج' : extraFilter === 'online' ? 'لا أحد متصل الآن' : extraFilter === 'verified' ? 'لا توجد محادثات مع حسابات موثّقة' : extraFilter === 'groups' ? 'لا توجد مجموعات بعد' : activeInboxTab === 2 ? 'لا توجد رسائل غير مقروءة' : activeInboxTab === 3 ? 'لا توجد محادثات مميزة' : 'لا توجد محادثات';
      list.append(h('div', { class: 'empty' }, icon(extraFilter === 'groups' ? 'users' : 'chat', 44), h('h3', null, title),
        h('p', null, extraFilter === 'groups' && !searchQ ? 'أنشئ مجموعة أو انضم برمز دعوة من أيقونة المجموعات أعلى الصفحة.' : filtered ? 'جرّب تغيير البحث أو التصفية.' : activeInboxTab === 2 ? 'كل محادثاتك مقروءة حالياً.' : activeInboxTab === 3 ? 'اضغط مطولاً على أي محادثة لإضافتها هنا.' : 'ابدأ محادثة جديدة أو أنشئ مجموعة من أيقونات أعلى الصفحة.')));
    } else entries.forEach((e) => list.append(e.k === 'dm' ? convRow(e.c) : groupRowEl(e.r)));
    if (activeInboxTab === 0 && !searchQ && extraFilter === 'all') list.append(aiRow);
  }
  tabNames.forEach((name, i) => tabsBox.append(h('button', {
    type: 'button', class: 'inbox-tab' + (i === activeInboxTab ? ' on' : ''),
    'aria-pressed': i === activeInboxTab ? 'true' : 'false',
    onclick: () => { activeInboxTab = i; paintInboxTabs(); paintConversations(); }
  }, name)));
  const filterBtn = h('button', { type: 'button', class: 'inbox-filter-btn', 'aria-label': 'تصفية المحادثات', onclick: () => openFilter() }, glyph(GLYPH.sliders, 24));
  tabsBox.append(filterBtn);
  function openFilter() {
    sheet('تصفية المحادثات', (body, close) => {
      [['all', 'كل المحادثات', 'chat'], ['groups', 'المجموعات فقط', 'users'], ['dms', 'المحادثات الفردية', 'user'], ['online', 'المتصلون الآن', 'bolt'], ['verified', 'الحسابات الموثّقة', 'shield']].forEach(([k, label, ic]) => body.append(
        h('button', { class: 'menu-item' + (extraFilter === k ? ' sel' : ''), type: 'button', onclick: () => { extraFilter = k; close(); paintInboxTabs(); paintConversations(); } }, icon(ic, 20), label, extraFilter === k ? h('span', { class: 'menu-check' }, icon('check', 18)) : null)));
    });
  }
  const alertsBox = h('section', { class: 'inbox-alerts', hidden: true });
  const list = h('div', { class: 'inbox-conversations' });
  const aiRow = h('div', { class: 'inb-item inb-ai' },
    h('a', { class: 'inb-link', href: '#/ai' },
      h('span', { class: 'ai-chat-avatar' }, icon('bolt', 27)),
      h('div', { class: 'inb-text' },
        h('div', { class: 'inb-name' }, h('b', null, 'NEXORA'), h('span', { class: 'ai-chat-tag' }, 'AI')),
        h('div', { class: 'inb-sub' }, h('span', { class: 'ellipsis' }, 'أهلاً! أنا مساعدك الذكي، كيف أساعدك؟')))));

  // ---- header pill: groups · (presence switch + title) · search · more ----
  const presOn = () => state.me.show_presence !== false;
  const hdDot = h('i', { class: 'inbox-hd-dot' + (presOn() ? ' on' : '') });
  const presSwitch = h('button', { type: 'button', class: 'inbox-switch' + (presOn() ? ' on' : ''), role: 'switch', 'aria-checked': String(presOn()), 'aria-label': 'إظهار حالة الاتصال (متصل الآن)',
    onclick: async () => {
      const v = !presOn();
      try {
        await sb.from('profiles').update({ show_presence: v }).eq('id', state.me.id);
        state.me.show_presence = v; if (v) touchPresence(); else goOffline();
        presSwitch.classList.toggle('on', v); presSwitch.setAttribute('aria-checked', String(v)); hdDot.classList.toggle('on', v);
        toast(v ? 'حالة الاتصال ظاهرة للآخرين' : 'تم إخفاء حالة الاتصال');
      } catch (e) { toast(e.message, 'err'); }
    } }, h('i'));
  const searchInput = h('input', { class: 'inbox-search-input', type: 'search', placeholder: 'ابحث في المحادثات...', 'aria-label': 'بحث في المحادثات', dir: 'rtl',
    oninput: () => { searchQ = searchInput.value.trim(); paintInboxTabs(); paintConversations(); } });
  const searchRow = h('div', { class: 'inbox-search', hidden: true }, glyph('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>', 20), searchInput);
  const searchBtn = h('button', { class: 'inbox-hd-btn', type: 'button', 'aria-label': 'بحث', onclick: () => {
    searchRow.hidden = !searchRow.hidden; searchBtn.classList.toggle('active', !searchRow.hidden);
    if (searchRow.hidden) { searchInput.value = ''; searchQ = ''; paintInboxTabs(); paintConversations(); } else searchInput.focus();
  } }, icon('search', 26));
  const moreBtn = h('button', { class: 'inbox-hd-btn', type: 'button', 'aria-label': 'المزيد', onclick: () => actionSheet('صندوق الوارد', [
    { icon: 'edit', label: 'محادثة جديدة', run: newChat },
    { icon: 'users', label: 'إنشاء مجموعة', run: openCreateGroup },
    { icon: 'link', label: 'الانضمام لمجموعة برمز دعوة', run: openJoinGroup },
    { icon: 'phone', label: 'سجل المكالمات', run: () => (location.hash = '#/calls') },
  ]) }, icon('more', 26));
  const groupsBtn = h('button', { class: 'inbox-hd-btn group', type: 'button', 'aria-label': 'مجموعة جديدة', onclick: () => actionSheet('المجموعات', [
    { icon: 'plus', label: 'إنشاء مجموعة', run: openCreateGroup },
    { icon: 'link', label: 'الانضمام برمز دعوة', run: openJoinGroup },
  ]) }, glyph(GLYPH.groupAdd, 30));
  const header = h('header', { class: 'inbox-hd' }, groupsBtn,
    h('div', { class: 'inbox-hd-mid' }, hdDot, h('b', { class: 'inbox-hd-title' }, 'صندوق الوارد'), presSwitch),
    h('div', { class: 'inbox-hd-acts' }, searchBtn, moreBtn));
  root.append(header, searchRow, h('div', { class: 'page inbox-page' }, storiesBox, tabsBox, alertsBox, list));

  function newChat() {
    sheet('محادثة جديدة', (body, close) => {
      const input = h('input', { class: 'input search', placeholder: 'ابحث باسم المستخدم...', autofocus: true });
      const res = h('div', { class: 'card-list' });
      let t;
      input.addEventListener('input', () => {
        clearTimeout(t);
        t = setTimeout(async () => {
          const q = input.value.trim().replace(/^@/, '').replace(/[%*,()\\\\]/g, ' ').trim();
          if (!q) return clear(res);
          try {
            const us = (await sb.from('profiles').select(PROFILE_MINI).or(`username.ilike.*${q}*,display_name.ilike.*${q}*`).limit(15)).filter((u) => u.id !== state.me.id);
            us.sort((a, b) => (b.username === q.toLowerCase()) - (a.username === q.toLowerCase()));
            clear(res); if (!us.length) res.append(h('div', { class: 'empty small' }, 'لا نتائج'));
            us.forEach((u) => res.append(h('div', { onclick: () => { close(); location.hash = `#/chat/${u.username}`; } }, userRow({ ...u }, null))));
          } catch (e) { toast(e.message, 'err'); }
        }, 300);
      });
      body.append(input, res);
    }, { full: true });
  }

  async function loadStories() {
    try {
      const ids = await followingIds();
      const groups = await loadStoryGroups(ids);
      clear(storiesBox).append(storyBar(groups, loadStories, { createLabel: 'إنشاء' }));
    } catch (e) { clear(storiesBox); }
  }

  let alertRows = [];
  async function loadInboxAlerts() {
    try {
      alertRows = await sb.from('notifications')
        .select('id,type,title,body,is_read,created_at,actor:profiles!notifications_actor_id_fkey(id,username,display_name,avatar_url,role,is_verified)')
        .eq('user_id', state.me.id).order('created_at', { ascending: false }).limit(100) || [];
      paintInboxAlerts();
      paintInboxTabs();
    } catch { clear(alertsBox); }
  }

  function paintInboxAlerts() {
    clear(alertsBox);
    const follows = alertRows.filter((n) => n.type === 'follow');
    const activity = alertRows.filter((n) => ['like', 'comment', 'live'].includes(n.type));
    const system = alertRows.filter((n) => ['system', 'broadcast'].includes(n.type));
    const nameOf = (n) => n.actor?.display_name || n.actor?.username || 'مستخدم';
    const make = (kind, title, detail, items) => {
      const unread = items.some((n) => !n.is_read);
      const href = kind === 'followers' ? '#/followers' : kind === 'activity' ? '#/activity' : '#/system-notifications';
      const g = kind === 'followers' ? glyph(GLYPH.usersPlus, 31) : kind === 'activity' ? glyph(GLYPH.heart, 31) : glyph(GLYPH.tray, 30, { sw: 2 });
      const tail = kind === 'system'
        ? (unread ? h('i', { class: 'inb-dot', 'aria-label': 'غير مقروء' }) : null)
        : null;
      return h('div', { class: 'inb-item inb-card ' + kind + (unread ? ' unread' : '') },
        h('a', { class: 'inb-link', href },
          h('span', { class: 'inb-ico ' + kind }, g),
          h('div', { class: 'inb-text' }, h('div', { class: 'inb-name' }, h('b', null, title)), h('div', { class: 'inb-sub' }, h('span', { class: 'ellipsis' }, detail)))),
        tail);
    };
    const f = follows[0], a = activity[0], s = system[0];
    const fText = !f ? 'ستظهر هنا المتابعات الجديدة' : follows.length === 1 ? nameOf(f) + ' بدأ بمتابعتك.' : 'لقد بدأوا في متابعتك.';
    const aText = a ? nameOf(a) + ' ' + ({ like: 'أعجب بمنشورك', comment: 'علّق على منشورك', live: 'بدأ بثاً مباشراً' }[a.type] || 'تفاعل معك') + ' · ' + shortAgo(a.created_at) : 'الإعجابات والتعليقات والبث المباشر';
    alertsBox.append(make('followers', 'متابعون جدد', fText, follows), make('activity', 'النشاط', aText, activity));
    // The system row appears only while there is at least one real system/broadcast notification.
    if (s) alertsBox.append(make('system', 'إشعارات النظام', (s.title || s.body || 'لديك إشعار من إدارة NEXORA') + ' · ' + shortAgo(s.created_at), system));
    paintInboxTabs();
  }

  let inboxPresence = new Map(), inboxVerified = new Set();
  let unwatchList = () => {};
  async function load() {
    try {
      const rows = await sb.rpc('my_conversations');
      inboxRows = rows || [];
      const [requests, stars] = await Promise.all([
        sb.rpc('get_message_requests').catch(() => []),
        sb.from('conversation_stars').select('partner_id').eq('user_id', state.me.id).catch(() => [])
      ]);
      requestRows = requests || [];
      starredIds = new Set((stars || []).map((s) => s.partner_id));
      paintInboxTabs();
      inboxPresence = new Map();
      const verP = verifiedSet(inboxRows.map((r) => r.partner_id));
      try { (await sb.rpc('get_presence', { ids: inboxRows.map((r) => r.partner_id) }) || []).forEach((p) => inboxPresence.set(p.user_id, p)); } catch {}
      inboxVerified = await verP;
      unwatchList(); unwatchList = watchPresence(inboxRows.map((r) => r.partner_id), (r) => { const d = list.querySelector(`.online-dot[data-uid="${r.user_id}"]`); if (d) d.hidden = !r.online; });
      paintConversations();
    } catch (e) { clear(list).append(h('div', { class: 'empty' }, e.message)); }
  }
  await Promise.all([loadStories(), loadInboxAlerts(), load(), loadGroups()]);
  let t = null; const soon = () => { clearTimeout(t); t = setTimeout(load, 350); };
  let alertTimer = null;
  const refreshAlerts = () => { clearTimeout(alertTimer); alertTimer = setTimeout(loadInboxAlerts, 250); };
  ['rt:message', 'rt:message-update', 'rt:ready', 'm17:resume'].forEach((e) => bus.addEventListener(e, soon));
  ['rt:notification', 'm17:resume'].forEach((e) => bus.addEventListener(e, refreshAlerts));
  const iv = setInterval(() => { if (!document.hidden && !rtLive()) { load(); loadInboxAlerts(); } }, 12000);
  const ivGroups = setInterval(() => { if (!document.hidden) loadGroups(); }, 12000);
  return () => {
    unwatchList(); clearInterval(iv); clearInterval(ivGroups); clearTimeout(t); clearTimeout(alertTimer);
    ['rt:message', 'rt:message-update', 'rt:ready', 'm17:resume'].forEach((e) => bus.removeEventListener(e, soon));
    ['rt:notification', 'm17:resume'].forEach((e) => bus.removeEventListener(e, refreshAlerts));
    root.classList.remove('messages-page');
  };
}
export async function chatPage(root, params) {
  const peer = await sb.from('profiles').select(PROFILE_MINI).eq('username', params.username).one();
  if (!peer) { root.append(headerBar('محادثة', { back: true }), h('div', { class: 'empty' }, 'المستخدم غير موجود')); return; }
  if (peer.id === state.me.id) { location.hash = '#/messages'; return; }
  const DRAFT = 'm17.draft.' + peer.id;
  const draftGet = () => { try { return localStorage.getItem(DRAFT) || ''; } catch { return ''; } };
  const draftSet = (v) => { try { v ? localStorage.setItem(DRAFT, v) : localStorage.removeItem(DRAFT); } catch {} };

  const msgs = h('div', { class: 'chat-msgs' });
  // photos change height when they finish loading: stay glued to the bottom unless the reader scrolled up
  let stick = true;
  msgs.addEventListener('scroll', () => { stick = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 140; }, { passive: true });
  const onMediaLoad = () => { if (stick) msgs.scrollTop = msgs.scrollHeight; };
  // Apply the wallpaper from the app root so Android WebView resolves it reliably.
  msgs.style.backgroundColor = '#030b20';
  msgs.style.backgroundImage = "linear-gradient(rgba(2,8,24,.16),rgba(2,8,24,.16)),url('assets/nexora-chat-wallpaper.webp')";
  msgs.style.backgroundPosition = 'center center';
  msgs.style.backgroundSize = 'cover';
  msgs.style.backgroundRepeat = 'no-repeat';
  msgs.style.backgroundAttachment = 'scroll';
  const input = h('textarea', { class: 'input chat-input', rows: 1, maxlength: 2000, placeholder: 'الرسالة', dir: 'rtl' });
  const fileIn = h('input', { type: 'file', accept: 'image/*,video/*', multiple: true, 'data-gallery-label': 'إرسال', style: { display: 'none' } });
  const keepFocus = (e) => e.preventDefault(); // pressing a button must not hide the keyboard / blur the field
  const sendBtn = h('button', { class: 'icon-btn accent', type: 'button', 'aria-label': 'إرسال', onpointerdown: keepFocus }, icon('send', 22));
  const attach = h('button', { class: 'icon-btn chat-attach-btn', type: 'button', 'aria-label': 'اختيار الصور والفيديو من المعرض', title: 'المعرض', onclick: () => fileIn.click() }, icon('image', 24));
  const camBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'الكاميرا', onclick: () => openCamera({ onSend: async (f) => { toast('جارٍ الرفع...'); const m = await whileSending(f.type.startsWith('video') ? 'video' : 'image', () => uploadMedia('chat', f)); await send({ media_url: m.url, media_type: m.type }); } }) }, icon('camera', 22));
  const insertChatEmoji = (value) => { const start = input.selectionStart ?? input.value.length; const end = input.selectionEnd ?? start; input.setRangeText(value, start, end, 'end'); input.dispatchEvent(new Event('input', { bubbles: true })); };
  // Record the chat viewport before the native keyboard is opened. On Android WebView,
  // the IME changes visualViewport/innerHeight; wait for that resize instead of guessing 260ms.
  const imeViewportHeight = () => {
    const inner = window.innerHeight || 0;
    const visual = window.visualViewport && window.visualViewport.height || 0;
    return inner && visual ? Math.min(inner, visual) : (inner || visual);
  };
  const imeViewportBaseline = imeViewportHeight();
  const waitForImeHidden = () => {
    const height = () => imeViewportHeight();
    if (height() >= imeViewportBaseline - 90) return Promise.resolve(true);
    return new Promise((resolve) => {
      let settled = false;
      let poll = null, timeout = null;
      const viewport = window.visualViewport;
      const finish = (ok) => {
        if (settled) return;
        settled = true;
        if (poll) clearInterval(poll);
        if (timeout) clearTimeout(timeout);
        viewport?.removeEventListener('resize', check);
        window.removeEventListener('resize', check);
        resolve(ok);
      };
      const check = () => { if (height() >= imeViewportBaseline - 90) finish(true); };
      viewport?.addEventListener('resize', check);
      window.addEventListener('resize', check);
      poll = setInterval(check, 50);
      timeout = setTimeout(() => finish(false), 2200);
      check();
    });
  };
  let panelOpenTimer = null;
  let panelSwitchToken = 0;
  const stickBtn = h('button', { class: 'icon-btn chat-emoji-btn', type: 'button', 'aria-label': 'الإيموجي والملصقات', onpointerdown: (e) => {
    e.preventDefault();
    const token = ++panelSwitchToken;
    clearTimeout(panelOpenTimer); panelOpenTimer = null;
    if (panel.isOpen) {
      panel.close(); stickBtn.classList.remove('on');
      input.focus({ preventScroll: true });
    } else {
      input.blur(); stickBtn.classList.add('on');
      panelOpenTimer = setTimeout(async () => {
        panelOpenTimer = null;
        const imeHidden = await waitForImeHidden();
        if (token === panelSwitchToken && imeHidden && !input.matches(':focus')) await panel.open();
        else if (token === panelSwitchToken) stickBtn.classList.remove('on');
      }, 0);
    }
  } }, icon('smile', 25));
  const panel = stickerPanel({ onKeyboard: () => closePanelForKeyboard(), onPick: (st) => { if (st.emoji) { insertChatEmoji(st.emoji); return; } panel.close(); stickBtn.classList.remove('on'); send({ sticker: 'u:' + st.url }); } });
  const closePanelForKeyboard = () => {
    ++panelSwitchToken;
    clearTimeout(panelOpenTimer); panelOpenTimer = null;
    if (panel.isOpen) panel.close();
    stickBtn.classList.remove('on');
    input.focus({ preventScroll: true });
  };
  input.addEventListener('pointerdown', () => {
    if (panel.isOpen || panelOpenTimer) closePanelForKeyboard();
  });
  input.addEventListener('focus', () => {
    ++panelSwitchToken;
    clearTimeout(panelOpenTimer); panelOpenTimer = null;
    if (panel.isOpen) panel.close();
    stickBtn.classList.remove('on');
  });
  const micBtn = h('button', { class: 'icon-btn accent mic', type: 'button', 'aria-label': 'تسجيل رسالة صوتية (اضغط مطولاً)' }, icon('mic', 22));
  const recBar = h('div', { class: 'rec-bar', hidden: true });
  const statusEl = h('div', { class: 'chat-status muted small' });
  const replyBar = h('div', { class: 'reply-bar', hidden: true });
  const selBar = h('div', { class: 'sel-bar', hidden: true });
  const quoteCache = new Map();
  let replyTo = null, selMode = false; const sel = new Set();
  let seen = new Map(), lastDay = '', stop = false, busy = false, peerKind = 'idle', peerKindTimer = null, pres = null;

  let chatBar;

  root.classList.add('chat-root');
  root.append(selBar, h('header', { class: 'topbar chat-topbar' },
    h('button', { class: 'icon-btn chat-head-back', type: 'button', onclick: () => (location.hash = '#/messages'), 'aria-label': 'رجوع' }, icon('back', 22)),
    h('a', { class: 'row gap grow chat-head-profile', href: `#/u/${peer.username}` }, h('span', { class: 'av-wrap' }, avatar(peer, 46), h('i', { class: 'online-dot', hidden: true })), h('div', { class: 'grow' }, h('b', null, peer.display_name || peer.username, verifiedBadge(peer.is_verified)), statusEl)),
    h('button', { class: 'icon-btn chat-head-action', type: 'button', 'aria-label': 'اتصال صوتي', onclick: () => placeCall(peer, 'audio') }, icon('phone', 22)),
    h('button', { class: 'icon-btn chat-head-action', type: 'button', 'aria-label': 'اتصال فيديو', onclick: () => placeCall(peer, 'video') }, icon('video', 22)),
    h('button', { class: 'icon-btn chat-head-more', type: 'button', 'aria-label': 'المزيد', onclick: () => actionSheet('@' + peer.username, [
      { label: 'بحث في المحادثة', icon: 'search', run: openChatSearch },
      { label: 'عرض الملف الشخصي', icon: 'user', run: () => (location.hash = `#/u/${peer.username}`) },
      { label: 'إبلاغ', icon: 'flag', run: () => reportDialog('user', peer.id) },
      { label: 'حظر المستخدم', icon: 'block', danger: true, run: async () => { if (await blockUser(peer)) location.hash = '#/messages'; } },
    ]) }, icon('more', 22))),
    msgs,
    panel,
    replyBar,
    chatBar = h('div', { class: 'chat-bar m17-chat-composer' }, stickBtn, input, camBtn, attach, sendBtn, micBtn, recBar, fileIn));

  // ---- status line: typing / recording / online / last seen ----
  const KINDS = { typing: ['typing', 'يكتب الآن'], recording: ['rec', '🎙️ يسجل مقطعاً صوتياً'], image: ['sendk', '📷 يرسل صورة'], video: ['sendk', '🎬 يرسل فيديو'], sending: ['sendk', 'يرسل رسالة'] };
  function paintStatus() {
    const dot = root.querySelector('.topbar .online-dot');
    if (KINDS[peerKind]) {
      statusEl.className = 'chat-status small busy ' + KINDS[peerKind][0]; statusEl.textContent = KINDS[peerKind][1];
      statusEl.append(h('span', { class: 'dots' }, h('i'), h('i'), h('i'))); if (dot) dot.hidden = false; return;
    }
    if (pres?.online && pres.in_call) { statusEl.className = 'chat-status small incall'; statusEl.textContent = pres.in_call === 'video' ? '📹 داخل مكالمة فيديو' : '📞 داخل مكالمة صوتية'; if (dot) dot.hidden = false; return; }
    if (pres?.online) { statusEl.className = 'chat-status small online'; statusEl.textContent = 'متصل الآن'; if (dot) dot.hidden = false; return; }
    if (dot) dot.hidden = true;
    statusEl.className = 'chat-status muted small';
    statusEl.textContent = pres?.last_seen ? 'آخر ظهور ' + timeAgo(pres.last_seen) : '@' + peer.username;
  }
  function setPeerKind(k) {
    clearTimeout(peerKindTimer); peerKind = KINDS[k] ? k : 'idle'; paintStatus();
    if (peerKind !== 'idle') peerKindTimer = setTimeout(() => { peerKind = 'idle'; paintStatus(); }, 6000); // auto-clear if the "idle" signal is lost
  }
  async function refreshPresence() { pres = await presenceOf(peer.id); paintStatus(); }
  paintStatus();
  const unwatch = watchPresence([peer.id], (r) => { if (r && r.user_id === peer.id) { pres = { ...(pres || {}), online: !!r.online, last_seen: r.last_seen, in_call: r.in_call }; paintStatus(); } });

  // ---- my status broadcast (instant via Realtime, RPC fallback) ----
  const chan = rt ? rt.channel(pairName(state.me.id, peer.id)).onBroadcast('status', (p) => { if (p?.from === peer.id) setPeerKind(p.kind); }).subscribe() : null;
  let lastSent = '', lastSentAt = 0;
  function sendStatus(kind) {
    const now = Date.now();
    if (kind === lastSent && kind !== 'idle' && now - lastSentAt < 2500) return;
    lastSent = kind; lastSentAt = now;
    if (chan && chan.joined) chan.broadcast('status', { from: state.me.id, kind });
    if (!rtLive()) sb.rpc('set_chat_status', { peer: peer.id, k: kind }).catch(() => {});
  }
  async function whileSending(kind, fn) { sendStatus(kind); const t = setInterval(() => sendStatus(kind), 2600); try { return await fn(); } finally { clearInterval(t); sendStatus('idle'); } }
  let idleTimer = null;
  const typingPulse = () => { sendStatus('typing'); clearTimeout(idleTimer); idleTimer = setTimeout(() => sendStatus('idle'), 3500); };

  // ---- bubbles ----
  function stickerParts(s) { const [emoji, label, color] = String(s).split('|'); return { emoji, label, color }; }
  function previewOf(m) {
    if (!m) return 'رسالة';
    if (m.deleted_all) return '🚫 تم حذف هذه الرسالة';
    const call = readCallEvent(m.body); if (call) return callEventPreview(call);
    if (m.audio_url) return '🎙️ رسالة صوتية';
    if (m.sticker) return '🙂 ملصق' + (stickerParts(m.sticker).label ? ' · ' + stickerParts(m.sticker).label : '');
    if (m.body) { const b = friendlyBody(m.body); return b.length > 90 ? b.slice(0, 90) + '…' : b; }
    return m.media_type === 'video' ? '🎬 فيديو' : '🖼️ صورة';
  }
  const nameOf = (m) => (m.sender_id === state.me.id ? 'أنت' : (peer.display_name || peer.username));
  function paintQuote(el, q) {
    el.replaceChildren(h('b', null, q ? nameOf(q) : 'رسالة'), h('span', null, q ? previewOf(q) : q === undefined ? '…' : 'الرسالة الأصلية غير متاحة'));
    el.classList.toggle('gone', q === null || !!q?.deleted_all);
    if (q && !q.deleted_all && q.media_url && q.media_type !== 'video') el.append(h('img', { src: q.media_url, alt: '' }));
  }
  function jumpTo(id) {
    const el = msgs.querySelector(`[data-id="${id}"]`);
    if (!el) return toast('الرسالة الأصلية قديمة وغير محمّلة', 'err');
    el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600);
  }

  // Load a small window around a search result so older messages can be opened,
  // not merely found in the database.
  async function loadAround(target) {
    const me = state.me.id;
    const conversation = `and(sender_id.eq.${me},receiver_id.eq.${peer.id}),and(sender_id.eq.${peer.id},receiver_id.eq.${me})`;
    try {
      const [older, newer, exact] = await Promise.all([
        sb.from('messages').select('*').or(conversation).lte('created_at', target.created_at).order('created_at', { ascending: false }).limit(30),
        sb.from('messages').select('*').or(conversation).gt('created_at', target.created_at).order('created_at', { ascending: true }).limit(30),
        sb.from('messages').select('*').eq('id', target.id).one(),
      ]);
      const unique = new Map();
      [...older.reverse(), ...newer, exact].filter(Boolean).forEach((m) => unique.set(m.id, m));
      const rows = [...unique.values()].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
      msgs.replaceChildren(); seen.clear(); lastDay = '';
      addMsgs(rows);
      const el = msgs.querySelector(`[data-id="${target.id}"]`);
      if (el) {
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
        setTimeout(() => el.classList.remove('flash'), 1600);
      } else toast('لم تعد الرسالة متاحة', 'err');
    } catch (e) { toast(e.message || 'تعذّر فتح الرسالة', 'err'); }
  }

  // Search the complete private conversation; results open the message in context.
  function openChatSearch() {
    let timer = null, seq = 0;
    sheet('البحث في المحادثة', (body, close) => {
      const q = h('input', { class: 'input search', placeholder: 'ابحث في رسائل هذه المحادثة...' });
      const hint = h('div', { class: 'empty small' }, 'اكتب حرفين على الأقل للبحث');
      const out = h('div', { class: 'card-list' });
      body.append(q, hint, out);
      q.addEventListener('input', () => {
        clearTimeout(timer);
        const current = ++seq;
        const term = q.value.trim().replace(/[%_,()]/g, ' ').trim();
        clear(out);
        if (term.length < 2) { hint.textContent = 'اكتب حرفين على الأقل للبحث'; return; }
        hint.textContent = 'جارٍ البحث...';
        timer = setTimeout(async () => {
          try {
            const me = state.me.id;
            const conversation = `and(sender_id.eq.${me},receiver_id.eq.${peer.id}),and(sender_id.eq.${peer.id},receiver_id.eq.${me})`;
            const rows = await sb.from('messages').select('id,sender_id,body,created_at,deleted_all')
              .or(conversation).ilike('body', '%' + term + '%')
              .order('created_at', { ascending: false }).limit(50);
            if (current !== seq) return;
            const matches = rows.filter((m) => !m.deleted_all && m.body);
            clear(out);
            if (!matches.length) { hint.textContent = 'لا توجد رسائل مطابقة'; return; }
            hint.textContent = matches.length + ' نتيجة';
            matches.forEach((m) => {
              const who = m.sender_id === state.me.id ? 'أنت' : (peer.display_name || peer.username);
              out.append(h('button', { class: 'user-row', type: 'button', onclick: async () => { close(); await loadAround(m); } },
                h('div', { class: 'grow' },
                  h('b', null, who),
                  h('div', { class: 'muted small' }, m.body.length > 150 ? m.body.slice(0, 150) + '…' : m.body),
                  h('div', { class: 'muted small' }, dayLabel(m.created_at) + ' · ' + hhmm(m.created_at)))));
            });
          } catch (e) {
            if (current === seq) { clear(out); hint.textContent = 'تعذّر البحث'; toast(e.message || 'تعذّر البحث في المحادثة', 'err'); }
          }
        }, 280);
      });
      q.focus();
    }, { full: true });
  }
  async function fillQuotes(rows) {
    const need = [...new Set(rows.filter((m) => m.reply_to && !seen.has(m.reply_to) && !quoteCache.has(m.reply_to)).map((m) => m.reply_to))];
    if (need.length) {
      try { (await sb.from('messages').select('*').in('id', need)).forEach((q) => quoteCache.set(q.id, q)); } catch {}
      need.forEach((id) => { if (!quoteCache.has(id)) quoteCache.set(id, null); });
    }
    msgs.querySelectorAll('.reply-quote[data-q]').forEach((el) => { paintQuote(el, seen.get(el.dataset.q) || quoteCache.get(el.dataset.q)); });
  }
  function bubble(m, pending = false) {
    const el = bubbleInner(m, pending); wireBubble(el, m, pending); return el;
  }
  function bubbleInner(m, pending = false) {
    const mine = m.sender_id === state.me.id;
    const kids = [];
    const liveShare = readLiveShare(m.body);
    const call = readCallEvent(m.body);
    const meta = h('div', { class: 'b-meta' }, pending ? '…' : hhmm(m.created_at), mine ? (m.read_at ? ' ✓✓' : m.delivered_at ? ' ✓' : '') : '');
    let mediaOnly = false;
    if (m.deleted_all) {
      kids.push(h('div', { class: 'b-text deleted-note' }, '🚫 تم حذف هذه الرسالة'));
      kids.push(h('div', { class: 'b-meta' }, hhmm(m.created_at)));
      return h('div', { class: 'bubble ' + (mine ? 'me' : 'them') + ' deleted', 'data-id': m.id }, ...kids);
    }
    if (m.forwarded) kids.push(h('div', { class: 'fwd-label' }, icon('forward', 13), ' معاد توجيهها'));
    if (m.reply_to) { const qe = h('div', { class: 'reply-quote', 'data-q': m.reply_to, onclick: (e) => { e.stopPropagation(); if (!selMode) jumpTo(m.reply_to); } }); paintQuote(qe, seen.get(m.reply_to) || quoteCache.get(m.reply_to)); kids.push(qe); }
    if (liveShare) {
      const card = h('button', { class: 'nx-live-share-card', type: 'button', 'aria-label': 'مشاهدة البث المباشر', onclick: async () => {
        try {
          const live = ((await sb.rpc('live_now')) || []).find((x) => x.id === liveShare.id);
          if (!live) return toast('انتهى هذا البث', 'err');
          const host = await sb.from('profiles').select(PROFILE_MINI).eq('id', live.host_id).one();
          await openWatch(live, host || { id: live.host_id, display_name: liveShare.name, avatar_url: liveShare.avatar });
        } catch (e) { toast(e.message || 'تعذّر فتح البث', 'err'); }
      } },
        liveShare.avatar ? h('img', { class: 'nx-live-share-cover', src: liveShare.avatar, alt: '' }) : h('div', { class: 'nx-live-share-cover nx-live-share-placeholder' }, 'N'),
        h('span', { class: 'nx-live-share-shade' }),
        h('span', { class: 'nx-live-share-live' }, h('i'), 'LIVE'),
        h('span', { class: 'nx-live-share-play' }, icon('play', 28)),
        h('span', { class: 'nx-live-share-host' }, liveShare.name || 'بث مباشر'));
      kids.push(card);
      if (liveShare.note) kids.push(h('div', { class: 'b-text' }, ...bodyParts(liveShare.note)));
    } else if (call) {
      const kind = call.kind === 'video' ? 'مكالمة فيديو' : 'مكالمة صوتية';
      const outcome = call.outcome === 'completed' ? 'تمت المكالمة' : call.outcome === 'missed' ? (mine ? 'لم يتم الرد' : 'مكالمة فائتة') : call.outcome === 'rejected' ? 'تم رفض المكالمة' : 'تم إلغاء المكالمة';
      const duration = call.duration ? String(Math.floor(call.duration / 60)).padStart(2, '0') + ':' + String(call.duration % 60).padStart(2, '0') : '';
      kids.push(h('div', { class: 'call-event-card' },
        h('span', { class: 'call-event-icon' }, icon(call.kind === 'video' ? 'video' : 'phone', 21)),
        h('div', { class: 'call-event-copy' },
          h('b', { class: 'call-event-title' }, kind + (mine ? ' صادرة' : ' واردة')),
          h('span', { class: 'call-event-sub' }, outcome + (duration ? ' · ' + duration : '')))));
    } else {
      if (m.story_id || m.story_preview) kids.push(h('div', { class: 'story-quote' }, m.story_preview ? h('img', { src: m.story_preview, alt: '' }) : null, h('span', null, mine ? 'رددت على حالة' : 'رد على حالتك')));
      if (m.sticker && customStickerUrl(m.sticker)) kids.push(customStickerBubble(customStickerUrl(m.sticker)));
      else if (typeof m.sticker === 'string' && m.sticker.startsWith('u:')) kids.push(h('div', { class: 'muted small unsupported-sticker' }, 'ملصق غير مدعوم'));
      else if (m.sticker) { const st = stickerParts(m.sticker); kids.push(h('div', { class: 'sticker-msg', style: { '--sc': st.color || '#2f6bff' } }, h('span', { class: 'se' }, st.emoji), st.label ? h('span', { class: 'sl' }, st.label) : null)); }
      if (m.audio_url) kids.push(voiceBubble(m, { mine }));
      if (m.media_url) {
        // only a photo / video (no text, quote, story reply...) => no bubble: the tile sits on the wallpaper with the time over the picture
        mediaOnly = !m.body && !m.reply_to && !m.audio_url && !m.sticker && !m.story_id && !m.story_preview;
        kids.push(chatMediaTile(m, { open: () => openMessageMedia([...seen.values()], m, nameOf), meta: mediaOnly ? meta : null, onLoad: onMediaLoad }));
      }
      if (m.body) kids.push(h('div', { class: 'b-text' }, ...bodyParts(m.body)));
    }
    if (!mediaOnly) kids.push(meta);
    return h('div', { class: 'bubble ' + (mine ? 'me' : 'them') + (call ? ' call-event' : '') + (m.sticker ? ' bare' : '') + (mediaOnly ? ' media-only' : '') + (m.audio_url ? ' has-voice' : '') + (pending ? ' pending' : ''), 'data-id': m.id }, ...kids);
  }

  // ---- message actions: long-press menu, reply, forward, delete, copy, multi-select ----
  const isReal = (m) => m && !String(m.id).startsWith('tmp');
  const copyText = async (t) => {
    try { await navigator.clipboard.writeText(t); } catch { const ta = h('textarea', { style: { position: 'fixed', opacity: 0 } }); ta.value = t; document.body.append(ta); ta.select(); try { document.execCommand('copy'); } catch {} ta.remove(); }
    toast('تم النسخ');
  };
  function wireBubble(el, m, pending) {
    if (pending || !isReal(m)) return;
    let timer = null, sx0 = 0, sy0 = 0, fired = false, swiping = false, swipeDx = 0, pointerId = null, downTarget = null;
    el.style.touchAction = 'pan-y';
    const clearPress = () => { clearTimeout(timer); timer = null; el.classList.remove('pressing'); };
    const resetSwipe = () => { el.style.transition = 'transform .16s ease'; el.style.transform = ''; swiping = false; swipeDx = 0; };
    el.addEventListener('pointerdown', (e) => {
      if (e.button > 0) return;
      fired = false; swiping = false; swipeDx = 0; pointerId = e.pointerId; downTarget = e.target;
      sx0 = e.clientX; sy0 = e.clientY; el.classList.add('pressing');
      try { el.setPointerCapture(e.pointerId); } catch {}
      timer = setTimeout(() => { fired = true; clearPress(); try { navigator.vibrate?.(15); } catch {} if (selMode) toggleSel(m.id); else openMenu(seen.get(m.id) || m); }, 430);
    });
    el.addEventListener('pointermove', (e) => {
      if (pointerId !== e.pointerId || fired) return;
      const dx = e.clientX - sx0, dy = e.clientY - sy0;
      if (timer && Math.hypot(dx, dy) > 10) clearPress();
      // Match WhatsApp: a deliberate left-to-right swipe starts a reply.
      if (!selMode && (e.pointerType === 'touch' || e.pointerType === 'pen') && dx > 18 && dx > Math.abs(dy) * 1.2) {
        swiping = true; swipeDx = dx;
        el.style.transition = 'none';
        el.style.transform = 'translateX(' + Math.min(76, dx * .38) + 'px)';
        e.preventDefault();
      } else if (swiping) {
        swipeDx = dx;
        if (dx <= 0) resetSwipe();
      }
    });
    el.addEventListener('pointerup', (e) => {
      if (pointerId !== e.pointerId) return;
      if (swiping && swipeDx >= 52 && !selMode) {
        fired = true;
        try { navigator.vibrate?.(12); } catch {}
        startReply(seen.get(m.id) || m);
      }
      clearPress(); resetSwipe(); pointerId = null;
    });
    el.addEventListener('pointercancel', (e) => {
      if (pointerId !== e.pointerId) return;
      clearPress(); resetSwipe(); pointerId = null;
    });
    el.addEventListener('contextmenu', (e) => { e.preventDefault(); });
    el.addEventListener('click', (e) => {
      if (fired) { fired = false; e.preventDefault(); e.stopPropagation(); return; }
      if (selMode) { e.preventDefault(); e.stopPropagation(); toggleSel(m.id); return; }
      // with a mouse, Chrome sends the click to the element that captured the pointer (this bubble): pass it on to the photo / video that was pressed
      if (e.target === el && downTarget?.closest) { const tile = downTarget.closest('.chat-media'); if (tile && el.contains(tile)) { e.stopPropagation(); tile.__open?.(); } }
    }, true);
  }
  function openMenu(m) {
    const mine = m.sender_id === state.me.id, call = !!readCallEvent(m.body);
    if (m.deleted_all) return actionSheet('خيارات الرسالة', [{ label: 'حذف لديّ', icon: 'trash', danger: true, run: () => delMine([m.id]) }, { label: 'تحديد', icon: 'selectall', run: () => enterSel(m.id) }]);
    actionSheet('خيارات الرسالة', [
      !call ? { label: 'رد', icon: 'reply', run: () => startReply(m) } : null,
      !call ? { label: 'إعادة توجيه', icon: 'forward', run: () => forwardDialog([m]) } : null,
      m.body && !call ? { label: 'نسخ', icon: 'copy', run: () => copyText(m.body) } : null,
      { label: 'تحديد', icon: 'selectall', run: () => enterSel(m.id) },
      !mine ? { label: 'إبلاغ عن الرسالة', icon: 'flag', run: () => reportDialog('message', m.id) } : null,
      { label: 'حذف لديّ', icon: 'trash', danger: true, run: () => delMine([m.id]) },
      mine ? { label: 'حذف لدى الجميع', icon: 'trash', danger: true, run: () => delAll([m.id]) } : null,
    ]);
  }
  // reply
  function startReply(m) {
    replyTo = m; replyBar.hidden = false;
    replyBar.replaceChildren(h('span', { class: 'rb-ic' }, icon('reply', 18)), h('div', { class: 'rb-txt' }, h('b', null, nameOf(m)), h('span', null, previewOf(m))),
      m.media_url && m.media_type !== 'video' ? h('img', { src: m.media_url, alt: '' }) : null,
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'إلغاء الرد', onclick: cancelReply }, icon('close', 18)));
    input.focus({ preventScroll: true });
  }
  function cancelReply() { replyTo = null; replyBar.hidden = true; replyBar.replaceChildren(); }
  // selection
  function enterSel(id) { selMode = true; root.classList.add('sel-on'); msgs.classList.add('selecting'); selBar.hidden = false; panel.close?.(); toggleSel(id, true); }
  function exitSel() { selMode = false; sel.clear(); root.classList.remove('sel-on'); msgs.classList.remove('selecting'); selBar.hidden = true; msgs.querySelectorAll('.bubble.selected').forEach((b) => b.classList.remove('selected')); }
  function toggleSel(id, force) {
    const el = msgs.querySelector(`[data-id="${id}"]`); if (!el) return;
    const on = force ?? !sel.has(id);
    on ? sel.add(id) : sel.delete(id); el.classList.toggle('selected', on);
    if (!sel.size) return exitSel();
    paintSelBar();
  }
  const selRows = () => [...sel].map((id) => seen.get(id)).filter(Boolean).sort((x, y) => new Date(x.created_at) - new Date(y.created_at));
  function paintSelBar() {
    const rows = selRows(), allMine = rows.every((r) => r.sender_id === state.me.id), canFwd = rows.every((r) => !r.deleted_all && !readCallEvent(r.body)), texts = rows.filter((r) => r.body && !r.deleted_all);
    selBar.replaceChildren(
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'إلغاء التحديد', onclick: exitSel }, icon('close', 22)),
      h('b', { class: 'grow' }, `${rows.length} محددة`),
      texts.length ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'نسخ', onclick: () => { copyText(texts.map((r) => r.body).join('\n')); exitSel(); } }, icon('copy', 22)) : null,
      canFwd ? h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'إعادة توجيه', onclick: () => forwardDialog(rows) }, icon('forward', 22)) : null,
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'حذف', onclick: () => deleteChoice(rows, allMine) }, icon('trash', 22)));
  }
  // delete
  function removeEl(id) { msgs.querySelector(`[data-id="${id}"]`)?.remove(); seen.delete(id); }
  async function delMine(ids) {
    ids = ids.filter((i) => isReal({ id: i }));
    if (!(await confirmBox(ids.length > 1 ? `حذف ${ids.length} رسائل من محادثتك فقط؟` : 'حذف هذه الرسالة من محادثتك فقط؟ سيبقى الطرف الآخر يراها.', 'حذف لديّ', true))) return;
    try { await sb.rpc('hide_messages', { p_ids: ids }); ids.forEach(removeEl); exitSel(); refreshBadges(); } catch (e) { toast(e.message || 'تعذّر الحذف', 'err'); }
  }
  async function delAll(ids) {
    ids = ids.filter((i) => isReal({ id: i }) && seen.get(i)?.sender_id === state.me.id);
    if (!ids.length) return toast('يمكنك الحذف لدى الجميع لرسائلك فقط', 'err');
    if (!(await confirmBox(ids.length > 1 ? `سيتم حذف ${ids.length} رسائل لدى الجميع ولا يمكن التراجع. متأكد؟` : 'سيتم حذف هذه الرسالة لدى الجميع ولا يمكن التراجع. متأكد؟', 'حذف لدى الجميع', true))) return;
    try {
      const n = await sb.rpc('delete_messages_all', { p_ids: ids });
      if (!n) toast('لم تُحذف أي رسالة', 'err');
      ids.forEach((i) => { const old = seen.get(i); if (old) markDeleted({ ...old, deleted_all: true, body: '', media_url: null, audio_url: null, sticker: null }); });
      exitSel();
    } catch (e) { toast(e.message || 'تعذّر الحذف', 'err'); }
  }
  function deleteChoice(rows, allMine) {
    const ids = rows.map((r) => r.id);
    actionSheet(`حذف ${rows.length} ${rows.length > 1 ? 'رسائل' : 'رسالة'}`, [
      { label: 'حذف لديّ', icon: 'trash', danger: true, run: () => delMine(ids) },
      allMine ? { label: 'حذف لدى الجميع', icon: 'trash', danger: true, run: () => delAll(ids) } : null,
    ]);
  }
  function markDeleted(m) {
    const old = seen.get(m.id); seen.set(m.id, { ...(old || {}), ...m });
    const el = msgs.querySelector(`[data-id="${m.id}"]`); if (el) { const n = bubble(seen.get(m.id)); if (sel.has(m.id)) sel.delete(m.id); el.replaceWith(n); }
    msgs.querySelectorAll('.reply-quote[data-q="' + m.id + '"]').forEach((q) => paintQuote(q, seen.get(m.id)));
    if (selMode && !sel.size) exitSel(); else if (selMode) paintSelBar();
  }
  // forward
  async function forwardDialog(rows) {
    rows = rows.filter((r) => !r.deleted_all && !readCallEvent(r.body));
    if (!rows.length) return toast('لا يمكن إعادة توجيه هذه الرسائل', 'err');
    let convs = []; try { convs = await sb.rpc('my_conversations'); } catch {}
    const fwdVer = await verifiedSet(convs.map((c) => c.partner_id));
    const chosen = new Map();
    sheet('إعادة توجيه إلى', (body, close) => {
      const q = h('input', { class: 'input', placeholder: 'ابحث في محادثاتك...' });
      const list = h('div', { class: 'fwd-list' });
      const go = h('button', { class: 'btn primary fwd-go', type: 'button', disabled: true }, 'إرسال');
      const paint = () => {
        const t = q.value.trim().toLowerCase(); clear(list);
        const shown = convs.filter((c) => !t || (c.display_name || '').toLowerCase().includes(t) || (c.username || '').toLowerCase().includes(t));
        if (!shown.length) list.append(h('div', { class: 'empty small' }, 'لا توجد محادثات مطابقة'));
        shown.forEach((c) => list.append(h('button', { class: 'user-row fwd-row' + (chosen.has(c.partner_id) ? ' on' : ''), type: 'button', onclick: () => { chosen.has(c.partner_id) ? chosen.delete(c.partner_id) : chosen.set(c.partner_id, c); go.disabled = !chosen.size; go.textContent = chosen.size ? `إرسال (${chosen.size})` : 'إرسال'; paint(); } },
          avatar(c, 40), h('b', { class: 'grow' }, c.display_name || c.username, verifiedBadge(fwdVer.has(c.partner_id))), h('span', { class: 'fwd-check' }, chosen.has(c.partner_id) ? icon('check', 16) : null))));
      };
      q.oninput = paint; paint();
      go.onclick = async () => {
        go.disabled = true; go.textContent = 'جارٍ الإرسال...'; let ok = 0, bad = 0;
        for (const c of chosen.values()) {
          try {
            for (const r of rows) {
              const row = { sender_id: state.me.id, receiver_id: c.partner_id, body: r.body || '', forwarded: true };
              ['media_url', 'media_type', 'audio_url', 'audio_ms', 'audio_wave', 'sticker'].forEach((k) => { if (r[k] != null) row[k] = r[k]; });
              await sb.from('messages').insert(row);
            }
            ok++;
          } catch { bad++; }
        }
        close(); exitSel();
        toast(bad ? `أُعيد التوجيه إلى ${ok} وفشل ${bad}` : `تمت إعادة التوجيه إلى ${ok} ${ok > 1 ? 'محادثات' : 'محادثة'}`, bad ? 'err' : undefined);
        if (chosen.has(peer.id)) poll();
      };
      body.append(q, list, go);
    }, { full: true });
  }

  function addMsgs(rows) {
    const near = msgs.scrollHeight - msgs.scrollTop - msgs.clientHeight < 160;
    let added = false;
    for (const m of rows) {
      if (seen.has(m.id)) { const old = seen.get(m.id); if (m.deleted_all && !old.deleted_all) { markDeleted(m); continue; } if ((!old.delivered_at && m.delivered_at) || (!old.read_at && m.read_at)) { old.delivered_at = m.delivered_at || old.delivered_at; old.read_at = m.read_at || old.read_at; const el = msgs.querySelector(`[data-id="${m.id}"] .b-meta`); if (el) el.textContent = hhmm(m.created_at) + (old.read_at ? ' ✓✓' : old.delivered_at ? ' ✓' : ''); } continue; }
      seen.set(m.id, m); added = true;
      msgs.querySelectorAll('.pending').forEach((p) => p.remove());
      const d = dayLabel(m.created_at);
      if (d !== lastDay) { lastDay = d; msgs.append(h('div', { class: 'day-sep' }, d)); }
      msgs.append(bubble(m));
    }
    if (added && (near || seen.size === rows.length)) msgs.scrollTop = msgs.scrollHeight;
    if (rows.some((r) => r.reply_to)) fillQuotes(rows);
  }
  let markingRead = false;
  async function markRead() {
    // Do not send a read receipt while this conversation is in the background.
    if (stop || document.hidden || markingRead) return;
    markingRead = true;
    try {
      const now = new Date().toISOString();
      await sb.from('messages').update({ read_at: now, delivered_at: now })
        .eq('sender_id', peer.id).eq('receiver_id', state.me.id).is('read_at', 'null');
      refreshBadges();
    } catch {} finally { markingRead = false; }
  }
  async function markDelivered(rows) {
    const ids = rows.filter((m) => m.receiver_id === state.me.id && !m.delivered_at).map((m) => m.id);
    if (!ids.length) return;
    try { await sb.from('messages').update({ delivered_at: new Date().toISOString() }).in('id', ids).is('delivered_at', 'null'); } catch {}
  }
  async function poll() {
    if (stop || busy) return; busy = true;
    try {
      const me = state.me.id;
      const rows = await sb.from('messages').select('*').or(`and(sender_id.eq.${me},receiver_id.eq.${peer.id}),and(sender_id.eq.${peer.id},receiver_id.eq.${me})`).order('created_at', { ascending: false }).limit(60);
      addMsgs(rows.reverse());
      await markDelivered(rows);
      if (rows.some((m) => m.receiver_id === me && !m.read_at)) await markRead();
      if (!rtLive()) { const k = await sb.rpc('get_chat_status', { peer: peer.id }).catch(() => null); if (k) setPeerKind(k); }
    } catch { /* keep going */ } finally { busy = false; }
  }

  // ---- sending (optimistic bubble, never loses the typed text) ----
  async function send(extra = {}, resolve = null) {
    const noText = !!(extra.audio_url || extra.sticker);
    const body = noText ? '' : input.value.trim();
    if (!body && !extra.media_url && !extra.audio_url && !extra.sticker) return;
    if (!feature('messages')) return toast('الرسائل متوقفة حالياً', 'err');
    const replying = replyTo; if (replying) { quoteCache.set(replying.id, replying); cancelReply(); }
    const tmp = bubble({ id: 'tmp' + Date.now() + Math.random(), sender_id: state.me.id, body, ...extra, reply_to: replying?.id, created_at: new Date().toISOString() }, true);
    tmp.classList.add('tmp'); msgs.append(tmp); msgs.scrollTop = msgs.scrollHeight;
    if (!noText) { input.value = ''; input.style.height = ''; draftSet(''); syncBtn(); }
    clearTimeout(idleTimer); sendStatus('sending');
    try {
      const real = resolve ? await resolve() : extra;
      await sb.from('messages').insert({ sender_id: state.me.id, receiver_id: peer.id, body, ...real, ...(replying ? { reply_to: replying.id } : {}) });
      await poll(); msgs.scrollTop = msgs.scrollHeight;
    } catch (e) { tmp.remove(); if (body) { input.value = body; draftSet(body); syncBtn(); } if (replying) startReply(replying); toast(e.message, 'err'); }
    sendStatus('idle');
    if (!noText && !extra.media_url) input.focus({ preventScroll: true });
  }
  function syncBtn() { const has = input.value.trim().length > 0, can = recorderSupported(); sendBtn.hidden = !has && can; micBtn.hidden = has || !can; }

  // ---- voice recording: hold = record, release = send, slide sideways = cancel, slide up = lock (pause/resume/preview) ----
  let rec = null, rstate = 'idle', started = false, rtick = null, rstat = null, rlevels = [], rresult = null, rurl = null, sx = 0, sy = 0;
  const RW = 26; const liveBars = Array.from({ length: RW }, () => h('i'));
  const liveWave = h('div', { class: 'rec-wave' }, ...liveBars);
  const recTime = h('span', { class: 'rec-time' }, '0:00');
  const paintLive = () => liveBars.forEach((b, i) => { const v = rlevels[rlevels.length - RW + i] ?? 0.06; b.style.height = Math.round(4 + v * 26) + 'px'; });
  const rbtn = (cls, label, ic, fn) => h('button', { class: 'icon-btn ' + cls, type: 'button', 'aria-label': label, onclick: fn }, icon(ic, 22));
  function renderRec() {
    recBar.replaceChildren();
    if (rstate === 'idle') { recBar.hidden = true; chatBar.classList.remove('recording'); return; }
    recBar.hidden = false; chatBar.classList.add('recording');
    if (rstate === 'hold') recBar.append(h('i', { class: 'rec-dot' }), recTime, liveWave, h('span', { class: 'rec-hint' }, '‹ اسحب للإلغاء · ⌃ للقفل'));
    else if (rstate === 'locked') recBar.append(rbtn('danger', 'حذف', 'trash', () => discard()), h('i', { class: 'rec-dot' + (rec?.paused ? ' paused' : '') }), recTime, liveWave,
      rbtn('', rec?.paused ? 'متابعة' : 'إيقاف مؤقت', rec?.paused ? 'mic' : 'pause', () => { rec.paused ? rec.resume() : rec.pause(); sendStatus(rec.paused ? 'idle' : 'recording'); renderRec(); }),
      rbtn('', 'معاينة', 'stop', () => toPreview()), rbtn('accent', 'إرسال', 'send', () => finish(true)));
    else if (rstate === 'preview') recBar.append(rbtn('danger', 'حذف', 'trash', () => discard()), voiceBubble({ audio_url: rurl, audio_ms: rresult.ms, audio_wave: rresult.wave }, { mine: true }), rbtn('accent', 'إرسال', 'send', () => sendResult(rresult)));
  }
  function resetRec() { clearInterval(rtick); clearInterval(rstat); rtick = rstat = null; rec = null; started = false; rstate = 'idle'; rlevels = []; if (rurl) { URL.revokeObjectURL(rurl); rurl = null; } rresult = null; sendStatus('idle'); renderRec(); }
  async function beginRec() {
    if (rstate !== 'idle') return;
    rec = createRecorder(); rstate = 'hold'; rlevels = []; recTime.textContent = '0:00'; renderRec(); paintLive();
    const mine = rec; rec.onLevel = (lv) => { rlevels.push(lv); paintLive(); };
    try { await mine.start(); } catch (e) { if (rec === mine) resetRec(); toast(e?.name === 'NotAllowedError' ? 'لم تُمنح صلاحية الميكروفون. فعّلها من إعدادات التطبيق' : 'تعذّر تشغيل الميكروفون', 'err'); return; }
    if (rec !== mine || rstate === 'idle') { mine.cancel(); return; }
    started = true; navigator.vibrate?.(15);
    if (rstate === 'cancelling') { discard(); return; }
    sendStatus('recording'); rstat = setInterval(() => sendStatus('recording'), 2600);
    rtick = setInterval(() => { recTime.textContent = fmtDur(rec ? rec.elapsed : 0); if (rec && rec.elapsed > 5 * 60000) finish(true); }, 200);
  }
  function discard() { try { rec?.cancel(); } catch {} resetRec(); }
  async function toPreview() { const r = await rec.stop(); clearInterval(rtick); clearInterval(rstat); sendStatus('idle'); if (!r || r.ms < 500) return resetRec(); rresult = r; rurl = URL.createObjectURL(r.blob); rstate = 'preview'; renderRec(); }
  async function finish(send_) {
    const r = await rec.stop(); const ok = r && r.ms >= 700; if (!ok) { resetRec(); if (send_ && r) toast('الرسالة قصيرة — اضغط مطولاً للتسجيل'); return; }
    const local = URL.createObjectURL(r.blob); resetRec(); sendResult(r, local);
  }
  function sendResult(r, local) {
    const url0 = local || rurl; const keep = !local; // preview's url is revoked in resetRec; make a fresh one for the pending bubble
    const pendingUrl = keep ? URL.createObjectURL(r.blob) : url0; resetRec();
    send({ audio_url: pendingUrl, audio_ms: r.ms, audio_wave: r.wave }, async () => {
      const ext = r.type.includes('ogg') ? 'ogg' : r.type.includes('mp4') ? 'm4a' : 'webm';
      const up = await uploadAudio('voice', r.blob, ext); return { audio_url: up, audio_ms: r.ms, audio_wave: r.wave };
    }).finally(() => setTimeout(() => URL.revokeObjectURL(pendingUrl), 4000));
  }
  micBtn.style.touchAction = 'none';
  micBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); sx = e.clientX; sy = e.clientY; try { micBtn.setPointerCapture(e.pointerId); } catch {} beginRec(); });
  micBtn.addEventListener('pointermove', (e) => {
    if (rstate !== 'hold') return; const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.abs(dx) > 90) { if (started) discard(); else rstate = 'cancelling'; }
    else if (dy < -70 && started) { rstate = 'locked'; navigator.vibrate?.(10); renderRec(); }
  });
  micBtn.addEventListener('pointerup', () => { if (rstate === 'hold') { if (started) finish(true); else rstate = 'cancelling'; } });
  micBtn.addEventListener('pointercancel', () => { if (rstate === 'hold') { if (started) discard(); else rstate = 'cancelling'; } });
  micBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  syncBtn();
  sendBtn.onclick = () => send();
  let draftTimer = null;
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
  input.addEventListener('input', () => {
    input.style.height = 'auto'; input.style.height = Math.min(120, input.scrollHeight) + 'px';
    clearTimeout(draftTimer); draftTimer = setTimeout(() => draftSet(input.value), 250);
    syncBtn(); if (input.value.trim()) typingPulse(); else { clearTimeout(idleTimer); sendStatus('idle'); }
  });
  const saveDraftNow = () => draftSet(input.value);
  window.addEventListener('pagehide', saveDraftNow);
  fileIn.onchange = async () => {
    const files = [...fileIn.files].slice(0, 10); fileIn.value = ''; if (!files.length) return;
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      try { toast(files.length > 1 ? `جارٍ رفع الملف ${i + 1} من ${files.length}...` : 'جارٍ رفع الملف...'); const m = await whileSending(f.type.startsWith('video') ? 'video' : 'image', () => uploadMedia('chat', f)); await send({ media_url: m.url, media_type: m.type }); } catch (e) { toast(e.message, 'err'); break; }
    }
  };
  const saved = draftGet(); if (saved) { input.value = saved; input.style.height = Math.min(120, input.scrollHeight) + 'px'; syncBtn(); }

  // ---- live updates ----
  const onMsg = (e) => { const m = e.detail; if (m && ((m.sender_id === peer.id && m.receiver_id === state.me.id) || (m.sender_id === state.me.id && m.receiver_id === peer.id))) { addMsgs([m]); if (m.sender_id === peer.id) { setPeerKind('idle'); markRead(); } } };
  const onUpd = (e) => { const m = e.detail; if (m && ((m.sender_id === peer.id && m.receiver_id === state.me.id) || (m.sender_id === state.me.id && m.receiver_id === peer.id))) addMsgs([m]); };
  const onCatchUp = () => { poll(); refreshPresence(); };
  bus.addEventListener('rt:message', onMsg); bus.addEventListener('rt:message-update', onUpd);
  ['rt:ready', 'm17:resume'].forEach((n) => bus.addEventListener(n, onCatchUp));
  await poll(); refreshPresence();
  let n = 0;
  const iv = setInterval(() => { if (document.hidden) return; n++; if (!rtLive() || n % 7 === 0) poll(); if (n % 6 === 0) refreshPresence(); }, POLL_CHAT_MS);
  return () => {
    stop = true; try { rec?.cancel(); } catch {} clearInterval(rtick); clearInterval(rstat); clearInterval(iv); clearTimeout(idleTimer); clearTimeout(peerKindTimer); clearTimeout(draftTimer);
    saveDraftNow(); sendStatus('idle'); chan?.unsubscribe(); unwatch();
    window.removeEventListener('pagehide', saveDraftNow);
    bus.removeEventListener('rt:message', onMsg); bus.removeEventListener('rt:message-update', onUpd);
    ['rt:ready', 'm17:resume'].forEach((x) => bus.removeEventListener(x, onCatchUp));
    root.classList.remove('chat-root');
  };
}

// Inbox refresh trigger for NEXORA glass layout

// Build trigger: chat sticker picker waits for the Android IME to fully dismiss.
