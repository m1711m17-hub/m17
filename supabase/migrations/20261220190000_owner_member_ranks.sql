-- NEXORA PRO member ranks: owner-managed public badges.
alter table public.profiles
  add column if not exists member_rank text not null default 'member'
  check (member_rank in ('member','active','creator','featured_creator','vip','ambassador'));

create or replace function public.owner_set_member_rank(p_user_id uuid, p_rank text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or coalesce(public.my_role(), '') <> 'OWNER' then
    raise exception 'هذه العملية للمالك فقط' using errcode = '42501';
  end if;
  if p_rank not in ('member','active','creator','featured_creator','vip','ambassador') then
    raise exception 'رتبة غير صالحة' using errcode = '22023';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'لا يمكن تغيير رتبة حساب المالك' using errcode = '42501';
  end if;
  update public.profiles set member_rank = p_rank where id = p_user_id and role <> 'OWNER';
  if not found then raise exception 'الحساب غير موجود أو محمي' using errcode = '22023'; end if;
end;
$$;
revoke all on function public.owner_set_member_rank(uuid,text) from public, anon;
grant execute on function public.owner_set_member_rank(uuid,text) to authenticated;
