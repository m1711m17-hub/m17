import { h, clear, toast, sheet } from '../lib/dom.js';
import { sb } from '../api.js';
import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

async function call(body) {
  const headers = { apikey: SUPABASE_KEY, 'Content-Type': 'application/json' };
  if (sb.session?.access_token) headers.Authorization = `Bearer ${sb.session.access_token}`;
  let r, d;
  try { r = await fetch(`${SUPABASE_URL}/functions/v1/account-recovery`, { method: 'POST', headers, body: JSON.stringify(body) }); d = await r.json(); }
  catch { throw new Error('تعذر الاتصال بالإنترنت'); }
  if (!r.ok) throw new Error(d?.error || 'حدث خطأ');
  return d;
}
const codeInput = () => h('input', { class: 'input', inputmode: 'numeric', maxlength: 6, placeholder: 'رمز التحقق (6 أرقام)', dir: 'ltr', autocomplete: 'one-time-code' });
const busy = (btn, fn) => async () => { btn.disabled = true; try { await fn(); } catch (e) { toast(e.message, 'err'); } finally { btn.disabled = false; } };

// Add and send a verification code to the email entered during signup.
export async function registerRecoveryEmail(email) {
  return call({ action: 'add_email', email });
}

// Settings: add / confirm / remove the security email.
export function recoveryEmailSheet() {
  sheet('البريد الإلكتروني للأمان', async (body, close) => {
    const draw = async (state) => {
      clear(body);
      if (!state) { try { state = (await sb.rpc('my_recovery_email'))?.[0] || null; } catch { state = null; } }
      if (state?.verified) {
        const rm = h('button', { class: 'btn ghost block' }, 'إزالة البريد');
        rm.onclick = busy(rm, async () => { await call({ action: 'remove_email' }); toast('تمت إزالة البريد', 'ok'); draw(null); });
        const chg = h('button', { class: 'btn ghost block' }, 'تغيير البريد');
        chg.onclick = () => draw({ add: true });
        return body.append(h('p', { class: 'muted' }, 'بريدك المؤكد (لاستعادة كلمة المرور إذا نسيتها):'), h('div', { class: 'input', dir: 'ltr', style: { opacity: .9 } }, state.email), chg, rm);
      }
      if (state && !state.add) {
        const code = codeInput();
        const ok = h('button', { class: 'btn primary block lg' }, 'تأكيد');
        ok.onclick = busy(ok, async () => { await call({ action: 'verify_email', code: code.value }); toast('تم تأكيد البريد', 'ok'); draw(null); });
        const again = h('button', { class: 'btn ghost block' }, 'تغيير البريد / إعادة الإرسال');
        again.onclick = () => draw({ add: true });
        return body.append(h('p', { class: 'muted' }, `أرسلنا رمزاً إلى ${state.email}. أدخله لتأكيد البريد.`), code, ok, again);
      }
      const email = h('input', { class: 'input', type: 'email', placeholder: 'بريدك الإلكتروني', dir: 'ltr', autocomplete: 'email' });
      const send = h('button', { class: 'btn primary block lg' }, 'إرسال رمز التأكيد');
      send.onclick = busy(send, async () => { await call({ action: 'add_email', email: email.value }); toast('تم إرسال الرمز إلى بريدك', 'ok'); draw(null); });
      body.append(h('p', { class: 'muted' }, 'أضف بريداً إلكترونياً لحماية حسابك، لتستعيد كلمة المرور إذا نسيتها. لن يتغير تسجيل دخولك الحالي.'), email, send);
    };
    await draw(null);
  });
}

// Login screen: forgot password (code by email, then new password).
export function forgotPasswordSheet(prefillUser = '') {
  sheet('استعادة كلمة المرور', (body, close) => {
    const panel = h('div', { class: 'recovery-auth' });
    const hero = () => h('div', { class: 'recovery-hero' },
      h('div', { class: 'auth-wordmark recovery-wordmark', dir: 'ltr' }, h('span', null, 'NEXORA'), h('b', null, 'PRO')),
      h('p', null, 'تواصل مع من تحب، شارك لحظاتك'));
    const intro = (title, detail) => h('div', { class: 'recovery-intro' },
      h('h3', null, title), h('p', null, detail));
    body.closest('.sheet')?.classList.add('recovery-sheet');
    body.append(panel);
    const user = h('input', { class: 'input', placeholder: 'اسم المستخدم', dir: 'ltr', autocapitalize: 'none', autocomplete: 'username', value: prefillUser });
    const send = h('button', { class: 'btn primary block lg recovery-submit' }, 'إرسال الرمز إلى بريدي');
    send.onclick = busy(send, async () => {
      const u = user.value.trim().toLowerCase();
      if (!u) throw new Error('اكتب اسم المستخدم');
      const d = await call({ action: 'forgot', username: u });
      if (d.no_email) {
        clear(panel).append(hero(), intro('لا يوجد بريد مؤكد', 'هذا الحساب ليس عليه بريد إلكتروني مؤكد، لذلك لا يمكن استعادته تلقائياً. تواصل مع إدارة التطبيق.'));
        return;
      }
      step2(u);
    });
    function step2(u) {
      const code = codeInput();
      const p1 = h('input', { class: 'input', type: 'password', placeholder: 'كلمة المرور الجديدة', dir: 'ltr', autocomplete: 'new-password' });
      const ok = h('button', { class: 'btn primary block lg recovery-submit' }, 'تغيير كلمة المرور');
      ok.onclick = busy(ok, async () => {
        if (p1.value.length < 6) throw new Error('كلمة المرور 6 أحرف على الأقل');
        await call({ action: 'reset', username: u, code: code.value, password: p1.value });
        toast('تم تغيير كلمة المرور. سجّل الدخول الآن', 'ok'); close();
      });
      clear(panel).append(hero(), intro('تحقق من بريدك', 'أدخل رمز التحقق الذي أرسلناه إلى بريدك الإلكتروني، ثم اختر كلمة مرور جديدة.'), code, p1, ok);
    }
    clear(panel).append(hero(), intro('نسيت كلمة المرور؟', 'اكتب اسم المستخدم وسنرسل رمز استعادة إلى البريد الإلكتروني المؤكد المرتبط بحسابك.'), user, send);
  }, { full: true });
}
