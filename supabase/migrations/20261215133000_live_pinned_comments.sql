ALTER TABLE public.lives
  ADD COLUMN pinned_comment_id bigint
  REFERENCES public.live_comments(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.pin_live_comment(p_live_id uuid, p_comment_id bigint DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  IF auth.uid() IS NULL OR NOT public.is_active() THEN
    RAISE EXCEPTION 'غير مسموح';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.lives
    WHERE id = p_live_id AND host_id = auth.uid() AND status = 'live'
  ) THEN
    RAISE EXCEPTION 'هذه الصلاحية لصاحب البث فقط';
  END IF;
  IF p_comment_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.live_comments
    WHERE id = p_comment_id AND live_id = p_live_id
  ) THEN
    RAISE EXCEPTION 'التعليق غير موجود في هذا البث';
  END IF;
  UPDATE public.lives SET pinned_comment_id = p_comment_id WHERE id = p_live_id;
  RETURN true;
END
$function$;

REVOKE ALL ON FUNCTION public.pin_live_comment(uuid, bigint) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pin_live_comment(uuid, bigint) TO authenticated;
