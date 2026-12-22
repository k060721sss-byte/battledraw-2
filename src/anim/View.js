import { clamp } from './Ease.js';
// 유닛이 보는 방향(바닥 각도)과, 몸 기준 좌표를 화면에 눌러 그리는 도구.
//  몸 기준 좌표: x = 앞, y = 아래(+)·위(-), s = 오른쪽 옆. 각도 a: 0 = 화면 오른쪽, π/2 = 아래(보는 사람 쪽), -π/2 = 위
//  대형 석궁과 같은 비율(K)로 바닥 깊이를 눌러서, 어느 방향을 봐도 목표 쪽으로 정확히 뻗어 보임
export const K = 0.55;
const PI2 = Math.PI * 2;
export const wrap = (a) => { while (a > Math.PI) a -= PI2; while (a < -Math.PI) a += PI2; return a; };

export class View {
  // lim: 옆모습에서 최대로 돌아가는 각도 (네발짐승은 완전 정면까지 돌리지 않음)
  constructor(facing, lim = Math.PI / 2) { this.lim = lim; this.t = this.a = facing > 0 ? 0 : Math.PI; this.set(this.a); }
  set(a) {
    this.a = wrap(a);
    this.c = Math.cos(this.a); this.n = Math.sin(this.a);
    this.f = this.c >= 0 ? 1 : -1;   // 화면에서 보는 쪽 (좌우)
  }
  // 화면에서 (dx, dy) 쪽을 보게 돌림. rate = 초당 최대 회전(rad)
  look(dt, dx, dy, rate = 13) { if (Math.abs(dx) + Math.abs(dy) > 0.5) this.to(dt, Math.atan2(dy / K, dx), rate); else this.to(dt, this.t, rate); }
  side(dt, facing, rate = 16) { this.to(dt, facing > 0 ? 0 : Math.PI, rate); }
  to(dt, a, rate) {
    if (this.lim < 1.57) {   // 정면·뒷면 가까이는 막고, 좌우가 바뀔 땐 조금 넘어가야 바꿈 (까딱거림 방지)
      const up = Math.sin(a) < 0 ? -1 : 1, c = Math.cos(a);
      const f = Math.abs(c) < 0.12 ? (Math.cos(this.t) >= 0 ? 1 : -1) : c >= 0 ? 1 : -1;
      const e = Math.min(this.lim, Math.asin(clamp(Math.abs(Math.sin(a)), 0, 1)));
      a = f > 0 ? up * e : Math.PI - up * e;
    }
    this.t = a = wrap(a);
    let d = wrap(a - this.a);
    if (Math.abs(d) > 2.9) d = Math.abs(d) * (this.c >= 0 ? 1 : -1);   // 뒤로 돌 땐 얼굴이 보이는 앞쪽으로 돌아감
    this.set(this.a + clamp(d * (1 - Math.exp(-18 * dt)), -rate * dt, rate * dt));
  }
  // 몸 기준 (x, y, s) → 화면 (유닛 발밑 기준). d = 보는 사람에게 가까운 정도
  p(x, y, s = 0, o = {}) {
    o.d = x * this.n + s * this.c;
    o.x = x * this.c - s * this.n; o.y = y + o.d * K;
    return o;
  }
  // 유닛 위치 기준 바닥 좌표 (착지점·총구처럼 월드에 놓을 때). 높이는 따로
  gx(x, s = 0) { return x * this.c - s * this.n; }
  gy(x, s = 0) { return (x * this.n + s * this.c) * K; }
}

// 다리: 화면에서 엉덩이 h → 발 (fx, fy). 무릎은 보는 방향으로 굽음 (정면·뒷면에선 거의 안 보임). bend -1이면 반대로(짐승 뒷다리)
export function legIK(v, h, fx, fy, l1, l2, bend = 1, o = {}) {
  let dx = fx - h.x, dy = fy - h.y;
  const d0 = Math.hypot(dx, dy) || 0.001, d = Math.min(d0, l1 + l2 - 0.01), ux = dx / d0, uy = dy / d0;
  const a = clamp((l1 * l1 + d * d - l2 * l2) / (2 * d), -l1, l1), hh = Math.sqrt(Math.max(0, l1 * l1 - a * a)) * bend;
  const bx = v.c, by = v.n * K, k = bx * ux + by * uy;
  let qx = bx - k * ux, qy = by - k * uy;
  const q = Math.hypot(qx, qy), m = q > 0.001 ? Math.min(1, Math.abs(v.c) * 1.25) / q : 0;
  o.h = h; o.k = { x: h.x + ux * a + qx * m * hh, y: h.y + uy * a + qy * m * hh };
  o.f = { x: h.x + ux * d, y: h.y + uy * d };
  return o;
}

// 팔: 몸 기준 3차원 IK. 팔꿈치는 앞뒤 면에서 (팔 방향을 90° 돌린 쪽) + 바깥쪽 out으로 굽음. 결과는 화면 좌표
export function armIK(v, s, h, l1, l2, out = 0, bend = 1) {
  const dx = h.x - s.x, dy = h.y - s.y, ds = h.s - s.s;
  const d0 = Math.hypot(dx, dy, ds) || 0.001, d = clamp(d0, Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.01);
  const ux = dx / d0, uy = dy / d0, us = ds / d0;
  const a = (l1 * l1 + d * d - l2 * l2) / (2 * d), hh = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  const w = Math.hypot(ux, uy) || 0.001;
  let px = -uy / w * bend, py = ux / w * bend, ps = out;
  const k = px * ux + py * uy + ps * us; px -= k * ux; py -= k * uy; ps -= k * us;
  const q = hh / (Math.hypot(px, py, ps) || 1);
  return { h: v.p(s.x, s.y, s.s), k: v.p(s.x + ux * a + px * q, s.y + uy * a + py * q, s.s + us * a + ps * q), f: v.p(s.x + ux * d, s.y + uy * d, s.s + us * d) };
}

// 자세 표: 상태마다 정해 둔 숫자들을 목표로 부드럽게 옮겨 감
export class PoseMix {
  constructor(base) { this.v = { ...base }; }
  to(dt, pose, rate) { const k = 1 - Math.exp(-rate * dt), v = this.v; for (const i in v) v[i] += ((pose[i] ?? 0) - v[i]) * k; return v; }
}

// 두 발이 땅에 닿도록 엉덩이를 낮춤 (발이 멀리 벌어졌는데 몸이 높으면 공중에 떠 보임). feet = [[dx, dy, lift], …] 화면 좌표, len = 다리 길이
export function reachDown(hipX, hipY, feet, len, max) {
  let y = hipY;
  for (const [fx, fy, lift] of feet) {
    if (lift > 1) continue;
    const dx = fx - hipX, h = Math.sqrt(Math.max(0, len * len - dx * dx));
    y = Math.max(y, fy - h);
  }
  return Math.min(y, hipY + max);
}

// 발이 몸에서 너무 멀리 떨어져 보이지 않게 (뛰어들거나 밀려날 때) 바닥 거리 r 안으로 당김
export function nearFoot(dx, dy, r) {
  const d = Math.hypot(dx, dy / K), k = d > r ? r / d : 1;
  return [dx * k, dy * k];
}
