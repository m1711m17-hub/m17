CREATE OR REPLACE FUNCTION public.live_now()
RETURNS TABLE(id uuid, host_id uuid, title text, started_at timestamp with time zone, viewers integer)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
  SELECT l.id, l.host_id, l.title, l.started_at, public.live_viewer_count(l.id)
  FROM public.lives l
  WHERE l.status = 'live'
    AND l.last_ping > now() - interval '60 seconds'
    AND auth.uid() IS NOT NULL
    AND public.is_active()
    AND NOT public.is_blocked_between(l.host_id, auth.uid())
  ORDER BY l.started_at DESC
$function$;

CREATE OR REPLACE FUNCTION public.join_live(p_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := auth.uid();
  l public.lives;
  cap integer;
BEGIN
  IF me IS NULL OR NOT public.is_active() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;

  SELECT * INTO l FROM public.lives WHERE id = p_id;
  IF l.id IS NULL OR l.status <> 'live' OR l.last_ping <= now() - interval '60 seconds' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ended');
  END IF;

  IF l.host_id = me OR public.is_blocked_between(l.host_id, me) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;

  cap := CASE WHEN l.lk THEN 500 ELSE 6 END;
  IF NOT EXISTS (
    SELECT 1 FROM public.live_viewers
    WHERE live_id = p_id AND user_id = me AND last_ping > now() - interval '30 seconds'
  )
  AND (
    SELECT count(*) FROM public.live_viewers
    WHERE live_id = p_id AND user_id <> me AND last_ping > now() - interval '30 seconds'
  ) >= cap THEN
    RETURN jsonb_build_object('ok', false, 'error', 'full');
  END IF;

  INSERT INTO public.live_viewers(live_id, user_id, last_ping)
  VALUES (p_id, me, now())
  ON CONFLICT (live_id, user_id) DO UPDATE SET last_ping = now();

  RETURN jsonb_build_object('ok', true, 'host_id', l.host_id, 'title', l.title, 'lk', l.lk);
END
$function$;
