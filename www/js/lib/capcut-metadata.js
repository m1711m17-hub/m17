// Best-effort extraction of a real CapCut template share URL from embedded video metadata.
// A CapCut export marker alone is NOT enough to identify the template.
const TEMPLATE_PATH = /^\/(?:t|template-detail|template)\/[A-Za-z0-9_-]{5,}(?:[/?#]|$)/i;

function decodeCandidate(value) {
  return String(value || '').replace(/\\u002[fF]/g, '/').replace(/\\u003[aA]/g, ':')
    .replace(/&amp;/g, '&').replace(/\\x2[fF]/g, '/').trim();
}

function validTemplateUrl(candidate) {
  try {
    const url = new URL(decodeCandidate(candidate));
    if (url.protocol !== 'https:' || !/(^|\.)capcut\.com$/i.test(url.hostname)) return '';
    if (!TEMPLATE_PATH.test(url.pathname)) return '';
    return url.href;
  } catch { return ''; }
}

export async function inspectCapCutExport(file) {
  if (!file || !/^video\//i.test(file.type || '')) return { isCapCut: false, templateUrl: '' };
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  // Read metadata text in both common MP4 encodings. Do not upload or transmit the file here.
  let ascii = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    ascii += b >= 32 && b <= 126 ? String.fromCharCode(b) : ' ';
  }
  let utf16 = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const b = bytes[i], hi = bytes[i + 1];
    utf16 += hi === 0 && b >= 32 && b <= 126 ? String.fromCharCode(b) : ' ';
  }
  const metadata = ascii + ' ' + utf16;
  const isCapCut = /CapCut|com\.lemon\.lvoverseas|Jianying/i.test(metadata);
  const candidates = metadata.match(/https?:(?:\\\/\\\/|\/\/)[^\s"'<>\\]+/gi) || [];
  for (const raw of candidates) {
    const normalized = raw.replace(/\\\//g, '/').replace(/[),.;]+$/, '');
    const url = validTemplateUrl(normalized);
    if (url) return { isCapCut, templateUrl: url };
  }
  return { isCapCut, templateUrl: '' };
}
