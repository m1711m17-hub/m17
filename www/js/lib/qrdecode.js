// Offline QR decoder for NEXORA codes (byte mode, error correction H, versions 1-10) — pairs with qr.js.
// decodeQR(gray, w, h) takes a grayscale image (Uint8Array, one byte per pixel) and returns the text or null.
import { QR_EC, EXP, QR_LOG as LOG, gmul, makeQR } from './qr.js';

const ginv = (a) => EXP[255 - LOG[a]];

// ---------- Reed-Solomon (Berlekamp-Massey + Chien + Forney) ----------
function rsCorrect(msg, nsym) { // msg: data+ec codewords (highest degree first); returns corrected array or null
  const n = msg.length, S = []; let bad = false;
  for (let i = 0; i < nsym; i++) { let v = 0; for (const c of msg) v = gmul(v, EXP[i]) ^ c; S.push(v); if (v) bad = true; }
  if (!bad) return msg.slice();
  let C = [1], B = [1], L = 0, m = 1, b = 1;
  const addShift = (A, Bp, coef, shift) => { const R = A.slice(); while (R.length < Bp.length + shift) R.push(0); for (let i = 0; i < Bp.length; i++) R[i + shift] ^= gmul(coef, Bp[i]); return R; };
  for (let k = 0; k < nsym; k++) {
    let d = S[k]; for (let i = 1; i <= L; i++) d ^= gmul(C[i] || 0, S[k - i]);
    if (d === 0) { m++; continue; }
    const coef = gmul(d, ginv(b));
    if (2 * L <= k) { const T = C.slice(); C = addShift(C, B, coef, m); L = k + 1 - L; B = T; b = d; m = 1; }
    else { C = addShift(C, B, coef, m); m++; }
  }
  if (L * 2 > nsym) return null;
  const pos = [];
  for (let p = 0; p < n; p++) { let v = 0; const x = EXP[(255 - p) % 255]; for (let i = C.length - 1; i >= 0; i--) v = gmul(v, x) ^ C[i]; if (v === 0) pos.push(p); }
  if (pos.length !== L) return null;
  // omega = S(x) * sigma(x) mod x^nsym
  const om = new Array(nsym).fill(0); for (let i = 0; i < nsym; i++) for (let j = 0; j < C.length && i + j < nsym; j++) om[i + j] ^= gmul(S[i], C[j]);
  const out = msg.slice();
  for (const p of pos) {
    const X = EXP[p % 255], Xi = EXP[(255 - p) % 255];
    let o = 0; for (let i = om.length - 1; i >= 0; i--) o = gmul(o, Xi) ^ om[i];
    let dsig = 0; for (let i = 1; i < C.length; i += 2) { let pw = 1; for (let t = 0; t < i - 1; t++) pw = gmul(pw, Xi); dsig ^= gmul(C[i], pw); }
    if (!dsig) return null;
    out[n - 1 - p] ^= gmul(gmul(X, o), ginv(dsig));
  }
  for (let i = 0; i < nsym; i++) { let v = 0; for (const c of out) v = gmul(v, EXP[i]) ^ c; if (v) return null; }
  return out;
}

// ---------- binarisation (Bradley adaptive threshold via integral image) ----------
function binarize(gray, w, h) {
  const bw = new Uint8Array(w * h), I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += gray[y * w + x]; I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row; } }
  const s = Math.max(15, (Math.min(w, h) / 6) | 0) | 1, r = s >> 1;
  for (let y = 0; y < h; y++) { const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
    for (let x = 0; x < w; x++) { const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
      const sum = I[(y1 + 1) * (w + 1) + x1 + 1] - I[y0 * (w + 1) + x1 + 1] - I[(y1 + 1) * (w + 1) + x0] + I[y0 * (w + 1) + x0], cnt = (x1 - x0 + 1) * (y1 - y0 + 1);
      bw[y * w + x] = gray[y * w + x] * cnt < sum * 0.92 ? 1 : 0; } }
  return bw;
}

