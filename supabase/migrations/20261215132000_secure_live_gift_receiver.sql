CREATE OR REPLACE FUNCTION nexora_private.send_nexora_gift(
  p_receiver_id uuid,
  p_gift_id uuid,
  p_quantity integer DEFAULT 1,
  p_live_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  uid uuid := auth.uid();
  g public.nexora_gifts%ROWTYPE;
  cost bigint;
  sender_balance bigint;
  tx uuid;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول' USING errcode = '42501';
  END IF;
  IF p_receiver_id IS NULL OR p_receiver_id = uid OR p_quantity < 1 OR p_quantity > 100 THEN
    RAISE EXCEPTION 'بيانات الهدية غير صحيحة';
  END IF;

  IF p_live_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.lives l
      WHERE l.id = p_live_id
        AND l.host_id = p_receiver_id
        AND l.status = 'live'
        AND l.last_ping > now() - interval '60 seconds'
    ) THEN
      RAISE EXCEPTION 'هذا البث غير متاح لاستقبال الهدايا';
    END IF;
    IF NOT public.live_member(p_live_id, uid) THEN
      RAISE EXCEPTION 'انضم إلى البث أولاً لإرسال الهدية';
    END IF;
  END IF;

  SELECT * INTO g FROM public.nexora_gifts
  WHERE id = p_gift_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الهدية غير متاحة';
  END IF;

  cost := g.diamond_price * p_quantity;
  INSERT INTO public.wallets(user_id) VALUES(uid), (p_receiver_id)
  ON CONFLICT(user_id) DO NOTHING;
  PERFORM 1 FROM public.wallets WHERE user_id = uid FOR UPDATE;
  SELECT diamonds INTO sender_balance FROM public.wallets WHERE user_id = uid;
  IF sender_balance < cost THEN
    RAISE EXCEPTION 'رصيد الماسات غير كافٍ';
  END IF;

  UPDATE public.wallets SET diamonds = diamonds - cost, updated_at = now()
  WHERE user_id = uid;
  UPDATE public.wallets SET diamonds = diamonds + cost, updated_at = now()
  WHERE user_id = p_receiver_id;

  INSERT INTO public.gift_transactions(sender_id, receiver_id, gift_id, live_id, quantity, total_diamonds)
  VALUES(uid, p_receiver_id, p_gift_id, p_live_id, p_quantity, cost)
  RETURNING id INTO tx;

  INSERT INTO public.wallet_ledger(user_id, entry_type, direction, diamonds, reference_id, description)
  VALUES
    (uid, 'gift_sent', 'debit', cost, tx, 'إرسال هدية: ' || g.title),
    (p_receiver_id, 'gift_received', 'credit', cost, tx, 'استلام هدية: ' || g.title);

  RETURN jsonb_build_object('ok', true, 'transaction_id', tx, 'diamonds_spent', cost);
END
$function$;
