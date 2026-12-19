// NEXORA PRO — recharge-api (Supabase Edge Function, verify_jwt = false: public site API)
// الموقع بلا تسجيل دخول: الحماية هنا = تحقق صارم من المدخلات + تحديد معدل الطلبات + رمز سري لكل طلب
// + كل تغيير على الرصيد يتم داخل دوال قاعدة البيانات فقط (لا كتابة مباشرة من هنا ولا من المتصفح).
// لا حاجة لأي سر يدوي: SUPABASE_URL و SUPABASE_SERVICE_ROLE_KEY يحقنهما Supabase تلقائياً.
// اختياري: TRONGRID_API_KEY لرفع حدّ طلبات TronGrid.

const USDT_TRC20 = 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t';
const TRON_ADDR = /^T[1-9A-HJ-NP-Za-km-z]{33}$/;

const CORS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'content-type',
  'access-control-max-age': '86400',
};

const ERRORS: Record<string, [number, string]> = {
  USER_NOT_FOUND: [404, 'اسم المستخدم غير موجود'],
  PACKAGE_NOT_AVAILABLE: [400, 'الباقة غير متاحة حالياً'],
  METHOD_DISABLED: [400, 'وسيلة الدفع هذه غير متاحة حالياً'],
  PRICE_MISSING: [400, 'هذه الباقة غير متاحة بوسيلة الدفع المختارة'],
  TOO_MANY_OPEN: [429, 'لهذا الحساب طلبات مفتوحة كثيرة. أكملها أو انتظر انتهاءها'],
  BUSY: [503, 'النظام مشغول، أعد المحاولة بعد لحظات'],
  BAD_REFERENCE: [400, 'رقم العملية غير صالح (4 إلى 64 حرفاً أو رقماً)'],
  REFERENCE_USED: [409, 'رقم العملية هذا مستخدم في طلب آخر'],
  ORDER_NOT_FOUND: [404, 'الطلب غير موجود أو الرمز غير صحيح'],
  ORDER_CLOSED: [409, 'هذا الطلب مغلق ولا يقبل تعديلاً'],
  NOT_MANUAL: [400, 'هذا الطلب لا يحتاج رقم عملية'],
  BAD_TOKEN: [400, 'طلب غير صالح'],
  RATE_LIMIT: [429, 'محاولات كثيرة. انتظر قليلاً ثم أعد المحاولة'],
  BAD_REQUEST: [400, 'بيانات غير صالحة'],
  NOT_FOUND: [404, 'غير موجود'],
  INTERNAL: [500, 'خطأ غير متوقع. حاول لاحقاً'],
};

class ApiError extends Error {
  code: string;
  constructor(code: string) { super(code); this.code = code; }
}

function env(name: string): string {
  // deno-lint-ignore no-explicit-any
  const d = (globalThis as any).Deno;
  return (d?.env?.get?.(name) ?? '') as string;
}

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS, ...extra },
  });
}

