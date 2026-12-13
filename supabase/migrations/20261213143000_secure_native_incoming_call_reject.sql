create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.call_reject_tokens (
  call_id uuid primary key references public.calls(id) on delete cascade,
  callee_id uuid not null references auth.users(id) on delete cascade,
  token_hash bytea not null,
  expires_at timestamptz not null,
  used_at timestamptz
);
alter table private.call_reject_tokens enable row level security;
revoke all on table private.call_reject_tokens from public, anon, authenticated;

create or replace function public.consume_call_reject_token(p_call_id uuid, p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_callee uuid;
begin
  if p_token is null or length(p_token) <> 64 then return false; end if;

  update private.call_reject_tokens
     set used_at = pg_catalog.now()
   where call_id = p_call_id
     and token_hash = extensions.digest(pg_catalog.convert_to(p_token, 'UTF8'), 'sha256')
     and expires_at > pg_catalog.now()
     and used_at is null
   returning callee_id into v_callee;

  if v_callee is null then return false; end if;

  update public.calls
     set status = 'rejected', ended_at = pg_catalog.now()
   where id = p_call_id
     and callee_id = v_callee
     and status = 'ringing';

  if not found then return false; end if;
  return true;
end;
$$;
revoke all on function public.consume_call_reject_token(uuid, text) from public, anon, authenticated;
grant execute on function public.consume_call_reject_token(uuid, text) to service_role;

create or replace function public.trg_call_push()
returns trigger
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  nm text;
  raw_token text;
begin
  select display_name into nm from public.profiles where id = new.caller_id;
  raw_token := pg_catalog.encode(extensions.gen_random_bytes(32), 'hex');

  insert into private.call_reject_tokens(call_id, callee_id, token_hash, expires_at, used_at)
  values (
    new.id,
    new.callee_id,
    extensions.digest(pg_catalog.convert_to(raw_token, 'UTF8'), 'sha256'),
    pg_catalog.now() + interval '90 seconds',
    null
  )
  on conflict (call_id) do update
    set callee_id = excluded.callee_id,
        token_hash = excluded.token_hash,
        expires_at = excluded.expires_at,
        used_at = null;

  perform public.push_send(
    new.callee_id,
    coalesce(nm,'M17'),
    case when new.kind='video' then '📹 مكالمة فيديو واردة' else '📞 مكالمة صوتية واردة' end,
    'call',
    jsonb_build_object(
      'type','call',
      'call_id', new.id,
      'actor_id', new.caller_id,
      'kind', new.kind,
      'reject_token', raw_token
    )
  );
  return new;
end;
$$;