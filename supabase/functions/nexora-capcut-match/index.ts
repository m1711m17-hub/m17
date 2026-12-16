import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const MODEL = "@cf/qwen/qwen3.8-27b";
const PROMPT = [
  "حلّل لقطات الفيديو المرفقة بصرياً لتحديد نوع المونتاج والقالب الأقرب الذي يمكن البحث عنه في مكتبة CapCut.",
  "لا تحاول تحديد القالب الأصلي ولا تخترع اسماً أو رابطاً. المطلوب عبارة بحث قصيرة باللغة الإنجليزية (3 إلى 6 كلمات) تصف أسلوب المونتاج والانتقالات والموضوع الظاهر، مع كلمات مفتاحية.",
  "استخدم الوصف واسم الملف كقرائن ثانوية فقط. لا تستنتج هوية الأشخاص أو أي صفات حساسة.",
  "أعد JSON فقط بالشكل: { \"query\": \"short English search phrase\", \"category\": \"one short category\", \"keywords\": [\"term1\", \"term2\", \"term3\"] }.",
  "إذا كانت اللقطات غير كافية، أنشئ عبارة بحث عامة مناسبة ولا تدّعِ أنها القالب الأصلي.",
];

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const accountId = Deno.env.get("CLOUDFLARE_ACCOUNT_ID");
  const cloudflareToken = Deno.env.get("CLOUDFLARE_API_TOKEN");

  if (!supabaseUrl || !supabaseAnonKey) {
    return json({ error: "خدمة تحليل القوالب غير مهيأة على الخادم" }, 503);
  }
  if (!accountId || !/^[a-f0-9]{32}$/i.test(accountId) || !cloudflareToken) {
    return json({ error: "يلزم إعداد اتصال Cloudflare Workers AI على الخادم" }, 503);
  }

  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return json({ error: "سجّل الدخول أولاً" }, 401);

  try {
    const userRes = await fetch(`${supabaseUrl}/auth/v1/user`, {
      headers: { apikey: supabaseAnonKey, Authorization: auth },
    });
    if (!userRes.ok) return json({ error: "انتهت الجلسة، سجّل الدخول من جديد" }, 401);

    const body = await req.json().catch(() => ({}));
    const frames = Array.isArray(body?.frames) ? body.frames.slice(0, 3) : [];
    if (!frames.length || frames.some((frame: unknown) =>
      typeof frame !== "string" ||
      !/^data:image\/(?:jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/.test(frame) ||
      frame.length > 360_000
    )) return json({ error: "صور معاينة الفيديو غير صالحة" }, 400);

    const caption = typeof body?.caption === "string" ? body.caption.slice(0, 500) : "";
    const fileName = typeof body?.fileName === "string" ? body.fileName.slice(0, 100) : "";
    const prompt = [
      ...PROMPT,
      caption ? "وصف الناشر: " + caption : "",
      fileName ? "اسم الملف: " + fileName : "",
    ].filter(Boolean).join("\n");
    const content: any[] = [{ type: "text", text: prompt }];
    for (const frame of frames) {
      content.push({ type: "image_url", image_url: { url: frame } });
    }

    const aiRes = await fetch(
      `https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${MODEL}`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${cloudflareToken}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content }],
          max_tokens: 180,
          temperature: 0.1,
        }),
      },
    );
    const result = await aiRes.json().catch(() => ({}));
    if (!aiRes.ok || result?.success === false) {
      const code = result?.errors?.[0]?.code || result?.error?.code || "unknown";
      console.error("Cloudflare Workers AI CapCut matcher error", aiRes.status, code);
      if (aiRes.status === 401 || aiRes.status === 403) {
        return json({ error: "تعذر الاتصال بخدمة التحليل؛ تحقق من صلاحية رمز Cloudflare" }, 503);
      }
      if (aiRes.status === 429) return json({ error: "خدمة التحليل مشغولة حالياً، حاول لاحقاً" }, 502);
      return json({ error: "تعذر تحليل شكل الفيديو حالياً" }, 502);
    }

    const output = typeof result?.result?.response === "string" ? result.result.response :
      typeof result?.result?.choices?.[0]?.message?.content === "string" ? result.result.choices[0].message.content :
      typeof result?.response === "string" ? result.response : "";
    let parsed: any;
    try {
      const cleaned = output.trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
      parsed = JSON.parse(cleaned);
    } catch {
      console.error("Cloudflare Workers AI returned invalid CapCut search JSON");
      return json({ error: "تعذر تجهيز كلمات البحث من تحليل الفيديو" }, 502);
    }

    const query = typeof parsed?.query === "string"
      ? parsed.query.replace(/[^\p{L}\p{N}\s-]/gu, "").trim().slice(0, 100)
      : "";
    if (query.length < 3) return json({ error: "لم يتم العثور على وصف بحث مناسب" }, 502);

    return json({
      query,
      category: typeof parsed.category === "string" ? parsed.category.slice(0, 40) : "",
      keywords: Array.isArray(parsed.keywords)
        ? parsed.keywords.filter((x: unknown) => typeof x === "string").slice(0, 5)
        : [],
      exactTemplateFound: false,
      provider: "cloudflare-workers-ai",
    });
  } catch (error) {
    console.error("CapCut visual matcher error", error?.message || error);
    return json({ error: "حدث خطأ أثناء تحليل الفيديو" }, 500);
  }
});
