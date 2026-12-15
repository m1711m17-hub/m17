create or replace function private.normalize_comment_text(p_text text)
returns text language sql immutable set search_path = '' as $$
  select trim(regexp_replace(
    regexp_replace(
      translate(lower(coalesce(p_text, '')),
        'أإآٱىةـًٌٍَُِّْٰ', 'اااايه'),
      '[[:punct:][:cntrl:]]+', ' ', 'g'
    ),
    '[[:space:]]+', ' ', 'g'
  ));
$$;

create or replace function private.comment_text_is_blocked(p_text text)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  v_term text;
  v_pattern text;
  v_text text := private.normalize_comment_text(p_text);
begin
  for v_term in
    select private.normalize_comment_text(t.term)
    from private.comment_blocked_terms t
    where length(regexp_replace(private.normalize_comment_text(t.term), '[[:space:]]', '', 'g')) >= 3
  loop
    v_pattern := regexp_replace(v_term, '([^[:space:]])', E'\\1[[:space:][:punct:]]*', 'g');
    v_pattern := regexp_replace(v_pattern, '[[:space:]]+', '[[:space:][:punct:]]+', 'g');
    if v_text ~* ('(^|[^[:alnum:]_])' || v_pattern || '([^[:alnum:]_]|$)') then
      return true;
    end if;
  end loop;
  return false;
end;
$$;
revoke all on function private.comment_text_is_blocked(text) from public, anon, authenticated;