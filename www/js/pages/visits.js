import { h, icon, avatar, clear, toast, sheet, timeAgo, verifiedBadge } from '../lib/dom.js';
import { sb, state } from '../api.js';
import { headerBar } from './home.js';
import { followButton } from './profile.js';
import { fetchVisits, seenAt, markSeen } from '../lib/visits.js';

const INFO_KEY = 'm17.visitsInfoClosed';
const infoClosed = () => { try { return localStorage.getItem(INFO_KEY) === '1'; } catch { return false; } };

function infoBanner() {
  if (infoClosed()) return null;
  const box = h('div', { class: 'vs-info' },
    h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'إغلاق', onclick: () => { try { localStorage.setItem(INFO_KEY, '1'); } catch { /* ok */ } box.remove(); } }, icon('close', 18)),
    h('span', { class: 'grow' }, 'سيظهر هنا الأشخاص الذين زاروا ملفك الشخصي خلال الثلاثين يوماً الماضية. يمكنك أنت فقط رؤية ذلك.'));
  return box;
}

function settingsSheet(onChange) {
  sheet('إعدادات الزيارات', (body) => {
    const on = state.me.show_visits !== false;
    const sw = h('button', { class: 'switch' + (on ? ' on' : ''), type: 'button', role: 'switch', 'aria-checked': on, 'aria-label': 'تسجيل الزيارات', onclick: async () => {
      const v = !sw.classList.contains('on'); sw.disabled = true;
      try {
        const r = await sb.rpc('set_show_visits', { p_on: v });
        state.me.show_visits = r !== false && !!v;
        sw.classList.toggle('on', state.me.show_visits); sw.setAttribute('aria-checked', state.me.show_visits);
        toast(state.me.show_visits ? 'تم تشغيل زيارات الملف الشخصي' : 'تم إيقاف زيارات الملف الشخصي وحذف زياراتك السابقة', 'ok');
        onChange();
      } catch (e) { toast(e.message || 'تعذّر الحفظ', 'err'); } finally { sw.disabled = false; }
    } }, h('i'));
    body.append(
      h('div', { class: 'vs-set' }, h('div', { class: 'grow' }, h('b', null, 'تسجيل الزيارات ومشاهدتها'), h('p', { class: 'muted small' }, 'عند التشغيل: تظهر زياراتك لملفات الآخرين في قوائمهم، وترى أنت من زار ملفك.')), sw),
      h('p', { class: 'muted small vs-note' }, 'عند الإيقاف: لا تُسجَّل زياراتك، ولا ترى زوّار ملفك، وتُحذف زياراتك السابقة من قوائم الآخرين. تُحذف الزيارات تلقائياً بعد 30 يوماً.'));
  });
}

export async function visitsPage(root) {
  const list = h('div', { class: 'vs-list' }, h('div', { class: 'skeleton row-sk' }), h('div', { class: 'skeleton row-sk' }));
  const gear = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'إعدادات الزيارات', onclick: () => settingsSheet(load) }, icon('settings', 22));
  root.append(headerBar('زيارات الملف الشخصي', { back: true, right: [gear] }), h('div', { class: 'page vs-page' }, infoBanner(), list));
  let disposed = false;

  async function load() {
    clear(list).append(h('div', { class: 'skeleton row-sk' }), h('div', { class: 'skeleton row-sk' }));
    if (state.me.show_visits === false) {
      clear(list).append(h('div', { class: 'empty' }, icon('eye', 44), h('h3', null, 'زيارات الملف الشخصي متوقفة'),
        h('p', { class: 'muted' }, 'شغّلها لترى من زار ملفك. عند تشغيلها تظهر زياراتك أيضاً لملفات الآخرين.'),
        h('button', { class: 'btn primary', type: 'button', onclick: () => settingsSheet(load) }, 'تشغيل')));
      return;
    }
    try {
      const rows = await fetchVisits();
      if (disposed) return;
      const seen = seenAt();
      clear(list);
      if (!rows.length) { list.append(h('div', { class: 'empty' }, icon('eye', 44), h('h3', null, 'لا توجد زيارات بعد'), h('p', { class: 'muted' }, 'عندما يزور أحد ملفك الشخصي سيظهر هنا لمدة 30 يوماً.'))); }
      rows.forEach((r) => list.append(h('div', { class: 'vs-row' + (new Date(r.visited_at).getTime() > seen ? ' new' : '') },
        h('a', { class: 'vs-user', href: `#/u/${r.username}` }, avatar(r, 48),
          h('div', { class: 'grow' }, h('b', null, r.display_name || r.username, verifiedBadge(r.is_verified)), h('div', { class: 'muted small' }, `@${r.username} · ${timeAgo(r.visited_at)}`))),
        followButton(r, { small: true }))));
      markSeen();
    } catch (e) {
      if (!disposed) clear(list).append(h('div', { class: 'empty' }, icon('close', 44), h('h3', null, 'تعذّر تحميل الزيارات'), h('p', { class: 'muted' }, e.message || ''), h('button', { class: 'btn primary', type: 'button', onclick: load }, 'إعادة المحاولة')));
    }
  }
  load();
  return () => { disposed = true; };
}