function fail(code: string): Response {
  const [status, message] = ERRORS[code] || ERRORS.INTERNAL;
  return json({ ok: false, error: code, message }, status);
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function newToken(): string {
  const b = crypto.getRandomValues(new Uint8Array(24));
  let s = '';
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

// ---- قاعدة البيانات: استدعاء دوال RPC فقط بصلاحية الخدمة ----
async function rpc(name: string, args: Record<string, unknown> = {}): Promise<any> {
  const url = env('SUPABASE_URL');
  const key = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !key) throw new ApiError('INTERNAL');
  const res = await fetch(`${url}/rest/v1/rpc/${name}`, {
    method: 'POST',
    headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* ignore */ }
  if (!res.ok) {
    const msg = String(data?.message || '');
    const known = Object.keys(ERRORS).find((k) => msg === k || msg.includes(k));
    if (known) throw new ApiError(known);
    console.error('rpc error', name, res.status, msg.slice(0, 200));
    throw new ApiError('INTERNAL');
  }
  return data;
}

async function rateOk(bucket: string, limit: number, windowSeconds: number): Promise<boolean> {
  try {
    return (await rpc('recharge_edge_rate_hit', { p_bucket: bucket, p_limit: limit, p_window_seconds: windowSeconds })) === true;
  } catch { return false; }   // عند الشك نرفض (آمن)
}

async function clientId(req: Request): Promise<string> {
  const ip = (req.headers.get('x-forwarded-for') || req.headers.get('cf-connecting-ip') || 'unknown').split(',')[0].trim();
  return (await sha256Hex(ip + '|nexora-recharge')).slice(0, 32);
}

// ---- TRON / USDT TRC20 ----
export type Transfer = { tx: string; from: string; to: string; amount_micro: number; ts_ms: number };

// يحوّل رد TronGrid إلى دفعات USDT صالحة فقط (عقد USDT الرسمي، 6 خانات، نوع Transfer، إلى عنواننا)
export function parseTrc20(body: any, address: string): Transfer[] {
  if (!body || body.success === false || !Array.isArray(body.data)) throw new Error('bad chain response');
  const out: Transfer[] = [];
  for (const it of body.data) {
    if (!it || it.type !== 'Transfer' || it.to !== address) continue;
    if (it.token_info?.address !== USDT_TRC20 || Number(it.token_info?.decimals) !== 6) continue;
    if (typeof it.transaction_id !== 'string' || !/^[0-9a-fA-F]{64}$/.test(it.transaction_id)) continue;
    if (typeof it.value !== 'string' || !/^\d{1,15}$/.test(it.value)) continue;
    const amount = Number(it.value);
    const ts = Number(it.block_timestamp);
    if (!Number.isSafeInteger(amount) || amount <= 0 || !Number.isFinite(ts) || ts <= 0) continue;
    out.push({ tx: it.transaction_id.toLowerCase(), from: String(it.from || ''), to: address, amount_micro: amount, ts_ms: ts });
  }
  return out;
}

async function fetchTransfers(address: string, sinceMs: number): Promise<Transfer[]> {
  if (!TRON_ADDR.test(address)) return [];
  const all: Transfer[] = [];
  let fingerprint = '';
  const apiKey = env('TRONGRID_API_KEY');
  for (let page = 0; page < 5; page++) {
    const u = `https://api.trongrid.io/v1/accounts/${address}/transactions/trc20?only_confirmed=true&only_to=true&limit=200` +
      `&order_by=block_timestamp,asc&min_timestamp=${Math.max(0, Math.floor(sinceMs))}&contract_address=${USDT_TRC20}` +
      (fingerprint ? `&fingerprint=${encodeURIComponent(fingerprint)}` : '');
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), 9000);
    let res: Response;
    try {
      res = await fetch(u, { headers: { accept: 'application/json', ...(apiKey ? { 'TRON-PRO-API-KEY': apiKey } : {}) }, signal: ctl.signal });
    } finally { clearTimeout(t); }
    if (!res.ok) throw new Error('chain http ' + res.status);
    const body = await res.json();
    all.push(...parseTrc20(body, address));
    const next = body?.meta?.fingerprint;
    if (!next || !Array.isArray(body.data) || body.data.length < 200) break;
    fingerprint = String(next);
  }
  return all;
}

async function scan(): Promise<{ ok: boolean; open: number; new?: number; matched?: number; error?: string }> {
  await rpc('recharge_edge_expire');
  const st = await rpc('recharge_edge_scan_state');
  const open = Number(st?.open || 0);
  if (!open) return { ok: true, open: 0 };
  try {
    const transfers: Transfer[] = [];
    for (const a of (st.addresses || []) as string[]) transfers.push(...await fetchTransfers(a, Number(st.since_ms || 0)));
    const r = await rpc('recharge_edge_apply_transfers', { p_transfers: transfers });
    return { ok: true, open, new: r?.new ?? 0, matched: r?.matched ?? 0 };
  } catch (e) {
    console.error('scan failed', String((e as Error)?.message || e).slice(0, 200));
    return { ok: false, open, error: 'chain_unavailable' };   // لا يُضاف رصيد عند أي فشل
  }
}

