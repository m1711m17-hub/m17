// Best-effort detection of CapCut exports and real CapCut template URLs.
// Generic FFmpeg/Lavf tags are not proof of CapCut.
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
  if (!file || !/^video\//i.test(file.type || '')) return { isCapCut: false, templateUrl: '', evidence: '' };
  // Metadata may be at the start or in a moov atom near the end.
  // Bounded reads avoid loading a large video into memory on phones.
  const headSize = Math.min(file.size, 2 * 1024 * 1024);
  const windows = [file.slice(0, headSize)];
  if (file.size > headSize) windows.push(file.slice(Math.max(headSize, file.size - 16 * 1024 * 1024)));
  const latin = new TextDecoder('latin1');
  const utf16 = new TextDecoder('utf-16le');
  const texts = [];
  for (const part of windows) {
    const bytes = new Uint8Array(await part.arrayBuffer());
    texts.push(latin.decode(bytes), utf16.decode(bytes));
  }
  const metadata = texts.join(' ').replace(/\\\\\//g, '/').replace(/\\u002f/gi, '/').replace(/&amp;/g, '&');
  // CapCut mobile/package and desktop edit-record fingerprints.
  // "Lavf" by itself is deliberately excluded: many apps use FFmpeg.
  const rules = [
    { name: 'CapCut marker', re: /CapCut/i },
    { name: 'CapCut Android package', re: /com\.lemon\.lvoverseas/i },
    { name: 'Jianying marker', re: /Jianying/i },
    { name: 'CapCut desktop product record', re: /["']product["']\s*:\s*["']vicut["']/i },
    { name: 'CapCut edit record', re: /is_use_ai_(?:video|image)_generation|is_aimusic_mv/i }
  ];
  const evidence = rules.find(rule => rule.re.test(metadata));
  const isCapCut = !!evidence;
  const variants = [metadata];
  try { variants.push(decodeURIComponent(metadata)); } catch { /* malformed percent sequences */ }
  const candidates = variants.flatMap(value => value.match(/https?:\/\/[^\s"'<>\\]+/gi) || []);
  for (const candidate of candidates) {
    const url = validTemplateUrl(candidate);
    if (url) return { isCapCut, templateUrl: url, evidence: evidence?.name || '' };
  }
  return { isCapCut, templateUrl: '', evidence: evidence?.name || '' };
}
