import { h, icon, avatar, clear, toast, sheet, actionSheet, verifiedBadge, compact, roleLabel } from '../lib/dom.js';
import { sb, state, loadMe, enrichPosts, uploadMedia, POST_SELECT, PROFILE_MINI } from '../api.js';
import { dropPushToken } from '../push.js';
import { postCard, blockUser, reportDialog, viewImage } from './postcard.js';
import { headerBar } from './home.js';
import { pending } from './quickcompose.js';
import { loadStoryGroups, openViewer } from './stories.js';
import { openExternal } from '../update.js';
import { SITE } from '../lib/postlink.js';
import { makeQR, qrSvgPath } from '../lib/qr.js';
import { openScanner } from './qrscan.js';
import { recordVisit, newVisitsCount } from '../lib/visits.js';
import { verificationSheet as openVerification } from '../lib/verify.js';
import { MAX_LINKS, MAX_TITLE, cleanUrl, cleanTitle, safeLinks, hostOf, linkLabel } from '../lib/links.js';

export function followButton(p, { small = false, onChange } = {}) {
  const b = h('button', { class: 'btn sm' + (small ? '' : ' lg') });
  let following = null;
  const paint = () => { b.textContent = following ? 'إلغاء المتابعة' : 'متابعة'; b.className = 'btn ' + (following ? 'ghost' : 'primary') + (small ? ' sm' : ''); };
  b.textContent = '...'; b.disabled = true;
  sb.from('follows').select('follower_id').eq('follower_id', state.me.id).eq('following_id', p.id).one()
    .then((r) => { following = !!r; b.disabled = false; paint(); }).catch(() => { b.style.display = 'none'; });
  b.onclick = async (e) => {
    e.preventDefault(); e.stopPropagation(); b.disabled = true;
    try {
      if (following) await sb.from('follows').delete().eq('follower_id', state.me.id).eq('following_id', p.id);
      else await sb.from('follows').insert({ follower_id: state.me.id, following_id: p.id });
      following = !following; paint(); onChange?.(following);
    } catch (er) { toast(er.message, 'err'); } finally { b.disabled = false; }
  };
  return b;
}

async function userListSheet(title, profileId, which) {
  sheet(title, async (body) => {
    body.append(h('div', { class: 'skeleton row-sk' }));
    try {
      const col = which === 'followers' ? 'following_id' : 'follower_id', other = which === 'followers' ? 'follower_id' : 'following_id';
      const rows = await sb.from('follows').select(`${other},p:profiles!follows_${other}_fkey(${PROFILE_MINI})`).eq(col, profileId).order('created_at', { ascending: false }).limit(200);
      clear(body);
      if (!rows.length) body.append(h('div', { class: 'empty small' }, 'لا يوجد أحد بعد'));
      rows.forEach((r) => body.append(h('a', { class: 'user-row', href: `#/u/${r.p.username}`, onclick: () => document.querySelector('.sheet-back')?.remove() }, avatar(r.p, 42), h('div', { class: 'grow' }, h('b', null, r.p.display_name || r.p.username, verifiedBadge(r.p.is_verified)), h('div', { class: 'muted small' }, '@' + r.p.username)))));
    } catch (e) { clear(body).append(h('div', { class: 'empty small' }, e.message)); }
  }, { full: true });
}

const APK = 'https://github.com/m1711m17-hub/m17/releases/latest/download/NEXORA.apk';


// ---------- profile links ----------
const IMG = (name, cls = '') => h('img', { class: 'pf-img ' + cls, src: `img/${name}.png`, alt: '', draggable: 'false' });

/** Link pill: external-link icon, title + host, site icon. No third-party requests are made to render it. */
export function linkChip(l) {
  const host = hostOf(l.u);
  const insta = /(^|\.)instagram\.com$/i.test(host);
  return h('button', { class: 'pf-pill pf-link', type: 'button', onclick: () => openExternal(l.u).catch(() => toast('تعذّر فتح الرابط', 'err')) },
    IMG('q-ext', 'pf-pill-ext'),
    h('span', { class: 'pf-pill-t' }, h('b', null, linkLabel(l)), h('small', { dir: 'ltr' }, host)),
    IMG(insta ? 'q-insta' : 'q-globe', 'pf-pill-ic'));
}

