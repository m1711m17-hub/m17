import { h, clear, icon } from '../lib/dom.js';
import { sb } from '../api.js';

export function authPage(root, onDone) {
  let mode = 'login';
  const err = h('div', { class: 'form-err auth-error', role: 'alert' });
  const user = h('input', { class: 'input', placeholder: 'اسم المستخدم', autocomplete: 'username', autocapitalize: 'none', spellcheck: 'false', dir: 'auto', maxlength: 20 });
  const name = h('input', { class: 'input', placeholder: 'الاسم الظاهر', maxlength: 50, autocomplete: 'name' });
  const pass = h('input', { class: 'input', type: 'password', placeholder: 'كلمة المرور', autocomplete: 'current-password', dir: 'ltr' });
  const pass2 = h('input', { class: 'input', type: 'password', placeholder: 'تأكيد كلمة المرور', autocomplete: 'new-password', dir: 'ltr' });
  const btn = h('button', { class: 'btn primary block lg auth-submit', type: 'submit' }, 'تسجيل الدخول');
  const tabL = h('button', { type: 'button', class: 'seg-btn on', onclick: () => set('login') }, 'تسجيل الدخول');
  const tabR = h('button', { type: 'button', class: 'seg-btn', onclick: () => set('register') }, 'إنشاء حساب');
  const passEye = h('button', { type: 'button', class: 'auth-eye', 'aria-label': 'إظهار كلمة المرور', onclick: () => {
    const show = pass.type === 'password'; pass.type = show ? 'text' : 'password';
    passEye.replaceChildren(icon(show ? 'eye-off' : 'eye', 18));
  } }, icon('eye', 18));
  const regOnly = [name, pass2];
  const nameField = h('label', { class: 'auth-field auth-register-only' }, h('span', { class: 'auth-field-icon' }, icon('user', 20)), name);
  const pass2Field = h('label', { class: 'auth-field auth-register-only' }, h('span', { class: 'auth-field-icon' }, icon('lock', 20)), pass2);
  const userField = h('label', { class: 'auth-field' }, h('span', { class: 'auth-field-icon' }, '♙'), user);
  const passField = h('label', { class: 'auth-field auth-password-field' }, h('span', { class: 'auth-field-icon' }, '▣'), pass, passEye);

  function set(m) {
    mode = m; err.textContent = '';
    tabL.classList.toggle('on', m === 'register'); tabR.classList.toggle('on', m === 'login');
    switchText.textContent = m === 'login' ? 'ليس لديك حساب؟' : 'لديك حساب بالفعل؟';
    switchRow.replaceChildren(switchText, m === 'login' ? tabR : tabL);
    regOnly.forEach((e) => { e.closest('.auth-field').style.display = m === 'register' ? '' : 'none'; });
    pass.autocomplete = m === 'login' ? 'current-password' : 'new-password';
    btn.textContent = m === 'login' ? 'تسجيل الدخول' : 'إنشاء الحساب';
    pass.type = 'password'; passEye.replaceChildren(icon('eye', 18));
  }
  const switchText = h('span', null, 'ليس لديك حساب؟');
  const switchRow = h('div', { class: 'auth-switch-row' }, switchText, tabR);
  const form = h('form', { class: 'auth-form', onsubmit: async (e) => {
    e.preventDefault(); err.textContent = '';
    const u = user.value.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,20}$/.test(u)) return (err.textContent = 'اسم المستخدم: 3-20 حرفاً إنجليزياً أو أرقاماً أو _');
    if (pass.value.length < 6) return (err.textContent = 'كلمة المرور 6 أحرف على الأقل');
    if (mode === 'register' && !name.value.trim()) return (err.textContent = 'اكتب الاسم الظاهر');
    if (mode === 'register' && pass.value !== pass2.value) return (err.textContent = 'كلمتا المرور غير متطابقتين');
    btn.disabled = true; btn.classList.add('loading');
    try {
      if (mode === 'login') await sb.auth.signIn(u, pass.value);
      else await sb.auth.signUp(u, pass.value, name.value.trim());
      await onDone();
    } catch (ex) { err.textContent = ex.message; }
    finally { btn.disabled = false; btn.classList.remove('loading'); }
  } }, userField, nameField, passField, pass2Field, err, btn);

  clear(root).append(h('section', { class: 'auth auth-reference' },
    h('div', { class: 'auth-art-glow' }),
    h('div', { class: 'auth-brand' },
      h('img', { class: 'brand-logo', src: 'logo.png', alt: 'NEXORA' }),
      h('div', { class: 'auth-wordmark' }, 'NEX', h('span', null, 'ORA')),
      h('p', null, '💗 مرحباً بك في عالم نكسورا 💗')),
    h('div', { class: 'auth-panel' },
      form,
      switchRow,
      h('p', { class: 'auth-terms' }, 'بإنشاء حساب فأنت توافق على قواعد المجتمع.'))));
  set('login');
}
