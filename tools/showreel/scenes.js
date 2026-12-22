// 쇼릴 장면표. 시간은 음악 박자(B)로 셈. cam: 화면 중심 x,y(월드)·배율 z·기울기 r
export const B = 0.52232;   // 한 박(초), Battle After Battle 114.9 BPM
const lerp = (a, b, t) => a + (b - a) * Math.max(0, Math.min(1, t));
const block = (w, type, x, y, cols, rows, dx, dy, team, rnd, j = 6) => {
  const out = [];
  for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) out.push(w.spawn(type, x + c * dx + (r % 2) * dx * 0.4 + rnd(-j, j), y + (r - (rows - 1) / 2) * dy + rnd(-j, j), team));
  return out;
};

// 키프레임 [[초, 값], ...] → 부드럽게 이은 값 (같은 시각이 두 번 나오면 그 순간 컷)
const key = (t, ks) => {
  let i = 0; while (i < ks.length - 1 && t >= ks[i + 1][0]) i++;
  const a = ks[i], b = ks[i + 1]; if (!b) return a[1];
  const u = Math.max(0, (t - a[0]) / (b[0] - a[0] || 1e-9)); return lerp(a[1], b[1], u * u * (3 - 2 * u));
};
// 박자마다 살짝 튕기는 확대
const pulse = (t, k = 0.035) => 1 + k * Math.exp(-((t % B) / B) * 5);
// 대상을 부드럽게 따라가는 카메라
const follow = (o, tx, ty, k = 0.12) => { if (o.cx == null) { o.cx = tx; o.cy = ty; } o.cx += (tx - o.cx) * k; o.cy += (ty - o.cy) * k; return o; };
const tough = (u, k) => { u.hp *= k; u.maxHp *= k; return u; };   // 주인공 유닛이 장면 끝까지 버티게
const noBlack = (us) => us.forEach((u) => { if (u.type === 'chicken' && u.colorIdx % 3 === 2) u.colorIdx = u.id % 2; });   // 검은 닭은 고릴라·드래곤과 헷갈려 뺌

