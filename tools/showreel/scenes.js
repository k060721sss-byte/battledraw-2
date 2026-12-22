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

// 박자 맞추기: 영상 T초에 해당하는 게임 시간 (슬로모 때문에 둘이 다름)
const gAt = (speed, T) => { let g = 0; for (let f = 0; f < Math.round(T * 60); f++) g += speed(f / 60) / 60; return g; };
// 타격 순간 잠깐 느려졌다 돌아오는 속도표: [[영상 시각, 배속, 길이], ...]
const slow = (hits) => (t) => { for (const [T, k, d] of hits) if (t >= T && t < T + d) return k; return 1; };
// 정한 게임 시간에 딱 타격이 들어가게: 그 전엔 스스로 공격하지 않고, 시간이 되면 바로 준비 동작으로.
// lead = 준비 + 휘두르기 시간. times를 다 쓰면 원래대로(after=true) 또는 더 안 침. 매 프레임 u.beat(g)를 불러야 함
const strikeAt = (u, lead, times, after = true) => {
  const go = u.startWindup.bind(u); let n = 0;
  u.startWindup = () => { if (n >= times.length && after) go(); };
  u.beat = (g) => { if (n < times.length && g >= times[n] - lead - 1 / 60) { n++; u.freeze = 0; go(); } };
};
// 타격 순간 앞쪽 적을 시원하게 날려 보냄 (연출용으로 게임보다 넓고 세게)
const blast = (foes, u, dx, dy, k) => { for (const e of foes) { const ax = e.x - u.x, ay = e.y - u.y; if (e.alive && ax > -30 && ax < dx && Math.abs(ay) < dy) { e.takeHit(999, ax + 20, ay * 1.5, k * (1.15 - 0.5 * ax / dx)); } } };
// 달려가는 속도를 조절해 정한 시간에 딱 닿게
const arrive = (u, gap, rem, base, lo = 0.7, hi = 2.2) => { if (rem > 0.03) u.variance.speed = Math.max(lo, Math.min(hi, gap / rem / base)); };

const HIT3 = [7 * B, 7.5 * B, 8 * B];   // 바이킹 셋의 도끼가 차례로 꽂히는 시각 (퍽·퍽·퍽)
const BOMBS = [[3.5, 130, -75], [4.5, 60, 85], [5.25, 150, -70], [6, 40, 95]];   // [터지는 박자, 바이킹 앞쪽 거리, 위아래]

export const WAR_EXT = 4;   // 전면전을 음악보다 더 길게: 이만큼(박) 음악 한 마디를 되풀이함

