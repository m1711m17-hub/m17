import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const openaiKey = Deno.env.get("OPENAI_API_KEY");
  if (!supabaseUrl || !supabaseAnonKey || !openaiKey) {
    return json({ error: "خدمة إنشاء الصور غير مهيأة على الخادم" }, 503);
  }

  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return json({ error: "سجّل الدخول أولاً" }, 401);

  try {
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: supabaseAnonKey, Authorization: auth },
    });
    if (!userRes.ok) return json({ error: "انتهت الجلسة، سجّل الدخول من جديد" }, 401);

    const body = await req.json().catch(() => ({}));
    const prompt = typeof body?.prompt === "string" ? body.prompt.trim().slice(0, 1200) : "";
    if (prompt.length < 3) return json({ error: "اكتب وصفاً أوضح للصورة" }, 400);

    const imageRes = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "gpt-image-1", prompt, size: "1024x1024", quality: "medium", n: 1 }),
    });
    const result = await imageRes.json().catch(() => ({}));
    if (!imageRes.ok) {
      console.error("NEXCHAT image API error", imageRes.status, result?.error?.code || result?.error?.type || "unknown");
      if (imageRes.status === 429) return json({ error: "تم تجاوز حد إنشاء الصور مؤقتاً، حاول لاحقاً" }, 429);
      if (imageRes.status === 401 || imageRes.status === 403) return json({ error: "مفتاح خدمة الصور غير صالح أو لا يملك صلاحية إنشاء الصور" }, 503);
      return json({ error: "تعذر إنشاء الصورة حالياً، حاول مرة أخرى" }, 502);
    }
    const image = result?.data?.[0]?.b64_json;
    if (typeof image !== "string" || !image) return json({ error: "لم تصل الصورة من مزود الخدمة" }, 502);
    return json({ image });
  } catch (error) {
    console.error("NEXCHAT image function error", error?.message || error);
    return json({ error: "حدث خطأ أثناء إنشاء الصورة" }, 500);
  }
});
