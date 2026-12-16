// Best-effort extraction of a real CapCut template share URL from embedded video metadata.
// A CapCut export marker alone is NOT enough to identify the template.
const TEMPLATE_PATH = /^\/(?:tv2|t|template-detail|template)\/[A-Za-z0-9_-]{5,}(?:[/?#]|$)/i;

function validTemplateUrl(candidate) {
  try {
    const cleaned = String(candidate || '').replace(/\\\//g, '/').replace(/&amp;/g, '&').replace(/[),.;]+$/, '');
    const url = new URL(cleaned);
    if (url.protocol !== 'https:' || !/(^|\.)capcut\.com$/i.test(url.hostname)) return '';
    return TEMPLATE_PATH.test(url.pathname) ? url.href : '';
  } catch { return ''; }
}

export async function inspectCapCutExport(file) {
  if (!file || !/^video\//i.test(file.type || '')) return { isCapCut: false, templateUrl: '' };
  // MP4 metadata is commonly stored near the start (fast-start) or end (moov atom).
  // Limit inspection to 5 MB to avoid loading a full large video into memory on phones.
  const ranges = [file.slice(0, Math.min(file.size, 1024 * 1024))];
  if (file.size > 1024 * 1024) ranges.push(file.slice(Math.max(0, file.size - 4 * 1024 * 1024)));
  const parts = await Promise.all(ranges.map((part) => part.arrayBuffer()));
  const decoder = new TextDecoder('latin1');
  const utf16Decoder = new TextDecoder('utf-16le');
  const texts = [];
  for (const part of parts) {
    const bytes = new Uint8Array(part);
    texts.push(decoder.decode(bytes), utf16Decoder.decode(bytes));
  }
  const metadata = texts.join(' ');
  const isCapCut = /CapCut|com\.lemon\.lvoverseas|Jianying/i.test(metadata);
  // Some exports store URLs with escaped slashes or percent-encoding.
  const normalized = metadata
    .replace(/\\\\\//g, '/')
    .replace(/\\u002f/gi, '/')
    .replace(/&amp;/g, '&');
  const variants = [normalized];
  try { variants.push(decodeURIComponent(normalized)); } catch { /* malformed percent sequences */ }
  const candidates = variants.flatMap((value) => value.match(/https?:\/\/[^\s"'<>\\]+/gi) || []);
  for (const candidate of candidates) {
    const url = validTemplateUrl(candidate);
    if (url) return { isCapCut, templateUrl: url };
  }
  return { isCapCut, templateUrl: '' };
}
