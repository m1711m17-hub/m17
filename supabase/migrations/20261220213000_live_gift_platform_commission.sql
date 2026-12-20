CREATE TABLE IF NOT EXISTS nexora_private.platform_treasury (
  id smallint PRIMARY KEY CHECK (id = 1),
  diamonds bigint NOT NULL DEFAULT 0 CHECK (diamonds >= 0),
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO nexora_private.platform_treasury(id, diamonds)
VALUES (1, 0) ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS nexora_private.platform_commissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gift_transaction_id uuid NOT NULL UNIQUE REFERENCES public.gift_transactions(id) ON DELETE RESTRICT,
  sender_id uuid NOT NULL REFERENCES public.profiles(id),
  receiver_id uuid NOT NULL REFERENCES public.profiles(id),
  gross_diamonds bigint NOT NULL CHECK (gross_diamonds > 0),
  receiver_diamonds bigint NOT NULL CHECK (receiver_diamonds >= 0),
  commission_diamonds bigint NOT NULL CHECK (commission_diamonds >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (gross_diamonds = receiver_diamonds + commission_diamonds)
);
REVOKE ALL ON TABLE nexora_private.platform_treasury FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE nexora_private.platform_commissions FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION nexora_private.send_nexora_gift(
  p_receiver_id uuid,
  p_gift_id uuid,
  p_quantity integer DEFAULT 1,
  p_live_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
  uid uuid := auth.uid();
  g public.nexora_gifts%ROWTYPE;
  l public.lives%ROWTYPE;
  cost bigint;
  receiver_credit bigint;
  commission bigint := 0;
  sender_balance bigint;
  tx uuid;
BEGIN
  IF uid IS NULL THEN
    RAISE EXCEPTION 'يجب تسجيل الدخول' USING errcode = '42501';
  END IF;
  IF p_receiver_id IS NULL OR p_receiver_id = uid OR p_quantity IS NULL OR p_quantity < 1 OR p_quantity > 100 THEN
    RAISE EXCEPTION 'بيانات الهدية غير صحيحة';
  END IF;

  IF p_live_id IS NOT NULL THEN
    SELECT * INTO l
    FROM public.lives
    WHERE id = p_live_id
      AND status = 'live'
      AND last_ping > now() - interval '60 seconds'
    FOR SHARE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'هذا البث غير متاح لاستقبال الهدايا';
    END IF;

    IF public.is_blocked_between(l.host_id, uid)
       OR public.is_blocked_between(l.host_id, p_receiver_id) THEN
      RAISE EXCEPTION 'لا يمكن إرسال الهدية بسبب إعدادات الحظر';
    END IF;

    IF uid = l.host_id THEN
      IF NOT EXISTS (
        SELECT 1 FROM public.live_viewers v
        WHERE v.live_id = p_live_id
          AND v.user_id = p_receiver_id
          AND v.last_ping > now() - interval '30 seconds'
      ) THEN
        RAISE EXCEPTION 'اختر مشاهداً موجوداً في البث حالياً';
      END IF;
    ELSE
      IF p_receiver_id <> l.host_id THEN
        RAISE EXCEPTION 'المشاهد يستطيع إرسال الهدية إلى صاحب البث فقط';
      END IF;
      IF NOT public.live_member(p_live_id, uid) THEN
        RAISE EXCEPTION 'انضم إلى البث أولاً لإرسال الهدية';
      END IF;

      -- NEXORA keeps 30% only on viewer-to-host live gifts.
      receiver_credit := 0; -- calculated after gift price is known
    END IF;
  END IF;

  SELECT * INTO g FROM public.nexora_gifts
  WHERE id = p_gift_id AND is_active = true;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'الهدية غير متاحة';
  END IF;

  cost := g.diamond_price * p_quantity;
  receiver_credit := cost;
  IF p_live_id IS NOT NULL AND uid <> l.host_id AND p_receiver_id = l.host_id THEN
    receiver_credit := floor(cost * 70 / 100.0)::bigint;
    commission := cost - receiver_credit;
  END IF;

  INSERT INTO public.wallets(user_id) VALUES(uid), (p_receiver_id)
  ON CONFLICT(user_id) DO NOTHING;

  PERFORM 1
  FROM public.wallets
  WHERE user_id IN (uid, p_receiver_id)
  ORDER BY user_id
  FOR UPDATE;

  SELECT diamonds INTO sender_balance
  FROM public.wallets WHERE user_id = uid;
  IF sender_balance < cost THEN
    RAISE EXCEPTION 'رصيد الماسات غير كافٍ';
  END IF;

  UPDATE public.wallets
  SET diamonds = diamonds - cost, updated_at = now()
  WHERE user_id = uid;
  UPDATE public.wallets
  SET diamonds = diamonds + receiver_credit, updated_at = now()
  WHERE user_id = p_receiver_id;

  INSERT INTO public.gift_transactions(sender_id, receiver_id, gift_id, live_id, quantity, total_diamonds)
  VALUES(uid, p_receiver_id, p_gift_id, p_live_id, p_quantity, cost)
  RETURNING id INTO tx;

  INSERT INTO public.wallet_ledger(user_id, entry_type, direction, diamonds, reference_id, description)
  VALUES
    (uid, 'gift_sent', 'debit', cost, tx, 'إرسال هدية: ' || g.title),
    (p_receiver_id, 'gift_received', 'credit', receiver_credit, tx,
      'استلام هدية: ' || g.title ||
      CASE WHEN commission > 0 THEN ' (بعد عمولة نكسورا 30%)' ELSE '' END);

  IF commission > 0 THEN
    UPDATE nexora_private.platform_treasury
    SET diamonds = diamonds + commission, updated_at = now()
    WHERE id = 1;

    INSERT INTO nexora_private.platform_commissions
      (gift_transaction_id, sender_id, receiver_id, gross_diamonds, receiver_diamonds, commission_diamonds)
    VALUES (tx, uid, p_receiver_id, cost, receiver_credit, commission);
  END IF;

  RETURN jsonb_build_object(
    'ok', true,
    'transaction_id', tx,
    'diamonds_spent', cost,
    'diamonds_received', receiver_credit,
    'platform_commission', commission,
    'commission_percent', CASE WHEN commission > 0 THEN 30 ELSE 0 END
  );
END
$function$;

GRANT EXECUTE ON FUNCTION nexora_private.send_nexora_gift(uuid, uuid, integer, uuid) TO authenticated;
NOTIFY pgrst, 'reload schema';