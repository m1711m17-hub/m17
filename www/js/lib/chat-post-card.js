// A post (or reel) that someone sent inside a chat is shown as a real video / photo card,
// like TikTok and Instagram do in their messages, instead of a text link.
// Works for private chats and group chats. The card loads the post, shows the author, the first frame of the
// video with a play button and the duration; tapping it opens the post page where the video plays.
import { h, avatar, actionSheet, toast, timeAgo, verifiedBadge } from './dom.js';
import { sb, PROFILE_MINI } from '../api.js';
import { postLinkRe, postIdOfMatch, postUrl } from './postlink.js';
import { gx } from './gx-icons.js';

const SEL = 'id,author_id,body,media_url,media_type,created_at,is_hidden,author:profiles!posts_author_id_fkey(' + PROFILE_MINI + ')';
const TTL = 10 * 60 * 1000;
const cache = new Map(); // post id -> { t, p: Promise<post|null> }

// Message text -> { id, text } when it carries a link to a post, otherwise null.
// `text` is whatever the sender typed besides the link; the "🎬 link + caption" format the share sheet writes counts as "nothing typed".
export function sharedPostOf(body) {
  const t = String(body || '');
  if (!t) return null;
  const re = postLinkRe(); const hit = re.exec(t);
  if (!hit) return null;
  const id = postIdOfMatch(hit);
  if (!id) return null;
  const before = t.slice(0, hit.index), after = t.slice(hit.index + hit[0].length);
  const canonical = /^\s*(?:🎬|📝)?\s*$/u.test(before) && (after === '' || after.charAt(0) === '\n');
  const text = canonical ? '' : (before + ' ' + after).replace(postLinkRe(), '').replace(/^\s*(?:🎬|📝)\s*/u, '').trim();
  return { id, text };
}

export function loadSharedPost(id) {
  const hit = cache.get(id);
  if (hit && Date.now() - hit.t < TTL) return hit.p;
  const p = (async () => {
    try { const row = await sb.from('posts').select(SEL).eq('id', id).one(); return row && !row.is_hidden ? row : null; }
    catch { return null; }
  })();
  cache.set(id, { t: Date.now(), p });
  p.then((r) => { if (!r) setTimeout(() => { if (cache.get(id)?.p === p) cache.delete(id); }, 15000); }); // a failed lookup is retried soon
  return p;
}

const fmtDur = (s) => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return m + ':' + String(s % 60).padStart(2, '0'); };

async function copyLink(url) {
  try {
    const native = window.Capacitor?.registerPlugin ? window.Capacitor.registerPlugin('NativeClipboard') : null;
    if (native?.write) { await native.write({ text: url }); return true; }
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url); return true; }
  } catch { /* fall through */ }
  try {
    const ta = h('textarea', { readonly: true, style: { position: 'fixed', top: '0', left: '-9999px', opacity: '0' } }); ta.value = url;
    document.body.append(ta); ta.select(); ta.setSelectionRange(0, url.length);
    const ok = document.execCommand('copy'); ta.remove(); return ok;
  } catch { return false; }
}

// meta: optional element (time + ticks) drawn over the picture's corner, the same way photo messages show it.
export function sharedPostCard(id, { meta = null, onLoad = null } = {}) {
  const el = h('div', { class: 'nx-pcard loading', 'data-post': id },
    h('div', { class: 'nx-pc-head' }, h('div', { class: 'nx-pc-row' }, h('i', { class: 'nx-pc-sk-av' }), h('span', { class: 'nx-pc-txt' }, h('i', { class: 'nx-pc-sk-l' }), h('i', { class: 'nx-pc-sk-l s' })))),
    h('div', { class: 'nx-pc-media' }));
  loadSharedPost(id).then((post) => { try { paint(el, id, post, meta); } finally { onLoad?.(); } });
  return el;
}