// ---------- finder pattern search ----------
function checkRatio(runs) { // runs = 5 run lengths B W B W B ; returns module size or 0
  const t = runs[0] + runs[1] + runs[2] + runs[3] + runs[4]; if (t < 7) return 0; const m = t / 7, tol = m * 0.6;
  return Math.abs(runs[0] - m) < tol && Math.abs(runs[1] - m) < tol && Math.abs(runs[2] - 3 * m) < 3 * tol && Math.abs(runs[3] - m) < tol && Math.abs(runs[4] - m) < tol ? m : 0;
}
function crossRuns(bw, w, h, x, y, dx, dy) { // runs through (x,y) centre, along direction; returns [5 runs] or null
  const get = (i) => { const px = x + dx * i, py = y + dy * i; return px < 0 || py < 0 || px >= w || py >= h ? -1 : bw[py * w + px]; };
  if (get(0) !== 1) return null;
  const runs = [0, 0, 0, 0, 0]; let i = 0;
  while (get(-i) === 1) i++; if (get(-i) === -1 && false) return null; runs[2] = i; const bk = i; // centre black, left part
  let j = 1; while (get(j) === 1) j++; runs[2] += j - 1; // centre run total
  let k = bk; while (get(-k) === 0) k++; runs[1] = k - bk; if (get(-k) === -1) return null; const k1 = k; while (get(-k) === 1) k++; runs[0] = k - k1; if (get(-k) === -1 && runs[0] === 0) return null;
  let q = j; while (get(q) === 0) q++; runs[3] = q - j; if (get(q) === -1) return null; const q1 = q; while (get(q) === 1) q++; runs[4] = q - q1;
  const centerOff = (j - 1 - (bk - 1)) / 2; // offset of the true centre from (x,y)
  return { runs, centerOff };
}
function findFinders(bw, w, h) {
  const cands = [];
  const add = (cx, cy, ms) => { for (const c of cands) if (Math.abs(c.x - cx) < c.ms * 1.2 && Math.abs(c.y - cy) < c.ms * 1.2 && Math.abs(c.ms - ms) < c.ms * 0.5) { c.x = (c.x * c.n + cx) / (c.n + 1); c.y = (c.y * c.n + cy) / (c.n + 1); c.ms = (c.ms * c.n + ms) / (c.n + 1); c.n++; return; } cands.push({ x: cx, y: cy, ms, n: 1 }); };
  for (let y = 0; y < h; y += 1) {
    let x = 0; const runs = [];
    // run-length encode the row
    let cur = bw[y * w], len = 0, start = 0; const rl = [];
    for (x = 0; x < w; x++) { const v = bw[y * w + x]; if (v === cur) len++; else { rl.push({ v: cur, len, start }); cur = v; len = 1; start = x; } }
    rl.push({ v: cur, len, start });
    for (let i = 0; i + 4 < rl.length; i++) {
      if (rl[i].v !== 1) continue;
      const r5 = [rl[i].len, rl[i + 1].len, rl[i + 2].len, rl[i + 3].len, rl[i + 4].len], ms = checkRatio(r5); if (!ms) continue;
      const cx = rl[i + 2].start + rl[i + 2].len / 2, cxi = Math.floor(cx);
      // verify vertically through the centre
      const col = []; let up = y, dn = y;
      const gv = (yy) => (yy < 0 || yy >= h ? -1 : bw[yy * w + cxi]);
      if (gv(y) !== 1) continue;
      let a = y; while (gv(a - 1) === 1) a--; let b = y; while (gv(b + 1) === 1) b++;
      let a2 = a - 1, w1 = 0; while (gv(a2) === 0) { w1++; a2--; } if (gv(a2) === -1) continue; let b1 = 0; while (gv(a2) === 1) { b1++; a2--; }
      let b2 = b + 1, w2 = 0; while (gv(b2) === 0) { w2++; b2++; } if (gv(b2) === -1) continue; let b3 = 0; while (gv(b2) === 1) { b3++; b2++; }
      const vr = [b1, w1, b - a + 1, w2, b3], vms = checkRatio(vr); if (!vms) continue;
      add(cx, a + (b - a + 1) / 2, (ms + vms) / 2);
    }
  }
  return cands.filter((c) => c.n >= 3).sort((p, q) => q.n - p.n).slice(0, 12);
}

// ---------- geometry ----------
function homography(src, dst) { // 4 point pairs -> 3x3 (as 8 params) mapping src -> dst
  const A = [], bb = [];
  for (let i = 0; i < 4; i++) { const [x, y] = src[i], [u, v] = dst[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); bb.push(u); A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); bb.push(v); }
  for (let c = 0; c < 8; c++) { let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; if (Math.abs(A[p][c]) < 1e-12) return null; [A[c], A[p]] = [A[p], A[c]]; [bb[c], bb[p]] = [bb[p], bb[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; bb[r] -= f * bb[c]; } }
  const h8 = bb.map((v, i) => v / A[i][i]);
  return (x, y) => { const d = h8[6] * x + h8[7] * y + 1; return [(h8[0] * x + h8[1] * y + h8[2]) / d, (h8[3] * x + h8[4] * y + h8[5]) / d]; };
}

