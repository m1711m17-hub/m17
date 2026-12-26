// Message-tone picker used by «نغمات التنبيه» in group info.
// The tone is an app-wide setting on this device (the same one as الإعدادات ← نغمات التطبيق ← نغمة الرسائل),
// because Android notification channels cannot be set per group. The sheet says so plainly.
import { h, icon, clear, toast, sheet } from './dom.js';
import { applyNotificationSound } from '../push.js';
import { setSoundFromFile, soundName, resetSound, previewSound, setSoundPreset, getSoundPresets, selectedSoundPreset, hasCustomSound } from '../sounds.js';

const KEY = 'message';
export const currentToneName = () => soundName(KEY);

export function openToneSheet(onChange) {
  sheet('نغمات التنبيه', (body, close) => {
    let chosen = selectedSoundPreset(KEY);
    const list = h('div', { class: 'gi2-opts' });
    const dot = (on) => h('span', { class: 'gi2-radio' + (on ? ' on' : '') }, on ? icon('check', 14) : null);
    const apply = async (fn, okMsg) => {
      try { fn(); try { await applyNotificationSound(KEY); } catch (e) { toast((e && e.message) || 'تعذر تطبيق النغمة على إشعارات النظام', 'err'); } if (okMsg) toast(okMsg, 'ok'); onChange && onChange(); paint(); }
      catch (e) { toast((e && e.message) || 'تعذر حفظ النغمة', 'err'); }
    };
    const paint = () => {
      clear(list);
      const defaultActive = !chosen && !hasCustomSound(KEY);
      list.append(h('div', { class: 'gi2-opt', role: 'button', tabindex: '0', onclick: () => { apply(() => { resetSound(KEY); chosen = ''; }, 'تم اعتماد النغمة الأصلية'); } },
        dot(defaultActive), h('div', { class: 'grow' }, h('b', null, 'النغمة الافتراضية'), h('div', { class: 'muted small' }, 'صوت التطبيق الأصلي'))));
      if (hasCustomSound(KEY)) list.append(h('div', { class: 'gi2-opt', role: 'button' }, dot(true), h('div', { class: 'grow' }, h('b', null, soundName(KEY)), h('div', { class: 'muted small' }, 'ملف من هاتفك'))));
      getSoundPresets(KEY).forEach((p) => {
        const on = chosen === p.id;
        const pick = () => { apply(() => { setSoundPreset(KEY, p.id); chosen = p.id; try { previewSound(KEY); } catch {} }); };
        list.append(h('div', { class: 'gi2-opt', role: 'button', tabindex: '0', onclick: pick }, dot(on), h('div', { class: 'grow' }, h('b', null, p.name), h('div', { class: 'muted small' }, 'نغمة NEXORA')),
          h('button', { class: 'gi2-play', type: 'button', 'aria-label': 'تشغيل ' + p.name, onclick: (e) => { e.stopPropagation(); pick(); } }, '▶')));
      });
    };
    paint();
    const file = h('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.3gp', style: { display: 'none' } });
    file.addEventListener('change', async () => {
      const picked = file.files && file.files[0]; if (!picked) return;
      try { const name = await setSoundFromFile(KEY, picked); chosen = ''; try { await applyNotificationSound(KEY); } catch (e) { toast((e && e.message) || 'تعذر تطبيق النغمة على إشعارات النظام', 'err'); } toast('تم اعتماد ' + name, 'ok'); onChange && onChange(); paint(); }
      catch (e) { toast((e && e.message) || 'تعذر حفظ النغمة', 'err'); }
      finally { file.value = ''; }
    });
    body.append(
      h('p', { class: 'gi2-note' }, 'تنطبق هذه النغمة على إشعارات الرسائل في التطبيق كله (وليس على هذه المجموعة وحدها)، وتُحفظ على هذا الجهاز.'),
      list,
      h('button', { class: 'gi2-wide', type: 'button', onclick: () => file.click() }, icon('music', 20), h('span', { class: 'grow' }, 'اختيار نغمة من ملفات الهاتف'), h('span', { class: 'muted small' }, 'MP3 · M4A · WAV')),
      file,
      h('button', { class: 'gi2-done', type: 'button', onclick: close }, 'تم'));
  }, { full: true });
}
