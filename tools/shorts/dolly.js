// "부대원 모집" 라인업 훑기: 오른쪽 진영(왼쪽을 봄) → 카메라가 정면으로 돌아 들어감 → 오른쪽에서 왼쪽으로 천천히 이동하며 한 마리씩 꽉 차게
// 동물은 제자리. 게임 화면과 똑같지 않은 연출용 배경(노을·안개·흐린 뒷줄)을 씀
function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
Math.random = mulberry(3);
const EN = new URLSearchParams(location.search).get('lang') === 'en', L = (ko, en) => (EN ? en : ko);
const { World } = await import('../../src/core/World.js');
await document.fonts.load('80px P', '가');
const FX = await import('../../src/fx/effects.js');
const { K } = await import('../../src/anim/View.js');
const cv = document.getElementById('c'), ctx = cv.getContext('2d'), VW = 1080, VH = 1920, OUT = '#1c1c1f', FRONT = Math.PI / 2;
const rnd = (a, b) => a + Math.random() * (b - a), cl = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), lerp = (a, b, t) => a + (b - a) * t, ss = (x) => { x = cl(x); return x * x * (3 - 2 * x); };

// 인상 쓴 눈: 찌푸려 반쯤 감긴 눈 + 안쪽으로 내리꽂는 두꺼운 눈썹 + 눈 밑 주름. dir = 바깥쪽(±1)
function scowl(g, x, y, dir, w, h, skin) {
  g.save(); g.lineCap = 'round';
  g.fillStyle = skin; g.beginPath(); g.ellipse(x, y, w * 1.25, h * 1.45, 0, 0, 7); g.fill();
  g.save(); g.beginPath(); g.moveTo(x + dir * w * 1.5, y - h * 1.0); g.lineTo(x - dir * w * 1.5, y + h * .35); g.lineTo(x - dir * w * 1.5, y + h * .75); g.lineTo(x + dir * w * 1.5, y + h * .6); g.closePath(); g.clip();
  g.beginPath(); g.ellipse(x, y, w, h, 0, 0, 7); g.fillStyle = '#f1ede4'; g.fill();
  g.fillStyle = '#17110f'; g.beginPath(); g.arc(x - dir * w * .25, y + h * .15, h * .5, 0, 7); g.fill(); g.restore();
  g.strokeStyle = OUT; g.lineWidth = h * .16; g.beginPath(); g.moveTo(x - dir * w * .95, y + h * .7); g.quadraticCurveTo(x, y + h * .85, x + dir * w, y + h * .45); g.stroke();
  g.lineWidth = h * .11; g.globalAlpha = .6; g.beginPath(); g.moveTo(x - dir * w * .8, y + h * 1.15); g.quadraticCurveTo(x, y + h * 1.4, x + dir * w * .8, y + h * 1.0); g.stroke(); g.globalAlpha = 1;
  g.lineWidth = h * .85; g.beginPath(); g.moveTo(x + dir * w * 1.4, y - h * 1.35); g.lineTo(x - dir * w * 1.2, y + h * .05); g.stroke();
  g.restore();
}
const lines = (g, L, w, c = 'rgba(20,12,10,.75)') => { g.save(); g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = c; g.lineWidth = w; for (const q of L) { g.beginPath(); g.moveTo(...q[0]); if (q.length === 3) g.quadraticCurveTo(...q[1], ...q[2]); else for (const a of q.slice(1)) g.lineTo(...a); g.stroke(); } g.restore(); };
// 악문 이빨: 양 끝이 처진 입
function grit(g, x, y, hw, h) {
  const P = () => { g.beginPath(); g.moveTo(x - hw, y + h * .9); g.quadraticCurveTo(x - hw * .8, y - h * .55, x, y - h * .5); g.quadraticCurveTo(x + hw * .8, y - h * .55, x + hw, y + h * .9); g.quadraticCurveTo(x, y + h * .15, x - hw, y + h * .9); g.closePath(); };
  g.save(); g.lineJoin = 'round'; P(); g.fillStyle = '#efe6d2'; g.fill(); g.save(); P(); g.clip(); g.strokeStyle = OUT; g.lineWidth = hw * .04;
  for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(x + i * hw * .27, y - h); g.lineTo(x + i * hw * .27, y + h); g.stroke(); }
  g.restore(); P(); g.strokeStyle = OUT; g.lineWidth = hw * .1; g.stroke(); g.restore();
}
function mean(u, g, at) {   // at = 머리 기준 점 → 화면
  const H = u.H, C = u.type === 'dog' ? u.colors : u.def.colors;
  if (u.type === 'ape') {
    const m = at(.24, .02, 0);
    for (const sd of [-1, 1]) { const e = at(.15, -.015, .075 * sd), d = Math.sign(e[0] - m[0]) || sd; scowl(g, e[0], e[1], d, .04 * H, .027 * H, C.plate); lines(g, [[at(.24, .045, .05 * sd), at(.25, .06, .09 * sd), at(.23, .1, .095 * sd)]], .009 * H); }
    lines(g, [[at(.18, -.05, -.013), at(.2, -.012, -.009)], [at(.18, -.05, .013), at(.2, -.012, .009)]], .009 * H);   // 미간
    lines(g, [-.06, 0].map((k) => [at(.12, -.115 + k, -.07), at(.12, -.095 + k, 0), at(.12, -.115 + k, .07)]), .007 * H, 'rgba(10,8,12,.55)');   // 이마 주름
    const q = at(.25, .098, 0); g.fillStyle = C.plate; g.beginPath(); g.ellipse(q[0], q[1], .072 * H, .022 * H, 0, 0, 7); g.fill();
    if (u.grit) grit(g, q[0], q[1], .068 * H, .024 * H);
    else { lines(g, [[[q[0] - .066 * H, q[1] + .024 * H], [q[0], q[1] - .034 * H], [q[0] + .066 * H, q[1] + .024 * H]]], .016 * H, OUT); lines(g, [[[q[0] - .03 * H, q[1] + .026 * H], [q[0], q[1] + .016 * H], [q[0] + .03 * H, q[1] + .026 * H]]], .007 * H); }
  } else if (u.type === 'rhino') {
    const f = u.view.f, lat = Math.min(1, Math.abs(u.view.n) * 1.25), e = at(.84, -.6, .29 * f * lat);
    scowl(g, e[0], e[1], -f, .085 * H, .058 * H, C.body);
    lines(g, [0, 1, 2].map((i) => [at(.96 + i * .07, -.52 + i * .05, .2 * f), at(1.02 + i * .07, -.41 + i * .05, .27 * f)]), .015 * H);   // 콧등 주름
    const a = at(1.2, -.19, .15 * f), b = at(1.34, -.27, .02 * f), c = at(1.33, -.19, -.1 * f); lines(g, [[a, b, c]], .022 * H, OUT);   // 꾹 다문 처진 입
  } else if (u.type === 'dog') {
    const m = at(1.0, -1, 0);
    for (const sd of [-1, 1]) { const e = at(.84, -1.04, .105 * sd), d = Math.sign(e[0] - m[0]) || sd; scowl(g, e[0], e[1], d, .066 * H, .045 * H, C.body); }
    lines(g, [0, 1, 2].flatMap((i) => [-1, 1].map((sd) => [at(1.0 + i * .06, -1.02, .012 * sd), at(.98 + i * .06, -1.0, .06 * sd)])), .013 * H);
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
// 대형: 분대 10개를 볼링핀(1·2·3·4) 쐐기로. 한 분대 = 고릴라 대장 1 + 코뿔소 2 + 들개 6(양옆) + 닭 11(뒤) → 종류는 섞이고 줄은 맞음
const squad = (X, Y, lead) => {
  const at = (type, x, y, c) => { const u = put(type, X + x, Y + y, 1.5); if (c !== undefined) u.colorIdx = c; };
  at('ape', 0, 0); at('rhino', 92, -60); at('rhino', 92, 60);
  for (const sd of [-1, 1]) for (let i = 0; i < 3; i++) at('dog', 32 + i * 58, sd * 108, i);
  const back = lead ? [6, 5] : [4, 4]; back.forEach((n, c) => { for (let i = 0; i < n; i++) at('chicken', 178 + c * 27, (i - (n - 1) / 2) * 25, (i + c) % 2); });
  if (!lead) for (let i = 0; i < 3; i++) at('chicken', 62 + i * 34, 0, i % 2);
};
for (let c = 0; c < 4; c++) for (let q = 0; q <= c; q++) squad(c * 238, (q - c / 2) * 262, c === 0);
for (const u of w1.units) { u.gx = u.x; u.gz = u.y / K; for (let k = 0; k < 40; k++) pose(u, 1 / 60, Math.PI); }   // 첫 프레임부터 자세가 잡혀 있게

// ── 2부: 정면 훑기. [종류, 그림 크기 H, 배율, 발 높이(화면 y), 정면에서 남는 각도]
const w2 = W(), GAP = 1330;
// 겁먹은 솔져: 헬멧을 뒤로 젖혀 얼굴을 보이고, 커진 눈·처진 눈썹·떨리는 입
function scared(u) {
  const d0 = u.draw.bind(u);
  u.draw = (g, a) => {
    u.hasHelmet = false; d0(g, a); u.hasHelmet = true;
    const h = u.P.head, H = u.H, x = u.x + h.x, y = u.y + h.y + .03 * H, R = .118 * H, j = Math.sin(u.time * 47) * .003 * H;
    g.save(); g.lineCap = g.lineJoin = 'round'; g.fillStyle = u.def.colors.skin; g.strokeStyle = OUT; g.lineWidth = .02 * H; g.beginPath(); g.ellipse(x, y, R, R * 1.08, 0, 0, 7); g.fill(); g.stroke();
    FX.drawHelmet(g, x, y - .062 * H, H / 48, u.def.colors.helmet, u.view);
    for (const s of [-1, 1]) {
      const ex = x + s * .046 * H, ey = y + .012 * H;
      g.fillStyle = '#fff'; g.lineWidth = .009 * H; g.beginPath(); g.ellipse(ex, ey, .034 * H, .038 * H, 0, 0, 7); g.fill(); g.stroke();
      g.fillStyle = OUT; g.beginPath(); g.arc(ex + j * 2, ey + j, .011 * H, 0, 7); g.fill();
      g.lineWidth = .013 * H; g.beginPath(); g.moveTo(ex - s * .024 * H, ey - .055 * H); g.lineTo(ex + s * .034 * H, ey - .036 * H); g.stroke();
    }
    g.lineWidth = .011 * H; g.beginPath(); for (let i = 0; i <= 6; i++) g.lineTo(x + (i - 3) * .014 * H, y + .083 * H + (i % 2 ? 1 : -1) * .007 * H + j); g.stroke();
    g.restore();
  };
}
const me1 = mk(w1, 'soldier', -215, 0); me1.gx = -215; me1.gz = 0; me1.alpha = 0;   // 마지막 장면의 지원자
const HERO = [['ape', 0, 13.2, 1530, .04, 0], ['ape', 0, 13.2, 1530, .04, 0], ['rhino', 90, 7.4, 1450, .5, 0], ['rhino', 90, 7.4, 1450, .5, 1], ['dog', 80, 10.2, 1640, .03, 1], ['chicken', 75, 7.6, 1570, .04, 0], ['soldier', 0, 17.5, 1610, .02, 0]]
  .map(([type, H, z, fy, rest, ci], i) => { const u = mk(w2, type, 0, 0, H); if (type === 'dog' || type === 'chicken') u.colorIdx = ci; if (type === 'soldier') { u.legs.N.x = -4.5; u.legs.F.x = 4.5; scared(u); } u.hero = true; u.grit = i === 1; for (let k = 0; k < 40; k++) pose(u, 1 / 60, FRONT + rest); return { u, type, z, fy, rest, i }; });
HERO[0].u = w1.units.find((u) => u.type === 'ape'); HERO[0].u.hero = true;   // 맨 앞 고릴라 그대로 이어짐
// 홀로그램 전투 수치 (장난용): [이름, 마릿수, 위험도 별, [[항목, 글, 막대 0~1]…]]
const A = L('공격력', 'ATK'), D_ = L('방어력', 'DEF'), F = L('특성', 'TRAIT');
const CARD = [
  [L('고릴라', 'GORILLA'), 10, 5, [[A, L('바나나 뺏으면 ∞', '∞ if you take his banana'), 1], [D_, L('등근육이 다 함', 'It is all back muscle'), .85], [F, L('웃은 적 없음', 'Has never smiled'), .95]]],
  [L('고릴라', 'GORILLA'), 10, 5, [[A, L('냉장고 맨손 해체', 'Folds fridges by hand'), 1], [D_, L('털 두께도 실력', 'Hair counts as armor'), .8], [F, L('이 악물고 참는 중', 'Barely holding it in'), .99]]],
  [L('코뿔소', 'RHINO'), 20, 5, [[A, L('덤프트럭 1대분', '1 dump truck'), .97], [D_, L('피부가 이미 갑옷', 'Skin is already armor'), 1], [F, L('브레이크 없음', 'No brakes'), .9]]],
  [L('코뿔소', 'RHINO'), 20, 4, [[A, L('뿔 2개 (1+1 행사)', '2 horns (buy 1 get 1)'), .95], [D_, L('화살? 간지러움', 'Arrows? Tickles'), .98], [F, L('눈 나쁨. 일단 박음', 'Bad eyes. Rams anyway'), .88]]],
  [L('들개', 'WILD DOG'), 60, 3, [[A, L('물면 안 놔줌', 'Bites. Never lets go'), .7], [D_, L('배 만지면 항복', 'Belly rub = surrender'), .08], [F, L('짖는 게 전투력 반', '50% of power is barking'), .5]]],
  [L('닭', 'CHICKEN'), 110, 0, [[A, '1', .02], [D_, L('튀김옷 (예정)', 'Breadcrumbs (soon)'), .12], [F, L('왜 왔는지 모름', 'No idea why it is here'), 1]]],
  [L('지원자', 'RECRUIT'), 1, 0, [[A, L('총 있음. 쏠 줄 모름', 'Has gun. Cannot shoot'), .1], [D_, L('엄마가 챙겨준 내복', 'Thermals from mom'), .05], [F, L('집에 가고 싶음', 'Wants to go home'), 1]]],
];
function holo(o, d, t) {
  const k = (1 - ss((Math.abs(d) - .2) / .16)) * (o.i ? 1 : ss((t - T0) / .3)); if (k <= 0) return;
  const [name, n, star, rows] = CARD[o.i], good = o.type === 'soldier', W = 930, H = 452, cx = VW / 2 - d * GAP * .3, y0 = 120 + Math.sin(t * 2.2) * 6, t0 = t - TI(o.i);
  const flick = k < 1 ? (Math.sin(t * 90) > -.3 ? 1 : .45) : Math.sin(t * 37) * Math.sin(t * 5.3) > .93 ? .75 : 1;
  ctx.save(); ctx.globalAlpha = k * flick;
  const by = { ape: 1010, rhino: 1000, dog: 800, chicken: 720, soldier: 700 }[o.type], g = ctx.createLinearGradient(0, y0 + H, 0, by); g.addColorStop(0, 'rgba(40,200,255,.42)'); g.addColorStop(1, 'rgba(40,200,255,0)');   // 머리에서 쏘아 올린 빛
  ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(cx - W * .46, y0 + H); ctx.lineTo(cx + W * .46, y0 + H); ctx.lineTo(cx + 60, by); ctx.lineTo(cx - 60, by); ctx.fill();
  ctx.translate(cx, y0 + H / 2); ctx.scale(1, .05 + .95 * k); ctx.transform(1, -.018, 0, 1, 0, 0); ctx.translate(-W / 2, -H / 2);
  ctx.beginPath(); ctx.moveTo(34, 0); ctx.lineTo(W, 0); ctx.lineTo(W, H - 34); ctx.lineTo(W - 34, H); ctx.lineTo(0, H); ctx.lineTo(0, 34); ctx.closePath();
  ctx.fillStyle = 'rgba(6,34,56,.84)'; ctx.fill(); ctx.save(); ctx.clip();
  ctx.fillStyle = 'rgba(90,220,255,.07)'; for (let y = (t * 40) % 10 - 10; y < H; y += 10) ctx.fillRect(0, y, W, 4);
  ctx.fillStyle = 'rgba(120,230,255,.13)'; ctx.fillRect(0, ((t * 260) % (H + 200)) - 100, W, 60); ctx.restore();
  ctx.shadowColor = '#2fd3ff'; ctx.shadowBlur = 26; ctx.strokeStyle = '#6fe6ff'; ctx.lineWidth = 5; ctx.stroke(); ctx.shadowBlur = 0;
  const tx = (q, x, y, sz, c, al = 'left') => { ctx.font = `${sz}px P`; ctx.textAlign = al; if (k < 1 || flick < 1) { ctx.fillStyle = 'rgba(255,60,120,.6)'; ctx.fillText(q, x - 5, y); } ctx.fillStyle = c; ctx.fillText(q, x, y); return ctx.measureText(q).width; };
  const w = tx(name, 42, 96, EN ? 64 : 76, '#fff'); tx(good ? '1 / 100' : `×${n}`, 42 + w + 22, 96, 60, '#ffd83d');
  tx(L('위험도', 'DANGER'), W - 42 - 5 * 46 - 14, 86, 36, '#8beaff', 'right');
  for (let i = 0; i < 5; i++) { const X = W - 42 - (4 - i) * 46 - 20; ctx.beginPath(); for (let j = 0; j < 10; j++) { const a = -Math.PI / 2 + j * Math.PI / 5, R = j % 2 ? 9 : 21; ctx.lineTo(X + Math.cos(a) * R, 74 + Math.sin(a) * R); } ctx.closePath(); if (i < star) { ctx.fillStyle = '#ff5a4d'; ctx.fill(); } else { ctx.strokeStyle = 'rgba(139,234,255,.6)'; ctx.lineWidth = 3; ctx.stroke(); } }
  ctx.fillStyle = 'rgba(111,230,255,.6)'; ctx.fillRect(42, 122, W - 84, 3);
  rows.forEach(([a, b, v], i) => {
    const y = 186 + i * 98, f = ss((t0 + (o.i ? .75 : -.25) - i * .16) / .4), jit = f >= 1 && v >= .99 ? Math.sin(t * 60) * 5 : 0;
    tx(a, 42, y, 46, '#8beaff'); tx(b, 218, y, EN ? 46 : 52, '#fff');
    ctx.fillStyle = 'rgba(139,234,255,.2)'; ctx.fillRect(42, y + 20, W - 84, 14); ctx.fillStyle = v >= .8 ? '#ff5a4d' : v >= .4 ? '#ffd83d' : '#5fe39a'; ctx.fillRect(42, y + 20, (W - 84) * v * f + jit * (v < 1 ? 1 : 0), 14);
  });
  ctx.restore();
}
const N = HERO.length, PER = 2.85, T0 = 3.8, HOLD = 1.9, LEAD = 1.4, TI = (i) => T0 + (i ? LEAD + i * PER : 0), E3 = TI(N - 1) + HOLD, STOMP = E3 + 3.0, END = E3 + 4.0;   // LEAD: 첫 고릴라 앞에서 잠깐 멈춤, E3: 마지막 대치 장면, STOMP: 다 같이 쿵
// 한 마리 앞에서 느려졌다가 다음으로: 속도는 0이 되지 않음
const pos = (t) => { const s = cl((t - T0 - LEAD) / PER, 0, N - 1); return s - 0.8 * Math.sin(2 * Math.PI * s) / (2 * Math.PI); };

// 뒷줄: 같은 종류가 흐릿하게 늘어섬 (카메라보다 천천히 움직여 깊이감)
const PAR = 0.45, SW = Math.ceil((N - 1) * GAP * PAR + VW + 400), strip = (() => {
  const c = document.createElement('canvas'); c.width = SW; c.height = 900; const g = c.getContext('2d'), w = W();
  g.filter = 'blur(7px)'; const tmp = document.createElement('canvas'); tmp.width = SW; tmp.height = 900; const h = tmp.getContext('2d');
  h.lineCap = h.lineJoin = 'round';
  for (const lay of [0, 1]) HERO.forEach((o) => {
    const cx = SW - 200 - VW / 2 - o.i * GAP * PAR, Z = { chicken: [34, 4], dog: [46, 5.2], rhino: [57, 4], ape: [0, 5] };   // 뒷줄도 종류를 섞음
    for (let j = 0; j < 4; j++) { const type = ['rhino', 'dog', 'ape', 'chicken', 'dog'][(j * 2 + lay * 3 + o.i * 3) % 5], k = Z[type], u = mk(w, type, 0, 0, k[0]); if (type === 'dog' || type === 'chicken') u.colorIdx = (j + lay + o.i) % 2; pose(u, 1 / 60, FRONT + (type === 'rhino' ? .5 : .12)); const s = k[1] * (lay ? 1 : .72); h.setTransform(s, 0, 0, s, cx + (j - 1.5 + (lay ? 0 : .5)) * GAP * PAR / 4, lay ? 800 : 640); u.draw(h, 0); }
  });
  g.drawImage(tmp, 0, 0); return c;
})();

function acts(o, t) {   // 가운데 온 순간 기준 동작
  const u = o.u, k = t - TI(o.i);
  if (o.type === 'chicken') u.idleAct = k > .2 && k < 1.2 ? { kind: 'look', t: k - .2, dur: 1 } : null;
  if (o.type === 'dog') { const b = [-.1, .2, .5]; const on = b.some((s) => k > s && k < s + .16); if (on && !u.on) u.sBob.impulse(-90); u.on = on; u.state = 'windup'; u.stateTime = on ? .2 : .06; }
  if (o.type === 'rhino') { u.snarl = ss((k + .3) / .3) * (1 - ss((k - .55) / .3)); const paw = o.i === 3 && k > -.6; if (paw && u.state !== 'aim') { u.state = 'aim'; u.stateTime = 0; } u.puff = Math.max(0, (k + (o.i === 2 ? .25 : -.05)) / .8); }
  if (o.type === 'ape') { const r = o.i === 0 ? ss((k - .15) / .2) * (1 - ss((k - .75) / .25)) : 0; u.snarl = r; u.puff = o.i === 1 ? Math.max(0, (k + .15) / .9) : 0; u.lookTarget = 0; if (r > .1) u.sBodyY.y += Math.sin(T * 70) * .35; }
  if (o.type === 'soldier') { u.legs.N.x = -4.5 + Math.sin(T * 41) * .9; u.legs.F.x = 4.5 + Math.sin(T * 41 + 2) * .9; }
}
let T = 0;
function to(t) {
  const dt = 1 / 60;
  while (T < t - 1e-6) {
    T += dt;
    if (T > E3 - .05) {   // 마지막 대치: 처음 화면과 같은 옆모습
      for (const u of w1.units) { u.x = u.gx; u.y = u.gz * K; if (u === me1) { u.alpha = 1; u.legs.N.x = u.x + 3 + Math.sin(T * 41) * 1.2; u.legs.F.x = u.x - 4 + Math.sin(T * 41 + 2) * 1.2; } pose(u, dt, u === me1 ? 0 : Math.PI); }
      continue;
    }
    if (T < T0 + .3) {   // 동물은 제자리. 카메라가 옆 → 정면으로 도는 만큼 대형 전체와 각자의 보이는 방향이 똑같이 돎
      const f = orbit(T), c = Math.cos(f), n = Math.sin(f);
      for (const u of w1.units) { u.x = u.gx * c - u.gz * n; u.y = (u.gx * n + u.gz * c) * K; if (u !== HERO[0].u || T < T0) pose(u, dt, Math.PI + f + .04 * (f / -FRONT)); }
    }
    const p = pos(T);
    for (const o of HERO) { const d = o.i - p; if (Math.abs(d) > 1.3) continue; acts(o, T); if (o.i || T >= T0) pose(o.u, dt, FRONT + o.rest); }
  }
}
const IMPACT = [[T0 - .12, 16], ...[-.1, .2, .5].map((k) => [TI(4) + k, 7]), [TI(1) + 0, 6], [TI(3) + .1, 5], [STOMP, 30]];
const shake = (t) => { let x = 0, y = 0; for (const [a, p] of IMPACT) { const k = t - a; if (k >= 0 && k < .45) { const e = p * (1 - k / .45) ** 2; x += Math.sin(k * 95) * e; y += Math.cos(k * 113) * e; } } return [x, y]; };
const orbit = (t) => -FRONT * ss((t - 1.3) / 1.7);
function grid0(z, f0) {
  ctx.strokeStyle = '#e3dccb'; ctx.lineWidth = 1.6 / Math.sqrt(z); ctx.beginPath();
  { const f = f0, c = Math.cos(f), n = Math.sin(f), P = (X, Z) => [X * c - Z * n, (X * n + Z * c) * K], R = 4000;   // 바닥 격자도 같이 돎
    for (let a = -R; a <= R; a += 80) ctx.moveTo(...P(a, -R)), ctx.lineTo(...P(a, R)); for (let a = -28 * 80 / K; a <= R; a += 80 / K) ctx.moveTo(...P(-R, a)), ctx.lineTo(...P(R, a)); ctx.stroke(); }
}
const Z0 = .97, CX = 402, CY = -100;
// 3부: 지원자 1명 vs 동물 부대. 끝에서 처음 화면과 똑같아져 자연스럽게 반복
function part3(t) {
  const k = t - E3, back = ss((k - 3.45) / .5), out = ss((k - .75) / 1.25), za = 2.5 * Math.pow(.74 / 2.5, out), w = (1 / za - 1 / 2.5) / (1 / .74 - 1 / 2.5), z = lerp(za, Z0, back), x = lerp(lerp(-90, 322, w), CX, back), y = lerp(lerp(-45, -70, w), CY, back);   // 둘의 눈싸움에서 시작 → 뒤로 빠지며 200마리 공개
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, VW, VH);
  ctx.setTransform(z, 0, 0, z, VW / 2 - x * z, VH / 2 - y * z); grid0(z, 0);
  const s = t - STOMP, hop = s > -.24 && s < 0 ? Math.sin(Math.PI * (s + .24) / .24) * 26 : 0, jump = s > .05 && s < .5 ? Math.sin(Math.PI * (s - .05) / .45) * 46 : 0;
  me1.alpha = 1 - cl((k - 3.5) / .3);
  const sv = w1.units.map((u) => u.y); w1.units.sort((a, b) => a.y - b.y);
  for (const u of w1.units) u.drawShadow(ctx, 0);
  if (s >= 0 && s < .6) for (const u of w1.units) if (u.type === 'ape' || u.type === 'rhino') for (let i = 0; i < 6; i++) { const q = s / .6, a = i * 1.05 + u.id, d = (18 + 40 * Math.sqrt(q)) * (u.type === 'rhino' ? 1.4 : 1); ctx.globalAlpha = .75 * (1 - q); ctx.fillStyle = '#cdbfa8'; ctx.beginPath(); ctx.arc(u.x + Math.cos(a) * d, u.y + Math.sin(a) * d * .35 - 8 * q, 5 + 11 * q, 0, 7); ctx.fill(); } ctx.globalAlpha = 1;
  for (const u of w1.units) { ctx.save(); ctx.translate(0, -(u === me1 ? jump : hop)); if (u === me1) { ctx.translate(u.x, u.y); ctx.scale(1.7, 1.7); ctx.translate(-u.x, -u.y); } u.draw(ctx, 0); ctx.restore(); }
  if (s < 0) { const a = cl((k - .2) / .2), b = Math.sin(t * 7) * 5, X = me1.x + 12, Y = me1.y - 135 + b; ctx.save(); ctx.globalAlpha = a; ctx.font = '58px P'; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 8; ctx.strokeStyle = OUT; ctx.strokeText(L('지원자', 'YOU?'), X, Y); ctx.fillStyle = '#6fe6ff'; ctx.fillText(L('지원자', 'YOU?'), X, Y); ctx.beginPath(); ctx.moveTo(X - 16, Y + 14); ctx.lineTo(X + 16, Y + 14); ctx.lineTo(X, Y + 36); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore(); }
  if (s > .05 && s < .55) { ctx.save(); ctx.translate(me1.x, me1.y - 125 - jump); ctx.font = '70px P'; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 10; ctx.strokeStyle = OUT; ctx.strokeText('!', 0, 0); ctx.fillStyle = '#ff5a4d'; ctx.fillText('!', 0, 0); ctx.restore(); }
}
function part1(t) {
  const o = ss((t - 1.3) / 1.7), k = ss((t - 2.35) / 1.35), z0 = Z0 * (1 + .035 * Math.min(1, t / 1.3)), z = z0 * Math.pow(13.2 / z0, k), q = Math.pow(z0 / z, .9), q1 = Math.pow(z0 / 13.2, .9), e = (q - q1) / (1 - q1), x = lerp(CX, 0, o) * e, y = lerp(-(1530 - 960) / 13.2, lerp(CY, -190, o), e);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, VW, VH);
  ctx.setTransform(z, 0, 0, z, VW / 2 - x * z, VH / 2 - y * z);
  grid0(z, orbit(t));
  w1.render(ctx, 0, false);
}
function part2(t) {
  const p = pos(t), last = ss((t - TI(N - 1)) / HOLD), push = 1 + .1 * last;
  ctx.setTransform(push, 0, 0, push, VW / 2 * (1 - push), 900 * (1 - push));
  ctx.fillStyle = '#f4f0e6'; ctx.fillRect(-100, -100, VW + 200, VH + 200);
  ctx.strokeStyle = '#e3dccb'; ctx.lineWidth = 6; ctx.beginPath(); const G = 960, gx = ((VW / 2 + p * GAP) % G + G) % G;
  for (let a = gx - G; a < VW + G; a += G) { ctx.moveTo(a, -100); ctx.lineTo(a, VH + 100); } for (let b = 370 - 580; b < VH + 100; b += 580) { ctx.moveTo(-100, b); ctx.lineTo(VW + 100, b); } ctx.stroke();
  ctx.globalAlpha = .34 * ss((t - 3.7) / .5); ctx.drawImage(strip, SW - VW - 200 - p * GAP * PAR, 0, VW, 900, 0, 430, VW, 900); ctx.globalAlpha = 1;
  const base = ctx.getTransform();
  for (const o of HERO) {
    const d = o.i - p; if (Math.abs(d) > 1.35) continue;
    ctx.setTransform(base); ctx.translate(VW / 2 - d * GAP + (o.type === 'rhino' ? 120 : 0), o.fy); ctx.scale(o.z, o.z); ctx.lineCap = ctx.lineJoin = 'round';
    ctx.save(); ctx.scale(1, 1); o.u.drawShadow(ctx, 0); ctx.restore(); o.u.draw(ctx, 0);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const cd = 5 - p, qk = cl((t - TI(5) - .1) / .25) * (Math.abs(cd) < .8 ? 1 : 0);
  if (qk > 0) { const b = qk < 1 ? 1 + 2.7 * (qk - 1) ** 3 + 1.7 * (qk - 1) ** 2 : 1; ctx.save(); ctx.translate(VW / 2 + 300 - cd * GAP, 800 + Math.sin(t * 4) * 12); ctx.rotate(.16 + Math.sin(t * 3) * .05); ctx.scale(b, b); ctx.font = '250px P'; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 22; ctx.strokeStyle = OUT; ctx.strokeText('?', 0, 0); ctx.fillStyle = '#ffd83d'; ctx.fillText('?', 0, 0); ctx.restore(); }
  const sd = N - 1 - p; if (Math.abs(sd) < .8) for (let i = 0; i < 4; i++) {   // 식은땀
    const k = ((t * 1.1 + i * .27) % 1), X = VW / 2 - sd * GAP + (i % 2 ? 1 : -1) * (150 + k * 90 + (i > 1 ? 30 : 0)), Y = 800 - 90 * Math.sin(k * 2.2) + k * k * 160, r = 17;
    ctx.globalAlpha = 1 - k * k; ctx.beginPath(); ctx.moveTo(X, Y - r * 1.7); ctx.quadraticCurveTo(X + r * 1.3, Y, X, Y + r); ctx.quadraticCurveTo(X - r * 1.3, Y, X, Y - r * 1.7); ctx.fillStyle = '#7fd4f5'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 5; ctx.stroke(); ctx.globalAlpha = 1;
  }
  for (const o of HERO) holo(o, o.i - p, t);
}
function label(s, y, size, a = 1, col = '#fff') { ctx.save(); ctx.globalAlpha = a; ctx.font = `${size}px P`; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 10; ctx.strokeStyle = OUT; ctx.strokeText(s, VW / 2, y); ctx.fillStyle = col; ctx.fillText(s, VW / 2, y); ctx.restore(); }
function pill(q, y, a) {   // 홀로그램 한 줄 안내
  if (a <= 0) return; ctx.save(); ctx.globalAlpha = a; ctx.font = '58px P'; ctx.textAlign = 'center'; const w = ctx.measureText(q).width + 100;
  ctx.fillStyle = 'rgba(6,34,56,.86)'; ctx.fillRect(VW / 2 - w / 2, y - 72, w, 106); ctx.shadowColor = '#2fd3ff'; ctx.shadowBlur = 22; ctx.strokeStyle = '#6fe6ff'; ctx.lineWidth = 5; ctx.strokeRect(VW / 2 - w / 2, y - 72, w, 106); ctx.shadowBlur = 0; ctx.fillStyle = '#dff8ff'; ctx.fillText(q, VW / 2, y); ctx.restore();
}
const pop = (k) => { k = cl(k); return k <= 0 ? 0 : 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2; };
function big(q, y, size, k, a, col) { if (k <= 0 || a <= 0) return; const b = pop(k); ctx.save(); ctx.translate(VW / 2 * (1 - b), y * (1 - b)); ctx.scale(b, b); ctx.globalAlpha = a; ctx.font = `${size}px P`; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 12; ctx.strokeStyle = OUT; ctx.strokeText(q, VW / 2, y); ctx.fillStyle = col; ctx.fillText(q, VW / 2, y); ctx.restore(); }
const title = (a) => { label(L('동물 부대를 이길 사람', 'WANTED: 100 HUMANS'), 250, EN ? 92 : 104, a); label(L('100명 모집합니다', 'to beat this animal army'), 375, EN ? 82 : 104, a, '#ffd83d'); };
const tmp2 = document.createElement('canvas'); tmp2.width = VW; tmp2.height = VH; const g2 = tmp2.getContext('2d');
function render(t, q = .92) {
  to(t); const cut = 3.7, x = cl((t - cut) / .15);
  if (t < cut) part1(t);
  else if (t < E3) { part2(t); if (x < 1) { g2.globalAlpha = 1; g2.drawImage(cv, 0, 0); part1(t); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = ss(x); ctx.drawImage(tmp2, 0, 0); ctx.globalAlpha = 1; } }
  else part3(t);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const [sx, sy] = shake(t); if (sx || sy) { g2.drawImage(cv, 0, 0); ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, VW, VH); ctx.drawImage(tmp2, sx - 20, sy - 36, VW + 40, VH + 72); }
  if (t < 1.6) title(1 - cl((t - 1.4) / .2));
  pill(L('상대 전력 분석 중', 'Scanning the enemy') + '.'.repeat(1 + Math.floor(t * 4) % 3), 300, cl((t - 1.65) / .2) * (1 - cl((t - 3.5) / .15)));
  if (t >= E3) { const k = t - E3, a = 1 - cl((k - 3.5) / .2); big(L('남은 자리 99명', '99 SPOTS LEFT'), 262, EN ? 116 : 132, (k - .1) / .25, a, '#ffd83d'); big(L('댓글에 무기 적으면 입대 완료', 'Comment your weapon to enlist'), 392, EN ? 64 : 74, (k - .75) / .25, a, '#fff'); if (k > 3.75) title(cl((k - 3.75) / .2)); }
  return cv.toDataURL('image/jpeg', q);
}
const cue = { T0, TI: HERO.map((o) => TI(o.i)), PER, E3, STOMP, END };
window.R = { ready: true, render, END, cue };