export const SCENES = [
  // 0~4박: 코뿔소 3 vs 군인 68. 첫 박에 들이받고 슬로모
  { id: 'rhino', seed: 1, dur: 4 * B, warm: 2.42,
    speed: (t) => key(t, [[0, 1], [0.4, 1], [0.5, 0.2], [1.5, 0.26], [2.1, 1]]),
    setup(w, { rnd }) {
      const [r1, r, r2] = [-1, 0, 1].map((i) => tough(w.spawn('rhino', 1010 - Math.abs(i) * 45, 1500 + i * 215, 0), 30)), all = [r, r1, r2], us = block(w, 'soldier', 1330, 1500, 4, 17, 38, 40, 1, rnd, 4), o = { r, free: false };
      for (const u of us) { const up = u.update.bind(u); u.update = (dt) => { if (o.free || all.some((q) => q.hitSet && q.hitSet.has(u))) return up(dt); u.time += dt; u.vx = u.vy = 0; u.computePose(dt); }; }   // 받히기 전까진 대열 유지
      return o;
    },
    tick(w, o) { if (o.r.hitSet && o.r.hitSet.size > 7) o.free = true; },
    cam(t, w, o) { const f = follow(o, o.r.x + key(t, [[0, 80], [0.6, 95], [2, 120]]), o.r.y - 30, 0.2); return { x: f.cx, y: f.cy, z: key(t, [[0, 2.2], [0.5, 2.75], [1.5, 2.4], [2.1, 2.2]]), r: key(t, [[0, -0.05], [0.6, 0.05], [2, 0.0]]) }; } },
  // 4~8박: 들개 60 vs 바이킹 30
  { id: 'dogs', seed: 1, dur: 4 * B, warm: 0.95,
    setup(w, { rnd }) { const d = block(w, 'dog', 1090, 1500, 4, 15, 55, 56, 0, rnd); block(w, 'viking', 1500, 1500, 3, 10, 60, 80, 1, rnd); return { d }; },
    cam(t, w, o) { return { x: key(t, [[0, 1330], [2.1, 1400]]), y: 1480, z: key(t, [[0, 2.6], [2.1, 2.2]]) }; } },
  // 8~16박: 드래곤 3 vs 바이킹 150. 불이 붙거나 맞기 전까진 대열 유지 → 한 마디 뒤 전부 달려듦
  { id: 'dragon', seed: 1, dur: 8 * B, warm: 1.6,
    setup(w, { rnd }) {
      const ds = [-1, 0, 1].map((i) => { const d = tough(w.spawn('dragon', 1000 - (i ? 60 : 0), 1500 + i * 300, 0), 30); d.flyCD = 0; d.fireCD = 0; return d; });
      const o = { d: ds[1], free: false };
      for (const u of block(w, 'viking', 1430, 1500, 6, 25, 58, 40, 1, rnd)) { const up = u.update.bind(u), h0 = u.hp; u.update = (dt) => { if (o.free || u.burnT > 0 || u.hp < h0) return up(dt); u.time += dt; u.vx = u.vy = 0; u.computePose(dt); }; }
      return o;
    },
    tick(w, o, g) { if (g > 2.3) o.free = true; },
    cam(t, w, o) { return { x: key(t, [[0, 1290], [2.09, 1420], [2.09, 1400], [4.2, 1440]]), y: 1460, z: key(t, [[0, 2.1], [2.09, 1.6], [2.09, 2.2], [4.2, 1.5]]) * pulse(t) }; } },
  // 16~24박: 고릴라 1 vs 닭 200
  { id: 'ape', seed: 1, dur: 8 * B, warm: 0.95,
    speed: (t) => (t < 2 * B ? 1 : t < 2 * B + 0.3 ? 0.3 : t < 6 * B ? 0.94 : t < 6 * B + 0.4 ? 0.3 : 0.9),   // 내려찍기를 2박·6박에 맞추고 직후 슬로모
    setup(w, { rnd }) { const a = tough(w.spawn('ape', 1500, 1500, 0), 30), us = []; for (let i = 0; i < 200; i++) { const t = i * 2.4, R = 190 + 26 * Math.sqrt(i); us.push(w.spawn('chicken', 1500 + Math.cos(t) * R, 1500 + Math.sin(t) * R * 0.8, 1)); } noBlack(us); return { a }; },
    cam(t, w, o) { const f = follow(o, o.a.x, o.a.y - 30, 0.1); return { x: f.cx, y: f.cy, z: key(t, [[0, 1.7], [1.0, 2.0], [1.05, 2.6], [2.9, 2.5], [3.13, 3.0], [4.2, 2.6]]) }; } },
  // 24~28박: 대형 석궁 5 vs 닭 150
  { id: 'ballista', seed: 1, dur: 4 * B, warm: 1.2,
    setup(w, { rnd }) { const b = block(w, 'ballista', 1130, 1500, 1, 5, 100, 130, 0, rnd); noBlack(block(w, 'chicken', 1560, 1500, 5, 30, 40, 30, 1, rnd)); return { b }; },
    cam(t) { return { x: key(t, [[0, 1190], [0.8, 1230], [2.1, 1420]]), y: 1480, z: key(t, [[0, 2.5], [2.1, 1.7]]) }; } },
  // 28~32박: 수류탄병 33 vs 바이킹 119
  { id: 'grenade', seed: 1, dur: 4 * B, warm: 1.5, speed: () => 0.7,
    setup(w, { rnd }) { block(w, 'grenadier', 1130, 1500, 3, 11, 50, 85, 0, rnd); block(w, 'viking', 1550, 1500, 7, 17, 50, 55, 1, rnd); },
    cam(t) { return { x: key(t, [[0, 1560], [2.1, 1600]]), y: 1490, z: key(t, [[0, 1.7], [2.1, 2.1]]) }; } },
  // 32~36박: 영혼 주술사가 쓰러진 아군을 악령으로
  { id: 'soul', seed: 1, dur: 4 * B, warm: 2.6,
    setup(w, { rnd }) { const m = block(w, 'soulmage', 1130, 1500, 1, 5, 80, 130, 0, rnd); for (const u of m) u.bank = ['viking', 'ape', 'viking', 'rhino', 'viking']; block(w, 'viking', 1330, 1500, 2, 8, 50, 60, 0, rnd); block(w, 'viking', 1650, 1500, 3, 8, 50, 60, 1, rnd); return { m }; },
    cam(t) { return { x: key(t, [[0, 1200], [2.1, 1290]]), y: 1470, z: key(t, [[0, 3], [2.1, 2]]) }; } },
  // 36~41.87박: 전부 다
  { id: 'war', seed: 1, dur: 36.0 - 14.13 - 36 * B, warm: 2.6, bounds: { x0: 0, y0: 0, x1: 3000, y1: 4000 },
    setup(w, { rnd }) {
      for (const s of [0, 1]) {
        const X = (d) => 1500 + (s ? d : -d);
        const col = (t, d, n, dy, k = 1) => { const us = []; for (let c = 0; c < k; c++) for (let i = 0; i < n; i++) us.push(w.spawn(t, X(d + c * 46) + rnd(-14, 14), 2000 + (i - (n - 1) / 2) * dy + rnd(-14, 14), s)); noBlack(us); };
        col('chicken', 130, 80, 26, 2); col('tanker', 230, 20, 100); col('viking', 290, 26, 80, 2); col('dog', 380, 36, 56); col('soldier', 440, 26, 80, 2);
        col('ape', 540, 8, 250); col('rhino', 620, 7, 290); col('grenadier', 580, 12, 170); col('soulmage', 690, 5, 400); col('dragon', 760, 4, 520);
      }
    },
    cam(t) { return { x: 1500, y: 2000, z: key(t, [[0, 2.5], [2.8, 0.98], [3.1, 0.95]]), r: key(t, [[0, 0.08], [2.8, 0]]) }; } },
  // 정적 → 로고: 전쟁이 끝난 자리에 닭 한 마리
  { id: 'last', seed: 3, dur: 4.4, warm: 0.6,
    setup(w) { const c = w.spawn('chicken', 1500, 1500, 0); c.colorIdx = 0; for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 34 + 9 * i ** 0.75; w.dropHelmet(1500 + Math.cos(a) * r, 1500 + Math.abs(Math.sin(a)) * r * 1.4 - 6); } return { c }; },
    cam(t) { return { x: 1500, y: key(t, [[0, 1490], [1.0, 1490], [1.25, 1420]]), z: key(t, [[0, 5.5], [1.0, 6], [1.25, 5]]) }; } },
];
