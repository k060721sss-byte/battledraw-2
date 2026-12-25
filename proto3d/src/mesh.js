// 도형(SDF)을 매끈하게 녹여 붙여 하나의 입체로 만드는 도구.
// 2D판의 "부위별 도형 + 외곽선 합침"을 그대로 입체로 옮긴 것: 도형 목록 → 표면(surface nets) → 뼈 가중치까지 자동.
import * as THREE from '../lib/three.module.min.js';

const hyp = Math.hypot;
// --- 도형 ---
export const ell = (c, r, bone = 0) => ({ bone, box: [c.map((v, i) => v - r[i]), c.map((v, i) => v + r[i])], f: (x, y, z) => {
  const a = (x - c[0]) / r[0], b = (y - c[1]) / r[1], d = (z - c[2]) / r[2];
  const k0 = hyp(a, b, d), k1 = hyp(a / r[0], b / r[1], d / r[2]);
  return k1 < 1e-6 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1;
} });
// 굵기가 변하는 둥근 막대
export const cone = (a, b, ra, rb, bone = 0) => {
  const d = b.map((v, i) => v - a[i]), L2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2, R = Math.max(ra, rb);
  return { bone, box: [a.map((v, i) => Math.min(v, b[i]) - R), a.map((v, i) => Math.max(v, b[i]) + R)], f: (x, y, z) => {
    const t = Math.max(0, Math.min(1, ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / L2));
    return hyp(x - a[0] - d[0] * t, y - a[1] - d[1] * t, z - a[2] - d[2] * t) - (ra + (rb - ra) * t);
  } };
};
export const rbox = (c, h, r, bone = 0) => ({ bone, box: [c.map((v, i) => v - h[i]), c.map((v, i) => v + h[i])], f: (x, y, z) => {
  const a = Math.abs(x - c[0]) - h[0] + r, b = Math.abs(y - c[1]) - h[1] + r, d = Math.abs(z - c[2]) - h[2] + r;
  return hyp(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(Math.max(a, b, d), 0) - r;
} });
// 아래쪽을 y0에서 평평하게 자름
export const above = (p, y0) => ({ ...p, box: [[p.box[0][0], y0, p.box[0][2]], p.box[1]], f: (x, y, z) => Math.max(p.f(x, y, z), y0 - y) });

const smin = (a, b, k) => { if (k <= 0) return Math.min(a, b); const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

// 부품 하나를 표면으로. piece: { p:도형들, k:녹는 정도, c:색, ol:외곽선 0/1, mix:(x,y,z,n)=>둘째 색 비율, cell:격자 배수, mirror }
function net(piece, cell) {
  const P = piece.p, k = piece.k ?? 0.08;
  cell *= piece.cell ?? 1;
  const f = (x, y, z) => { let d = P[0].f(x, y, z); for (let i = 1; i < P.length; i++) d = smin(d, P[i].f(x, y, z), k); return d; };
  const lo = [0, 1, 2].map((i) => Math.min(...P.map((q) => q.box[0][i])) - cell * 1.5 - k * 0.3);
  const hi = [0, 1, 2].map((i) => Math.max(...P.map((q) => q.box[1][i])) + cell * 1.5 + k * 0.3);
  const n = lo.map((v, i) => Math.ceil((hi[i] - v) / cell) + 1), [nx, ny, nz] = n;
  const V = new Float32Array(nx * ny * nz), id = (x, y, z) => x + nx * (y + ny * z);
  for (let z = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) V[id(x, y, z)] = f(lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell);
  const map = new Int32Array(V.length).fill(-1), pos = [], nor = [], skin = [], idx = [], mix = [];
  const e = cell * 0.2;
  const grad = (x, y, z) => { const a = f(x + e, y, z) - f(x - e, y, z), b = f(x, y + e, z) - f(x, y - e, z), c = f(x, y, z + e) - f(x, y, z - e), l = hyp(a, b, c) || 1; return [a / l, b / l, c / l]; };
  const E = [[0, 1], [0, 2], [0, 4], [1, 3], [1, 5], [2, 3], [2, 6], [3, 7], [4, 5], [4, 6], [5, 7], [6, 7]];
  for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
    const v = []; let neg = 0;
    for (let i = 0; i < 8; i++) { v[i] = V[id(x + (i & 1), y + ((i >> 1) & 1), z + (i >> 2))]; if (v[i] < 0) neg++; }
    if (neg === 0 || neg === 8) continue;
    let sx = 0, sy = 0, sz = 0, c = 0;
    for (const [a, b] of E) if (v[a] < 0 !== v[b] < 0) {
      const t = v[a] / (v[a] - v[b]);
      sx += (a & 1) + ((b & 1) - (a & 1)) * t; sy += ((a >> 1) & 1) + (((b >> 1) & 1) - ((a >> 1) & 1)) * t; sz += (a >> 2) + ((b >> 2) - (a >> 2)) * t; c++;
    }
    let px = lo[0] + (x + sx / c) * cell, py = lo[1] + (y + sy / c) * cell, pz = lo[2] + (z + sz / c) * cell;
    // 진짜 표면으로 살짝 당겨 붙임
    for (let i = 0; i < 2; i++) { const g = grad(px, py, pz), d = Math.max(-cell, Math.min(cell, f(px, py, pz))); px -= g[0] * d; py -= g[1] * d; pz -= g[2] * d; }
    const g = grad(px, py, pz);
    map[id(x, y, z)] = pos.length / 3; pos.push(px, py, pz); nor.push(...g);
    // 가까운 도형의 뼈를 따라감 (가장 센 두 개만)
    const w = {}, ds = P.map((q) => q.f(px, py, pz)), m = Math.min(...ds), bl = piece.blend ?? 0.16;
    ds.forEach((d, i) => { const q = Math.max(0, 1 - (d - m) / bl); w[P[i].bone] = Math.max(w[P[i].bone] || 0, q * q); });
    const s = Object.entries(w).sort((a, b) => b[1] - a[1]), a0 = s[0], a1 = s[1] || [a0[0], 0];
    skin.push(+a0[0], +a1[0], a0[1] / (a0[1] + a1[1]), piece.ol ?? 1);
    mix.push(piece.mix ? piece.mix(px, py, pz, g) : 0);
  }
  const quad = (a, b, c, d) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    const p = (i, j) => pos[i * 3 + j], u = [0, 1, 2].map((j) => p(c, j) - p(a, j)), v = [0, 1, 2].map((j) => p(d, j) - p(b, j));
    const cx = u[1] * v[2] - u[2] * v[1], cy = u[2] * v[0] - u[0] * v[2], cz = u[0] * v[1] - u[1] * v[0];
    const s = [a, b, c, d].reduce((q, i) => q + cx * nor[i * 3] + cy * nor[i * 3 + 1] + cz * nor[i * 3 + 2], 0);
    if (s > 0) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c);
  };
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const s = V[id(x, y, z)] < 0;
    if (s !== V[id(x + 1, y, z)] < 0) quad(map[id(x, y, z)], map[id(x, y - 1, z)], map[id(x, y - 1, z - 1)], map[id(x, y, z - 1)]);
    if (s !== V[id(x, y + 1, z)] < 0) quad(map[id(x, y, z)], map[id(x - 1, y, z)], map[id(x - 1, y, z - 1)], map[id(x, y, z - 1)]);
    if (s !== V[id(x, y, z + 1)] < 0) quad(map[id(x, y, z)], map[id(x - 1, y, z)], map[id(x - 1, y - 1, z)], map[id(x, y - 1, z)]);
  }
  const c = new THREE.Color(piece.c), col = [];
  for (let i = 0; i < pos.length / 3; i++) col.push(c.r, c.g, c.b);
  return { pos, nor, skin, col, mix, idx };
}
// 좌우 짝: x를 뒤집고 +x쪽 뼈(홀수로 시작하는 짝)를 -x쪽으로
function flip(g, pair) {
  const o = { pos: g.pos.map((v, i) => (i % 3 ? v : -v)), nor: g.nor.map((v, i) => (i % 3 ? v : -v)), col: g.col, mix: g.mix, idx: [],
    skin: g.skin.map((v, i) => (i % 4 < 2 ? pair[v] ?? v : v)) };
  for (let i = 0; i < g.idx.length; i += 3) o.idx.push(g.idx[i], g.idx[i + 2], g.idx[i + 1]);
  return o;
}
// lv: 0 가까이, 1 중간, 2 멀리(작은 부품은 빼고 거칠게)
export function build(pieces, cell, pair = {}, lv = 0) {
  const A = { pos: [], nor: [], skin: [], col: [], mix: [], idx: [] };
  const add = (g) => { const b = A.pos.length / 3; for (const k of ['pos', 'nor', 'skin', 'col', 'mix']) for (const v of g[k]) A[k].push(v); for (const i of g.idx) A.idx.push(i + b); };
  for (const p of pieces) {
    if (lv === 2 && p.max && p.max < 0.06) continue;
    // 거친 격자에서 너무 작은 부품이 사라지지 않게 크기에 맞춰 격자를 줄임
    const g = net(p, p.max ? Math.min(cell, p.max * [1, 1.6, 2.4][lv]) : cell);
    add(g); if (p.mirror) add(flip(g, pair));
  }
  const G = new THREE.BufferGeometry(), F = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
  G.setAttribute('position', F(A.pos, 3)); G.setAttribute('normal', F(A.nor, 3)); G.setAttribute('color', F(A.col, 3));
  G.setAttribute('aSkin', F(A.skin, 4)); G.setAttribute('aMix', F(A.mix, 1)); G.setIndex(A.idx);
  return G;
}
