// روابط الملف الشخصي: [{ t: 'العنوان', u: 'https://...' }]
// كل رابط يمرّ من هنا قبل الحفظ وقبل العرض (حتى لو كُتب في قاعدة البيانات بشكل مباشر).
export const MAX_LINKS = 5;
export const MAX_TITLE = 30;
const MAX_URL = 300;

// حروف التحكم واتجاه النص تُستخدم لتزييف العناوين، لذلك تُحذف
const BAD_CHARS = /[\u0000-\u001f\u007f‎‏‪-‮⁦-⁩]/g;

export function cleanTitle(t) {
  return String(t == null ? '' : t).replace(BAD_CHARS, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_TITLE);
}

// يعيد رابط https سليم أو null. يقبل الكتابة بدون https:// (tiktok.com/@name)
export function cleanUrl(raw) {
  let s = String(raw == null ? '' : raw).replace(BAD_CHARS, '').trim();
  if (!s || s.length > MAX_URL || /\s/.test(s)) return null;
  if (/^http:\/\//i.test(s)) s = 'https://' + s.slice(7);
  else if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^https:\/\//i.test(s)) {
    // أي بروتوكول غير https (javascript: data: intent: file: ...) مرفوض.
    // استثناء: "example.com:8080/x" ليس بروتوكولاً
    if (!/^[a-z0-9.-]+:\d{1,5}(\/|$)/i.test(s)) return null;
    s = 'https://' + s;
  } else if (!/^https:\/\//i.test(s)) s = 'https://' + s;
  let u;
  try { u = new URL(s); } catch { return null; }
  if (u.protocol !== 'https:' || u.username || u.password) return null;
  if (!/^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z0-9-]{2,}$/i.test(u.hostname)) return null;
  return u.href.length > MAX_URL ? null : u.href;
}

export function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./i, ''); } catch { return ''; }
}

// يحوّل ما جاء من قاعدة البيانات إلى قائمة آمنة
export function safeLinks(v) {
  if (typeof v === 'string') { try { v = JSON.parse(v); } catch { return []; } }
  if (!Array.isArray(v)) return [];
  const out = [];
  for (const x of v) {
    if (!x || typeof x !== 'object') continue;
    const u = cleanUrl(x.u);
    if (!u) continue;
    out.push({ t: cleanTitle(x.t), u });
    if (out.length >= MAX_LINKS) break;
  }
  return out;
}

export const linkLabel = (l) => l.t || hostOf(l.u);
