// "동물 100마리 부대원 모집" 숏츠: 전투 없이 정면으로 도열한 라인업 (닭 60, 들개 30, 코뿔소 7, 고릴라 3)
// 게임 코드는 그대로 두고, 여기서만 방향·표정·동작을 덧씌움
function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
Math.random = mulberry(+(new URLSearchParams(location.search).get('seed') || 3));
const { World } = await import('../../src/core/World.js');
const { Chicken } = await import('../../src/units/Chicken.js');
await document.fonts.load('80px P', '가');

const STEP = 1 / 60, OUT = '#1c1c1f';
const cv = document.getElementById('c'), ctx = cv.getContext('2d'), VW = cv.width, VH = cv.height;
const world = new World(); world.teamMode = false; world.phase = 'fight';
world.bounds = { x0: -3000, y0: -3000, x1: 3000, y1: 3000 };
const rnd = (a, b) => a + Math.random() * (b - a);

// 닭 눈썹: 가운데(부리)로 내려오는 눈꺼풀 + 굵은 선
const eyes0 = Chicken.prototype.drawEyes;
Chicken.prototype.drawEyes = function (g, D, lat) {
  eyes0.call(this, g, D, lat);
  const r = this.L.ER * this.H, n = this.fv.n;
  for (const sd of n > 0.6 ? [-1, 1] : [1]) {
    const [x, y] = D(this.L.EYE[0], this.L.EYE[1], 0.21 * lat * sd), o = n > 0.6 ? Math.sign(x - D(this.L.EYE[0], this.L.EYE[1], 0)[0]) || sd : -1;
    const a = [x + o * r * 1.35, y - r * 1.15], b = [x - o * r * 1.1, y - r * 0.1];
    g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.lineTo(b[0], y - r * 1.4); g.lineTo(a[0], y - r * 1.5); g.closePath();
    g.fillStyle = this.colors.body; g.fill();
    g.beginPath(); g.moveTo(...a); g.lineTo(...b); g.strokeStyle = OUT; g.lineWidth = 1.7; g.lineCap = 'round'; g.stroke();
  }
};

// 콧김: 콧구멍에서 양옆 아래로 퍼지는 흰 김. every초마다 한 번
function steam(g, x, y, sd, H, t, every, off) {
  const k0 = ((t + off) % every) / 0.9;
  if (k0 > 1) return;
  for (let i = 0; i < 5; i++) {
    const k = k0 * 1.25 - i * 0.06; if (k <= 0 || k >= 1) continue;
    const d = (0.08 + 0.42 * Math.sqrt(k)) * H * (1 - i * 0.1), r = (0.035 + 0.085 * k) * H;
    g.globalAlpha = 0.9 * (1 - k); g.fillStyle = '#fff'; g.strokeStyle = 'rgba(28,28,31,.45)'; g.lineWidth = 1;
    g.beginPath(); g.arc(x + sd * d * 0.8, y + d * 0.42 + Math.sin(i * 2.4) * 0.03 * H, r, 0, 7); g.fill(); g.stroke();
  }
  g.globalAlpha = 1;
}
const FRONT = Math.PI / 2;
function add(type, x, y, turn = 0, lim = 1.57) {
  const u = world.spawn(type, x, y, null);
  u.facing = x <= 0 ? 1 : -1; if (u.mirror) u.mirror();
  u.view.lim = lim; u.ang = FRONT - u.facing * turn; u.popT = 9; u.homeX = x; u.homeY = y;
  u.state = 'idle'; u.stateTime = rnd(0, 3); u.act = '';
  return u;
}
const row = (type, n, y, gap, turn, lim, jit = 3) => Array.from({ length: n }, (_, i) => { const x = (i - (n - 1) / 2) * gap; return add(type, x + rnd(-jit, jit), y + rnd(-jit, jit), turn(x), lim); });

const apes = [-1, 0, 1].map((i) => add('ape', i * 165 || -0.01, -400 - (i ? 0 : 14), i ? 0.35 : 0.12));
const rhinos = [...row('rhino', 3, -300, 165, () => 0.62, 1.57, 0), ...row('rhino', 4, -222, 142, () => 0.62, 1.57, 0)];
const dogs = [0, 1, 2].flatMap((r) => row('dog', 10, -148 + r * 34, 54, (x) => 0.18 + Math.abs(x) * 0.0012));
dogs.forEach((d, i) => { if (Math.floor(i / 10) === 1) { d.x += 20; d.homeX = d.x; } });
const chicks = [0, 1, 2, 3].flatMap((r) => row('chicken', 15, -36 + r * 27, 36, () => 0.05, 1.57, 2));
chicks.forEach((c, i) => { if (Math.floor(i / 15) % 2) { c.x += 16; c.homeX = c.x; } c.colorIdx = i * 7 % 5 < 3 ? 0 : 1; });
const me = add('soldier', 0, 170, 0); me.ang = -FRONT; me.view.lim = 1.57;
me.legs.N.x = me.x + 6; me.legs.F.x = me.x - 6; me.legs.N.y = me.legs.F.y = me.y;   // 뒷모습에서 두 다리가 겹치지 않게

