import { h, icon, avatar, clear, toast, sheet, actionSheet, confirmBox, verifiedBadge } from '../lib/dom.js';
import { sb, state, PROFILE_MINI, uploadMedia } from '../api.js';
import { pickPeople } from './people.js';
import { viewImage } from './postcard.js';
import { groupAvatar, groupError, openGroupSearch } from './groups.js';
import { gicon } from '../lib/gi-icons.js';
import { openBubbleSheet, openWallpaperSheet } from '../lib/chat-theme-ui.js';
import { openToneSheet } from '../lib/tone-picker.js';
import { features, fetchMembers, nickOf } from '../lib/group-features.js';

const REPORT_REASONS = ['محتوى مسيء أو كراهية', 'احتيال أو انتحال شخصية', 'رسائل مزعجة (سبام)', 'محتوى غير لائق', 'سبب آخر'];
const MEMBER_PAGE = 60;

// small building blocks of the screen -------------------------------------------------------------
const press = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.currentTarget.click(); } };
// one row of a card: icon at the right, title, optional value, chevron at the left (RTL)
const row = ({ ic, title, value, valueTone, onclick, danger, chev = true, right }) => h('div', { class: 'gi2-row' + (danger ? ' danger' : ''), role: 'button', tabindex: '0', onclick, onkeydown: press },
  h('span', { class: 'gi2-ri' }, gicon(ic, 28, 1.9)),
  h('span', { class: 'gi2-rt' }, title),
  value ? h('span', { class: 'gi2-rv' + (valueTone ? ' ' + valueTone : '') }, value) : null,
  right || null,
  chev && !right ? h('span', { class: 'gi2-chev' }, gicon('chev-l', 20, 1.6)) : null);
const radio = (on) => h('span', { class: 'gi2-radio' + (on ? ' on' : '') }, on ? icon('check', 14) : null);

