// Per-group chat look (bubble colours + wallpaper). Stored on this device only (localStorage),
// so it is honest to say «على هذا الجهاز»: nothing here is sent to the server or to other members.
const KEY = 'nx.gchat.';

export const BUBBLES = [
  // a = bright top-left, b = mid tone, c = deep body, rim = outer edge light, glow = halo.  `me` is only the swatch in the picker.
  { id: 'default', name: 'الأصلي', me: 'linear-gradient(150deg,#12b0ff,#0457c9 52%,#021d52)', a: '#0a96fb', b: '#0457c9', c: '#001a46', rim: '#b4f6ff', glow: 'rgba(0,125,255,.5)' },
  { id: 'ocean', name: 'محيط', me: 'linear-gradient(150deg,#46c8ff,#0e7fc4 52%,#04213a)', a: '#38bdf8', b: '#0e7fc4', c: '#04213a', rim: '#c4ecff', glow: 'rgba(14,165,233,.5)' },
  { id: 'violet', name: 'بنفسجي', me: 'linear-gradient(150deg,#b69cff,#6d28d9 52%,#1e0b4a)', a: '#a78bfa', b: '#6d28d9', c: '#1e0b4a', rim: '#e6dcff', glow: 'rgba(124,58,237,.5)' },
  { id: 'pink', name: 'وردي', me: 'linear-gradient(150deg,#ff8aa0,#db2777 52%,#450a24)', a: '#fb7185', b: '#db2777', c: '#450a24', rim: '#ffd3e2', glow: 'rgba(236,72,153,.5)' },
  { id: 'green', name: 'أخضر', me: 'linear-gradient(150deg,#45e0a8,#15803d 52%,#052e1a)', a: '#34d399', b: '#15803d', c: '#052e1a', rim: '#ccffe2', glow: 'rgba(22,163,74,.5)' },
  { id: 'gold', name: 'ذهبي', me: 'linear-gradient(150deg,#ffcf45,#d97706 52%,#3b1d03)', a: '#fbbf24', b: '#d97706', c: '#3b1d03', rim: '#fff2b8', glow: 'rgba(245,158,11,.5)' },
  { id: 'red', name: 'أحمر', me: 'linear-gradient(150deg,#ff8585,#dc2626 52%,#3b0a0a)', a: '#f87171', b: '#dc2626', c: '#3b0a0a', rim: '#ffd3d3', glow: 'rgba(239,68,68,.5)' },
  { id: 'mono', name: 'رمادي', me: 'linear-gradient(150deg,#a3aab6,#4b5563 52%,#111827)', a: '#9ca3af', b: '#4b5563', c: '#111827', rim: '#e5e7eb', glow: 'rgba(120,130,150,.4)' },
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
  const VARS = ['--gc-a', '--gc-b', '--gc-c', '--gc-rim', '--gc-glow'];
  if (t.bubble === 'default') { el.removeAttribute('data-gcb'); VARS.forEach((p) => el.style.removeProperty(p)); }
  else { el.setAttribute('data-gcb', t.bubble); VARS.forEach((p, i) => el.style.setProperty(p, [b.a, b.b, b.c, b.rim, b.glow][i])); }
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
