-- NEXORA group extras (approved by the owner; applied to the live database on 2026-12-30 together with the story editor extras):
--   1) «اللقب في هذه المجموعة»: an optional nickname per member, editable only by that member.
--   2) «إبلاغ» on the group info screen: reports may target a whole group.
--   3) double blue ticks (✓✓) in the group chat: when each member last opened the chat, written by that member only.
-- The app detects the new columns at runtime and only shows those features once they exist
-- (until then a message shows a single ✓ = sent), so applying this file needs no new APK.

alter table public.group_members add column if not exists nickname text;

alter table public.group_members drop constraint if exists group_members_nickname_len;
alter table public.group_members add constraint group_members_nickname_len
  check (nickname is null or char_length(btrim(nickname)) between 1 and 30);

-- Members can already update their own row (policy group_members_update_self) but column privileges only
-- allow muted/pinned today; allow the nickname too (nothing else, e.g. NOT role).
grant update (nickname) on public.group_members to authenticated;

-- reports about a group (insert policy reports_insert already requires reporter_id = auth.uid())
alter table public.reports drop constraint if exists reports_target_type_check;
alter table public.reports add constraint reports_target_type_check
  check (target_type = any (array['post'::text, 'comment'::text, 'user'::text, 'message'::text, 'group'::text]));

-- 3) read marks for the ✓✓ ticks. A member can only touch their own row (policy group_members_update_self);
--    the column privilege below adds this one column to muted/pinned. Everyone in the group can already read the rows.
alter table public.group_members add column if not exists last_read_at timestamptz;
grant update (last_read_at) on public.group_members to authenticated;

-- always stamp the server clock, so a phone with a wrong clock can neither fake nor hide "read"
create or replace function public.group_members_stamp_read() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.last_read_at is distinct from old.last_read_at then new.last_read_at := now(); end if;
  return new;
end $$;
drop trigger if exists group_members_stamp_read on public.group_members;
create trigger group_members_stamp_read before update of last_read_at on public.group_members
  for each row execute function public.group_members_stamp_read();
