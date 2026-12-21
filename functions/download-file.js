export async function onRequest() {
  const source = "https://github.com/m1711m17-hub/m17/releases/download/nexora-latest/NEXORA.apk";
  const upstream = await fetch(source, { redirect: "follow" });

  if (!upstream.ok || !upstream.body) {
    return new Response("تعذر جلب ملف NEXORA حالياً. حاول مرة أخرى لاحقاً.", {
      status: 502,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
    });
  }

  const headers = new Headers();
  headers.set("content-type", "application/vnd.android.package-archive");
  headers.set("content-disposition", 'attachment; filename="NEXORA.apk"');
  headers.set("cache-control", "public, max-age=300");
  const length = upstream.headers.get("content-length");
  if (length) headers.set("content-length", length);

  return new Response(upstream.body, { status: 200, headers });
}