function paint(el, id, post, meta) {
  el.classList.remove('loading'); el.textContent = '';
  const open = () => { location.hash = '#/post/' + id; };
  if (!post) {
    el.classList.add('gone');
    el.append(h('a', { class: 'nx-pc-gone', href: '#/post/' + id }, h('span', { class: 'nx-pc-gone-ic' }, gx('play', 22)), h('b', null, 'المنشور غير متاح'), h('small', null, 'ربما حُذف أو لا يمكنك رؤيته')), meta ? h('div', { class: 'nx-pc-meta static' }, meta) : null);
    return;
  }
  const a = post.author || null;
  const video = post.media_type === 'video' && !!post.media_url;
  const image = !video && !!post.media_url;
  const goUser = () => { if (a?.username) location.hash = '#/u/' + a.username; };
  const hasMedia = video || image;
  const cap = (post.body || '').replace(/\s+/g, ' ').trim();
  const row = h('div', { class: 'nx-pc-row' },
    h('button', { class: 'nx-pc-user', type: 'button', 'aria-label': 'حساب ' + (a?.display_name || a?.username || ''), onclick: (e) => { e.stopPropagation(); goUser(); } },
      avatar(a || { display_name: '?' }, 40),
      h('span', { class: 'nx-pc-txt' }, h('b', null, a?.display_name || a?.username || 'مستخدم', verifiedBadge(a?.is_verified)), h('small', null, (a?.username ? '@' + a.username + ' · ' : '') + timeAgo(post.created_at)))),
    h('button', { class: 'nx-pc-more', type: 'button', 'aria-label': 'خيارات المنشور', onclick: (e) => {
      e.stopPropagation();
      actionSheet(a?.display_name || (a?.username ? '@' + a.username : 'منشور'), [
        { label: video ? 'مشاهدة الفيديو' : 'عرض المنشور', icon: 'eye', run: open },
        a?.username ? { label: 'زيارة الحساب', icon: 'user', run: goUser } : null,
        { label: 'نسخ رابط المنشور', icon: 'link', run: async () => { toast((await copyLink(postUrl(id))) ? 'تم نسخ رابط المنشور' : 'تعذّر النسخ', 'ok'); } },
      ]);
    } }, gx('dots', 22)));
  // the band under the author line keeps a fixed height (as in the design); the post's own caption sits there when it has one
  el.append(h('div', { class: 'nx-pc-head' }, row, hasMedia ? h('p', { class: 'nx-pc-cap', dir: 'auto' }, cap) : null));
  if (!hasMedia) el.classList.add('text-only');

  if (hasMedia) {
    const media = h('button', { class: 'nx-pc-media' + (video ? ' is-video' : ''), type: 'button', 'aria-label': video ? 'تشغيل الفيديو' : 'فتح المنشور', onclick: open });
    const node = video
      ? h('video', { src: post.media_url + '#t=0.1', preload: 'metadata', muted: true, playsinline: true, tabindex: '-1', 'aria-hidden': 'true' })
      : h('img', { src: post.media_url, alt: '', loading: 'lazy', draggable: 'false' });
    media.append(node);
    node.addEventListener('error', () => media.classList.add('bad'));
    if (video) {
      const dur = h('span', { class: 'nx-pc-dur', hidden: true }, gx('play', 11), h('i', null, ''));
      node.addEventListener('loadedmetadata', () => { if (isFinite(node.duration) && node.duration > 0) { dur.lastChild.textContent = fmtDur(node.duration); dur.hidden = false; } });
      media.append(h('span', { class: 'nx-pc-play', 'aria-hidden': 'true' }, gx('play', 26)), dur);
    }
    if (meta) media.append(h('span', { class: 'nx-pc-meta' }, meta));
    el.append(media);
  } else {
    // text-only post: show its words
    el.append(h('button', { class: 'nx-pc-text', type: 'button', onclick: open }, h('span', null, (post.body || '').slice(0, 220) || 'عرض المنشور'), meta ? h('span', { class: 'nx-pc-meta static' }, meta) : null));
  }
}
