// "Request account verification" sheet, shared by the profile menu and the dashboard.
import { h, toast, sheet } from './dom.js';
import { sb } from '../api.js';

const STATUS_TEXT = { pending: 'طلبك قيد مراجعة المالك', approved: 'تمت الموافقة على توثيق حسابك', rejected: 'تم رفض طلب التوثيق' };

/** Opens the sheet. `me` needs { is_verified }. `onDone` runs after a request was sent. */
export function verificationSheet(me, onDone) {
  sheet('توثيق الحساب', async (body, close) => {
    const reason = h('textarea', { class: 'input', rows: 3, maxlength: 500, placeholder: 'اكتب سبب طلب التوثيق (اختياري)' });
    const statusBox = h('div', { class: 'muted small' }, 'جارٍ تحميل حالة الطلب...');
    body.append(h('p', { class: 'muted small' }, 'يمكنك إرسال طلب واحد قيد المراجعة. المالك وحده يقرر قبول الطلب أو رفضه.'), statusBox);
    let pendingReq = false;
    try {
      const rows = await sb.rpc('my_verification_request');
      const latest = Array.isArray(rows) ? rows[0] : rows;
      if (latest) {
        statusBox.textContent = STATUS_TEXT[latest.status] || 'لا يوجد طلب';
        pendingReq = latest.status === 'pending';
      } else statusBox.textContent = 'لم ترسل طلب توثيق بعد';
    } catch { statusBox.textContent = 'تعذّر جلب حالة الطلب. تأكد من تفعيل ميزة التوثيق في قاعدة البيانات.'; }
    if (me.is_verified) { statusBox.textContent = 'حسابك موثّق بالفعل'; return; }
    if (pendingReq) return;
    body.append(reason, h('button', { class: 'btn primary block lg', onclick: async (e) => {
      e.currentTarget.disabled = true;
      try {
        const result = await sb.rpc('request_verification', { p_reason: reason.value.trim() });
        if (!result?.ok) { toast(result?.message || 'تعذّر إرسال الطلب', 'err'); e.currentTarget.disabled = false; return; }
        toast('تم إرسال طلب التوثيق للمالك', 'ok'); close(); onDone?.();
      } catch (er) { toast(er.message, 'err'); e.currentTarget.disabled = false; }
    } }, 'إرسال طلب التوثيق'));
  });
}

/** Current verification status for the dashboard card: 'verified' | 'pending' | 'rejected' | 'none'. */
export async function verificationStatus(me) {
  if (me.is_verified) return 'verified';
  try {
    const rows = await sb.rpc('my_verification_request');
    const latest = Array.isArray(rows) ? rows[0] : rows;
    if (latest?.status === 'pending') return 'pending';
    if (latest?.status === 'rejected') return 'rejected';
  } catch { /* feature not available: treat as none */ }
  return 'none';
}
