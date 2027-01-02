import { h, icon, avatar, clear, toast, sheet } from '../lib/dom.js';
import { sb, state, PROFILE_MINI } from '../api.js';
import { reportDialog } from './postcard.js';
import { openExternal } from '../update.js';
import { postUrl as shortPostUrl } from '../lib/postlink.js';

const APK = 'https://github.com/m1711m17-hub/m17/releases/latest/download/NEXORA.apk';
const hiddenKey = 'nexora.reels.hidden';
export function hiddenReels() { try { return new Set(JSON.parse(localStorage.getItem(hiddenKey) || '[]')); } catch { return new Set(); } }
function hideReel(id) { try { const s = hiddenReels(); s.add(id); localStorage.setItem(hiddenKey, JSON.stringify([...s].slice(-500))); } catch {} }
export async function copyText(text) {
  const nativeClipboard = window.Capacitor?.registerPlugin ? window.Capacitor.registerPlugin('NativeClipboard') : null;
  if (nativeClipboard?.write) { await nativeClipboard.write({ text }); return; }
  if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return; }
  const input = h('textarea', { readonly: true, value: text, style: { position: 'fixed', top: '0', left: '-9999px', opacity: '0' } });
  document.body.append(input); input.focus(); input.select(); input.setSelectionRange(0, input.value.length);
  const copied = document.execCommand('copy'); input.remove();
  if (!copied) throw new Error('copy command failed');
}

