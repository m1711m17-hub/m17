import { h, icon, avatar, clear, toast, sheet, confirmBox, verifiedBadge } from '../lib/dom.js';
import { goOffline, touchPresence, sb, state, loadMe, PROFILE_MINI } from '../api.js';
import { headerBar } from './home.js';
import { recoveryEmailSheet } from './recovery.js';
import { pickPeople } from './people.js';
import { VIS_LABEL } from './stories.js';
import { pushSupported, pushStatus, initPush, dropPushToken, applyNotificationSound } from '../push.js';
import { editProfileSheet } from './profile.js';
import { checkForUpdates, updateState, getWhatsappUrl, openExternal, updateCard } from '../update.js';
import { setSoundFromFile, soundName, resetSound, previewSound, setSoundPreset, getSoundPresets, selectedSoundPreset, hasCustomSound } from '../sounds.js';

export async function settingsPage(root, params, ctx) {
  const box = h('div', { class: 'page' });
  root.append(headerBar('الإعدادات', { back: true }), box);

  const row = (ic, title, sub, right, onclick) => h('div', { class: 'set-row', onclick }, h('div', { class: 'set-ico' }, icon(ic, 20)), h('div', { class: 'grow' }, h('b', null, title), sub && h('div', { class: 'muted small' }, sub)), right);
  const sw = (on, onChange) => { const b = h('button', { class: 'switch' + (on ? ' on' : ''), role: 'switch', 'aria-checked': on, onclick: async (e) => { e.stopPropagation(); const v = !b.classList.contains('on'); b.classList.toggle('on', v); b.setAttribute('aria-checked', v); try { await onChange(v); } catch (er) { b.classList.toggle('on', !v); toast(er.message, 'err'); } } }, h('i')); return b; };

  async function storyPrivacySheet() {
    sheet('خصوصية الحالات', async (body, close) => {
      const cur = ['everyone', 'followers', 'custom'].includes(state.me.story_default) ? state.me.story_default : 'everyone';
      const opts = h('div', { class: 'chips' });
      const paint = (v) => { clear(opts); ['everyone', 'followers'].forEach((k) => opts.append(h('button', { class: 'chip' + (v === k ? ' on' : ''), onclick: async () => {
        try { await sb.from('profiles').update({ story_default: k }).eq('id', state.me.id); state.me.story_default = k; paint(k); toast('تم الحفظ', 'ok'); } catch (e) { toast(e.message, 'err'); } } }, VIS_LABEL[k]))); };
      paint(cur === 'custom' ? 'everyone' : cur);
      const hideRow = h('button', { class: 'menu-item', onclick: async () => {
        try {
          const old = new Set((await sb.from('story_hide_from').select('user_id').eq('owner_id', state.me.id)).map((r) => r.user_id));
          const chosen = await pickPeople('إخفاء حالاتي عن', old); if (!chosen) return;
          const add = [...chosen].filter((x) => !old.has(x)), del = [...old].filter((x) => !chosen.has(x));
          if (add.length) await sb.from('story_hide_from').insert(add.map((u) => ({ owner_id: state.me.id, user_id: u })));
          for (const u of del) await sb.from('story_hide_from').delete().eq('owner_id', state.me.id).eq('user_id', u);
          toast(`تم الحفظ (${chosen.size} مخفي عنهم)`, 'ok');
        } catch (e) { toast(e.message, 'err'); }
      } }, icon('block', 20), 'إخفاء حالاتي عن أشخاص محددين');
      body.append(h('p', { class: 'muted small' }, 'الخصوصية الافتراضية للحالات الجديدة. يمكنك تغييرها لكل حالة عند النشر. المشاهدات والإعجابات تظهر لك أنت فقط.'), opts, hideRow);
    });
  }

  async function blockedSheet() {
    sheet('المحظورون', async (body) => {
      try {
        const rows = await sb.from('blocks').select(`blocked_id,p:profiles!blocks_blocked_id_fkey(${PROFILE_MINI})`).eq('blocker_id', state.me.id);
        const draw = (list) => { clear(body); if (!list.length) body.append(h('div', { class: 'empty small' }, 'لا يوجد مستخدمون محظورون'));
          list.forEach((r) => body.append(h('div', { class: 'user-row' }, avatar(r.p, 42), h('div', { class: 'grow' }, h('b', null, r.p.display_name || r.p.username, verifiedBadge(r.p.is_verified)), h('div', { class: 'muted small' }, '@' + r.p.username)),
            h('button', { class: 'btn ghost sm', onclick: async () => { try { await sb.from('blocks').delete().eq('blocker_id', state.me.id).eq('blocked_id', r.blocked_id); draw(list.filter((x) => x !== r)); toast('تم إلغاء الحظر', 'ok'); } catch (e) { toast(e.message, 'err'); } } }, 'إلغاء الحظر')))); };
        draw(rows);
      } catch (e) { body.append(h('div', { class: 'empty small' }, e.message)); }
    }, { full: true });
  }
  function passwordSheet() {
    sheet('تغيير كلمة المرور', (body, close) => {
      const cur = h('input', { class: 'input', type: 'password', placeholder: 'كلمة المرور الحالية', dir: 'ltr', autocomplete: 'current-password' });
      const p1 = h('input', { class: 'input', type: 'password', placeholder: 'كلمة المرور الجديدة', dir: 'ltr', autocomplete: 'new-password' });
      const p2 = h('input', { class: 'input', type: 'password', placeholder: 'تأكيد كلمة المرور', dir: 'ltr', autocomplete: 'new-password' });
      body.append(cur, p1, p2, h('button', { class: 'btn primary block lg', onclick: async (e) => {
        if (!cur.value) return toast('اكتب كلمة المرور الحالية', 'err');
        if (p1.value.length < 6) return toast('6 أحرف على الأقل', 'err');
        if (p1.value !== p2.value) return toast('كلمتا المرور غير متطابقتين', 'err');
        e.target.disabled = true;
        try {
          try { await sb.auth.signIn(state.me.username, cur.value); } catch { throw new Error('كلمة المرور الحالية غير صحيحة'); }
          await sb.auth.updatePassword(p1.value); toast('تم تغيير كلمة المرور', 'ok'); close();
        } catch (er) { toast(er.message, 'err'); e.target.disabled = false; }
      } }, 'حفظ'));
    });
  }
  function claimSheet() {
    sheet('تفعيل حساب المالك', (body, close) => {
      const code = h('input', { class: 'input', placeholder: 'رمز المالك', dir: 'ltr', autocapitalize: 'characters' });
      body.append(h('p', { class: 'muted' }, 'أدخل رمز المالك لمرة واحدة. بعد التفعيل يُحذف الرمز نهائياً ولا يمكن استخدامه مرة أخرى.'), code,
        h('button', { class: 'btn primary block lg', onclick: async (e) => {
          e.target.disabled = true;
          try { const r = await sb.rpc('claim_owner', { code: code.value.trim().toUpperCase() }); if (!r || !r.ok) { toast((r && r.error) || 'رمز غير صحيح', 'err'); e.target.disabled = false; return; } await loadMe(); toast('تم تفعيل حساب المالك', 'ok'); close(); ctx.rerender(); } catch (er) { toast(er.message, 'err'); e.target.disabled = false; }
        } }, 'تفعيل'));
    });
  }


  // Multi-account shortcuts: store identifiers only, never passwords or auth tokens.
  const ACCOUNTS_KEY = 'nexora.saved.accounts';
  const readAccounts = () => { try { const v = JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
  const rememberAccount = (profile) => {
    const list = readAccounts().filter((a) => a.id !== profile.id);
    list.unshift({ id: profile.id, username: profile.username, display_name: profile.display_name || profile.username, avatar_url: profile.avatar_url || null });
    localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(list));
  };
  rememberAccount(state.me);
  function accountsSheet() {
    sheet('الحسابات', (body, close) => {
      const draw = () => {
        clear(body);
        const list = readAccounts();
        body.append(h('p', { class: 'muted small' }, 'الحسابات المحفوظة على هذا الجهاز. عند التبديل أدخل كلمة مرور الحساب المختار.'));
        list.forEach((a) => body.append(h('div', { class: 'user-row' },
          avatar({ display_name: a.display_name, username: a.username, avatar_url: a.avatar_url }, 44),
          h('div', { class: 'grow' }, h('b', null, a.display_name), h('div', { class: 'muted small' }, '@' + a.username)),
          a.id === state.me.id ? h('span', { class: 'muted small' }, 'الحالي') : h('button', { class: 'btn ghost sm', onclick: () => loginForAccount(a) }, 'تبديل'),
          a.id === state.me.id ? null : h('button', { class: 'btn ghost sm', onclick: () => { localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(readAccounts().filter((x) => x.id !== a.id))); draw(); } }, 'إزالة')
        )));
        const limitReached = state.me.role !== 'OWNER' && list.length >= 3;
        body.append(h('button', { class: 'btn primary block lg', disabled: limitReached, onclick: () => addAccount() }, '+ إضافة حساب آخر'));
        if (limitReached) body.append(h('p', { class: 'muted small center' }, 'وصلت إلى الحد الأقصى: 3 حسابات لهذا الجهاز.'));
        if (state.me.role === 'OWNER') body.append(h('p', { class: 'muted small center' }, 'حساب المالك غير محدود.'));
      };
      async function loginForAccount(a) {
        const pass = h('input', { class: 'input', type: 'password', placeholder: 'كلمة مرور @' + a.username, dir: 'ltr', autocomplete: 'current-password' });
        sheet('تبديل الحساب', (b, done) => b.append(pass, h('button', { class: 'btn primary block', onclick: async (e) => {
          e.currentTarget.disabled = true;
          try {
            await sb.auth.signIn(a.username, pass.value);
            const me = await loadMe();
            if (!me || me.id !== a.id) throw new Error('بيانات الحساب لا تطابق الحساب المحفوظ');
            rememberAccount(me); await dropPushToken().catch(() => {}); done(); close(); ctx.rerender();
          } catch (er) { toast(er.message || 'تعذر تبديل الحساب', 'err'); e.currentTarget.disabled = false; }
        } }, 'تسجيل الدخول')));
      }
      function addAccount() {
        if (state.me.role !== 'OWNER' && readAccounts().length >= 3) return toast('يمكنك إضافة 3 حسابات فقط', 'err');
        const username = h('input', { class: 'input', placeholder: 'اسم المستخدم أو البريد الإلكتروني', dir: 'ltr', autocomplete: 'username' });
        const pass = h('input', { class: 'input', type: 'password', placeholder: 'كلمة المرور', dir: 'ltr', autocomplete: 'current-password' });
        sheet('إضافة حساب آخر', (b, done) => b.append(
          h('p', { class: 'muted small' }, 'أدخل بيانات الحساب لإضافته إلى هذا الجهاز. لن نحفظ كلمة المرور.'),
          username, pass,
          h('button', { class: 'btn primary block', onclick: async (e) => {
            const btn = e.currentTarget; btn.disabled = true;
            try {
              const u = username.value.trim().toLowerCase();
              if (!u || !pass.value) throw new Error('أدخل اسم المستخدم وكلمة المرور');
              if (u.includes('@')) await sb.auth.signInEmail(u, pass.value); else await sb.auth.signIn(u, pass.value);
              const me = await loadMe();
              if (!me) throw new Error('تعذر تحميل الحساب');
              const existing = readAccounts();
              if (state.me.role !== 'OWNER' && existing.length >= 3 && !existing.some((x) => x.id === me.id)) throw new Error('الحد الأقصى 3 حسابات');
              rememberAccount(me);
              await dropPushToken().catch(() => {});
              done(); close(); toast('تمت إضافة الحساب', 'ok'); ctx.rerender();
            } catch (er) { toast(er.message || 'تعذرت إضافة الحساب', 'err'); btn.disabled = false; }
          } }, 'إضافة الحساب')
        ));
      }
      draw();
    }, { full: true });
  }

  box.append(
    h('div', { class: 'user-row big' }, avatar(state.me, 60), h('div', { class: 'grow' }, h('b', null, state.me.display_name, verifiedBadge(state.me.is_verified)), h('div', { class: 'muted' }, '@' + state.me.username))),
    h('h4', { class: 'sec' }, 'الحساب'),
    h('div', { class: 'card-list' },
      row('edit', 'تعديل الملف الشخصي', 'الاسم والنبذة والصورة', null, () => editProfileSheet(() => ctx.rerender())),
      row('lock', 'حساب خاص', 'فقط من تتابعهم يرون منشوراتك', sw(state.me.is_private, async (v) => { await sb.from('profiles').update({ is_private: v }).eq('id', state.me.id); state.me.is_private = v; })),
      row('users', 'حالة الاتصال وآخر ظهور', 'إظهار "متصل الآن" وآخر ظهور. إذا أخفيتها لن ترى حالة الآخرين أيضاً', sw(state.me.show_presence !== false, async (v) => { await sb.from('profiles').update({ show_presence: v }).eq('id', state.me.id); state.me.show_presence = v; if (v) touchPresence(); else goOffline(); })),
      row('eye', 'خصوصية الحالات', 'من يرى حالاتك ومن تُخفى عنه', null, storyPrivacySheet),
      row('block', 'المحظورون', 'إدارة قائمة الحظر', null, blockedSheet),
      row('shield', 'تغيير كلمة المرور', null, null, passwordSheet),
      row('mail', 'البريد الإلكتروني للأمان', 'لاستعادة كلمة المرور إذا نسيتها', null, recoveryEmailSheet),
      row('users', 'الحسابات', 'إضافة حساب آخر والتبديل بين حساباتك', null, accountsSheet)),
    state.perms.length ? h('h4', { class: 'sec' }, 'الإدارة') : null,
    state.perms.length ? h('div', { class: 'card-list' }, row('shield', 'لوحة الإدارة', 'حسب صلاحيات دورك', null, () => (location.hash = '#/admin'))) : null);

  // offer owner activation only while no owner exists
  try { if (state.me.role !== 'OWNER' && !(await sb.rpc('owner_exists'))) box.append(h('div', { class: 'card-list' }, row('shield', 'تفعيل حساب المالك', 'لديك رمز المالك؟', null, claimSheet))); } catch {}

  function soundPicker(key, title) {
    sheet(title, (body, close) => {
      let chosen = selectedSoundPreset(key);
      const list = h('div', { class: 'card-list' });
      const status = h('p', { class: 'muted small' }, 'اختر نغمة من القائمة، واضغط زر التشغيل لسماعها.');
      const paint = () => {
        clear(list);
        const defaultActive = !chosen && !hasCustomSound(key);
        list.append(h('div', { class: 'set-row', style: { cursor: 'pointer' }, onclick: async () => {
          try { resetSound(key); chosen = ''; await applyNotificationSound(key); toast('تم اعتماد النغمة الأصلية', 'ok'); close(); }
          catch (e) { toast(e.message || 'تعذر تطبيق النغمة', 'err'); }
        } },
          h('span', { class: 'set-ico', style: { width: '34px', height: '34px', borderRadius: '50%', display: 'grid', placeItems: 'center', color: defaultActive ? 'var(--accent)' : 'var(--muted)' } }, icon(defaultActive ? 'check-circle' : 'circle', 21)),
          h('div', { class: 'grow' }, h('b', null, 'النغمة الافتراضية'), h('div', { class: 'muted small' }, 'صوت التطبيق الأصلي'))));
        getSoundPresets(key).forEach((preset) => {
          const active = chosen === preset.id;
          const radio = h('span', { class: 'set-ico', style: { width: '34px', height: '34px', borderRadius: '50%', display: 'grid', placeItems: 'center', color: active ? 'var(--accent)' : 'var(--muted)' } }, icon(active ? 'check-circle' : 'circle', 21));
          const play = h('button', { class: 'btn ghost sm', onclick: async (e) => { e.stopPropagation(); try { setSoundPreset(key, preset.id); chosen = preset.id; await applyNotificationSound(key); previewSound(key); paint(); } catch (er) { toast(er.message || 'تعذر تطبيق النغمة', 'err'); } } }, '▶');
          const item = h('div', { class: 'set-row', style: { cursor: 'pointer' }, onclick: async () => { try { setSoundPreset(key, preset.id); chosen = preset.id; await applyNotificationSound(key); previewSound(key); paint(); } catch (e) { toast(e.message || 'تعذر تطبيق النغمة', 'err'); } } },
            radio, h('div', { class: 'grow' }, h('b', null, preset.name), h('div', { class: 'muted small' }, 'نغمة NEXORA')), play);
          list.append(item);
        });
      };
      paint();
      let file;
      file = h('input', { type: 'file', accept: 'audio/*,.mp3,.m4a,.aac,.wav,.ogg,.opus,.3gp', style: { display: 'none' }, onchange: async () => {
        const picked = file?.files?.[0]; if (!picked) return;
        try {
          const name = await setSoundFromFile(key, picked);
          chosen = '';
          await applyNotificationSound(key);
          toast('تم اعتماد ' + name + ' للإشعارات', 'ok');
          close();
        } catch (e) {
          toast(e?.message || 'تعذر حفظ النغمة', 'err');
        } finally {
          if (file) file.value = '';
        }
      } });
      body.append(status, list,
        h('button', { class: 'menu-item', style: { width: '100%', marginTop: '12px' }, onclick: () => { try { file.click(); } catch (e) { toast(e?.message || 'تعذر فتح ملفات الهاتف', 'err'); } } },
          h('div', { class: 'row between' }, h('div', null, h('b', null, 'اختيار من الملفات'), h('div', { class: 'muted small' }, hasCustomSound(key) ? soundName(key) : 'MP3 وM4A وWAV وغيرها')), icon('folder-open', 20))),
        file,
        h('button', { class: 'btn primary', style: { width: '100%', marginTop: '14px' }, onclick: close }, 'اعتماد النغمة'));
    }, { full: true });
  }

  function soundSettingsSheet() {
    sheet('نغمات التطبيق', (body) => {
      body.append(h('p', { class: 'muted small' }, 'خصص نغمة مستقلة للرسائل والمكالمات، واختر من نغمات NEXORA أو من ملفات هاتفك.'));
      body.append(
        h('div', { class: 'card-list' },
          h('div', { class: 'set-row', onclick: () => soundPicker('message', 'نغمة الرسائل') },
            h('div', { class: 'set-ico' }, icon('message-circle', 20)),
            h('div', { class: 'grow' }, h('b', null, 'نغمة الرسائل'), h('div', { class: 'muted small' }, soundName('message'))),
            icon('chevron-left', 18)),
          h('div', { class: 'set-row', onclick: () => soundPicker('call', 'نغمة المكالمات') },
            h('div', { class: 'set-ico' }, icon('phone', 20)),
            h('div', { class: 'grow' }, h('b', null, 'نغمة المكالمات'), h('div', { class: 'muted small' }, soundName('call'))),
            icon('chevron-left', 18))
        ),
        h('p', { class: 'muted small' }, 'يتم حفظ النغمات المختارة على هذا الجهاز. إشعارات النظام عند إغلاق التطبيق تحتاج ضبط قناة إشعارات Android بشكل منفصل.'));
    }, { full: true });
  }

  box.append(h('h4', { class: 'sec' }, 'الإشعارات'), h('div', { class: 'card-list' },
    row('music', 'نغمات التطبيق', 'تخصيص نغمة الرسائل والمكالمات واختيار ملفات من الهاتف', null, soundSettingsSheet),
    row('bell', 'اختبار الإشعارات', 'يرسل إشعاراً حقيقياً إلى هذا الجهاز', null, async () => {
      if (!pushSupported()) return toast('إشعارات Push تعمل داخل تطبيق Android فقط', 'err');
      await initPush();
      if (pushStatus.perm !== 'granted') return toast('صلاحية الإشعارات غير ممنوحة. فعّلها من إعدادات الهاتف ← التطبيقات ← M17 ← الإشعارات', 'err');
      if (pushStatus.error) return toast(pushStatus.error, 'err');
      await new Promise((r) => setTimeout(r, 1500));
      try { const r = await sb.rpc('send_test_push'); toast(r?.ok ? 'أُرسل إشعار تجريبي، انتظر ثوانٍ قليلة' : 'لم يُسجَّل هذا الجهاز بعد، أعد المحاولة بعد لحظات', r?.ok ? 'ok' : 'err'); } catch (e) { toast(e.message, 'err'); }
    })));

  const wa = await getWhatsappUrl();
  const verRow = row('download', 'التحقق من التحديثات', 'إصدارك: ' + (updateState.current || '—'), null, async () => {
    try {
      const i = await checkForUpdates({ force: true });
      if (!i) return toast('أنت تستخدم أحدث إصدار (' + (updateState.current || '—') + ')', 'ok');
      sheet('تحديث متاح', (b) => b.append(updateCard(h)));
    } catch {
      toast('تعذّر التحقق من التحديثات. تأكد من اتصال الإنترنت وحاول مجدداً.', 'err');
    }
  });
  box.append(h('h4', { class: 'sec' }, 'التطبيق'), h('div', { class: 'card-list' }, verRow,
    wa ? row('chat', 'مجموعة واتساب', 'انضم للدعم والأخبار', null, () => openExternal(wa)) : null));

  box.append(h('h4', { class: 'sec' }, 'الجلسة'),
    h('div', { class: 'card-list' },
      row('logout', 'تسجيل الخروج', null, null, async () => { await dropPushToken(); goOffline(); await sb.auth.signOut(); ctx.rerender(); }),
      row('trash', 'حذف حسابي نهائياً', 'يحذف منشوراتك ورسائلك ولا يمكن التراجع', null, async () => {
        if (state.me.role === 'OWNER') return toast('لا يمكن حذف حساب المالك من التطبيق', 'err');
        if (!(await confirmBox('سيُحذف حسابك وكل بياناتك نهائياً. هل أنت متأكد؟', 'حذف الحساب', true))) return;
        try { await sb.rpc('delete_my_account'); await sb.auth.signOut(); ctx.rerender(); } catch (e) { toast(e.message, 'err'); }
      })),
    h('p', { class: 'muted small center' }, 'NEXORA · الإصدار 1.0'));
  [...box.querySelectorAll('.set-row')].find((r) => r.textContent.includes('حذف حسابي نهائياً'))?.classList.add('danger-row');
}
