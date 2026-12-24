import { isFoe } from './Steering.js';

// 땅 유닛이 하늘의 독수리를 상대하는 규칙 (units/Eagle.js, core/Lift.js)
//  1) skyWait: 노리는 적이 하늘에만 있으면 밑에서 졸졸 뛰어다니지 않고, 거리를 두고 노려보다가 내려앉는 순간 그 자리로 달려듦
//  2) braceDive: 내리꽂는 독수리가 닿기 직전 유닛마다 다르게 반응 (받아치기·방패 들기·뛰어올라 물기·흩어지기)
export const SKY = {
  // 받아칠 확률 (내리꽂을 때마다 노려진 유닛 1번, 옆에 있던 같은 편은 절반)
  viking: 0.17, ape: 0.27, rhino: 0.42, dog: 0.36, dragon: 0.1,
  tankerShove: 0.4,   // 방패병: 방패로 막은 뒤 쳐 낼 확률
  snatch: 0.45,       // 방패병: 막혔을 때 독수리가 방패를 낚아채 갈 확률
};
const LEAD = 0.42, NEAR = [];   // 초, 닿기까지 이만큼 남았을 때 반응 시작

// 반환: 하늘에 뜬 적을 상대하는 중이면 true. out = 걷기 속도에 곱할 방향(x, y), run = 뛰어갈지
export function skyWait(u, t, out) {
  if (!t || !t.airborne) return false;
  const H = u.H, land = t.state === 'land' && t.spot && t.alt < 90;
  const dx = (land ? t.spot.x : t.x) - u.x, dy = (land ? t.spot.y : t.y) - u.y, l = Math.hypot(dx, dy) || 1;
  const k = land ? (l > 0.5 * H ? 1 : 0) : l > 5 * H ? 0.8 : l > (u.skyHold ? 3.4 : 2.4) * H ? 0.5 : 0;
  u.skyHold = !k;   // 멈췄다가 다시 걷는 거리를 다르게 (제자리에서 움찔거리지 않게)
  out.x = dx / l * k; out.y = dy / l * k; out.run = !!land;
  return true;
}

// 독수리 e가 t에게 내리꽂는 중, 닿기까지 eta초
export function braceDive(e, t, eta) {
  if (e.warned || eta > LEAD) return;
  e.warned = true;
  if (t.type === 'tanker' || t.type === 'chicken') { t.onDive?.(e, eta); return; }
  const w = e.world;
  if (SKY[t.type] && Math.random() < SKY[t.type] && t.onDive?.(e, eta)) return;
  for (const o of w.near(t.x, t.y, 110, NEAR)) {
    if (o === t || !o.alive || o.airborne || !isFoe(e, o) || !SKY[o.type] || !o.onDive) continue;
    if (Math.hypot(o.x - t.x, (o.y - t.y) * 1.4) > 1.1 * o.H + t.radius) continue;
    if (Math.random() < SKY[o.type] * 0.5 && o.onDive(e, eta)) return;
  }
}

// 위에서 내려치는 공격(도끼·주먹)이 땅에 닿기 전, 독수리 높이를 지나는 순간에 맞힘
export function swat(u, dmg, reach) {
  const e = u.sky; u.sky = null;
  if (!e || !e.alive || !e.airborne || !e.low) return false;
  const dx = e.x - u.x, dy = e.y - u.y;
  if (Math.hypot(dx, dy * 1.2) > reach + e.radius) return false;
  e.takeHit(dmg, dx || u.facing, dy, u.def.knock, false, dx, dy);
  e.freeze = 3; u.freeze = 3; u.world.camera.shake(3);
  return true;
}
