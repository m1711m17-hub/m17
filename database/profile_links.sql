-- روابط الملف الشخصي (حتى 5 روابط لكل حساب): [{"t":"العنوان","u":"https://..."}]
-- إضافة فقط: لا تغيّر ولا تحذف أي بيانات موجودة.
alter table public.profiles add column if not exists links jsonb not null default '[]'::jsonb;

do $$ begin
  alter table public.profiles add constraint profiles_links_shape
    check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 5 and pg_column_size(links) <= 2500);
exception when duplicate_object then null; end $$;

-- المستخدم يعدّل هذا العمود لحسابه فقط (سياسة profiles_update_own تضمن ذلك)
grant update (links) on public.profiles to authenticated;
