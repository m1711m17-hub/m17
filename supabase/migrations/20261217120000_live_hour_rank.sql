-- NEXORA LIVE: hourly ranking of the live streams that are on air right now, by gifts their host received in the last 60 minutes.
-- Read-only. Returns the rank and public profile fields only (no diamond amounts), hides blocked users, authenticated users only.
create or replace function public.live_hour_rank()
returns table(rank bigint, host_id uuid, display_name text, username text, avatar_url text, is_verified boolean, is_me boolean)
language sql
stable
security definer
set search_path = public
as $$
  with sums as (
    select l.host_id as hid, sum(g.total_diamonds) as d
    from public.gift_transactions g
    join public.lives l on l.id = g.live_id
    where l.status = 'live'
      and g.receiver_id = l.host_id
      and g.created_at > now() - interval '60 minutes'
    group by l.host_id
    having sum(g.total_diamonds) > 0
  ), ranked as (
    select s.hid, rank() over (order by s.d desc) as rk from sums s
  )
  select r.rk, r.hid, p.display_name, p.username, p.avatar_url, coalesce(p.is_verified, false), (r.hid = auth.uid())
  from ranked r
  join public.profiles p on p.id = r.hid
  where auth.uid() is not null
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = auth.uid() and b.blocked_id = r.hid)
         or (b.blocker_id = r.hid and b.blocked_id = auth.uid())
    )
  order by r.rk, p.display_name
  limit 20;
$$;
revoke all on function public.live_hour_rank() from public, anon;
grant execute on function public.live_hour_rank() to authenticated;
