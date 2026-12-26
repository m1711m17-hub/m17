// Per-group chat look (bubble colours + wallpaper). Stored on this device only (localStorage),
// so it is honest to say «على هذا الجهاز»: nothing here is sent to the server or to other members.
const KEY = 'nx.gchat.';

export const BUBBLES = [
  { id: 'default', name: 'الأصلي', me: 'linear-gradient(130deg,#12bddc,#286dff 60%,#8033df)', edge: 'rgba(126,222,255,.35)', glow: 'rgba(34,120,255,.22)' },
  { id: 'ocean', name: 'محيط', me: 'linear-gradient(130deg,#38bdf8,#0ea5e9 45%,#1d4ed8)', edge: 'rgba(125,211,252,.4)', glow: 'rgba(14,165,233,.28)' },
  { id: 'violet', name: 'بنفسجي', me: 'linear-gradient(130deg,#a78bfa,#7c3aed 55%,#5b21b6)', edge: 'rgba(196,181,253,.4)', glow: 'rgba(124,58,237,.3)' },
  { id: 'pink', name: 'وردي', me: 'linear-gradient(130deg,#fb7185,#ec4899 55%,#be185d)', edge: 'rgba(251,182,206,.4)', glow: 'rgba(236,72,153,.28)' },
  { id: 'green', name: 'أخضر', me: 'linear-gradient(130deg,#34d399,#16a34a 55%,#166534)', edge: 'rgba(134,239,172,.4)', glow: 'rgba(22,163,74,.28)' },
  { id: 'gold', name: 'ذهبي', me: 'linear-gradient(130deg,#fbbf24,#f59e0b 50%,#c2410c)', edge: 'rgba(253,224,71,.4)', glow: 'rgba(245,158,11,.28)' },
  { id: 'red', name: 'أحمر', me: 'linear-gradient(130deg,#f87171,#ef4444 55%,#991b1b)', edge: 'rgba(252,165,165,.4)', glow: 'rgba(239,68,68,.28)' },
  { id: 'mono', name: 'رمادي', me: 'linear-gradient(130deg,#6b7280,#374151 60%,#1f2937)', edge: 'rgba(209,213,219,.32)', glow: 'rgba(0,0,0,.3)' },
];

export const WALLS = [
  { id: 'default', name: 'الأصلية' },
  { id: 'black', name: 'أسود', css: 'linear-gradient(#000,#000)' },
  { id: 'navy', name: 'كحلي', css: 'linear-gradient(160deg,#08122b,#0b1f4a)' },
  { id: 'aurora', name: 'شفق', css: 'linear-gradient(160deg,#0b1020,#10304f 45%,#3b1f6b)' },
  { id: 'sunset', name: 'غروب', css: 'linear-gradient(160deg,#1b1030,#4a1942 50%,#b4503a)' },
  { id: 'ocean', name: 'بحر', css: 'linear-gradient(160deg,#021226,#06395c 55%,#0b7285)' },
  { id: 'forest', name: 'غابة', css: 'linear-gradient(160deg,#04140f,#0a3a2b 55%,#1d6b4a)' },
  { id: 'wine', name: 'عنّابي', css: 'linear-gradient(160deg,#1c0610,#4a0f26 55%,#7a1f3d)' },
];

const read = (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
const write = (k, v) => { try { if (v) localStorage.setItem(k, v); else localStorage.removeItem(k); return true; } catch { return false; } };

export function getTheme(gid) {
  let t = {};
  try { t = JSON.parse(read(KEY + gid) || '{}') || {}; } catch { t = {}; }
  const bubble = BUBBLES.some((b) => b.id === t.b) ? t.b : 'default';
  const wall = t.w === 'custom' ? (read(KEY + gid + '.img') ? 'custom' : 'default') : (WALLS.some((w) => w.id === t.w) ? t.w : 'default');
  return { bubble, wall };
}

export function setTheme(gid, patch) {
  const cur = getTheme(gid);
  const next = { bubble: patch.bubble || cur.bubble, wall: patch.wall || cur.wall };
  const ok = write(KEY + gid, JSON.stringify({ b: next.bubble, w: next.wall }));
  if (!ok) throw new Error('تعذر حفظ الاختيار على هذا الجهاز');
  return next;
}

// Apply the saved look to a chat root element (the page container). Safe to call again after a change.
export function applyTheme(el, gid) {
  const t = getTheme(gid);
  const b = BUBBLES.find((x) => x.id === t.bubble);
  if (t.bubble === 'default') { el.removeAttribute('data-gcb'); ['--gc-me', '--gc-edge', '--gc-glow'].forEach((p) => el.style.removeProperty(p)); }
  else { el.setAttribute('data-gcb', t.bubble); el.style.setProperty('--gc-me', b.me); el.style.setProperty('--gc-edge', b.edge); el.style.setProperty('--gc-glow', b.glow); }
  if (t.wall === 'default') { el.removeAttribute('data-gcw'); el.style.removeProperty('--gc-wall'); }
  else {
    let css;
    if (t.wall === 'custom') css = 'linear-gradient(rgba(0,0,0,.32),rgba(0,0,0,.32)),url("' + read(KEY + gid + '.img') + '")';
    else css = WALLS.find((w) => w.id === t.wall).css;
    el.setAttribute('data-gcw', t.wall); el.style.setProperty('--gc-wall', css);
  }
  return t;
}

// Downscale a picked photo so it fits comfortably in localStorage, then use it as this group's wallpaper.
export async function setCustomWall(gid, file) {
  if (!file || !/^image\//i.test(file.type || '')) throw new Error('اختر صورة صالحة');
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  if (bmp.close) bmp.close();
  const url = c.toDataURL('image/jpeg', 0.8);
  if (!write(KEY + gid + '.img', url)) throw new Error('مساحة التخزين على الجهاز لا تكفي لهذه الصورة');
  return setTheme(gid, { wall: 'custom' });
}

export function clearCustomWall(gid) { write(KEY + gid + '.img', ''); }
export const hasCustomWall = (gid) => !!read(KEY + gid + '.img');
export const customWallUrl = (gid) => read(KEY + gid + '.img');
