import { isFoe } from './Steering.js';
// 공포(사기) 시스템: 공포가 쌓이면 도망 → 안전해지면 복귀. 맵 밖으로는 절대 안 나감
const rnd = (a, b) => a + Math.random() * (b - a);

export const MORALE = {
  charged: 40,      // 적이 나를 향해 돌진
  allyDied: 35,     // 주변 아군 사망
  allyR: 3,         // ×H, 아군 사망·전염 반경
  lowHp: 30,        // 체력 30% 이하로 떨어짐
  lowHpK: 0.3,
  stunWake: 20,     // 기절에서 깨어남
  contagion: 12,    // 초당, 도망치는 아군 옆
  closeR: 2.5,      // ×H, 적이 이 안에 있으면
  close: 10,        // 초당 공포
  decay: 5,         // 초당 자연 감소
  calm: 45,         // 초당, 적이 하나도 없을 때 (이긴 뒤에도 한참 도망 다니지 않게)
  recover: 30,      // 이 아래 + 위협과 safeR 이상 떨어지면 복귀
  safeR: 6,         // ×H
  threatR: 8,       // ×H, 위협으로 보는 거리
  fleeSpeed: 1.4,   // 걷기 속도 배수
  kiteR: 4,         // ×H, 도망 중에도 적이 이보다 멀고 사거리 안이면 돌아서서 사격
  never: 0.1,       // 절대 안 도망가는 비율
  immune: 0.3,      // 공포 전염 면역 비율
  wallR: 1.5,       // ×H, 벽 회피 시작 거리
  cornerR: 2,       // ×H, 구석에 몰렸을 때 위협이 이 안이면 돌아서 반격
  cornerCD: 3,      // 반격 후 다시 도망 못 가는 시간(초)
};

export function initMorale(u) {
  u.fear = 0;
  u.fearLimit = rnd(45, 85);
  u.neverFlee = Math.random() < MORALE.never;
  u.fearImmune = Math.random() < MORALE.immune;
  u.fleeing = false;
  u.cornerCD = 0;
  u.chargeSeen = null;
  u.lowHpSeen = false;
}

// 아군이 많으면 공포 증가 절반
export function addFear(u, v) {
  if (!u.alive) return;
  let n = 0;
  u.world.grid.query(u.x, u.y, MORALE.allyR * u.H, (o) => { if (o !== u && o.alive && !isFoe(u, o)) n++; });
  u.fear = Math.min(100, u.fear + (n >= 3 ? v * 0.6 : v));
}

// 사망 시 주변 아군에게 공포
export function scareAllies(u) {
  u.world.grid.query(u.x, u.y, MORALE.allyR * u.H, (o) => {
    if (o !== u && o.alive && !isFoe(u, o) && o.fear !== undefined) addFear(o, MORALE.allyDied);
  });
}

// 매 프레임: 공포 갱신, 도망 시작/종료 판단. 도망 중이면 이동 방향(out) 채우고 true 반환
export function updateMorale(u, dt, out) {
  const M = MORALE, H = u.H, b = u.world.bounds;
  if (u.cornerCD > 0) u.cornerCD -= dt;

  // 위협: 다른 종류 유닛, 가까울수록 강하게
  // 위협 훑기: 매 프레임 전체 유닛을 도는 루프라, 유닛이 많으면 3프레임에 한 번만 (결과는 저장해 두고 씀, 유닛마다 차례를 엇갈림)
  const us = u.world.units, every = us.length > 150 ? 3 : 1;
  u.mTick = ((u.mTick ?? u.id) + 1) % every;
  let sc = u.mScan;
  if (!sc || u.mTick === 0) {
    sc = u.mScan ||= { tx: 0, ty: 0, near2: Infinity, charger: null };
    let tx = 0, ty = 0, near2 = Infinity, charger = null, nClose = 0;
    const tR2 = (M.threatR * H) ** 2, cR2 = (M.closeR * H) ** 2;
    for (let i = 0; i < us.length; i++) {
      const o = us[i];
      if (!o.alive || !isFoe(u, o)) continue;
      const dx = u.x - o.x, dy = u.y - o.y, d2 = dx * dx + dy * dy || 1;   // 제곱 거리로 비교 (sqrt 아낌)
      if (d2 < near2) near2 = d2;
      if (d2 < tR2) { const w = 1 / d2; tx += dx * w; ty += dy * w; if (o.running && o.target === u) charger = o; }
      if (d2 < cR2) nClose++;
    }
    sc.tx = tx; sc.ty = ty; sc.near2 = near2; sc.charger = charger;
    if (nClose) addFear(u, M.close * dt * every * nClose);   // 가까운 적 수만큼 한 번에 (적마다 주변 아군을 다시 세지 않게)
  }
  let tx = sc.tx, ty = sc.ty;
  const near2 = sc.near2, charger = sc.charger && sc.charger.alive ? sc.charger : null;
  const nearest = Math.sqrt(near2);
  if (charger && u.chargeSeen !== charger) addFear(u, M.charged);
  u.chargeSeen = charger;
  if (!u.lowHpSeen && u.hp < u.maxHp * M.lowHpK) { u.lowHpSeen = true; addFear(u, M.lowHp); }
  if (!u.fearImmune && nearest < M.safeR * 2 * H) {   // 적이 없거나 아주 멀면 옮지 않음 (도망치던 아군끼리 서로 겁을 옮겨 영영 못 돌아오는 것 방지)
    let fl = false;
    u.world.grid.query(u.x, u.y, M.allyR * H, (o) => { if (o !== u && o.alive && o.fleeing) fl = true; });
    if (fl) addFear(u, M.contagion * dt);
  }
  u.fear = Math.max(0, u.fear - (near2 === Infinity ? M.calm : M.decay) * dt);

  if (!u.fleeing) {
    if (!u.neverFlee && u.cornerCD <= 0 && u.fear > u.fearLimit && nearest < M.threatR * H) u.fleeing = true;
  } else if (u.fear < M.recover && nearest > M.safeR * H) u.fleeing = false;
  if (!u.fleeing) return false;

  // 벽 반발: 맵 안에서만 도망
  const wr = M.wallR * H;
  const wall = (d) => (d < wr ? (wr - d) / wr : 0);
  let tl = Math.hypot(tx, ty) || 1;
  let fx = tx / tl, fy = ty / tl;
  const wx = wall(u.x - b.x0) - wall(b.x1 - u.x), wy = wall(u.y - b.y0) - wall(b.y1 - u.y);
  // 벽 쪽 성분은 지우고 벽을 따라 미끄러지게
  if ((wx > 0 && fx < 0) || (wx < 0 && fx > 0)) fx *= 1 - Math.abs(wx);
  if ((wy > 0 && fy < 0) || (wy < 0 && fy > 0)) fy *= 1 - Math.abs(wy);
  fx += wx * 0.6; fy += wy * 0.6;
  const fl2 = Math.hypot(fx, fy);
  // 구석에 몰림: 갈 곳이 없고 위협이 가까우면 돌아서 반격
  if (fl2 < 0.35 && nearest < M.cornerR * H) {
    u.fleeing = false; u.fear = u.fearLimit * 0.5; u.cornerCD = M.cornerCD;
    return false;
  }
  out.x = fx / (fl2 || 1); out.y = fy / (fl2 || 1);
  return true;
}
