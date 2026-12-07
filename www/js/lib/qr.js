// Minimal offline QR Code generator (byte mode, error correction H, versions 1-10, auto mask).
// No dependencies, so it works inside the APK without network. Verified against an independent decoder.
export const QR_EC = { // version: [ecPerBlock, [[blocks, dataPerBlock], ...]]
  1: [17, [[1, 9]]], 2: [28, [[1, 16]]], 3: [22, [[2, 13]]], 4: [16, [[4, 9]]], 5: [22, [[2, 11], [2, 12]]],
  6: [28, [[4, 15]]], 7: [26, [[4, 13], [1, 14]]], 8: [26, [[4, 14], [2, 15]]], 9: [24, [[4, 12], [4, 13]]], 10: [28, [[6, 15], [2, 16]]],
};
const ALIGN = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30], 6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46], 10: [6, 28, 50] };
export const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
export const QR_LOG = LOG;
(() => { let x = 1; for (let i = 0; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; } for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]; })();
export const gmul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
function rsGen(n) { let p = [1]; for (let i = 0; i < n; i++) { const q = new Array(p.length + 1).fill(0); for (let j = 0; j < p.length; j++) { q[j] ^= p[j]; q[j + 1] ^= gmul(p[j], EXP[i]); } p = q; } return p; }
function rsEc(data, n) { const g = rsGen(n), r = new Array(n).fill(0); for (const d of data) { const f = d ^ r.shift(); r.push(0); if (f) for (let i = 0; i < n; i++) r[i] ^= gmul(g[i + 1], f); } return r; }
const dataCap = (v) => QR_EC[v][1].reduce((a, [b, d]) => a + b * d, 0);

