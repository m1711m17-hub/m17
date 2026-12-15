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

CREATE OR REPLACE FUNCTION public.live_viewer_list(p_live_id uuid)
RETURNS TABLE(user_id uuid, username text, display_name text, avatar_url text)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT p.id, p.username, p.display_name, p.avatar_url
  FROM public.lives l
  JOIN public.live_viewers v ON v.live_id = l.id
  JOIN public.profiles p ON p.id = v.user_id
  WHERE l.id = p_live_id
    AND l.host_id = auth.uid()
    AND l.status = 'live'
    AND l.last_ping > now() - interval '60 seconds'
    AND v.last_ping > now() - interval '30 seconds'
    AND NOT public.is_blocked_between(l.host_id, v.user_id)
  ORDER BY v.last_ping DESC
$function$;

REVOKE ALL ON FUNCTION public.live_viewer_list(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.live_viewer_list(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION nexora_private.send_nexora_gift(uuid, uuid, integer, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION nexora_private.verify_live_gift(
  p_transaction_id uuid,
  p_live_id uuid,
  p_sender_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.gift_transactions gt
      JOIN public.lives l ON l.id = gt.live_id
      WHERE gt.id = p_transaction_id
        AND gt.live_id = p_live_id
        AND gt.sender_id = p_sender_id
        AND l.status = 'live'
        AND l.last_ping > now() - interval '60 seconds'
        AND public.live_member(p_live_id, auth.uid())
    );
$$;

NOTIFY pgrst, 'reload schema';
