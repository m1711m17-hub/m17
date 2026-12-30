-- NEXORA story editor extras (approved by the owner on 2026-12-29; applied to the live database on 2026-12-30 together with the group extras).
-- Purely additive: no existing row is changed.
--   1) stories.overlay_data : the filter / stickers / template chosen in the story editor for a VIDEO story.
--      A phone cannot re-encode a video, so the viewer draws these live on top of the video (photos are baked into the picture).
--   2) close_friends        : the owner's own «الأصدقاء المقربون» list. Only the owner can read or change it,
--      so nobody can ever see that he is on somebody's list.
--   3) stories.visibility   : new value 'close' = visible only to the author's close friends.
--      can_see_story() gets ONE extra OR-branch for it; every other branch is exactly as it was.
-- Safe to run twice.

-- 1) overlay data for video stories ---------------------------------------------------------------
alter table public.stories add column if not exists overlay_data jsonb;
alter table public.stories drop constraint if exists stories_overlay_data_check;
alter table public.stories add constraint stories_overlay_data_check
  check (overlay_data is null or (jsonb_typeof(overlay_data) = 'object' and char_length(overlay_data::text) <= 6000));

-- 2) the close-friends list -----------------------------------------------------------------------
create table if not exists public.close_friends (
  owner_id   uuid not null references public.profiles(id) on delete cascade,
  friend_id  uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, friend_id),
  constraint close_friends_not_self check (owner_id <> friend_id)
);
create index if not exists close_friends_friend_idx on public.close_friends (friend_id);
alter table public.close_friends enable row level security;

drop policy if exists close_friends_read on public.close_friends;
create policy close_friends_read on public.close_friends for select to authenticated
  using (owner_id = (select auth.uid()));
drop policy if exists close_friends_insert on public.close_friends;
create policy close_friends_insert on public.close_friends for insert to authenticated
  with check (owner_id = (select auth.uid()) and public.is_active() and not public.is_blocked_between(owner_id, friend_id));
drop policy if exists close_friends_delete on public.close_friends;
create policy close_friends_delete on public.close_friends for delete to authenticated
  using (owner_id = (select auth.uid()));

revoke all on public.close_friends from anon;
revoke all on public.close_friends from authenticated;
grant select, insert, delete on public.close_friends to authenticated;

-- 3) the new audience 'close' ---------------------------------------------------------------------
alter table public.stories drop constraint if exists stories_visibility_check;
alter table public.stories add constraint stories_visibility_check
  check (visibility = any (array['everyone'::text, 'followers'::text, 'custom'::text, 'close'::text]));

-- Same function as before (everyone / followers / custom / blocked / hidden-from / expired), plus the 'close' line.
create or replace function public.can_see_story(sid uuid)
 returns boolean
 language sql
 stable security definer
 set search_path to 'public'
as $function$
  select exists (
    select 1 from public.stories s
    where s.id = sid and auth.uid() is not null and public.is_active()
      and (
        s.author_id = auth.uid()
        or (
          s.expires_at > now()
          and not public.is_blocked_between(s.author_id, auth.uid())
          and not exists (select 1 from public.story_hide_from h where h.owner_id = s.author_id and h.user_id = auth.uid())
          and (
            s.visibility = 'everyone'
            or (s.visibility = 'followers' and exists (select 1 from public.follows f where f.follower_id = auth.uid() and f.following_id = s.author_id))
            or (s.visibility = 'custom' and exists (select 1 from public.story_allowed a where a.story_id = s.id and a.user_id = auth.uid()))
            or (s.visibility = 'close' and exists (select 1 from public.close_friends c where c.owner_id = s.author_id and c.friend_id = auth.uid()))
          )
        )
      )
  )
$function$;
