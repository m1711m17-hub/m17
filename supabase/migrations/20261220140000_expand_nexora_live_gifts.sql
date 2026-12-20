-- Expand the NEXORA live gift catalog with original branded gift entries.
-- Prices are diamonds; existing wallet and send_nexora_gift flows remain unchanged.
INSERT INTO public.nexora_gifts(code,title,diamond_price,is_active,sort_order)
VALUES
 ('love','رسالة حب',5,true,23),
 ('star','نجمة لامعة',20,true,24),
 ('rocket','صاروخ فضائي',350,true,25),
 ('dragon','تنين أسطوري',3500,true,26),
 ('unicorn','حصان سحري',1800,true,27),
 ('yacht','يخت فاخر',18000,true,28),
 ('galaxy','مجرة نكسورا',12000,true,29),
 ('phoenix','طائر العنقاء',8500,true,30),
 ('ring','خاتم ألماسي',2200,true,31),
 ('sports_car','سيارة رياضية',6500,true,32)
ON CONFLICT (code) DO UPDATE
SET title=EXCLUDED.title,
    diamond_price=EXCLUDED.diamond_price,
    is_active=EXCLUDED.is_active,
    sort_order=EXCLUDED.sort_order;
