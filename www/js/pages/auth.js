import { h, clear, icon } from '../lib/dom.js';
import { sb } from '../api.js';

export function authPage(root, onDone) {
  let mode = 'login';
  const err = h('div', { class: 'form-err auth-error', role: 'alert' });
  const user = h('input', { class: 'input', placeholder: 'اسم المستخدم', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', dir: 'ltr', maxlength: 20, required: true });
  const name = h('input', { class: 'input', placeholder: 'الاسم الظاهر', maxlength: 50, autocomplete: 'name' });
  const pass = h('input', { class: 'input', type: 'password', placeholder: 'كلمة المرور', autocomplete: 'current-password', dir: 'ltr', required: true });
  const pass2 = h('input', { class: 'input', type: 'password', placeholder: 'تأكيد كلمة المرور', autocomplete: 'new-password', dir: 'ltr' });
  const submit = h('button', { class: 'btn primary block lg auth-submit', type: 'submit' }, 'تسجيل الدخول', icon('arrow-left', 19));
  const passEye = h('button', { type: 'button', class: 'auth-eye', 'aria-label': 'إظهار كلمة المرور', onclick: () => {
    const show = pass.type === 'password'; pass.type = show ? 'text' : 'password';
    passEye.replaceChildren(icon(show ? 'eye-off' : 'eye', 18));
  } }, icon('eye', 18));
  const userField = h('label', { class: 'auth-field' }, h('span', { class: 'auth-field-icon' }, icon('user-round', 20)), user);
  const nameField = h('label', { class: 'auth-field auth-register-only' }, h('span', { class: 'auth-field-icon' }, icon('id-card', 20)), name);
  const passField = h('label', { class: 'auth-field' }, h('span', { class: 'auth-field-icon' }, icon('lock-keyhole', 20)), pass, passEye);
  const pass2Field = h('label', { class: 'auth-field auth-register-only' }, h('span', { class: 'auth-field-icon' }, icon('shield-check', 20)), pass2);
  const googleBtn = h('button', { type: 'button', class: 'auth-google-btn', onclick: async () => {
    err.textContent = '';
    googleBtn.disabled = true;
    googleBtn.classList.add('loading');
    try { await sb.auth.signInWithGoogle(); }
    catch (ex) { err.textContent = ex.message || 'تعذر بدء تسجيل الدخول باستخدام Google'; }
    finally { googleBtn.disabled = false; googleBtn.classList.remove('loading'); }
  } }, h('span', { class: 'google-g', 'aria-hidden': 'true' }, 'G'), 'المتابعة باستخدام Google');
  const switchText = h('span', null, 'ليس لديك حساب؟');
  const switchAction = h('button', { type: 'button', class: 'seg-btn', onclick: () => setMode(mode === 'login' ? 'register' : 'login') }, 'إنشاء حساب');
  const switchRow = h('div', { class: 'auth-switch-row' }, switchText, switchAction);
  const panelTitle = h('div', { class: 'auth-panel-title' }, 'مرحباً بعودتك');
  const form = h('form', { class: 'auth-form', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    const u = user.value.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(u)) { err.textContent = 'اسم المستخدم من 3 إلى 20 حرفاً إنجليزياً أو أرقاماً أو _'; user.focus(); return; }
    if (pass.value.length < 6) { err.textContent = 'كلمة المرور يجب أن تكون 6 أحرف على الأقل'; pass.focus(); return; }
    if (mode === 'register' && !name.value.trim()) { err.textContent = 'اكتب الاسم الظاهر'; name.focus(); return; }
    if (mode === 'register' && pass.value !== pass2.value) { err.textContent = 'كلمتا المرور غير متطابقتين'; pass2.focus(); return; }
    submit.disabled = true; submit.classList.add('loading');
    try {
      if (mode === 'login') await sb.auth.signIn(u, pass.value);
      else await sb.auth.signUp(u, pass.value, name.value.trim());
      await onDone();
    } catch (ex) { err.textContent = ex.message || 'تعذر تسجيل الدخول'; }
    finally { submit.disabled = false; submit.classList.remove('loading'); }
  } }, userField, nameField, passField, pass2Field, err, submit);

  function setMode(next) {
    mode = next; err.textContent = '';
    nameField.hidden = mode !== 'register'; pass2Field.hidden = mode !== 'register';
    pass.autocomplete = mode === 'login' ? 'current-password' : 'new-password';
    submit.replaceChildren(mode === 'login' ? 'تسجيل الدخول' : 'إنشاء الحساب', icon('arrow-left', 19));
    panelTitle.textContent = mode === 'login' ? 'مرحباً بعودتك' : 'أنشئ حسابك الجديد';
    switchText.textContent = mode === 'login' ? 'ليس لديك حساب؟' : 'لديك حساب بالفعل؟';
    switchAction.textContent = mode === 'login' ? 'إنشاء حساب جديد' : 'تسجيل الدخول';
    pass.type = 'password'; passEye.replaceChildren(icon('eye', 18));
  }

  clear(root).append(h('section', { class: 'auth auth-reference' },
    h('div', { class: 'auth-art-glow' }),
    h('div', { class: 'auth-brand' },
      h('div', { class: 'auth-crown' }, icon('crown', 34)),
      h('img', { class: 'brand-logo', src: 'logo.png', alt: 'NEXORA' }),
      h('div', { class: 'auth-wordmark' }, 'NEX', h('span', null, 'ORA')),
      h('p', null, 'تواصل • تفاعل • بدون حدود')),
    h('div', { class: 'auth-panel' },
      panelTitle, form, googleBtn, switchRow,
      h('p', { class: 'auth-terms' }, 'بتسجيلك أنت توافق على قواعد مجتمع NEXORA.'))));
  setMode('login');
}
