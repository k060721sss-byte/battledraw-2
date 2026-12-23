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
    if (this.hero) { angryEye(g, x, y, o, r * 1.05, r * .95); if (sd < 0) scar(g, x, y + r * .8, r * 1.7, .2, r * .16); }
  }
};
// 험악한 눈: 어두운 눈두덩 + 핏발 선 눈 + 작은 붉은 눈동자 + 안쪽으로 내리꽂는 두꺼운 눈썹. dir = 바깥쪽(±1)
function angryEye(g, x, y, dir, w, h, brow = OUT) {
  g.save(); g.lineCap = 'round';
  g.fillStyle = 'rgba(20,10,8,.42)'; g.beginPath(); g.ellipse(x, y + h * .15, w * 1.4, h * 1.6, 0, 0, 7); g.fill();
  g.save(); g.beginPath(); g.moveTo(x + dir * w * 1.5, y - h * 1.15); g.lineTo(x - dir * w * 1.5, y + h * .35); g.lineTo(x - dir * w * 1.5, y + h * 2); g.lineTo(x + dir * w * 1.5, y + h * 2); g.closePath(); g.clip();
  g.beginPath(); g.ellipse(x, y, w, h, 0, 0, 7); g.fillStyle = '#f6e6cf'; g.fill();
  g.strokeStyle = '#c23a2a'; g.lineWidth = w * .06; for (const a of [-.5, .1, .6]) { g.beginPath(); g.moveTo(x + dir * w * .95, y + a * h); g.lineTo(x + dir * w * .5, y + a * h * .6 + h * .1); g.stroke(); }
  g.fillStyle = '#c8281c'; g.beginPath(); g.arc(x - dir * w * .18, y + h * .3, h * .56, 0, 7); g.fill();
  g.fillStyle = '#120a08'; g.beginPath(); g.arc(x - dir * w * .18, y + h * .3, h * .27, 0, 7); g.fill();
  g.beginPath(); g.ellipse(x, y, w, h, 0, 0, 7); g.strokeStyle = OUT; g.lineWidth = w * .14; g.stroke(); g.restore();
  g.strokeStyle = brow; g.lineWidth = h * .75; g.beginPath(); g.moveTo(x + dir * w * 1.45, y - h * 1.35); g.lineTo(x - dir * w * 1.15, y + h * .1); g.stroke();
  g.restore();
}
// 이빨 드러낸 입. hw = 반폭, op = 벌린 높이, fang = 송곳니 길이(0이면 앞니만)
function snarl(g, x, y, hw, op, fang) {
  const P = () => { g.beginPath(); g.moveTo(x - hw, y + op * .45); g.quadraticCurveTo(x - hw * .75, y - op * .5, x - hw * .3, y - op * .12); g.quadraticCurveTo(x, y + op * .05, x + hw * .3, y - op * .12); g.quadraticCurveTo(x + hw * .75, y - op * .5, x + hw, y + op * .45); g.quadraticCurveTo(x + hw * .6, y + op * 1.05, x, y + op); g.quadraticCurveTo(x - hw * .6, y + op * 1.05, x - hw, y + op * .45); g.closePath(); };
  g.save(); g.lineJoin = 'round'; P(); g.fillStyle = '#4a1414'; g.fill(); g.save(); P(); g.clip(); g.fillStyle = '#f3ead6'; g.strokeStyle = OUT; g.lineWidth = hw * .035;
  const n = 6, w = hw * 1.7 / n;
  for (let i = 0; i < n; i++) { const X = x - hw * .85 + i * w; for (const [Y, H] of [[y - op * .5, op * .72], [y + op * .74, op * .5]]) { g.beginPath(); g.rect(X, Y, w, H); g.fill(); g.stroke(); } }
  if (fang) for (const d of [-1, 1]) { for (const [bx, by, L] of [[.6, -.42, fang], [.45, 1.05, -fang * .8]]) { g.beginPath(); g.moveTo(x + d * hw * (bx - .15), y + op * by); g.lineTo(x + d * hw * (bx + .15), y + op * by); g.lineTo(x + d * hw * bx, y + op * by + L); g.closePath(); g.fill(); g.stroke(); } }
  g.restore(); P(); g.strokeStyle = OUT; g.lineWidth = hw * .09; g.stroke(); g.restore();
}
const lines = (g, L, w, c = 'rgba(20,12,10,.7)') => { g.save(); g.lineCap = 'round'; g.strokeStyle = c; g.lineWidth = w; for (const q of L) { g.beginPath(); g.moveTo(...q[0]); for (const a of q.slice(1)) g.lineTo(...a); g.stroke(); } g.restore(); };
// 흉터: (x,y)를 지나는 사선 + 꿰맨 자국
function scar(g, x, y, l, a, w) { g.save(); g.translate(x, y); g.rotate(a); lines(g, [[[0, -l], [l * .06, 0], [0, l]], ...[-.6, -.1, .45].map((k) => [[-l * .16, k * l], [l * .16, k * l]])], w, '#d98b7c'); g.restore(); }
function mean(u, g, at) {   // at = 머리 기준 점 → 화면
  const H = u.H, k = u.snarl || 0;
  if (u.type === 'ape') {
    const m = at(.24, .02, 0);
    for (const sd of [-1, 1]) { const e = at(.15, -.015, .078 * sd), d = Math.sign(e[0] - m[0]) || sd; angryEye(g, e[0], e[1], d, .043 * H, .027 * H); lines(g, [[at(.24, .055, .055 * sd), at(.23, .085, .085 * sd)]], .008 * H); }
    lines(g, [-1, 0, 1].map((i) => [at(.18, -.045, .014 * i), at(.2, -.015, .01 * i)]), .007 * H);
    const q = at(.25, .088, 0); snarl(g, q[0], q[1], (.072 + .012 * k) * H, (.05 + .055 * k) * H, .036 * H);
    if (u.scar) { const e = at(.15, -.02, -.085); scar(g, e[0], e[1] + .03 * H, .085 * H, .25, .009 * H); }
  } else if (u.type === 'rhino') {
    const f = u.view.f, lat = Math.min(1, Math.abs(u.view.n) * 1.25), e = at(.84, -.6, .29 * f * lat);
    angryEye(g, e[0], e[1], -f, .085 * H, .055 * H);
    lines(g, [0, 1, 2].map((i) => [at(1.0 + i * .06, -.5 + i * .05, .2 * f), at(1.05 + i * .06, -.4 + i * .05, .27 * f)]), .014 * H);
    const q = at(1.3, -.185, .02 * f), op = (.07 + .05 * k) * H, jw = .185 * H, jy = q[1] - op * .1, jh = op * 1.1 + .04 * H; q[0] -= .04 * H;
    g.save(); g.beginPath(); g.rect(q[0] - H, jy, 2 * H, H); g.clip(); g.beginPath(); g.ellipse(q[0], jy, jw, jh, 0, 0, 7); g.fillStyle = u.def.colors.body; g.fill(); g.beginPath(); g.ellipse(q[0], jy, jw, jh, 0, .35, Math.PI - .35); g.strokeStyle = OUT; g.lineWidth = 2.4; g.stroke(); g.restore();   // 아래턱
    snarl(g, q[0], q[1], (.135 + .01 * k) * H, op, 0);
    if (u.scar) scar(g, e[0] - f * .02 * H, e[1] + .06 * H, .17 * H, -.35, .017 * H);
  } else if (u.type === 'dog') {
    const m = at(1.0, -1, 0);
    for (const sd of [-1, 1]) { const e = at(.84, -1.04, .105 * sd), d = Math.sign(e[0] - m[0]) || sd; angryEye(g, e[0], e[1], d, .068 * H, .045 * H); }
    lines(g, [0, 1, 2].flatMap((i) => [-1, 1].map((sd) => [at(1.0 + i * .06, -1.02, .012 * sd), at(.98 + i * .06, -1.0, .06 * sd)])), .012 * H);
    if (u.scar) { const e = at(.84, -1.04, -.1); scar(g, e[0], e[1] + .04 * H, .13 * H, .3, .014 * H); }
  }
}
// 콧김 한 번 (k: 0→1)
function steam(g, x, y, sd, H, k0) {
  if (k0 <= 0 || k0 >= 1.3) return;
  for (let i = 0; i < 9; i++) {
    const k = k0 - i * 0.035; if (k <= 0 || k >= 1) continue;
    const d = (0.05 + 0.5 * Math.sqrt(k)) * H * (1 - i * 0.07), r = (0.02 + 0.085 * k) * H;
    const X = x + sd * d * 0.85 + Math.sin(i * 5) * 0.02 * H, Y = y + d * 0.4 + Math.sin(i * 2.4) * 0.04 * H, R = r * 1.9, G = g.createRadialGradient(X, Y, 0, X, Y, R);
    G.addColorStop(0, 'rgba(255,255,255,1)'); G.addColorStop(.5, 'rgba(250,248,244,.8)'); G.addColorStop(.75, 'rgba(150,140,128,.4)'); G.addColorStop(1, 'rgba(150,140,128,0)');
    g.globalAlpha = 0.9 * (1 - k); g.fillStyle = G; g.beginPath(); g.arc(X, Y, R, 0, 7); g.fill();
  }
  g.globalAlpha = 1;
}
const W = () => { const w = new World(); w.teamMode = false; w.bounds = { x0: -9e3, y0: -9e3, x1: 9e3, y1: 9e3 }; return w; };
function mk(w, type, x, y, H) {
  const u = w.spawn(type, x, y, 1); u.team = null; if (H) u.H = H;
  if (type === 'chicken' && H > 60) {   // 크게 그리면 볏이 떠 보여서 그리는 동안만 내려 붙임
    const f = u.drawBody.bind(u), C = u.L.COMB, C2 = C.map(([a, b]) => [a, b + 0.11]);
    u.drawBody = (g) => { u.L.COMB = C2; f(g); u.L.COMB = C; };
  }
 
  u.view.lim = 1.57; u.popT = 9; u.state = 'idle'; u.stateTime = 0; u.lookT = 1e9; u.lookTarget = 0; u.cam = 0;
  if (type === 'rhino') { const f = u.drawFace.bind(u); u.drawFace = (g, D, ...a) => { f(g, D, ...a); if (a[2]) return; if (u.hero) mean(u, g, D); if (!u.puff) return; const m = D(1.33, -0.24, 0)[0]; for (const s of [-1, 1]) { const q = D(1.33, -0.24, 0.14 * s); steam(g, q[0], q[1], Math.sign(q[0] - m) || s, u.H * 1.2, u.puff); } }; }
  if (type === 'ape') { const f = u.drawFace.bind(u); u.drawFace = (g, P, c) => { f(g, P, c); if (u.hero) mean(u, g, (x, y, w) => { const q = u.onHead(x, y, w); return [q.x, q.y]; }); if (!u.puff) return; const m = u.onHead(0.27, 0.04, 0).x; for (const s of [-1, 1]) { const q = u.onHead(0.27, 0.04, 0.025 * s); steam(g, q.x, q.y, Math.sign(q.x - m) || s, u.H * 0.8, u.puff); } }; }
  if (type === 'dog') { const f = u.drawFace.bind(u); u.drawFace = (g, D, ...a) => { f(g, D, ...a); if (u.hero) mean(u, g, D); }; }
  return u;
}
function pose(u, dt, ang) { u.time += dt; u.stateTime += dt; u.runK = 0; u.vx = u.vy = 0; u.prevX = u.x; u.prevY = u.y; u.view.set(ang); u.computePose(dt); }

