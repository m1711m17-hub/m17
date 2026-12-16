ALTER TABLE public.posts
  ADD COLUMN IF NOT EXISTS capcut_search_query text;

COMMENT ON COLUMN public.posts.capcut_search_query IS
  'AI-generated search phrase for similar CapCut templates; not an exact original template URL.';
