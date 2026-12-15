CREATE OR REPLACE FUNCTION nexora_private.verify_live_gift(
  p_transaction_id uuid,
  p_live_id uuid,
  p_sender_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT
    auth.uid() IS NOT NULL
    AND EXISTS (
      SELECT 1
      FROM public.gift_transactions gt
      WHERE gt.id = p_transaction_id
        AND gt.live_id = p_live_id
        AND gt.sender_id = p_sender_id
        AND gt.receiver_id = auth.uid()
    );
$$;

REVOKE ALL ON FUNCTION nexora_private.verify_live_gift(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA nexora_private TO authenticated;
GRANT EXECUTE ON FUNCTION nexora_private.verify_live_gift(uuid, uuid, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.verify_live_gift(
  p_transaction_id uuid,
  p_live_id uuid,
  p_sender_id uuid
)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = 'public'
AS $$
  SELECT nexora_private.verify_live_gift(p_transaction_id, p_live_id, p_sender_id);
$$;

REVOKE ALL ON FUNCTION public.verify_live_gift(uuid, uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.verify_live_gift(uuid, uuid, uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