export async function groupInfoPage(root, params, ctx) {
  const id = params.id;
  let group, me, members = [], reqs = [];
  let memberLimit = MEMBER_PAGE;
  const people = new Map();
  root.classList.add('gi2-root');
  document.body.classList.add('gi2-on'); // dark styling for the sheets opened from this screen
  const box = h('div', { class: 'gi2' });
  const goBack = () => { if (history.length > 1) history.back(); else location.hash = '#/group/' + id; };
  const top = h('div', { class: 'gi2-top' },
    h('button', { class: 'gi2-ic', type: 'button', 'aria-label': 'رجوع', onclick: goBack }, gicon('arrow-left', 26, 2.1)),
    h('button', { class: 'gi2-ic', type: 'button', 'aria-label': 'المزيد', onclick: () => moreMenu() }, gicon('kebab', 24)));
  root.append(top, box);

  async function load() {
    group = await sb.from('groups').select('*').eq('id', id).one();
    if (!group) throw new Error('المجموعة غير موجودة أو لم تعد متاحة');
    me = await sb.from('group_members').select('role,muted,pinned').eq('group_id', id).eq('user_id', state.me.id).one();
    if (!me) throw new Error('أنت لست عضواً في هذه المجموعة');
    members = await fetchMembers(id);
    const ids = members.map((m) => m.user_id).slice(0, 200);
    const profiles = ids.length ? await sb.from('profiles').select(PROFILE_MINI).in('id', ids).limit(200) : [];
    profiles.forEach((p) => people.set(p.id, p));
    reqs = me.role === 'admin' ? await sb.from('group_join_requests').select('user_id,invited_by,created_at').eq('group_id', id).limit(200) : [];
    const rp = reqs.map((r) => r.user_id).filter((u) => !people.has(u));
    if (rp.length) (await sb.from('profiles').select(PROFILE_MINI).in('id', rp)).forEach((p) => people.set(p.id, p));
  }
  const isOwner = () => group.owner_id === state.me.id;
  const isAdmin = () => me.role === 'admin';
  const nameOf = (uid) => { const p = people.get(uid); return p?.display_name || p?.username || 'عضو'; };
  const myRow = () => members.find((m) => m.user_id === state.me.id);

  let tab = 'members';
  async function render() {
    const keep = window.scrollY;
    clear(box);

    // --- header: avatar with the blue ring, name, edit link ---
    const ring = h('button', { class: 'gi2-ring', type: 'button', 'aria-label': group.avatar_url ? 'عرض صورة المجموعة' : 'صورة المجموعة' }, groupAvatar(group, 96));
    ring.onclick = () => { if (group.avatar_url) viewImage(group.avatar_url); else if (isAdmin()) pickAvatar(); };
    box.append(h('div', { class: 'gi2-hero' }, ring, h('h1', { class: 'gi2-name' }, group.name),
      isAdmin() ? h('button', { class: 'gi2-edit', type: 'button', onclick: editInfo }, gicon('pencil', 20), 'تعديل معلومات المجموعة') : h('div', { class: 'gi2-count' }, members.length + ' أعضاء'),
      group.description ? h('p', { class: 'gi2-desc' }, group.description) : null));

    // --- three circles: add people / invite link / search ---
    const canAdd = isAdmin() || !!group.members_can_add;
    const circle = (ic, label, fn, dim) => h('button', { class: 'gi2-act' + (dim ? ' dim' : ''), type: 'button', onclick: fn }, h('span', { class: 'gi2-act-c' }, gicon(ic, 30, 2)), h('span', { class: 'gi2-act-l' }, label));
    box.append(h('div', { class: 'gi2-acts' }, circle('user-plus-f', 'إضافة أشخاص', addPeople, !canAdd), circle('link', 'رابط الدعوة', inviteSheet), circle('search', 'بحث', () => openGroupSearch(id, people))));

    // --- card 1: look & sound & pin ---
    const pinSw = h('button', { class: 'gi2-sw' + (me.pinned ? ' on' : ''), type: 'button', role: 'switch', 'aria-checked': String(!!me.pinned), 'aria-label': 'التثبيت في الأعلى' }, h('i'));
    const flipPin = async () => {
      const v = !pinSw.classList.contains('on'); pinSw.disabled = true;
      try { await sb.from('group_members').update({ pinned: v }).eq('group_id', id).eq('user_id', state.me.id); me.pinned = v; pinSw.classList.toggle('on', v); pinSw.setAttribute('aria-checked', String(v)); toast(v ? 'تم تثبيت المجموعة في الأعلى' : 'أُلغي التثبيت', 'ok'); }
      catch (e) { toast(groupError(e), 'err'); }
      pinSw.disabled = false;
    };
    pinSw.onclick = (e) => { e.stopPropagation(); flipPin(); };
    box.append(h('div', { class: 'gi2-card' },
      row({ ic: 'palette', title: 'فقاعات الدردشة', onclick: () => openBubbleSheet(id) }),
      row({ ic: 'roller', title: 'الخلفية', onclick: () => openWallpaperSheet(id) }),
      row({ ic: 'note', title: 'نغمات التنبيه', onclick: () => openToneSheet() }),
      row({ ic: 'arrow-top', title: 'التثبيت في الأعلى', onclick: flipPin, right: pinSw })));

    // --- card 2: nickname (needs the optional DB column) + notifications ---
    const mine = myRow();
    box.append(h('div', { class: 'gi2-card' },
      features.extras ? row({ ic: 'user-edit', title: 'اللقب في هذه المجموعة', value: nickOf(mine) || 'بدون لقب', valueTone: nickOf(mine) ? 'plain' : 'dim', onclick: nickSheet }) : null,
      row({ ic: 'bell', title: 'الإشعارات', value: me.muted ? 'مكتومة' : 'الكل', valueTone: 'blue', onclick: notifSheet })));

    // --- card 3: report (optional) + leave ---
    box.append(h('div', { class: 'gi2-card' },
      features.extras ? row({ ic: 'flag', title: 'إبلاغ', onclick: reportSheet }) : null,
      row({ ic: 'exit', title: 'مغادرة المجموعة', danger: true, onclick: leave })));

    // --- admins only: group management ---
    if (isAdmin()) box.append(h('div', { class: 'gi2-card' }, row({ ic: 'shield', title: 'إدارة المجموعة', value: reqs.length ? reqs.length + ' طلب' : '', valueTone: 'blue', onclick: manageSheet })));

    // --- members / media ---
    const tabs = h('div', { class: 'gi2-tabs' }, [['members', 'الأعضاء (' + members.length + ')'], ['media', 'الوسائط']].map(([k, l]) => h('button', { class: 'gi2-tab' + (tab === k ? ' on' : ''), type: 'button', onclick: () => { tab = k; render(); } }, l)));
    const body = h('div', { class: 'gi2-card gi2-members' });
    box.append(tabs, body);
    if (tab === 'members') paintMembers(body); else await paintMedia(body);
    window.scrollTo(0, keep);
  }

  function paintMembers(body) {
    members.slice(0, memberLimit).forEach((m) => {
      const p = people.get(m.user_id) || { display_name: 'عضو', username: '' };
      const owner = m.user_id === group.owner_id;
      const mineRow = m.user_id === state.me.id;
      const canManage = isAdmin() && !mineRow && !owner && (m.role !== 'admin' || isOwner());
      const nick = nickOf(m);
      body.append(h('div', { class: 'gi2-mrow' }, avatar(p, 42), h('div', { class: 'grow' }, h('b', { class: 'ellipsis' }, (p.display_name || p.username) + (mineRow ? ' (أنت)' : ''), verifiedBadge(p.is_verified)),
        h('div', { class: 'gi2-msub' }, '@' + (p.username || ''), nick ? h('span', { class: 'gi2-nick' }, nick) : null)),
        owner ? h('span', { class: 'role-badge OWNER' }, 'المالك') : m.role === 'admin' ? h('span', { class: 'role-badge ADMIN' }, 'مشرف') : null,
        !mineRow && p.username ? h('button', { class: 'gi2-mini', type: 'button', onclick: () => (location.hash = '#/chat/' + p.username) }, 'مراسلة') : null,
        canManage ? h('button', { class: 'gi2-ic sm', type: 'button', 'aria-label': 'إدارة العضو', onclick: () => memberMenu(m, p) }, gicon('kebab', 20)) : null));
    });
    if (members.length > memberLimit) body.append(h('button', { class: 'gi2-more', type: 'button', onclick: () => { memberLimit += MEMBER_PAGE; render(); } }, 'عرض المزيد (' + (members.length - memberLimit) + ')'));
  }

  async function paintMedia(body) {
    try {
      const rows = await sb.from('group_messages').select('id,media_url,media_type').eq('group_id', id).in('media_type', ['image', 'video']).order('created_at', { ascending: false }).limit(60);
      if (!rows.length) return body.append(h('div', { class: 'gi2-empty' }, gicon('image', 34), h('p', null, 'لا توجد صور أو فيديوهات بعد')));
      const pics = rows.filter((r) => r.media_type !== 'video').map((r) => ({ src: r.media_url, type: 'image' }));
      body.classList.add('media');
      body.append(h('div', { class: 'gi-grid' }, rows.map((r) => r.media_type === 'video' ? h('video', { src: r.media_url, preload: 'metadata', controls: true }) : h('img', { src: r.media_url, alt: '', loading: 'lazy', onclick: () => viewImage(r.media_url, { items: pics, index: pics.findIndex((x) => x.src === r.media_url) }) }))));
    } catch (e) { body.append(h('div', { class: 'gi2-empty' }, groupError(e))); }
  }

  // ⋮ menu at the top: the secondary actions
  function moreMenu() {
    actionSheet(group.name, [
      { label: 'بحث في المحادثة', icon: 'search', run: () => openGroupSearch(id, people) },
      group.join_by_link ? { label: 'نسخ رمز الدعوة', icon: 'copy', run: async () => { try { await navigator.clipboard.writeText(group.invite_code); toast('تم نسخ الرمز', 'ok'); } catch { toast('تعذّر النسخ', 'err'); } } } : null,
      isAdmin() ? { label: 'إدارة المجموعة', icon: 'shield', run: manageSheet } : null,
      features.extras ? { label: 'إبلاغ عن المجموعة', icon: 'flag', run: reportSheet } : null,
      { label: 'مغادرة المجموعة', icon: 'log-out', danger: true, run: leave },
    ]);
  }

  function memberMenu(m, p) {
    const n = p.display_name || p.username;
    actionSheet(n, [
      m.role === 'admin' ? (isOwner() ? { label: 'إزالة صلاحية المشرف', icon: 'shield', run: () => act(() => sb.rpc('set_group_role', { p_group_id: id, p_user_id: m.user_id, p_role: 'member' }), 'تم التحديث') } : null)
        : { label: 'جعله مشرفاً', icon: 'shield', run: () => act(() => sb.rpc('set_group_role', { p_group_id: id, p_user_id: m.user_id, p_role: 'admin' }), 'أصبح مشرفاً') },
      { label: 'إزالة من المجموعة', icon: 'close', danger: true, run: async () => { if (await confirmBox('إزالة ' + n + ' من المجموعة؟', 'إزالة', true)) act(() => sb.rpc('remove_group_member', { p_group_id: id, p_user_id: m.user_id }), 'تمت الإزالة'); } },
    ]);
  }
  async function act(fn, okMsg) { try { await fn(); toast(okMsg, 'ok'); await load(); await render(); } catch (e) { toast(groupError(e), 'err'); } }

  // ---- change the group photo (admins) ----
  function pickAvatar() {
    const f = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' } });
    f.addEventListener('change', async () => {
      const file = f.files[0]; if (!file) return;
      try { toast('جارٍ الرفع...'); const m = await uploadMedia('avatars', file); await sb.from('groups').update({ avatar_url: m.url }).eq('id', id); group.avatar_url = m.url; toast('تم تحديث الصورة', 'ok'); render(); }
      catch (e) { toast(groupError(e), 'err'); }
    });
    root.append(f); f.click(); setTimeout(() => f.remove(), 60000);
  }

  function editInfo() {
    sheet('تعديل معلومات المجموعة', (body, close) => {
      const name = h('input', { class: 'input', maxlength: 60, value: group.name });
      const desc = h('textarea', { class: 'input', rows: 3, maxlength: 160, placeholder: 'الوصف' }, group.description || '');
      body.append(
        h('button', { class: 'gi2-wide', type: 'button', onclick: () => { close(); pickAvatar(); } }, groupAvatar(group, 40), h('span', { class: 'grow' }, 'تغيير صورة المجموعة'), gicon('chev-l', 18, 1.7)),
        h('label', { class: 'lbl' }, 'الاسم'), name, h('label', { class: 'lbl' }, 'الوصف'), desc,
        h('button', { class: 'gi2-done', type: 'button', onclick: async (e) => {
          if (!name.value.trim()) return toast('الاسم مطلوب', 'err'); e.target.disabled = true;
          try { await sb.from('groups').update({ name: name.value.trim(), description: desc.value.trim() }).eq('id', id); group.name = name.value.trim(); group.description = desc.value.trim(); close(); toast('تم الحفظ', 'ok'); render(); } catch (er) { toast(groupError(er), 'err'); e.target.disabled = false; }
        } }, 'حفظ'));
    });
  }

  // ---- notifications: all / muted (maps to the existing per-member «muted» flag) ----
  function notifSheet() {
    sheet('الإشعارات', (body, close) => {
      const opt = (label, sub, muted) => h('div', { class: 'gi2-opt', role: 'button', tabindex: '0', onkeydown: press, onclick: async () => {
        try { await sb.from('group_members').update({ muted }).eq('group_id', id).eq('user_id', state.me.id); me.muted = muted; close(); toast(muted ? 'تم كتم إشعارات المجموعة' : 'ستصلك إشعارات المجموعة', 'ok'); render(); } catch (e) { toast(groupError(e), 'err'); }
      } }, radio(!!me.muted === muted), h('div', { class: 'grow' }, h('b', null, label), h('div', { class: 'muted small' }, sub)));
      body.append(h('div', { class: 'gi2-opts' }, opt('الكل', 'تظهر تنبيهات الرسائل الجديدة داخل التطبيق', false), opt('كتم الإشعارات', 'لا تظهر تنبيهات الرسائل الجديدة داخل التطبيق', true)));
    });
  }

  // ---- my nickname inside this group (visible to members) ----
  function nickSheet() {
    sheet('اللقب في هذه المجموعة', (body, close) => {
      const cur = nickOf(myRow());
      const input = h('input', { class: 'input', maxlength: 30, value: cur, placeholder: 'اكتب لقبك', autocomplete: 'off' });
      const save = async (value, okMsg) => {
        try { await sb.from('group_members').update({ nickname: value || null }).eq('group_id', id).eq('user_id', state.me.id); const r = myRow(); if (r) r.nickname = value || null; close(); toast(okMsg, 'ok'); render(); }
        catch (e) { toast(groupError(e), 'err'); }
      };
      body.append(h('p', { class: 'gi2-note' }, 'يظهر لقبك بجانب اسمك لأعضاء هذه المجموعة فقط (حتى 30 حرفاً).'), input,
        h('button', { class: 'gi2-done', type: 'button', onclick: () => { const v = input.value.replace(/\s+/g, ' ').trim(); if (!v) return toast('اكتب اللقب أو احذفه', 'err'); save(v, 'تم حفظ اللقب'); } }, 'حفظ'),
        cur ? h('button', { class: 'gi2-wide danger', type: 'button', onclick: () => save('', 'تم حذف اللقب') }, h('span', { class: 'grow' }, 'حذف اللقب')) : null);
      setTimeout(() => input.focus(), 250);
    });
  }

  // ---- report the group (goes to the app admins) ----
  function reportSheet() {
    sheet('إبلاغ عن المجموعة', (body, close) => {
      let reason = '';
      const list = h('div', { class: 'gi2-opts' });
      const details = h('textarea', { class: 'input', rows: 3, maxlength: 300, placeholder: 'تفاصيل إضافية (اختياري)' });
      const paint = () => { clear(list); REPORT_REASONS.forEach((r) => list.append(h('div', { class: 'gi2-opt', role: 'button', tabindex: '0', onkeydown: press, onclick: () => { reason = r; paint(); } }, radio(reason === r), h('div', { class: 'grow' }, h('b', null, r))))); };
      paint();
      body.append(h('p', { class: 'gi2-note' }, 'سيصل البلاغ إلى إدارة التطبيق للمراجعة، ولن يعرف أعضاء المجموعة أنك أبلغت.'), list, details,
        h('button', { class: 'gi2-done danger', type: 'button', onclick: async (e) => {
          if (!reason) return toast('اختر سبب البلاغ', 'err');
          const text = ('[مجموعة: ' + group.name + '] ' + reason + (details.value.trim() ? ' — ' + details.value.trim() : '')).slice(0, 500);
          e.target.disabled = true;
          try { await sb.from('reports').insert({ reporter_id: state.me.id, target_type: 'group', target_id: id, reason: text }); close(); toast('تم إرسال البلاغ. شكراً لك', 'ok'); }
          catch (er) { toast(groupError(er), 'err'); e.target.disabled = false; }
        } }, 'إرسال البلاغ'));
    });
  }

  async function addPeople() {
    if (!isAdmin() && !group.members_can_add) return toast('إضافة الأعضاء متاحة للمشرفين فقط في هذه المجموعة', 'err');
    const sel = await pickPeople('إضافة أشخاص إلى ' + group.name, new Set(members.map((m) => m.user_id)));
    if (!sel) return;
    const fresh = [...sel].filter((u) => !members.some((m) => m.user_id === u));
    if (!fresh.length) return;
    try { const n = await sb.rpc('add_group_members', { p_group_id: id, p_member_ids: fresh }); toast(!isAdmin() && group.require_approval ? 'أُرسلت الطلبات لموافقة المشرف' : 'تمت إضافة ' + Number(n || 0) + ' عضو', 'ok'); await load(); render(); } catch (e) { toast(groupError(e), 'err'); }
  }

  function inviteSheet() {
    sheet('رابط الدعوة', (body, close) => {
      const draw = () => {
        clear(body);
        if (!group.join_by_link) return body.append(h('div', { class: 'gi2-empty' }, gicon('link', 34), h('p', null, 'الانضمام عبر الرابط معطّل لهذه المجموعة.'), isAdmin() ? h('p', { class: 'muted small' }, 'فعّله من إدارة المجموعة.') : null));
        const text = 'انضم إلى مجموعة «' + group.name + '» على NEXORA\nرمز الدعوة: ' + group.invite_code + '\n(من صندوق الوارد ← ⋯ ← الانضمام لمجموعة برمز دعوة ← الصق الرمز)';
        body.append(h('p', { class: 'gi2-note' }, 'أرسل هذا الرمز لمن تريد دعوته. يدخل من «صندوق الوارد ← ⋯ ← الانضمام لمجموعة برمز دعوة».'),
          h('div', { class: 'invite-code', dir: 'ltr' }, group.invite_code),
          h('button', { class: 'gi2-done', type: 'button', onclick: async () => { try { await navigator.clipboard.writeText(group.invite_code); toast('تم نسخ الرمز', 'ok'); } catch { toast('تعذّر النسخ', 'err'); } } }, 'نسخ الرمز'),
          navigator.share ? h('button', { class: 'gi2-wide', type: 'button', onclick: () => navigator.share({ text }).catch(() => {}) }, h('span', { class: 'grow' }, 'مشاركة الدعوة')) : null,
          isAdmin() ? h('button', { class: 'gi2-wide', type: 'button', onclick: async () => { if (!(await confirmBox('سيتوقف الرمز القديم عن العمل. متابعة؟', 'إعادة توليد'))) return; try { group.invite_code = await sb.rpc('regenerate_group_invite', { p_group_id: id }); draw(); toast('تم توليد رمز جديد', 'ok'); } catch (e) { toast(groupError(e), 'err'); } } }, h('span', { class: 'grow' }, 'إعادة توليد الرمز')) : null);
      };
      draw();
    });
  }

  function sw(on, onchange) {
    const b = h('button', { class: 'gi2-sw' + (on ? ' on' : ''), type: 'button', role: 'switch', 'aria-checked': String(!!on) }, h('i'));
    b.onclick = async (e) => { e.stopPropagation(); const v = !b.classList.contains('on'); b.disabled = true; try { await onchange(v); b.classList.toggle('on', v); b.setAttribute('aria-checked', String(v)); } catch (er) { toast(groupError(er), 'err'); } b.disabled = false; };
    return b;
  }
  const mrow = (ic, title, sub, right, onclick, danger) => h('div', { class: 'gi2-row' + (danger ? ' danger' : ''), role: onclick ? 'button' : null, tabindex: onclick ? '0' : null, onclick, onkeydown: onclick ? press : null },
    h('span', { class: 'gi2-ri' }, gicon(ic, 26, 1.9)), h('span', { class: 'gi2-rt' }, title, sub ? h('small', null, sub) : null), right || (onclick ? h('span', { class: 'gi2-chev' }, gicon('chev-l', 20, 1.6)) : null));

  function manageSheet() {
    sheet('إدارة المجموعة', (body, close) => {
      const owner = isOwner();
      const adminCount = members.filter((m) => m.role === 'admin' && m.user_id !== group.owner_id).length;
      const save = async (k, v) => { const next = { p_join_by_link: group.join_by_link, p_require_approval: group.require_approval, p_members_can_add: group.members_can_add, [k]: v }; await sb.rpc('update_group_settings', { p_group_id: id, ...next }); group.join_by_link = next.p_join_by_link; group.require_approval = next.p_require_approval; group.members_can_add = next.p_members_can_add; };
      body.append(h('div', { class: 'gi2-card flat' },
        mrow('users', 'طلب موافقة المسؤول للانضمام', 'الأعضاء الجدد ينتظرون موافقتك', sw(group.require_approval, (v) => save('p_require_approval', v))),
        mrow('link', 'السماح بالانضمام عبر الرابط', 'من يملك رمز الدعوة يمكنه الدخول', sw(group.join_by_link, (v) => save('p_join_by_link', v))),
        mrow('user-plus-f', 'السماح للأعضاء بإضافة أعضاء', 'إن عُطّل فالمشرفون فقط يضيفون', sw(group.members_can_add, (v) => save('p_members_can_add', v)))),
        h('div', { class: 'gi2-card flat' },
          mrow('bell', 'طلبات الانضمام', reqs.length ? reqs.length + ' بالانتظار' : 'لا توجد طلبات', null, () => { close(); requestsSheet(); }),
          mrow('shield', 'إدارة المسؤولين (' + adminCount + '/5)', owner ? 'ترقية الأعضاء أو إزالة الصلاحية' : 'ترقية الأعضاء إلى مشرفين', null, () => { close(); adminsSheet(); }),
          mrow('close', 'إزالة أعضاء', null, null, () => { close(); removeSheet(); })),
        owner ? h('div', { class: 'gi2-card flat' },
          mrow('crown', 'نقل الملكية', 'اختر مالكاً جديداً للمجموعة', null, () => { close(); transferSheet(); }),
          mrow('trash', 'إنهاء المجموعة', 'تُحذف المجموعة ورسائلها للجميع نهائياً', null, async () => {
            if (!(await confirmBox('إنهاء المجموعة «' + group.name + '» وحذف كل رسائلها لجميع الأعضاء؟ لا يمكن التراجع.', 'إنهاء المجموعة', true))) return;
            try { await sb.rpc('delete_group', { p_group_id: id }); close(); toast('تم إنهاء المجموعة', 'ok'); location.hash = '#/messages'; } catch (e) { toast(groupError(e), 'err'); }
          }, true)) : null);
    }, { full: true });
  }

  function requestsSheet() {
    sheet('طلبات الانضمام', (body) => {
      const draw = () => {
        clear(body);
        if (!reqs.length) return body.append(h('div', { class: 'gi2-empty' }, 'لا توجد طلبات'));
        reqs.forEach((r) => {
          const p = people.get(r.user_id) || { display_name: 'مستخدم' };
          const review = async (ok) => { try { await sb.rpc('review_join_request', { p_group_id: id, p_user_id: r.user_id, p_approve: ok }); reqs = reqs.filter((x) => x.user_id !== r.user_id); toast(ok ? 'تم القبول' : 'تم الرفض', 'ok'); draw(); load().then(render).catch(() => {}); } catch (e) { toast(groupError(e), 'err'); } };
          body.append(h('div', { class: 'gi2-mrow' }, avatar(p, 42), h('div', { class: 'grow' }, h('b', null, p.display_name || p.username), r.invited_by ? h('div', { class: 'gi2-msub' }, 'بدعوة من ' + nameOf(r.invited_by)) : h('div', { class: 'gi2-msub' }, 'عبر رابط الدعوة')),
            h('button', { class: 'gi2-mini primary', type: 'button', onclick: () => review(true) }, 'قبول'), h('button', { class: 'gi2-mini', type: 'button', onclick: () => review(false) }, 'رفض')));
        });
      };
      draw();
    }, { full: true });
  }

  function memberPicker(title, filter, labelFn, onPick) {
    sheet(title, (body, close) => {
      const list = members.filter(filter);
      if (!list.length) return body.append(h('div', { class: 'gi2-empty' }, 'لا يوجد أعضاء مناسبون'));
      list.forEach((m) => { const p = people.get(m.user_id) || { display_name: 'عضو' }; body.append(h('button', { class: 'gi2-mrow btn-like', type: 'button', onclick: () => { close(); onPick(m, p); } }, avatar(p, 42), h('div', { class: 'grow' }, h('b', null, p.display_name || p.username), h('div', { class: 'gi2-msub' }, labelFn(m))))); });
    }, { full: true });
  }
  const adminsSheet = () => memberPicker('إدارة المسؤولين', (m) => m.user_id !== group.owner_id && m.user_id !== state.me.id,
    (m) => (m.role === 'admin' ? 'مشرف · اضغط لإزالة الصلاحية' : 'عضو · اضغط للترقية'),
    (m) => {
      if (m.role === 'admin' && !isOwner()) return toast('إزالة المشرفين متاحة للمالك فقط', 'err');
      act(() => sb.rpc('set_group_role', { p_group_id: id, p_user_id: m.user_id, p_role: m.role === 'admin' ? 'member' : 'admin' }), 'تم التحديث');
    });
  const removeSheet = () => memberPicker('إزالة أعضاء', (m) => m.user_id !== group.owner_id && m.user_id !== state.me.id && (m.role !== 'admin' || isOwner()), (m) => (m.role === 'admin' ? 'مشرف' : 'عضو'),
    async (m, p) => { if (await confirmBox('إزالة ' + (p.display_name || p.username) + ' من المجموعة؟', 'إزالة', true)) act(() => sb.rpc('remove_group_member', { p_group_id: id, p_user_id: m.user_id }), 'تمت الإزالة'); });
  const transferSheet = () => memberPicker('اختر المالك الجديد', (m) => m.user_id !== state.me.id, (m) => (m.role === 'admin' ? 'مشرف' : 'عضو'),
    async (m, p) => { if (await confirmBox('نقل ملكية المجموعة إلى ' + (p.display_name || p.username) + '؟ ستبقى مشرفاً.', 'نقل الملكية')) act(() => sb.rpc('transfer_group_owner', { p_group_id: id, p_user_id: m.user_id }), 'تم نقل الملكية'); });

  async function doLeave(newOwner) {
    try { await sb.rpc('leave_group', { p_group_id: id, p_new_owner: newOwner || null }); toast('غادرت المجموعة'); location.hash = '#/messages'; } catch (e) { toast(groupError(e), 'err'); }
  }
  async function leave() {
    if (isOwner() && members.length > 1) {
      sheet('اختر مالك المجموعة الجديد', (body, close) => {
        body.append(h('p', { class: 'gi2-note' }, 'يمكنك اختيار مالك جديد لهذه المجموعة، أو المغادرة ليُعيَّن أقدم مشرف تلقائياً.'),
          h('button', { class: 'gi2-done', type: 'button', onclick: () => { close(); memberPicker('اختر المالك الجديد', (m) => m.user_id !== state.me.id, (m) => (m.role === 'admin' ? 'مشرف' : 'عضو'), (m) => doLeave(m.user_id)); } }, 'اختر مالك المجموعة'),
          h('button', { class: 'gi2-wide danger', type: 'button', onclick: () => { close(); doLeave(null); } }, h('span', { class: 'grow' }, 'مغادرة المجموعة')),
          h('button', { class: 'gi2-wide', type: 'button', onclick: close }, h('span', { class: 'grow' }, 'إلغاء')));
      });
      return;
    }
    if (await confirmBox('هل تريد مغادرة هذه المجموعة؟ لن تتمكن من قراءة رسائلها بعد المغادرة.', 'مغادرة', true)) doLeave(null);
  }

  try { await load(); await render(); } catch (e) { clear(box).append(h('div', { class: 'gi2-empty' }, gicon('users', 42), h('p', null, groupError(e)))); }
  return () => { document.body.classList.remove('gi2-on'); root.classList.remove('gi2-root'); };
}