const FORMAT_CODES = (() => { const t = []; const bch = (val, gen, nb, top) => { let r = val << nb; for (let i = top; i >= nb; i--) if ((r >>> i) & 1) r ^= gen << (i - nb); return r; };
  for (let d = 0; d < 32; d++) t.push({ d, code: ((d << 10) | bch(d, 0x537, 10, 14)) ^ 0x5412 }); return t; })();
const pop = (v) => { let c = 0; while (v) { c += v & 1; v >>>= 1; } return c; };
const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];

function decodeGrid(get, N, ver) { // get(x,y) -> 0/1 dark
  const fbits = (list) => list.reduce((a, [x, y], i) => a | (get(x, y) << i), 0);
  const c1 = fbits([[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]]);
  const c2 = fbits([...Array.from({ length: 8 }, (_, i) => [N - 1 - i, 8]), ...Array.from({ length: 7 }, (_, i) => [8, N - 7 + i])]);
  let best = null, bd = 99; for (const f of FORMAT_CODES) { const d = Math.min(pop(f.code ^ c1), pop(f.code ^ c2)); if (d < bd) { bd = d; best = f; } }
  if (!best || bd > 3) return null;
  if ((best.d >> 3) !== 2) return null; // only error-correction level H
  const mask = best.d & 7, tpl = makeQR('', ver);
  const bits = []; const mf = MASKS[mask];
  for (let right = N - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let v = 0; v < N; v++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? N - 1 - v : v; if (!tpl.isFunction(x, y)) bits.push(get(x, y) ^ (mf(x, y) ? 1 : 0)); } }
  const cw = []; for (let i = 0; i + 8 <= bits.length; i += 8) { let v = 0; for (let k = 0; k < 8; k++) v = (v << 1) | bits[i + k]; cw.push(v); }
  const [ecLen, groups] = QR_EC[ver]; const sizes = []; groups.forEach(([n, d]) => { for (let i = 0; i < n; i++) sizes.push(d); });
  const nb = sizes.length, maxD = Math.max(...sizes), dataBlocks = sizes.map(() => []), ecBlocks = sizes.map(() => []); let p = 0;
  for (let i = 0; i < maxD; i++) for (let b = 0; b < nb; b++) if (i < sizes[b]) dataBlocks[b].push(cw[p++]);
  for (let i = 0; i < ecLen; i++) for (let b = 0; b < nb; b++) ecBlocks[b].push(cw[p++]);
  const data = [];
  for (let b = 0; b < nb; b++) { const fixed = rsCorrect([...dataBlocks[b], ...ecBlocks[b]], ecLen); if (!fixed) return null; data.push(...fixed.slice(0, sizes[b])); }
  const rd = (pos, n) => { let v = 0; for (let i = 0; i < n; i++) { const byte = data[(pos + i) >> 3]; v = (v << 1) | ((byte >> (7 - ((pos + i) & 7))) & 1); } return v; };
  if (rd(0, 4) !== 4) return null; const cn = ver < 10 ? 8 : 16, len = rd(4, cn), out = [];
  if (4 + cn + len * 8 > data.length * 8) return null;
  for (let i = 0; i < len; i++) out.push(rd(4 + cn + i * 8, 8));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(new Uint8Array(out)); } catch { return null; }
}


