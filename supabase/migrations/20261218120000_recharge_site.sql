-- NEXORA PRO — موقع شحن الماس
-- إضافي فقط: لا يعدّل wallets ولا wallet_ledger ولا سلوك التطبيق الحالي.
-- الرصيد الفعلي يبقى في public.wallets والحركات في public.wallet_ledger.
-- كل إضافة رصيد تمر عبر دالة واحدة (nexora_private.recharge_credit_order) داخل قفل الصف،
-- ومحمية بـ: حالة الطلب + credited_at + فهرس فريد على wallet_ledger(reference_id).

-- 1) أسعار الباقات للموقع (أعمدة جديدة؛ is_active الخاص بالتطبيق لا يُمس)
alter table public.diamond_packages
  add column if not exists price_usd_minor bigint check (price_usd_minor is null or price_usd_minor > 0),
  add column if not exists price_syp bigint check (price_syp is null or price_syp > 0),
  add column if not exists site_enabled boolean not null default false;

-- 2) الجداول
create table if not exists public.recharge_settings (
  key text primary key,
  value jsonb not null,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);
insert into public.recharge_settings(key, value) values
  ('usdt_trc20', jsonb_build_object('enabled', false, 'address', '')),
  ('manual_wallets', '[]'::jsonb),
  ('order_expiry_minutes', '60'::jsonb),
  ('manual_expiry_minutes', '1440'::jsonb)
on conflict (key) do nothing;

create table if not exists public.recharge_orders (
  id uuid primary key default gen_random_uuid(),
  order_no text not null unique,
  user_id uuid references public.profiles(id) on delete set null,
  username text not null,
  package_code text not null,
  package_title text not null,
  diamonds bigint not null check (diamonds > 0),
  bonus_diamonds bigint not null default 0 check (bonus_diamonds >= 0),
  method text not null check (method in ('usdt_trc20', 'manual', 'owner_free')),
  currency text not null check (currency in ('USD', 'SYP')),
  amount_minor bigint not null check (amount_minor >= 0),
  pay_amount_micro bigint check (pay_amount_micro is null or pay_amount_micro > 0),
  pay_address text,
  pay_channel text,
  reference text,
  customer_note text,
  status text not null default 'awaiting_payment'
    check (status in ('awaiting_payment', 'awaiting_review', 'paid', 'expired', 'rejected', 'cancelled')),
  token_hash text not null,
  admin_note text,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  credited_at timestamptz,
  credited_diamonds bigint,
  ip_hash text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  paid_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint recharge_orders_amount_chk check (
    (method = 'owner_free' and amount_minor = 0) or (method <> 'owner_free' and amount_minor > 0)),
  constraint recharge_orders_usdt_chk check (
    method <> 'usdt_trc20' or (pay_amount_micro is not null and pay_address is not null and currency = 'USD')),
  constraint recharge_orders_credit_chk check ((credited_at is null) = (credited_diamonds is null)),
  constraint recharge_orders_paid_chk check (status <> 'paid' or credited_at is not null)
);
create index if not exists recharge_orders_user_idx on public.recharge_orders(user_id, created_at desc);
create index if not exists recharge_orders_status_idx on public.recharge_orders(status, created_at desc);
-- مبلغ USDT الفريد لكل طلب مفتوح (يمنع تطابق طلبين على نفس المبلغ والعنوان)
create unique index if not exists recharge_orders_usdt_open_uk
  on public.recharge_orders(pay_address, pay_amount_micro)
  where method = 'usdt_trc20' and status = 'awaiting_payment';
-- نفس رقم العملية/الهاش لا يُستعمل لأكثر من طلب فعّال
create unique index if not exists recharge_orders_ref_uk
  on public.recharge_orders(method, lower(reference))
  where reference is not null and status in ('awaiting_review', 'paid');

create table if not exists public.recharge_chain_transfers (
  tx_hash text primary key,
  network text not null default 'tron-trc20-usdt',
  from_addr text,
  to_addr text not null,
  amount_micro bigint not null check (amount_micro > 0),
  block_time timestamptz not null,
  status text not null default 'unmatched' check (status in ('matched', 'unmatched', 'assigned', 'ignored')),
  order_id uuid references public.recharge_orders(id) on delete set null,
  note text,
  seen_at timestamptz not null default now()
);
create index if not exists recharge_transfers_status_idx on public.recharge_chain_transfers(status, seen_at desc);

create table if not exists public.recharge_events (
  id bigint generated always as identity primary key,
  order_id uuid references public.recharge_orders(id) on delete cascade,
  actor uuid,
  action text not null,
  detail jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists recharge_events_order_idx on public.recharge_events(order_id, created_at);

create table if not exists public.recharge_rate_limits (
  bucket text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (bucket, window_start)
);

-- لا وصول مباشر من المتصفح لأي جدول من جداول الشحن: كل شيء عبر الدوال أدناه فقط
alter table public.recharge_settings enable row level security;
alter table public.recharge_orders enable row level security;
alter table public.recharge_chain_transfers enable row level security;
alter table public.recharge_events enable row level security;
alter table public.recharge_rate_limits enable row level security;
revoke all on table public.recharge_settings, public.recharge_orders, public.recharge_chain_transfers,
  public.recharge_events, public.recharge_rate_limits from anon, authenticated;

-- حاجز ثانٍ على مستوى سجل الرصيد: مرجع واحد = قيد شحن واحد
create unique index if not exists wallet_ledger_recharge_ref_uk
  on public.wallet_ledger(reference_id)
  where entry_type in ('topup', 'admin_adjustment') and reference_id is not null;

-- 3) حماية أسعار الباقات: تعديل الكمية/السعر/تفعيل الموقع للمالك فقط (حتى لا يعدّلها مدير عبر REST مباشرة)
create or replace function nexora_private.recharge_guard_packages()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then return new; end if;            -- لوحة Supabase / الخدمة
  if coalesce(public.my_role(), '') = 'OWNER' then return new; end if;
  if tg_op = 'INSERT' then
    if new.site_enabled or new.price_usd_minor is not null or new.price_syp is not null then
      raise exception 'تعديل أسعار موقع الشحن للمالك فقط' using errcode = '42501';
    end if;
    return new;
  end if;
  if new.site_enabled is distinct from old.site_enabled
     or new.price_usd_minor is distinct from old.price_usd_minor
     or new.price_syp is distinct from old.price_syp
     or (new.site_enabled and (new.diamonds is distinct from old.diamonds
                               or new.bonus_diamonds is distinct from old.bonus_diamonds)) then
    raise exception 'تعديل أسعار موقع الشحن للمالك فقط' using errcode = '42501';
  end if;
  return new;
