import { createClient } from 'npm:@supabase/supabase-js@2';

const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return Response.json({ ok: false, error: 'method_not_allowed' }, { status: 405 });
  }

  try {
    const body = await req.json();
    const callId = typeof body?.call_id === 'string' ? body.call_id : '';
    const token = typeof body?.reject_token === 'string' ? body.reject_token : '';

    if (!/^[0-9a-f-]{36}$/i.test(callId) || !/^[0-9a-f]{64}$/i.test(token)) {
      return Response.json({ ok: false, error: 'invalid_request' }, { status: 400 });
    }

    const { data, error } = await admin.rpc('consume_call_reject_token', {
      p_call_id: callId,
      p_token: token,
    });
    if (error) {
      console.error('consume_call_reject_token failed:', error.message);
      return Response.json({ ok: false, error: 'server_error' }, { status: 500 });
    }
    if (data !== true) {
      return Response.json({ ok: false, error: 'invalid_or_expired_call_token' }, { status: 409 });
    }
    return Response.json({ ok: true });
  } catch {
    return Response.json({ ok: false, error: 'invalid_request' }, { status: 400 });
  }
});