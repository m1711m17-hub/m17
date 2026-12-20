import { h, clear, toast, sheet } from '../lib/dom.js';
import { sb } from '../api.js';
import { forgotPasswordSheet, registerRecoveryEmail } from './recovery.js';


export function twoFactorLoginSheet(challenge, onDone) {
  sheet('التحقق بخطوتين', (body, close) => {
    const code = h('input', { class: 'input', inputmode: 'numeric', maxlength: 6, placeholder: 'رمز التحقق المكوّن من 6 أرقام', dir: 'ltr', autocomplete: 'one-time-code' });
    const submit = h('button', { class: 'btn primary block lg' }, 'تأكيد تسجيل الدخول');
    submit.onclick = async () => {
      if (!/^\\d{6}$/.test(code.value.trim())) return toast('أدخل الرمز المكوّن من 6 أرقام', 'err');
      submit.disabled = true;
      try {
        await sb.auth.verifyEmailLogin(challenge.challenge_id, code.value);
        close();
        toast('تم التحقق من هويتك', 'ok');
        await onDone();
      } catch (e) { toast(e.message || 'رمز غير صحيح', 'err'); submit.disabled = false; }
    };
    body.append(h('p', { class: 'muted', style: { lineHeight: '1.8' } }, 'أرسلنا رمزاً إلى بريدك الإلكتروني ' + (challenge.masked_email || '') + '. أدخله لإكمال تسجيل الدخول.'), code, submit);
  }, { full: true });
}