export function makeQR(text, forceVersion = 0) {
  const bytes = [...new TextEncoder().encode(String(text))];
  let ver = 0;
  for (let v = 1; v <= 10; v++) if (4 + 8 + bytes.length * 8 <= dataCap(v) * 8) { ver = v; break; } // 4 mode + 8 count (v1-9) ; v10 uses 16-bit count, handled below
  if (ver === 10 && 4 + 16 + bytes.length * 8 > dataCap(10) * 8) ver = 0;
  if (forceVersion) ver = forceVersion;
  if (!ver) throw new Error('QR: text too long');
  const bits = [];
  const put = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4); put(bytes.length, ver < 10 ? 8 : 16); bytes.forEach((b) => put(b, 8));
  const capBits = dataCap(ver) * 8;
  put(0, Math.min(4, capBits - bits.length)); while (bits.length % 8) bits.push(0);
  const cw = []; for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; cw.length < dataCap(ver); pad ^= 0xec ^ 0x11) cw.push(pad);
  // split into blocks + error correction, interleave
  const [ecLen, groups] = QR_EC[ver]; const blocks = []; let pos = 0;
  for (const [n, d] of groups) for (let i = 0; i < n; i++) { const dat = cw.slice(pos, pos + d); pos += d; blocks.push({ dat, ec: rsEc(dat, ecLen) }); }
  const out = []; const maxD = Math.max(...blocks.map((b) => b.dat.length));
  for (let i = 0; i < maxD; i++) blocks.forEach((b) => { if (i < b.dat.length) out.push(b.dat[i]); });
  for (let i = 0; i < ecLen; i++) blocks.forEach((b) => out.push(b.ec[i]));
  const all = []; out.forEach((b) => put2(all, b, 8)); function put2(a, val, n) { for (let i = n - 1; i >= 0; i--) a.push((val >>> i) & 1); }
  for (let i = 0; i < (ver >= 2 && ver <= 6 ? 7 : 0); i++) all.push(0);

  const N = 17 + ver * 4;
  const mk = () => Array.from({ length: N }, () => new Array(N).fill(0));
  const M = mk(), F = mk(); // modules, function-pattern flags
  const set = (x, y, v) => { M[y][x] = v ? 1 : 0; F[y][x] = 1; };
  const finder = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= N || y >= N) continue; const d = Math.max(Math.abs(dx), Math.abs(dy)); set(x, y, d !== 2 && d !== 4); } };
  finder(3, 3); finder(N - 4, 3); finder(3, N - 4);
  const al = ALIGN[ver];
  for (const cy of al) for (const cx of al) { if ((cx === 6 && cy === 6) || (cx === 6 && cy === N - 7) || (cx === N - 7 && cy === 6)) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(cx + dx, cy + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
  for (let i = 8; i < N - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  set(8, N - 8, 1); // dark module
  const bch = (val, gen, nbits, topBit) => { let r = val << nbits; for (let i = topBit; i >= nbits; i--) if ((r >>> i) & 1) r ^= gen << (i - nbits); return r; };
  const fmtBits = (mask) => { const d = (2 << 3) | mask; return ((d << 10) | bch(d, 0x537, 10, 14)) ^ 0x5412; }; // ECC level H = 0b10
  const drawFormat = (mask) => {
    const f = fmtBits(mask), g = (i) => (f >>> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, g(i)); set(8, 7, g(6)); set(8, 8, g(7)); set(7, 8, g(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, g(i));
    for (let i = 0; i < 8; i++) set(N - 1 - i, 8, g(i));
    for (let i = 8; i < 15; i++) set(8, N - 15 + i, g(i));
    set(8, N - 8, 1);
  };
  drawFormat(0);
  if (ver >= 7) { const vi = (ver << 12) | bch(ver, 0x1f25, 12, 17); for (let i = 0; i < 18; i++) { const b = (vi >>> i) & 1, a = N - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, b); set(c, a, b); } }
  // place data in zigzag
  const place = () => { let k = 0; const arr = mk(); for (let right = N - 1; right >= 1; right -= 2) { if (right === 6) right = 5; for (let v = 0; v < N; v++) for (let j = 0; j < 2; j++) { const x = right - j, up = ((right + 1) & 2) === 0, y = up ? N - 1 - v : v; if (!F[y][x]) { arr[y][x] = k < all.length ? all[k] : 0; k++; } } } return arr; };
  const data = place();
  const masks = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
  const build = (m) => { const R = M.map((r) => r.slice()); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!F[y][x]) R[y][x] = data[y][x] ^ (masks[m](x, y) ? 1 : 0); return R; };
  const penalty = (R) => {
    let p = 0;
    const line = (get) => { for (let a = 0; a < N; a++) { let run = 1; for (let b = 1; b < N; b++) { if (get(a, b) === get(a, b - 1)) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else run = 1; } } };
    line((a, b) => R[a][b]); line((a, b) => R[b][a]);
    for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) { const c = R[y][x]; if (c === R[y][x + 1] && c === R[y + 1][x] && c === R[y + 1][x + 1]) p += 3; }
    const pat = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0], pat2 = pat.slice().reverse();
    for (let a = 0; a < N; a++) for (let b = 0; b <= N - 11; b++) for (const q of [pat, pat2]) { let h = true, v = true; for (let k = 0; k < 11; k++) { if (R[a][b + k] !== q[k]) h = false; if (R[b + k][a] !== q[k]) v = false; } if (h) p += 40; if (v) p += 40; }
    let dark = 0; R.forEach((r) => r.forEach((c) => { dark += c; })); p += Math.floor(Math.abs((dark * 100) / (N * N) - 50) / 5) * 10;
    return p;
  };
  let best = 0, bestP = Infinity, bestR = null;
  for (let m = 0; m < 8; m++) { const R = build(m); const p = penalty(R); if (p < bestP) { bestP = p; best = m; bestR = R; } }
  const final = bestR; const saveM = M; // draw format info for the chosen mask onto final
  M.splice(0, M.length, ...final); drawFormat(best);
  return { size: N, version: ver, mask: best, get: (x, y) => M[y][x] === 1, isFunction: (x, y) => F[y][x] === 1 };
}

// Render to an inline SVG string (rounded modules, quiet zone 2). logoRatio leaves a clear square in the middle.
export function qrSvgPath(qr, { quiet = 2, hole = 0.2 } = {}) {
  const n = qr.size, h = Math.round(n * hole) | 0, c0 = Math.floor((n - h) / 2), c1 = c0 + h; let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { if (!qr.get(x, y)) continue; if (x >= c0 && x < c1 && y >= c0 && y < c1) continue; d += `M${x + quiet} ${y + quiet}h1v1h-1z`; }
  return { d, view: n + quiet * 2, hole: { x: c0 + quiet, y: c0 + quiet, s: h } };
}