// ---- مدخلات ----
async function readBody(req: Request): Promise<Record<string, unknown>> {
  if (req.method !== 'POST') return {};
  const text = await req.text();
  if (text.length > 4096) throw new ApiError('BAD_REQUEST');
  try {
    const v = text ? JSON.parse(text) : {};
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw 0;
    return v as Record<string, unknown>;
  } catch { throw new ApiError('BAD_REQUEST'); }
}
const str = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

export async function handle(req: Request): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  try {
    const url = new URL(req.url);
    const route = url.pathname.split('/').filter(Boolean).pop() || '';
    const cid = await clientId(req);
    const body = await readBody(req);

    switch (route) {
      case 'config': {
        if (!(await rateOk('config:' + cid, 60, 60))) return fail('RATE_LIMIT');
        const cfg = await rpc('recharge_edge_config');
        return json({ ok: true, ...cfg }, 200, { 'cache-control': 'public, max-age=20' });
      }
      case 'lookup': {
        if (!(await rateOk('lookup:' + cid, 20, 60))) return fail('RATE_LIMIT');
        const r = await rpc('recharge_edge_lookup', { p_username: str(body.username, 40) });
        return json({ ok: true, ...r });
      }
      case 'order': {
        if (!(await rateOk('order:' + cid, 8, 600))) return fail('RATE_LIMIT');
        const token = newToken();
        const r = await rpc('recharge_edge_create_order', {
          p_username: str(body.username, 40), p_package_code: str(body.package, 60),
          p_method: str(body.method, 20), p_channel: str(body.channel, 40),
          p_token_hash: await sha256Hex(token), p_ip_hash: cid,
        });
        return json({ ok: true, token, order: r });
      }
      case 'status': {
        if (!(await rateOk('status:' + cid, 90, 60))) return fail('RATE_LIMIT');
        const r = await rpc('recharge_edge_order_status', { p_order_no: str(body.order_no, 30), p_token_hash: await sha256Hex(str(body.token, 80)) });
        if (!r?.found) return fail('ORDER_NOT_FOUND');
        return json({ ok: true, order: r });
      }
      case 'reference': {
        if (!(await rateOk('ref:' + cid, 10, 600))) return fail('RATE_LIMIT');
        const r = await rpc('recharge_edge_submit_reference', {
          p_order_no: str(body.order_no, 30), p_token_hash: await sha256Hex(str(body.token, 80)),
          p_reference: str(body.reference, 80), p_note: str(body.note, 300),
        });
        return json({ ok: true, ...r });
      }
      case 'check': {
        if (!(await rateOk('check:' + cid, 40, 60))) return fail('RATE_LIMIT');
        const order_no = str(body.order_no, 30);
        const th = await sha256Hex(str(body.token, 80));
        let r = await rpc('recharge_edge_order_status', { p_order_no: order_no, p_token_hash: th });
        if (!r?.found) return fail('ORDER_NOT_FOUND');
        let scanned: unknown = null;
        if (r.method === 'usdt_trc20' && r.status === 'awaiting_payment' && (await rateOk('scan:global', 1, 8))) {
          scanned = await scan();
          r = await rpc('recharge_edge_order_status', { p_order_no: order_no, p_token_hash: th });
        }
        return json({ ok: true, order: r, scan: scanned });
      }
      case 'scan': {   // يستدعيه المجدول كل دقيقة؛ آمن ومتكرر بلا أثر (يُخنق ذاتياً)
        if (!(await rateOk('scan:cron', 1, 20))) return json({ ok: true, skipped: true });
        return json(await scan());
      }
      default:
        return fail('NOT_FOUND');
    }
  } catch (e) {
    if (e instanceof ApiError) return fail(e.code);
    console.error('unhandled', String((e as Error)?.message || e).slice(0, 200));
    return fail('INTERNAL');
  }
}

// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno;
if (D && typeof D.serve === 'function') D.serve(handle);
