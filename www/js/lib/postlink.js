// رابط المنشور القابل للمشاركة + تنسيق نص الرسائل التي تحمل رابط منشور.
// الصفحة العامة تعمل من GitHub Pages (فرع gh-pages) وتفتح التطبيق أو تعرض الفيديو.
export const SITE = 'https://m1711m17-hub.github.io/m17';
export const postUrl = (id) => `${SITE}/v/?id=${id}`;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
// الرابط العام الجديد أو الصيغة القديمة داخل التطبيق (nexora://post/<id>). كل استدعاء ينتج RegExp جديداً (فيه علم g).
export const postLinkRe = () => new RegExp('(?:https?:\\/\\/m1711m17-hub\\.github\\.io\\/m17\\/v\\/\\?id=|nexora:\\/\\/post\\/)(' + UUID + ')', 'gi');
// رابط ملف خام من تخزين المنشورات (رسائل أُرسلت بالإصدارات القديمة)
export const rawMediaRe = () => /https?:\/\/[^\s]+\/storage\/v1\/object\/public\/posts\/[^\s]+/gi;
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|3gp)(\?|$)/i;

// نص مختصر مناسب للقوائم والإشعارات: "🎬 فيديو · الوصف" بدل الرابط الطويل.
export function friendlyBody(text) {
  const t = String(text || '');
  if (!t) return t;
  if (postLinkRe().test(t)) {
    const rest = t.replace(postLinkRe(), '').replace(/^\s*(?:🎬|📝)\s*/u, '').trim().replace(/\s*\n\s*/g, ' · ');
    return (/^\s*🎬/u.test(t) ? '🎬 فيديو' : '📝 منشور') + (rest ? ' · ' + rest : '');
  }
  if (rawMediaRe().test(t)) {
    return t.replace(/^\s*(?:🎬|📝)\s*(?=https?:)/u, '').replace(rawMediaRe(), (u) => (VIDEO_EXT.test(u) ? '🎬 فيديو' : '🖼️ صورة')).trim().replace(/\s*\n\s*/g, ' · ');
  }
  return t;
}
