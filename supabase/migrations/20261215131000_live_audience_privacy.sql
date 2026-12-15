ALTER TABLE public.lives
  ADD COLUMN audience text NOT NULL DEFAULT 'public'
  CHECK (audience IN ('public','followers'));

DROP POLICY IF EXISTS lives_read ON public.lives;
CREATE POLICY lives_read ON public.lives
FOR SELECT TO authenticated
USING (
  host_id = (SELECT auth.uid())
  OR (
    status = 'live'
    AND last_ping > now() - interval '60 seconds'
    AND NOT public.is_blocked_between(host_id, (SELECT auth.uid()))
    AND (
      audience = 'public'
      OR (
        audience = 'followers'
        AND EXISTS (
          SELECT 1 FROM public.follows f
          WHERE f.follower_id = (SELECT auth.uid())
            AND f.following_id = lives.host_id
        )
      )
    )
  )
);

DROP FUNCTION IF EXISTS public.start_live(text);
CREATE FUNCTION public.start_live(p_title text, p_audience text DEFAULT 'public')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  me uuid := auth.uid();
  lid uuid;
  nm text;
  audience_value text := CASE WHEN p_audience = 'followers' THEN 'followers' ELSE 'public' END;
BEGIN
  IF me IS NULL OR NOT public.is_active() THEN
    RAISE EXCEPTION 'غير مسموح';
  END IF;
  IF NOT public.feature_on('live') THEN
    RAISE EXCEPTION 'البث المباشر متوقف حالياً';
  END IF;

  UPDATE public.lives SET status = 'ended', ended_at = now()
  WHERE host_id = me AND status = 'live';

  INSERT INTO public.lives(host_id, title, audience)
  VALUES (me, left(coalesce(trim(p_title), ''), 100), audience_value)
  RETURNING id INTO lid;

  SELECT display_name INTO nm FROM public.profiles WHERE id = me;
  INSERT INTO public.notifications(user_id, actor_id, type, title, body)
  SELECT f.follower_id, me, 'live', '🔴 بث مباشر الآن',
    coalesce(nm, '') || ' بدأ بثاً مباشراً'
      || CASE WHEN length(trim(coalesce(p_title, ''))) > 0
         THEN ': ' || left(trim(p_title), 60) ELSE '' END
  FROM public.follows f
  WHERE f.following_id = me
    AND NOT public.is_blocked_between(f.follower_id, me)
  LIMIT 500;

  RETURN jsonb_build_object('ok', true, 'id', lid);
END
$function$;

REVOKE ALL ON FUNCTION public.start_live(text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.start_live(text, text) TO authenticated;

CREATE OR REPLACE FUNCTION public.live_now()
RETURNS TABLE(id uuid, host_id uuid, title text, started_at timestamp with time zone, viewers integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT l.id, l.host_id, l.title, l.started_at, public.live_viewer_count(l.id)
  FROM public.lives l
  WHERE l.status = 'live' AND l.last_ping > now() - interval '60 seconds'
    AND auth.uid() IS NOT NULL AND public.is_active()
    AND NOT public.is_blocked_between(l.host_id, auth.uid())
    AND (l.audience = 'public' OR EXISTS (
      SELECT 1 FROM public.follows f
      WHERE f.follower_id = auth.uid() AND f.following_id = l.host_id
    ))
  ORDER BY l.started_at DESC
$function$;

CREATE OR REPLACE FUNCTION public.join_live(p_id uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE me uuid := auth.uid(); l public.lives; cap integer;
BEGIN
  IF me IS NULL OR NOT public.is_active() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;
  SELECT * INTO l FROM public.lives WHERE id = p_id;
  IF l.id IS NULL OR l.status <> 'live' OR l.last_ping <= now() - interval '60 seconds' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'ended');
  END IF;
  IF l.host_id = me OR public.is_blocked_between(l.host_id, me)
     OR (l.audience = 'followers' AND NOT EXISTS (
       SELECT 1 FROM public.follows f WHERE f.follower_id = me AND f.following_id = l.host_id
     )) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'forbidden');
  END IF;
  cap := CASE WHEN l.lk THEN 500 ELSE 6 END;
  IF NOT EXISTS (SELECT 1 FROM public.live_viewers WHERE live_id = p_id AND user_id = me AND last_ping > now() - interval '30 seconds')
     AND (SELECT count(*) FROM public.live_viewers WHERE live_id = p_id AND user_id <> me AND last_ping > now() - interval '30 seconds') >= cap THEN
    RETURN jsonb_build_object('ok', false, 'error', 'full');
  END IF;
  INSERT INTO public.live_viewers(live_id, user_id, last_ping) VALUES (p_id, me, now())
  ON CONFLICT (live_id, user_id) DO UPDATE SET last_ping = now();
  RETURN jsonb_build_object('ok', true, 'host_id', l.host_id, 'title', l.title, 'lk', l.lk);
END
$function$;
