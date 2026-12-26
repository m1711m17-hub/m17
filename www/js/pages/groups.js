import { h, icon, avatar, clear, toast, timeAgo, hhmm, dayLabel, sheet, actionSheet, confirmBox, verifiedBadge } from '../lib/dom.js';
import { sb, state, PROFILE_MINI, rt, bus, uploadMedia, uploadAudio } from '../api.js';
import { headerBar, bellButton } from './home.js';
import { pickPeople } from './people.js';
import { stickerPanel, customStickerUrl, customStickerBubble } from './stickers.js';
import { openMessageMedia, chatMediaTile } from '../lib/media-viewer.js';
import { createRecorder, recorderSupported, voiceBubble, fmtDur } from '../lib/voice.js';
import { applyTheme } from '../lib/chat-theme.js';
import { fetchMembers, nickOf } from '../lib/group-features.js';

export function groupAvatar(group, size = 50) {
  return avatar({ display_name: group.name, username: group.id, avatar_url: group.avatar_url }, size);
}

export function groupError(error) {
  const message = String(error?.message || error || '');
  if (/relation .* does not exist|schema cache|could not find the table/i.test(message)) return 'قسم المجموعات غير مفعّل في قاعدة البيانات بعد.';
  return message || 'تعذّر تحميل المجموعات';
}

const stickerParts = (s) => { const [emoji, label, color] = String(s).split('|'); return { emoji, label, color }; };
export function previewOf(m) {
  if (!m) return '';
  if (m.sticker) return '🙂 ملصق';
  if (m.audio_url) return '🎙️ رسالة صوتية';
  if (m.media_url) return m.media_type === 'video' ? '🎬 فيديو' : '🖼️ صورة';
  return (m.body || '').slice(0, 80);
}

// Join a group with an invite code. Resolves with {status: joined|pending|already, group_id, name}.
export async function joinByCode(code) {
  const r = await sb.rpc('join_group_by_code', { p_code: String(code || '').trim() });
  return r;
}
export async function joinRoute(root, params) {
  root.append(headerBar('الانضمام إلى مجموعة', { back: true }), h('div', { class: 'page' }, h('div', { class: 'skeleton post-sk' })));
  try {
    const r = await joinByCode(params.code);
    if (r.status === 'pending') { clear(root); root.append(headerBar('طلب الانضمام', { back: true }), h('div', { class: 'empty' }, icon('users', 44), h('h3', null, 'تم إرسال الطلب'), h('p', null, 'تحتاج مجموعة «' + r.name + '» موافقة المشرف. ستظهر لك في القائمة بعد القبول.'))); return; }
    toast(r.status === 'already' ? 'أنت عضو في هذه المجموعة' : 'تم الانضمام إلى «' + r.name + '»', 'ok');
    location.replace('#/group/' + r.group_id);
  } catch (e) { clear(root); root.append(headerBar('الانضمام إلى مجموعة', { back: true }), h('div', { class: 'empty' }, icon('close', 44), h('p', null, groupError(e)))); }
}

// In-app banner for new group messages (respects per-group mute). Called once after login.
let alertsRt = null;
const alertNames = new Map();
export function initGroupAlerts() {
  if (alertsRt === rt || !rt || !state.me) return;
  alertsRt = rt;
  rt.channel('group-inbox', { pg: [{ event: 'INSERT', table: 'group_messages' }] }).onPg('INSERT', 'group_messages', async (data) => {
    const m = data.record; if (!m || m.sender_id === state.me.id || document.hidden) return;
    if (location.hash === '#/group/' + m.group_id) return;
    try {
      if (!alertNames.has(m.group_id)) {
        const g = await sb.from('groups').select('id,name').eq('id', m.group_id).one();
        const me = await sb.from('group_members').select('muted').eq('group_id', m.group_id).eq('user_id', state.me.id).one();
        alertNames.set(m.group_id, g && me ? { name: g.name, muted: !!me.muted } : null);
        setTimeout(() => alertNames.delete(m.group_id), 60000);
      }
      const info = alertNames.get(m.group_id); if (!info || info.muted) return;
      const p = await sb.from('profiles').select(PROFILE_MINI).eq('id', m.sender_id).one();
      toast(`👥 ${info.name} · ${p?.display_name || p?.username || 'عضو'}: ${previewOf(m)}`);
    } catch {}
  }).subscribe();
}

