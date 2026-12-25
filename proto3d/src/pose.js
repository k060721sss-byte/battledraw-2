// 자세: 걸음·공격마다 관절 위치를 계산(발 고정 + 2관절 IK)하고, 관절 위치에서 뼈 행렬을 만듦.
// 래그돌도 같은 관절 배열을 쓰기 때문에 "애니메이션 ↔ 물리"가 끊김 없이 이어짐.
import { REST } from './models.js';

export const SA = 0, SB = 1, HA = 2, HB = 3, HD = 4, EA = 5, EB = 6, WA = 7, WB = 8, KA = 9, KB = 10, FA = 11, FB = 12, NJ = 13;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const { sin, cos, PI, hypot, max, min, abs, sqrt } = Math, TAU = PI * 2;

// --- 관절 → 뼈 행렬 ---
const F = new Float32Array(12);
// 원점 o, 주축 a, 힌트 h → 직교 좌표계(9) + 원점(3)
function frame(out, ox, oy, oz, ax, ay, az, hx, hy, hz) {
  let l = hypot(ax, ay, az) || 1; ax /= l; ay /= l; az /= l;
  let zx = ay * hz - az * hy, zy = az * hx - ax * hz, zz = ax * hy - ay * hx; l = hypot(zx, zy, zz);
  if (l < 0.12) { zx = ay * 0.31 - az * 0.9; zy = az * 0.3 - ax * 0.31; zz = ax * 0.9 - ay * 0.3; l = hypot(zx, zy, zz) || 1; }
  zx /= l; zy /= l; zz /= l;
  out[0] = ax; out[1] = ay; out[2] = az; out[3] = zy * az - zz * ay; out[4] = zz * ax - zx * az; out[5] = zx * ay - zy * ax;
  out[6] = zx; out[7] = zy; out[8] = zz; out[9] = ox; out[10] = oy; out[11] = oz;
}
// 쉬는 자세 대비 변환을 data에 씀 (3x4, 행 우선)
function put(d, o, r, s) {
  const a = F;
  for (let i = 0; i < 3; i++) {
    const x = a[i], y = a[3 + i], z = a[6 + i];
    const m0 = (x * r[0] + y * r[3] + z * r[6]) * s, m1 = (x * r[1] + y * r[4] + z * r[7]) * s, m2 = (x * r[2] + y * r[5] + z * r[8]) * s;
    d[o + i * 4] = m0; d[o + i * 4 + 1] = m1; d[o + i * 4 + 2] = m2; d[o + i * 4 + 3] = a[9 + i] - (m0 * r[9] + m1 * r[10] + m2 * r[11]);
  }
}
function restRig(k) {
  const R = REST[k], j = new Float32Array(NJ * 3), set = (i, v, s) => { j[i * 3] = v[0] * s; j[i * 3 + 1] = v[1]; j[i * 3 + 2] = v[2]; };
  [['sh', SA], ['hip', HA], ['el', EA], ['ha', WA], ['kn', KA], ['ft', FA]].forEach(([n, i]) => { set(i, R[n], 1); set(i + 1, R[n], -1); });
  set(HD, R.head, 1);
  const len = (a, b) => hypot(j[a * 3] - j[b * 3], j[a * 3 + 1] - j[b * 3 + 1], j[a * 3 + 2] - j[b * 3 + 2]);
  const sp = [0, R.sh[1] - R.hip[1], R.sh[2] - R.hip[2]], sl = hypot(...sp), up = [0, sp[1] / sl, sp[2] / sl];
  // 목 위치를 가슴 좌표(등뼈 방향, 앞 방향)로
  const nk = [R.neck[1] - R.sh[1], R.neck[2] - R.sh[2]];
  const rig = { j, len, a1: len(SA, EA), a2: len(EA, WA), l1: len(HA, KA), l2: len(KA, FA), spine: sl, th0: Math.atan2(sp[1], sp[2]), sw: R.sh[0], hw: R.hip[0],
    neckUp: nk[0] * up[1] + nk[1] * up[2], neckFw: -nk[0] * up[2] + nk[1] * up[1], headL: hypot(R.head[1] - R.neck[1], R.head[2] - R.neck[2]), rest: [] };
  const tmp = new Float32Array(13 * 12);
  frames(rig, j, { hd: [0, R.head[1] - R.neck[1], R.head[2] - R.neck[2]], fd: [0, 0, 1, 0, 0, 1], rt: [1, 0, 0] }, 1, null, 0, tmp);
  for (let i = 0; i < 13; i++) rig.rest.push(tmp.slice(i * 12, i * 12 + 12));
  return rig;
}
const LIMB = [[SA, EA, 3], [SB, EB, 4], [EA, WA, 5], [EB, WB, 6], [HA, KA, 7], [HB, KB, 8], [KA, FA, 9], [KB, FB, 10]];
// ex: 애니메이션일 때 머리·발 방향 (없으면 래그돌: 관절에서 추정)
export function frames(rig, j, ex, s, data, off, raw) {
  const mx = (a, b, i) => (j[a * 3 + i] + j[b * 3 + i]) / 2;
  const cx = mx(SA, SB, 0), cy = mx(SA, SB, 1), cz = mx(SA, SB, 2), px = mx(HA, HB, 0), py = mx(HA, HB, 1), pz = mx(HA, HB, 2);
  const ux = cx - px, uy = cy - py, uz = cz - pz;
  const X = j[0] - j[3], Y = j[1] - j[4], Z = j[2] - j[5], hx = j[6] - j[9], hy = j[7] - j[10], hz = j[8] - j[11];
  const out = (b) => { if (raw) raw.set(F, b * 12); else put(data, off + b * 12, rig.rest[b], s); };
  frame(F, px, py, pz, hx, hy, hz, ux, uy, uz); out(0);
  frame(F, cx, cy, cz, X, Y, Z, ux, uy, uz);
  // 목 = 가슴에서 등뼈 방향 + 앞 방향(= 옆 × 등뼈)
  const nx = cx + (F[3] * rig.neckUp + F[6] * rig.neckFw) * s, ny = cy + (F[4] * rig.neckUp + F[7] * rig.neckFw) * s, nz = cz + (F[5] * rig.neckUp + F[8] * rig.neckFw) * s;
  out(1);
  if (ex) {
    const h = ex.hd, l = (rig.headL * s) / (hypot(h[0], h[1], h[2]) || 1);
    j[HD * 3] = nx + h[0] * l; j[HD * 3 + 1] = ny + h[1] * l; j[HD * 3 + 2] = nz + h[2] * l;
    frame(F, nx, ny, nz, h[0], h[1], h[2], ex.rt[0], ex.rt[1], ex.rt[2]);
  } else frame(F, nx, ny, nz, j[HD * 3] - nx, j[HD * 3 + 1] - ny, j[HD * 3 + 2] - nz, X, Y, Z);
  out(2);
  for (const [a, b, n] of LIMB) {
    const leg = n > 6;
    frame(F, j[a * 3], j[a * 3 + 1], j[a * 3 + 2], j[b * 3] - j[a * 3], j[b * 3 + 1] - j[a * 3 + 1], j[b * 3 + 2] - j[a * 3 + 2], leg ? hx : X, leg ? hy : Y, leg ? hz : Z);
    out(n);
    if (n > 8 && !ex) {   // 발은 정강이를 그대로 따라감
      const M = data, o = off + n * 12; M.copyWithin(off + (n + 2) * 12, o, o + 12);
    }
  }
  if (ex) for (let i = 0; i < 2; i++) {
    const k = (FA + i) * 3, f = ex.fd, q = i * 3;
    frame(F, j[k], j[k + 1], j[k + 2], f[q], f[q + 1], f[q + 2], ex.rt[0], ex.rt[1], ex.rt[2]); out(11 + i);
  }
}
export const RIG = { ape: restRig('ape'), man: restRig('man') };

