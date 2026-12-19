-- NEXORA PRO — جدولة موقع الشحن (pg_cron + pg_net). تُطبَّق فقط بعد نشر دالة recharge-api.
-- 1) كل دقيقة: يطلب من الدالة فحص شبكة TRON لدفعات USDT الجديدة (الدالة تخنق نفسها وتتجاهل التكرار).
-- 2) كل 10 دقائق: إنهاء الطلبات المنتهية وتنظيف عدّادات التحديد.
-- لإيقاف الجدولة فوراً:  select cron.unschedule('recharge-scan'); select cron.unschedule('recharge-cleanup');

do $$ begin
  if exists (select 1 from cron.job where jobname = 'recharge-scan') then perform cron.unschedule('recharge-scan'); end if;
  if exists (select 1 from cron.job where jobname = 'recharge-cleanup') then perform cron.unschedule('recharge-cleanup'); end if;
end $$;

select cron.schedule('recharge-scan', '* * * * *', $cmd$
  select net.http_post(
    url := 'https://zjxpsjgqtfoianxafsue.supabase.co/functions/v1/recharge-api/scan',
    headers := '{"content-type":"application/json"}'::jsonb,
    body := '{}'::jsonb,
    timeout_milliseconds := 20000);
$cmd$);

select cron.schedule('recharge-cleanup', '*/10 * * * *', $cmd$
  select nexora_private.recharge_expire_orders();
  delete from public.recharge_rate_limits where window_start < now() - interval '2 days';
$cmd$);
