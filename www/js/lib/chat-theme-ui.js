// Pickers behind «فقاعات الدردشة» and «الخلفية» in group info. The choice is saved per group on this device
// and the chat page reads it when it opens (applyTheme), so the sheet itself shows a live preview.
import { h, icon, toast, sheet, clear } from './dom.js';
import { BUBBLES, WALLS, getTheme, setTheme, applyTheme, setCustomWall, clearCustomWall, hasCustomWall, customWallUrl } from './chat-theme.js';

function previewBox(gid) {
  const inner = h('div', { class: 'gi2-prev-in' },
    h('div', { class: 'bubble them' }, h('div', { class: 'b-text' }, 'مرحباً 👋'), h('div', { class: 'b-meta' }, '10:41 م')),
    h('div', { class: 'bubble me' }, h('div', { class: 'b-text' }, 'أهلاً! كيف الحال؟'), h('div', { class: 'b-meta' }, '10:42 م')));
  const box = h('div', { class: 'gi2-prev' }, inner);
  applyTheme(box, gid);
  return box;
}

export function openBubbleSheet(gid) {
  sheet('فقاعات الدردشة', (body) => {
    const prev = previewBox(gid);
    const grid = h('div', { class: 'gi2-swatches' });
    const paint = () => {
      clear(grid);
      const cur = getTheme(gid).bubble;
      BUBBLES.forEach((b) => grid.append(h('button', { class: 'gi2-sw-item' + (cur === b.id ? ' on' : ''), type: 'button', 'aria-label': b.name, 'aria-pressed': String(cur === b.id), onclick: () => {
        try { setTheme(gid, { bubble: b.id }); applyTheme(prev, gid); paint(); } catch (e) { toast(e.message, 'err'); }
      } }, h('span', { class: 'gi2-dot', style: { background: b.me } }, cur === b.id ? icon('check', 20) : null), h('span', null, b.name))));
    };
    paint();
    body.append(prev, grid, h('p', { class: 'gi2-note' }, 'يُحفظ على هذا الجهاز ويظهر في هذه المجموعة عندك أنت فقط.'));
  });
}

export function openWallpaperSheet(gid) {
  sheet('الخلفية', (body) => {
    const prev = previewBox(gid);
    const grid = h('div', { class: 'gi2-walls' });
    const file = h('input', { type: 'file', accept: 'image/*', 'data-gallery-label': 'اختيار', style: { display: 'none' } });
    const choose = (id) => { try { setTheme(gid, { wall: id }); applyTheme(prev, gid); paint(); } catch (e) { toast(e.message, 'err'); } };
    const paint = () => {
      clear(grid);
      const cur = getTheme(gid).wall;
      WALLS.forEach((w) => grid.append(h('button', { class: 'gi2-wp' + (w.id === 'default' ? ' def' : '') + (cur === w.id ? ' on' : ''), type: 'button', 'aria-pressed': String(cur === w.id), style: w.css ? { background: w.css } : null, onclick: () => choose(w.id) },
        cur === w.id ? h('i', { class: 'gi2-wp-ck' }, icon('check', 18)) : null, h('span', null, w.name))));
      if (hasCustomWall(gid)) grid.append(h('button', { class: 'gi2-wp img' + (cur === 'custom' ? ' on' : ''), type: 'button', 'aria-pressed': String(cur === 'custom'), style: { backgroundImage: 'url("' + customWallUrl(gid) + '")' }, onclick: () => choose('custom') },
        cur === 'custom' ? h('i', { class: 'gi2-wp-ck' }, icon('check', 18)) : null, h('span', null, 'صورتي')));
      grid.append(h('button', { class: 'gi2-wp add', type: 'button', onclick: () => file.click() }, icon('image', 24), h('span', null, 'من المعرض')));
    };
    file.addEventListener('change', async () => {
      const f = file.files && file.files[0]; if (!f) return;
      try { toast('جارٍ تجهيز الصورة...'); await setCustomWall(gid, f); applyTheme(prev, gid); paint(); toast('تم تعيين الخلفية', 'ok'); }
      catch (e) { toast((e && e.message) || 'تعذر استخدام الصورة', 'err'); }
      finally { file.value = ''; }
    });
    paint();
    body.append(prev, grid, file,
      h('button', { class: 'gi2-wide danger', type: 'button', onclick: () => { clearCustomWall(gid); setTheme(gid, { wall: 'default' }); applyTheme(prev, gid); paint(); toast('أُعيدت الخلفية الأصلية', 'ok'); } }, h('span', { class: 'grow' }, 'إعادة الخلفية الأصلية')),
      h('p', { class: 'gi2-note' }, 'تُحفظ الخلفية على هذا الجهاز وتظهر في هذه المجموعة عندك أنت فقط.'));
  });
}