// --- 2관절 IK: a에서 t로, 굽는 쪽 p. 팔꿈치 m, 닿는 끝 e(팔 길이를 넘으면 잘림) ---
const L = new Float32Array(NJ * 3);
function ik(a, m, e, tx, ty, tz, l1, l2, px, py, pz) {
  const ax = L[a * 3], ay = L[a * 3 + 1], az = L[a * 3 + 2];
  let dx = tx - ax, dy = ty - ay, dz = tz - az, d = hypot(dx, dy, dz) || 1e-4;
  dx /= d; dy /= d; dz /= d; d = clamp(d, abs(l1 - l2) + 0.05, (l1 + l2) * 0.995);
  const c = (l1 * l1 + d * d - l2 * l2) / (2 * d), h = sqrt(max(0, l1 * l1 - c * c)), q = px * dx + py * dy + pz * dz;
  px -= dx * q; py -= dy * q; pz -= dz * q; const pl = hypot(px, py, pz) || 1;
  L[m * 3] = ax + dx * c + (px / pl) * h; L[m * 3 + 1] = ay + dy * c + (py / pl) * h; L[m * 3 + 2] = az + dz * c + (pz / pl) * h;
  L[e * 3] = ax + dx * d; L[e * 3 + 1] = ay + dy * d; L[e * 3 + 2] = az + dz * d;
}
// 딛는 동안은 바닥에 고정(몸이 지나감), 드는 동안은 앞으로 호를 그림. S = 딛는 동안 몸이 지나가는 거리
const st = { z: 0, y: 0, u: 0 };
function step(p, duty, S, lift) {
  p -= Math.floor(p);
  if (p < duty) { st.z = S * (0.5 - p / duty); st.y = 0; st.u = 0; }
  else { const u = (p - duty) / (1 - duty); st.z = S * (smooth(u) - 0.5); st.y = lift * sin(PI * u); st.u = u; }
  return st;
}
function torso(rig, py, pz, th, tw, roll) {
  const c = cos(tw), s = sin(tw), cy = py + sin(th) * rig.spine, cz = pz + cos(th) * rig.spine;
  L[0] = c * rig.sw; L[1] = cy + roll * rig.sw; L[2] = cz - s * rig.sw; L[3] = -c * rig.sw; L[4] = cy - roll * rig.sw; L[5] = cz + s * rig.sw;
  L[6] = rig.hw; L[7] = py - roll * rig.hw * 0.7; L[8] = pz + s * 0.3 * rig.hw; L[9] = -rig.hw; L[10] = py + roll * rig.hw * 0.7; L[11] = pz - s * 0.3 * rig.hw;
}
const ex = { hd: [0, 0, 1], fd: [0, 0, 1, 0, 0, 1], rt: [1, 0, 0] };
export const gun = new Float32Array(9);   // 총: 위치, 방향 (월드)

