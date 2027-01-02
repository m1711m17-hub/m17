-- NEXORA sounds library (requested by the owner on 2027-01-01; to be applied to the live database ONLY after his approval).
-- Purely additive. The only existing rows that change are the video posts, which get a sound_id (a backfill).
--   1) sounds         : the sound library. Every reel has a sound.
--                       kind 'original' = the audio of a reel (created automatically, see 4),
--                       kind 'upload'   = an audio file a user attached while recording.
--   2) posts.sound_id : which sound a reel uses (NULL for photos). Deleting a sound never deletes a post.
--   3) saved_sounds   : the user's «المفضلات» list. Only its owner can read or change it.
--   4) trigger        : a new video post automatically gets its own «الصوت الأصلي». The trigger can never block a post.
--   5) functions      : list_sounds (tabs popular / foryou / favorites / new, search, or one sound by id),
--                       ensure_post_sound (fallback for a reel without a sound), set_sound_duration.
-- Safe to run twice.

-- 1) the library ------------------------------------------------------------------------------------
create table if not exists public.sounds (
  id             uuid primary key default gen_random_uuid(),
  title          text not null,
  artist         text,
  audio_url      text not null,
  duration_ms    integer,
  cover_url      text,
  kind           text not null default 'upload',
  created_by     uuid references public.profiles(id) on delete set null,
  source_post_id uuid,
  created_at     timestamptz not null default now(),
  constraint sounds_title_check    check (char_length(btrim(title)) between 1 and 80),
  constraint sounds_artist_check   check (artist is null or char_length(artist) <= 80),
  constraint sounds_audio_check    check (audio_url ~* '^https://' and char_length(audio_url) <= 1000),
  constraint sounds_cover_check    check (cover_url is null or (cover_url ~* '^https://' and char_length(cover_url) <= 1000)),
  constraint sounds_duration_check check (duration_ms is null or (duration_ms >= 0 and duration_ms <= 3600000)),
  constraint sounds_kind_check     check (kind in ('original', 'upload'))
);
-- one original sound per reel
create unique index if not exists sounds_one_original_per_post on public.sounds (source_post_id) where source_post_id is not null;
create index if not exists sounds_created_at_idx on public.sounds (created_at desc);
create index if not exists sounds_created_by_idx on public.sounds (created_by);

-- 2) which sound a reel uses -------------------------------------------------------------------------
alter table public.posts add column if not exists sound_id uuid references public.sounds(id) on delete set null;
create index if not exists posts_sound_id_idx on public.posts (sound_id) where sound_id is not null;

-- 3) the favourites list -------------------------------------------------------------------------------
create table if not exists public.saved_sounds (
  user_id    uuid not null references public.profiles(id) on delete cascade,
  sound_id   uuid not null references public.sounds(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, sound_id)
);
create index if not exists saved_sounds_sound_idx on public.saved_sounds (sound_id);

alter table public.sounds enable row level security;
alter table public.saved_sounds enable row level security;

-- Who can read a sound: its creator; anyone who may see a reel that uses it or is its source (row-level security of posts decides);
-- and anyone who may view the author of an uploaded sound. An «original» sound carries the reel's video file, so it must never be
-- readable by people who cannot see that reel (private accounts, hidden reels).
drop policy if exists sounds_read on public.sounds;
create policy sounds_read on public.sounds for select to authenticated using (
  created_by = (select auth.uid())
  or (kind = 'upload' and (created_by is null or public.can_view_author(created_by)))
  or exists (select 1 from public.posts p where p.sound_id = sounds.id or p.id = sounds.source_post_id)
);
-- users can add «upload» sounds for themselves only; «original» sounds are created by the trigger / functions below
drop policy if exists sounds_insert on public.sounds;
create policy sounds_insert on public.sounds for insert to authenticated
  with check (created_by = (select auth.uid()) and kind = 'upload' and public.is_active() and public.feature_on('posts'));
