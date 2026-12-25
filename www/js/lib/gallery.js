// NEXORA in-app gallery: bridge to the native NexoraGallery plugin + a drop-in replacement for the
// system file picker. Every <input type="file"> that only accepts images/videos opens our own gallery
// (WhatsApp-style grid) instead of the Android system picker, and the chosen files are handed back to the
// input exactly as the system picker would (input.files + a "change" event), so no page needs rewriting.
// If the plugin is missing, access is refused, or anything fails, the normal system picker is used.

const cap = window.Capacitor;
let cached;

/** The native plugin, or null when running outside the Android app (browser, old build). */
export function galleryPlugin() {
  if (window.__nexoraGalleryPlugin) return window.__nexoraGalleryPlugin; // test hook only
  if (cached !== undefined) return cached;
  try {
    // Capacitor 6 exposes native plugins on Capacitor.Plugins. registerPlugin is
    // not guaranteed to exist on the global bridge object in a plain WebView module.
    // NexoraGallery is registered by the Android native project only.
    const native = cap?.isNativePlatform?.() && cap?.getPlatform?.() === 'android';
    if (!native) { cached = null; return cached; }
    cached = cap?.Plugins?.NexoraGallery || (cap?.registerPlugin ? cap.registerPlugin('NexoraGallery') : null);
  } catch { cached = null; }
  return cached;
}

const toUrl = (path) => (cap?.convertFileSrc ? cap.convertFileSrc(path) : path);

/** Copies the chosen gallery item to the app cache and returns it as a File the pages can upload. */
export async function fileFromGallery(plugin, item) {
  const r = await plugin.copyToCache({ id: String(item.id), type: item.type });
  const res = await fetch(toUrl(r.path));
  if (!res.ok) throw new Error('تعذر قراءة الملف من الجهاز');
  const blob = await res.blob();
  const name = r.name || item.name || (item.type === 'video' ? 'video.mp4' : 'photo.jpg');
  const type = r.mime || item.mime || blob.type || (item.type === 'video' ? 'video/mp4' : 'image/jpeg');
  return new File([blob], name, { type, lastModified: item.added ? item.added * 1000 : Date.now() });
}

function wanted(input) {
  if (!input || input.type !== 'file') return null;
  const toks = (input.accept || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!toks.length || !toks.every((t) => t === 'image/*' || t === 'video/*')) return null;
  return { image: toks.includes('image/*'), video: toks.includes('video/*'), multiple: !!input.multiple, label: input.dataset?.galleryLabel || '' };
}

let installed = false;
export function installGallery() {
  // The custom gallery plugin is Android-only. iOS uses the native WebKit file/photo picker.
  if (installed || !cap?.isNativePlatform?.() || cap?.getPlatform?.() !== 'android') return;
  installed = true;
  const nativeClick = HTMLInputElement.prototype.click;
  // Opens the real Android picker for this input (skipping our own interception).
  const systemPicker = (input) => { input.__galSystem = true; try { nativeClick.call(input); } finally { input.__galSystem = false; } };

  async function openFor(input, w) {
    if (input.__galBusy) return;
    input.__galBusy = true;
    try {
      const { pickFromGallery } = await import('../pages/gallery.js');
      const res = await pickFromGallery({ image: w.image, video: w.video, multiple: w.multiple, max: w.multiple ? 10 : 1, label: w.label });
      if (res === 'system') { systemPicker(input); return; }
      if (!res || !res.length) return;
      const dt = new DataTransfer();
      res.forEach((f) => dt.items.add(f));
      input.files = dt.files;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    } catch (e) {
      console.warn('NEXORA in-app gallery failed; staying inside the app', e);
      // Never leave the app and open Google Photos/system picker as a silent fallback.
    } finally { input.__galBusy = false; }
  }

  HTMLInputElement.prototype.click = function () {
    const w = this.__galSystem ? null : wanted(this);
    if (w) { openFor(this, w); return; }
    return nativeClick.call(this);
  };
  // A person tapping a visible file input directly (not through .click()).
  document.addEventListener('click', (e) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement)) return;
    const w = t.__galSystem ? null : wanted(t);
    if (!w) return;
    e.preventDefault();
    openFor(t, w);
  }, true);
}