// --- 고릴라 ---
export const APE_T = { slam: [0.4, 0.1, 0.42], swipe: [0.26, 0.14, 0.32], grab: [0.24, 0.62, 0.35], roar: [0.25, 1.15, 0.25] };
const H2 = [[0, 0, 0], [0, 0, 0]];
function apePose(u) {
  const R = RIG.ape, m = u.mv, g = u.gal, ph = u.ph, t = u.time;
  const wS = 1.9 * 0.6, gS = 4 * 0.29;
  // 몸통: 질주 땐 팔로 짚고 넘어가며 앞뒤로 출렁
  let th = R.th0 + (0.03 * sin(ph * TAU * 2) - 0.02) * m * (1 - g) + (-0.2 + 0.24 * cos(TAU * (ph - 0.8))) * g + u.lean + sin(t * 1.7) * 0.015;
  let py = 0.92 - 0.03 * m + 0.03 * sin(ph * TAU * 2) * m * (1 - g) + (-0.05 + 0.13 * cos(TAU * (ph - 0.9))) * g + sin(t * 1.7) * 0.012 + u.bob;
  let pz = -0.58 + 0.08 * g, tw = 0.09 * sin(ph * TAU) * m * (1 - g), roll = 0.05 * sin(ph * TAU) * m * (1 - g), hp = 0.06 + 0.1 * g * cos(TAU * (ph - 0.3)), hy = 0;
  const amp = m * (1 - g);
  for (let i = 0; i < 2; i++) {
    const s = i ? -1 : 1;
    let a = step(ph + i * 0.5, 0.6, wS, 0.22), z = a.z * amp, y = a.y * amp;
    a = step(ph + i * 0.05, 0.36, gS, 0.62); z += (a.z + 0.2) * g; y += a.y * g;
    H2[i][0] = s * (0.6 - 0.08 * g); H2[i][1] = 0.17 + y; H2[i][2] = 0.42 + z;
  }
  // 공격
  let w = 0, hands = 0;
  if (u.act) {
    const [a, b, c] = APE_T[u.act], q = u.actT;
    w = q < a ? smooth(q / (a * 0.7)) : q < a + b + c * 0.35 ? 1 : 1 - smooth((q - a - b - c * 0.35) / (c * 0.65));
    const k = clamp((q - a) / b, 0, 1), sd = u.hand, A = (i, x, y, z) => { H2[i][0] = lerp(H2[i][0], x, w); H2[i][1] = lerp(H2[i][1], y, w); H2[i][2] = lerp(H2[i][2], z, w); };
    if (u.act === 'slam') {
      const e = k * k; hands = 1;
      th = lerp(th, lerp(1.32, 0.22, e), w); py = lerp(py, lerp(0.95, 0.78, e), w); pz = lerp(pz, lerp(-0.3, -0.35, e), w); hp = lerp(hp, lerp(-0.25, 0.35, e), w);
      A(0, lerp(0.42, 0.24, e), lerp(3.0, 0.2, e), lerp(0.05, 1.62, sin(e * PI / 2))); A(1, lerp(-0.42, -0.24, e), lerp(3.0, 0.2, e), lerp(0.05, 1.62, sin(e * PI / 2)));
    } else if (u.act === 'swipe') {
      const e = smooth(k), an = lerp(2.1, -0.9, e), i = sd > 0 ? 0 : 1;
      th = lerp(th, 0.8, w); py = lerp(py, 0.86, w); pz = lerp(pz, -0.4, w); tw = lerp(tw, sd * lerp(0.85, -0.75, e), w); hp = lerp(hp, 0.15, w);
      A(i, sd * sin(an) * 1.35, lerp(1.45, 0.95, sin(e * PI)), 0.25 + cos(an) * 1.35); hands = i + 2;
    } else if (u.act === 'grab') {
      const i = sd > 0 ? 0 : 1, up = smooth(k / 0.5), th2 = smooth((k - 0.68) / 0.14);
      th = lerp(th, lerp(lerp(0.55, 1.3, up), 0.7, th2), w); pz = lerp(pz, -0.32, w); tw = lerp(tw, sd * lerp(lerp(-0.4, 0.75, up), -0.6, th2), w); hp = lerp(hp, lerp(0.2, -0.15, up), w);
      A(i, sd * lerp(lerp(0.2, 0.75, up), 0.1, th2), lerp(lerp(0.95, 2.85, up), 1.7, th2), lerp(lerp(1.35, -0.25, up), 1.6, th2)); hands = i + 2;
    } else {
      th = lerp(th, 1.28, w); py = lerp(py, 0.95, w); pz = lerp(pz, -0.25, w); hp = lerp(hp, -0.4 + 0.08 * sin(q * 40), w); hands = 1;
      const b0 = max(0, sin(q * 21)), b1 = max(0, -sin(q * 21));
      A(0, 0.34, 1.55 + b0 * 0.12, 0.72 + b0 * 0.42); A(1, -0.34, 1.55 + b1 * 0.12, 0.72 + b1 * 0.42); tw += (b1 - b0) * 0.12 * w;
    }
  }
  torso(R, py, pz, th, tw, roll);
  for (let i = 0; i < 2; i++) {
    const s = i ? -1 : 1, up = w * (hands === 1 || hands === i + 2 ? 1 : 0);
    ik(SA + i, EA + i, WA + i, H2[i][0], H2[i][1], H2[i][2], R.a1, R.a2, s * 0.9, -0.1 * up, -0.55 - 0.3 * up);
    let a = step(ph + 0.5 + i * 0.5, 0.6, wS, 0.15), z = a.z * amp, y = a.y * amp;
    a = step(ph + 0.53 + i * 0.05, 0.3, gS, 0.3); z += (a.z + 0.32) * g; y += a.y * g;
    const pt = y * 1.4;
    ik(HA + i, KA + i, FA + i, s * 0.4, 0.1 + y, -0.56 + z * (1 - w) + 0.1 * w, R.l1, R.l2, s * 0.45, 0.1, 1);
    ex.fd[i * 3] = s * 0.12; ex.fd[i * 3 + 1] = -pt; ex.fd[i * 3 + 2] = 1;
  }
  hy = u.look;
  ex.hd[0] = sin(hy); ex.hd[1] = 0.12 - hp; ex.hd[2] = cos(hy);
  ex.rt[0] = cos(hy); ex.rt[1] = 0; ex.rt[2] = -sin(hy);
}