apes.forEach((a, i) => { const f = a.drawFace.bind(a); a.drawFace = (g, P, c) => { f(g, P, c); for (const s of [-1, 1]) { const q = a.onHead(0.27, 0.04, 0.03 * s); steam(g, q.x, q.y, Math.sign(q.x - a.onHead(0.27, 0.04, 0).x) || s, a.H, a.time, 2.6, i === 1 ? 0 : 1.1 + i * 0.4); } }; a.time = 0; });
rhinos.forEach((r, i) => { const f = r.drawFace.bind(r); r.drawFace = (g, D, ...a) => { f(g, D, ...a); if (a[2]) return; for (const s of [-1, 1]) { const q = D(1.33, -0.24, 0.14 * s), m = D(1.33, -0.24, 0); steam(g, q[0], q[1], Math.sign(q[0] - m[0]) || s, r.H * 1.25, r.time, 1.9, i * 0.37); } }; r.time = 0; r.paw = i % 3 === 1; });

let T = 0;
function tick() {
  T += STEP;
  for (const u of world.units) {
    u.time += STEP; u.stateTime += STEP; u.vx = u.vy = 0; u.prevX = u.x; u.prevY = u.y;
    if (u.type === 'rhino') u.state = u.paw ? 'aim' : 'idle';
    if (u.type === 'dog') { const k = (T * 0.9 + u.id * 0.37) % 4; u.state = u.id % 5 === 2 && k % 0.36 < 0.2 && k < 1.1 ? 'windup' : 'idle'; if (u.state === 'windup') u.stateTime = 0.2; u.sBob.y = 0; }
    u.runK = 0; u.lookTarget = 0; u.lookT = 9;
    u.view.set(u.ang); u.computePose(STEP);
  }
  world.particles.update(STEP);
}
function to(t) { while (T < t - 1e-6) tick(); }

function paper(cam) {
  const { x, y, z } = cam;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, VW, VH);
  ctx.setTransform(z, 0, 0, z, VW / 2 - x * z, VH / 2 - y * z);
  const x0 = x - VW / 2 / z, x1 = x + VW / 2 / z, y0 = y - VH / 2 / z, y1 = y + VH / 2 / z, g = 80;
  ctx.strokeStyle = '#e3dccb'; ctx.lineWidth = Math.min(2.6, Math.max(1.2, 1.67 * z)) / z; ctx.beginPath();
  for (let a = Math.floor(x0 / g) * g; a <= x1; a += g) { ctx.moveTo(a, y0); ctx.lineTo(a, y1); }
  for (let b = Math.floor(y0 / g) * g; b <= y1; b += g) { ctx.moveTo(x0, b); ctx.lineTo(x1, b); }
  ctx.stroke();
}
function dusk(k) {   // 대치 분위기: 가장자리를 어둡게
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const v = ctx.createRadialGradient(VW / 2, VH * 0.5, VW * 0.4, VW / 2, VH * 0.5, VH * 0.62);
  v.addColorStop(0, 'rgba(70,45,20,0)'); v.addColorStop(1, `rgba(70,45,20,${k})`); ctx.fillStyle = v; ctx.fillRect(0, 0, VW, VH);
}
function text(lines, y, size, chip) {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.textAlign = 'center'; ctx.lineJoin = 'round';
  if (chip) { ctx.font = `${size}px P`; const w = ctx.measureText(lines[0]).width + 90; ctx.fillStyle = 'rgba(28,28,31,.88)'; ctx.beginPath(); ctx.roundRect(VW / 2 - w / 2, y - size * 1.02, w, size * 1.42, 26); ctx.fill(); }
  lines.forEach((l, i) => { ctx.font = `${size}px P`; const yy = y + i * size * 1.2; ctx.lineWidth = 9; ctx.strokeStyle = '#1c1c1f'; ctx.strokeText(l, VW / 2, yy); ctx.fillStyle = i === lines.length - 1 && lines.length > 1 ? '#ffd83d' : '#fff'; ctx.fillText(l, VW / 2, yy); });
}
function render(cam, cap, q = 0.93) {
  me.alpha = cam.me ? 1 : 0;
  paper(cam); world.render(ctx, 0, false); dusk(0.42);
  if (cap) text(cap.lines, cap.y ?? 330, cap.size ?? 92, cap.chip);
  return cv.toDataURL('image/jpeg', q);
}
const n = (t) => world.units.filter((u) => u.type === t).length;
window.R = { ready: true, to, render, count: { chicken: n('chicken'), dog: n('dog'), rhino: n('rhino'), ape: n('ape') } };
