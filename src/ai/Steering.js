// 팀전: 팀이 다르면 적 (팀 없으면 종류로 판단)
export function isFoe(u, o) {
  return u.team != null && o.team != null ? u.team !== o.team : u.type !== o.type;
}

// 목표 찾기(다른 종류 중 가장 가까운), 분리 힘
export function findTarget(u, units) {
  let best = null, bd = Infinity;
  for (const o of units) {
    if (o === u || !o.alive || !isFoe(u, o)) continue;
    const d = (o.x - u.x) ** 2 + ((o.y - u.y) * 1.4) ** 2;
    if (d < bd) { bd = d; best = o; }
  }
  return best;
}

// 공간 해시 그리드로 이웃만 검사
export function separation(u, grid, out) {
  out.x = 0; out.y = 0;
  const r = u.radius, pr = u.def.personal ? u.def.personal * 0.8 * u.def.height : 0;   // 닭끼리는 조금 더 거리 유지
  grid.query(u.x, u.y, Math.max(r * 2.5, pr), (o) => {
    if (o === u || !o.alive) return;
    if ((o.def.mass ?? 1) * 3 <= (u.def.mass ?? 1)) return;   // 훨씬 가벼운 상대(닭 등)는 피하지 않고 밀어냄
    const dx = u.x - o.x, dy = (u.y - o.y) * 1.6;
    const rr = pr && o.type === u.type ? Math.max(r + o.radius, pr) : r + o.radius;
    const d = Math.hypot(dx, dy);
    if (d > 0.001 && d < rr) {
      const s = (rr - d) / rr;
      out.x += (dx / d) * s; out.y += (dy / d) * s;
    }
  });
  return out;
}

export class SpatialHash {
  constructor(cell = 64) { this.cell = cell; this.map = new Map(); }
  clear() { this.map.clear(); }
  key(cx, cy) { return cx * 73856093 ^ cy * 19349663; }
  insert(u) {
    const k = this.key(Math.floor(u.x / this.cell), Math.floor(u.y / this.cell));
    let a = this.map.get(k); if (!a) { a = []; this.map.set(k, a); } a.push(u);
  }
  query(x, y, r, fn) {
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c), y1 = Math.floor((y + r) / c);
    for (let i = x0; i <= x1; i++) for (let j = y0; j <= y1; j++) {
      const a = this.map.get(this.key(i, j)); if (a) for (const u of a) fn(u);
    }
  }
}
