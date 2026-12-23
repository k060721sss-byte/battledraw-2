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
const SCRIPT = (await import('./recruit.json')).default.lines, V = Object.fromEntries(SCRIPT.map((o) => [o.id, o]));
const { K } = await import('../../src/anim/View.js');
const cv = document.getElementById('c'); let ctx = cv.getContext('2d'); const VW = 1080, VH = 1920, OUT = '#1c1c1f', FRONT = Math.PI / 2;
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
const HERO = [['ape', 0, 13.2, 1530, .04, 0], ['rhino', 90, 7.4, 1450, .5, 0], ['dog', 80, 10.2, 1640, .03, 1], ['chicken', 75, 7.6, 1570, .04, 0], ['soldier', 0, 15.5, 1610, .02, 0]]
  .map(([type, H, z, fy, rest, ci], i) => { const u = mk(w2, type, 0, 0, H); if (type === 'dog' || type === 'chicken') u.colorIdx = ci; if (type === 'soldier') { u.legs.N.x = -4.5; u.legs.F.x = 4.5; scared(u); } u.hero = true;  for (let k = 0; k < 40; k++) pose(u, 1 / 60, FRONT + rest); return { u, type, z, fy, rest, i }; });
HERO[0].u = w1.units.find((u) => u.type === 'ape'); HERO[0].u.hero = true;   // 맨 앞 고릴라 그대로 이어짐
// 홀로그램 전투 수치 (장난용): [이름, 마릿수, 위험도 별, [[항목, 글, 막대 0~1]…]]
const A = L('공격력', 'ATK'), D_ = L('방어력', 'DEF'), F = L('특성', 'TRAIT');
const CARD = [
  [L('고릴라', 'GORILLA'), 10, 5, [[A, L('바나나 뺏으면 ∞', '∞ if you take his banana'), 1], [D_, L('등근육이 다 함', 'It is all back muscle'), .85], [F, L('웃은 적 없음', 'Has never smiled'), .95]]],
  [L('코뿔소', 'RHINO'), 20, 5, [[A, L('덤프트럭 1대분', '1 dump truck'), .97], [D_, L('피부가 이미 갑옷', 'Skin is already armor'), 1], [F, L('브레이크 없음', 'No brakes'), .9]]],
  [L('들개', 'WILD DOG'), 60, 3, [[A, L('물면 안 놔줌', 'Bites. Never lets go'), .7], [D_, L('배 만지면 항복', 'Belly rub = surrender'), .08], [F, L('짖는 게 전투력 반', '50% of power is barking'), .5]]],
  [L('닭', 'CHICKEN'), 110, 0, [[A, '1', .02], [D_, L('튀김옷 (예정)', 'Breadcrumbs (soon)'), .12], [F, L('왜 왔는지 모름', 'No idea why it is here'), 1]]],
];
function holo(o, k, t) {
  const d = 0; if (k <= 0) return;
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
// ── 시간표: 대사 길이(recruit.json)에서 자동 계산. B[i] = i번째 동물 시작, VO = 대사 시작 시각
const N = 4, T0 = Math.max(3.8, .15 + V.hook.d + .1 + V.scan.d), PAD = .35, OUT_T = .55, names = ['ape', 'rhino', 'dog', 'chicken'], B = [T0], VO = { hook: .15, scan: T0 - .05 - V.scan.d };
names.forEach((n, i) => { VO[n] = B[i] + (i ? .3 : .15); B.push(VO[n] + V[n].d + (n === 'chicken' ? .45 : PAD) + (i < 3 ? OUT_T * .6 : 0)); });
const SH = B[4], SHUT = .24; VO.need = SH + SHUT + .12; const S1 = VO.need + V.need.d + .25;   // SH: 셔터 닫힘, S1: 셔터 열리며 모집 장면
VO.one = S1 + .4; const STAMP = VO.one + (V.one.at?.[2] ?? V.one.d * .74) - .08, G1 = VO.one + V.one.d + .35; VO.cta = G1 + .25;   // STAMP: 합격 도장, G1: 빈자리 99칸
const LOOP = VO.cta + V.cta.d + .55, END = LOOP + .4, TI = (i) => B[i] + (i ? .3 : 0);
const cap = (id) => { const o = V[id], w = o.caps.map((c) => c.replace(/[^가-힣]/g, '').length + 2.2), W = w.reduce((a, b) => a + b, 0); let a = VO[id]; if (o.at?.length === o.caps.length) return o.caps.map((c, i) => [VO[id] + o.at[i], VO[id] + (o.at[i + 1] ?? o.d + .15), c]); return o.caps.map((c, i) => { const d = o.d * w[i] / W, q = [a, a + d, c]; a += d; return q; }); };
const CAPS = Object.keys(V).flatMap(cap); for (let i = 0; i < CAPS.length - 1; i++) if (CAPS[i + 1][0] - CAPS[i][1] < .2) CAPS[i][1] = CAPS[i + 1][0];
const back = (k, s = 1.7) => { k = cl(k) - 1; return k * k * ((s + 1) * k + s) + 1; };

// 뒷줄: 같은 종류가 흐릿하게 늘어섬 (카메라보다 천천히 움직여 깊이감)
const PAR = 0.45, SW = Math.ceil((N - 1) * GAP * PAR + VW + 400), strip = (() => {
  const c = document.createElement('canvas'); c.width = SW; c.height = 900; const g = c.getContext('2d'), w = W();
  g.filter = 'blur(7px)'; const tmp = document.createElement('canvas'); tmp.width = SW; tmp.height = 900; const h = tmp.getContext('2d');
  h.lineCap = h.lineJoin = 'round';
  for (const lay of [0, 1]) HERO.slice(0, 4).forEach((o) => {
    const cx = SW - 200 - VW / 2 - o.i * GAP * PAR, Z = { chicken: [34, 4], dog: [46, 5.2], rhino: [57, 4], ape: [0, 5] };   // 뒷줄도 종류를 섞음
    for (let j = 0; j < 4; j++) { const type = ['rhino', 'dog', 'ape', 'chicken', 'dog'][(j * 2 + lay * 3 + o.i * 3) % 5], k = Z[type], u = mk(w, type, 0, 0, k[0]); if (type === 'dog' || type === 'chicken') u.colorIdx = (j + lay + o.i) % 2; pose(u, 1 / 60, FRONT + (type === 'rhino' ? .5 : .12)); const s = k[1] * (lay ? 1 : .72); h.setTransform(s, 0, 0, s, cx + (j - 1.5 + (lay ? 0 : .5)) * GAP * PAR / 4, lay ? 800 : 640); u.draw(h, 0); }
  });
  g.drawImage(tmp, 0, 0); return c;
})();

function acts(o, t) {   // 가운데 온 순간 기준 동작
  const u = o.u, k = t - TI(o.i);
  const left = B[o.i + 1] - t;   // 다음 동물로 넘어가기까지 남은 시간
  if (o.type === 'chicken') u.idleAct = k > .9 && k < 2.1 ? { kind: 'look', t: k - .9, dur: 1.2 } : null;
  if (o.type === 'dog') { const b = [-.1, .2, .5]; const on = b.some((s) => k > s && k < s + .16) || (left > .28 && left < .5); if (on && !u.on) u.sBob.impulse(-90); u.on = on; u.state = 'windup'; u.stateTime = on ? .2 : .06; }
  if (o.type === 'rhino') { u.snarl = 0; if (k > .8 && u.state !== 'aim') { u.state = 'aim'; u.stateTime = 0; } u.puff = Math.max(0, (k + .1) / .8 % 1.5); }
  if (o.type === 'ape') { const q = ss((k - .5) / .2) * (1 - ss((k - 1.3) / .25)) + ss((.7 - left) / .25); u.snarl = Math.min(1, q); u.puff = Math.max(0, (k - 1.9) / .9); u.lookTarget = 0; if (q > .1) u.sBodyY.y += Math.sin(T * 70) * .35; }
  if (o.type === 'soldier') { u.legs.N.x = -4.5 + Math.sin(T * 41) * .9; u.legs.F.x = 4.5 + Math.sin(T * 41 + 2) * .9; }
}
let T = 0;
function to(t) {
  const dt = 1 / 60;
  while (T < t - 1e-6) {
    T += dt;
    if (T > S1) {   // 마지막 대치: 처음 화면과 같은 옆모습
      for (const u of w1.units) { u.x = u.gx; u.y = u.gz * K; pose(u, dt, Math.PI); }
      const o = HERO[4]; acts(o, T); pose(o.u, dt, FRONT + o.rest); continue;
    }
    if (T < T0 + .3) {   // 동물은 제자리. 카메라가 옆 → 정면으로 도는 만큼 대형 전체와 각자의 보이는 방향이 똑같이 돎
      const f = orbit(T), c = Math.cos(f), n = Math.sin(f);
      for (const u of w1.units) { u.x = u.gx * c - u.gz * n; u.y = (u.gx * n + u.gz * c) * K; if (u !== HERO[0].u || T < T0) pose(u, dt, Math.PI + f + .04 * (f / -FRONT)); }
    }
    HERO.forEach((o, i) => { if (i < 4 && T > B[i] - .7 && T < B[i + 1] + .7) { acts(o, T); if (i || T >= T0) pose(o.u, dt, FRONT + o.rest); } });
  }
}
const IMPACT = [[T0 - .12, 16], ...[-.1, .2, .5].map((k) => [TI(2) + k, 7]), [B[1] - .42, 30], [B[2] - .02, 26], [B[3] - .45, 12], [B[3] + .3, 22], [SH + SHUT, 34], [S1 + .02, 8], [STAMP + .1, 24], [G1 + .3, 8]];
const shake = (t) => { let x = 0, y = 0; for (const [a, p] of IMPACT) { const k = t - a; if (k >= 0 && k < .45) { const e = p * (1 - k / .45) ** 2; x += Math.sin(k * 95) * e; y += Math.cos(k * 113) * e; } } return [x, y]; };
const orbit = (t) => -FRONT * ss((t - 1.3) / 1.7);
function grid0(z, f0) {
  ctx.strokeStyle = '#e3dccb'; ctx.lineWidth = 1.6 / Math.sqrt(z); ctx.beginPath();
  { const f = f0, c = Math.cos(f), n = Math.sin(f), P = (X, Z) => [X * c - Z * n, (X * n + Z * c) * K], R = 4000;   // 바닥 격자도 같이 돎
    for (let a = -R; a <= R; a += 80) ctx.moveTo(...P(a, -R)), ctx.lineTo(...P(a, R)); for (let a = -28 * 80 / K; a <= R; a += 80 / K) ctx.moveTo(...P(-R, a)), ctx.lineTo(...P(R, a)); ctx.stroke(); }
}
const Z0 = .97, CX = 402, CY = -100;
// ── 셔터: 동물 소개를 확실히 끝내는 막
function shutter(t) {
  const c = cl((t - SH) / SHUT), o = cl((t - S1) / .35), w = o > 0 ? 1 - o * o * (3 - 2 * o) : c * c * c; if (w <= 0) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const s of [-1, 1]) {
    ctx.save(); ctx.translate(0, s < 0 ? (w - 1) * VH / 2 : VH / 2 + (1 - w) * VH / 2); ctx.beginPath(); ctx.rect(0, 0, VW, VH / 2); ctx.clip();
    ctx.fillStyle = '#23262b'; ctx.fillRect(0, 0, VW, VH / 2); ctx.fillStyle = '#2c3037'; for (let y = 20; y < VH / 2; y += 96) ctx.fillRect(0, y, VW, 52);
    const y = s < 0 ? VH / 2 - 300 : 170, h = 100; ctx.save(); ctx.beginPath(); ctx.rect(0, y + (s < 0 ? -40 : 0) + 20, VW, h); ctx.clip(); ctx.fillStyle = '#ffd83d'; ctx.fillRect(0, y - 40, VW, h + 80); ctx.fillStyle = '#23262b'; for (let x = -300; x < VW + 200; x += 130) { ctx.beginPath(); ctx.moveTo(x, y + 140); ctx.lineTo(x + 65, y + 140); ctx.lineTo(x + 225, y - 40); ctx.lineTo(x + 160, y - 40); ctx.fill(); } ctx.restore();
    ctx.fillStyle = '#14161a'; ctx.fillRect(0, s < 0 ? VH / 2 - 7 : 0, VW, 7); ctx.restore();
  }
  if (o <= 0 && c >= 1) { const k = (t - VO.need) / .22; if (k > 0) { const z = 1 + 1.3 * (1 - cl(k)) ** 3; ctx.save(); ctx.globalAlpha = cl(k * 2); ctx.translate(VW / 2, VH / 2 + 78); ctx.scale(z, z); ctx.rotate(-.03); ctx.font = '232px P'; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 26; ctx.strokeStyle = '#14161a'; const q = L('사람 구함', 'HELP!'); ctx.strokeText(q, 0, 0); ctx.fillStyle = '#fff'; ctx.fillText(q, 0, 0); ctx.restore(); } }
}
// ── 3부: 모집. 지원서 + 합격 도장 → 빈자리 99칸
const CW = 94, CH_ = 104, GX = (VW - CW * 10) / 2 + CW / 2, GY = 585, ME = [4, 4], cell = (c, q) => [GX + c * CW, GY + q * CH_];
const slot = (() => {   // 빈자리: 솔져 그림자
  const f = (sil) => { const c = document.createElement('canvas'); c.width = 200; c.height = 240; const g = c.getContext('2d'), u = mk(W(), 'soldier', 0, 0, 0); u.legs.N.x = -4.5; u.legs.F.x = 4.5; for (let k = 0; k < 40; k++) pose(u, 1 / 60, FRONT + .02); g.translate(100, 215); g.scale(3.4, 3.4); g.lineCap = g.lineJoin = 'round'; u.draw(g, 0); if (sil) { g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = '#d9d1bf'; g.fillRect(0, 0, 200, 240); } return c; };
  return [f(true), f(false)];
})();
const JOIN = [[1, 1, L('프라이팬', 'frying pan')], [7, 2, L('효자손', 'back scratcher')], [2, 6, L('엄마 잔소리', "mom's nagging")]].map((a, i) => [...a, VO.cta + V.cta.d * (.5 + i * .17)]);   // 댓글 예시 → 그 자리에 바로 합류
function recruit(t) {
  paper(); ctx.strokeStyle = '#e3dccb'; ctx.lineWidth = 6; ctx.beginPath(); for (let a = 60; a < VW; a += 480) { ctx.moveTo(a, 0); ctx.lineTo(a, VH); } for (let b = 370; b < VH; b += 580) { ctx.moveTo(0, b); ctx.lineTo(VW, b); } ctx.stroke();
  const o = HERO[4], g = cl((t - G1) / .45), e = back(g, .7), zb = o.z * (1 + .05 * cl((t - S1) / 4)), [mx, my] = cell(...ME), z1 = 1.9, z = zb * Math.pow(z1 / zb, e), w = (zb - z) / (zb - z1);
  if (g > 0) {
    for (let q = 0; q < 10; q++) for (let c = 0; c < 10; c++) { if (c === ME[0] && q === ME[1]) continue; const d = Math.hypot(c - ME[0], q - ME[1]), k = back((t - G1 - .08 - d * .05) / .22); if (k <= 0) continue; const [x, y] = cell(c, q), j = JOIN.find((a) => a[0] === c && a[1] === q), on = j && t > j[3], kk = on ? back((t - j[3]) / .22, 3) : k, S_ = kk; if (on) { const q2 = .52 * S_; ctx.drawImage(slot[1], x - 100 * q2, y - 215 * q2, 200 * q2, 240 * q2); } else { ctx.save(); ctx.translate(x, y); ctx.scale(S_, S_); ctx.fillStyle = '#ddd5c4'; ctx.strokeStyle = '#b9ae98'; ctx.lineWidth = 3.5; ctx.setLineDash([8, 6]); ctx.beginPath(); ctx.arc(0, -64, 15, 0, 7); ctx.fill(); ctx.stroke(); ctx.beginPath(); ctx.roundRect(-25, -44, 50, 44, [20, 20, 5, 5]); ctx.fill(); ctx.stroke(); ctx.restore(); } }
  }
  ctx.save(); ctx.translate(lerp(VW / 2, mx, w), lerp(o.fy, my, w)); ctx.scale(z, z); ctx.lineCap = ctx.lineJoin = 'round'; o.u.drawShadow(ctx, 0); o.u.draw(ctx, 0); ctx.restore();
  if (g <= 0) for (let i = 0; i < 4; i++) { const k = (t * 1.1 + i * .27) % 1, X = VW / 2 + (i % 2 ? 1 : -1) * (150 + k * 90 + (i > 1 ? 30 : 0)), Y = 880 - 90 * Math.sin(k * 2.2) + k * k * 160, r = 17; ctx.globalAlpha = 1 - k * k; ctx.beginPath(); ctx.moveTo(X, Y - r * 1.7); ctx.quadraticCurveTo(X + r * 1.3, Y, X, Y + r); ctx.quadraticCurveTo(X - r * 1.3, Y, X, Y - r * 1.7); ctx.fillStyle = '#7fd4f5'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 5; ctx.stroke(); ctx.globalAlpha = 1; }
  // 지원서
  const inn = back((t - S1 - .25) / .35, 1.1), out = cl((t - G1) / .22), py = lerp(-620, 130, inn) - out * out * 800;
  if (out < 1 && inn > 0) {
    ctx.save(); ctx.translate(VW / 2, py + 255); ctx.rotate(-.025); ctx.translate(-430, -255); ctx.fillStyle = 'rgba(0,0,0,.14)'; ctx.fillRect(12, 16, 860, 510); ctx.fillStyle = '#fffdf6'; ctx.fillRect(0, 0, 860, 510); ctx.strokeStyle = OUT; ctx.lineWidth = 7; ctx.strokeRect(0, 0, 860, 510);
    const T_ = (q, x, y, z, c = OUT, al = 'left') => { ctx.font = `${z}px P`; ctx.textAlign = al; ctx.fillStyle = c; ctx.fillText(q, x, y); }; T_(L('입대 지원서', 'APPLICATION'), 430, 96, 76, OUT, 'center'); ctx.fillStyle = OUT; ctx.fillRect(40, 124, 780, 5);
    [[L('특기', 'Skill'), L('총 있음. 쏠 줄 모름', 'Has gun. Cannot shoot')], [L('방어구', 'Armor'), L('엄마가 챙겨준 내복', 'Thermals from mom')], [L('지원동기', 'Why'), L('친구가 대신 넣음', 'Friend applied for me')]].forEach(([a, b], i) => { const y = 215 + i * 112; T_(a, 48, y, 48, '#8a7f6a'); T_(b, 270, y, 55); ctx.fillStyle = '#ddd4c0'; ctx.fillRect(40, y + 32, 780, 4); });
    const k = (t - STAMP) / .12; if (k > 0) { const z = 1 + 2.2 * (1 - cl(k)) ** 2; ctx.save(); ctx.translate(712, 372); ctx.rotate(-.24); ctx.scale(z, z); ctx.globalAlpha = cl(k) * .93; ctx.strokeStyle = '#e0352b'; ctx.lineWidth = 14; ctx.beginPath(); ctx.roundRect(-190, -100, 380, 200, 22); ctx.stroke(); T_(L('합격', 'HIRED'), 0, EN ? 40 : 54, EN ? 112 : 150, '#e0352b', 'center'); ctx.restore(); }
    ctx.restore();
  }
  if (t > VO.cta - .05) { const n = 99 - JOIN.filter((a) => t > a[3]).length, last = Math.max(VO.cta, ...JOIN.map((a) => a[3]).filter((a) => a < t)); const b = 1 + (last > VO.cta ? .12 * Math.exp(-(t - last) * 9) : 0); ctx.save(); ctx.translate(VW / 2, 230); ctx.scale(b, b); ctx.translate(-VW / 2, -230); big(L(`남은 자리 ${n}명`, `${n} SPOTS LEFT`), 250, EN ? 116 : 132, (t - VO.cta) / .22, 1, '#ffd83d'); ctx.restore(); big(L('댓글에 무기 적으면 바로 입대', 'Comment your weapon to enlist'), 385, EN ? 64 : 76, (t - VO.cta - (V.cta.at?.[1] ?? V.cta.d * .36)) / .22, 1, '#fff'); }
  for (const [c, q, s, a] of JOIN) { const k = back((t - a) / .22, 2.4); if (k <= 0) continue; const [x, y] = cell(c, q); ctx.save(); ctx.translate(x, y - 95); ctx.scale(k, k); ctx.font = '50px P'; const w2 = ctx.measureText(s).width + 56, sx = cl(x, w2 / 2 + 24, VW - w2 / 2 - 24) - x; ctx.beginPath(); ctx.roundRect(sx - w2 / 2, -92, w2, 78, 26); ctx.fillStyle = '#fff'; ctx.strokeStyle = OUT; ctx.lineWidth = 6; ctx.stroke(); ctx.fill(); ctx.beginPath(); ctx.moveTo(-15, -17); ctx.lineTo(15, -17); ctx.lineTo(0, 10); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.fillRect(-13, -28, 26, 14); ctx.fillStyle = OUT; ctx.textAlign = 'center'; ctx.fillText(s, sx, -35); ctx.restore(); }
}
function part1(t) {
  const o = ss((t - 1.3) / 1.7), k = ss((t - 2.35) / 1.35), z0 = Z0 * (1 + .035 * Math.min(1, t / 1.3)), z = z0 * Math.pow(13.2 / z0, k), q = Math.pow(z0 / z, .9), q1 = Math.pow(z0 / 13.2, .9), e = (q - q1) / (1 - q1), x = lerp(CX, 0, o) * e, y = lerp(-(1530 - 960) / 13.2, lerp(CY, -190, o), e);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, VW, VH);
  ctx.setTransform(z, 0, 0, z, VW / 2 - x * z, VH / 2 - y * z);
  grid0(z, orbit(t));
  w1.render(ctx, 0, false);
}
// 동물 한 마리 장면. cam: 화면 이동(x,y)·확대(z)·기울기(r)
function shot(i, t, cam) {
  const o = HERO[i], k = t - TI(i), left = B[i + 1] - t, push = (1 + .05 * cl(k / 3.5) + .05 * (1 - ss((k + .1) / .3))) * cam.z;   // 등장 순간 살짝 튀었다가 천천히 다가감
  ctx.save(); ctx.translate(VW / 2 + cam.x, 1150 + cam.y); ctx.rotate(cam.r || 0); ctx.scale(push, push); ctx.translate(-VW / 2, -1150);
  if (!cam.nogrid) { ctx.strokeStyle = '#e3dccb'; ctx.lineWidth = 6; ctx.beginPath(); for (let a = VW / 2 - 960 * 2; a <= VW / 2 + 960 * 2; a += 960) { ctx.moveTo(a, -1500); ctx.lineTo(a, VH + 1500); } for (let b = 370 - 580 * 3; b < VH + 1500; b += 580) { ctx.moveTo(-1600, b); ctx.lineTo(VW + 1600, b); } ctx.stroke(); }
  const p = i + (cl(k / 4) - .5) * .25, sx = SW - VW - 200 - p * GAP * PAR; ctx.globalAlpha = .34 * (i ? 1 : ss((t - T0) / .5)); ctx.drawImage(strip, Math.max(0, sx - 150), 0, VW + 300, 900, -150, 430, VW + 300, 900); ctx.globalAlpha = 1;
  // 넘어가기 직전 동작
  let jy = 0, sq = 1, z = o.z, hx = o.type === 'rhino' ? 120 : 0, hy = 0;
  if (i === 0) { const q = 1 - (left - .42) / .3; if (q > 0 && q < 1) jy = -190 * Math.sin(Math.PI * Math.min(1, q)); else if (q >= 1) sq = 1 - .1 * Math.exp(-(q - 1) * 5); }   // 고릴라: 뛰었다가 바닥 쾅
  if (i === 1) { const q = cl(1 - (left - .02) / .5); if (q > 0) { const e = q * q * q; jy = 26 * Math.sin(q * 26) * (1 - q); z *= 1 - .08 * Math.sin(Math.PI * cl(q * 2.2)) + 9 * e; hx = lerp(120, 380, e); hy = 1500 * e; } }   // 코뿔소: 카메라로 돌진
  if (i === 3) { const q = cl((t - B[3] + .02) / .32); jy = -1500 * (1 - q * q); const l = t - B[3] - .3; if (l > 0) sq = 1 - .22 * Math.exp(-l * 9) * Math.cos(l * 26); }   // 닭: 하늘에서 툭
  ctx.save(); ctx.translate(VW / 2 + hx, o.fy + hy); ctx.scale(z, z); ctx.lineCap = ctx.lineJoin = 'round'; ctx.save(); const sk = cl(1 + jy / 1700); ctx.globalAlpha = sk; ctx.scale(sk, sk); o.u.drawShadow(ctx, 0); ctx.restore(); ctx.globalAlpha = 1;
  ctx.translate(0, jy / z); ctx.scale(2 - sq, sq); o.u.draw(ctx, 0); ctx.restore();
  const hit = [[0, B[1] - .42], [3, B[3] + .3]].find(([a]) => a === i); if (hit) { const q = (t - hit[1]) / .6; if (q > 0 && q < 1) for (let j = 0; j < 22; j++) { const a = j * 2.4, d = (170 + (j % 5) * 60) * (.6 + 1.4 * Math.sqrt(q)); ctx.globalAlpha = .8 * (1 - q); ctx.fillStyle = i === 3 && j % 3 === 0 ? '#fff' : '#cdbfa8'; ctx.beginPath(); ctx.arc(VW / 2 + Math.cos(a) * d * 1.3, o.fy + 10 + Math.sin(a) * d * .3 - 70 * q, 26 + 50 * q, 0, 7); ctx.fill(); } ctx.globalAlpha = 1; }
  if (i === 3) { const qk = cl((t - VO.chicken - (V.chicken.at?.[1] ?? V.chicken.d * .5) + .15) / .25); if (qk > 0) { const b = back(qk); ctx.save(); ctx.translate(VW / 2 + 300, 800 + Math.sin(t * 4) * 12); ctx.rotate(.16 + Math.sin(t * 3) * .05); ctx.scale(b, b); ctx.font = '250px P'; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 22; ctx.strokeStyle = OUT; ctx.strokeText('?', 0, 0); ctx.fillStyle = '#ffd83d'; ctx.fillText('?', 0, 0); ctx.restore(); } }
  ctx.restore();
}
const still = { x: 0, y: 0, z: 1 };
const paper = () => { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, VW, VH); };
// 전환 진행도: 가운데가 가장 빠름, 끝에서 살짝 지나쳤다 돌아옴
const whip = (q) => { q = cl(q); return q < .5 ? 8 * q ** 4 : 1 - (2 - 2 * q) ** 3 / 2 * Math.cos((q - .5) * 7); };
function animals(t) {
  let i = 0; while (i < 3 && t >= B[i + 1]) i++;
  const a1 = B[1], a3 = B[3];
  // ① 고릴라 → 코뿔소: 바닥 쾅 하는 충격으로 옆으로 휙  ③ 들개 → 닭: 짖는 반동으로 위로 휙
  for (const [n, b, vert] of [[0, a1, 0], [2, a3, 1]]) {
    const q0 = (t - b + .3) / .5; if (q0 <= 0 || q0 >= 1) continue;
    const M = 18; paper();
    for (let m = 0; m < M; m++) {   // 움직임 번짐
      const w = whip(q0 + (m / (M - 1) - .5) * .11), L_ = vert ? VH * 1.05 : VW * 1.25, tilt = (vert ? .0 : .05) * Math.sin(Math.PI * cl(q0));
      g3.setTransform(1, 0, 0, 1, 0, 0); g3.fillStyle = '#f4f0e6'; g3.fillRect(0, 0, VW, VH); const keep = ctx; ctx = g3;
      shot(n, t, { x: vert ? 0 : w * L_, y: vert ? w * L_ : 0, z: 1, r: tilt }); shot(n + 1, t, { nogrid: true, x: vert ? 0 : (w - 1) * L_, y: vert ? (w - 1) * L_ : 0, z: 1, r: tilt });
      ctx = keep; ctx.globalAlpha = 1 / (m + 1); ctx.drawImage(tmp3, 0, 0);
    }
    ctx.globalAlpha = 1; return;
  }
  paper(); const cam = { ...still };
  if (i === 2) { const q = cl((t - B[2]) / .4); cam.z = 1 + .45 * (1 - back(q, 1.2)); }   // ② 코뿔소가 화면을 덮으면 그 자리에 들개
  shot(i, t, cam);
  if (i === 2 && t - B[2] < .5) { const q = (t - B[2]) / .5; for (let j = 0; j < 26; j++) { const a = j * 2.4, d = 120 + (j % 7) * 90 + 900 * q; ctx.globalAlpha = (1 - q) ** 1.5; ctx.fillStyle = j % 2 ? '#8b8680' : '#cdbfa8'; ctx.beginPath(); ctx.arc(VW / 2 + Math.cos(a) * d, 1050 + Math.sin(a) * d, 230 * (1 - q * .5), 0, 7); ctx.fill(); } ctx.globalAlpha = 1; }
}
function cards(t) { for (let i = 0; i < 4; i++) { const a = i ? ss((t - B[i] - .12) / .22) : ss((t - T0) / .3), b = 1 - ss((t - B[i + 1] + (i === 3 ? .1 : .62)) / .14); holo(HERO[i], a * b, t); } }
function label(s, y, size, a = 1, col = '#fff') { ctx.save(); ctx.globalAlpha = a; ctx.font = `${size}px P`; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 10; ctx.strokeStyle = OUT; ctx.strokeText(s, VW / 2, y); ctx.fillStyle = col; ctx.fillText(s, VW / 2, y); ctx.restore(); }
const pop = (k) => { k = cl(k); return k <= 0 ? 0 : 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2; };
function big(q, y, size, k, a, col) { if (k <= 0 || a <= 0) return; const b = pop(k); ctx.save(); ctx.translate(VW / 2 * (1 - b), y * (1 - b)); ctx.scale(b, b); ctx.globalAlpha = a; ctx.font = `${size}px P`; ctx.textAlign = 'center'; ctx.lineJoin = 'round'; ctx.lineWidth = 12; ctx.strokeStyle = OUT; ctx.strokeText(q, VW / 2, y); ctx.fillStyle = col; ctx.fillText(q, VW / 2, y); ctx.restore(); }
const title = (a) => { label(L('동물 부대를 이길 사람', 'WANTED: 100 HUMANS'), 250, EN ? 92 : 104, a); label(L('100명 모집합니다', 'to beat this animal army'), 375, EN ? 82 : 104, a, '#ffd83d'); };
const tmp2 = document.createElement('canvas'); tmp2.width = VW; tmp2.height = VH; const g2 = tmp2.getContext('2d');
const tmp3 = document.createElement('canvas'); tmp3.width = VW; tmp3.height = VH; const g3 = tmp3.getContext('2d');
const tEnd = VO.hook + V.hook.d - .1, first = () => { part1(0); ctx.setTransform(1, 0, 0, 1, 0, 0); title(1); };
function render(t, q = .92) {
  to(t); const x = cl((t - T0 + .1) / .15);
  if (t < T0 - .1) part1(t);
  else if (t < SH + SHUT) { animals(t); if (x < 1) { g2.globalAlpha = 1; g2.drawImage(cv, 0, 0); part1(t); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = ss(x); ctx.drawImage(tmp2, 0, 0); ctx.globalAlpha = 1; } }
  else if (t < LOOP) recruit(t);
  else {   // 끝: 아래로 휙 넘겨 첫 화면으로 (반복 재생 이음매)
    const q0 = (t - LOOP) / (END - LOOP - .1), M = 16; first(); g3.setTransform(1, 0, 0, 1, 0, 0); g3.drawImage(cv, 0, 0); recruit(t); ctx.setTransform(1, 0, 0, 1, 0, 0); g2.globalAlpha = 1; g2.drawImage(cv, 0, 0);
    for (let m = 0; m < M; m++) { const w = q0 >= 1 ? 1 : ss(q0 + (m / (M - 1) - .5) * .12); ctx.globalAlpha = 1 / (m + 1); if (w < 1) ctx.drawImage(tmp2, 0, -w * VH); ctx.drawImage(tmp3, 0, (1 - w) * VH); } ctx.globalAlpha = 1;
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const [sx, sy] = shake(t); if (sx || sy) { g2.globalAlpha = 1; g2.drawImage(cv, 0, 0); ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, VW, VH); ctx.drawImage(tmp2, sx - 20, sy - 36, VW + 40, VH + 72); }
  if (t < SH + SHUT) cards(t);
  if (t < tEnd + .2) title(1 - cl((t - tEnd) / .2));
  if (t < LOOP) for (const [a, b, s] of CAPS) if (t >= a && t < b) { const k = back((t - a) / .16, 2); ctx.save(); ctx.translate(VW / 2, 1690); ctx.scale(.8 + .2 * k, .8 + .2 * k); ctx.translate(-VW / 2, -1690); label(s, 1690, 92, 1, /못 찾|브레이크|항복|왜 왔|합격/.test(s) ? '#ffd83d' : '#fff'); ctx.restore(); }
  shutter(t); ctx.setTransform(1, 0, 0, 1, 0, 0);
  return cv.toDataURL('image/jpeg', q);
}
const cue = { T0, B, TI: [0, 1, 2, 3].map(TI), SH, SHUT, S1, STAMP, G1, JOIN: JOIN.map((a) => a[3]), LOOP, END, VO, AT: Object.fromEntries(SCRIPT.map((o) => [o.id, o.at || [0]])), D: Object.fromEntries(SCRIPT.map((o) => [o.id, o.d])) };
window.R = { ready: true, render, END, cue };
