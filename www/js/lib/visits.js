// زيارات الملف الشخصي: التسجيل والعدّاد. الجدول نفسه لا يُقرأ مباشرة، فقط عبر دوال قاعدة البيانات.
import { sb, state } from '../api.js';

const key = () => 'm17.visitsSeen.' + (state.me?.id || '');
export const seenAt = () => { try { return Number(localStorage.getItem(key())) || 0; } catch { return 0; } };
export const markSeen = (t = Date.now()) => { try { localStorage.setItem(key(), String(t)); } catch { /* التخزين غير متاح */ } };

// تُستدعى عند فتح ملف شخصي لشخص آخر. الخادم يتجاهلها إذا كان أحد الطرفين أوقف الميزة أو بينهما حظر.
export function recordVisit(profileId) {
  if (!profileId || profileId === state.me?.id) return;
  Promise.resolve(sb.rpc('record_profile_visit', { p_profile: profileId })).catch(() => {});
}

export async function fetchVisits() {
  const rows = await sb.rpc('my_profile_visits');
  return Array.isArray(rows) ? rows : [];
}

export async function newVisitsCount() {
  try {
    if (state.me?.show_visits === false) return 0;
    const s = seenAt();
    return (await fetchVisits()).filter((r) => new Date(r.visited_at).getTime() > s).length;
  } catch { return 0; }
}
