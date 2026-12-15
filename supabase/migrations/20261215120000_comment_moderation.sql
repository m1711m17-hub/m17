-- Server-side moderation for post comments and live-chat comments.
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists private.comment_blocked_terms (
  term text primary key,
  created_at timestamptz not null default now()
);
alter table private.comment_blocked_terms enable row level security;
revoke all on table private.comment_blocked_terms from public, anon, authenticated;

insert into private.comment_blocked_terms(term) values
  ('خرا'), ('خراي'), ('زب'), ('زبي'), ('كس'), ('كسم'), ('قحبة'),
  ('شرموط'), ('شرموطة'), ('عرص'), ('معرص'), ('منيوك'), ('متناك'),
  ('ابن الكلب'), ('ابن الشرموطة'), ('يلعن دينك'), ('يلعن شرفك'),
  ('fuck'), ('fucking'), ('shit'), ('bitch'), ('asshole'),
  ('motherfucker'), ('dickhead'), ('cunt'), ('whore')
on conflict (term) do nothing;

create or replace function private.normalize_comment_text(p_text text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(
    translate(lower(coalesce(p_text, '')),
      'أإآٱىةـًٌٍَُِّْٰ', 'اااايه'),
    '[[:space:][:punct:][:cntrl:]]+', '', 'g'
  );
$$;

create or replace function private.comment_text_is_blocked(p_text text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from private.comment_blocked_terms t
    where length(t.term) >= 3
      and position(private.normalize_comment_text(t.term) in private.normalize_comment_text(p_text)) > 0
  );
$$;
revoke all on function private.comment_text_is_blocked(text) from public, anon, authenticated;

create or replace function public.moderate_comment_text(p_text text, p_notify boolean default true)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_title text := 'تم حظر تعليقك';
  v_body text := 'لم يتم نشر تعليقك لأنه يحتوي على ألفاظ مخالفة لإرشادات المجتمع.';
begin
  if auth.uid() is null then
    raise exception 'يجب تسجيل الدخول لإرسال تعليق';
  end if;
  if private.comment_text_is_blocked(p_text) then
    if p_notify then
      insert into public.notifications(user_id, type, title, body, is_read, created_at)
      values (auth.uid(), 'system', v_title, v_body, false, now());
      perform public.push_send(auth.uid(), v_title, v_body, 'system',
        jsonb_build_object('type', 'system', 'reason', 'comment_moderation'));
    end if;
    return false;
  end if;
  return true;
end;
$$;
revoke all on function public.moderate_comment_text(text, boolean) from public, anon;
grant execute on function public.moderate_comment_text(text, boolean) to authenticated;

create or replace function private.guard_comment_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_title text := 'تم حظر تعليقك';
  v_body text := 'لم يتم نشر تعليقك لأنه يحتوي على ألفاظ مخالفة لإرشادات المجتمع.';
begin
  if private.comment_text_is_blocked(new.body) then
    insert into public.notifications(user_id, type, title, body, is_read, created_at)
    values (new.author_id, 'system', v_title, v_body, false, now());
    perform public.push_send(new.author_id, v_title, v_body, 'system',
      jsonb_build_object('type', 'system', 'reason', 'comment_moderation'));
    return null;
  end if;
  return new;
end;
$$;
drop trigger if exists comments_moderation_guard on public.comments;
create trigger comments_moderation_guard
before insert on public.comments
for each row execute function private.guard_comment_insert();