// --- 솔져 ---
function manPose(u) {
  const R = RIG.man, m = u.mv, r = u.gal, ph = u.ph, t = u.time, aim = u.aim, fl = u.pan;
  const Lc = lerp(1.35, 2.5, r), duty = lerp(0.6, 0.36, r), S = Lc * duty;
  const py = 0.795 - 0.02 * aim + abs(sin(ph * TAU)) * lerp(0.03, 0.09, r) * m + sin(t * 2.2) * 0.004 + u.bob;
  const th = PI / 2 - lerp(0.03, 0.26, r) * m - 0.07 * aim + u.lean, tw = -0.55 * aim + 0.16 * sin(ph * TAU) * m;
  torso(R, py, 0, th, tw, 0);
  for (let i = 0; i < 2; i++) {
    const s = i ? -1 : 1, a = step(ph + i * 0.5, duty, S, lerp(0.14, 0.34, r)), sz = aim * (1 - m) * (i ? -0.2 : 0.2);
    ik(HA + i, KA + i, FA + i, s * lerp(0.13, 0.15, aim), 0.09 + a.y * m, a.z * m + sz, R.l1, R.l2, s * 0.12, 0, 1);
    ex.fd[i * 3] = s * 0.2; ex.fd[i * 3 + 1] = -a.y * m * 2.2; ex.fd[i * 3 + 2] = 1;
  }
  // 총: 들고 걷기 ↔ 겨누기 ↔ 도망(한 손)
  const cz = (L[2] + L[5]) / 2, cy = (L[1] + L[4]) / 2, rc = u.recoil, sw = sin(ph * TAU) * m;
  let gx = lerp(-0.2, -0.1, aim), gy = cy + lerp(-0.33, 0.03, aim) + rc * 0.03, gz = cz + lerp(0.17, 0.3, aim) - rc * 0.1;
  let dx = lerp(0.72, 0.03, aim), dy = lerp(0.62, 0.0 + rc * 0.25 + u.pump * 0.25, aim), dz = lerp(0.42, 1, aim);
  gx = lerp(gx, -0.34, fl); gy = lerp(gy, cy - 0.42 + abs(sw) * 0.1, fl); gz = lerp(gz, cz + 0.1 + sw * 0.3, fl); dx = lerp(dx, 0, fl); dy = lerp(dy, -0.1, fl); dz = lerp(dz, 1, fl);
  const dl = hypot(dx, dy, dz); dx /= dl; dy /= dl; dz /= dl;
  ik(SB, EB, WB, gx, gy, gz, R.a1, R.a2, -0.8, -0.8, -0.3);
  const f = 0.36 - u.pump * 0.14;
  // 도망칠 땐 왼손을 머리 위로 휘저음
  ik(SA, EA, WA, lerp(gx + dx * f, 0.36 + 0.12 * sin(t * 17 + u.id), fl), lerp(gy + dy * f - 0.05, cy + 0.5, fl), lerp(gz + dz * f, cz + 0.1 + 0.12 * cos(t * 17 + u.id), fl), R.a1, R.a2, 0.8, -0.8, -0.2);
  gun[0] = L[WB * 3]; gun[1] = L[WB * 3 + 1] + 0.02; gun[2] = L[WB * 3 + 2]; gun[3] = dx; gun[4] = dy; gun[5] = dz;
  const hy = u.look, tilt = 0.1 * aim;
  ex.hd[0] = -0.12 * aim; ex.hd[1] = 1; ex.hd[2] = 0.05 + tilt + 0.12 * m * r - u.lean * 0.5;
  ex.rt[0] = cos(hy); ex.rt[1] = 0; ex.rt[2] = -sin(hy);
}