end $$;
drop trigger if exists recharge_guard_packages on public.diamond_packages;
create trigger recharge_guard_packages before insert or update on public.diamond_packages
  for each row execute function nexora_private.recharge_guard_packages();

-- 4) دوال مساعدة
create or replace function nexora_private.recharge_require_wallet_admin()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not public.has_perm('wallets.manage') then
    raise exception 'غير مصرح' using errcode = '42501';
  end if;
end $$;

create or replace function nexora_private.recharge_require_owner()
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(public.my_role(), '') <> 'OWNER' then
    raise exception 'هذه العملية للمالك فقط' using errcode = '42501';
  end if;
end $$;

create or replace function nexora_private.recharge_log(p_order uuid, p_actor uuid, p_action text, p_detail jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into public.recharge_events(order_id, actor, action, detail)
  values (p_order, p_actor, p_action, coalesce(p_detail, '{}'::jsonb));
end $$;

create or replace function nexora_private.recharge_rate_hit(p_bucket text, p_limit int, p_window_seconds int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  ws timestamptz := to_timestamp(floor(extract(epoch from now()) / greatest(p_window_seconds, 1)) * greatest(p_window_seconds, 1));
  h int;
begin
  insert into public.recharge_rate_limits(bucket, window_start, hits) values (left(coalesce(p_bucket, ''), 120), ws, 1)
  on conflict (bucket, window_start) do update set hits = public.recharge_rate_limits.hits + 1
  returning hits into h;
  return h <= p_limit;
end $$;

-- 5) الدالة الوحيدة التي تضيف الرصيد
create or replace function nexora_private.recharge_credit_order(p_order_id uuid, p_reference text, p_actor uuid, p_via text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  o public.recharge_orders%rowtype;
  total bigint;
begin
  select * into o from public.recharge_orders where id = p_order_id for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.credited_at is not null then
    return jsonb_build_object('ok', true, 'already', true, 'order_no', o.order_no, 'credited', o.credited_diamonds);
  end if;
  if o.status not in ('awaiting_payment', 'awaiting_review') then raise exception 'ORDER_NOT_PAYABLE'; end if;
  if o.user_id is null or not exists (select 1 from public.profiles where id = o.user_id) then raise exception 'USER_MISSING'; end if;
  total := o.diamonds + o.bonus_diamonds;

  insert into public.wallets(user_id) values (o.user_id) on conflict (user_id) do nothing;
  perform 1 from public.wallets where user_id = o.user_id for update;
  update public.wallets set diamonds = diamonds + total, updated_at = now() where user_id = o.user_id;
  insert into public.wallet_ledger(user_id, entry_type, direction, diamonds, reference_id, description)
  values (o.user_id,
          case when o.method = 'owner_free' then 'admin_adjustment' else 'topup' end,
          'credit', total, o.id,
          case when o.method = 'owner_free' then 'شحن مجاني للمالك — طلب ' else 'شحن عبر موقع NEXORA PRO — طلب ' end || o.order_no);
  update public.recharge_orders
     set status = 'paid', credited_at = now(), credited_diamonds = total, paid_at = now(),
         reference = coalesce(nullif(p_reference, ''), reference), updated_at = now()
   where id = o.id;
  perform nexora_private.recharge_log(o.id, p_actor, 'credited',
    jsonb_build_object('diamonds', total, 'via', p_via, 'reference', p_reference));
  return jsonb_build_object('ok', true, 'already', false, 'order_no', o.order_no, 'credited', total);
end $$;

-- 6) دوال الموقع العام (تُستدعى من Edge Function بصلاحية الخدمة فقط)
create or replace function nexora_private.recharge_lookup(p_username text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p record; u text := lower(trim(coalesce(p_username, '')));
begin
  if u !~ '^[a-z0-9_]{3,20}$' then return jsonb_build_object('found', false); end if;
  select username, display_name, avatar_url, is_verified into p
    from public.profiles where username = u and not is_disabled;
  if not found then return jsonb_build_object('found', false); end if;
  return jsonb_build_object('found', true, 'username', p.username,
    'display_name', coalesce(nullif(p.display_name, ''), p.username),
    'avatar_url', nullif(p.avatar_url, ''), 'is_verified', coalesce(p.is_verified, false));
end $$;

create or replace function nexora_private.recharge_config()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare usdt jsonb; wallets jsonb; pk jsonb; exp1 int; exp2 int;
begin
  select value into usdt from public.recharge_settings where key = 'usdt_trc20';
  select value into wallets from public.recharge_settings where key = 'manual_wallets';
  select coalesce((value #>> '{}')::int, 60) into exp1 from public.recharge_settings where key = 'order_expiry_minutes';
  select coalesce((value #>> '{}')::int, 1440) into exp2 from public.recharge_settings where key = 'manual_expiry_minutes';
  select coalesce(jsonb_agg(jsonb_build_object('code', code, 'title', title, 'diamonds', diamonds,
           'bonus', bonus_diamonds, 'price_usd_minor', price_usd_minor, 'price_syp', price_syp)
           order by sort_order, diamonds), '[]'::jsonb) into pk
    from public.diamond_packages where site_enabled and (price_usd_minor is not null or price_syp is not null);
  return jsonb_build_object(
    'packages', pk,
    'usdt', jsonb_build_object('enabled',
        coalesce((usdt ->> 'enabled')::boolean, false) and coalesce(usdt ->> 'address', '') ~ '^T[1-9A-HJ-NP-Za-km-z]{33}$'),
    'wallets', coalesce((select jsonb_agg(jsonb_build_object('id', e ->> 'id', 'label', e ->> 'label',
                 'currency', e ->> 'currency', 'note', coalesce(e ->> 'note', '')))
               from jsonb_array_elements(coalesce(wallets, '[]'::jsonb)) e
               where coalesce((e ->> 'enabled')::boolean, false)), '[]'::jsonb),
    'usdt_expiry_minutes', greatest(10, least(coalesce(exp1, 60), 1440)),
    'manual_expiry_minutes', greatest(30, least(coalesce(exp2, 1440), 10080)));
end $$;

create or replace function nexora_private.recharge_create_order(
  p_username text, p_package_code text, p_method text, p_channel text, p_token_hash text, p_ip_hash text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u public.profiles%rowtype; pk public.diamond_packages%rowtype; s jsonb; w jsonb;
  v_exp int; v_currency text; v_amount bigint; v_addr text; v_channel text; v_micro bigint;
  v_base bigint; o_id uuid; v_no text; i int; v_open int; v_expires timestamptz;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then raise exception 'BAD_TOKEN'; end if;
  select * into u from public.profiles where username = lower(trim(coalesce(p_username, ''))) and not is_disabled;
  if not found then raise exception 'USER_NOT_FOUND'; end if;
  select * into pk from public.diamond_packages where code = p_package_code and site_enabled;
  if not found then raise exception 'PACKAGE_NOT_AVAILABLE'; end if;
  select count(*) into v_open from public.recharge_orders
   where user_id = u.id and status = 'awaiting_payment' and expires_at > now();
  if v_open >= 5 then raise exception 'TOO_MANY_OPEN'; end if;

  if p_method = 'usdt_trc20' then
    select value into s from public.recharge_settings where key = 'usdt_trc20';
    v_addr := s ->> 'address';
    if not coalesce((s ->> 'enabled')::boolean, false) or v_addr is null
       or v_addr !~ '^T[1-9A-HJ-NP-Za-km-z]{33}$' then raise exception 'METHOD_DISABLED'; end if;
    if pk.price_usd_minor is null then raise exception 'PRICE_MISSING'; end if;
    select coalesce((value #>> '{}')::int, 60) into v_exp from public.recharge_settings where key = 'order_expiry_minutes';
    v_exp := greatest(10, least(coalesce(v_exp, 60), 1440));
    v_currency := 'USD'; v_amount := pk.price_usd_minor; v_base := pk.price_usd_minor * 10000; v_channel := 'USDT (TRC20)';
  elsif p_method = 'manual' then
    select value into s from public.recharge_settings where key = 'manual_wallets';
    select e into w from jsonb_array_elements(coalesce(s, '[]'::jsonb)) e
     where e ->> 'id' = p_channel and coalesce((e ->> 'enabled')::boolean, false) limit 1;
    if w is null then raise exception 'METHOD_DISABLED'; end if;
    v_currency := w ->> 'currency';
    v_amount := case v_currency when 'USD' then pk.price_usd_minor when 'SYP' then pk.price_syp end;
    if v_amount is null then raise exception 'PRICE_MISSING'; end if;
    v_addr := w ->> 'number'; v_channel := w ->> 'label';
    select coalesce((value #>> '{}')::int, 1440) into v_exp from public.recharge_settings where key = 'manual_expiry_minutes';
    v_exp := greatest(30, least(coalesce(v_exp, 1440), 10080));
  else
    raise exception 'METHOD_DISABLED';
  end if;

  v_expires := now() + make_interval(mins => v_exp);
  for i in 1..40 loop
    v_no := 'NX-' || to_char(now() at time zone 'utc', 'YYMMDD') || '-' ||
            upper(substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 6));
    v_micro := case when p_method = 'usdt_trc20' then v_base + 1 + floor(random() * 9999)::bigint else null end;
    begin
      insert into public.recharge_orders(order_no, user_id, username, package_code, package_title, diamonds,
        bonus_diamonds, method, currency, amount_minor, pay_amount_micro, pay_address, pay_channel, status,
        token_hash, ip_hash, expires_at)
      values (v_no, u.id, u.username, pk.code, pk.title, pk.diamonds, pk.bonus_diamonds, p_method, v_currency,
        v_amount, v_micro, v_addr, v_channel, 'awaiting_payment', p_token_hash, p_ip_hash, v_expires)
      returning id into o_id;
      exit;
    exception when unique_violation then
      o_id := null;
    end;
  end loop;
  if o_id is null then raise exception 'BUSY'; end if;
  perform nexora_private.recharge_log(o_id, null, 'created', jsonb_build_object('method', p_method));
  return jsonb_build_object('ok', true, 'order_no', v_no, 'status', 'awaiting_payment', 'method', p_method,
    'currency', v_currency, 'amount_minor', v_amount, 'pay_amount_micro', v_micro, 'pay_address', v_addr,
    'pay_channel', v_channel, 'expires_at', v_expires, 'package_title', pk.title, 'diamonds', pk.diamonds,
    'bonus', pk.bonus_diamonds, 'username', u.username,
    'display_name', coalesce(nullif(u.display_name, ''), u.username));
end $$;

create or replace function nexora_private.recharge_order_status(p_order_no text, p_token_hash text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.recharge_orders%rowtype; ev jsonb;
begin
  select * into o from public.recharge_orders
   where order_no = upper(trim(coalesce(p_order_no, ''))) and token_hash = coalesce(p_token_hash, '');
  if not found then return jsonb_build_object('found', false); end if;
  select coalesce(jsonb_agg(jsonb_build_object('action', action, 'at', created_at) order by created_at, id), '[]'::jsonb)
    into ev from public.recharge_events where order_id = o.id;
  return jsonb_build_object('found', true, 'order_no', o.order_no, 'status', o.status, 'method', o.method,
    'currency', o.currency, 'amount_minor', o.amount_minor, 'pay_amount_micro', o.pay_amount_micro,
    'pay_address', o.pay_address, 'pay_channel', o.pay_channel, 'reference', o.reference,
    'package_title', o.package_title, 'diamonds', o.diamonds, 'bonus', o.bonus_diamonds,
    'credited', o.credited_diamonds, 'username', o.username, 'created_at', o.created_at,
    'expires_at', o.expires_at, 'paid_at', o.paid_at, 'admin_note', o.admin_note, 'events', ev);
end $$;

create or replace function nexora_private.recharge_submit_reference(p_order_no text, p_token_hash text, p_reference text, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.recharge_orders%rowtype; r text := trim(coalesce(p_reference, ''));
begin
  if r !~ '^[A-Za-z0-9._ -]{4,64}$' then raise exception 'BAD_REFERENCE'; end if;
  select * into o from public.recharge_orders
   where order_no = upper(trim(coalesce(p_order_no, ''))) and token_hash = coalesce(p_token_hash, '') for update;
  if not found then raise exception 'ORDER_NOT_FOUND'; end if;
  if o.method <> 'manual' then raise exception 'NOT_MANUAL'; end if;
  if o.status not in ('awaiting_payment', 'awaiting_review', 'expired') or o.created_at < now() - interval '3 days' then
    raise exception 'ORDER_CLOSED';
  end if;
  begin
    update public.recharge_orders
       set reference = r, customer_note = left(nullif(trim(coalesce(p_note, '')), ''), 300),
           status = 'awaiting_review', updated_at = now()
     where id = o.id;
  exception when unique_violation then
    raise exception 'REFERENCE_USED';
  end;
  perform nexora_private.recharge_log(o.id, null, 'submitted', jsonb_build_object('reference', r));
  return jsonb_build_object('ok', true, 'status', 'awaiting_review');
end $$;

create or replace function nexora_private.recharge_expire_orders()
returns int language plpgsql security definer set search_path = '' as $$
declare n int;
begin
  with x as (
    update public.recharge_orders set status = 'expired', updated_at = now()
     where status = 'awaiting_payment'
       and expires_at < now() - case when method = 'usdt_trc20' then interval '15 minutes' else interval '0' end
    returning id)
  select count(*) into n from x;
  return n;
end $$;

create or replace function nexora_private.recharge_scan_state()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare n int; mn timestamptz; addrs jsonb;
begin
  select count(*), min(created_at) into n, mn from public.recharge_orders
   where method = 'usdt_trc20' and status = 'awaiting_payment' and expires_at + interval '15 minutes' > now();
  select coalesce(jsonb_agg(distinct pay_address), '[]'::jsonb) into addrs from public.recharge_orders
   where method = 'usdt_trc20' and status = 'awaiting_payment' and expires_at + interval '15 minutes' > now();
  return jsonb_build_object('open', n, 'addresses', addrs,
    'since_ms', case when mn is null then null else floor(extract(epoch from mn) * 1000)::bigint - 180000 end);
end $$;

create or replace function nexora_private.recharge_apply_transfers(p_transfers jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t jsonb; txh text; amt bigint; bt timestamptz; to_a text; ins int;
  o public.recharge_orders%rowtype; cnt_new int := 0; cnt_matched int := 0;
begin
  for t in select * from jsonb_array_elements(coalesce(p_transfers, '[]'::jsonb)) loop
    txh := lower(t ->> 'tx'); to_a := t ->> 'to';
    begin
      amt := (t ->> 'amount_micro')::bigint;
      bt := to_timestamp(((t ->> 'ts_ms')::bigint) / 1000.0);
    exception when others then continue;
    end;
    if txh is null or txh !~ '^[0-9a-f]{64}$' or amt is null or amt <= 0 or to_a is null then continue; end if;
    if not exists (select 1 from public.recharge_orders where method = 'usdt_trc20' and pay_address = to_a) then continue; end if;
    insert into public.recharge_chain_transfers(tx_hash, from_addr, to_addr, amount_micro, block_time)
    values (txh, left(t ->> 'from', 64), to_a, amt, bt)
    on conflict (tx_hash) do nothing;
    get diagnostics ins = row_count;
    if ins = 0 then continue; end if;          -- معالَجة سابقاً: لا إعادة إضافة أبداً
    cnt_new := cnt_new + 1;
    begin
      select * into o from public.recharge_orders
       where method = 'usdt_trc20' and status = 'awaiting_payment' and pay_address = to_a
         and pay_amount_micro = amt
         and bt >= created_at - interval '2 minutes' and bt <= expires_at + interval '15 minutes'
       limit 1 for update skip locked;
      if found then
        perform nexora_private.recharge_credit_order(o.id, txh, null, 'chain');
        update public.recharge_chain_transfers set status = 'matched', order_id = o.id where tx_hash = txh;
        cnt_matched := cnt_matched + 1;
      end if;
    exception when others then
      update public.recharge_chain_transfers set status = 'unmatched', note = left(sqlerrm, 200) where tx_hash = txh;
    end;
  end loop;
  return jsonb_build_object('new', cnt_new, 'matched', cnt_matched);
end $$;

-- 7) دوال لوحة الإدارة (صلاحية wallets.manage = المالك افتراضياً؛ التعديلات الحساسة للمالك فقط)
create or replace function nexora_private.recharge_admin_whoami()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  return jsonb_build_object('role', public.my_role(),
    'is_owner', coalesce(public.my_role(), '') = 'OWNER',
    'can_manage', auth.uid() is not null and public.has_perm('wallets.manage'),
    'username', (select username from public.profiles where id = auth.uid()));
end $$;

create or replace function nexora_private.recharge_admin_overview()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare by_status jsonb; paid30 jsonb; unmatched int;
begin
  perform nexora_private.recharge_require_wallet_admin();
  select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) into by_status
    from (select status, count(*) n from public.recharge_orders group by 1) x;
  select coalesce(jsonb_agg(jsonb_build_object('currency', currency, 'amount_minor', amt, 'orders', n, 'diamonds', d)), '[]'::jsonb)
    into paid30 from (
      select currency, sum(amount_minor) amt, count(*) n, sum(credited_diamonds) d from public.recharge_orders
       where status = 'paid' and method <> 'owner_free' and paid_at > now() - interval '30 days' group by 1) y;
  select count(*) into unmatched from public.recharge_chain_transfers where status = 'unmatched';
  return jsonb_build_object('by_status', by_status, 'paid_30d', paid30, 'unmatched_transfers', unmatched);
end $$;

create or replace function nexora_private.recharge_admin_list_orders(
  p_status text default null, p_q text default null, p_limit int default 50, p_offset int default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare v jsonb; q text := nullif(trim(coalesce(p_q, '')), '');
  lim int := greatest(1, least(coalesce(p_limit, 50), 200));
begin
  perform nexora_private.recharge_require_wallet_admin();
  select coalesce(jsonb_agg(to_jsonb(r) order by r.created_at desc), '[]'::jsonb) into v from (
    select id, order_no, username, package_code, package_title, diamonds, bonus_diamonds, method, currency,
           amount_minor, pay_amount_micro, pay_address, pay_channel, reference, customer_note, status,
           admin_note, created_at, expires_at, paid_at, credited_diamonds
      from public.recharge_orders
     where (p_status is null or status = p_status)
       and (q is null or order_no ilike '%' || q || '%' or username ilike '%' || q || '%' or reference ilike '%' || q || '%')
     order by created_at desc limit lim offset greatest(0, coalesce(p_offset, 0))) r;
  return v;
end $$;

create or replace function nexora_private.recharge_admin_order_events(p_order_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform nexora_private.recharge_require_wallet_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('action', e.action, 'at', e.created_at, 'detail', e.detail,
           'actor', (select username from public.profiles where id = e.actor)) order by e.created_at, e.id)
           from public.recharge_events e where e.order_id = p_order_id), '[]'::jsonb);
end $$;

create or replace function nexora_private.recharge_admin_review_order(p_order_id uuid, p_approve boolean, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.recharge_orders%rowtype; res jsonb;
begin
  perform nexora_private.recharge_require_wallet_admin();
  select * into o from public.recharge_orders where id = p_order_id for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if o.method <> 'manual' then raise exception 'المراجعة اليدوية لطلبات التحويل اليدوي فقط'; end if;
  if o.credited_at is not null or o.status in ('paid', 'rejected', 'cancelled') then
    raise exception 'تمت معالجة هذا الطلب مسبقاً';
  end if;
  if o.user_id = auth.uid() and coalesce(public.my_role(), '') <> 'OWNER' then
    raise exception 'لا يمكنك مراجعة طلب شحن لحسابك' using errcode = '42501';
  end if;
  if p_approve then
    if o.status <> 'awaiting_review' or o.reference is null then raise exception 'لا يمكن الموافقة قبل أن يرسل الزبون رقم العملية'; end if;
    update public.recharge_orders set admin_note = left(coalesce(p_note, ''), 500), reviewed_by = auth.uid(), reviewed_at = now() where id = o.id;
    res := nexora_private.recharge_credit_order(o.id, null, auth.uid(), 'manual_review');
    perform public.write_audit('recharge.approve', o.order_no, jsonb_build_object('diamonds', o.diamonds + o.bonus_diamonds));
    return res;
  end if;
  update public.recharge_orders set status = 'rejected', admin_note = left(coalesce(p_note, ''), 500),
         reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now() where id = o.id;
  perform nexora_private.recharge_log(o.id, auth.uid(), 'rejected', jsonb_build_object('note', left(coalesce(p_note, ''), 200)));
  perform public.write_audit('recharge.reject', o.order_no);
  return jsonb_build_object('ok', true, 'status', 'rejected');
end $$;

create or replace function nexora_private.recharge_admin_list_transfers(p_status text default null, p_limit int default 50)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform nexora_private.recharge_require_wallet_admin();
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.seen_at desc) from (
    select t.tx_hash, t.from_addr, t.to_addr, t.amount_micro, t.block_time, t.status, t.note, t.seen_at,
           (select order_no from public.recharge_orders where id = t.order_id) as order_no
      from public.recharge_chain_transfers t
     where (p_status is null or t.status = p_status)
     order by t.seen_at desc limit greatest(1, least(coalesce(p_limit, 50), 200))) r), '[]'::jsonb);
end $$;

create or replace function nexora_private.recharge_admin_assign_transfer(p_tx text, p_order_no text, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.recharge_chain_transfers%rowtype; o public.recharge_orders%rowtype; res jsonb;
begin
  perform nexora_private.recharge_require_wallet_admin();
  select * into t from public.recharge_chain_transfers where tx_hash = lower(trim(coalesce(p_tx, ''))) for update;
  if not found then raise exception 'الدفعة غير موجودة'; end if;
  if t.status <> 'unmatched' then raise exception 'هذه الدفعة مرتبطة بطلب أو مُهمَلة مسبقاً'; end if;
  select * into o from public.recharge_orders where order_no = upper(trim(coalesce(p_order_no, ''))) for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if o.method <> 'usdt_trc20' or o.credited_at is not null or o.status not in ('awaiting_payment', 'expired') then
    raise exception 'الطلب غير صالح لربط دفعة USDT به';
  end if;
  if t.to_addr <> o.pay_address or t.amount_micro < o.pay_amount_micro then
    raise exception 'المبلغ أقل من المطلوب أو العنوان مختلف';
  end if;
  if o.user_id = auth.uid() and coalesce(public.my_role(), '') <> 'OWNER' then
    raise exception 'لا يمكنك ربط دفعة بطلب لحسابك' using errcode = '42501';
  end if;
  update public.recharge_orders set status = 'awaiting_payment', admin_note = left(coalesce(p_note, ''), 500),
         reviewed_by = auth.uid(), reviewed_at = now(), updated_at = now() where id = o.id;
  res := nexora_private.recharge_credit_order(o.id, t.tx_hash, auth.uid(), 'admin_assign');
  update public.recharge_chain_transfers set status = 'assigned', order_id = o.id,
         note = left(coalesce(p_note, ''), 200) where tx_hash = t.tx_hash;
  perform public.write_audit('recharge.assign', o.order_no, jsonb_build_object('tx', t.tx_hash));
  return res;
end $$;

create or replace function nexora_private.recharge_admin_ignore_transfer(p_tx text, p_note text default '')
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform nexora_private.recharge_require_wallet_admin();
  update public.recharge_chain_transfers set status = 'ignored', note = left(coalesce(p_note, ''), 200)
   where tx_hash = lower(trim(coalesce(p_tx, ''))) and status = 'unmatched';
  if not found then raise exception 'الدفعة غير موجودة أو ليست غير مطابقة'; end if;
  perform public.write_audit('recharge.ignore', lower(trim(p_tx)));
  return jsonb_build_object('ok', true);
end $$;

create or replace function nexora_private.recharge_admin_list_packages()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform nexora_private.recharge_require_wallet_admin();
  return coalesce((select jsonb_agg(jsonb_build_object('code', code, 'title', title, 'diamonds', diamonds,
    'bonus', bonus_diamonds, 'price_usd_minor', price_usd_minor, 'price_syp', price_syp,
    'site_enabled', site_enabled, 'sort_order', sort_order) order by sort_order, diamonds)
    from public.diamond_packages), '[]'::jsonb);
end $$;

create or replace function nexora_private.recharge_admin_save_package(
  p_code text, p_title text, p_diamonds bigint, p_bonus bigint, p_price_usd_minor bigint,
  p_price_syp bigint, p_site_enabled boolean, p_sort int)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  perform nexora_private.recharge_require_owner();
  if p_code is null or p_code !~ '^[a-z0-9_]{3,40}$' then raise exception 'رمز الباقة: أحرف إنجليزية صغيرة وأرقام و _ (3-40)'; end if;
  if p_title is null or char_length(trim(p_title)) not between 2 and 60 then raise exception 'اسم الباقة بين 2 و60 حرفاً'; end if;
  if p_diamonds is null or p_diamonds < 1 or p_diamonds > 100000000 then raise exception 'عدد الماس غير صالح'; end if;
  if coalesce(p_bonus, 0) < 0 or coalesce(p_bonus, 0) > 100000000 then raise exception 'الهدية الإضافية غير صالحة'; end if;
  if p_price_usd_minor is not null and (p_price_usd_minor < 1 or p_price_usd_minor > 100000000) then raise exception 'سعر الدولار غير صالح (بالسنت)'; end if;
  if p_price_syp is not null and (p_price_syp < 1 or p_price_syp > 100000000000) then raise exception 'السعر بالليرة غير صالح'; end if;
  if coalesce(p_site_enabled, false) and p_price_usd_minor is null and p_price_syp is null then
    raise exception 'حدّد سعراً واحداً على الأقل قبل تفعيل الباقة بالموقع';
  end if;
  insert into public.diamond_packages(code, title, diamonds, bonus_diamonds, currency, is_active, sort_order,
                                      price_usd_minor, price_syp, site_enabled)
  values (p_code, trim(p_title), p_diamonds, coalesce(p_bonus, 0), 'USD', false, coalesce(p_sort, 100),
          p_price_usd_minor, p_price_syp, coalesce(p_site_enabled, false))
  on conflict (code) do update set title = excluded.title, diamonds = excluded.diamonds,
         bonus_diamonds = excluded.bonus_diamonds, sort_order = excluded.sort_order,
         price_usd_minor = excluded.price_usd_minor, price_syp = excluded.price_syp,
         site_enabled = excluded.site_enabled;
  perform public.write_audit('recharge.package', p_code, jsonb_build_object('usd_minor', p_price_usd_minor, 'syp', p_price_syp, 'enabled', p_site_enabled));
  return jsonb_build_object('ok', true);
end $$;

create or replace function nexora_private.recharge_admin_get_settings()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform nexora_private.recharge_require_owner();
  return coalesce((select jsonb_object_agg(key, value) from public.recharge_settings), '{}'::jsonb);
end $$;

create or replace function nexora_private.recharge_admin_set_settings(
  p_usdt_enabled boolean, p_usdt_address text, p_wallets jsonb, p_expiry int, p_manual_expiry int)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare e jsonb; ids text[] := '{}';
begin
  perform nexora_private.recharge_require_owner();
  p_usdt_address := trim(coalesce(p_usdt_address, ''));
  if coalesce(p_usdt_enabled, false) and p_usdt_address !~ '^T[1-9A-HJ-NP-Za-km-z]{33}$' then
    raise exception 'عنوان محفظة USDT على شبكة TRON (TRC20) غير صالح';
  end if;
  if p_usdt_address <> '' and p_usdt_address !~ '^T[1-9A-HJ-NP-Za-km-z]{33}$' then
    raise exception 'عنوان محفظة USDT على شبكة TRON (TRC20) غير صالح';
  end if;
  p_wallets := coalesce(p_wallets, '[]'::jsonb);
  if jsonb_typeof(p_wallets) <> 'array' or jsonb_array_length(p_wallets) > 8 then raise exception 'قائمة المحافظ غير صالحة (حد أقصى 8)'; end if;
  for e in select * from jsonb_array_elements(p_wallets) loop
    if (e ->> 'id') is null or (e ->> 'id') !~ '^[a-z0-9_]{2,24}$' then raise exception 'معرّف المحفظة: أحرف إنجليزية صغيرة وأرقام (2-24)'; end if;
    if (e ->> 'id') = any (ids) then raise exception 'معرّف محفظة مكرر'; end if;
    ids := ids || (e ->> 'id');
    if char_length(coalesce(e ->> 'label', '')) not between 2 and 40 then raise exception 'اسم المحفظة بين 2 و40 حرفاً'; end if;
    if char_length(coalesce(e ->> 'number', '')) not between 3 and 80 then raise exception 'رقم/عنوان المحفظة بين 3 و80 حرفاً'; end if;
    if (e ->> 'currency') not in ('USD', 'SYP') then raise exception 'عملة المحفظة USD أو SYP'; end if;
    if char_length(coalesce(e ->> 'note', '')) > 200 then raise exception 'الملاحظة أطول من 200 حرف'; end if;
  end loop;
  if p_expiry is null or p_expiry not between 10 and 1440 then raise exception 'مدة طلب USDT بين 10 و1440 دقيقة'; end if;
  if p_manual_expiry is null or p_manual_expiry not between 30 and 10080 then raise exception 'مدة الطلب اليدوي بين 30 و10080 دقيقة'; end if;
  insert into public.recharge_settings(key, value, updated_by) values
    ('usdt_trc20', jsonb_build_object('enabled', coalesce(p_usdt_enabled, false), 'address', p_usdt_address), auth.uid()),
    ('manual_wallets', (select coalesce(jsonb_agg(jsonb_build_object('id', x ->> 'id', 'label', trim(x ->> 'label'),
        'number', trim(x ->> 'number'), 'currency', x ->> 'currency', 'note', trim(coalesce(x ->> 'note', '')),
        'enabled', coalesce((x ->> 'enabled')::boolean, false))), '[]'::jsonb) from jsonb_array_elements(p_wallets) x), auth.uid()),
    ('order_expiry_minutes', to_jsonb(p_expiry), auth.uid()),
    ('manual_expiry_minutes', to_jsonb(p_manual_expiry), auth.uid())
  on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by, updated_at = now();
  perform public.write_audit('recharge.settings', 'recharge_settings',
    jsonb_build_object('usdt_enabled', coalesce(p_usdt_enabled, false), 'wallets', jsonb_array_length(p_wallets)));
  return jsonb_build_object('ok', true);
end $$;

-- الشحن المجاني: للمالك فقط، لحسابه هو فقط، بلا أي دفع
create or replace function nexora_private.recharge_owner_free_topup(p_package_code text, p_diamonds bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare u public.profiles%rowtype; pk public.diamond_packages%rowtype; d bigint; b bigint := 0;
  t text; title text; o_id uuid; v_no text; res jsonb;
begin
  perform nexora_private.recharge_require_owner();
  select * into u from public.profiles where id = auth.uid() and role = 'OWNER' and not is_disabled;
  if not found then raise exception 'للمالك فقط' using errcode = '42501'; end if;
  if p_package_code is not null and p_package_code <> '' then
    select * into pk from public.diamond_packages where code = p_package_code;
    if not found then raise exception 'الباقة غير موجودة'; end if;
    d := pk.diamonds; b := pk.bonus_diamonds; title := pk.title; t := pk.code;
  else
    if p_diamonds is null or p_diamonds < 1 or p_diamonds > 1000000 then raise exception 'الكمية بين 1 و1,000,000 ماسة'; end if;
    d := p_diamonds; title := 'شحن مجاني (كمية مخصصة)'; t := 'owner_custom';
  end if;
  t := left(t, 40);
  t := coalesce(t, 'owner_custom');
  v_no := 'NX-' || to_char(now() at time zone 'utc', 'YYMMDD') || '-F' ||
          upper(substr(encode(extensions.gen_random_bytes(4), 'hex'), 1, 5));
  insert into public.recharge_orders(order_no, user_id, username, package_code, package_title, diamonds,
      bonus_diamonds, method, currency, amount_minor, status, token_hash, expires_at)
  values (v_no, u.id, u.username, t, title, d, b, 'owner_free', 'USD', 0, 'awaiting_payment',
          encode(extensions.digest(v_no || u.id::text, 'sha256'), 'hex'), now() + interval '5 minutes')
  returning id into o_id;
  perform nexora_private.recharge_log(o_id, u.id, 'owner_free_created', jsonb_build_object('diamonds', d + b));
  res := nexora_private.recharge_credit_order(o_id, null, u.id, 'owner_free');
  perform public.write_audit('recharge.owner_free', v_no, jsonb_build_object('diamonds', d + b));
  return res;
end $$;

-- 8) الصلاحيات: كل الدوال الخاصة مغلقة افتراضياً
do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'nexora_private' and p.proname like 'recharge\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;
grant usage on schema nexora_private to service_role;
-- (الدوال تعمل بصلاحية مالكها SECURITY DEFINER؛ الصلاحيات التالية تحدد من يستدعيها)
grant execute on function
  nexora_private.recharge_rate_hit(text, int, int),
  nexora_private.recharge_lookup(text),
  nexora_private.recharge_config(),
  nexora_private.recharge_create_order(text, text, text, text, text, text),
  nexora_private.recharge_order_status(text, text),
  nexora_private.recharge_submit_reference(text, text, text, text),
  nexora_private.recharge_expire_orders(),
  nexora_private.recharge_scan_state(),
  nexora_private.recharge_apply_transfers(jsonb)
  to service_role;
grant execute on function
  nexora_private.recharge_require_wallet_admin(),
  nexora_private.recharge_require_owner(),
  nexora_private.recharge_admin_whoami(),
  nexora_private.recharge_admin_overview(),
  nexora_private.recharge_admin_list_orders(text, text, int, int),
  nexora_private.recharge_admin_order_events(uuid),
  nexora_private.recharge_admin_review_order(uuid, boolean, text),
  nexora_private.recharge_admin_list_transfers(text, int),
  nexora_private.recharge_admin_assign_transfer(text, text, text),
  nexora_private.recharge_admin_ignore_transfer(text, text),
  nexora_private.recharge_admin_list_packages(),
  nexora_private.recharge_admin_save_package(text, text, bigint, bigint, bigint, bigint, boolean, int),
  nexora_private.recharge_admin_get_settings(),
  nexora_private.recharge_admin_set_settings(boolean, text, jsonb, int, int),
  nexora_private.recharge_owner_free_topup(text, bigint)
  to authenticated;

-- 9) واجهات public (SECURITY INVOKER) مثل بقية نظام المحفظة
create or replace function public.recharge_edge_rate_hit(p_bucket text, p_limit int, p_window_seconds int) returns boolean language sql set search_path to 'public' as $$ select nexora_private.recharge_rate_hit(p_bucket, p_limit, p_window_seconds) $$;
create or replace function public.recharge_edge_lookup(p_username text) returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_lookup(p_username) $$;
create or replace function public.recharge_edge_config() returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_config() $$;
create or replace function public.recharge_edge_create_order(p_username text, p_package_code text, p_method text, p_channel text, p_token_hash text, p_ip_hash text) returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_create_order(p_username, p_package_code, p_method, p_channel, p_token_hash, p_ip_hash) $$;
create or replace function public.recharge_edge_order_status(p_order_no text, p_token_hash text) returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_order_status(p_order_no, p_token_hash) $$;
create or replace function public.recharge_edge_submit_reference(p_order_no text, p_token_hash text, p_reference text, p_note text) returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_submit_reference(p_order_no, p_token_hash, p_reference, p_note) $$;
create or replace function public.recharge_edge_expire() returns int language sql set search_path to 'public' as $$ select nexora_private.recharge_expire_orders() $$;
create or replace function public.recharge_edge_scan_state() returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_scan_state() $$;
create or replace function public.recharge_edge_apply_transfers(p_transfers jsonb) returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_apply_transfers(p_transfers) $$;

create or replace function public.recharge_admin_whoami() returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_admin_whoami() $$;
create or replace function public.recharge_admin_overview() returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_admin_overview() $$;
create or replace function public.recharge_admin_list_orders(p_status text default null, p_q text default null, p_limit int default 50, p_offset int default 0) returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_admin_list_orders(p_status, p_q, p_limit, p_offset) $$;
create or replace function public.recharge_admin_order_events(p_order_id uuid) returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_admin_order_events(p_order_id) $$;
create or replace function public.recharge_admin_review_order(p_order_id uuid, p_approve boolean, p_note text default '') returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_admin_review_order(p_order_id, p_approve, p_note) $$;
create or replace function public.recharge_admin_list_transfers(p_status text default null, p_limit int default 50) returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_admin_list_transfers(p_status, p_limit) $$;
create or replace function public.recharge_admin_assign_transfer(p_tx text, p_order_no text, p_note text default '') returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_admin_assign_transfer(p_tx, p_order_no, p_note) $$;
create or replace function public.recharge_admin_ignore_transfer(p_tx text, p_note text default '') returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_admin_ignore_transfer(p_tx, p_note) $$;
create or replace function public.recharge_admin_list_packages() returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_admin_list_packages() $$;
create or replace function public.recharge_admin_save_package(p_code text, p_title text, p_diamonds bigint, p_bonus bigint, p_price_usd_minor bigint, p_price_syp bigint, p_site_enabled boolean, p_sort int) returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_admin_save_package(p_code, p_title, p_diamonds, p_bonus, p_price_usd_minor, p_price_syp, p_site_enabled, p_sort) $$;
create or replace function public.recharge_admin_get_settings() returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_admin_get_settings() $$;
create or replace function public.recharge_admin_set_settings(p_usdt_enabled boolean, p_usdt_address text, p_wallets jsonb, p_expiry int, p_manual_expiry int) returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_admin_set_settings(p_usdt_enabled, p_usdt_address, p_wallets, p_expiry, p_manual_expiry) $$;
create or replace function public.recharge_owner_free_topup(p_package_code text default null, p_diamonds bigint default null) returns jsonb language sql set search_path to 'public' as $$ select nexora_private.recharge_owner_free_topup(p_package_code, p_diamonds) $$;

do $$
declare f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'recharge\_%' loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname like 'recharge\_edge\_%' then
      execute format('grant execute on function %s to service_role', f.sig);
    else
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;
