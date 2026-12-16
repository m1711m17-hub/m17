// Best-effort detection of CapCut exports and embedded, verifiable template share links.
// A CapCut export marker or a bare project ID is NOT enough to invent a template URL.
const TEMPLATE_PATHS = [
  /^\/(?:tv2|t)\/[A-Za-z0-9_-]{5,}(?:[/?#]|$)/i,
  /^\/template-detail\/[A-Za-z0-9_-]{8,}(?:[/?#]|$)/i,
  /^\/template\/[A-Za-z0-9_-]{8,}(?:[/?#]|$)/i,
  /^\/templates?\/[A-Za-z0-9_-]{8,}(?:[/?#]|$)/i
];

function normalizeCandidate(value) {
  return String(value || '')
    .replace(/\\\\\//g, '/')
    .replace(/\\u002f/gi, '/')
    .replace(/&amp;/gi, '&')
    .replace(/[\\s"'<>]+$/g, '')
    .replace(/[),.;]+$/g, '');
}

function validTemplateUrl(candidate) {
  try {
    const cleaned = normalizeCandidate(candidate);
    const url = new URL(cleaned);
    const host = url.hostname.toLowerCase();
    const capcutHost = host === 'capcut.com' || host.endsWith('.capcut.com');
    const shareHost = host === 'mobile.capcutshare.com';
    if (url.protocol !== 'https:' || (!capcutHost && !shareHost)) return '';
    const path = url.pathname.replace(/\\/{2,}/g, '/');
    const validPath = shareHost
      ? /^\\/s\\/[A-Za-z0-9_-]{5,}(?:[/?#]|$)/i.test(path)
      : TEMPLATE_PATHS.some((re) => re.test(path));
    if (!validPath) return '';
    url.hash = '';
    return url.href;
  } catch { return ''; }
}

function extractUrls(text) {
  const variants = [text];
  let decoded = text;
  // CapCut metadata may store escaped JSON or URL-encoded share links.
  for (let i = 0; i < 2; i++) {
    try {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
      variants.push(decoded);
    } catch { break; }
  }
  return variants.flatMap((value) => value.match(/https?:\\/\\/[^\\s"'<>\\\\]+/gi) || []);
}

export async function inspectCapCutExport(file) {
  if (!file || !/^video\\//i.test(file.type || '')) return { isCapCut: false, templateUrl: '', evidence: '' };

  // Scan the complete selected file in bounded chunks. MP4 metadata (including
  // the moov atom) is not guaranteed to be at the beginning or end of the file.
  // Small overlap preserves markers and URLs split across chunk boundaries.
  const CHUNK = 2 * 1024 * 1024;
  const OVERLAP = 64 * 1024;
  const latin = new TextDecoder('latin1');
  const utf16 = new TextDecoder('utf-16le');
  const rules = [
    { name: 'CapCut marker', re: /CapCut/i },
    { name: 'CapCut Android package', re: /com\\.lemon\\.lvoverseas/i },
    { name: 'Jianying marker', re: /Jianying/i },
    { name: 'CapCut desktop product record', re: /["']product["']\\s*:\\s*["']vicut["']/i },
    { name: 'CapCut edit record', re: /is_use_ai_(?:video|image)_generation|is_aimusic_mv/i }
  ];
  let evidence = null;
  let carryLatin = '', carryUtf16 = '';
  let templateUrl = '';

  for (let offset = 0; offset < file.size; offset += CHUNK - OVERLAP) {
    const end = Math.min(file.size, offset + CHUNK);
    const bytes = new Uint8Array(await file.slice(offset, end).arrayBuffer());
    const latinText = carryLatin + latin.decode(bytes);
    const utf16Text = carryUtf16 + utf16.decode(bytes);
    const combined = latinText + ' ' + utf16Text;
    if (!evidence) evidence = rules.find((rule) => rule.re.test(combined)) || null;
    for (const candidate of extractUrls(combined)) {
      templateUrl = validTemplateUrl(candidate);
      if (templateUrl) break;
    }
    if (templateUrl) break;
    carryLatin = latinText.slice(-OVERLAP);
    carryUtf16 = utf16Text.slice(-OVERLAP);
    if (end >= file.size) break;
  }

  return {
    isCapCut: !!evidence || !!templateUrl,
    templateUrl,
    evidence: evidence?.name || (templateUrl ? 'CapCut template share URL' : '')
  };
}