// ---------------- groups live inside the inbox now ----------------
// Rows for every group I belong to: { group, last, count, me }, pinned first then newest activity.
export async function loadMyGroups() {
  const mine = await sb.from('group_members').select('group_id,role,muted,pinned').eq('user_id', state.me.id).limit(200);
  const ids = mine.map((r) => r.group_id);
  if (!ids.length) return [];
  const [groups, messages, members] = await Promise.all([
    sb.from('groups').select('*').in('id', ids).limit(100),
    sb.from('group_messages').select('group_id,sender_id,body,media_url,media_type,audio_url,sticker,created_at').in('group_id', ids).order('created_at', { ascending: false }).limit(300),
    sb.from('group_members').select('group_id,user_id').in('group_id', ids).limit(3000),
  ]);
  const last = new Map(); messages.forEach((m) => { if (!last.has(m.group_id)) last.set(m.group_id, m); });
  const cnt = new Map(); members.forEach((m) => cnt.set(m.group_id, (cnt.get(m.group_id) || 0) + 1));
  const meBy = new Map(mine.map((r) => [r.group_id, r]));
  return groups.map((g) => ({ group: g, last: last.get(g.id), count: cnt.get(g.id) || 1, me: meBy.get(g.id) || {} }));
}

export function openJoinGroup() {
  sheet('الانضمام برمز دعوة', (body, close) => {
    const code = h('input', { class: 'input', dir: 'ltr', placeholder: 'رمز الدعوة', autocapitalize: 'off' });
    body.append(h('p', { class: 'muted' }, 'اطلب رمز الدعوة من مشرف المجموعة (من معلومات المجموعة ← رابط الدعوة).'), code,
      h('button', { class: 'btn primary block lg', type: 'button', onclick: async (e) => {
        const v = code.value.trim().replace(/^.*[/#]join[/]/i, ''); if (!v) return toast('اكتب الرمز', 'err');
        e.target.disabled = true;
        try {
          const r = await joinByCode(v); close();
          if (r.status === 'pending') toast('أُرسل طلب الانضمام وبانتظار موافقة المشرف', 'ok');
          else { toast(r.status === 'already' ? 'أنت عضو بالفعل' : 'تم الانضمام', 'ok'); location.hash = '#/group/' + r.group_id; }
        } catch (er) { toast(groupError(er), 'err'); e.target.disabled = false; }
      } }, 'انضمام'));
  });
}

export function openCreateGroup() {
  sheet('إنشاء مجموعة', (body, close) => {
    const name = h('input', { class: 'input', maxlength: 60, placeholder: 'اسم المجموعة', autocomplete: 'off' });
    const description = h('textarea', { class: 'input', rows: 3, maxlength: 160, placeholder: 'وصف المجموعة (اختياري)' });
    const chosen = new Set();
    const label = h('div', { class: 'muted small' }, 'لم يتم اختيار أعضاء إضافيين');
    const pick = h('button', { class: 'btn ghost block', type: 'button', onclick: async () => {
      const ids = await pickPeople('اختيار أعضاء المجموعة', chosen); if (!ids) return;
      chosen.clear(); ids.forEach((id) => chosen.add(id));
      label.textContent = chosen.size ? 'تم اختيار ' + chosen.size + ' عضو' : 'سيتم إنشاء المجموعة بك فقط';
    } }, icon('users', 18), 'اختيار الأعضاء');
    const save = h('button', { class: 'btn primary block lg', type: 'button', onclick: async () => {
      if (!name.value.trim()) { toast('اكتب اسم المجموعة أولاً', 'err'); name.focus(); return; }
      save.disabled = true;
      try {
        const r = await sb.rpc('create_group', { p_name: name.value.trim(), p_description: description.value.trim(), p_member_ids: [...chosen] });
        close(); toast('تم إنشاء المجموعة', 'ok'); location.hash = '#/group/' + (typeof r === 'string' ? r : r?.id);
      } catch (error) { toast(groupError(error), 'err'); save.disabled = false; }
    } }, 'إنشاء المجموعة');
    body.append(h('label', { class: 'lbl' }, 'اسم المجموعة'), name, h('label', { class: 'lbl' }, 'الوصف'), description, pick, label, save);
    name.focus();
  }, { full: true });
}

// The old standalone list is gone: groups are listed in صندوق الوارد. Old links (#/groups) land there.
export async function groupsPage() { location.replace('#/messages'); }

// ---------------- search inside a group ----------------
export function openGroupSearch(groupId, people) {
  sheet('بحث في المحادثة', (body) => {
    const q = h('input', { class: 'input search', placeholder: 'اكتب كلمة للبحث...' });
    const out = h('div', { class: 'card-list' });
    let t = null;
    q.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(async () => {
        const v = q.value.trim().replace(/[%_,()]/g, ' ').trim(); clear(out);
        if (v.length < 2) return;
        try {
          const rows = await sb.from('group_messages').select('id,sender_id,body,created_at').eq('group_id', groupId).ilike('body', '%' + v + '%').order('created_at', { ascending: false }).limit(40);
          if (!rows.length) return out.append(h('div', { class: 'empty small' }, 'لا نتائج'));
          rows.forEach((m) => { const p = people?.get(m.sender_id); out.append(h('div', { class: 'user-row' }, h('div', { class: 'grow' }, h('b', null, p?.display_name || p?.username || 'عضو'), h('div', { class: 'ellipsis' }, m.body), h('div', { class: 'muted small' }, dayLabel(m.created_at) + ' · ' + hhmm(m.created_at))))); });
        } catch (e) { toast(groupError(e), 'err'); }
      }, 300);
    });
    body.append(q, out); q.focus();
  }, { full: true });
}

