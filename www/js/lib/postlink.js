// Shareable post links.
// Public page (GitHub Pages, deployed from /public): https://m1711m17-hub.github.io/m17/share/?s=<short id>
// The short id is the post UUID as base64url (22 chars). This module builds those links and also recognises them
// (plus the older "nexora://post/<id>" form and raw storage URLs from old versions) so chats can show a clean button.
export const SITE = 'https://m1711m17-hub.github.io/m17';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const SLUG = '[A-Za-z0-9_-]{22}';

export function slugOf(id) {
  const hex = String(id || '').replace(/-/g, '');
  if (!/^[0-9a-f]{32}$/i.test(hex)) return null;
  return btoa(String.fromCharCode(...hex.match(/../g).map((p) => parseInt(p, 16)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}
export function idOfSlug(slug) {
  try {
    const n = String(slug).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(n + '='.repeat((4 - (n.length % 4)) % 4));
    if (bin.length !== 16) return null;
    return [...bin].map((c) => c.charCodeAt(0).toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  } catch { return null; }
}
export function postUrl(id) {
  const slug = slugOf(id);
  return slug ? `${SITE}/share/?s=${slug}` : `${SITE}/share/?id=${encodeURIComponent(id || '')}`;
}

// Groups: 1 = uuid (?id=), 2 = short id (?s=), 3 = uuid (nexora://post/). Every call returns a fresh RegExp (it has the g flag).
export const postLinkRe = () => new RegExp(
  '(?:https?:\\/\\/m1711m17-hub\\.github\\.io\\/m17\\/(?:share|v)\\/\\?(?:id=(' + UUID + ')|s=(' + SLUG + '))|nexora:\\/\\/post\\/(' + UUID + '))', 'gi');
export const postIdOfMatch = (m) => m[1] || m[3] || (m[2] ? idOfSlug(m[2]) : null);
// Raw file link from the storage bucket (sent by older app versions).
export const rawMediaRe = () => /https?:\/\/[^\s]+\/storage\/v1\/object\/public\/posts\/[^\s]+/gi;
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|3gp)(\?|$)/i;
export const isVideoUrl = (u) => VIDEO_EXT.test(u);

// Short text for lists, quotes, toasts: "🎬 فيديو · caption" instead of a long link.
export function friendlyBody(text) {
  const t = String(text || '');
  if (!t) return t;
  if (postLinkRe().test(t)) {
    const rest = t.replace(postLinkRe(), '').replace(/^\s*(?:🎬|📝)\s*/u, '').trim().replace(/\s*\n\s*/g, ' · ');
    return (/^\s*🎬/u.test(t) ? '🎬 فيديو' : '📝 منشور') + (rest ? ' · ' + rest : '');
  }
  if (rawMediaRe().test(t)) {
    return t.replace(/^\s*(?:🎬|📝)\s*(?=https?:)/u, '').replace(rawMediaRe(), (u) => (isVideoUrl(u) ? '🎬 فيديو' : '🖼️ صورة')).trim().replace(/\s*\n\s*/g, ' · ');
  }
  return t;
}