/** "Member for" in Arabic with correct singular / dual / plural forms. */
function sinceLabel(iso) {
  if (!iso) return '—';
  const days = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400000));
  const unit = (n, one, two, few, many) => (n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`);
  if (days < 2) return 'منذ اليوم';
  if (days < 7) return unit(days, 'يوم', 'يومان', 'أيام', 'يوماً');
  if (days < 30) return unit(Math.floor(days / 7), 'أسبوع', 'أسبوعان', 'أسابيع', 'أسبوعاً');
  if (days < 365) return unit(Math.floor(days / 30.4), 'شهر', 'شهران', 'أشهر', 'شهراً');
  return unit(Math.floor(days / 365), 'سنة', 'سنتان', 'سنوات', 'سنة');
}

function linkEditor(existing, onDone) {
  sheet(existing ? 'تعديل الرابط' : 'إضافة رابط', (body, close) => {
    const title = h('input', { class: 'pf-input', value: existing?.t || '', maxlength: MAX_TITLE, placeholder: 'مثال: تيك توك' });
    const url = h('input', { class: 'pf-input', value: existing?.u || '', dir: 'ltr', inputmode: 'url', autocapitalize: 'off', autocomplete: 'off', spellcheck: 'false', placeholder: 'https://' });
    const err = h('div', { class: 'pf-lerr', role: 'alert' });
    const save = () => {
      const u = cleanUrl(url.value);
      if (!u) { err.textContent = 'الرابط غير صالح. اكتب رابط موقع بشكل صحيح (https).'; url.focus(); return; }
      onDone({ t: cleanTitle(title.value), u }); close();
    };
    url.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    body.append(
      h('label', { class: 'pf-field' }, h('span', { class: 'pf-flabel' }, 'العنوان (اختياري)'), title),
      h('label', { class: 'pf-field' }, h('span', { class: 'pf-flabel' }, 'الرابط'), url),
      err,
      h('button', { class: 'btn primary block lg', type: 'button', onclick: save }, 'تم'),
      existing ? h('button', { class: 'btn ghost block lg pf-ldel', type: 'button', onclick: () => { onDone(null); close(); } }, 'حذف الرابط') : null);
  });
}

// ---------- edit profile (full screen, field cards) ----------
export function editProfileSheet(onSaved) {
  sheet('تعديل الملف الشخصي', (body, close) => {
    let avatarUrl = state.me.avatar_url;
    const name = h('input', { class: 'pf-input', value: state.me.display_name, maxlength: 50, placeholder: 'الاسم' });
    const bio = h('textarea', { class: 'pf-input', rows: 4, maxlength: 200, placeholder: 'اكتب نبذة عنك' }, state.me.bio || '');
    const count = h('span', { class: 'pf-count' }, `${(state.me.bio || '').length}/200`);
    bio.addEventListener('input', () => { count.textContent = `${bio.value.length}/200`; });
    const preview = h('div', { class: 'edit-avatar' });
    const paintAv = () => clear(preview).append(avatar({ ...state.me, avatar_url: avatarUrl }, 96), h('span', { class: 'edit-cam' }, icon('camera', 16)));
    const file = h('input', { type: 'file', accept: 'image/*', style: { display: 'none' }, onchange: async () => {
      const f = file.files[0]; if (!f) return;
      if (!f.type.startsWith('image/')) return toast('اختر صورة فقط', 'err');
      try { preview.classList.add('busy'); avatarUrl = (await uploadMedia('avatars', f)).url; paintAv(); } catch (e) { toast(e.message, 'err'); } finally { preview.classList.remove('busy'); }
    } });
    preview.onclick = () => file.click(); paintAv();
    const field = (label, el, extra) => h('label', { class: 'pf-field' }, h('span', { class: 'pf-flabel' }, label), el, extra);
    let links = safeLinks(state.me.links);
    const linksBox = h('div', { class: 'pf-field pf-links-edit' });
    const paintLinks = () => {
      clear(linksBox).append(h('span', { class: 'pf-flabel' }, 'روابط'));
      links.forEach((l, i) => linksBox.append(h('button', { class: 'pf-lrow', type: 'button', onclick: () => linkEditor(l, (v) => { if (v) links[i] = v; else links.splice(i, 1); paintLinks(); }) },
        icon('link', 18), h('span', { class: 'pf-lt' }, linkLabel(l)), h('span', { class: 'pf-lh', dir: 'ltr' }, hostOf(l.u)), icon('back', 16))));
      linksBox.append(links.length >= MAX_LINKS
        ? h('div', { class: 'muted small' }, `وصلت للحد الأقصى (${MAX_LINKS} روابط)`)
        : h('button', { class: 'pf-ladd', type: 'button', onclick: () => linkEditor(null, (v) => { if (v) { links.push(v); paintLinks(); } }) }, icon('plus', 16), 'إضافة رابط'));
    };
    paintLinks();
    body.append(
      h('div', { class: 'center pf-edit-top' }, preview, h('button', { class: 'pf-link', type: 'button', onclick: () => file.click() }, 'تعديل الصورة'), file),
      field('الاسم', name),
      field('اسم المستخدم', h('input', { class: 'pf-input', value: state.me.username, disabled: true, dir: 'ltr' })),
      field('النبذة', bio, count),
      linksBox,
      h('button', { class: 'btn primary block lg', onclick: async (e) => {
        if (!name.value.trim()) return toast('الاسم مطلوب', 'err');
        e.target.disabled = true;
        try {
          await sb.from('profiles').update({ display_name: name.value.trim(), bio: bio.value.trim(), avatar_url: avatarUrl, links }).eq('id', state.me.id);
          Object.assign(state.me, { display_name: name.value.trim(), bio: bio.value.trim(), avatar_url: avatarUrl, links });
          toast('تم حفظ التعديلات', 'ok'); close(); onSaved?.();
        } catch (er) { toast(er.message, 'err'); e.target.disabled = false; }
      } }, 'حفظ'));
  }, { full: true });
}

// ---------- share profile (QR card) ----------
const SVGNS = 'http://www.w3.org/2000/svg';
export const profileUrl = (username) => `${SITE}/u/?${encodeURIComponent(username)}`;
function qrElement(url) {
  const qr = makeQR(url), { d, view, hole } = qrSvgPath(qr, { quiet: 2, hole: 0.2 });
  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${view} ${view}`); svg.setAttribute('class', 'qr-svg'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'رمز QR للملف الشخصي');
  const mk = (tag, attrs) => { const e = document.createElementNS(SVGNS, tag); Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v)); return e; };
  svg.append(mk('rect', { width: view, height: view, fill: '#fff', rx: 1.2 }), mk('path', { d, fill: '#050914', 'shape-rendering': 'crispEdges' }));
  const cx = hole.x + hole.s / 2, cy = hole.y + hole.s / 2, r = hole.s / 2 + 0.2;
  svg.append(mk('circle', { cx, cy, r, fill: '#06122b', stroke: '#2f9bff', 'stroke-width': 0.35 }));
  const t = mk('text', { x: cx, y: cy, 'text-anchor': 'middle', 'dominant-baseline': 'central', fill: '#2f9bff', 'font-size': hole.s * 0.72, 'font-weight': 800, 'font-family': 'system-ui,sans-serif' }); t.textContent = 'N';
  svg.append(t);
  return svg;
}
function shareProfileSheet(p) {
  const url = profileUrl(p.username);
  const text = `تابعني على NEXORA: ${p.display_name || p.username} (@${p.username})\n${url}`;
  const enc = encodeURIComponent;
  sheet('مشاركة الملف الشخصي', (body, close) => {
    body.classList.add('qr-sheet');
    const app = (label, ic, cls, fn) => h('button', { class: 'share-item', type: 'button', onclick: () => { fn(); } }, h('span', { class: 'share-ic ' + cls }, ic), h('span', { class: 'share-name' }, label));
    const copy = async (t, ok) => { try { await navigator.clipboard.writeText(t); toast(ok, 'ok'); } catch { toast('تعذّر النسخ', 'err'); } };
    let qrEl; try { qrEl = qrElement(url); } catch (e) { console.warn(e); qrEl = h('div', { class: 'muted small center' }, 'تعذّر إنشاء الرمز'); }
    const check = (() => { const svg = document.createElementNS(SVGNS, 'svg'); svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('width', '15'); svg.setAttribute('height', '15'); const pth = document.createElementNS(SVGNS, 'path'); pth.setAttribute('d', 'M5 12.5l4.5 4.5L19 7.5'); pth.setAttribute('fill', 'none'); pth.setAttribute('stroke', '#fff'); pth.setAttribute('stroke-width', '3.2'); pth.setAttribute('stroke-linecap', 'round'); pth.setAttribute('stroke-linejoin', 'round'); svg.append(pth); return svg; })();
    body.append(
      h('div', { class: 'qr-avatar' }, avatar(p, 96, true), p.is_verified ? h('span', { class: 'qr-ver', 'aria-label': 'حساب موثّق' }, check) : null),
      h('div', { class: 'qr-name' }, p.display_name || p.username),
      h('div', { class: 'qr-user', dir: 'ltr' }, '@' + p.username),
      h('div', { class: 'qr-wrap' },
        h('div', { class: 'qr-frame' }, qrEl, h('i', { class: 'qc a' }), h('i', { class: 'qc b' }), h('i', { class: 'qc c' }), h('i', { class: 'qc d' })),
        h('button', { class: 'qr-scan-btn', type: 'button', 'aria-label': 'امسح الباركود', onclick: () => openScanner({ onDone: close }) }, icon('camera', 26)),
        h('div', { class: 'qr-tip' }, 'امسح الباركود')),
      h('button', { class: 'qr-copy', type: 'button', onclick: () => copy(url, 'تم نسخ رابط الملف الشخصي') }, icon('link', 18), 'نسخ الرابط'),
      h('div', { class: 'qr-sep' }),
      h('div', { class: 'share-row apps qr-apps' },
        app('واتساب', icon('chat', 26), 'wa', () => openExternal('https://wa.me/?text=' + enc(text))),
        app('تيليجرام', icon('send', 26), 'tg', () => openExternal('https://t.me/share/url?url=' + enc(url) + '&text=' + enc(text.split('\n')[0]))),
        app('فيسبوك', h('b', { class: 'fb-f' }, 'f'), 'fb', () => openExternal('https://www.facebook.com/sharer/sharer.php?u=' + enc(url))),
        app('رسالة SMS', icon('comment', 26), 'sms', () => { location.href = 'sms:?body=' + enc(text); })));
  });
}

