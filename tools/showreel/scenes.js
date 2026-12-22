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

const CLASH = 7.6 * B;   // 바이킹이 적진에 닿는 순간
const BOMBS = [[3.5, 130, -75], [4.5, 60, 85], [5.5, 150, -70], [6.5, 40, 95], [7, 170, -85]];   // [터지는 박자, 바이킹 앞쪽 거리, 위아래]

export const SCENES = [
  // 0~4박: 고릴라 1 vs 닭 200
  { id: 'ape', seed: 1, dur: 4 * B, warm: 0.95,
    speed: (t) => (t < 2 * B ? 1 : t < 2 * B + 0.3 ? 0.3 : t < 6 * B ? 0.94 : t < 6 * B + 0.4 ? 0.3 : 0.9),   // 내려찍기를 2박·6박에 맞추고 직후 슬로모
    setup(w, { rnd }) { const a = tough(w.spawn('ape', 1500, 1500, 0), 30), us = []; for (let i = 0; i < 200; i++) { const t = i * 2.4, R = 190 + 26 * Math.sqrt(i); us.push(w.spawn('chicken', 1500 + Math.cos(t) * R, 1500 + Math.sin(t) * R * 0.8, 1)); } noBlack(us); return { a }; },
    cam(t, w, o) { const f = follow(o, o.a.x, o.a.y - 30, 0.1); return { x: f.cx, y: f.cy, z: key(t, [[0, 2.1], [1.0, 2.3], [1.05, 2.6], [2.9, 2.5], [3.13, 3.0], [4.2, 2.6]]) }; } },
  // 4~8박: 영혼 주술사가 쓰러진 아군을 악령으로
  { id: 'soul', seed: 1, dur: 4 * B, warm: 2.6,
    setup(w, { rnd }) { const m = block(w, 'soulmage', 1130, 1500, 1, 5, 80, 130, 0, rnd); for (const u of m) u.bank = ['viking', 'ape', 'viking', 'rhino', 'viking']; block(w, 'viking', 1330, 1500, 2, 8, 50, 60, 0, rnd); block(w, 'viking', 1650, 1500, 3, 8, 50, 60, 1, rnd); return { m }; },
    cam(t) { return { x: key(t, [[0, 1200], [2.1, 1290]]), y: 1470, z: key(t, [[0, 3], [2.1, 2]]) }; } },
  // 8~16박: 드래곤 3 vs 바이킹 150. 불이 붙거나 맞기 전까진 대열 유지 → 한 마디 뒤 전부 달려듦
  { id: 'dragon', seed: 1, dur: 8 * B, warm: 1.6,
    setup(w, { rnd }) {
      const ds = [-1, 0, 1].map((i) => { const d = tough(w.spawn('dragon', 1000 - (i ? 60 : 0), 1500 + i * 300, 0), 30); d.flyCD = 0; d.fireCD = 0; return d; });
      const o = { d: ds[1], free: false };
      for (const u of block(w, 'viking', 1430, 1500, 6, 25, 58, 40, 1, rnd)) { const up = u.update.bind(u), h0 = u.hp; u.update = (dt) => { if (o.free || u.burnT > 0 || u.hp < h0) return up(dt); u.time += dt; u.vx = u.vy = 0; u.computePose(dt); }; }
      return o;
    },
    tick(w, o, g) { if (g > 2.3) o.free = true; },
    cam(t, w, o) { return { x: key(t, [[0, 1290], [2.09, 1420], [2.09, 1400], [4.2, 1440]]), y: 1460, z: key(t, [[0, 2.1], [2.09, 1.6], [2.09, 2.2], [4.2, 1.5]]) * pulse(t), r: key(t, [[0, -0.03], [2.09, 0.01], [2.09, 0.03], [4.2, 0]]) }; } },
  // 16~28박: 전장 한가운데 바이킹 3명을 박자마다 딱·딱·딱 놓고, 놓이자마자 진격 → 적진에 부딪히며 슬로모
  { id: 'charge', seed: 1, dur: 12 * B, warm: 1.6,
    speed: (t) => key(t, [[0, 1], [CLASH - 0.12, 1], [CLASH, 0.22], [CLASH + 1.1, 0.3], [CLASH + 1.5, 1]]),
    setup(w, { rnd }) {
      const o = { v: [], n: 0, bombs: [], side: [] };
      // 돌격로 위(뒤쪽)·아래(앞쪽)에서 벌어지는 다른 싸움: 짝지어 끝까지 버티게 체력을 올림
      const PAIR = [['tanker', 'ape'], ['soldier', 'dog'], ['tanker', 'dog'], ['soldier', 'ape'], ['tanker', 'ape'], ['grenadier', 'dog']];   // 코뿔소는 바이킹이 피해 달아나서 뺌. 바이킹은 주인공 셋뿐 (눈에 띄게)
      [1398, 1335, 1270, 1625, 1690, 1755].forEach((y, r) => {
        for (let i = 0; i < 7; i++) {
          if (y === 1625 && i > 3 || i < 2 && (y === 1398 || y === 1625)) continue;   // 바이킹이 놓이는 자리와 부딪히는 자리는 비움
          const [a, e] = PAIR[(i * 5 + r * 2) % 6], x = 1120 + i * 125 + (r % 2) * 55 + rnd(-12, 12), k = e === 'dog' ? 14 : 7;
          const p = tough(w.spawn(a, x, y + rnd(-6, 6), 0), 7), q = tough(w.spawn(e, x + 62, y + rnd(-6, 6), 1), k);
          p.neverFlee = q.neverFlee = true; o.side.push([p, q, y < 1500], [q, p, y < 1500]);
        }
      });
      o.e = block(w, 'soldier', 1665, 1500, 4, 5, 46, 40, 1, rnd, 4); for (const u of o.e) { u.neverFlee = true; u.hp = 40; for (const f of ['takeHit', 'stun']) { const h = u[f].bind(u); u[f] = (...a) => { if (o.free) h(...a); }; } }   // 바이킹이 닿기 전엔 안 쓰러짐
      o.g = block(w, 'grenadier', 1960, 1500, 1, 4, 40, 90, 1, rnd); for (const u of o.g) tough(u, 5).neverFlee = true;
      return o;
    },
    tick(w, o, g) {
      for (const [u, foe, up] of o.side) { if (foe.alive) { u.target = foe; u.retarget = 1; } u.y = up ? Math.min(u.y, 1412) : Math.max(u.y, 1612); }   // 옆 싸움은 제 짝하고만, 돌격로로 안 들어오게
      if (g < 0) return;
      o.v.forEach((v) => { if (!v.target?.alive || !o.e.includes(v.target)) v.target = o.e.filter((e) => e.alive).sort((a, b) => Math.hypot(a.x - v.x, a.y - v.y) - Math.hypot(b.x - v.x, b.y - v.y))[0] || v.target; });
      if (o.v[0]) o.e.forEach((e, i) => { e.target = o.v[i % o.v.length]; e.retarget = 1; });
      const POS = [[1195, 1455], [1240, 1555], [1365, 1505]];
      while (o.n < 3 && g >= (o.n + 1) * B - 1e-6) {   // 배치: 게임 배치음 + 먼지 + 흔들림
        const [x, y] = POS[o.n], v = tough(w.spawn('viking', x, y, 0), 30), hit = v.takeHit.bind(v);
        v.variance.speed = 1; v.target = [o.e[0], o.e[4], o.e[2]][o.n]; v.retarget = 1e9; v.dropT = g;
        v.takeHit = (...a) => { if (o.free) hit(...a); };
        const dr = v.draw.bind(v); v.draw = (c, a) => { const k = Math.min(1, (o.g0 - v.dropT) / 0.1), s = 1 + 0.5 * (1 - k); c.save(); c.translate(v.x, v.y - 46 * (1 - k)); c.scale(s, s); c.translate(-v.x, -v.y); dr(c, a); c.restore(); };
        o.v.push(v); w.placeFx(x, y); o.n++;
      }
      // 돌격로 양옆에서 박자에 맞춰 터지는 수류탄 (적 수류탄병이 던진 것)
      for (const [b, dx, dy] of BOMBS) {
        const T = b * B, id = b; if (o.bombs.includes(id) || !o.v[0]) continue;
        const from = o.g[id % 4 | 0], tx = 1180 + 140 * (T - B) + dx, ty = 1500 + dy, fl = 0.5 + Math.hypot(tx - from.x, ty - from.y) / 1100 + from.def.fuse;
        if (g >= T - fl) { o.bombs.push(id); w.grenades.throw(from, from.x, from.y, 50, tx, ty); }
      }
      if (g > CLASH - 0.3) o.free = true;
      o.g0 = g;
    },
    focus: (t, o) => ({ k: key(t, [[0, 0.35], [0.7 * B, 1], [3.4 * B, 1], [5 * B, 0]]), heroes: o.v }),   // 배치되는 동안 바이킹만 또렷하게, 달려나가면 전장이 다시 또렷해짐
    cam(t, w, o) {
      const n = o.v.length, tx = n ? o.v.reduce((a, v) => a + v.x, 0) / n : 1240, f = follow(o, Math.max(1240, tx + key(t, [[0, 0], [2, 40], [CLASH, 60]])), 1465, 0.12);
      return { x: f.cx, y: f.cy, z: key(t, [[0, 3.4], [B, 3.4], [B + 0.08, 3.9], [2 * B, 3.6], [2 * B + 0.08, 4], [3 * B, 3.7], [3 * B + 0.08, 4.1], [4 * B, 3.6], [CLASH, 4.3], [CLASH + 1, 4.6], [6.3, 3.4]]), r: key(t, [[0, 0], [2.4, -0.035], [CLASH, 0.03], [6, 0]]) }; } },
  // 28~36박: 인간 덱 vs 동물 덱. 이미 맞붙은 순간부터
  { id: 'deck', seed: 1, dur: 8 * B, warm: 1.7,
    setup(w, { rnd }) {
      block(w, 'tanker', 1330, 1500, 1, 9, 60, 88, 0, rnd); block(w, 'soldier', 1200, 1500, 3, 13, 50, 66, 0, rnd);
      block(w, 'grenadier', 1140, 1500, 1, 7, 50, 115, 0, rnd); block(w, 'ballista', 1040, 1500, 1, 4, 60, 190, 0, rnd);
      block(w, 'dog', 1720, 1500, 4, 15, 75, 54, 1, rnd); block(w, 'ape', 1850, 1500, 2, 5, 190, 160, 1, rnd); block(w, 'rhino', 1960, 1500, 1, 4, 60, 210, 1, rnd); noBlack(block(w, 'chicken', 1640, 1500, 4, 28, 30, 32, 1, rnd));
    },
    cam(t) { return { x: key(t, [[0, 1400], [2.09, 1440], [2.09, 1400], [4.2, 1430]]), y: 1480, z: key(t, [[0, 2.7], [2.09, 2.3], [2.09, 2.0], [4.2, 2.4]]) * pulse(t, 0.02), r: key(t, [[0, 0.025], [2.09, 0], [2.09, -0.02], [4.2, 0.01]]) }; } },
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
];