// Module size measured along the direction from finder A towards point B (invariant to rotation).
function sizeAlong(bw, w, h, A, B) {
  const L = Math.hypot(B.x - A.x, B.y - A.y) || 1, ux = (B.x - A.x) / L, uy = (B.y - A.y) / L;
  const at = (t) => { const x = Math.round(A.x + ux * t), y = Math.round(A.y + uy * t); return x < 0 || y < 0 || x >= w || y >= h ? 0 : bw[y * w + x]; };
  let state = 1, trans = 0;
  for (let t = 0; t < L * 0.5; t += 0.25) { const v = at(t); if (v !== state) { state = v; trans++; if (trans === 3) return t / 3.5; } }
  return 0;
}
function attempt(bw, w, h, finders) {
  const tryTriple = (a, b, c) => {
    const d = (p, q) => Math.hypot(p.x - q.x, p.y - q.y), ab = d(a, b), ac = d(a, c), bc = d(b, c);
    let TL, P, Q; if (bc >= ab && bc >= ac) { TL = a; P = b; Q = c; } else if (ac >= ab && ac >= bc) { TL = b; P = a; Q = c; } else { TL = c; P = a; Q = b; }
    const cross = (P.x - TL.x) * (Q.y - TL.y) - (P.y - TL.y) * (Q.x - TL.x); const TR = cross > 0 ? P : Q, BL = cross > 0 ? Q : P;
    if (Math.max(a.ms, b.ms, c.ms) > 1.6 * Math.min(a.ms, b.ms, c.ms)) return null;
    const dTR = d(TL, TR), dBL = d(TL, BL); if (Math.abs(dTR - dBL) > 0.35 * Math.max(dTR, dBL)) return null;
    const ests = [sizeAlong(bw, w, h, TL, TR), sizeAlong(bw, w, h, TL, BL), sizeAlong(bw, w, h, TR, TL), sizeAlong(bw, w, h, BL, TL)].filter((v) => v > 1);
    const ms = ests.length ? ests.reduce((p, q) => p + q, 0) / ests.length : (a.ms + b.ms + c.ms) / 3;
    const dim0 = (dTR + dBL) / 2 / ms + 7, ver0 = Math.round((dim0 - 17) / 4);
    const out = [];
    for (const ver of [ver0, ver0 - 1, ver0 + 1]) { if (ver < 1 || ver > 10) continue; const N = 17 + 4 * ver;
      const BR0 = [TR.x + BL.x - TL.x, TR.y + BL.y - TL.y]; let src = [[3.5, 3.5], [N - 3.5, 3.5], [3.5, N - 3.5], [N - 3.5, N - 3.5]], dst = [[TL.x, TL.y], [TR.x, TR.y], [BL.x, BL.y], BR0];
      let map = homography(src, dst); if (!map) continue;
      const sample = (m) => (x, y) => { const [px, py] = m(x + 0.5, y + 0.5), ix = Math.round(px), iy = Math.round(py); if (ix < 1 || iy < 1 || ix >= w - 1 || iy >= h - 1) return 0; let n = bw[iy * w + ix] * 2; n += bw[iy * w + ix - 1] + bw[iy * w + ix + 1] + bw[(iy - 1) * w + ix] + bw[(iy + 1) * w + ix]; return n >= 4 ? 1 : 0; };
      let res = decodeGrid(sample(map), N, ver); if (res !== null) return res;
      if (ver >= 2) { // refine with the alignment pattern (perspective)
        const ax = N - 6.5, ay = N - 6.5, [ex, ey] = map(ax, ay), rad = Math.max(3, ms * 4); let best = null, bs = -1;
        for (let yy = Math.round(ey - rad); yy <= Math.round(ey + rad); yy++) for (let xx = Math.round(ex - rad); xx <= Math.round(ex + rad); xx++) {
          if (xx < 0 || yy < 0 || xx >= w || yy >= h || bw[yy * w + xx] !== 1) continue;
          const r = Math.max(1, Math.round(ms)); let sc = 0, tot = 0; for (let dy = -2 * r; dy <= 2 * r; dy += 1) for (let dx = -2 * r; dx <= 2 * r; dx += 1) { const px = xx + dx, py = yy + dy; if (px < 0 || py < 0 || px >= w || py >= h) continue; const ring = Math.max(Math.abs(dx), Math.abs(dy)) / r, want = ring < 0.5 ? 1 : ring < 1.5 ? 0 : 1; tot++; if (bw[py * w + px] === want) sc++; }
          const score = sc / tot; if (score > bs) { bs = score; best = [xx, yy]; } }
        if (best && bs > 0.7) { { let sx = 0, sy = 0, sn = 0; const rr = Math.max(2, Math.round(ms * 1.2)); for (let dy = -rr; dy <= rr; dy++) for (let dx = -rr; dx <= rr; dx++) { const px = best[0] + dx, py = best[1] + dy; if (px >= 0 && py >= 0 && px < w && py < h && bw[py * w + px] === 1 && Math.max(Math.abs(dx), Math.abs(dy)) <= ms * 0.9) { sx += px; sy += py; sn++; } } if (sn) best = [sx / sn, sy / sn]; } dst = [[TL.x, TL.y], [TR.x, TR.y], [BL.x, BL.y], best]; src = [[3.5, 3.5], [N - 3.5, 3.5], [3.5, N - 3.5], [ax, ay]]; map = homography(src, dst); if (map) { res = decodeGrid(sample(map), N, ver); if (res !== null) return res; } }
      }
    }
    return null;
  };
  const f = finders; const n = Math.min(f.length, 8);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) { const r = tryTriple(f[i], f[j], f[k]); if (r !== null) return r; }
  return null;
}

export function decodeQR(gray, w, h) {
  const bw = binarize(gray, w, h); const finders = findFinders(bw, w, h);
  if (finders.length < 3) return null;
  return attempt(bw, w, h, finders);
}