// TikTok-style share sheet: people (in-app DM) / apps / actions.
export function sharePostSheet(post, { onShared, onHidden } = {}) {
  const a = post.author || {};
  // Share a public NEXORA post page (GitHub Pages), not the raw Storage media URL.
  const shareUrl = post.id ? shortPostUrl(post.id) : APK;
  const text = `شاهد ${post.media_type === 'video' ? 'هذا الفيديو' : 'هذا المنشور'} على NEXORA من @${a.username || ''}` + (post.body ? `\n«${post.body.slice(0, 120)}»` : '') + `\n${shareUrl}`;
  let counted = post.shared;
  const count = async () => { if (counted) return; counted = true; try { await sb.from('shares').insert({ post_id: post.id, user_id: state.me.id }); post.shared = true; post.nShares++; onShared?.(); } catch {} };

  sheet('إرسال إلى', (body, close) => {
    body.classList.add('share-sheet');
    const people = h('div', { class: 'share-row people' });
    const search = h('input', { class: 'input search', placeholder: 'ابحث عن شخص...', hidden: true });
    let list = [];
    const paintPeople = () => {
      clear(people);
      const q = search.value.trim().toLowerCase();
      const shown = list.filter((p) => !q || (p.display_name || '').toLowerCase().includes(q) || (p.username || '').toLowerCase().includes(q));
      if (!shown.length) return people.append(h('div', { class: 'muted small' }, list.length ? 'لا نتائج' : 'تابع أشخاصاً لتتمكن من إرسال المنشورات إليهم مباشرة'));
      shown.forEach((p) => {
        // a group is listed next to the people: the post lands in the group chat as a video card, just like in a private chat
        const isGroup = p._group === true;
        const btn = h('button', { class: 'share-item' + (isGroup ? ' share-group' : ''), type: 'button', title: isGroup ? 'مجموعة' : null }, avatar(isGroup ? { display_name: p.display_name, username: p.id, avatar_url: p.avatar_url } : p, 54), h('span', { class: 'share-name' }, p.display_name || p.username));
        btn.onclick = async () => {
          if (btn.dataset.sent) return; btn.disabled = true;
          try {
            const msg = `${post.media_type === 'video' ? '🎬' : '📝'} ${shareUrl}\n${post.body ? post.body.slice(0, 100) : ''}`.trim();
            if (isGroup) await sb.from('group_messages').insert({ group_id: p.id, sender_id: state.me.id, body: msg });
            else await sb.from('messages').insert({ sender_id: state.me.id, receiver_id: p.id, body: msg });
            btn.dataset.sent = '1'; btn.classList.add('sent'); toast('تم الإرسال إلى ' + (p.display_name || p.username), 'ok'); count();
          } catch (e) { toast(e.message, 'err'); }
          btn.disabled = false;
        };
        people.append(btn);
      });
    };
    search.addEventListener('input', paintPeople);
    (async () => {
      const rows = (r) => (Array.isArray(r) ? r : Array.isArray(r?.data) ? r.data : []); // supabase-lite returns plain arrays
      try {
        const [foRes, frRes] = await Promise.all([
          sb.from('follows').select('following_id').eq('follower_id', state.me.id).limit(60),
          sb.from('follows').select('follower_id').eq('following_id', state.me.id).limit(60),
        ]);
        const fo = rows(foRes), fr = rows(frRes);
        const ids = [...new Set([...fo.map((r) => r.following_id), ...fr.map((r) => r.follower_id)])].filter((i) => i && i !== state.me.id).slice(0, 60);
        list = ids.length ? rows(await sb.from('profiles').select(PROFILE_MINI).in('id', ids).limit(60)) : [];
      } catch { list = []; }
      try {
        const mine = rows(await sb.from('group_members').select('group_id').eq('user_id', state.me.id).limit(100)).map((r) => r.group_id).filter(Boolean);
        const gs = mine.length ? rows(await sb.from('groups').select('id,name,avatar_url').in('id', mine).limit(30)) : [];
        list = [...list, ...gs.map((g) => ({ id: g.id, display_name: g.name, username: '', avatar_url: g.avatar_url, _group: true }))];
      } catch { /* groups are optional here: people still work */ }
      paintPeople();
    })();

    const app = (label, ic, cls, fn) => h('button', { class: 'share-item', type: 'button', onclick: async () => { await count(); fn(); } }, h('span', { class: 'share-ic ' + cls }, ic), h('span', { class: 'share-name' }, label));
    const enc = encodeURIComponent;
    const apps = h('div', { class: 'share-row apps' },
      app('واتساب', icon('chat', 26), 'wa', () => openExternal('https://wa.me/?text=' + enc(text))),
      app('تيليجرام', icon('send', 26), 'tg', () => openExternal('https://t.me/share/url?url=' + enc(shareUrl) + '&text=' + enc(text.split('\n')[0]))),
      app('فيسبوك', icon('share', 26), 'fb', () => openExternal('https://www.facebook.com/sharer/sharer.php?u=' + enc(shareUrl))),
      app('رسالة SMS', icon('comment', 26), 'sms', () => { location.href = 'sms:?body=' + enc(text); }),
      app('البريد', icon('mail', 26), 'mail', () => { location.href = 'mailto:?subject=' + enc('NEXORA') + '&body=' + enc(text); }),
      app('نسخ الرابط', icon('link', 26), 'copy', async () => {
        try { await copyText(shareUrl); toast('تم نسخ رابط المنشور', 'ok'); }
        catch (error) { console.warn('[NEXORA clipboard]', error); toast('تعذّر النسخ، حاول مرة أخرى', 'err'); }
      }),
      app('المزيد', icon('more', 26), 'more', () => { if (navigator.share) navigator.share({ title: 'NEXORA', text: text.split('\n')[0], url: shareUrl }).catch(() => {}); else toast('المشاركة غير مدعومة على هذا الجهاز'); }));

    const act = (label, ic, fn) => h('button', { class: 'share-item', type: 'button', onclick: fn }, h('span', { class: 'share-ic act' }, ic), h('span', { class: 'share-name' }, label));
    const actions = h('div', { class: 'share-row actions' },
      post.media_type === 'video' && post.media_url ? act('نسخ رابط الفيديو القصير', icon('link', 24), async () => {
        try { await copyText(shareUrl); toast('تم نسخ رابط الفيديو القصير', 'ok'); }
        catch (error) { console.warn('[NEXORA clipboard]', error); toast('تعذّر نسخ الرابط، حاول مرة أخرى', 'err'); }
      }) : null,
      post.media_type === 'video' && post.media_url ? act('تنزيل', icon('download', 24), async () => {
        try {
          const cap = window.Capacitor;
          const plugin = cap?.Plugins?.NexoraVideoDownload || (cap?.registerPlugin ? cap.registerPlugin('NexoraVideoDownload') : null);
          if (!cap?.isNativePlatform?.() || !plugin?.downloadWithWatermark) {
            toast('تنزيل الفيديو بعلامة NEXORA متاح من تطبيق أندرويد', 'err');
            return;
          }
          toast('جاري حفظ الفيديو...');
          await plugin.downloadWithWatermark({ url: post.media_url });
          toast('تم حفظ الفيديو', 'ok');
        } catch (error) {
          console.warn('[NEXORA video download]', error);
          toast('تعذّر تنزيل الفيديو مع العلامة المائية', 'err');
        }
      }) : null,
      post.author_id !== state.me.id ? act('غير مهتم', icon('heartoff', 24), () => { hideReel(post.id); close(); onHidden?.(post); toast('لن نعرض لك هذا الفيديو مجدداً', 'ok'); }) : null,
      post.author_id !== state.me.id ? act('إبلاغ', icon('flag', 24), () => { close(); reportDialog('post', post.id); }) : null);

    const searchBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'بحث عن شخص', onclick: () => { search.hidden = !search.hidden; if (!search.hidden) search.focus(); } }, icon('search', 20));
    body.append(h('div', { class: 'row between' }, h('span', { class: 'muted small' }, 'أرسل إلى أصدقائك ومجموعاتك داخل NEXORA'), searchBtn), search, people, h('div', { class: 'muted small share-sep' }, 'مشاركة عبر'), apps, actions);
  });
}