// ---------- full-screen posts viewer (tap a tile) ----------
function postsViewer(rows, start, onDeleted) {
  const ov = h('div', { class: 'pv-overlay' });
  const close = () => { if (ov.isConnected) ov.remove(); window.removeEventListener('hashchange', close); };
  ov.addEventListener('m17:back', close); window.addEventListener('hashchange', close);
  const list = h('div', { class: 'pv-list' });
  rows.forEach((r, i) => { const c = postCard(r, { onDeleted: () => { c.remove(); onDeleted?.(r); if (!list.children.length) close(); } }); c.dataset.i = i; list.append(c); });
  ov.append(h('header', { class: 'topbar' }, h('button', { class: 'icon-btn', 'aria-label': 'رجوع', onclick: close }, icon('back', 22)), h('div', { class: 'topbar-title' }, 'المنشورات')), list);
  document.body.append(ov);
  const t = list.querySelector(`[data-i="${start}"]`); if (t) list.scrollTop = Math.max(0, t.offsetTop - 4);
}

const TABS = [['all', 'grid', 'الكل'], ['video', 'video', 'الفيديو'], ['image', 'image', 'الصور'], ['text', 'text', 'النصوص']];
const kindOf = (r) => (r.media_url ? (r.media_type === 'video' ? 'video' : 'image') : 'text');
const GRADS = ['linear-gradient(135deg,#123a6b,#2f6bff)', 'linear-gradient(135deg,#3b1d63,#8b5cf6)', 'linear-gradient(135deg,#0f4c5c,#22e0ff)', 'linear-gradient(135deg,#5c1d3b,#ff4fa3)'];

