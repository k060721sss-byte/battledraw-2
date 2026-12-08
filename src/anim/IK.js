import { clamp } from './Ease.js';
// 2관절 IK. (ax,ay) 뿌리, (tx,ty) 목표, l1/l2 뼈 길이, bend: +1/-1 굽는 방향
// 반환: 관절(jx,jy), 끝점(ex,ey) — 닿지 않으면 최대 길이로 뻗음
// minD: 관절 굽힘 한계로 생기는 최소 거리 (더 가까우면 끝점이 덜 닿음)
export function solve2(ax, ay, tx, ty, l1, l2, bend, out = {}, minD = 0) {
  const dx = tx - ax, dy = ty - ay;
  const d = Math.hypot(dx, dy);
  const dc = clamp(d, Math.max(minD, Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.01);
  const base = Math.atan2(dy, dx);
  const c = clamp((l1 * l1 + dc * dc - l2 * l2) / (2 * l1 * dc), -1, 1);
  const a = Math.acos(c);
  const ang = base + bend * a;
  out.jx = ax + Math.cos(ang) * l1;
  out.jy = ay + Math.sin(ang) * l1;
  out.ex = ax + Math.cos(base) * dc;
  out.ey = ay + Math.sin(base) * dc;
  return out;
}
