-- NEXORA PRO: optional CapCut template link for video posts
ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS capcut_template_url text;

COMMENT ON COLUMN public.posts.capcut_template_url IS
  'Optional HTTPS CapCut template share URL displayed as a try-template action on reels.';
