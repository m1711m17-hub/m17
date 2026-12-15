INSERT INTO public.nexora_gifts(code,title,diamond_price,is_active,sort_order)
VALUES
 ('coffee','قهوة',15,true,6),
 ('chocolate','شوكولا',25,true,7),
 ('teddy','دبدوب',75,true,8),
 ('cake','كعكة',150,true,9),
 ('bouquet','باقة ورود',250,true,10),
 ('balloon','بالونات',300,true,11),
 ('music','نوتة موسيقية',400,true,12),
 ('butterfly','فراشة',600,true,13),
 ('rainbow','قوس قزح',750,true,14),
 ('diamond','ماسة فاخرة',1000,true,15),
 ('fireworks','ألعاب نارية',1200,true,16),
 ('trophy','كأس ذهبي',2000,true,17),
 ('car','سيارة فاخرة',5000,true,18),
 ('lion','الأسد الملكي',10000,true,19),
 ('whale','الحوت الأزرق',15000,true,20),
 ('plane','طائرة خاصة',25000,true,21),
 ('castle','قصر ملكي',50000,true,22)
ON CONFLICT (code) DO UPDATE
SET title=EXCLUDED.title, diamond_price=EXCLUDED.diamond_price,
    is_active=EXCLUDED.is_active, sort_order=EXCLUDED.sort_order;