// ── 1부: 게임 시점. 오른쪽에 진을 치고 왼쪽을 봄
const w1 = W();
const put = (type, x, y, j = 4) => { const u = mk(w1, type, x + rnd(-j, j), y + rnd(-j, j)); u.time = rnd(0, 6); return u; };
// 쐐기 대형: 고릴라 셋이 맨 앞, 코뿔소가 뒤를 받치고, 들개·닭 떼가 우르르
for (const [x, y] of [[0, 0], [40, -160], [40, 160]]) put('ape', x, y, 0);
for (const [x, y] of [[125, -78], [125, 78], [165, -255], [165, 255], [250, 0], [268, -160], [268, 160]]) put('rhino', x, y, 0);
// 떼: 줄 맞추지 않고 서로 안 겹치게 흩뿌림 (쐐기 모양을 따라 위아래로 갈수록 뒤로)
const mob = (type, n, x0, wd, yr, sx, sy) => { const c = []; for (let i = 0; i < n; i++) { let best, bd = -1; for (let k = 0; k < 60; k++) { const y = rnd(-yr, yr), x = x0 + Math.abs(y) * .24 + rnd(0, wd); let d = 9e9; for (const [a, b] of c) d = Math.min(d, Math.hypot((x - a) / sx, (y - b) / sy)); if (d > bd) { bd = d; best = [x, y]; } } c.push(best); } c.forEach(([x, y], i) => { const u = put(type, x, y, 0); u.colorIdx = type === 'dog' ? i % 3 : (i * 7 % 5 < 3 ? 0 : 1); }); };
mob('dog', 30, 352, 95, 315, 52, 34); mob('chicken', 60, 480, 105, 335, 30, 26);
for (const u of w1.units) for (let k = 0; k < 40; k++) pose(u, 1 / 60, Math.PI);   // 첫 프레임부터 자세가 잡혀 있게

