CREATE OR REPLACE FUNCTION public.send_nexora_gift(
  p_receiver_id uuid,
  p_gift_id uuid,
  p_quantity integer DEFAULT 1,
  p_live_id uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE sql
SECURITY INVOKER
SET search_path TO 'public'
AS $function$
  SELECT nexora_private.send_nexora_gift(
    p_receiver_id,
    p_gift_id,
    p_quantity,
    p_live_id
  );
$function$;

REVOKE ALL ON FUNCTION public.send_nexora_gift(uuid, uuid, integer, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.send_nexora_gift(uuid, uuid, integer, uuid) TO authenticated;

GRANT USAGE ON SCHEMA nexora_private TO authenticated;
GRANT EXECUTE ON FUNCTION nexora_private.send_nexora_gift(uuid, uuid, integer, uuid) TO authenticated;
