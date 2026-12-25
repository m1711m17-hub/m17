// NEXORA face effects — مؤثرات الوجه (AR) + تجميل الوجه، مرسومة على Canvas 2D اعتماداً على معالم MediaPipe Face Landmarker.
// كل شيء يُرسم بمسارات متجهة وسبرايتات تُولَّد بالكود (بدون إنترنت ولا ملفات رسوم خارجية).
// الإحداثيات: كل مؤثر يُرسم داخل «فضاء الوجه»: الأصل = منتصف العينين، وحدة الطول = المسافة بين العينين،
// المحور a نحو يمين الشاشة على امتداد خط العينين، والمحور b نحو الأسفل (للذقن). لذلك يتبع المؤثر الميلان والمسافة والحجم.

const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const hash = (n) => { const x = Math.sin(n * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export const EFFECTS = [
  { id: 'none', name: 'بدون' },
  { id: 'butterflies', name: 'فراشات' },
  { id: 'sunglasses', name: 'نظارة' },
  { id: 'cat', name: 'قطة' },
  { id: 'flowers', name: 'تاج ورد' },
  { id: 'hearts', name: 'قلوب' },
  { id: 'bunny', name: 'أرنب' },
  { id: 'halo', name: 'هالة' },
  { id: 'stars', name: 'نجوم' },
  { id: 'crown', name: 'تاج' },
  { id: 'freckles', name: 'نمش' },
];

// ---------- مجموعات المعالم (فهارس MediaPipe Face Mesh) ----------
export const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const LIPS_OUT = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
const LIPS_IN = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95];
const EYE_R = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7];
const EYE_L = [362, 398, 384, 385, 386, 387, 388, 466, 263, 249, 390, 373, 374, 380, 381, 382];
const BROW_R = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
const BROW_L = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
const FOREHEAD = [54, 103, 67, 109, 10, 338, 297, 332, 284];

// ---------- إطار الوجه ----------
/** P: Float32Array بإحداثيات الشاشة (x0,y0,x1,y1,...) لكل المعالم. يرجع null إن لم يكن الوجه صالحاً. */
export function buildFrame(P) {
  if (!P || P.length < 468 * 2) return null;
  const X = (i) => P[2 * i], Y = (i) => P[2 * i + 1];
  let e1 = { x: (X(33) + X(133)) / 2, y: (Y(33) + Y(133)) / 2 };
  let e2 = { x: (X(263) + X(362)) / 2, y: (Y(263) + Y(362)) / 2 };
  if (e1.x > e2.x) { const t = e1; e1 = e2; e2 = t; }
  const dx = e2.x - e1.x, dy = e2.y - e1.y, s = Math.hypot(dx, dy);
  if (!(s > 6)) return null;
  const ux = dx / s, uy = dy / s, vx = -uy, vy = ux;
  const c = { x: (e1.x + e2.x) / 2, y: (e1.y + e2.y) / 2 };
  const F = { P, c, ux, uy, vx, vy, s, rot: Math.atan2(uy, ux) };
  F.at = (a, b) => ({ x: c.x + (ux * a + vx * b) * s, y: c.y + (uy * a + vy * b) * s });
  F.la = (i) => { const px = P[2 * i] - c.x, py = P[2 * i + 1] - c.y; return { a: (px * ux + py * uy) / s, b: (px * vx + py * vy) / s }; };
  const nose = F.la(1), l = F.la(234), r = F.la(454);
  F.lo = Math.min(l.a, r.a); F.hi = Math.max(l.a, r.a);
  F.yaw = clamp(((nose.a - (F.lo + F.hi) / 2) / Math.max(0.4, (F.hi - F.lo) / 2)) * 1.3, -1, 1);
  F.hairB = clamp(F.la(10).b, -1.7, -0.8);   // أعلى الجبهة (وحدات الوجه)
  F.chinB = clamp(F.la(152).b, 1.2, 2.2);
  F.noseB = clamp(nose.b, 0.25, 1.1);
  return F;
}
function enter(ctx, F) { ctx.save(); ctx.transform(F.ux * F.s, F.uy * F.s, F.vx * F.s, F.vy * F.s, F.c.x, F.c.y); }

