// NEXORA PRO — موقع الشحن: مكتبة مشتركة (بلا مكتبات خارجية)
import { makeQR, qrSvgPath } from './qr.js';

export const SB = 'https://zjxpsjgqtfoianxafsue.supabase.co';
export const KEY = 'sb_publishable_gc1eKYFLfgbPBSeSYrBKQw_kJhsfywp';   // مفتاح عام (publishable) مثل التطبيق
export const API = SB + '/functions/v1/recharge-api';
export const LOGIN_DOMAIN = 'm17.app';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- واجهة الخادم العام (بدون تسجيل دخول) ----------
// ملاحظة: لا نرسل أي ترويسة مخصصة (apikey/authorization) كي لا يحتاج المتصفح لطلب تمهيدي غير مسموح
export async function api(route, body = {}) {
  let res, data;
  try {
    res = await fetch(`${API}/${route}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  } catch { throw new Error('تعذّر الاتصال بالخادم. تحقّق من الإنترنت وأعد المحاولة'); }
  try { data = await res.json(); } catch { data = null; }
  if (!res.ok || !data || data.ok === false) {
    const e = new Error((data && data.message) || 'حدث خطأ غير متوقع. حاول لاحقاً');
    e.code = data && data.error; e.status = res.status;
    throw e;
  }
  return data;
}

// ---------- تنسيق ----------
const nf = new Intl.NumberFormat('en-US');
export const fmtInt = (n) => nf.format(Number(n) || 0);
export function fmtMoney(cur, minor) {
  if (minor == null) return '';
  if (cur === 'USD') return '$' + (Number(minor) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (cur === 'SYP') return fmtInt(minor) + ' ل.س';
  return fmtInt(minor) + ' ' + esc(cur);
}
// ميكرو-USDT (6 خانات) -> نص دقيق بلا أخطاء فاصلة عائمة
export function fmtUsdt(micro) {
  const s = String(BigInt(Math.trunc(Number(micro) || 0))).padStart(7, '0');
  return s.slice(0, -6) + '.' + s.slice(-6);
}
const dtf = new Intl.DateTimeFormat('ar-u-nu-latn', { dateStyle: 'medium', timeStyle: 'short' });
export const fmtDate = (v) => { try { return v ? dtf.format(new Date(v)) : '—'; } catch { return '—'; } };

export const STATUS = {
  awaiting_payment: 'بانتظار الدفع', awaiting_review: 'قيد المراجعة', paid: 'تمت العملية ✓',
  expired: 'انتهت المهلة', rejected: 'مرفوض', cancelled: 'ملغى',
};
export const METHOD = { usdt_trc20: 'USDT (شبكة TRC20)', manual: 'محفظة / تحويل يدوي', owner_free: 'شحن المالك (بدون دفع)' };
export const badge = (st) => `<span class="badge ${esc(st)}">${esc(STATUS[st] || st)}</span>`;

// ---------- أدوات ----------
export function toast(msg) {
  let t = $('.toast');
  if (!t) { t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
  t.innerHTML = '<span></span>'; t.firstChild.textContent = msg; t.hidden = false;
  clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 1800);
}
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); toast('تم النسخ ✓'); return true; } catch { /* fallback */ }
  try {
    const ta = document.createElement('textarea'); ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;top:0';
    document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove();
    toast(ok ? 'تم النسخ ✓' : 'تعذّر النسخ'); return ok;
  } catch { toast('تعذّر النسخ'); return false; }
}
export function qrSvg(text) {
  const q = makeQR(text); const p = qrSvgPath(q, { quiet: 2, hole: 0 });
  return `<svg viewBox="0 0 ${p.view} ${p.view}" role="img" aria-label="رمز QR" shape-rendering="crispEdges"><path d="${p.d}" fill="#050914"/></svg>`;
}
export function setMsg(el, type, text) {
  if (!el) return;
  if (!text) { el.hidden = true; el.textContent = ''; return; }
  el.hidden = false; el.className = 'msg ' + type; el.textContent = text;
}
export function safeImg(u) { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } }

// ---------- طلباتي المحفوظة في هذا المتصفح (الرمز السري يبقى في جهازك فقط) ----------
const LS = 'nx_recharge_orders';
export function savedOrders() { try { const v = JSON.parse(localStorage.getItem(LS) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
export function saveOrder(o) {
  try { const l = savedOrders().filter((x) => x.no !== o.no); l.unshift(o); localStorage.setItem(LS, JSON.stringify(l.slice(0, 30))); } catch { /* ignore */ }
}
export function forgetOrder(no) { try { localStorage.setItem(LS, JSON.stringify(savedOrders().filter((x) => x.no !== no))); } catch { /* ignore */ } }
export const orderLink = (no, tok) => `order.html#o=${encodeURIComponent(no)}&t=${encodeURIComponent(tok)}`;

// ---------- رأس وتذييل مشتركان ----------
export function mountChrome(active) {
  const h = document.createElement('header'); h.className = 'top';
  h.innerHTML = `<div class="wrap wide"><a class="brand" href="index.html"><img src="../icon-192.png" alt="" width="34" height="34"><span><b>NEXORA PRO</b><small>شحن الماس الرسمي</small></span></a>
    <nav class="nav" aria-label="التنقل"><a href="index.html" class="${active === 'home' ? 'on' : ''}">شحن رصيد</a><a href="order.html" class="${active === 'order' ? 'on' : ''}">تتبّع طلب</a><a class="opt" href="../support.html">الدعم</a></nav></div>`;
  document.body.prepend(h);
  const f = document.createElement('footer');
  f.innerHTML = '© NEXORA PRO · الدفع يتم لحساب المنصة مباشرةً. لا نطلب كلمة سر حسابك أبداً.<br><a href="../terms.html">الشروط</a> · <a href="../privacy.html">الخصوصية</a> · <a href="../support.html">الدعم</a>';
  document.body.appendChild(f);
}

// ---------- جلسة الإدارة (Supabase Auth، مخزّنة في هذه التبويبة فقط) ----------
const SS = 'nx_recharge_admin';
export const adm = {
  get() { try { return JSON.parse(sessionStorage.getItem(SS) || 'null'); } catch { return null; } },
  set(v) { try { sessionStorage.setItem(SS, JSON.stringify(v)); } catch { /* ignore */ } },
  clear() { try { sessionStorage.removeItem(SS); } catch { /* ignore */ } },
};
async function authCall(grant, body) {
  let res, data;
  try {
    res = await fetch(`${SB}/auth/v1/token?grant_type=${grant}`, { method: 'POST', headers: { apikey: KEY, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    data = await res.json();
  } catch { throw new Error('تعذّر الاتصال بالخادم'); }
  if (!res.ok || !data.access_token) throw new Error(grant === 'password' ? 'اسم المستخدم أو كلمة السر غير صحيحة' : 'انتهت الجلسة، سجّل الدخول من جديد');
  adm.set({ at: data.access_token, rt: data.refresh_token, exp: Date.now() + (Number(data.expires_in) || 3600) * 1000 - 30000 });
  return data;
}
export const admLogin = (username, password) =>
  authCall('password', { email: String(username).trim().toLowerCase() + '@' + LOGIN_DOMAIN, password });
async function admToken() {
  let s = adm.get(); if (!s) throw Object.assign(new Error('سجّل الدخول أولاً'), { code: 'NOAUTH' });
  if (Date.now() > s.exp) {
    try { await authCall('refresh_token', { refresh_token: s.rt }); } catch (e) { adm.clear(); e.code = 'NOAUTH'; throw e; }
    s = adm.get();
  }
  return s.at;
}
// استدعاء دالة RPC بصلاحية المستخدم المسجّل (الخادم هو من يفرض الصلاحيات، لا الواجهة)
export async function admRpc(name, args = {}) {
  const token = await admToken();
  let res, data;
  try {
    res = await fetch(`${SB}/rest/v1/rpc/${name}`, { method: 'POST', headers: { apikey: KEY, authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(args) });
    const text = await res.text(); data = text ? JSON.parse(text) : null;
  } catch { throw new Error('تعذّر الاتصال بالخادم'); }
  if (!res.ok) {
    const msg = String((data && data.message) || '');
    if (res.status === 401) { adm.clear(); throw Object.assign(new Error('انتهت الجلسة، سجّل الدخول من جديد'), { code: 'NOAUTH' }); }
    if (res.status === 403 || /permission denied|42501/i.test(msg + (data && data.code))) throw Object.assign(new Error(msg && !/permission denied/i.test(msg) ? msg : 'ليس لديك صلاحية لهذا الإجراء'), { code: 'FORBIDDEN' });
    throw new Error(msg || 'حدث خطأ غير متوقع');
  }
  return data;
}
