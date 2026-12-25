// 래그돌: 관절 13개를 점으로 보고 길이만 지키게 하는 간단한 물리(Verlet). 맞으면 날아가고, 살아 있으면 다시 일어남.
import { SA, SB, HA, HB, HD, EA, EB, WA, WB, KA, KB, FA, FB, NJ, RIG } from './pose.js';

function links(k) {
  const R = RIG[k], o = [], a = (i, j, mode = 0, f = 1) => o.push([i, j, R.len(i, j) * f, mode]);   // mode 0: 길이 고정, 1: 이보다 가까워지지 않게
  a(SA, SB); a(HA, HB); a(SA, HA); a(SB, HB); a(SA, HB); a(SB, HA);
  a(HD, SA); a(HD, SB); a(HD, HA, 1, 0.92); a(HD, HB, 1, 0.92);
  a(SA, EA); a(SB, EB); a(EA, WA); a(EB, WB); a(HA, KA); a(HB, KB); a(KA, FA); a(KB, FB);
  a(HA, FA, 1, 0.6); a(HB, FB, 1, 0.6); a(SA, WA, 1, 0.45); a(SB, WB, 1, 0.45); a(KA, KB, 1, 0.7); a(FA, FB, 1, 0.5); a(EA, HD, 1, 0.5); a(EB, HD, 1, 0.5); a(KA, SA, 1, 0.55); a(KB, SB, 1, 0.55);
  return o;
}
const LINK = { ape: links('ape'), man: links('man') };
const RAD = { ape: [0.42, 0.42, 0.33, 0.33, 0.3, 0.2, 0.2, 0.17, 0.17, 0.2, 0.2, 0.1, 0.1], man: [0.13, 0.13, 0.13, 0.13, 0.22, 0.09, 0.09, 0.07, 0.07, 0.1, 0.1, 0.09, 0.09] };
const G = -17;   // 조금 센 중력: 묵직하고 빠르게

// 애니메이션 도중의 관절에 속도를 줘서 시작. (vx,vy,vz) 전체 속도, spin: 위쪽 관절이 더 세게 밀리는 정도
export function start(u, vx, vy, vz, spin = 0.5) {
  const J = u.J, P = (u.JP ||= new Float32Array(NJ * 3)), dt = 1 / 60;
  let cy = 0; for (let i = 0; i < 4; i++) cy += J[i * 3 + 1] / 4;
  for (let i = 0; i < NJ; i++) {
    const k = 1 + ((J[i * 3 + 1] - cy) / u.scale) * spin, r = 0.8;
    P[i * 3] = J[i * 3] - (vx * k + (Math.random() - 0.5) * r) * dt; P[i * 3 + 1] = J[i * 3 + 1] - (vy + (Math.random() - 0.5) * r) * dt; P[i * 3 + 2] = J[i * 3 + 2] - (vz * k + (Math.random() - 0.5) * r) * dt;
  }
  u.rdt = dt; u.rag = true; u.ragT = 0; u.still = 0; u.landed = 0;
}
// 반환: 이번에 땅에 부딪힌 세기 (먼지·소리용)
export function stepRag(u, dt, pin) {
  const J = u.J, P = u.JP, s = u.scale, rad = RAD[u.kind], ln = LINK[u.kind];
  const r60 = dt * 60, damp = Math.pow(0.996, r60), sc = (dt / (u.rdt || dt)) * damp, vmax = 0.6 * r60, fr = 1 - Math.pow(0.78, r60);
  u.rdt = dt; u.ragT += dt; let hit = 0, mv = 0;   // 슬로모션이면 dt가 작아지므로 속도(칸당 이동)를 맞춰 줌
  for (let i = 0; i < NJ * 3; i += 3) {
    const x = J[i], y = J[i + 1], z = J[i + 2];
    let vx = (x - P[i]) * sc, vy = (y - P[i + 1]) * sc, vz = (z - P[i + 2]) * sc;
    const m = Math.hypot(vx, vy, vz); if (m > vmax) { const q = vmax / m; vx *= q; vy *= q; vz *= q; }   // 폭주 방지 (36m/s)
    mv += m;
    P[i] = x; P[i + 1] = y; P[i + 2] = z; J[i] = x + vx; J[i + 1] = y + vy + G * dt * dt; J[i + 2] = z + vz;
  }
  for (let it = 0; it < 4; it++) {
    if (pin) {   // 고릴라 손에 잡힌 동안: 어깨 가운데를 손에 붙임
      const dx = pin[0] - (J[0] + J[3]) / 2, dy = pin[1] - (J[1] + J[4]) / 2, dz = pin[2] - (J[2] + J[5]) / 2;
      for (let i = 0; i < 6; i += 3) { J[i] += dx; J[i + 1] += dy; J[i + 2] += dz; }
    }
    for (const [a, b, l0, mode] of ln) {
      const i = a * 3, k = b * 3, l = l0 * s; let x = J[k] - J[i], y = J[k + 1] - J[i + 1], z = J[k + 2] - J[i + 2];
      const d = Math.sqrt(x * x + y * y + z * z) || 1e-4;
      if (mode && d > l) continue;
      const q = ((d - l) / d) * 0.5; x *= q; y *= q; z *= q;
      J[i] += x; J[i + 1] += y; J[i + 2] += z; J[k] -= x; J[k + 1] -= y; J[k + 2] -= z;
    }
    for (let i = 0; i < NJ; i++) {
      const o = i * 3, r = rad[i] * s;
      if (J[o + 1] < r) {
        if (it === 0) hit = Math.max(hit, P[o + 1] - J[o + 1]);
        J[o + 1] = r; const f = fr; P[o] += (J[o] - P[o]) * f; P[o + 2] += (J[o + 2] - P[o + 2]) * f;
      }
    }
  }
  u.still = mv / NJ / dt < 0.35 ? u.still + dt : 0;
  return hit / dt;
}
