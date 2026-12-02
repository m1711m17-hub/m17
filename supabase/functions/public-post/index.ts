import { createClient } from "npm:@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "GET") return json({ error: "Method not allowed" }, 405);

  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return json({ error: "Invalid post id" }, 400);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) return json({ error: "Server configuration error" }, 500);

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await admin
    .from("posts")
    .select("id,body,media_url,media_type,created_at,is_hidden,author:profiles!posts_author_id_fkey(username,display_name,avatar_url,is_private)")
    .eq("id", id)
    .eq("is_hidden", false)
    .maybeSingle();

  if (error) {
    console.error("public-post lookup failed", error.message);
    return json({ error: "Unable to load post" }, 500);
  }
  if (!data || !data.author || data.author.is_private) {
    return json({ error: "Post unavailable" }, 404);
  }

  return json({
    post: {
      id: data.id,
      body: data.body,
      media_url: data.media_url,
      media_type: data.media_type,
      created_at: data.created_at,
      author: {
        username: data.author.username,
        display_name: data.author.display_name,
        avatar_url: data.author.avatar_url,
      },
    },
  });
});
