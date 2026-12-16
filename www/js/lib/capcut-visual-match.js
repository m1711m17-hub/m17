import { SUPABASE_URL, SUPABASE_KEY } from '../config.js';

function waitFor(target, event, timeout = 12000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => done(new Error('انتهت مهلة قراءة الفيديو')), timeout);
    const done = (error) => {
      clearTimeout(timer);
      target.removeEventListener(event, onReady);
      target.removeEventListener('error', onError);
      error ? reject(error) : resolve();
    };
    const onReady = () => done();
    const onError = () => done(new Error('تعذر قراءة لقطات الفيديو'));
    target.addEventListener(event, onReady, { once: true });
    target.addEventListener('error', onError, { once: true });
  });
}

async function captureFrames(file) {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;
  try {
    await waitFor(video, 'loadedmetadata');
    const duration = Number(video.duration);
    if (!Number.isFinite(duration) || duration <= 0 || !video.videoWidth || !video.videoHeight) {
      throw new Error('تعذر تحديد مدة الفيديو أو أبعاده');
    }
    const times = [...new Set([duration * 0.16, duration * 0.5, Math.max(0, duration * 0.84)])];
    const canvas = document.createElement('canvas');
    const scale = Math.min(512 / video.videoWidth, 512 / video.videoHeight, 1);
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('تعذر تجهيز معاينة الفيديو');
    const frames = [];
    for (const time of times) {
      if (Math.abs(video.currentTime - time) > 0.08) {
        const seek = waitFor(video, 'seeked');
        video.currentTime = Math.min(Math.max(0, time), Math.max(0, duration - 0.05));
        await seek;
      }
      context.drawImage(video, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.58);
      if (!dataUrl || dataUrl.length < 100) throw new Error('تعذر استخراج لقطة من الفيديو');
      frames.push(dataUrl);
    }
    return frames;
  } finally {
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

export async function suggestCapCutSearch(file, { accessToken, caption = '' } = {}) {
  if (!file || !/^video\\//i.test(file.type || '')) throw new Error('الملف ليس فيديو');
  if (!accessToken) throw new Error('سجّل الدخول لتحليل الفيديو');
  const frames = await captureFrames(file);
  const response = await fetch(SUPABASE_URL + '/functions/v1/nexora-capcut-match', {
    method: 'POST',
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: 'Bearer ' + accessToken,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      frames,
      caption: String(caption || '').slice(0, 500),
      fileName: String(file.name || '').slice(0, 100),
    }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'تعذر تحليل شكل الفيديو');
  if (typeof data.query !== 'string' || !data.query.trim()) throw new Error('لم نحصل على كلمات بحث مناسبة');
  return { query: data.query.trim(), category: data.category || '', keywords: data.keywords || [] };
}

function fallbackCopy(value) {
  try {
    const input = document.createElement('textarea');
    input.value = value;
    input.setAttribute('readonly', '');
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.append(input);
    input.select();
    document.execCommand('copy');
    input.remove();
  } catch {}
}

export function openCapCutTemplateSearch(query) {
  const terms = String(query || '').trim();
  if (terms) {
    try {
      const copied = navigator.clipboard?.writeText(terms);
      if (copied && typeof copied.catch === 'function') copied.catch(() => fallbackCopy(terms));
      else if (!copied) fallbackCopy(terms);
    } catch { fallbackCopy(terms); }
  }
  const url = 'https://www.capcut.com/template';
  try {
    const browser = window.Capacitor?.Plugins?.Browser;
    if (browser?.open) {
      Promise.resolve(browser.open({ url })).catch(() => { window.location.href = url; });
    } else window.location.href = url;
  } catch { window.location.href = url; }
}
