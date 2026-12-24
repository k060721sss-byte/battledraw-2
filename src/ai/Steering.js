// 팀전: 팀이 다르면 적 (팀 없으면 종류로 판단)
export function isFoe(u, o) {
  return u.team != null && o.team != null ? u.team !== o.team : faction(u) !== faction(o);
}
// 개인전에서의 편: 종류별. 악령은 영혼 주술사 편
export const faction = (u) => (u.wraith ? 'soulmage' : u.type);

// 목표 찾기(다른 종류 중 가장 가까운), 분리 힘
// 서로 닿았을 때 중심 간 거리: 몸이 긴 유닛(드래곤, stretchX)은 충돌 타원이 가로로 길어 반경 합보다 멀리서 멈춤 (근접 유닛이 헛걸음하지 않게)
export function touchR(a, b) {
  const sx = Math.max(a.def.stretchX || 1, b.def.stretchX || 1);
  return (a.radius + b.radius) * Math.max(1, 0.85 * sx);
}
// 상대 반경 대신 쓰는 값 (touchR에서 내 반경을 뺀 것)
export const effR = (a, b) => touchR(a, b) - a.radius;
export function findTarget(u, units) {
  const low = !u.def.ranged || u.type === 'grenadier';   // 하늘에 뜬 독수리(와 끌려간 유닛)를 못 때림 → 땅에 있는 적 먼저
  let best = null, bd = Infinity;
  for (const o of units) {
    if (o === u || !o.alive || !isFoe(u, o)) continue;
    const d = (o.x - u.x) ** 2 + ((o.y - u.y) * 1.4) ** 2 + (low && o.airborne ? 1e8 : 0);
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
    if (dx >= rr || dx <= -rr || dy >= rr || dy <= -rr) return;
    const d = Math.hypot(dx, dy);
    if (d > 0.001 && d < rr) {
      const s = (rr - d) / rr;
      out.x += (dx / d) * s; out.y += (dy / d) * s;
    }
  });
  return out;
}

// 공간 그리드: 전투 영역(bounds)을 고정 칸 배열로 나눔. 칸 배열은 매 프레임 비워서 재사용
// (해시 Map 조회보다 훨씬 빠름 — 유닛 수백 마리일 때 이웃 찾기가 로직 시간의 큰 몫이었음)
export class SpatialHash {
  constructor(cell = 64) { this.cell = cell; this.x0 = 0; this.y0 = 0; this.cols = 0; this.rows = 0; this.cells = []; this.used = []; this.bk = ''; }
  setBounds(b) {
    const k = b.x0 + ',' + b.y0 + ',' + b.x1 + ',' + b.y1;
    if (k === this.bk) return;
    this.bk = k; this.clear();
    const m = this.cell * 2;   // 경계 밖으로 살짝 나간 유닛용 여유
    this.x0 = b.x0 - m; this.y0 = b.y0 - m;
    this.cols = Math.max(1, Math.ceil((b.x1 - b.x0 + 2 * m) / this.cell));
    this.rows = Math.max(1, Math.ceil((b.y1 - b.y0 + 2 * m) / this.cell));
    this.cells = [];
    for (let i = 0; i < this.cols * this.rows; i++) this.cells.push([]);
  }
  clear() { const u = this.used; for (let i = 0; i < u.length; i++) u[i].length = 0; u.length = 0; }
  cx(x) { const c = Math.floor((x - this.x0) / this.cell); return c < 0 ? 0 : c >= this.cols ? this.cols - 1 : c; }
  cy(y) { const c = Math.floor((y - this.y0) / this.cell); return c < 0 ? 0 : c >= this.rows ? this.rows - 1 : c; }
  insert(u) {
    if (!this.cols) return;
    const a = this.cells[this.cy(u.y) * this.cols + this.cx(u.x)];
    if (a.length === 0) this.used.push(a);
    a.push(u);
  }
  query(x, y, r, fn) {
    if (!this.cols) return;
    const x0 = this.cx(x - r), x1 = this.cx(x + r), y0 = this.cy(y - r), y1 = this.cy(y + r), cs = this.cells, cols = this.cols;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const a = cs[j * cols + i];
      for (let n = 0; n < a.length; n++) fn(a[n]);
    }
  }
}