export function authPage(root, onDone, options = {}) {
  let mode = 'login';
  const err = h('div', { class: 'form-err', role: 'alert' });
  const user = h('input', { class: 'input', placeholder: 'اسم المستخدم أو البريد الإلكتروني', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', dir: 'ltr', maxlength: 254 });
  const email = h('input', { class: 'input', type: 'email', placeholder: 'البريد الإلكتروني', autocomplete: 'email', autocapitalize: 'none', spellcheck: 'false', inputmode: 'email', dir: 'ltr', maxlength: 254 });
  const pass = h('input', { class: 'input', type: 'password', placeholder: 'كلمة المرور', autocomplete: 'current-password', dir: 'ltr' });
  const pass2 = h('input', { class: 'input', type: 'password', placeholder: 'تأكيد كلمة المرور', autocomplete: 'new-password', dir: 'ltr' });
  const passwordField = (field, label) => {
    field.style.paddingLeft = '64px';
    const toggle = h('button', {
      type: 'button', class: 'auth-pass-toggle', 'aria-label': label,
      'aria-pressed': 'false',
      style: { position: 'absolute', left: '8px', top: '50%', transform: 'translateY(-50%)', border: '0', borderRadius: '10px', padding: '7px 9px', background: 'transparent', color: 'var(--muted)', fontSize: '12px', cursor: 'pointer' },
      onclick: () => {
        const visible = field.type === 'password';
        field.type = visible ? 'text' : 'password';
        toggle.textContent = visible ? 'إخفاء' : 'إظهار';
        toggle.setAttribute('aria-pressed', String(visible));
      }
    }, 'إظهار');
    return h('div', { class: 'auth-pass-wrap', style: { position: 'relative', width: '100%' } }, field, toggle);
  };
  const passField = passwordField(pass, 'إظهار أو إخفاء كلمة المرور');
  const pass2Field = passwordField(pass2, 'إظهار أو إخفاء تأكيد كلمة المرور');
  const btn = h('button', { class: 'btn primary block lg', type: 'submit' });
  const tabL = h('button', { type: 'button', class: 'seg-btn on', onclick: () => set('login') }, 'تسجيل الدخول');
  const tabR = h('button', { type: 'button', class: 'seg-btn', onclick: () => set('register') }, 'حساب جديد');
  const regOnly = [email, pass2Field];

  function set(m) {
    mode = m; err.textContent = '';
    const authShell = root.querySelector('.auth');
    if (authShell) authShell.classList.toggle('is-register', m === 'register');
    tabL.classList.toggle('on', m === 'login'); tabR.classList.toggle('on', m === 'register');
    regOnly.forEach((e) => (e.style.display = m === 'register' ? '' : 'none'));
    user.placeholder = m === 'login' ? 'اسم المستخدم أو البريد الإلكتروني' : 'اسم المستخدم (إنجليزي)';
    user.maxLength = m === 'login' ? 254 : 20;
    pass.autocomplete = m === 'login' ? 'current-password' : 'new-password';
    btn.textContent = m === 'login' ? (options.loginButtonText || 'دخول') : 'إنشاء الحساب';
  }
  const form = h('form', { class: 'auth-form', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    const u = user.value.trim().toLowerCase();
    if (mode === 'register' && !/^[a-z0-9_]{3,20}$/.test(u)) return (err.textContent = 'اسم المستخدم: 3-20 حرفاً إنجليزياً أو أرقاماً أو _');
    if (mode === 'login' && u.includes('@') && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(u)) return (err.textContent = 'اكتب بريداً إلكترونياً صحيحاً');
    if (mode === 'login' && !u) return (err.textContent = 'أدخل اسم المستخدم أو البريد الإلكتروني');
    if (mode === 'register' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.value.trim())) return (err.textContent = 'اكتب بريداً إلكترونياً صحيحاً');
    if (pass.value.length < 6) return (err.textContent = 'كلمة المرور 6 أحرف على الأقل');
    if (mode === 'register' && pass.value !== pass2.value) return (err.textContent = 'كلمتا المرور غير متطابقتين');
    btn.disabled = true; btn.classList.add('loading');
    try {
      let waitingFor2FA = false;
      if (mode === 'login') {
        const login = u.includes('@') ? await sb.auth.signInEmail(u, pass.value) : await sb.auth.signIn(u, pass.value);
        if (login?.requires_2fa) {
          waitingFor2FA = true;
          twoFactorLoginSheet(login, onDone);
        }
      } else {
        await sb.auth.signUp(u, pass.value, u);
        try {
          await registerRecoveryEmail(email.value.trim().toLowerCase());
          toast('تم إنشاء الحساب. أرسلنا رمز تأكيد إلى بريدك الإلكتروني.', 'ok');
        } catch (mailError) {
          toast('تم إنشاء الحساب، لكن تعذر إرسال رمز تأكيد البريد. يمكنك إضافته لاحقاً من إعدادات الحساب.', 'err');
        }
      }
      if (!waitingFor2FA) await onDone();
    } catch (ex) { err.textContent = ex.message; }
    finally { btn.disabled = false; btn.classList.remove('loading'); }
  } }, user, email, passField, pass2Field, err, btn);

  const authView = h('div', { class: 'auth' + (options.addAccountMode ? ' auth-add-account' : ''), style: { position: 'relative' } },
    options.onBack ? h('button', { type: 'button', class: 'icon-btn auth-add-back', 'aria-label': 'العودة إلى الحسابات', style: { position: 'absolute', top: 'max(12px, env(safe-area-inset-top))', right: '12px', zIndex: '5' }, onclick: () => options.onBack() }, h('span', { style: { fontSize: '24px', lineHeight: '1' } }, '↩')) : null,
    h('div', { class: 'auth-glow' }),
    h('div', { class: 'brand' },
      h('div', { class: 'auth-hero' },
        h('div', { class: 'auth-wordmark', dir: 'ltr' }, h('span', null, 'NEXORA'), h('b', null, 'PRO')),
        h('div', { class: 'auth-crystal', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'), h('i'), h('i'), h('i'), h('i'))
      ),
      h('p', null, 'تواصل مع من تحب، شارك لحظاتك')
    ),
    options.addAccountMode ? null : h('div', { class: 'seg' }, tabL, tabR), form,
    h('button', { type: 'button', class: 'btn ghost block', onclick: () => forgotPasswordSheet(user.value) }, 'نسيت كلمة المرور؟'),
    h('button', { type: 'button', class: 'btn ghost block lg', onclick: async (e) => {
      const b = e.currentTarget; err.textContent = ''; b.disabled = true;
      try { await sb.auth.signInWithGoogle(); }
      catch (ex) { err.textContent = ex.message || 'تعذر بدء تسجيل الدخول باستخدام Google'; }
      finally { b.disabled = false; }
    } }, h('span', { class: 'auth-google-mark', 'aria-hidden': 'true' }, 'G'), h('span', null, 'المتابعة باستخدام Google')),
    h('p', { class: 'muted small center' }, 'بإنشاء حساب فأنت توافق على قواعد المجتمع.'));
  clear(root).append(authView);
  set('login');
  if (options.addAccountMode) {
    email.style.display = 'none';
    pass2Field.style.display = 'none';
    btn.textContent = options.loginButtonText || 'إضافة حساب آخر';
    user.placeholder = 'اسم المستخدم أو البريد الإلكتروني';
  }
}
