-- لوحة المعلومات: دالة قراءة واحدة لإحصائيات صاحب الحساب (إضافة فقط، لا تغيّر ولا تحذف بيانات).
-- SECURITY DEFINER لأن profile_visits لا يُقرأ مباشرة؛ كل شيء محصور بـ auth.uid().
create or replace function public.my_dashboard() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  return jsonb_build_object(
    'posts',    (select count(*) from public.posts where author_id = me),
    'likes',    (select count(*) from public.likes l join public.posts p on p.id = l.post_id where p.author_id = me),
    'comments', (select count(*) from public.comments c join public.posts p on p.id = c.post_id where p.author_id = me and not c.is_hidden),
    'shares',   (select count(*) from public.shares s join public.posts p on p.id = s.post_id where p.author_id = me),
    'visits',   (select count(*) from public.profile_visits where profile_id = me and visited_at > now() - interval '30 days'),
    'gifts_received',  coalesce((select sum(quantity) from public.gift_transactions where receiver_id = me), 0),
    'challenges_done', (select count(*) from public.challenge_entries where user_id = me and status = 'approved'),
    'diamonds', coalesce((select diamonds from public.wallets where user_id = me), 0),
    'points',   coalesce((select points from public.wallets where user_id = me), 0),
    'daily_claimed', exists (select 1 from public.daily_gift_claims where user_id = me and claim_date = current_date),
    'tier', (select jsonb_build_object('code', t.code, 'title', t.title, 'sort_order', t.sort_order)
               from public.membership_subscriptions s join public.membership_tiers t on t.id = s.tier_id
              where s.user_id = me and s.status = 'active' and (s.ends_at is null or s.ends_at > now())
              order by t.sort_order desc limit 1),
    'member_since', (select created_at from public.profiles where id = me)
  );
end $$;

revoke all on function public.my_dashboard() from public, anon;
grant execute on function public.my_dashboard() to authenticated;