-- only the owner / admins can remove a sound (other people's reels may be using it)
drop policy if exists sounds_delete on public.sounds;
create policy sounds_delete on public.sounds for delete to authenticated
  using (public.my_role() in ('OWNER', 'ADMIN'));

drop policy if exists saved_sounds_read on public.saved_sounds;
create policy saved_sounds_read on public.saved_sounds for select to authenticated using (user_id = (select auth.uid()));
drop policy if exists saved_sounds_insert on public.saved_sounds;
create policy saved_sounds_insert on public.saved_sounds for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_active());
drop policy if exists saved_sounds_delete on public.saved_sounds;
create policy saved_sounds_delete on public.saved_sounds for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.sounds from anon;
revoke all on public.sounds from authenticated;
grant select, insert, delete on public.sounds to authenticated;
revoke all on public.saved_sounds from anon;
revoke all on public.saved_sounds from authenticated;
grant select, insert, delete on public.saved_sounds to authenticated;

-- 4) every new video post gets its «الصوت الأصلي» --------------------------------------------------------------
create or replace function public.posts_original_sound()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_name text;
begin
  if new.media_type = 'video' and new.media_url is not null and new.sound_id is null then
    begin
      select left(coalesce(nullif(btrim(display_name), ''), username), 80) into v_name from public.profiles where id = new.author_id;
      insert into public.sounds (title, artist, audio_url, kind, created_by, source_post_id)
        values ('الصوت الأصلي', v_name, new.media_url, 'original', new.author_id, new.id)
        on conflict (source_post_id) where source_post_id is not null do nothing
        returning id into v_id;
      if v_id is not null then new.sound_id := v_id; end if;
    exception when others then
      null; -- a post must never fail because its sound could not be created
    end;
  end if;
  return new;
end $$;
revoke all on function public.posts_original_sound() from public, anon, authenticated;
drop trigger if exists trg_posts_sound on public.posts;
create trigger trg_posts_sound before insert on public.posts for each row execute function public.posts_original_sound();

-- backfill: one original sound for every existing video post
insert into public.sounds (title, artist, audio_url, kind, created_by, source_post_id, created_at)
select 'الصوت الأصلي', left(coalesce(nullif(btrim(pr.display_name), ''), pr.username), 80), p.media_url, 'original', p.author_id, p.id, p.created_at
from public.posts p join public.profiles pr on pr.id = p.author_id
where p.media_type = 'video' and p.media_url ~* '^https://' and p.sound_id is null
on conflict (source_post_id) where source_post_id is not null do nothing;
update public.posts p set sound_id = s.id from public.sounds s where s.source_post_id = p.id and p.sound_id is null;

