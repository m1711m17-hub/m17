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
    return json({ error: "خدمة تحليل القوالب غير مهيأة على الخادم" }, 503);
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
    const content: any[] = [{
      type: "input_text",
      text: [
        "حلّل لقطات الفيديو المرفقة بصرياً لتحديد نوع المونتاج والقالب الأقرب الذي يمكن البحث عنه في مكتبة CapCut.",
        "لا تحاول تحديد القالب الأصلي ولا تخترع اسماً أو رابطاً. المطلوب عبارة بحث قصيرة باللغة الإنجليزية (3 إلى 6 كلمات) تصف أسلوب المونتاج والانتقالات والموضوع الظاهر، مع كلمات مفتاحية.",
        "استخدم الوصف واسم الملف كقرائن ثانوية فقط. لا تستنتج هوية الأشخاص أو أي صفات حساسة.",
        "أعد JSON فقط بالشكل: { \"query\": \"short English search phrase\", \"category\": \"one short category\", \"keywords\": [\"term1\", \"term2\", \"term3\"] }.",
        "إذا كانت اللقطات غير كافية، أنشئ عبارة بحث عامة مناسبة ولا تدّعِ أنها القالب الأصلي.",
        caption ? "وصف الناشر: " + caption : "",
        fileName ? "اسم الملف: " + fileName : "",
      ].filter(Boolean).join("\n"),
    }];
    for (const frame of frames) content.push({ type: "input_image", image_url: frame, detail: "low" });

    const aiRes = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "gpt-4.1-mini",
        input: [{ role: "user", content }],
        max_output_tokens: 180,
        store: false,
      }),
    });
    const result = await aiRes.json().catch(() => ({}));
    if (!aiRes.ok) {
      console.error("CapCut visual match API error", aiRes.status, result?.error?.code || result?.error?.type || "unknown");
      return json({ error: aiRes.status === 429 ? "تحليل الفيديو مشغول حالياً، حاول لاحقاً" : "تعذر تحليل شكل الفيديو" }, 502);
    }
    const output = typeof result.output_text === "string" ? result.output_text :
      (result.output || []).flatMap((item: any) => item.content || [])
        .filter((part: any) => part.type === "output_text").map((part: any) => part.text || "").join("\n");
    let parsed: any;
    try {
      const cleaned = output.trim().replace(/^\`\`\`(?:json)?/i, "").replace(/\`\`\`$/i, "").trim();
      parsed = JSON.parse(cleaned);
    } catch {
      return json({ error: "تعذر تجهيز كلمات البحث من تحليل الفيديو" }, 502);
    }
    const query = typeof parsed?.query === "string" ? parsed.query.replace(/[^\p{L}\p{N}\s-]/gu, "").trim().slice(0, 100) : "";
    if (query.length < 3) return json({ error: "لم يتم العثور على وصف بحث مناسب" }, 502);
    return json({
      query,
      category: typeof parsed.category === "string" ? parsed.category.slice(0, 40) : "",
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords.filter((x: unknown) => typeof x === "string").slice(0, 5) : [],
      exactTemplateFound: false,
    });
  } catch (error) {
    console.error("CapCut visual matcher error", error?.message || error);
    return json({ error: "حدث خطأ أثناء تحليل الفيديو" }, 500);
  }
});
