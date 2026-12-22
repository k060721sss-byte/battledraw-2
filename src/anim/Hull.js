// 네발짐승 몸통·머리를 어느 방향에서든 한 덩어리로 보이게: 옆모습 윤곽 + 몸 두께를 나타내는 고리를 화면에 눌러 놓고 바깥선(볼록 껍질)을 땀
// 조절점 곡선(smoothPath와 같은 모양)을 점으로 풀어 냄
export function sample(q, m = 3) {
  const n = q.length, o = [];
  for (let i = 0; i < n; i++) {
    const p = q[(i + n - 1) % n], a = q[i], b = q[(i + 1) % n];
    const x0 = (p[0] + a[0]) / 2, y0 = (p[1] + a[1]) / 2, x1 = (a[0] + b[0]) / 2, y1 = (a[1] + b[1]) / 2;
    for (let j = 0; j < m; j++) { const t = j / m, u = 1 - t; o.push([u * u * x0 + 2 * u * t * a[0] + t * t * x1, u * u * y0 + 2 * u * t * a[1] + t * t * y1]); }
  }
  return o;
}
export const RING = [];   // 12각 고리
for (let i = 0; i < 12; i++) RING.push([Math.cos(i / 12 * Math.PI * 2), Math.sin(i / 12 * Math.PI * 2)]);
// side: 옆모습 윤곽 [[x, y]…], rings: [[x, y, 옆 반지름, 위아래 반지름]…] (몸 기준). 결과는 화면 점 목록
export function bodyHull(v, side, rings) {
  const pts = [], o = {};
  for (const [x, y] of side) { v.p(x, y, 0, o); pts.push([o.x, o.y]); }
  for (const [x, y, w, h] of rings) for (const [a, b] of RING) { v.p(x, y + b * h, a * w, o); pts.push([o.x, o.y]); }
  return even(hull(pts), 15);
}
// 둘레를 같은 간격의 점 n개로 다시 찍음: 곡선으로 이으면 뾰족한 모서리가 둥글어짐
export function even(h, n) {
  let L = 0; const m = h.length;
  for (let i = 0; i < m; i++) { const a = h[i], b = h[(i + 1) % m]; L += Math.hypot(b[0] - a[0], b[1] - a[1]); }
  const o = [], st = L / n; let at = 0;
  for (let i = 0; i < m; i++) {
    const a = h[i], b = h[(i + 1) % m], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    while (at < l) { const t = at / l; o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); at += st; }
    at -= l;
  }
  return o;
}
export function hull(p) {
  p.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length > 1 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length > 1 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop();
  return lo.concat(up);
}
