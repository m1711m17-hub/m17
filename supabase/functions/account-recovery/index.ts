import { createClient } from 'npm:@supabase/supabase-js@2';
import nodemailer from 'npm:nodemailer@6.9.14';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (b: unknown, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { ...cors, 'Content-Type': 'application/json' } });
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
const hash = async (code: string, uid: string) => { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${code}:${uid}:${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`)); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join(''); };
const newCode = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 1000000).padStart(6, '0');
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const EXPECTED_SENDER = 'nexorapro.verify@gmail.com';
const mask = (e: string) => e.replace(/^(.{1,2}).*(@.*)$/, '$1•••$2');
async function sendMail(to: string, subject: string, html: string, text: string) {
  const gu = (Deno.env.get('GMAIL_USER') || '').trim(); const gp = (Deno.env.get('GMAIL_APP_PASSWORD') || '').replace(/\s+/g, '');
  if (gu && gp) {
    if (gu.toLowerCase() !== EXPECTED_SENDER) console.error('sender-mismatch: GMAIL_USER is not ' + EXPECTED_SENDER);
    const tr = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: gu, pass: gp }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 15000 });
    let info: any;
    try { info = await tr.sendMail({ from: `NEXORA <${gu}>`, to, subject, html, text, headers: { 'Auto-Submitted': 'auto-generated' } }); }
    catch (e) { console.error('gmail send failed', (e as Error).message); throw new Error('mail-failed'); }
    const acc = (info?.accepted || []).length, rej = (info?.rejected || []).length; // نتيجة SMTP الفعلية من Gmail (بدون عناوين كاملة)
    console.log('mail sent via gmail from', gu, 'to', mask(to), `accepted=${acc} rejected=${rej} smtp="${String(info?.response || '').slice(0, 80)}" id=${String(info?.messageId || '').slice(0, 60)}`);
    if (!acc || rej) { console.error('gmail did not accept recipient', mask(to)); throw new Error('mail-failed'); }
    return;
  }
  const key = Deno.env.get('BREVO_API_KEY'); const from = Deno.env.get('MAIL_FROM');
  if (!key || !from) throw new Error('mail-not-configured');
  const r = await fetch('https://api.brevo.com/v3/smtp/email', { method: 'POST', headers: { 'api-key': key, 'Content-Type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ sender: { name: 'NEXORA', email: from }, to: [{ email: to }], subject, htmlContent: html, textContent: text }) });
  if (!r.ok) { console.error('brevo send failed', r.status); throw new Error('mail-failed'); }
  console.log('mail sent via brevo from', from, 'to', mask(to));
}
const mailHtml = (title: string, code: string) => `<div dir="rtl" style="font-family:Arial,Tahoma,sans-serif;max-width:420px;margin:0 auto;padding:20px;color:#202124;line-height:1.7"><h2 style="margin:0 0 12px;font-size:18px;color:#202124">NEXORA</h2><p style="margin:0 0 12px">${title}</p><p style="font-size:30px;letter-spacing:8px;font-weight:bold;margin:12px 0;color:#202124">${code}</p><p style="margin:12px 0 0;color:#5f6368;font-size:13px">الرمز صالح لمدة 10 دقائق. إذا لم تطلبه فتجاهل هذه الرسالة.</p></div>`;
const mailText = (title: string, code: string) => `NEXORA\n\n${title}\n\n${code}\n\nالرمز صالح لمدة 10 دقائق. إذا لم تطلبه فتجاهل هذه الرسالة.`;
async function tooMany(uid: string) { const since = new Date(Date.now() - 3600e3).toISOString(); const { count } = await admin.from('recovery_codes').select('id', { count: 'exact', head: true }).eq('user_id', uid).gte('created_at', since); return (count ?? 0) >= 5; }
async function issue(uid: string, email: string, purpose: 'verify' | 'reset' | 'login', title: string) {
  const code = newCode();
  const { data: row, error } = await admin.from('recovery_codes').insert({ user_id: uid, purpose, email, code_hash: await hash(code, uid), expires_at: new Date(Date.now() + 10 * 60e3).toISOString() }).select('id').single();
  if (error || !row) throw error || new Error('code-insert-failed');
  try { await sendMail(email, `${code} هو رمز NEXORA الخاص بك`, mailHtml(title, code), mailText(title, code)); } // الكود بالعنوان: يظهر بالإشعار ولا تنطوي الرسائل بمحادثة واحدة
  catch (e) { await admin.from('recovery_codes').delete().eq('id', row.id); throw e; } // فشل الإرسال لا يستهلك حد الطلبات ولا يُبطل الرمز السابق
  await admin.from('recovery_codes').update({ used: true }).eq('user_id', uid).eq('purpose', purpose).eq('used', false).lt('id', row.id); // الرمز الجديد فقط يبقى صالحاً
}
async function consume(uid: string, purpose: 'verify' | 'reset' | 'login', code: string) {
  const { data: row } = await admin.from('recovery_codes').select('*').eq('user_id', uid).eq('purpose', purpose).eq('used', false).gt('expires_at', new Date().toISOString()).order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (!row || row.attempts >= 5) return null;
  if (row.code_hash !== await hash(code, uid)) { await admin.from('recovery_codes').update({ attempts: row.attempts + 1 }).eq('id', row.id); return null; }
  const { data: claimed } = await admin.from('recovery_codes').update({ used: true }).eq('id', row.id).eq('used', false).select('id').maybeSingle();
  if (!claimed) return null; // استُهلك للتو من طلب آخر
  return row;
}
async function authedUser(req: Request) { const t = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, ''); if (!t) return null; const { data } = await admin.auth.getUser(t); return data?.user ?? null; }
const mailErr = (e: Error) => e.message === 'mail-not-configured' ? json({ error: 'خدمة البريد غير مفعّلة بعد. أبلغ المالك.' }, 503) : e.message === 'mail-failed' ? json({ error: 'تعذر إرسال البريد. حاول لاحقاً.' }, 502) : json({ error: 'حدث خطأ غير متوقع. حاول لاحقاً.' }, 500);

async function passwordLogin(usernameOrEmail: string, password: string) {
  const input = usernameOrEmail.trim().toLowerCase();
  if (!input || !password || password.length > 72) return json({ error: 'بيانات الدخول غير صحيحة' }, 400);
  let authEmail = input;
  if (!input.includes('@')) {
    if (!/^[a-z0-9_]{3,20}$/.test(input)) return json({ error: 'بيانات الدخول غير صحيحة' }, 400);
    authEmail = input + '@m17.app';
  } else {
    if (!EMAIL.test(input)) return json({ error: 'بيانات الدخول غير صحيحة' }, 400);
    const { data: linked } = await admin.from('recovery_emails').select('user_id').eq('email', input).eq('verified', true).limit(2);
    if (!linked || linked.length !== 1) return json({ error: 'بيانات الدخول غير صحيحة' }, 400);
    const { data: profile } = await admin.from('profiles').select('username').eq('id', linked[0].user_id).maybeSingle();
    if (!profile?.username) return json({ error: 'بيانات الدخول غير صحيحة' }, 400);
    authEmail = profile.username + '@m17.app';
  }
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY') || Deno.env.get('SUPABASE_PUBLISHABLE_KEY');
  if (!anonKey) return json({ error: 'تعذر تسجيل الدخول حالياً' }, 503);
  const response = await fetch(Deno.env.get('SUPABASE_URL') + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: anonKey, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: authEmail, password }) });
  const authData = await response.json().catch(() => ({}));
  if (!response.ok) return json({ error: 'بيانات الدخول غير صحيحة' }, 400);
  const uid = authData?.user?.id;
  const { data: setting } = await admin.from('nexora_security_settings').select('email_2fa_enabled').eq('user_id', uid).maybeSingle();
  if (!setting?.email_2fa_enabled) return json(authData);
  const { data: recovery } = await admin.from('recovery_emails').select('email,verified').eq('user_id', uid).maybeSingle();
  if (!recovery?.verified || !recovery.email) return json({ error: 'تحقق بخطوتين مفعّل لكن بريد الأمان غير مؤكد. تواصل مع الدعم.' }, 403);
  if (await tooMany(uid)) return json({ error: 'محاولات كثيرة. حاول لاحقاً.' }, 429);
  const { data: challenge, error } = await admin.from('nexora_login_challenges').insert({ user_id: uid, session_data: authData, expires_at: new Date(Date.now() + 10 * 60e3).toISOString() }).select('id').single();
  if (error) throw error;
  try { await issue(uid, recovery.email, 'login', 'رمز تسجيل الدخول إلى حساب NEXORA:'); }
  catch (e) { await admin.from('nexora_login_challenges').delete().eq('id', challenge.id); throw e; }
  return json({ requires_2fa: true, challenge_id: challenge.id, masked_email: recovery.email.replace(/^(.{1,2}).*(@.*)$/, '$1•••$2') });
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  let b: any; try { b = await req.json(); } catch { return json({ error: 'طلب غير صالح' }, 400); }
  const action = String(b.action || '');
  try {
    if (action === 'login_oauth') {
      const accessToken = String(b.access_token || '');
      const sessionData = b.session_data;
      if (!accessToken || !sessionData || sessionData.access_token !== accessToken || !sessionData.user?.id) return json({ error: 'جلسة Google غير صالحة' }, 401);
      const { data: verified, error: tokenError } = await admin.auth.getUser(accessToken);
      if (tokenError || verified?.user?.id !== sessionData.user.id) return json({ error: 'جلسة Google غير صالحة' }, 401);
      const uid = verified.user.id;
      const { data: setting } = await admin.from('nexora_security_settings').select('email_2fa_enabled').eq('user_id', uid).maybeSingle();
      if (!setting?.email_2fa_enabled) return json({ ok: true });
      const { data: recovery } = await admin.from('recovery_emails').select('email,verified').eq('user_id', uid).maybeSingle();
      if (!recovery?.verified || !recovery.email) return json({ error: 'تحقق بخطوتين مفعّل لكن بريد الأمان غير مؤكد. تواصل مع الدعم.' }, 403);
      if (await tooMany(uid)) return json({ error: 'محاولات كثيرة. حاول لاحقاً.' }, 429);
      const { data: challenge, error } = await admin.from('nexora_login_challenges').insert({ user_id: uid, session_data: sessionData, expires_at: new Date(Date.now() + 10 * 60e3).toISOString() }).select('id').single();
      if (error) throw error;
      try { await issue(uid, recovery.email, 'login', 'رمز تسجيل الدخول إلى حساب NEXORA:'); }
      catch (e) { await admin.from('nexora_login_challenges').delete().eq('id', challenge.id); throw e; }
      return json({ requires_2fa: true, challenge_id: challenge.id, masked_email: recovery.email.replace(/^(.{1,2}).*(@.*)$/, '$1•••$2') });
    }
    if (action === 'login_password') return await passwordLogin(String(b.username || ''), String(b.password || ''));
    if (action === 'verify_login') {
      const id = String(b.challenge_id || ''), code = String(b.code || '').trim();
      if (!/^[0-9a-f-]{36}$/i.test(id) || !/^\d{6}$/.test(code)) return json({ error: 'الرمز غير صحيح أو منتهي' }, 400);
      const { data: ch } = await admin.from('nexora_login_challenges').select('*').eq('id', id).gt('expires_at', new Date().toISOString()).maybeSingle();
      if (!ch || ch.attempts >= 5) return json({ error: 'انتهت صلاحية الطلب. سجّل الدخول مجدداً.' }, 400);
      const used = await consume(ch.user_id, 'login', code);
      if (!used) { await admin.from('nexora_login_challenges').update({ attempts: ch.attempts + 1 }).eq('id', id); return json({ error: 'الرمز غير صحيح أو منتهي' }, 400); }
      await admin.from('nexora_login_challenges').delete().eq('id', id);
      return json(ch.session_data);
    }
    if (action === 'twofa_status') {
      const u = await authedUser(req); if (!u) return json({ error: 'سجّل الدخول أولاً' }, 401);
      const [{ data: setting }, { data: recovery }] = await Promise.all([
        admin.from('nexora_security_settings').select('email_2fa_enabled').eq('user_id', u.id).maybeSingle(),
        admin.from('recovery_emails').select('email,verified').eq('user_id', u.id).maybeSingle()
      ]);
      return json({ enabled: !!setting?.email_2fa_enabled, email_verified: !!recovery?.verified, email: recovery?.verified ? recovery.email : null });
    }
    if (action === 'twofa_set') {
      const u = await authedUser(req); if (!u) return json({ error: 'سجّل الدخول أولاً' }, 401);
      const enabled = b.enabled === true;
      if (enabled) {
        const { data: recovery } = await admin.from('recovery_emails').select('email,verified').eq('user_id', u.id).maybeSingle();
        if (!recovery?.verified) return json({ error: 'أضف وأكّد بريد الأمان أولاً من إعدادات البريد الإلكتروني للأمان.' }, 400);
      }
      const { error } = await admin.from('nexora_security_settings').upsert({ user_id: u.id, email_2fa_enabled: enabled, updated_at: new Date().toISOString() });
      if (error) throw error;
      return json({ ok: true, enabled });
    }
    if (action === 'add_email') {
      const u = await authedUser(req); if (!u) return json({ error: 'سجّل الدخول أولاً' }, 401);
      const email = String(b.email || '').trim().toLowerCase();
      if (!EMAIL.test(email)) return json({ error: 'البريد الإلكتروني غير صالح' }, 400);
      if (await tooMany(u.id)) return json({ error: 'محاولات كثيرة، حاول بعد ساعة' }, 429);
      const { data: prev } = await admin.from('recovery_emails').select('*').eq('user_id', u.id).maybeSingle();
      const { error } = await admin.from('recovery_emails').upsert({ user_id: u.id, email, verified: false, created_at: new Date().toISOString() });
      if (error) throw error;
      try { await issue(u.id, email, 'verify', 'رمز تأكيد بريدك الإلكتروني لحماية حسابك:'); }
      catch (e) { if (prev) await admin.from('recovery_emails').upsert(prev); else await admin.from('recovery_emails').delete().eq('user_id', u.id); throw e; } // فشل الإرسال: يرجع البريد السابق كما كان
      return json({ ok: true });
    }
    if (action === 'verify_email') {
      const u = await authedUser(req); if (!u) return json({ error: 'سجّل الدخول أولاً' }, 401);
      const row = await consume(u.id, 'verify', String(b.code || '').trim());
      if (!row) return json({ error: 'الرمز غير صحيح أو منتهي' }, 400);
      await admin.from('recovery_emails').update({ verified: true }).eq('user_id', u.id).eq('email', row.email);
      return json({ ok: true });
    }
    if (action === 'remove_email') {
      const u = await authedUser(req); if (!u) return json({ error: 'سجّل الدخول أولاً' }, 401);
      await admin.from('nexora_security_settings').upsert({ user_id: u.id, email_2fa_enabled: false, updated_at: new Date().toISOString() });
      await admin.from('recovery_emails').delete().eq('user_id', u.id);
      return json({ ok: true });
    }
    if (action === 'forgot') {
      const username = String(b.username || '').trim().toLowerCase(); const generic = json({ ok: true });
      if (!/^[a-z0-9_]{3,20}$/.test(username)) return generic;
      const { data: p } = await admin.from('profiles').select('id').eq('username', username).maybeSingle();
      if (!p) return generic;
      const { data: r } = await admin.from('recovery_emails').select('email,verified').eq('user_id', p.id).maybeSingle();
      if (!r || !r.verified) return json({ ok: true, no_email: true });
      if (await tooMany(p.id)) return json({ error: 'محاولات كثيرة، حاول بعد ساعة' }, 429);
      await issue(p.id, r.email, 'reset', 'رمز استعادة كلمة المرور:'); return generic;
    }
    if (action === 'reset') {
      const username = String(b.username || '').trim().toLowerCase(), password = String(b.password || '');
      if (password.length < 6 || password.length > 72) return json({ error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل' }, 400);
      const { data: p } = await admin.from('profiles').select('id').eq('username', username).maybeSingle();
      if (!p) return json({ error: 'الرمز غير صحيح أو منتهي' }, 400);
      const row = await consume(p.id, 'reset', String(b.code || '').trim());
      if (!row) return json({ error: 'الرمز غير صحيح أو منتهي' }, 400);
      const { error } = await admin.auth.admin.updateUserById(p.id, { password });
      if (error) return json({ error: 'تعذر تغيير كلمة المرور' }, 400);
      return json({ ok: true });
    }
    return json({ error: 'طلب غير معروف' }, 400);
  } catch (e) { console.error('account-recovery error', (e as Error).message); return mailErr(e as Error); }
});

