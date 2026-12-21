import { isFoe } from './Steering.js';
// 코뿔소 돌진 회피: 돌진 경로(조준~돌진) 위에 있는 사람이 피함.
// 혼자면 거의 무조건 피하고, 아군이 많이 뭉쳐 있을수록 덜 피함(얼어붙거나 버팀).
// 피하는 방식도 제각각: 옆으로 비킴 / 앞으로 달아남(헛수고) / 늦게 반응.
export const DODGE = {
  laneW: 1.9,        // ×H, 경로 반폭 (옆 간격×1.5 보정 후)
  safeW: 3.0,        // ×H, 이 이상 벗어나면 안전
  reach: 14,         // ×H, 이 앞까지 경로로 봄
  speedK: 1.3,       // 걷기 속도 배수 (달리기 기준 아님. 사용자: 회피가 너무 빠름 → 1.7→1.3)
  crowdR: 3,         // ×H, 이 안 아군 수로 무리 판단
  crowdCut: 0.22,    // 아군 1명당 회피 확률 감소
  minChance: 0.3,    // 무리 속 최소 회피 확률
  sideway: 0.65,     // 옆으로 비킴
  ahead: 0.2,        // 나머지(0.15): 늦게 비킴
};

let _id = 0;
export function resetDodgeIds() { _id = 0; }
export function dodge(u, dt, out) {
  const M = DODGE, H = u.H;
  let r = null;
  for (const o of u.world.ofType('rhino')) {
    if (o.type !== 'rhino' || !o.alive || !isFoe(u, o)) continue;
    if (o.state !== 'aim' && o.state !== 'charge') continue;
    if (Math.hypot(o.x - u.x, o.y - u.y) > M.reach * H) continue;
    r = o; break;
  }
  let g = u.dg;
  if (!r) { if (g && g.hold > 0) { g.hold -= dt; if (g.hold <= 0) u.dg = null; } else u.dg = null; if (!u.dg || !g.mode || g.mode === 'freeze') return false; }
  if (r) {
    // 코뿔소 진행 방향
    const t = r.target && r.target.alive ? r.target : null;
    const hd = r.state === 'charge' ? r.heading : (t ? Math.atan2((t.y - r.y) * 1.2, t.x - r.x) : r.heading);
    const c = Math.cos(hd), s = Math.sin(hd);
    const rx = u.x - r.x, ry = u.y - r.y;
    const ax = rx * c + ry * s, lat = (-rx * s + ry * c) * 1.5;
    r._seq = r._seq || ++_id;
    const key = r._seq + ':' + (r.chargeId || 0);
    if (!g || g.key !== key) {
      g = u.dg = { key, mode: null, delay: 0, hold: 0 };
      if (ax > -0.3 * H && Math.abs(lat) < M.laneW * H + u.radius) {
        let n = 0;
        u.world.grid.query(u.x, u.y, M.crowdR * H, (o) => { if (o !== u && o.alive && !isFoe(u, o)) n++; });
        const p = Math.max(M.minChance, 1 - M.crowdCut * n);
        if (Math.random() > p) g.mode = 'freeze';
        else {
          const k = Math.random();
          g.mode = k < M.sideway ? 'side' : k < M.sideway + M.ahead ? 'ahead' : 'late';
          g.delay = g.mode === 'late' ? 0.5 + Math.random() * 0.3 : 0.08 + Math.random() * 0.3;
          g.sd = Math.sign(lat) || (Math.random() < 0.5 ? -1 : 1);
        }
      } else g.mode = 'free';
    }
    g.hold = 0.4;
    if (!g.mode || g.mode === 'freeze' || g.mode === 'free') return false;
    if (g.delay > 0) { g.delay -= dt; return false; }
    if (Math.abs(lat) > M.safeW * H + u.radius && ax > -0.3 * H) { g.mode = 'free'; return false; }
    if (ax < -1.5 * H) return false;          // 이미 지나감
    if (g.mode === 'ahead') { out.x = c; out.y = s * 0.75; }   // 코뿔소 앞으로 곧장 달아남
    else { out.x = -s * g.sd * 0.9 + c * 0.15; out.y = c * g.sd * 0.9 + s * 0.15; }
    const l = Math.hypot(out.x, out.y) || 1; out.x /= l; out.y /= l;
    out.sp = u.def.speed * (u.variance ? u.variance.speed : 1) * M.speedK;
    // 맵 밖 금지
    const b = u.world.bounds, m = 0.5 * H;
    if ((u.x < b.x0 + m && out.x < 0) || (u.x > b.x1 - m && out.x > 0)) out.x = 0;
    if ((u.y < b.y0 + m && out.y < 0) || (u.y > b.y1 - m && out.y > 0)) out.y = 0;
    return true;
  }
  return false;
}
