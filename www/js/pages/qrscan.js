// Scan a NEXORA QR code with the camera (or from a picture) and open the profile / post it points to.
import { h, icon, toast } from '../lib/dom.js';
import { decodeQR } from '../lib/qrdecode.js';
import { postLinkRe, postIdOfMatch } from '../lib/postlink.js';

export function parseScanned(text) {
  const t = String(text || '').trim();
  let m = /^https?:\/\/m1711m17-hub\.github\.io\/m17\/u\/\?([a-z0-9_]{1,30})$/i.exec(t) || /^com\.m17\.social:\/\/u\/([a-z0-9_]{1,30})$/i.exec(t);
  if (m) return { type: 'user', username: m[1].toLowerCase() };
  m = postLinkRe().exec(t);
  if (m) { const id = postIdOfMatch(m); if (id) return { type: 'post', id }; }
  return null;
}

const grayOf = (data, n) => { const g = new Uint8Array(n); for (let i = 0, j = 0; i < n; i++, j += 4) g[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8; return g; };
function decodeCanvas(ctx, w, h) { const img = ctx.getImageData(0, 0, w, h); return decodeQR(grayOf(img.data, w * h), w, h); }

export function openScanner({ onDone } = {}) {
  let stream = null, raf = 0, closed = false, busy = false, last = 0;
  const video = h('video', { class: 'qs-video', playsinline: true, muted: true, autoplay: true });
  video.muted = true;
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
  const msg = h('div', { class: 'qs-msg' }, 'وجّه الكاميرا نحو رمز NEXORA');
  const file = h('input', { type: 'file', accept: 'image/*', hidden: true });
  const root = h('div', { class: 'qr-scan', role: 'dialog', 'aria-label': 'مسح الباركود' },
    video,
    h('div', { class: 'qs-mask' }, h('div', { class: 'qs-box' }, h('i', { class: 'a' }), h('i', { class: 'b' }), h('i', { class: 'c' }), h('i', { class: 'd' }), h('span', { class: 'qs-line' }))),
    h('div', { class: 'qs-top' }, h('button', { class: 'qs-close', type: 'button', 'aria-label': 'إغلاق', onclick: () => close() }, icon('close', 22)), h('b', null, 'امسح الباركود')),
    h('div', { class: 'qs-bottom' }, msg, h('button', { class: 'qs-pick', type: 'button', onclick: () => file.click() }, icon('image', 18), 'اختيار صورة من المعرض')),
    file);
  function close() { if (closed) return; closed = true; cancelAnimationFrame(raf); try { stream?.getTracks().forEach((t) => t.stop()); } catch {} video.srcObject = null; root.remove(); }
  root.addEventListener('m17:back', () => close());
  function handle(text) {
    const p = parseScanned(text);
    if (!p) { msg.textContent = 'هذا الرمز ليس رمز NEXORA'; msg.classList.add('bad'); setTimeout(() => { msg.classList.remove('bad'); msg.textContent = 'وجّه الكاميرا نحو رمز NEXORA'; }, 1800); return false; }
    try { navigator.vibrate?.(50); } catch {}
    close(); onDone?.();
    location.hash = p.type === 'user' ? '#/u/' + p.username : '#/post/' + p.id;
    return true;
  }
  function loop(ts) {
    if (closed) return; raf = requestAnimationFrame(loop);
    if (busy || ts - last < 140 || video.readyState < 2 || !video.videoWidth) return; last = ts; busy = true;
    try {
      const k = Math.min(1, 640 / video.videoWidth), w = Math.round(video.videoWidth * k), hh = Math.round(video.videoHeight * k);
      canvas.width = w; canvas.height = hh; ctx.drawImage(video, 0, 0, w, hh);
      const text = decodeCanvas(ctx, w, hh); if (text !== null) handle(text);
    } catch (e) { console.warn('[qr scan]', e); }
    busy = false;
  }
  file.addEventListener('change', async () => {
    const f = file.files?.[0]; file.value = ''; if (!f) return;
    try {
      const bmp = await createImageBitmap(f); let text = null;
      for (const maxW of [1000, 640, 1500]) { const k = Math.min(1, maxW / bmp.width), w = Math.round(bmp.width * k), hh = Math.round(bmp.height * k); canvas.width = w; canvas.height = hh; ctx.drawImage(bmp, 0, 0, w, hh); text = decodeCanvas(ctx, w, hh); if (text !== null) break; }
      if (text === null) { msg.textContent = 'ما لقيت باركود بهالصورة'; msg.classList.add('bad'); return; }
      handle(text);
    } catch (e) { toast('تعذّر قراءة الصورة', 'err'); }
  });
  document.body.append(root);
  (async () => {
    if (!navigator.mediaDevices?.getUserMedia) { msg.textContent = 'الكاميرا غير مدعومة هنا. اختر صورة من المعرض.'; msg.classList.add('bad'); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      if (closed) { stream.getTracks().forEach((t) => t.stop()); return; }
      video.srcObject = stream; await video.play().catch(() => {}); raf = requestAnimationFrame(loop);
    } catch (e) { msg.textContent = 'تعذّر فتح الكاميرا. اسمح للتطبيق باستخدام الكاميرا أو اختر صورة من المعرض.'; msg.classList.add('bad'); }
  })();
  return close;
}