// 애니메이션 자세를 월드 관절 배열 J에 쓰고 ex(머리·발 방향)를 돌려줌
export function animate(u, J) {
  if (u.kind === 'ape') apePose(u); else manPose(u);
  const c = cos(u.yaw), s = sin(u.yaw), k = u.scale;
  for (let i = 0; i < NJ * 3; i += 3) { const x = L[i], z = L[i + 2]; J[i] = u.x + k * (x * c + z * s); J[i + 1] = L[i + 1] * k; J[i + 2] = u.z + k * (-x * s + z * c); }
  const rot = (v, o) => { const x = v[o], z = v[o + 2]; v[o] = x * c + z * s; v[o + 2] = -x * s + z * c; };
  rot(ex.hd, 0); rot(ex.fd, 0); rot(ex.fd, 3); rot(ex.rt, 0);
  if (u.kind === 'man') { rot(gun, 0); rot(gun, 3); gun[0] = gun[0] * k + u.x; gun[1] *= k; gun[2] = gun[2] * k + u.z; }
  return ex;
}
// 총 행렬 (쉬는 자세 = 원점, +z)
const GR = new Float32Array(12); frame(GR, 0, 0, 0, 0, 0, 1, 0, 1, 0);
export function gunMatrix(data, off, s) { frame(F, gun[0], gun[1], gun[2], gun[3], gun[4], gun[5], 0, 1, 0); put(data, off, GR, s); }
