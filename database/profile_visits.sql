-- زيارات الملف الشخصي (آخر 30 يوماً) — صاحب الحساب فقط يرى زواره.
-- إضافة فقط: لا تغيّر ولا تحذف أي بيانات موجودة.

-- خيار الخصوصية: إذا أوقفه المستخدم لا تُسجّل زياراته ولا يرى زوّاره (مثل تيك توك)
alter table public.profiles add column if not exists show_visits boolean not null default true;

create table if not exists public.profile_visits (
  viewer_id  uuid not null references public.profiles(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  visited_at timestamptz not null default now(),
  primary key (viewer_id, profile_id),
  check (viewer_id <> profile_id)
);
create index if not exists profile_visits_profile_idx on public.profile_visits (profile_id, visited_at desc);

-- لا وصول مباشر للجدول: RLS مفعّل بدون أي سياسة + سحب الصلاحيات. الوصول عبر الدوال فقط.
alter table public.profile_visits enable row level security;
revoke all on public.profile_visits from anon, authenticated;

create or replace function public.record_profile_visit(p_profile uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or p_profile is null or p_profile = me then return; end if;
  if not exists (select 1 from public.profiles pr where pr.id = me and pr.show_visits and not pr.is_disabled) then return; end if;
  if not exists (select 1 from public.profiles pr where pr.id = p_profile and pr.show_visits and not pr.is_disabled) then return; end if;
  if public.is_blocked_between(me, p_profile) then return; end if;
  insert into public.profile_visits(viewer_id, profile_id, visited_at) values (me, p_profile, now())
    on conflict (viewer_id, profile_id) do update set visited_at = now()
    where public.profile_visits.visited_at < now() - interval '5 minutes';
  delete from public.profile_visits v where v.profile_id = p_profile and v.visited_at < now() - interval '30 days';
end $$;

create or replace function public.my_profile_visits()
returns table(id uuid, username text, display_name text, avatar_url text, role text, is_private boolean, is_verified boolean, visited_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  -- الحساب المعطّل لا يستطيع استعراض سجل الزيارات حتى لو بقي الخيار مفعّلاً.
  if not exists (select 1 from public.profiles pr where pr.id = me and pr.show_visits and not pr.is_disabled) then return; end if;
  return query
    select p.id, p.username, p.display_name, p.avatar_url, p.role, p.is_private, p.is_verified, v.visited_at
    from public.profile_visits v join public.profiles p on p.id = v.viewer_id
    where v.profile_id = me and v.visited_at > now() - interval '30 days' and not p.is_disabled
      and not exists (select 1 from public.blocks b where (b.blocker_id = me and b.blocked_id = p.id) or (b.blocker_id = p.id and b.blocked_id = me))
    order by v.visited_at desc limit 200;
end $$;

-- تشغيل/إيقاف الخيار؛ عند الإيقاف تُحذف زيارات هذا المستخدم السابقة من قوائم الآخرين
create or replace function public.set_show_visits(p_on boolean) returns boolean
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  update public.profiles pr set show_visits = coalesce(p_on, true) where pr.id = me;
  if not coalesce(p_on, true) then delete from public.profile_visits v where v.viewer_id = me; end if;
  return coalesce(p_on, true);
end $$;

revoke all on function public.record_profile_visit(uuid), public.my_profile_visits(), public.set_show_visits(boolean) from public, anon;
grant execute on function public.record_profile_visit(uuid), public.my_profile_visits(), public.set_show_visits(boolean) to authenticated;