// ---------------- chat ----------------
export async function groupChatPage(root, params) {
  root.classList.add('chat-root', 'group-chat-root');
  let group, membership, memberRows = [];
  const people = new Map();
  const nicks = new Map(); // optional per-group nicknames (only once the extra DB column exists)

  async function refreshMembers() {
    memberRows = await fetchMembers(params.id);
    nicks.clear(); memberRows.forEach((r) => { const n = nickOf(r); if (n) nicks.set(r.user_id, n); });
    const ids = memberRows.map((r) => r.user_id).slice(0, 200);
    const profiles = ids.length ? await sb.from('profiles').select(PROFILE_MINI).in('id', ids).limit(200) : [];
    profiles.forEach((p) => people.set(p.id, p));
  }

  try {
    group = await sb.from('groups').select('*').eq('id', params.id).one();
    if (!group) throw new Error('المجموعة غير موجودة أو لم تعد متاحة');
    membership = await sb.from('group_members').select('role,muted,pinned').eq('group_id', params.id).eq('user_id', state.me.id).one();
    if (!membership) throw new Error('أنت لست عضواً في هذه المجموعة');
    await refreshMembers();
  } catch (error) {
    root.classList.remove('chat-root', 'group-chat-root');
    root.append(headerBar('المجموعة', { back: true }), h('div', { class: 'empty' }, icon('users', 42), h('p', null, groupError(error))));
    return;
  }

  const messages = h('div', { class: 'chat-msgs' });
  // photos change height when they finish loading: stay glued to the bottom unless the reader scrolled up
  let stick = true;
  messages.addEventListener('scroll', () => { stick = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 140; }, { passive: true });
  const onMediaLoad = () => { if (stick) messages.scrollTop = messages.scrollHeight; };
  const input = h('textarea', { class: 'input chat-input', rows: 1, maxlength: 2000, placeholder: 'اكتب رسالة للمجموعة...' });
  const sendBtn = h('button', { class: 'icon-btn accent', type: 'button', 'aria-label': 'إرسال الرسالة', onclick: () => send() }, icon('send', 22));
  const fileIn = h('input', { type: 'file', accept: 'image/*,video/*', multiple: true, 'data-gallery-label': 'إرسال', style: { display: 'none' } });
  const attachBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'إرفاق صورة أو فيديو', onclick: () => fileIn.click() }, icon('image', 22));
  const insertGroupEmoji = (value) => { const start = input.selectionStart ?? input.value.length; const end = input.selectionEnd ?? start; input.setRangeText(value, start, end, 'end'); input.dispatchEvent(new Event('input', { bubbles: true })); };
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
  const stickBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'ملصقات', onpointerdown: (e) => {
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
  } }, icon('smile', 22));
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
  const micBtn = h('button', { class: 'icon-btn accent mic', type: 'button', 'aria-label': 'تسجيل رسالة صوتية', onclick: startRec }, icon('mic', 22));
  const replyBar = h('div', { class: 'reply-bar', hidden: true });
  const memberCount = h('div', { class: 'muted small' }, memberRows.length + ' أعضاء');
  const title = h('a', { class: 'group-title', href: '#/group/' + params.id + '/info' }, h('b', null, group.name), memberCount);
  const moreBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'معلومات المجموعة', onclick: () => { location.hash = '#/group/' + params.id + '/info'; } }, icon('more', 22));
  const chatBar = h('div', { class: 'chat-bar' }, attachBtn, stickBtn, input, sendBtn, micBtn, fileIn);
  root.append(headerBar(h('a', { class: 'row gap', href: '#/group/' + params.id + '/info' }, groupAvatar(group, 38), title), { back: true, right: [moreBtn] }), messages, panel, replyBar, chatBar);
  applyTheme(root, params.id); // bubble colour + wallpaper chosen in group info (saved on this device)

  const seen = new Map(); const els = new Map();
  let lastDay = '', busy = false, sending = false, stopped = false, channel = null, replyTo = null;
  const hasText = () => input.value.trim().length > 0;
  const syncBtns = () => { sendBtn.hidden = !hasText(); micBtn.hidden = hasText() || !recorderSupported(); };
  syncBtns();

  function setReply(m) {
    replyTo = m; clear(replyBar); replyBar.hidden = !m; if (!m) return;
    const p = people.get(m.sender_id);
    replyBar.append(h('div', { class: 'rb-body' }, h('b', null, m.sender_id === state.me.id ? 'أنت' : (p?.display_name || p?.username || 'عضو')), h('div', { class: 'muted ellipsis' }, previewOf(m))),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'إلغاء الرد', onclick: () => setReply(null) }, icon('close', 18)));
    input.focus();
  }

  function jumpTo(id) {
    const el = els.get(id); if (!el) return toast('الرسالة الأصلية أقدم من المحمّلة');
    el.scrollIntoView({ block: 'center', behavior: 'smooth' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1400);
  }

  function bubbleFor(m) {
    const mine = m.sender_id === state.me.id; const sender = people.get(m.sender_id);
    const kids = [];
    if (!mine) kids.push(h('b', { class: 'group-sender' }, sender?.display_name || sender?.username || 'عضو', verifiedBadge(sender?.is_verified), nicks.has(m.sender_id) ? h('span', { class: 'group-nick' }, nicks.get(m.sender_id)) : null));
    if (m.reply_to) {
      const q = seen.get(m.reply_to); const qp = q && people.get(q.sender_id);
      kids.push(h('button', { class: 'reply-quote', type: 'button', onclick: (e) => { e.stopPropagation(); jumpTo(m.reply_to); } },
        h('b', null, q ? (q.sender_id === state.me.id ? 'أنت' : (qp?.display_name || qp?.username || 'عضو')) : 'رسالة'), h('span', { class: 'ellipsis' }, q ? previewOf(q) : 'رسالة محذوفة أو أقدم')));
    }
    if (m.sticker && customStickerUrl(m.sticker)) kids.push(customStickerBubble(customStickerUrl(m.sticker)));
      else if (typeof m.sticker === 'string' && m.sticker.startsWith('u:')) kids.push(h('div', { class: 'muted small unsupported-sticker' }, 'ملصق غير مدعوم'));
      else if (m.sticker) { const st = stickerParts(m.sticker); kids.push(h('div', { class: 'sticker-msg', style: { '--sc': st.color || '#2f6bff' } }, h('span', { class: 'se' }, st.emoji), st.label ? h('span', { class: 'sl' }, st.label) : null)); }
    if (m.audio_url) kids.push(voiceBubble(m, { mine }));
    // a message that is only a photo / video has no bubble: the tile sits on the wallpaper with the time over the picture
    const mediaOnly = !!m.media_url && !m.body && !m.reply_to && !m.audio_url && !m.sticker;
    const meta = h('div', { class: 'b-meta' }, hhmm(m.created_at));
    if (m.media_url) kids.push(chatMediaTile(m, { open: () => openMessageMedia([...seen.values()], m, nameOfRow), meta: mediaOnly ? meta : null, onLoad: onMediaLoad }));
    if (m.body) kids.push(h('div', { class: 'b-text' }, m.body));
    if (!mediaOnly) kids.push(meta);
    const el = h('div', { class: 'bubble ' + (mine ? 'me' : 'them') + (m.sticker ? ' bare' : '') + (mediaOnly ? ' media-only' : '') + (m.audio_url ? ' has-voice' : ''), 'data-id': m.id }, ...kids);
    // long press = message menu; the click that follows the release must not also open the picture
    let pt = null, fired = false, px = 0, py = 0;
    const stopPress = () => { clearTimeout(pt); pt = null; };
    el.addEventListener('pointerdown', (e) => { fired = false; px = e.clientX; py = e.clientY; stopPress(); pt = setTimeout(() => { pt = null; fired = true; openMsgMenu(m); }, 450); });
    el.addEventListener('pointermove', (e) => { if (pt && Math.hypot(e.clientX - px, e.clientY - py) > 10) stopPress(); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => el.addEventListener(ev, stopPress));
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('click', (e) => {
      if (fired) { fired = false; e.preventDefault(); e.stopPropagation(); return; }
      if (e.target.closest('button,video,img,.voice-msg,a')) return;
      openMsgMenu(m);
    }, true);
    return el;
  }
  const nameOfRow = (r) => (r.sender_id === state.me.id ? 'أنت' : (people.get(r.sender_id)?.display_name || people.get(r.sender_id)?.username || 'عضو'));

  function openMsgMenu(m) {
    const mine = m.sender_id === state.me.id;
    actionSheet('الرسالة', [
      { label: 'رد', icon: 'reply', run: () => setReply(m) },
      m.body ? { label: 'نسخ النص', icon: 'copy', run: async () => { try { await navigator.clipboard.writeText(m.body); toast('تم النسخ', 'ok'); } catch { toast('تعذّر النسخ', 'err'); } } } : null,
      (mine || membership.role === 'admin') ? { label: mine ? 'حذف الرسالة' : 'حذف الرسالة (كمشرف)', icon: 'trash', danger: true, run: async () => {
        if (!(await confirmBox('حذف هذه الرسالة لجميع أعضاء المجموعة؟', 'حذف', true))) return;
        try { await sb.from('group_messages').delete().eq('id', m.id); removeMsg(m.id); toast('تم الحذف', 'ok'); } catch (e) { toast(groupError(e), 'err'); }
      } } : null,
    ]);
  }

  function removeMsg(id) { const el = els.get(id); if (el) el.remove(); els.delete(id); seen.delete(id); }

  function addRows(rows) {
    const nearBottom = messages.scrollHeight - messages.scrollTop - messages.clientHeight < 160; const first = seen.size === 0; let added = false;
    rows.forEach((m) => { if (m && !seen.has(m.id)) seen.set(m.id, m); });
    rows.forEach((m) => {
      if (!m || els.has(m.id)) return;
      const day = dayLabel(m.created_at);
      if (day !== lastDay) { lastDay = day; messages.append(h('div', { class: 'day-sep' }, day)); }
      const el = bubbleFor(m); els.set(m.id, el); messages.append(el); added = true;
    });
    if (added && (nearBottom || first)) messages.scrollTop = messages.scrollHeight;
  }

  async function poll() {
    if (busy || stopped) return; busy = true;
    try {
      const rows = (await sb.from('group_messages').select('*').eq('group_id', params.id).order('created_at', { ascending: false }).limit(80)).reverse();
      if (rows.length) { // drop messages deleted by others inside the loaded window
        const ids = new Set(rows.map((r) => r.id)); const oldest = rows[0].created_at;
        [...seen.values()].forEach((m) => { if (m.created_at >= oldest && !ids.has(m.id) && !String(m.id).startsWith('tmp')) removeMsg(m.id); });
      }
      addRows(rows);
    } catch (error) { if (!messages.children.length) messages.append(h('div', { class: 'empty small' }, groupError(error))); }
    finally { busy = false; }
  }

  async function send(extra = {}) {
    const body = extra.sticker || extra.audio_url || extra.media_url ? '' : input.value.trim();
    if (!body && !extra.sticker && !extra.audio_url && !extra.media_url) return;
    if (sending) return; sending = true; sendBtn.disabled = true;
    try {
      const row = { group_id: params.id, sender_id: state.me.id, body, ...extra };
      if (replyTo) row.reply_to = replyTo.id;
      await sb.from('group_messages').insert(row);
      if (!extra.sticker && !extra.audio_url && !extra.media_url) { input.value = ''; input.style.height = ''; syncBtns(); }
      setReply(null); await poll(); messages.scrollTop = messages.scrollHeight;
    } catch (error) { toast(groupError(error), 'err'); }
    finally { sending = false; sendBtn.disabled = false; }
  }

  fileIn.addEventListener('change', async () => {
    const files = [...fileIn.files].slice(0, 10); fileIn.value = ''; if (!files.length) return;
    for (let i = 0; i < files.length; i++) {
      try { toast(files.length > 1 ? `جارٍ رفع الملف ${i + 1} من ${files.length}...` : 'جارٍ الرفع...'); const m = await uploadMedia('chat', files[i]); await send({ media_url: m.url, media_type: m.type }); } catch (error) { toast(groupError(error), 'err'); break; }
    }
  });

  // ---- voice message: tap mic -> record -> send / delete ----
  let rec = null, recTimer = null;
  function endRec() { clearInterval(recTimer); recTimer = null; rec = null; micBtn.hidden = false; [attachBtn, stickBtn, input].forEach((e) => (e.hidden = false)); document.querySelector('.rec-bar.grp')?.remove(); syncBtns(); }
  async function startRec() {
    if (rec) return;
    rec = createRecorder();
    try { await rec.start(); } catch { rec = null; return toast('لم يُسمح باستخدام الميكروفون', 'err'); }
    [attachBtn, stickBtn, input, sendBtn, micBtn].forEach((e) => (e.hidden = true));
    const time = h('span', { class: 'rec-time' }, '0:00');
    const bar = h('div', { class: 'rec-bar grp' },
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'حذف التسجيل', onclick: () => { rec?.cancel(); endRec(); } }, icon('trash', 22)),
      h('i', { class: 'rec-dot' }), time, h('span', { class: 'grow' }),
      h('button', { class: 'icon-btn accent', type: 'button', 'aria-label': 'إرسال التسجيل', onclick: async () => {
        const r = await rec.stop(); endRec();
        if (!r || r.ms < 700) return toast('التسجيل قصير جداً');
        try {
          toast('جارٍ إرسال التسجيل...');
          const ext = r.type.includes('mp4') ? 'm4a' : r.type.includes('ogg') ? 'ogg' : 'webm';
          const url = await uploadAudio('chat', r.blob, ext);
          await send({ audio_url: url, audio_ms: r.ms, audio_wave: r.wave });
        } catch (error) { toast(groupError(error), 'err'); }
      } }, icon('send', 22)));
    chatBar.append(bar);
    recTimer = setInterval(() => { time.textContent = fmtDur(rec?.elapsed || 0); if ((rec?.elapsed || 0) > 5 * 60000) bar.querySelector('.accent').click(); }, 250);
  }

  input.addEventListener('input', () => { input.style.height = 'auto'; input.style.height = Math.min(120, input.scrollHeight) + 'px'; syncBtns(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });

  function attachRealtime() {
    if (channel || !rt) return;
    channel = rt.channel('group-' + params.id, { pg: [{ event: 'INSERT', table: 'group_messages', filter: 'group_id=eq.' + params.id }] })
      .onPg('INSERT', 'group_messages', (d) => { if (d.record?.group_id === params.id) addRows([d.record]); }).onReady(poll).subscribe();
  }
  attachRealtime(); bus.addEventListener('rt:ready', attachRealtime);
  await poll();
  let ticks = 0;
  const timer = setInterval(() => { if (document.hidden) return; ticks++; if (!channel?.ready || ticks % 4 === 0) poll(); }, 5000);

  return () => { stopped = true; clearInterval(timer); rec?.cancel(); clearInterval(recTimer); bus.removeEventListener('rt:ready', attachRealtime); channel?.unsubscribe(); root.classList.remove('chat-root', 'group-chat-root'); };
}