// ── 2부: 정면 훑기. [종류, 그림 크기 H, 배율, 발 높이(화면 y), 정면에서 남는 각도]
const w2 = W(), GAP = 1330;
const HERO = [['ape', 0, 13.2, 1530, .04, 0], ['ape', 0, 13.2, 1530, .04, 0], ['rhino', 90, 7.4, 1450, .5, 0], ['rhino', 90, 7.4, 1450, .5, 1], ['dog', 80, 11, 1570, .03, 1], ['chicken', 75, 7.6, 1420, .04, 0]]
  .map(([type, H, z, fy, rest, ci], i) => { const u = mk(w2, type, 0, 0, H); if (type !== 'ape' && type !== 'rhino') u.colorIdx = ci; u.hero = true; u.scar = i === 1 || i === 2 || i === 4; for (let k = 0; k < 40; k++) pose(u, 1 / 60, FRONT + rest); return { u, type, z, fy, rest, i }; });
HERO[0].u = w1.units[0]; HERO[0].u.hero = true;   // 맨 앞 고릴라 그대로 이어짐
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

function acts(o, t) {   // 가운데 온 순간 기준 동작
  const u = o.u, k = t - (T0 + o.i * PER);
  if (o.type === 'chicken') u.idleAct = k > -.25 && k < .55 ? { kind: 'look', t: k + .25, dur: .8 } : null;
  if (o.type === 'dog') { const b = [-.1, .2, .5]; const on = b.some((s) => k > s && k < s + .16); if (on && !u.on) u.sBob.impulse(-90); u.on = on; u.state = 'windup'; u.stateTime = on ? .2 : .06; }
  if (o.type === 'rhino') { u.snarl = ss((k + .3) / .3) * (1 - ss((k - .55) / .3)); const paw = o.i === 3 && k > -.6; if (paw && u.state !== 'aim') { u.state = 'aim'; u.stateTime = 0; } u.puff = Math.max(0, (k + (o.i === 2 ? .25 : -.05)) / .8); }
  if (o.type === 'ape') { const r = o.i === 0 ? ss((k - .15) / .2) * (1 - ss((k - .75) / .25)) : 0; u.snarl = r; u.puff = o.i === 1 ? Math.max(0, (k + .15) / .9) : 0; u.lookTarget = 0; if (r > .1) u.sBodyY.y += Math.sin(T * 70) * .35; }
  if (o.i === N - 1) { /* 마지막은 멈춰서 노려봄 */ }
}
let T = 0;
function to(t) {
  const dt = 1 / 60;
  while (T < t - 1e-6) {
    T += dt;
    if (T < T0 + .3) { const a = lerp(Math.PI, FRONT + .04, ss((T - 1.25) / 1.3)); for (const u of w1.units) if (u !== HERO[0].u || T < T0) pose(u, dt, u.type === 'rhino' ? Math.max(a, FRONT + .5) : a); }
    const p = pos(T);
    for (const o of HERO) { const d = o.i - p; if (Math.abs(d) > 1.3) continue; acts(o, T); if (o.i || T >= T0) pose(o.u, dt, FRONT + o.rest + cl(d, 0, 1) * .55); }
  }
}
function part1(t) {
  const k = ss((t - 1.2) / 1.6), z = 1.24 * Math.pow(13.2 / 1.24, k), q = Math.pow(1.24 / z, .9) , q1 = Math.pow(1.24 / 13.2, .9), e = (q - q1) / (1 - q1), x = 262 * e, y = lerp(-(1530 - 960) / 13.2, -20, e);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, VW, VH);
  ctx.setTransform(z, 0, 0, z, VW / 2 - x * z, VH / 2 - y * z);
  ctx.strokeStyle = '#e3dccb'; ctx.lineWidth = 1.6 / Math.sqrt(z); ctx.beginPath();
  for (let a = -1600; a <= 2400; a += 80) { ctx.moveTo(a, -1600); ctx.lineTo(a, 1600); ctx.moveTo(-1600, a - 400); ctx.lineTo(2400, a - 400); } ctx.stroke();
  w1.render(ctx, 0, false);
}
function part2(t) {
  const p = pos(t), last = ss((t - (T0 + (N - 1) * PER)) / HOLD), push = 1 + .1 * last;
  ctx.setTransform(push, 0, 0, push, VW / 2 * (1 - push), 900 * (1 - push));
  ctx.fillStyle = '#f4f0e6'; ctx.fillRect(-100, -100, VW + 200, VH + 200);
  ctx.strokeStyle = '#e3dccb'; ctx.lineWidth = 6; ctx.beginPath(); const G = 420, gx = ((VW / 2 + p * GAP) % G + G) % G;
  for (let a = gx - G; a < VW + G; a += G) { ctx.moveTo(a, -100); ctx.lineTo(a, VH + 100); } for (let b = 270; b < VH + 100; b += G) { ctx.moveTo(-100, b); ctx.lineTo(VW + 100, b); } ctx.stroke();
  ctx.globalAlpha = .34 * ss((t - 2.8) / .5); ctx.drawImage(strip, SW - VW - 200 - p * GAP * PAR, 0, VW, 900, 0, 430, VW, 900); ctx.globalAlpha = 1;
  const base = ctx.getTransform();
  for (const o of HERO) {
    const d = o.i - p; if (Math.abs(d) > 1.35) continue;
    ctx.setTransform(base); ctx.translate(VW / 2 - d * GAP + (o.type === 'rhino' ? 120 : 0), o.fy); ctx.scale(o.z, o.z); ctx.lineCap = ctx.lineJoin = 'round';
    ctx.save(); ctx.scale(1, 1); o.u.drawShadow(ctx, 0); ctx.restore(); o.u.draw(ctx, 0);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const ty = HERO[Math.round(p)].type; label(LABEL[ty], 330, 100, cl((t - T0 + .1) / .25));
}
function label(s, y, size, a = 1, col = '#fff') { ctx.save(); ctx.globalAlpha = a; ctx.font = `${size}px P`; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 10; ctx.strokeStyle = OUT; ctx.strokeText(s, VW / 2, y); ctx.fillStyle = col; ctx.fillText(s, VW / 2, y); ctx.restore(); }
function render(t, q = .92) {
  to(t); const cut = 2.8, x = cl((t - cut) / .15);
  if (t < cut) part1(t); else { part2(t); if (x < 1) { const s = document.createElement('canvas'); s.width = VW; s.height = VH; s.getContext('2d').drawImage(cv, 0, 0); part1(t); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = ss(x); ctx.drawImage(s, 0, 0); ctx.globalAlpha = 1; } }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (t < 2) { const a = 1 - cl((t - 1.3) / .2); label('동물 100마리를 이길', 270, 104, a); label('부대원 모집합니다', 395, 104, a, '#ffd83d'); }
  return cv.toDataURL('image/jpeg', q);
}
window.R = { ready: true, render, END };
