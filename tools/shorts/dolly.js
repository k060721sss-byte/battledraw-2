// "부대원 모집" 라인업 훑기: 오른쪽 진영(왼쪽을 봄) → 카메라가 정면으로 돌아 들어감 → 오른쪽에서 왼쪽으로 천천히 이동하며 한 마리씩 꽉 차게
// 동물은 제자리. 게임 화면과 똑같지 않은 연출용 배경(노을·안개·흐린 뒷줄)을 씀
function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
Math.random = mulberry(3);
const { World } = await import('../../src/core/World.js');
const { Chicken } = await import('../../src/units/Chicken.js');
await document.fonts.load('80px P', '가');
const cv = document.getElementById('c'), ctx = cv.getContext('2d'), VW = 1080, VH = 1920, OUT = '#1c1c1f', FRONT = Math.PI / 2;
const rnd = (a, b) => a + Math.random() * (b - a), cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t, ss = (x) => { x = cl(x); return x * x * (3 - 2 * x); };

// 닭 눈썹 (화난 눈매)
const eyes0 = Chicken.prototype.drawEyes;
Chicken.prototype.drawEyes = function (g, D, lat) {
  eyes0.call(this, g, D, lat);
  const r = this.L.ER * this.H, two = this.fv.n > 0.6, lw = Math.max(1.7, this.H * 0.045), m = D(this.L.EYE[0], this.L.EYE[1], 0)[0];
  for (const sd of two ? [-1, 1] : [1]) {
    const [x, y] = D(this.L.EYE[0], this.L.EYE[1], 0.21 * lat * sd), o = two ? Math.sign(x - m) || sd : -1;
    const a = [x + o * r * 1.12, y - r * 1.0], b = [x - o * r * 1.1, y - r * 0.1];
    g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(b[0], y - r * 1.15); g.lineTo(x + o * r * 0.55, y - r * 1.2); g.closePath(); g.fillStyle = this.colors.body; g.fill();
    g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.strokeStyle = OUT; g.lineWidth = lw; g.lineCap = 'round'; g.stroke();
  }
};
// 콧김 한 번 (k: 0→1)
function steam(g, x, y, sd, H, k0) {
  if (k0 <= 0 || k0 >= 1.3) return;
  for (let i = 0; i < 9; i++) {
    const k = k0 - i * 0.035; if (k <= 0 || k >= 1) continue;
    const d = (0.05 + 0.5 * Math.sqrt(k)) * H * (1 - i * 0.07), r = (0.02 + 0.085 * k) * H;
    const X = x + sd * d * 0.85 + Math.sin(i * 5) * 0.02 * H, Y = y + d * 0.4 + Math.sin(i * 2.4) * 0.04 * H, R = r * 1.9, G = g.createRadialGradient(X, Y, 0, X, Y, R);
    G.addColorStop(0, 'rgba(255,255,255,.95)'); G.addColorStop(.45, 'rgba(255,255,255,.6)'); G.addColorStop(1, 'rgba(255,255,255,0)');
    g.globalAlpha = 0.9 * (1 - k); g.fillStyle = G; g.beginPath(); g.arc(X, Y, R, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
}
const W = () => { const w = new World(); w.teamMode = false; w.bounds = { x0: -9e3, y0: -9e3, x1: 9e3, y1: 9e3 }; return w; };
function mk(w, type, x, y, H) {
  const u = w.spawn(type, x, y, null); u.facing = -1; if (u.mirror) u.mirror(); if (H) u.H = H;
  if (type === 'chicken' && H > 60) {   // 크게 그리면 볏이 떠 보여서 그리는 동안만 내려 붙임
    const f = u.drawBody.bind(u), C = u.L.COMB, C2 = C.map(([a, b]) => [a, b + 0.11]);
    u.drawBody = (g) => { u.L.COMB = C2; f(g); u.L.COMB = C; };
  }
 
  u.view.lim = 1.57; u.popT = 9; u.state = 'idle'; u.stateTime = 0; u.lookT = 1e9; u.lookTarget = 0; u.cam = 0;
  if (type === 'rhino') { const f = u.drawFace.bind(u); u.drawFace = (g, D, ...a) => { f(g, D, ...a); if (a[2] || !u.puff) return; const m = D(1.33, -0.24, 0)[0]; for (const s of [-1, 1]) { const q = D(1.33, -0.24, 0.14 * s); steam(g, q[0], q[1], Math.sign(q[0] - m) || s, u.H * 1.2, u.puff); } }; }
  if (type === 'ape') { const f = u.drawFace.bind(u); u.drawFace = (g, P, c) => { f(g, P, c); if (!u.puff) return; const m = u.onHead(0.27, 0.04, 0).x; for (const s of [-1, 1]) { const q = u.onHead(0.27, 0.04, 0.025 * s); steam(g, q.x, q.y, Math.sign(q.x - m) || s, u.H * 0.8, u.puff); } }; }
  return u;
}
function pose(u, dt, ang) { u.time += dt; u.stateTime += dt; u.runK = 0; u.vx = u.vy = 0; u.prevX = u.x; u.prevY = u.y; u.view.set(ang); u.computePose(dt); }

// ── 1부: 게임 시점. 오른쪽에 진을 치고 왼쪽을 봄
const w1 = W();
const grid = (type, cols, rows, x, gx, gy, off) => { for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) { const u = mk(w1, type, x + c * gx + rnd(-3, 3), (r - (rows - 1) / 2) * gy + (c % 2) * off + rnd(-3, 3)); if (type === 'chicken') u.colorIdx = (c * 5 + r * 3) % 5 < 3 ? 0 : 1; u.time = rnd(0, 6); } };
grid('chicken', 5, 12, 0, 36, 44, 20); grid('dog', 3, 10, 215, 62, 52, 24); grid('rhino', 1, 4, 480, 0, 140, 0); grid('rhino', 1, 3, 625, 0, 140, 0); grid('ape', 1, 3, 760, 0, 165, 0);

// ── 2부: 정면 훑기. [종류, 그림 크기 H, 배율, 발 높이(화면 y), 정면에서 남는 각도]
const w2 = W(), GAP = 1330;
const HERO = [['chicken', 75, 7.6, 1420, .04, 0], ['chicken', 75, 7.6, 1420, .04, 1], ['dog', 80, 11, 1570, .03, 1], ['dog', 80, 11, 1570, .03, 0], ['rhino', 90, 6.9, 1420, .5, 0], ['rhino', 90, 6.9, 1420, .5, 1], ['ape', 0, 13.2, 1530, .06, 0]]
  .map(([type, H, z, fy, rest, ci], i) => { const u = mk(w2, type, 0, 0, H); if (type !== 'ape' && type !== 'rhino') u.colorIdx = ci; return { u, type, z, fy, rest, i }; });
const LABEL = { chicken: '닭 60마리', dog: '들개 30마리', rhino: '코뿔소 7마리', ape: '고릴라 3마리' };
const N = HERO.length, PER = 1.75, T0 = 2.9, HOLD = 2.0, END = T0 + (N - 1) * PER + HOLD;
// 한 마리 앞에서 느려졌다가 다음으로: 속도는 0이 되지 않음
const pos = (t) => { const s = cl((t - T0) / PER, 0, N - 1); return s - 0.8 * Math.sin(2 * Math.PI * s) / (2 * Math.PI); };

// 뒷줄: 같은 종류가 흐릿하게 늘어섬 (카메라보다 천천히 움직여 깊이감)
const PAR = 0.45, SW = Math.ceil((N - 1) * GAP * PAR + VW + 400), strip = (() => {
  const c = document.createElement('canvas'); c.width = SW; c.height = 900; const g = c.getContext('2d'), w = W();
  g.filter = 'blur(7px)'; const tmp = document.createElement('canvas'); tmp.width = SW; tmp.height = 900; const h = tmp.getContext('2d');
  h.lineCap = h.lineJoin = 'round';
  for (const lay of [0, 1]) HERO.forEach((o) => {
    const cx = SW - 200 - VW / 2 - o.i * GAP * PAR, k = { chicken: [5, 34, 4], dog: [4, 46, 5.2], rhino: [2, 57, 4], ape: [2, 0, 5] }[o.type];
    for (let j = 0; j < k[0]; j++) { const u = mk(w, o.type, 0, 0, k[1]); if (o.type !== 'rhino' && o.type !== 'ape') u.colorIdx = (j + lay + o.i) % 2; pose(u, 1 / 60, FRONT + (o.type === 'rhino' ? .5 : .12)); const s = k[2] * (lay ? 1 : .72); h.setTransform(s, 0, 0, s, cx + (j - (k[0] - 1) / 2 + (lay ? 0 : .5)) * GAP * PAR / k[0], lay ? 800 : 640); u.draw(h, 0); }
  });
  g.drawImage(tmp, 0, 0); return c;
})();
const dustP = Array.from({ length: 46 }, () => ({ x: rnd(0, 1), y: rnd(500, 1800), r: rnd(3, 11), s: rnd(.8, 1.7), a: rnd(.1, .35), v: rnd(10, 50) }));

function acts(o, t) {   // 가운데 온 순간 기준 동작
  const u = o.u, k = t - (T0 + o.i * PER);
  if (o.type === 'chicken') u.idleAct = o.i === 1 && k > -.25 && k < .55 ? { kind: 'look', t: k + .25, dur: .8 } : null;
  if (o.type === 'dog') { const b = o.i === 2 ? [-.2, .15] : [-.05, .22, .49]; const on = b.some((s) => k > s && k < s + .16); if (on && !u.on) u.sBob.impulse(-90); u.on = on; u.state = on ? 'windup' : 'idle'; if (on) u.stateTime = .2; }
  if (o.type === 'rhino') { const paw = o.i === 5 && k > -.6; if (paw && u.state !== 'aim') { u.state = 'aim'; u.stateTime = 0; } u.puff = Math.max(0, (k + (o.i === 4 ? .25 : -.05)) / .8); }
  if (o.type === 'ape') { u.puff = Math.max(0, (k - .75) / 1); }
}
let T = 0;
function to(t) {
  const dt = 1 / 60;
  while (T < t - 1e-6) {
    T += dt;
    if (T < T0 + .3) { const a = lerp(Math.PI, FRONT + .25, ss((T - 1.35) / 1.2)); for (const u of w1.units) pose(u, dt, u.type === 'rhino' ? Math.max(a, FRONT + .5) : a); }
    const p = pos(T);
    for (const o of HERO) { const d = o.i - p; if (Math.abs(d) > 1.3) continue; acts(o, T); pose(o.u, dt, FRONT + o.rest + cl(d, 0, 1) * .55); }
  }
}
function part1(t) {
  const k = ss((t - 1.3) / 1.45), kk = k * k, z = lerp(1.0, 7, kk), x = lerp(300, 0, ss(k * 1.25)), y = lerp(-30, 6, ss(k * 1.25));
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, VW, VH);
  ctx.setTransform(z, 0, 0, z, VW / 2 - x * z, VH / 2 - y * z);
  ctx.strokeStyle = '#e3dccb'; ctx.lineWidth = 1.6 / Math.sqrt(z); ctx.beginPath();
  for (let a = -1600; a <= 2400; a += 80) { ctx.moveTo(a, -1600); ctx.lineTo(a, 1600); ctx.moveTo(-1600, a - 400); ctx.lineTo(2400, a - 400); } ctx.stroke();
  w1.render(ctx, 0, false);
}
function part2(t) {
  const p = pos(t), last = ss((t - (T0 + (N - 1) * PER)) / HOLD), push = 1 + .1 * last;
  ctx.setTransform(push, 0, 0, push, VW / 2 * (1 - push), 900 * (1 - push));
  const HZ = 1010, s = ctx.createLinearGradient(0, 0, 0, HZ); s.addColorStop(0, '#6d5a57'); s.addColorStop(.55, '#c98a5c'); s.addColorStop(1, '#f5cf93'); ctx.fillStyle = s; ctx.fillRect(0, 0, VW, HZ + 2);
  const g = ctx.createLinearGradient(0, HZ, 0, VH); g.addColorStop(0, '#d9b988'); g.addColorStop(1, '#8d6d4c'); ctx.fillStyle = g; ctx.fillRect(0, HZ, VW, VH - HZ);
  ctx.globalAlpha = .8; ctx.drawImage(strip, 200 + SW - VW - 400 + 0 - p * GAP * PAR, 0, VW, 900, 0, 430, VW, 900); ctx.globalAlpha = 1;
  const f = ctx.createLinearGradient(0, 700, 0, 1330); f.addColorStop(0, 'rgba(245,207,147,.1)'); f.addColorStop(.55, 'rgba(240,205,150,.62)'); f.addColorStop(1, 'rgba(217,185,136,0)'); ctx.fillStyle = f; ctx.fillRect(0, 700, VW, 630);
  const base = ctx.getTransform();
  for (const o of HERO) {
    const d = o.i - p; if (Math.abs(d) > 1.35) continue;
    ctx.setTransform(base); ctx.translate(VW / 2 - d * GAP + (o.type === 'rhino' ? 120 : 0), o.fy); ctx.scale(o.z, o.z); ctx.lineCap = ctx.lineJoin = 'round';
    ctx.save(); ctx.scale(1, 1); o.u.drawShadow(ctx, 0); ctx.restore(); o.u.draw(ctx, 0);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const m of dustP) { const x = (((m.x * 1500 + p * GAP * m.s + t * m.v) % 1500) + 1500) % 1500 - 200; ctx.globalAlpha = m.a; ctx.fillStyle = '#ffe9c4'; ctx.beginPath(); ctx.ellipse(x, m.y + Math.sin(t + m.x * 9) * 14, m.r * 1.3, m.r, 0, 0, 7); ctx.fill(); }
  ctx.globalAlpha = 1;
  const v = ctx.createRadialGradient(VW / 2, 900, 520, VW / 2, 900, 1250); v.addColorStop(0, 'rgba(30,15,8,0)'); v.addColorStop(1, 'rgba(30,15,8,.62)'); ctx.fillStyle = v; ctx.fillRect(0, 0, VW, VH);
  const ty = HERO[Math.round(p)].type; label(LABEL[ty], 330, 100, cl((t - T0 + .1) / .25));
}
function label(s, y, size, a = 1, col = '#fff') { ctx.save(); ctx.globalAlpha = a; ctx.font = `${size}px P`; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 10; ctx.strokeStyle = OUT; ctx.strokeText(s, VW / 2, y); ctx.fillStyle = col; ctx.fillText(s, VW / 2, y); ctx.restore(); }
function render(t, q = .92) {
  to(t); const cut = 2.55, x = cl((t - cut) / .3);
  if (t < cut) part1(t); else { part2(t); if (x < 1) { const s = document.createElement('canvas'); s.width = VW; s.height = VH; s.getContext('2d').drawImage(cv, 0, 0); part1(t); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = ss(x); ctx.drawImage(s, 0, 0); ctx.globalAlpha = 1; } }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (t < 2) { const a = 1 - cl((t - 1.75) / .25); label('동물 100마리를 이길', 270, 104, a); label('부대원 모집합니다', 395, 104, a, '#ffd83d'); }
  return cv.toDataURL('image/jpeg', q);
}
window.R = { ready: true, render, END };