export const SCENES = [
  // 0~4박: 고릴라 1 vs 닭 200. 1박·3박에 내려찍기 두 방
  { id: 'ape', seed: 1, dur: 4 * B, warm: 1.5, punch: [B, 3 * B], speed: slow([[B, 0.4, 0.16], [3 * B, 0.3, 0.3]]),
    setup(w, { rnd }) {
      const a = tough(w.spawn('ape', 1500, 1500, 0), 30), us = []; for (let i = 0; i < 200; i++) { const t = i * 2.4, R = 190 + 26 * Math.sqrt(i); us.push(w.spawn('chicken', 1500 + Math.cos(t) * R, 1500 + Math.sin(t) * R * 0.8, 1)); } noBlack(us);
      const o = { a }; strikeAt(a, 0.5, [B, 3 * B].map((T) => gAt(this.speed, T)), false); return o;
    },
    tick(w, o, g) { o.a.beat(g); },
    cam(t, w, o) { const f = follow(o, o.a.x, o.a.y - 30, 0.1); return { x: f.cx, y: f.cy, z: key(t, [[0, 2.2], [B - 0.02, 2.35], [B + 0.05, 2.6], [3 * B - 0.02, 2.5], [3 * B + 0.05, 3], [4 * B, 2.8]]) }; } },
  // 4~10박: 쓰러진 고릴라들이 악령으로 일어나 → 4박 뒤(음악이 터지는 8박)에 적진을 들이받음
  { id: 'soul', seed: 1, dur: 6 * B, warm: 2.4, punch: [4 * B], speed: slow([[4 * B, 0.25, 0.45]]),
    setup(w, { rnd }) {
      const o = { g: -9, T: gAt(this.speed, 4 * B), r: [] };
      o.m = block(w, 'soulmage', 1130, 1500, 1, 5, 80, 135, 0, rnd); o.dead = block(w, 'ape', 1270, 1500, 1, 5, 60, 135, 0, rnd);
      o.foes = block(w, 'viking', 1620, 1500, 4, 14, 58, 54, 1, rnd);
      for (const u of o.foes) {
        const up = u.update.bind(u), hit = u.takeHit.bind(u);
        u.update = (dt) => { if (o.g > o.T - 0.35 || u.state === 'dying') return up(dt); u.time += dt; u.vx = u.vy = 0; u.computePose(dt); };   // 들이받히기 전까진 대열 유지
        u.takeHit = (d, dx, dy, k, ...r) => hit(d * 3, dx, dy, k * 2.4, ...r);   // 시원하게 날아가게
      }
      return o;
    },
    tick(w, o, g) {
      o.g = g; for (const m of o.m) m.cooldown = 1;   // 혼불은 쏘지 말고 되살리기만
      if (o.dead && g > -1.9) { for (const u of o.dead) u.takeHit(9999, -1, 0, 60); o.dead = null; }
      for (const u of w.units) if (u.wraith && u.type === 'ape') {
        if (!u.seen) { u.seen = true; o.r.push(u); tough(u, 20); u.riseT = u.riseDur = 0.45; u.introDone = true; u.retarget = 0; strikeAt(u, 0.5, [o.T]); const imp = u.impact.bind(u); u.impact = () => { imp(); blast(o.foes, u, 200, 75, 330); w.camera.shake(11); }; }
        u.beat(g);
        if (g < o.T) { u.running = true; u.cooldown = 0; if (u.target && !(u.riseT > 0) && !u.attacking) { const gap = u.target.x - u.x - 125; arrive(u, gap, o.T - 0.5 - g, 160, 1, 3); u.vx += (Math.min(480, gap / Math.max(0.05, o.T - 0.5 - g)) * 1.05 - u.vx) * 0.12; } }   // 일어나자마자 전력 질주 else u.variance.speed = 1.5;
      }
    },
    cam(t, w, o) {
      const n = o.r.length, ax = n ? o.r.reduce((a, u) => a + u.x, 0) / n : 1240, f = follow(o, n ? Math.max(1250, ax + 50) : 1240, 1480, 0.14);
      return { x: f.cx, y: f.cy, z: key(t, [[0, 2.7], [2 * B, 2.4], [4 * B - 0.02, 2.6], [4 * B + 0.08, 2.9], [6 * B, 2.3]]) }; } },
  // 10~16박: 드래곤 3 vs 바이킹 150. 불이 붙거나 맞기 전까진 대열 유지 → 한 마디 뒤 전부 달려듦
  { id: 'dragon', seed: 1, dur: 6 * B, warm: 1.6,
    setup(w, { rnd }) {
      const ds = [-1, 0, 1].map((i) => { const d = tough(w.spawn('dragon', 1000 - (i ? 60 : 0), 1500 + i * 300, 0), 30); d.flyCD = 0; d.fireCD = 0; return d; });
      const o = { d: ds[1], free: false };
      for (const u of block(w, 'viking', 1430, 1500, 6, 25, 58, 40, 1, rnd)) { const up = u.update.bind(u), h0 = u.hp; u.update = (dt) => { if (o.free || u.burnT > 0 || u.hp < h0) return up(dt); u.time += dt; u.vx = u.vy = 0; u.computePose(dt); }; }
      return o;
    },
    tick(w, o, g) { if (g > 1.7) o.free = true; },
    cam(t, w, o) { return { x: key(t, [[0, 1290], [3 * B, 1420], [3 * B, 1400], [6 * B, 1440]]), y: 1460, z: key(t, [[0, 2.1], [3 * B, 1.6], [3 * B, 2.2], [6 * B, 1.5]]) * pulse(t), r: key(t, [[0, -0.03], [3 * B, 0.01], [3 * B, 0.03], [6 * B, 0]]) }; } },
  // 16~27박: 전장 한가운데 바이킹 3명을 박자마다 딱·딱·딱 놓고, 놓이자마자 진격 → 적진에 부딪히며 슬로모
  { id: 'charge', seed: 1, dur: 11 * B, warm: 1.6, punch: HIT3,
    speed: slow([[HIT3[0], 0.55, 0.1], [HIT3[1], 0.55, 0.1], [HIT3[2], 0.22, 0.5]]),
    setup(w, { rnd }) {
      const o = { v: [], n: 0, g: -9, bombs: [], side: [], T: HIT3.map((T) => gAt(this.speed, T)) };
      // 돌격로 위(뒤쪽)·아래(앞쪽)에서 벌어지는 다른 싸움: 짝지어 끝까지 버티게 체력을 올림
      const PAIR = [['tanker', 'ape'], ['soldier', 'dog'], ['tanker', 'dog'], ['soldier', 'ape'], ['tanker', 'ape'], ['grenadier', 'dog']];   // 코뿔소는 바이킹이 피해 달아나서 뺌. 바이킹은 주인공 셋뿐 (눈에 띄게)
      [1398, 1335, 1270, 1625, 1690, 1755].forEach((y, r) => {
        for (let i = 0; i < 7; i++) {
          if ((y === 1625 || y === 1398) && i > 3 || i < 2 && (y === 1398 || y === 1625)) continue;   // 바이킹이 놓이는 자리와 부딪히는 자리는 비움
          const [a, e] = PAIR[(i * 5 + r * 2) % 6], x = 1120 + i * 125 + (r % 2) * 55 + rnd(-12, 12), k = e === 'dog' ? 14 : 7;
          const p = tough(w.spawn(a, x, y + rnd(-6, 6), 0), 7), q = tough(w.spawn(e, x + 62, y + rnd(-6, 6), 1), k);
          p.neverFlee = q.neverFlee = true; o.side.push([p, q, y < 1500], [q, p, y < 1500]);
        }
      });
      o.e = block(w, 'soldier', 1665, 1500, 4, 5, 46, 40, 1, rnd, 4); for (const u of o.e) { u.neverFlee = true; u.hp = 40; const h = u.takeHit.bind(u), st = u.stun.bind(u); u.takeHit = (d, dx, dy, k, ...r) => { if (o.open) h(d * 2, dx, dy, k * 2, ...r); }; u.stun = (...a) => { if (o.open) st(...a); }; }   // 바이킹 도끼에만 쓰러짐 (그 전 폭발·총알엔 끄떡없게)
      o.gren = block(w, 'grenadier', 1960, 1500, 1, 4, 40, 90, 1, rnd); for (const u of o.gren) tough(u, 5).neverFlee = true;
      return o;
    },
    tick(w, o, g) {
      for (const [u, foe, up] of o.side) { if (foe.alive) { u.target = foe; u.retarget = 1; } u.y = up ? Math.min(u.y, 1412) : Math.max(u.y, 1612); }   // 옆 싸움은 제 짝하고만, 돌격로로 안 들어오게
      o.g = g;
      for (const u of w.units) if (u.type === 'grenadier') u.cooldown = 9;   // 수류탄은 정한 자리·박자에만
      for (const u of o.e) { u.home ||= [u.x, u.y]; if (u.hp >= 40 && u.alive) [u.x, u.y] = u.home; }   // 적 대열은 맞기 전까지 제자리
      if (g < 0) return;
      o.v.forEach((v) => { if (!v.target?.alive || !o.e.includes(v.target)) v.target = o.e.filter((e) => e.alive).sort((a, b) => Math.hypot(a.x - v.x, a.y - v.y) - Math.hypot(b.x - v.x, b.y - v.y))[0] || v.target; });
      if (o.v[0]) o.e.forEach((e, i) => { e.target = o.v[i % o.v.length]; e.retarget = 1; });
      const POS = [[1195, 1455], [1240, 1555], [1365, 1505]];
      while (o.n < 3 && g >= (o.n + 1) * B - 1e-6) {   // 배치: 게임 배치음 + 먼지 + 흔들림
        const [x, y] = POS[o.n], v = tough(w.spawn('viking', x, y, 0), 30), hit = v.takeHit.bind(v);
        v.variance.speed = 1; v.target = [o.e[0], o.e[4], o.e[2]][o.n]; v.retarget = 1e9; v.dropT = g;
        v.takeHit = (...a) => { if (o.free) hit(...a); };
        const T = o.T[o.n], imp = v.impact.bind(v); strikeAt(v, [0.665, 0.665, 0.74][o.n], [T]); const i3 = o.n; v.T = T;
        v.impact = () => { o.open = true; imp(); blast(o.e, v, i3 === 2 ? 190 : 125, i3 === 2 ? 62 : 38, i3 === 2 ? 420 : 300); o.open = false; w.camera.shake(i3 === 2 ? 11 : 7); };
        const dr = v.draw.bind(v); v.draw = (c, a) => { const k = Math.min(1, (o.g0 - v.dropT) / 0.1), s = 1 + 0.5 * (1 - k); c.save(); c.translate(v.x, v.y - 46 * (1 - k)); c.scale(s, s); c.translate(-v.x, -v.y); dr(c, a); c.restore(); };
        o.v.push(v); w.placeFx(x, y); o.n++;
      }
      // 돌격로 양옆에서 박자에 맞춰 터지는 수류탄 (적 수류탄병이 던진 것)
      for (const [b, dx, dy] of BOMBS) {
        const T = b * B, id = b; if (o.bombs.includes(id) || !o.v[0]) continue;
        const from = o.gren[id % 4 | 0], tx = 1180 + 140 * (T - B) + dx, ty = 1500 + dy, fl = 0.5 + Math.hypot(tx - from.x, ty - from.y) / 1100 + from.def.fuse;
        if (g >= T - fl) { o.bombs.push(id); w.grenades.throw(from, from.x, from.y, 50, tx, ty); }
      }
            for (const v of o.v) { v.beat(g); if (g < v.T && v.target) v.y += (v.target.y - v.y) * 0.02; }   // 셋이 뭉치지 않고 저마다 제 적에게
      for (const v of o.v) if (g < v.T && v.target) { v.cooldown = 0; arrive(v, v.target.x - v.x - 70, v.T - 0.3 - g, 140, 0.8, 1.3); } else v.variance.speed = 1.1;
      o.g0 = g;
    },
    focus: (t, o) => ({ k: key(t, [[0, 0.35], [0.7 * B, 1], [3.4 * B, 1], [5 * B, 0]]), heroes: o.v }),   // 배치되는 동안 바이킹만 또렷하게, 달려나가면 전장이 다시 또렷해짐
    cam(t, w, o) {
      const n = o.v.length, tx = n ? o.v.reduce((a, v) => a + v.x, 0) / n : 1240, f = follow(o, Math.max(1240, tx + key(t, [[0, 0], [2, 40], [HIT3[0], 70]])), 1465, 0.12);
      return { x: f.cx, y: f.cy, z: key(t, [[0, 3.4], [B, 3.4], [B + 0.08, 3.9], [2 * B, 3.6], [2 * B + 0.08, 4], [3 * B, 3.7], [3 * B + 0.08, 4.1], [4 * B, 3.6], [HIT3[0] - 0.02, 3.9], [HIT3[0] + 0.05, 4.05], [HIT3[1], 4.05], [HIT3[1] + 0.05, 4.2], [HIT3[2], 4.2], [HIT3[2] + 0.07, 4.6], [HIT3[2] + 0.7, 4.7], [11 * B, 3.4]]), r: key(t, [[0, 0], [2.4, -0.035], [HIT3[2], 0.03], [11 * B, 0]]) }; } },
  // 27~36박: 인간 덱 vs 동물 덱. 동물 떼와 함께 달리다 → 4박에 인간 진영을 들이받고 → 카메라가 빠지며 전체 전장
  { id: 'deck', seed: 1, dur: 9 * B, warm: 1.2, punch: [4 * B], speed: slow([[4 * B, 0.25, 0.5]]),
    setup(w, { rnd }) {
      const o = { g: -9, T: gAt(this.speed, 4 * B), run: [], big: [], rh: [] };
      const st = w.bolts.stickIn.bind(w.bolts); w.bolts.stickIn = (b, u, shield) => { if (shield) st(b, u, shield); };   // 석궁 화살이 코뿔소·고릴라 몸에 박혀 남지 않게
      o.men = [...block(w, 'tanker', 1330, 1500, 1, 15, 60, 92, 0, rnd), ...block(w, 'soldier', 1190, 1500, 3, 20, 50, 68, 0, rnd), ...block(w, 'grenadier', 1125, 1500, 1, 11, 50, 120, 0, rnd)];
      o.bal = block(w, 'ballista', 1000, 1500, 1, 7, 60, 190, 0, rnd);
      for (const u of o.men) { const h = u.takeHit.bind(u); u.takeHit = (...a) => { if (o.g >= o.T) h(...a); }; if (u.type === 'tanker') u.neverFlee = true; }   // 코뿔소가 닿는 순간까지 대열이 버팀
      const add = (us, k) => { for (const u of us) { tough(u, k); u.neverFlee = true; o.run.push(u); u.gap = u.x - 2250; if (u.type === 'ape') u.introDone = true; } };
      // 선두는 코뿔소·고릴라 (화면 가운데), 들개와 닭은 그 뒤를 따라옴
      for (let i = 0; i < 9; i++) { const y = 1500 + (i - 4) * 145; const r = w.spawn('rhino', 2250, y, 1); o.big.push(r); o.rh.push(r); if (i < 8) o.big.push(w.spawn('ape', 2310 + (i % 2) * 34, y + 72, 1)); }
      add(o.big, 6); for (const u of o.big) Object.defineProperty(u, 'flash', { get: () => 0, set() {} });   // 총알에 하얗게 깜빡이지 않게
      add(block(w, 'dog', 2400, 1500, 3, 20, 70, 66, 1, rnd), 5); const c = block(w, 'chicken', 2450, 1500, 6, 36, 34, 36, 1, rnd); noBlack(c); add(c, 2);
      block(w, 'dog', 2750, 1500, 3, 20, 90, 66, 1, rnd); block(w, 'ape', 2810, 1500, 1, 7, 60, 190, 1, rnd); noBlack(block(w, 'chicken', 2700, 1500, 5, 34, 40, 38, 1, rnd));   // 뒤따라오는 둘째 물결
      return o;
    },
    tick(w, o, g) {
      o.g = g; const X = 1424;   // 코뿔소 뿔끝이 방패에 닿는 자리
      if (g < o.T) for (const m of o.men) { m.home ||= m.x; m.x = m.home; }   // 부딪히기 전까지 대열은 제자리
      for (const u of o.run) if (g < o.T && u.type !== 'rhino' && u.alive && !u.attacking) { u.variance.speed = 1.6; u.vx += (Math.max(-420, (X + u.gap * 0.7 - u.x) / Math.max(0.1, o.T - g)) - u.vx) * 0.25; } else u.variance.speed = 1;
      // 코뿔소: T에 방패벽에 부딪히고, 그대로 더 밀고 들어가며 앞을 날려버림
      for (const r of o.rh) if (g < o.T + 0.55) {
        r.target = o.bal[0]; for (const b of o.bal) if (Math.abs(b.y - r.y) < Math.abs(r.target.y - r.y)) r.target = b;
        r.retarget = 1; r.chargeLimit = 1e9; r.freeze = 0; r.chargeHits = () => {};
        if (r.state !== 'charge') { r.facing = -1; r.chargeDist = 0; r.setState('charge'); }
        r.heading = Math.PI; r.vy *= 0.5; r.kx = r.ky = 0;
        r.vx = g < o.T ? -(r.x - X) / Math.max(1 / 60, o.T - g) : -300 + 160 * (g - o.T);
        if (g >= o.T) for (const m of o.men) { const ax = r.x - m.x, ay = m.y - r.y; if (m.alive && ax > -20 && ax < 104 && Math.abs(ay) < 52) { if (m.shieldOn) m.loseShield(); m.takeHit(999, -60, ay * 1.6 + (Math.random() - 0.5) * 50, 420 + Math.random() * 300); } }
      }
      for (const b of w.bolts.list) for (const r of o.rh) if (!b.dead && Math.abs(b.y - r.y) < 60 && b.x > r.x - 78 && b.x < r.x + 60) w.bolts.strike(b, r);   // 화살은 뿔끝에서 튕겨 사라짐 (몸 위로 겹쳐 보이지 않게)
      if (g >= o.T + 0.55 && !o.loose) { o.loose = true; for (const r of o.rh) delete r.chargeHits; }
      if (g >= o.T && !o.hit) { o.hit = true; w.camera.shake(14); }
    },
    cam(t, w, o) {
      const L = o.rh, ax = L.reduce((a, u) => a + u.x, 0) / L.length, k = key(t, [[0, 0], [4 * B + 0.4, 0], [7.5 * B, 1]]);
      const f = follow(o, Math.max(1290, ax + 5) + (1260 - Math.max(1290, ax + 5)) * k, 1490, 0.2);
      return { x: f.cx, y: f.cy, z: key(t, [[0, 2.8], [4 * B - 0.02, 3.1], [4 * B + 0.07, 3.35], [4 * B + 0.5, 3.2], [8 * B, 1.5], [9 * B, 1.45]]), r: key(t, [[0, 0.03], [4 * B, 0.02], [8 * B, 0]]) }; } },
  // 36~45.87박: 전부 다
  { id: 'war', seed: 1, dur: 36.0 - 14.13 - 36 * B + WAR_EXT * B, warm: 2.2, bounds: { x0: 0, y0: 0, x1: 3000, y1: 4000 },
    setup(w, { rnd }) {
      for (const s of [0, 1]) {
        const X = (d) => 1500 + (s ? d : -d);
        const col = (t, d, n, dy, k = 1) => { const us = []; for (let c = 0; c < k; c++) for (let i = 0; i < n; i++) us.push(w.spawn(t, X(d + c * 46) + rnd(-14, 14), 2000 + (i - (n - 1) / 2) * dy + rnd(-14, 14), s)); noBlack(us); };
        col('chicken', 130, 80, 26, 2); col('tanker', 230, 20, 100); col('viking', 290, 26, 80, 2); col('dog', 380, 36, 56); col('soldier', 440, 26, 80, 2);
        col('ape', 540, 8, 250); col('rhino', 620, 7, 290); col('grenadier', 580, 12, 170); col('soulmage', 690, 5, 400); col('dragon', 760, 4, 520);
      }
    },
    // 한가운데를 가만히 보여주다 → 한 번에 쭉 빠져 전체 전장 → 그대로 멈춤
    cam(t) { const k = key(t, [[0, 0], [2 * B, 0], [5 * B, 1]]); return { x: 1500, y: 2000, z: 2.75 * (0.8 / 2.75) ** k, r: 0.04 * (1 - k) }; } },
];
