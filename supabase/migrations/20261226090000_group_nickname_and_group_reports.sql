-- NEXORA group extras (needs the owner's approval before it is run):
--   1) «اللقب في هذه المجموعة»: an optional nickname per member, editable only by that member.
--   2) «إبلاغ» on the group info screen: reports may target a whole group.
-- The app detects the new column at runtime and only shows those two rows once it exists,
-- so applying this file needs no new APK.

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