-- 5) functions ---------------------------------------------------------------------------------------------
-- A reel that somehow has no sound yet (fallback; normally the trigger / backfill already did it).
create or replace function public.ensure_post_sound(p_post_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare p public.posts%rowtype; v_id uuid; v_name text;
begin
  if auth.uid() is null or not public.is_active() then return null; end if;
  select * into p from public.posts where id = p_post_id;
  if not found then return null; end if;
  -- the caller must be allowed to see the post (same rule as the posts_read policy)
  if not (((p.is_hidden = false) or p.author_id = auth.uid() or public.has_perm('posts.view_all')) and public.can_view_author(p.author_id)) then return null; end if;
  if p.sound_id is not null then return p.sound_id; end if;
  if p.media_type is distinct from 'video' or p.media_url is null or p.media_url !~* '^https://' then return null; end if;
  select left(coalesce(nullif(btrim(display_name), ''), username), 80) into v_name from public.profiles where id = p.author_id;
  insert into public.sounds (title, artist, audio_url, kind, created_by, source_post_id)
    values ('الصوت الأصلي', v_name, p.media_url, 'original', p.author_id, p.id)
    on conflict (source_post_id) where source_post_id is not null do update set source_post_id = excluded.source_post_id
    returning id into v_id;
  update public.posts set sound_id = v_id where id = p.id and sound_id is null;
  return v_id;
end $$;
revoke all on function public.ensure_post_sound(uuid) from public, anon;
grant execute on function public.ensure_post_sound(uuid) to authenticated;

-- The length of a sound, filled once by the person who created it (the server cannot measure audio).
create or replace function public.set_sound_duration(p_sound_id uuid, p_ms integer)
returns void language sql security definer set search_path = public as $$
  update public.sounds set duration_ms = p_ms
  where id = p_sound_id and created_by = auth.uid() and duration_ms is null and p_ms between 1 and 3600000;
$$;
revoke all on function public.set_sound_duration(uuid, integer) from public, anon;
grant execute on function public.set_sound_duration(uuid, integer) to authenticated;

-- The library, one tab at a time (runs as the caller, so row-level security decides which reels are counted):
--   popular   = most reels first                 new       = newest first
--   foryou    = used by people you follow / reels you liked, then popular
--   favorites = the sounds you saved, latest saved first
-- p_q searches the title and the artist; p_id returns just that one sound (for its page).
create or replace function public.list_sounds(
  p_tab text default 'popular', p_q text default null, p_limit integer default 30, p_offset integer default 0, p_id uuid default null)
returns table (
  id uuid, title text, artist text, audio_url text, duration_ms integer, cover_url text, kind text,
  created_by uuid, source_post_id uuid, created_at timestamptz,
  posts_count bigint, saved boolean,
  creator_username text, creator_name text, creator_avatar text, creator_verified boolean)
language sql stable security invoker set search_path = public as $$
  with a as (
    select case when p_tab in ('foryou', 'favorites', 'new') then p_tab else 'popular' end as tab,
           (select auth.uid()) as uid,
           nullif(btrim(coalesce(p_q, '')), '') as term
  ),
  base as (
    select s.*,
           (select count(*) from public.posts p where p.sound_id = s.id) as pc,
           ss.created_at as saved_at,
           (select count(*) from public.posts p join public.follows f on f.following_id = p.author_id and f.follower_id = a.uid where p.sound_id = s.id) as f_uses,
           (select count(*) from public.posts p join public.likes l on l.post_id = p.id and l.user_id = a.uid where p.sound_id = s.id) as l_uses
    from a cross join public.sounds s
    left join public.saved_sounds ss on ss.sound_id = s.id and ss.user_id = a.uid
    where (p_id is null or s.id = p_id)
      and (p_id is not null or a.term is null
           or s.title ilike '%' || replace(replace(replace(a.term, '\', '\\'), '%', '\%'), '_', '\_') || '%'
           or coalesce(s.artist, '') ilike '%' || replace(replace(replace(a.term, '\', '\\'), '%', '\%'), '_', '\_') || '%')
  )
  select b.id, b.title, b.artist, b.audio_url, b.duration_ms, b.cover_url, b.kind, b.created_by, b.source_post_id, b.created_at,
         b.pc, (b.saved_at is not null),
         c.username, c.display_name, c.avatar_url, c.is_verified
  from base b
  left join public.profiles c on c.id = b.created_by
  where p_id is not null
     or (case when (select tab from a) = 'favorites' then b.saved_at is not null else b.pc > 0 end)
  order by
    (case when p_id is null and (select tab from a) = 'foryou' then b.f_uses * 3 + b.l_uses * 2 end) desc nulls last,
    (case when p_id is null and (select tab from a) in ('popular', 'foryou') then b.pc end) desc nulls last,
    (case when p_id is null and (select tab from a) = 'favorites' then b.saved_at else b.created_at end) desc,
    b.id
  limit least(greatest(coalesce(p_limit, 30), 1), 100)
  offset greatest(coalesce(p_offset, 0), 0)
$$;
revoke all on function public.list_sounds(text, text, integer, integer, uuid) from public, anon;
grant execute on function public.list_sounds(text, text, integer, integer, uuid) to authenticated;