function tile(r, onOpen) {
  const k = kindOf(r);
  const t = h('button', { class: 'pg-tile ' + k, type: 'button', onclick: onOpen, 'aria-label': 'فتح المنشور' });
  if (k === 'video') t.append(h('video', { src: r.media_url + '#t=0.1', preload: 'metadata', muted: true, playsinline: true, tabindex: -1 }));
  else if (k === 'image') t.append(h('img', { src: r.media_url, loading: 'lazy', alt: '' }));
  else t.append(h('div', { class: 'pg-text', style: { background: GRADS[[...r.id].reduce((a, c) => a + c.charCodeAt(0), 0) % GRADS.length] } }, (r.body || '').slice(0, 90)));
  if (k === 'video') t.append(h('span', { class: 'pg-badge' }, icon('play', 13)));
  t.append(h('span', { class: 'pg-likes' }, icon('heart', 12), compact(r.nLikes || 0)));
  return t;
}

export async function profilePage(root, params) {
  const uname = params.username || state.me.username;
  const isMe = uname === state.me.username;
  const box = h('div', { class: 'page pf-page' }, h('div', { class: 'skeleton post-sk' }));
  const refresh = () => { clear(root); profilePage(root, params); };

  const fileIn = h('input', { type: 'file', accept: 'image/*,video/*', style: { display: 'none' } });
  let asStory = false;
  fileIn.onchange = () => {
    const f = fileIn.files[0]; fileIn.value = ''; if (!f) return;
    if (!/^(image|video)\//.test(f.type)) return toast('اختر صورة أو فيديو', 'err');
    pending.file = f; pending.story = asStory; location.hash = '#/compose' + (asStory ? '?story=1' : '');
  };
  const pick = (accept, story) => { asStory = story; fileIn.accept = accept; fileIn.click(); };

  const p = await sb.from('profiles').select('*').eq('username', uname).one();
  const accountMenu = (() => {
    if (!isMe) return null;
    const key = 'nexora.saved.accounts';
    const read = () => { try { const a = JSON.parse(localStorage.getItem(key) || '[]'); return Array.isArray(a) ? a.filter(x => x && x.id && x.username) : []; } catch { return []; } };
    const remember = (me) => {
      const a = read().filter((x) => x.id !== me.id);
      a.unshift({ id: me.id, username: me.username, display_name: me.display_name || me.username, avatar_url: me.avatar_url || null });
      try { localStorage.setItem(key, JSON.stringify(a)); } catch {}
    };
    remember(state.me);
    const trigger = h('button', { class: 'pf-account-trigger', type: 'button', 'aria-label': 'تبديل الحسابات' },
      h('span', null, p.username, verifiedBadge(p.is_verified)), icon('chevron-down', 16));
    trigger.onclick = () => {
      const accounts = read();
      const close = sheet('تبديل الحساب', (body, done) => {
        body.closest('.sheet')?.classList.add('pf-switch-sheet');
        const count = h('div', { class: 'pf-switch-count' }, `عدد الحسابات المحفوظة: ${accounts.length}`);
        const list = h('div', { class: 'pf-switch-list' });
        accounts.forEach((a) => {
          const current = a.id === state.me.id;
          list.append(h('button', { class: 'pf-switch-item' + (current ? ' current' : ''), type: 'button', onclick: () => {
            if (current) return done();
            const pass = h('input', { class: 'input', type: 'password', placeholder: 'كلمة مرور @' + a.username, dir: 'ltr', autocomplete: 'current-password' });
            sheet('تبديل الحساب', (b, finish) => b.append(
              h('p', { class: 'muted small' }, 'أدخل كلمة مرور الحساب للمتابعة.'),
              pass,
              h('button', { class: 'btn primary block lg', onclick: async (e) => {
                e.currentTarget.disabled = true;
                try {
                  await sb.auth.signIn(a.username, pass.value);
                  const me = await loadMe();
                  if (!me || me.id !== a.id) throw new Error('بيانات الحساب لا تطابق الحساب المحفوظ');
                  remember(me);
                  await dropPushToken().catch(() => {});
                  finish(); done(); location.hash = '#/home';
                } catch (er) { toast(er.message || 'تعذر تبديل الحساب', 'err'); e.currentTarget.disabled = false; }
              } }, 'تسجيل الدخول')
            ));
          } },
            h('span', { class: 'pf-switch-mark' }, current ? icon('check', 23) : ''),
            h('span', { class: 'pf-switch-name' }, a.display_name || a.username),
            avatar(a, 58)
          ));
        });
        const owner = state.me.role === 'OWNER';
        const full = accounts.length >= 3;
        const add = h('button', { class: 'pf-switch-add', type: 'button', disabled: !owner && full, onclick: () => {
          if (!owner && read().length >= 3) return toast('يمكنك إضافة 3 حسابات فقط', 'err');
          clear(body);
          const title = h('div', { class: 'pf-switch-auth-title' }, 'إضافة حساب آخر');
          const user = h('input', { class: 'pf-switch-auth-input', placeholder: 'اسم المستخدم أو البريد الإلكتروني', autocomplete: 'username', dir: 'rtl', style: { textAlign: 'right' } });
          const pass = h('input', { class: 'pf-switch-auth-input', type: 'password', placeholder: 'كلمة المرور', autocomplete: 'current-password', dir: 'rtl', style: { textAlign: 'right' } });
          const err = h('div', { class: 'pf-switch-auth-error', role: 'alert' });
          const login = h('button', { class: 'pf-switch-login', type: 'button', onclick: async (e) => {
            const b = e.currentTarget;
            const u = user.value.trim().toLowerCase();
            if (!u || !pass.value) { err.textContent = 'أدخل اسم المستخدم وكلمة المرور'; return; }
            b.disabled = true; err.textContent = '';
            try {
              if (u.includes('@')) await sb.auth.signInEmail(u, pass.value);
              else await sb.auth.signIn(u, pass.value);
              const me = await loadMe();
              if (!me) throw new Error('تعذر تحميل الحساب بعد تسجيل الدخول');
              const saved = read();
              if (!owner && saved.length >= 3 && !saved.some((x) => x.id === me.id)) {
                await sb.auth.signOut();
                throw new Error('الحد الأقصى 3 حسابات');
              }
              remember(me);
              await dropPushToken().catch(() => {});
              done(); toast('تمت إضافة الحساب', 'ok'); location.hash = '#/home';
            } catch (er) { err.textContent = er.message || 'تعذر تسجيل الدخول'; b.disabled = false; }
          } }, 'تسجيل الدخول');
          body.append(title, user, pass, err, login,
            h('button', { class: 'pf-switch-back', type: 'button', onclick: () => { done(); trigger.click(); } }, 'رجوع إلى الحسابات'));
          body.closest('.sheet')?.classList.add('pf-switch-auth');
        } }, icon('plus', 25), 'إضافة حساب');
        body.append(count, list, add,
          h('div', { class: 'pf-switch-limit' }, owner ? 'حساب المالك غير مقيّد بعدد الحسابات' : 'يمكنك إضافة حتى 3 حسابات'));
      }, { full: false });
    };
    return trigger;
  })();
  const topbar = (right, left) => h('header', { class: 'topbar pf-top' }, left, h('div', { class: 'topbar-title pf-user' }, p ? (isMe ? accountMenu : h('span', null, p.username, verifiedBadge(p.is_verified))) : '@' + uname), h('div', { class: 'row' }, right));
  const back = h('button', { class: 'icon-btn', 'aria-label': 'رجوع', onclick: () => (history.length > 1 ? history.back() : (location.hash = '#/home')) }, icon('back', 22));

  if (!p) { root.append(topbar([], isMe ? null : back), box); clear(box); return box.append(h('div', { class: 'empty' }, icon('user', 44), h('h3', null, 'المستخدم غير موجود'))); }

  const verificationSheet = () => openVerification(p);

  const menu = h('button', { class: 'icon-btn', 'aria-label': 'القائمة', onclick: () => actionSheet('القائمة', [
    { label: 'الإعدادات', icon: 'settings', run: () => (location.hash = '#/settings') },
    state.perms.length ? { label: 'الإدارة', icon: 'shield', run: () => (location.hash = '#/admin') } : null,
    !p.is_verified ? { label: 'طلب توثيق الحساب', icon: 'check', run: verificationSheet } : null,
  ]) }, icon('menu', 24));
  const plus = h('button', { class: 'icon-btn', 'aria-label': 'إنشاء', onclick: () => actionSheet('إنشاء', [
    { label: 'منشور نصي', icon: 'edit', run: () => (location.hash = '#/compose') },
    { label: 'صورة', icon: 'image', run: () => pick('image/*', false) },
    { label: 'فيديو', icon: 'video', run: () => pick('video/*', false) },
    { label: 'حالة', icon: 'plus', run: () => pick('image/*,video/*', true) },
  ]) }, icon('plus', 24));
  const more = h('button', { class: 'icon-btn', 'aria-label': 'المزيد', onclick: () => actionSheet('@' + p.username, [
    { label: 'إبلاغ عن الحساب', icon: 'flag', run: () => reportDialog('user', p.id) },
    { label: 'حظر المستخدم', icon: 'block', danger: true, run: async () => { if (await blockUser(p)) location.hash = '#/home'; } },
  ]) }, icon('more', 22));

  const visitsBtn = isMe ? (() => {
    const dot = h('span', { class: 'dot', style: { display: 'none' } });
    const b = h('button', { class: 'icon-btn pf-vbtn', type: 'button', 'aria-label': 'زيارات الملف الشخصي', onclick: () => { location.hash = '#/visits'; } }, icon('eye', 23), dot);
    newVisitsCount().then((n) => { if (n > 0) { dot.textContent = n > 9 ? '9+' : String(n); dot.style.display = 'flex'; } });
    return b;
  })() : null;
  if (!isMe) recordVisit(p.id);
  root.append(isMe ? topbar([visitsBtn, plus], menu) : topbar(more, back), box, fileIn);
  clear(box);

  const [nPosts, nFollowers, nFollowing, dash] = await Promise.all([
    sb.from('posts').select('id').eq('author_id', p.id).count().catch(() => 0),
    sb.from('follows').select('follower_id').eq('following_id', p.id).count().catch(() => 0),
    sb.from('follows').select('following_id').eq('follower_id', p.id).count().catch(() => 0),
    isMe ? Promise.resolve(sb.rpc('my_dashboard')).catch(() => null) : null,
  ]);
  let amFollowing = false;
  if (!isMe) amFollowing = !!(await sb.from('follows').select('follower_id').eq('follower_id', state.me.id).eq('following_id', p.id).one().catch(() => null));

  let groups = [];
  try { groups = await loadStoryGroups(isMe ? [] : [p.id]); } catch { groups = []; }
  const gi = groups.findIndex((g) => g.author.id === p.id);
  const hasStory = gi >= 0;
  const openStory = () => openViewer(groups, gi, refresh);

  const stat = (ic, n, label, fn) => h('button', { class: 'pf-stat', type: 'button', onclick: fn }, IMG(ic, 'pf-stat-ic'), h('b', null, compact(n)), h('span', null, label));
  const av = h('div', { class: 'pf-av' },
    h('button', { class: 'pf-av-btn' + (hasStory ? (groups[gi].allViewed ? ' seen' : ' story') : ''), type: 'button', 'aria-label': 'الصورة الشخصية',
      onclick: () => (hasStory ? openStory() : (p.avatar_url ? viewImage(p.avatar_url) : null)) }, avatar(p, 108)),
    p.is_verified ? h('span', { class: 'pf-av-ver', title: 'حساب موثّق بموافقة المالك', 'aria-label': 'حساب موثّق' }, '✓')
      : (isMe ? h('button', { class: 'pf-av-plus', type: 'button', 'aria-label': 'إضافة حالة', onclick: () => pick('image/*,video/*', true) }, icon('plus', 14)) : null));
  const roleChip = p.role && p.role !== 'USER' ? h('span', { class: 'pf-role' }, IMG('crown', 'pf-role-ic'), roleLabel[p.role]) : null;
  const ls = safeLinks(p.links);
  const pills = [];
  if (ls[0]) pills.push(linkChip(ls[0]));
  pills.push(h('span', { class: 'pf-pill pf-at', dir: 'ltr' }, IMG('q-at', 'pf-pill-ic'), p.username));
  ls.slice(1).forEach((l) => pills.push(linkChip(l)));
  if (p.is_private) pills.push(h('span', { class: 'pf-pill' }, icon('lock', 14), 'حساب خاص'));

  box.append(h('div', { class: 'pf-hero' },
    h('div', { class: 'pf-hero-grid' },
      h('div', { class: 'pf-col-r' }, av, h('div', { class: 'pf-name' }, h('span', { class: 'pf-name-t' }, p.display_name || p.username), roleChip)),
      h('div', { class: 'pf-col-l' },
        h('img', { class: 'pf-brand', src: 'img/logo-tag.png', alt: 'NEXORA — Connect · Share · Discover', draggable: 'false' }),
        h('div', { class: 'pf-stats' },
          stat('q-person', nPosts, 'منشورات', () => document.querySelector('.pf-tabs')?.scrollIntoView({ behavior: 'smooth' })),
          stat('q-heart', nFollowers, 'المعجبون', () => userListSheet('المتابِعون', p.id, 'followers')),
          stat('q-people', nFollowing, 'متابعة', () => userListSheet('يتابع', p.id, 'following'))))),
    h('div', { class: 'pf-pills' }, pills),
    p.bio && h('p', { class: 'bio' }, p.bio)));

  if (isMe) {
    const col = (ic, label, val) => h('div', { class: 'pf-dash-col' }, IMG(ic, 'pf-dash-ic'), h('span', null, label), h('strong', null, val));
    box.append(h('a', { class: 'pf-dash', href: '#/dashboard', 'aria-label': 'فتح لوحة المعلومات' },
      h('div', { class: 'pf-dash-head' }, IMG('q-info', 'pf-dash-i'), h('b', null, 'لوحة المعلومات الخاصة بك')),
      h('div', { class: 'pf-dash-body' },
        h('div', { class: 'pf-dash-cols' }, col('q-cal', 'أعضاء منذ', sinceLabel(dash?.member_since)), col('q-star', 'مستوى الحساب', dash ? (dash.tier?.title || 'عضو عادي') : '—'), col('q-bolt', 'مشاركاتك', dash ? compact(Number(dash.shares || 0)) : '—')),
        IMG('trophy-p', 'pf-dash-art'))));
  }

  box.append(isMe
    ? h('div', { class: 'pf-actions' }, h('button', { class: 'pf-btn blue', onclick: () => editProfileSheet(refresh) }, IMG('q-pencil', 'pf-btn-ic'), 'تعديل الملف الشخصي'), h('button', { class: 'pf-btn purple', onclick: () => shareProfileSheet(p) }, IMG('q-sharen', 'pf-btn-ic'), 'مشاركة الملف الشخصي'))
    : h('div', { class: 'pf-actions' }, followButton(p, { onChange: (f) => { amFollowing = f; } }), h('a', { class: 'pf-btn', href: `#/chat/${p.username}` }, 'مراسلة'), h('button', { class: 'pf-btn', onclick: () => shareProfileSheet(p) }, 'مشاركة')));

  if (hasStory || isMe) {
    const row = h('div', { class: 'pf-stories' });
    if (hasStory) row.append(h('button', { class: 'pf-circle', type: 'button', onclick: openStory }, h('span', { class: 'pf-ring' + (groups[gi].allViewed ? ' seen' : '') }, avatar(p, 62)), h('span', null, isMe ? 'حالتي' : 'الحالة')));
    if (isMe) row.append(h('button', { class: 'pf-circle', type: 'button', onclick: () => pick('image/*,video/*', true) }, h('span', { class: 'pf-ring new' }, icon('plus', 30)), h('span', null, 'جديد')));
    box.append(row);
  }

  const tabs = h('div', { class: 'pf-tabs' });
  const grid = h('div', { class: 'pg-grid' });
  box.append(tabs, grid);
  let rows = [], cur = 'all';
  const paintGrid = () => {
    clear(grid);
    const list = rows.filter((r) => cur === 'all' || kindOf(r) === cur);
    if (!list.length) return grid.append(h('div', { class: 'empty small pg-empty' }, p.is_private && !isMe && !amFollowing ? h('span', null, icon('lock', 30), h('br'), 'هذا الحساب خاص. تابعه لرؤية منشوراته.') : 'لا يوجد شيء هنا بعد'));
    const nonVideo = list.filter((x) => kindOf(x) !== 'video');
    list.forEach((r) => grid.append(tile(r, () => {
      if (kindOf(r) === 'video') { location.hash = '#/post/' + r.id; return; }
      postsViewer(nonVideo, nonVideo.indexOf(r), (d) => { rows = rows.filter((x) => x.id !== d.id); paintGrid(); });
    })));
  };
  const paintTabs = () => { clear(tabs); TABS.forEach(([k, ic, label]) => tabs.append(h('button', { class: 'pf-tab' + (k === cur ? ' on' : ''), type: 'button', 'aria-label': label, onclick: () => { cur = k; paintTabs(); paintGrid(); } }, icon(ic, 24)))); };
  paintTabs();
  grid.append(h('div', { class: 'skeleton post-sk' }));
  try {
    rows = await enrichPosts(await sb.from('posts').select(POST_SELECT).eq('author_id', p.id).order('created_at', { ascending: false }).limit(60));
    paintGrid();
  } catch (e) { clear(grid).append(h('div', { class: 'empty small' }, e.message)); }
}