// ---------- سبرايتات مخبّأة ----------
const sprites = new Map();
function sprite(key, w, h, draw) {
  let c = sprites.get(key); if (c) return c;
  c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h); sprites.set(key, c); return c;
}
const WING = 'M50 47C57 28 72 8 90 8C101 8 99 25 92 37C85 47 66 52 52 52ZM52 53C68 54 85 61 83 78C81 91 66 87 58 74C54 66 52 58 52 53Z';
function butterfly() {
  return sprite('bf', 256, 256, (g) => {
    const wing = new Path2D(WING);
    g.translate(128, 128); g.scale(2.3, 2.3); g.translate(-50, -50);
    for (const side of [1, -1]) {
      g.save();
      if (side < 0) { g.translate(100, 0); g.scale(-1, 1); }
      g.shadowColor = 'rgba(255,60,200,1)'; g.shadowBlur = 24; g.fillStyle = 'rgba(255,140,215,.9)'; g.fill(wing);
      g.shadowBlur = 8; g.fill(wing);
      const gr = g.createRadialGradient(54, 50, 1, 74, 34, 54);
      gr.addColorStop(0, 'rgba(255,250,254,.97)'); gr.addColorStop(0.3, 'rgba(255,205,238,.86)'); gr.addColorStop(1, 'rgba(255,105,196,.62)');
      g.shadowBlur = 0; g.fillStyle = gr; g.fill(wing);
      g.lineJoin = 'round'; g.shadowColor = 'rgba(255,255,255,.9)'; g.shadowBlur = 5; g.lineWidth = 1.7; g.strokeStyle = 'rgba(255,244,251,.98)'; g.stroke(wing); g.shadowBlur = 0;
      g.lineWidth = 0.7; g.strokeStyle = 'rgba(255,255,255,.55)'; g.beginPath();
      g.moveTo(54, 49); g.quadraticCurveTo(70, 30, 88, 14); g.moveTo(54, 50); g.quadraticCurveTo(76, 38, 94, 30); g.moveTo(54, 51); g.quadraticCurveTo(70, 48, 86, 43);
      g.moveTo(55, 56); g.quadraticCurveTo(70, 64, 81, 75); g.moveTo(55, 56); g.quadraticCurveTo(66, 70, 68, 84); g.stroke();
      g.fillStyle = 'rgba(255,255,255,.34)'; g.beginPath(); g.ellipse(72, 27, 7, 3.6, -0.7, 0, TAU); g.fill();
      g.restore();
    }
    g.shadowColor = 'rgba(255,80,190,.9)'; g.shadowBlur = 10; g.fillStyle = 'rgba(255,245,251,.98)';
    g.beginPath(); g.ellipse(50, 53, 1.7, 17, 0, 0, TAU); g.fill();
    g.shadowBlur = 0; g.strokeStyle = 'rgba(255,236,247,.96)'; g.lineWidth = 0.9; g.lineCap = 'round';
    g.beginPath(); g.moveTo(50, 37); g.quadraticCurveTo(46, 26, 41, 22); g.moveTo(50, 37); g.quadraticCurveTo(54, 26, 59, 22); g.stroke();
  });
}
const HEART = 'M0 .9C-.15 .75-1 .2-1-.4C-1-.8-.7-1-.45-1C-.25-1-.08-.88 0-.7C.08-.88 .25-1 .45-1C.7-1 1-.8 1-.4C1 .2 .15 .75 0 .9Z';
function heart(kind = 'pink') {
  return sprite('heart-' + kind, 128, 128, (g) => {
    const p = new Path2D(HEART);
    const red = kind === 'red';
    g.translate(64, 66); g.scale(44, 44);
    g.shadowColor = red ? 'rgba(255,40,80,.9)' : 'rgba(255,70,160,.95)'; g.shadowBlur = 13;
    const gr = g.createLinearGradient(-1, -1, 1, 1);
    gr.addColorStop(0, '#ffe8f2'); gr.addColorStop(0.45, red ? '#ff7a95' : '#ff9ccb'); gr.addColorStop(1, red ? '#f0214f' : '#ff4f9a');
    g.fillStyle = gr; g.fill(p);
    g.shadowBlur = 0; g.lineJoin = 'round'; g.lineWidth = 0.09; g.strokeStyle = 'rgba(255,255,255,.9)'; g.stroke(p);
    g.fillStyle = 'rgba(255,255,255,.62)'; g.beginPath(); g.ellipse(-0.45, -0.52, 0.2, 0.12, -0.7, 0, TAU); g.fill();
  });
}
function sparkle(kind = 'gold') {
  return sprite('sp-' + kind, 128, 128, (g) => {
    const p = new Path2D('M0-1Q.09-.09 1 0Q.09 .09 0 1Q-.09 .09-1 0Q-.09-.09 0-1Z');
    g.translate(64, 64); g.scale(46, 46);
    const glow = kind === 'pink' ? 'rgba(255,100,190,.95)' : kind === 'white' ? 'rgba(190,225,255,.95)' : 'rgba(255,200,60,.95)';
    g.shadowColor = glow; g.shadowBlur = 14;
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    gr.addColorStop(0, '#fff'); gr.addColorStop(0.5, kind === 'pink' ? '#ffd0ea' : kind === 'white' ? '#f2f8ff' : '#fff1b3'); gr.addColorStop(1, kind === 'pink' ? '#ff8ccb' : kind === 'white' ? '#b8d8ff' : '#ffc83a');
    g.fillStyle = gr; g.fill(p);
  });
}
function put(ctx, spr, a, b, w, rot = 0, alpha = 1, sx = 1) {
  const h = w * spr.height / spr.width;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(a, b); if (rot) ctx.rotate(rot); if (sx !== 1) ctx.scale(sx, 1);
  ctx.drawImage(spr, -w / 2, -h / 2, w, h); ctx.restore();
}
function rr(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function cheekHearts(ctx, t) {
  const hs = heart('pink');
  for (const side of [-1, 1]) {
    [[-0.1, -0.13, 0.17, 0], [0.07, -0.02, 0.12, 1.3], [-0.02, 0.15, 0.09, 2.6], [0.17, 0.12, 0.07, 4.1]].forEach(([da, db, w, ph]) => {
      const tw = 0.78 + 0.22 * Math.sin(t * 3 + ph + side);
      put(ctx, hs, side * 0.8 + da * side, 0.4 + db, w * (0.92 + 0.1 * tw), side * 0.12 * (da > 0 ? 1 : -1), tw);
    });
  }
}

// ---------- المؤثرات ----------
const DRAW = {
  butterflies(ctx, F, t) {
    const bf = butterfly(), sp = sparkle('pink');
    const hb = F.hairB + 1.18;     // يتكيّف مع ارتفاع الجبهة (القيمة المعتادة −1.18)
    const B = [[-1.59, -1.54, 1.05, -0.35, 0], [-1.82, -0.87, 0.84, -0.5, 1.7], [-1.13, -0.73, 0.5, 0.2, 3.1], [0.72, -1.71, 0.52, 0.3, 4.4],
      [1.2, -1.33, 0.82, 0.3, 5.2], [1.44, -0.94, 0.45, 0.45, 0.7], [-0.35, -1.98, 0.36, -0.1, 2.4]];
    for (const [a, b, w, rot, ph] of B) {
      const flap = 0.74 + 0.26 * Math.sin(t * (6.5 + (ph % 3)) + ph * 2);
      put(ctx, bf, a + 0.05 * Math.sin(t * 1.2 + ph), b + hb + 0.045 * Math.cos(t * 1.0 + ph * 1.3), w, rot + 0.06 * Math.sin(t * 0.9 + ph), 0.97, flap);
    }
    [[-2.0, -0.2, 0.1], [-1.92, -1.9, 0.09], [1.9, -0.55, 0.1], [0.3, -2.05, 0.08], [1.62, -1.78, 0.07]].forEach(([a, b, w], k) => put(ctx, sp, a, b + hb, w * (0.6 + 0.6 * Math.abs(Math.sin(t * 2.4 + k * 1.7))), t * 0.5, 0.9));
    cheekHearts(ctx, t);
  },

  sunglasses(ctx, F, t) {
    const half = Math.max(0.9, (F.hi - F.lo) / 2), mid = (F.hi + F.lo) / 2;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // الأذرع
    ctx.strokeStyle = '#0c0c12'; ctx.lineWidth = 0.085;
    for (const side of [-1, 1]) {
      const end = mid + side * half * 1.02;
      ctx.beginPath(); ctx.moveTo(side * 0.97, -0.1); ctx.quadraticCurveTo(side * 1.08, -0.1, end, 0.0); ctx.stroke();
    }
    // العدسات
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(side * 0.5, 0.03); ctx.rotate(-side * 0.07);
      rr(ctx, -0.5, -0.34, 1.0, 0.74, 0.27);
      const g = ctx.createLinearGradient(0, -0.34, 0, 0.4);
      g.addColorStop(0, 'rgba(16,14,26,.95)'); g.addColorStop(1, 'rgba(52,36,68,.92)');
      ctx.fillStyle = g; ctx.fill();
      ctx.save(); ctx.clip();
      ctx.fillStyle = 'rgba(255,255,255,.2)'; ctx.beginPath(); ctx.moveTo(-0.42, -0.4); ctx.lineTo(-0.16, -0.4); ctx.lineTo(-0.38, 0.45); ctx.lineTo(-0.52, 0.45); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.12)'; ctx.beginPath(); ctx.moveTo(-0.08, -0.4); ctx.lineTo(0.02, -0.4); ctx.lineTo(-0.2, 0.45); ctx.lineTo(-0.3, 0.45); ctx.closePath(); ctx.fill();
      const pg = ctx.createRadialGradient(0.25, 0.3, 0.02, 0.25, 0.3, 0.5); pg.addColorStop(0, 'rgba(255,120,200,.24)'); pg.addColorStop(1, 'rgba(255,120,200,0)');
      ctx.fillStyle = pg; ctx.fillRect(-0.5, -0.4, 1, 0.9);
      ctx.restore();
      rr(ctx, -0.5, -0.34, 1.0, 0.74, 0.27); ctx.lineWidth = 0.085; ctx.strokeStyle = '#0d0d13'; ctx.stroke();
      rr(ctx, -0.5, -0.34, 1.0, 0.74, 0.27); ctx.lineWidth = 0.012; ctx.strokeStyle = 'rgba(255,255,255,.28)'; ctx.stroke();
      ctx.restore();
    }
    rr(ctx, -0.12, -0.2, 0.24, 0.09, 0.045); ctx.fillStyle = '#0d0d13'; ctx.fill();
    put(ctx, butterfly(), mid - half * 0.82, F.hairB + 0.08, 0.5, -0.45, 0.97, 0.78 + 0.22 * Math.sin(t * 5));
  },

  cat(ctx, F, t) {
    const topB = F.hairB - 0.4;
    const mid = (F.hi + F.lo) / 2, half = Math.max(0.9, (F.hi - F.lo) / 2);
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(mid + side * half * 0.7, topB + 0.24); ctx.rotate(side * 0.42); ctx.scale(0.78, 0.78);
      const ear = (k, fill) => {
        ctx.beginPath(); ctx.moveTo(-0.5 * k, 0.26); ctx.quadraticCurveTo(-0.53 * k, -0.52 * k, 0, -1.0 * k); ctx.quadraticCurveTo(0.53 * k, -0.52 * k, 0.5 * k, 0.26);
        ctx.quadraticCurveTo(0, 0.4, -0.5 * k, 0.26); ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
      };
      ctx.lineJoin = 'round';
      const og = ctx.createLinearGradient(0, -1, 0, 0.3); og.addColorStop(0, '#47363c'); og.addColorStop(1, '#1b1417');
      ear(1, og); ctx.lineWidth = 0.05; ctx.strokeStyle = '#1b1417'; ctx.stroke();
      ctx.save(); ctx.translate(0, 0.08);
      const ig = ctx.createLinearGradient(0, -0.7, 0, 0.2); ig.addColorStop(0, '#ffc0d2'); ig.addColorStop(1, '#f2799f');
      ear(0.62, ig); ctx.restore();
      ctx.restore();
    }
    const nb = F.noseB;
    ctx.fillStyle = 'rgba(255,110,140,.26)';
    for (const side of [-1, 1]) { const g = ctx.createRadialGradient(side * 0.78, nb + 0.12, 0, side * 0.78, nb + 0.12, 0.26); g.addColorStop(0, 'rgba(255,100,130,.4)'); g.addColorStop(1, 'rgba(255,100,130,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(side * 0.78, nb + 0.12, 0.26, 0, TAU); ctx.fill(); }
    const n = F.la(1);
    ctx.save(); ctx.translate(n.a, nb - 0.05);
    const ng = ctx.createLinearGradient(0, -0.08, 0, 0.12); ng.addColorStop(0, '#ffa3bd'); ng.addColorStop(1, '#ee5b8a');
    ctx.beginPath(); ctx.moveTo(-0.14, -0.06); ctx.quadraticCurveTo(0, -0.12, 0.14, -0.06); ctx.quadraticCurveTo(0.11, 0.04, 0, 0.12); ctx.quadraticCurveTo(-0.11, 0.04, -0.14, -0.06); ctx.closePath();
    ctx.fillStyle = ng; ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.beginPath(); ctx.ellipse(-0.04, -0.06, 0.04, 0.02, -0.3, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(40,26,32,.8)'; ctx.lineWidth = 0.024; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(0, 0.12); ctx.lineTo(0, 0.2); ctx.moveTo(0, 0.2); ctx.quadraticCurveTo(-0.08, 0.3, -0.18, 0.22); ctx.moveTo(0, 0.2); ctx.quadraticCurveTo(0.08, 0.3, 0.18, 0.22); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = 'rgba(30,22,28,.82)'; ctx.lineWidth = 0.022; ctx.lineCap = 'round';
    for (const side of [-1, 1]) for (const k of [-1, 0, 1]) {
      ctx.beginPath(); ctx.moveTo(n.a + side * 0.46, nb + 0.12 + k * 0.07);
      ctx.quadraticCurveTo(n.a + side * 0.95, nb + 0.08 + k * 0.16, n.a + side * 1.55, nb + 0.02 + k * 0.28); ctx.stroke();
    }
  },

  flowers(ctx, F, t) {
    const pts = FOREHEAD.map((i) => F.la(i)).sort((p, q) => p.a - q.a);
    const colors = [['#ffd0e0', '#ff7fa8'], ['#ffffff', '#ffd9ea'], ['#e3d0ff', '#b48cff'], ['#fff1b8', '#ffc94d']];
    // أوراق
    ctx.fillStyle = '#4caf6a';
    pts.forEach((p, k) => { ctx.save(); ctx.translate(p.a, p.b - 0.06); ctx.rotate((k % 2 ? 0.8 : -0.8) + Math.sin(t + k) * 0.05); ctx.beginPath(); ctx.ellipse(0.1, 0.02, 0.2, 0.065, 0, 0, TAU); ctx.fill(); ctx.restore(); });
    pts.forEach((p, k) => {
      const r = k % 2 ? 0.17 : 0.24, [c1, c2] = colors[k % colors.length];
      ctx.save(); ctx.translate(p.a, p.b - 0.12 - (k % 2) * 0.03); ctx.rotate(k * 0.7 + Math.sin(t * 1.4 + k) * 0.06);
      for (let j = 0; j < 6; j++) {
        ctx.save(); ctx.rotate(j * TAU / 6);
        const g = ctx.createRadialGradient(0, -r * 0.6, 0, 0, -r * 0.6, r * 0.75); g.addColorStop(0, c1); g.addColorStop(1, c2);
        ctx.beginPath(); ctx.ellipse(0, -r * 0.62, r * 0.4, r * 0.62, 0, 0, TAU); ctx.fillStyle = g; ctx.fill();
        ctx.lineWidth = 0.008; ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.stroke(); ctx.restore();
      }
      ctx.fillStyle = '#ffcf40'; ctx.beginPath(); ctx.arc(0, 0, r * 0.3, 0, TAU); ctx.fill();
      ctx.fillStyle = 'rgba(190,120,0,.45)'; ctx.beginPath(); ctx.arc(r * 0.06, r * 0.06, r * 0.14, 0, TAU); ctx.fill();
      ctx.restore();
    });
  },

  hearts(ctx, F, t) {
    const hs = heart('red');
    for (let k = 0; k < 10; k++) {
      const per = 3.2 + hash(k) * 1.4, ph = hash(k + 9) * per, life = ((t + ph) % per) / per;
      const a = (hash(k + 3) - 0.5) * 2.7 + Math.sin(t * 1.7 + k) * 0.12, b = F.hairB + 0.25 - life * 1.9;
      put(ctx, hs, a, b, 0.17 + 0.17 * hash(k + 20), Math.sin(t * 1.3 + k) * 0.3, Math.pow(Math.sin(life * Math.PI), 0.6));
    }
    cheekHearts(ctx, t);
  },

  bunny(ctx, F, t) {
    const mid = (F.hi + F.lo) / 2, half = Math.max(0.9, (F.hi - F.lo) / 2), topB = F.hairB - 0.4;
    for (const side of [-1, 1]) {
      ctx.save(); ctx.translate(mid + side * half * 0.5, topB + 0.35); ctx.rotate(side * (0.2 + 0.035 * Math.sin(t * 1.8 + (side > 0 ? 1 : 0))));
      const g = ctx.createLinearGradient(0, -1.2, 0, 0.3); g.addColorStop(0, '#ffffff'); g.addColorStop(1, '#ece4ee');
      ctx.beginPath(); ctx.ellipse(0, -0.5, 0.29, 0.74, 0, 0, TAU); ctx.fillStyle = g; ctx.fill(); ctx.lineWidth = 0.025; ctx.strokeStyle = 'rgba(180,160,185,.55)'; ctx.stroke();
      const ig = ctx.createLinearGradient(0, -1.1, 0, 0.1); ig.addColorStop(0, '#ffc2d6'); ig.addColorStop(1, '#f58fb1');
      ctx.beginPath(); ctx.ellipse(0, -0.46, 0.145, 0.56, 0, 0, TAU); ctx.fillStyle = ig; ctx.fill();
      ctx.restore();
    }
    const n = F.la(1), nb = F.noseB;
    ctx.save(); ctx.translate(n.a, nb - 0.04); ctx.fillStyle = '#ff8fb0';
    ctx.beginPath(); ctx.moveTo(-0.11, -0.05); ctx.quadraticCurveTo(0, -0.1, 0.11, -0.05); ctx.quadraticCurveTo(0.08, 0.04, 0, 0.09); ctx.quadraticCurveTo(-0.08, 0.04, -0.11, -0.05); ctx.fill(); ctx.restore();
    for (const side of [-1, 1]) { const g = ctx.createRadialGradient(side * 0.78, nb + 0.12, 0, side * 0.78, nb + 0.12, 0.27); g.addColorStop(0, 'rgba(255,110,140,.38)'); g.addColorStop(1, 'rgba(255,110,140,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(side * 0.78, nb + 0.12, 0.27, 0, TAU); ctx.fill(); }
  },

  halo(ctx, F, t) {
    const hb = F.hairB - 0.5 + 0.035 * Math.sin(t * 2.1), mid = (F.hi + F.lo) / 2;
    ctx.save(); ctx.translate(mid, hb);
    ctx.shadowColor = 'rgba(255,214,90,.95)'; ctx.shadowBlur = 0.12 * F.s;
    const g = ctx.createLinearGradient(-0.8, 0, 0.8, 0); g.addColorStop(0, '#ffe9a0'); g.addColorStop(0.5, '#fff7d0'); g.addColorStop(1, '#ffc93e');
    ctx.beginPath(); ctx.ellipse(0, 0, 0.82, 0.22, 0, 0, TAU); ctx.ellipse(0, 0.015, 0.62, 0.12, 0, 0, TAU, true); ctx.fillStyle = g; ctx.fill('evenodd');
    ctx.shadowBlur = 0; ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 0.012; ctx.beginPath(); ctx.ellipse(0, 0, 0.82, 0.22, 0, Math.PI * 1.05, Math.PI * 1.7); ctx.stroke();
    ctx.restore();
    const sp = sparkle('gold');
    [[-0.95, -0.15, 0.16], [0.98, -0.05, 0.13], [0.3, -0.38, 0.1], [-0.5, -0.33, 0.08]].forEach(([a, b, w], k) => put(ctx, sp, mid + a, hb + b, w * (0.6 + 0.5 * Math.abs(Math.sin(t * 2.7 + k * 1.9))), t * 0.5, 0.95));
  },

  stars(ctx, F, t) {
    const gold = sparkle('gold'), white = sparkle('white'), pink = sparkle('pink');
    const S = [[-1.25, -0.35, 0.26], [1.3, -0.2, 0.2], [-0.95, -1.35 + (F.hairB + 1.18), 0.18], [1.05, -1.45 + (F.hairB + 1.18), 0.28], [-1.5, 0.4, 0.17], [1.45, 0.55, 0.22],
      [-0.2, -1.85 + (F.hairB + 1.18), 0.15], [0.55, -1.7 + (F.hairB + 1.18), 0.13], [-0.8, 0.95, 0.12], [0.85, 1.0, 0.15], [-1.35, -0.95, 0.12], [1.5, -0.9, 0.13]];
    S.forEach(([a, b, w], k) => put(ctx, k % 3 === 0 ? white : k % 3 === 1 ? gold : pink, a, b, w * (0.55 + 0.6 * Math.abs(Math.sin(t * 2.6 + k * 1.9))), t * 0.45 + k, 0.96));
    [[-0.66, 0.2, 0.08], [-0.4, 0.26, 0.055], [0.66, 0.2, 0.08], [0.42, 0.26, 0.055], [-0.55, 0.3, 0.045], [0.55, 0.3, 0.045]].forEach(([a, b, w], k) => put(ctx, white, a, b, w * (0.7 + 0.5 * Math.abs(Math.sin(t * 3.4 + k * 2.3))), 0, 0.95));
  },

  crown(ctx, F, t) {
    const mid = (F.hi + F.lo) / 2, half = Math.max(0.8, (F.hi - F.lo) / 2) * 0.62, base = F.hairB - 0.02, th = 0.62;
    ctx.save(); ctx.translate(mid, 0); ctx.lineJoin = 'round';
    const g = ctx.createLinearGradient(0, base - th, 0, base + 0.12); g.addColorStop(0, '#fff3b0'); g.addColorStop(0.45, '#ffd34d'); g.addColorStop(1, '#d99a14');
    ctx.shadowColor = 'rgba(255,200,60,.55)'; ctx.shadowBlur = 0.08 * F.s;
    ctx.beginPath(); ctx.moveTo(-half, base + 0.1); ctx.lineTo(-half - 0.04, base - th * 0.78); ctx.lineTo(-half * 0.5, base - th * 0.28); ctx.lineTo(-half * 0.24, base - th * 0.98);
    ctx.lineTo(0, base - th * 0.38); ctx.lineTo(half * 0.24, base - th * 0.98); ctx.lineTo(half * 0.5, base - th * 0.28); ctx.lineTo(half + 0.04, base - th * 0.78); ctx.lineTo(half, base + 0.1); ctx.closePath();
    ctx.fillStyle = g; ctx.fill(); ctx.shadowBlur = 0; ctx.lineWidth = 0.025; ctx.strokeStyle = '#b8780a'; ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.4)'; ctx.fillRect(-half + 0.03, base - 0.02, half * 2 - 0.06, 0.035);
    [[-half - 0.04, base - th * 0.78, '#ff4d6d'], [-half * 0.24, base - th * 0.98, '#4da3ff'], [half * 0.24, base - th * 0.98, '#4da3ff'], [half + 0.04, base - th * 0.78, '#ff4d6d'], [0, base - th * 0.38 + 0.02, '#7bff9b']].forEach(([a, b, c]) => {
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(a, b, 0.045, 0, TAU); ctx.fill(); ctx.fillStyle = 'rgba(255,255,255,.75)'; ctx.beginPath(); ctx.arc(a - 0.015, b - 0.015, 0.013, 0, TAU); ctx.fill();
    });
    ctx.restore();
    put(ctx, sparkle('gold'), mid - half, base - th * 0.9, 0.14 * (0.6 + 0.6 * Math.abs(Math.sin(t * 3))), t, 0.95);
  },

  freckles(ctx, F, t) {
    for (const side of [-1, 1]) { const g = ctx.createRadialGradient(side * 0.76, F.noseB + 0.1, 0, side * 0.76, F.noseB + 0.1, 0.32); g.addColorStop(0, 'rgba(255,105,125,.3)'); g.addColorStop(1, 'rgba(255,105,125,0)'); ctx.fillStyle = g; ctx.beginPath(); ctx.arc(side * 0.76, F.noseB + 0.1, 0.32, 0, TAU); ctx.fill(); }
    const n = F.la(1);
    for (let k = 0; k < 34; k++) {
      const side = k % 2 ? 1 : -1, r1 = hash(k * 3.1), r2 = hash(k * 7.7 + 1), r3 = hash(k * 5.3 + 2);
      const a = n.a + side * (0.08 + r1 * 0.72), b = F.noseB - 0.22 + r2 * 0.42 + (r1 > 0.55 ? 0.08 : 0);
      ctx.fillStyle = `rgba(150,86,52,${0.32 + r3 * 0.3})`; ctx.beginPath(); ctx.arc(a, b, 0.013 + r3 * 0.018, 0, TAU); ctx.fill();
    }
  },
};

export function drawEffect(ctx, id, F, t) {
  const fn = DRAW[id]; if (!fn || !F) return;
  enter(ctx, F);
  try { fn(ctx, F, t); } finally { ctx.restore(); }
}

// ---------- تجميل الوجه ----------
const scratchCanvases = {};
function scratch(name, w, h) {
  let c = scratchCanvases[name]; if (!c) c = scratchCanvases[name] = document.createElement('canvas');
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  return c;
}
function polyPath(g, P, idx, grow = 1) {
  let cx = 0, cy = 0; for (const i of idx) { cx += P[2 * i]; cy += P[2 * i + 1]; } cx /= idx.length; cy /= idx.length;
  g.beginPath();
  idx.forEach((i, k) => { const x = cx + (P[2 * i] - cx) * grow, y = cy + (P[2 * i + 1] - cy) * grow; if (k) g.lineTo(x, y); else g.moveTo(x, y); });
  g.closePath();
}
export const hasBeauty = (o) => !!o && (o.smooth > 0.01 || o.bright > 0.01 || o.blush > 0.01 || o.lips > 0.01);

/** يطبّق التنعيم والتفتيح داخل قناع الوجه ثم أحمر الخدود والشفاه. canvas = اللوحة التي تحوي الإطار المرسوم أصلاً. */
export function drawBeauty(ctx, canvas, F, o) {
  if (!F || !hasBeauty(o)) return;
  const P = F.P;
  if (o.smooth > 0.01 || o.bright > 0.01) {
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const i of OVAL) { const x = P[2 * i], y = P[2 * i + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const pad = F.s * 0.1;
    const bx = Math.max(0, Math.floor(x0 - pad)), by = Math.max(0, Math.floor(y0 - pad));
    const bw = Math.min(canvas.width, Math.ceil(x1 + pad)) - bx, bh = Math.min(canvas.height, Math.ceil(y1 + pad)) - by;
    if (bw >= 24 && bh >= 24) {
      const k = Math.min(1, 240 / Math.max(bw, bh)), w = Math.max(8, Math.round(bw * k)), h = Math.max(8, Math.round(bh * k));
      const m = scratch('mask', w, h), mg = m.getContext('2d');
      mg.setTransform(1, 0, 0, 1, 0, 0); mg.globalCompositeOperation = 'source-over'; mg.filter = 'none'; mg.clearRect(0, 0, w, h);
      mg.setTransform(k, 0, 0, k, -bx * k, -by * k);
      mg.filter = `blur(${Math.max(1, F.s * k * 0.05).toFixed(2)}px)`; mg.fillStyle = '#fff'; polyPath(mg, P, OVAL, 0.99); mg.fill();
      mg.globalCompositeOperation = 'destination-out'; mg.filter = `blur(${Math.max(0.6, F.s * k * 0.018).toFixed(2)}px)`;
      polyPath(mg, P, EYE_R, 1.45); mg.fill(); polyPath(mg, P, EYE_L, 1.45); mg.fill();
      polyPath(mg, P, BROW_R, 1.25); mg.fill(); polyPath(mg, P, BROW_L, 1.25); mg.fill();
      polyPath(mg, P, LIPS_OUT, 1.18); mg.fill();
      mg.filter = 'none'; mg.globalCompositeOperation = 'source-over';
      const layer = (name, filter, alpha) => {
        const c = scratch(name, w, h), g = c.getContext('2d');
        g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, w, h);
        g.filter = filter; g.drawImage(canvas, bx, by, bw, bh, 0, 0, w, h); g.filter = 'none';
        g.globalCompositeOperation = 'destination-in'; g.drawImage(m, 0, 0);
        ctx.save(); ctx.globalAlpha = alpha; ctx.drawImage(c, 0, 0, w, h, bx, by, bw, bh); ctx.restore();
      };
      if (o.smooth > 0.01) layer('smooth', `blur(${(F.s * k * 0.05 + 0.8).toFixed(2)}px) saturate(1.04)`, o.smooth * 0.9);
      if (o.bright > 0.01) layer('bright', `brightness(${(1 + 0.2 * o.bright).toFixed(3)}) contrast(.97) saturate(1.05)`, Math.min(1, o.bright * 0.85));
    }
  }
  if (o.blush > 0.01) {
    for (const side of [-1, 1]) {
      const p = F.at(side * 0.74, 0.6), r = F.s * 0.42, g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
      g.addColorStop(0, `rgba(255,88,120,${(0.5 * o.blush).toFixed(3)})`); g.addColorStop(1, 'rgba(255,88,120,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, TAU); ctx.fill();
    }
  }
  if (o.lips > 0.01) {
    ctx.save(); ctx.filter = `blur(${Math.max(0.5, F.s * 0.006).toFixed(2)}px)`;
    ctx.beginPath(); LIPS_OUT.forEach((i, k) => (k ? ctx.lineTo(P[2 * i], P[2 * i + 1]) : ctx.moveTo(P[2 * i], P[2 * i + 1]))); ctx.closePath();
    LIPS_IN.forEach((i, k) => (k ? ctx.lineTo(P[2 * i], P[2 * i + 1]) : ctx.moveTo(P[2 * i], P[2 * i + 1]))); ctx.closePath();
    ctx.globalCompositeOperation = 'multiply'; ctx.fillStyle = `rgba(214,36,86,${(0.62 * o.lips).toFixed(3)})`; ctx.fill('evenodd');
    ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = `rgba(255,120,150,${(0.1 * o.lips).toFixed(3)})`; ctx.fill('evenodd');
    ctx.restore();
  }
}

/** بديل عند تعذّر محرك الوجه: تنعيم وتفتيح خفيفان لكامل الصورة (بدون معالم). */
export function drawGlobalBeauty(ctx, canvas, o) {
  if (!o || !(o.smooth > 0.01 || o.bright > 0.01)) return;
  const w = Math.round(canvas.width / 3), h = Math.round(canvas.height / 3), c = scratch('global', w, h), g = c.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
  g.filter = 'blur(1.6px)'; g.drawImage(canvas, 0, 0, w, h); g.filter = 'none';
  if (o.smooth > 0.01) { ctx.save(); ctx.globalAlpha = o.smooth * 0.4; ctx.drawImage(c, 0, 0, w, h, 0, 0, canvas.width, canvas.height); ctx.restore(); }
  if (o.bright > 0.01) { ctx.save(); ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = `rgba(255,244,236,${(0.14 * o.bright).toFixed(3)})`; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.restore(); }
}

// ---------- تنعيم المعالم ----------
/** مرشّح One-Euro على كل الإحداثيات + اقتراب أسّي بين عمليات الكشف، لحركة ناعمة بدون تأخّر ملحوظ. */
export class LandmarkSmoother {
  constructor() { this.n = 0; this.x = null; this.dx = null; this.disp = null; this.t = 0; this.minCut = 1.1; this.beta = 55; }
  reset() { this.x = null; this.disp = null; this.n = 0; }
  get ready() { return !!this.disp; }
  static alpha(dt, cut) { const tau = 1 / (TAU * cut); return 1 / (1 + tau / dt); }
  /** vals: Float32Array (x,y بالنسب 0..1)، t بالثواني */
  update(vals, t) {
    if (!this.x || this.n !== vals.length) { this.n = vals.length; this.x = Float32Array.from(vals); this.dx = new Float32Array(this.n); this.disp = Float32Array.from(vals); this.t = t; return; }
    const dt = Math.max(0.001, t - this.t); this.t = t; const aD = LandmarkSmoother.alpha(dt, 1.0);
    for (let i = 0; i < this.n; i++) {
      const d = (vals[i] - this.x[i]) / dt; this.dx[i] = aD * d + (1 - aD) * this.dx[i];
      const a = LandmarkSmoother.alpha(dt, this.minCut + this.beta * Math.abs(this.dx[i]));
      this.x[i] += a * (vals[i] - this.x[i]);
    }
  }
  step(dt) { if (!this.disp) return; const k = 1 - Math.exp(-dt / 0.045); for (let i = 0; i < this.n; i++) this.disp[i] += (this.x[i] - this.disp[i]) * k; }
}

// ---------- صور المعاينة الثابتة (لوحة المؤثرات) ----------
// وجه نموذجي (صورة + نقاط بوحدات الوجه) تُرسم عليه المؤثرات نفسها فتظهر معاينة مطابقة لما ستراه.
export const PREVIEW = {
  src: 'assets/cam-face.webp',
  c: [0.4992, 0.6204], s: 0.2441, rot: 0.1788,
  pts: {
    33: [-0.8, 0], 133: [-0.2, 0], 362: [0.26, 0], 263: [0.74, 0], 1: [0.114, 0.46], 10: [-0.035, -1.18], 152: [0.21, 1.62],
    234: [-1.14, 0.6], 454: [0.8, 0.2], 61: [-0.39, 0.894], 291: [0.41, 0.904],
    109: [-0.22, -1.16], 338: [0.14, -1.16], 67: [-0.42, -1.12], 297: [0.34, -1.12], 103: [-0.66, -1.02], 332: [0.58, -1.02], 54: [-0.9, -0.82], 284: [0.82, -0.82],
  },
};
export function previewPoints(W, H, spec = PREVIEW) {
  const P = new Float32Array(478 * 2), ux = Math.cos(spec.rot), uy = Math.sin(spec.rot), vx = -uy, vy = ux, s = spec.s * W;
  const cx = spec.c[0] * W, cy = spec.c[1] * H;
  for (let i = 0; i < 478; i++) { P[2 * i] = cx; P[2 * i + 1] = cy; }
  for (const [k, [a, b]] of Object.entries(spec.pts)) { P[2 * k] = cx + (ux * a + vx * b) * s; P[2 * k + 1] = cy + (uy * a + vy * b) * s; }
  return P;
}
/** يرسم المعاينة داخل canvas (مربع) من صورة الوجه + المؤثر. */
export function renderPreview(canvas, img, effectId, t = 0.7) {
  const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  g.clearRect(0, 0, W, H);
  if (img && img.complete && img.naturalWidth) g.drawImage(img, 0, 0, W, H); else { g.fillStyle = '#2b2b33'; g.fillRect(0, 0, W, H); }
  if (effectId && effectId !== 'none') drawEffect(g, effectId, buildFrame(previewPoints(W, H)), t);
}
