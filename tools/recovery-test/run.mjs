// اختبار دالة account-recovery بدون شبكة: يستبدل supabase-js وnodemailer بنسخ وهمية في الذاكرة.
// التشغيل (يحتاج esbuild): node tools/recovery-test/run.mjs   —   لا يرسل أي بريد حقيقي ولا يلمس قاعدة البيانات.
import { build } from 'esbuild';
import fs from 'node:fs';
await build({ entryPoints: [process.env.ENTRY || new URL('../../supabase/functions/account-recovery/index.ts', import.meta.url).pathname], bundle: true, format: 'esm', platform: 'node', outfile: new URL('./bundle.mjs', import.meta.url).pathname, alias: { 'npm:@supabase/supabase-js@2': new URL('./stubs.mjs', import.meta.url).pathname, 'npm:nodemailer@6.9.14': new URL('./stubs.mjs', import.meta.url).pathname }, logLevel: 'error' });
let handler; const env = { SUPABASE_URL: 'http://x', SUPABASE_SERVICE_ROLE_KEY: 'srk', GMAIL_USER: 'nexorapro.verify@gmail.com', GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop' };
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
const logs = []; const ce = console.error, cl = console.log; console.error = (...a) => logs.push('E ' + a.join(' ')); console.log = (...a) => logs.push('L ' + a.join(' '));
await import('./bundle.mjs');
const { DB, MAIL } = await import('./stubs.mjs');
let fails = 0; const ok = (n, c, d = '') => { cl((c ? 'PASS ' : 'FAIL ') + n + (d ? '  [' + d + ']' : '')); if (!c) fails++; };
const call = async (b, hdr = {}) => { const r = await handler(new Request('http://x/', { method: 'POST', headers: { 'Content-Type': 'application/json', ...hdr }, body: JSON.stringify(b) })); return { s: r.status, j: await r.json() }; };
const lastCode = () => { const m = MAIL.sent.at(-1); return m?.html.match(/letter-spacing:8px[^>]*>(\d{6})</)?.[1]; };
const U = 'u-1111', EM = 'owner@example.com';
DB.tables.profiles = [{ id: U, username: 'tester' }, { id: 'u-2222', username: 'noemail' }];
DB.tables.recovery_emails = [{ user_id: U, email: EM, verified: true }];
DB.authUsers['TOK'] = { id: U };

// -- forgot -> mail goes to the VERIFIED RECOVERY email, from the expected sender
let r = await call({ action: 'forgot', username: 'tester' });
ok('forgot returns generic ok', r.s === 200 && r.j.ok === true);
ok('exactly 1 mail sent', MAIL.sent.length === 1);
ok('mail recipient = verified recovery email (not the sender)', MAIL.sent[0].to === EM && MAIL.sent[0].to !== 'nexorapro.verify@gmail.com');
ok('mail sent from nexorapro.verify@gmail.com via smtp.gmail.com:465 SSL', MAIL.sent[0].from.includes('<nexorapro.verify@gmail.com>') && MAIL.sent[0].opts.host === 'smtp.gmail.com' && MAIL.sent[0].opts.port === 465 && MAIL.sent[0].opts.secure === true);
ok('app password spaces stripped', MAIL.sent[0].opts.auth.pass === 'abcdefghijklmnop');
const c1 = lastCode(); ok('code is 6 digits', /^\d{6}$/.test(c1), c1);
const row = DB.tables.recovery_codes[0];
ok('code stored hashed (not plaintext)', row.code_hash && !row.code_hash.includes(c1) && row.code_hash.length === 64);
ok('subject carries the code & plain-text alternative exists', MAIL.sent[0].subject.includes(c1) && MAIL.sent[0].text.includes(c1) && MAIL.sent[0].text.includes('10 دقائق'));
ok('TTL is exactly 10 minutes & matches the email text', Math.abs(new Date(row.expires_at) - new Date(row.created_at) - 600000) < 2000 && MAIL.sent[0].html.includes('10 دقائق'));
ok('log shows sender and MASKED recipient', logs.some((l) => l.includes('from nexorapro.verify@gmail.com') && l.includes('ow•••@example.com')) && !logs.some((l) => l.includes(EM)));
// -- unknown / invalid / no-email accounts
r = await call({ action: 'forgot', username: 'ghost' }); ok('unknown user: generic ok, no mail', r.s === 200 && MAIL.sent.length === 1);
r = await call({ action: 'forgot', username: 'noemail' }); ok('user without verified email: no mail', MAIL.sent.length === 1 && r.j.no_email === true);
r = await call({ action: 'forgot', username: 'BAD NAME!' }); ok('invalid username: generic ok, no mail', r.s === 200 && MAIL.sent.length === 1);
// -- reset: wrong code, then right code
r = await call({ action: 'reset', username: 'tester', code: '000000', password: 'newpass1' });
ok('wrong code rejected (400) and counted', r.s === 400 && DB.tables.recovery_codes[0].attempts === 1 && DB.passwordUpdates.length === 0);
r = await call({ action: 'reset', username: 'tester', code: c1, password: 'newpass1' });
ok('right code resets password', r.s === 200 && DB.passwordUpdates.length === 1 && DB.passwordUpdates[0].id === U);
r = await call({ action: 'reset', username: 'tester', code: c1, password: 'newpass2' });
ok('same code cannot be reused', r.s === 400 && DB.passwordUpdates.length === 1);
// -- attempts lock: 5 wrong guesses lock even the right code
await call({ action: 'forgot', username: 'tester' }); const c2 = lastCode();
for (let i = 0; i < 5; i++) await call({ action: 'reset', username: 'tester', code: '111111' === c2 ? '222222' : '111111', password: 'x123456' });
r = await call({ action: 'reset', username: 'tester', code: c2, password: 'newpass3' });
ok('after 5 wrong guesses the right code is locked out', r.s === 400 && DB.passwordUpdates.length === 1);
// -- expiry
DB.tables.recovery_codes.length = 0; DB.tables.recovery_codes.push({ id: 99, user_id: U, purpose: 'reset', email: EM, code_hash: 'x', attempts: 0, used: false, created_at: new Date(Date.now() - 700e3).toISOString(), expires_at: new Date(Date.now() - 100e3).toISOString() });
r = await call({ action: 'reset', username: 'tester', code: '123456', password: 'newpass4' }); ok('expired code rejected', r.s === 400 && DB.passwordUpdates.length === 1);
// -- new code invalidates the previous one
DB.tables.recovery_codes.length = 0; MAIL.sent.length = 0;
await call({ action: 'forgot', username: 'tester' }); const a = lastCode(); await call({ action: 'forgot', username: 'tester' }); const b = lastCode();
r = await call({ action: 'reset', username: 'tester', code: a, password: 'newpass5' });
ok('older code invalid after a newer one is issued', (a === b) || r.s === 400, a === b ? 'same random value (1e-6 chance)' : '');
r = await call({ action: 'reset', username: 'tester', code: b, password: 'newpass5' }); ok('newest code works', r.s === 200);
// -- rate limit: 5 codes/hour per account, then 429 (protection intact)
DB.tables.recovery_codes.length = 0; MAIL.sent.length = 0;
for (let i = 0; i < 5; i++) await call({ action: 'forgot', username: 'tester' });
r = await call({ action: 'forgot', username: 'tester' });
ok('6th request in an hour -> 429', r.s === 429 && MAIL.sent.length === 5, 'sent=' + MAIL.sent.length);
// -- mail provider failure: 502, no quota burned, previous valid code NOT killed
DB.tables.recovery_codes.length = 0; MAIL.sent.length = 0; MAIL.failNext = 0;
await call({ action: 'forgot', username: 'tester' }); const good = lastCode(); const before = DB.tables.recovery_codes.length;
MAIL.failNext = 3;
for (let i = 0; i < 3; i++) { r = await call({ action: 'forgot', username: 'tester' }); ok('provider failure #' + (i + 1) + ' -> 502', r.s === 502); }
ok('failed sends leave no code rows (quota not burned)', DB.tables.recovery_codes.length === before, DB.tables.recovery_codes.length + ' vs ' + before);
r = await call({ action: 'reset', username: 'tester', code: good, password: 'newpass6' }); ok('earlier valid code still works after failed resends', r.s === 200);
r = await call({ action: 'forgot', username: 'tester' }); ok('sending works again right after failures', r.s === 200);
// -- DB error is NOT reported as a mail failure
DB.fail = { 'recovery_codes:insert': 'violates check constraint "recovery_codes_purpose_check"' };
DB.tables.recovery_codes.length = 0; r = await call({ action: 'forgot', username: 'tester' });
ok('internal DB error -> 500 (not 502)', r.s === 500 && !r.j.error.includes('البريد')); DB.fail = null;
// -- add_email / verify_email flow (authenticated)
DB.tables.recovery_codes.length = 0; MAIL.sent.length = 0;
r = await call({ action: 'add_email', email: 'New@Example.com' }, { authorization: 'Bearer TOK' });
ok('add_email sends the code to the NEW address', r.s === 200 && MAIL.sent.at(-1).to === 'new@example.com');
r = await call({ action: 'verify_email', code: lastCode() }, { authorization: 'Bearer TOK' });
ok('verify_email marks it verified', r.s === 200 && DB.tables.recovery_emails.find((e) => e.user_id === U).verified === true);
r = await call({ action: 'add_email', email: 'x@y.z' }); ok('add_email without login -> 401', r.s === 401);

// -- add_email while the provider is down must NOT leave the user with an unverified/changed recovery email
DB.tables.recovery_codes.length = 0; MAIL.sent.length = 0;
DB.tables.recovery_emails.find((e) => e.user_id === U).email = EM; DB.tables.recovery_emails.find((e) => e.user_id === U).verified = true;
MAIL.failNext = 1; r = await call({ action: 'add_email', email: 'other@example.com' }, { authorization: 'Bearer TOK' });
const re = DB.tables.recovery_emails.find((e) => e.user_id === U);
ok('add_email + provider failure -> 502 and previous verified email restored', r.s === 502 && re.email === EM && re.verified === true, JSON.stringify(re));
// -- Gmail accepts the connection but rejects the recipient: must be a real failure (502), logged with the SMTP result, no code row left
DB.tables.recovery_codes.length = 0; MAIL.sent.length = 0; logs.length = 0;
MAIL.rejectNext = 1; r = await call({ action: 'forgot', username: 'tester' });
ok('recipient rejected by Gmail -> 502 and no code row kept', r.s === 502 && DB.tables.recovery_codes.length === 0, 'status=' + r.s);
ok('rejection logged without the full address', logs.some((l) => l.includes('did not accept') && l.includes('ow•••@example.com') && !l.includes(EM)));
// -- accepted send logs the SMTP result (accepted/rejected/response/id) and never the full address or the code
logs.length = 0; r = await call({ action: 'forgot', username: 'tester' }); const sentCode = lastCode();
const okLine = logs.find((l) => l.includes('mail sent via gmail'));
ok('success log has accepted=1 rejected=0 smtp + id', !!okLine && okLine.includes('accepted=1 rejected=0') && okLine.includes('smtp="250') && okLine.includes('id=<'), okLine);
ok('success log leaks neither the full recipient nor the code', !!okLine && !okLine.includes(EM) && !okLine.includes(sentCode));
// -- misc
r = await handler(new Request('http://x/', { method: 'GET' })); ok('GET -> 405', r.status === 405);
r = await call({ action: 'nope' }); ok('unknown action -> 400', r.s === 400);
cl(fails ? 'FAILED ' + fails : 'ALL PASSED'); process.exit(fails ? 1 : 0);
