import { DEFS } from '../units/defs.js';

// 원거리 유닛 보호 (팀전): 방패병 호위(units/Tanker.js)가 지키는 대상, 도망칠 때 방패병 뒤로 숨는 대상.
// 원거리 유닛은 defs.js에서 ranged: true 로 표시 → 새 원거리 유닛을 추가하면 표시만 하면 됨
// (숨기는 그 유닛의 도망 처리에서 shelter()를 불러 써야 함: units/Soldier.js 참고)
export const RANGED = Object.keys(DEFS).filter((k) => DEFS[k].ranged);

// 같은 팀의 살아 있는 원거리 유닛마다 fn(o) 호출 (fn이 true를 돌려주면 멈춤)
export function forRanged(world, team, fn) {
  for (const k of RANGED) for (const o of world.ofType(k)) {
    if (o.alive && o.team === team && fn(o)) return;
  }
}

// 도망칠 때: 5H 안의 방패 든 아군 방패병 뒤(위협 반대편 fd)로 숨음. 위협 쪽으로 크게 거슬러 가야 하면 안 감
//  반환: { x, y: 숨을 자리로 가는 방향, safe: 이미 숨었음 } 또는 null (돌려받은 객체는 다음 호출 때 덮어씀)
const SH = { x: 0, y: 0, safe: false };
export function shelter(u, fd) {
  if (u.team == null || !DEFS.tanker.shelter) return null;
  const H = u.H; let best = null, bd = 5 * H;
  for (const o of u.world.ofType('tanker')) {
    if (!o.alive || o.team !== u.team || !o.shieldOn) continue;
    const dx = o.x - u.x, dy = o.y - u.y, dd = Math.hypot(dx, dy);
    if (dd < bd && dx * fd.x + dy * fd.y > -1.2 * H) { bd = dd; best = o; }
  }
  if (!best) return null;
  const hx = best.x + fd.x * 1.1 * H - u.x, hy = best.y + fd.y * 1.1 * H - u.y, hl = Math.hypot(hx, hy);
  SH.safe = hl < 0.5 * H; SH.x = hx / (hl || 1); SH.y = hy / (hl || 1);
  return SH;
}
