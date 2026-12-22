// "월급 250만 원, 3분 만에 전사": 실제 게임 전투를 감독(phase)이 순서대로 풀어 주며 1080x1920 프레임을 그림
import { log as sfx } from './sfxrec.js';
let sd = 7 + +(new URLSearchParams(location.search).get('seed') || 0);
Math.random = () => { sd |= 0; sd = (sd + 0x6D2B79F5) | 0; let t = Math.imul(sd ^ (sd >>> 15), 1 | sd); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const { World } = await import('../../../src/core/World.js');
const FX = await import('../../../src/fx/effects.js');
await Promise.all(['P9', 'P8', 'P7'].map((f) => document.fonts.load(`40px ${f}`, '월급')));

const cv = document.getElementById('c'), ctx = cv.getContext('2d'), W = 1080, H = 1920, DT = 1 / 60;
const oc = document.createElement('canvas'); oc.width = W; oc.height = H; const og = oc.getContext('2d');
const INK = '#1c1c1f', YEL = '#ffc428', RED = '#e5483a', GRN = '#2f9e55';
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
const out3 = (k) => 1 - (1 - clamp(k)) ** 3;
const won = (n) => Math.round(n).toLocaleString('en-US');

// ---- 세계: 싸우는 곳(world)과 줄 서서 기다리는 곳(wait). 기다리는 유닛은 적이 없어 가만히 서 있음 ----
const mk = () => { const w = new World(); w.teamMode = false; w.phase = 'fight'; w.bounds = { x0: 60, y0: 575, x1: 420, y1: 690 }; w.drawTeamRings = () => {}; w.drawHpBar = () => {}; return w; };
const world = mk(), wait = mk();
wait.bounds = { x0: -400, y0: 0, x1: 900, y1: 1200 };
wait.particles = world.particles;
wait.camera = world.camera;
const ape = world.spawn('ape', 190, 640, 0);
ape.introDone = true;
const put = (type, list) => list.map(([x, y]) => wait.spawn(type, x, y, 1));
const chicks = put('chicken', [[330, 612], [362, 628], [350, 590], [384, 606], [398, 634], [416, 598], [430, 622]]);
let dogs = put('dog', [[62, 560], [40, 582], [92, 584]]);
let rhino = put('rhino', [[370, 548]])[0];
let dragon = put('dragon', [[250, 482]])[0];
const drop1 = (u) => { for (const w of [world, wait]) { const i = w.units.indexOf(u); if (i >= 0) w.units.splice(i, 1); } };
// 하드컷: 남은 적을 치우고 고릴라를 새 자리에, 다음 적을 새로 세움
function cut(us, type, list, ax, ay, face = 1) {
  for (const u of [...world.units]) if (u !== ape) drop1(u);
  us.forEach(drop1); world.particles.clear();
  ape.x = ape.prevX = ax; ape.y = ape.prevY = ay; ape.vx = ape.vy = ape.kx = ape.ky = 0; ape.facing = face; ape.target = null; ape.setState('idle'); ape.stunDur = 0;
  for (let i = 0; i < 20; i++) ape.update(DT);
  snap = true;
  return list.map(([x, y]) => world.spawn(type, x, y, 1));
}
let snap = false;
let sub = null, bait = null;
function release(us) { for (const u of us) { wait.units.splice(wait.units.indexOf(u), 1); u.world = world; world.units.push(u); } }
function hold(u) { world.units.splice(world.units.indexOf(u), 1); u.world = wait; u.target = null; u.setState('idle'); wait.units.push(u); }

for (let i = 0; i < 90; i++) wait.update(DT);   // 줄 선 유닛은 첫 프레임부터 자리에 서 있게
sfx.length = 0;
// ---- 화면 상태 ----
let vt = 0, acc = 0, phase = 'in', pt = 0, speed = 1, done = false, slow = 0;
let bal = 4500, balTo = 4500, balRate = 0, clock = '09:00', shakeBal = 0;
const marks = {};
const say = { txt: '', t0: -9, t1: -9 };
const note = { on: false, t0: 0, t1: 0 };
const stamp = { t0: 1e9 };
const speak = (txt, dur, delay = 0) => Object.assign(say, { txt, t0: vt + delay, t1: vt + delay + dur });
const notify = (title, amt, o = {}) => { Object.assign(note, { on: true, title, amt, sub: o.sub, bad: !!o.bad, plus: !!o.plus, time: clock, t0: vt, t1: vt + (o.dur || 2.2) }); sfx.push({ t: vt, name: '@note', gain: 1 }); };
const pay = (to, dur = 0.7) => { balTo = to; balRate = Math.abs(to - bal) / dur; shakeBal = vt; };
const go = (p) => { phase = p; pt = 0; marks[p] = vt; };
const alive = (us) => us.filter((u) => u.alive).length;
const heard = (name, since) => sfx.find((e) => e.name === name && e.t >= since);
const cam = { x: 235, y: 555, z: 2.35 };
let camTo = { ...cam }, camK = 5, flag = {};

function direct() {
  if (phase === 'in') {
    if (!flag.land && pt >= 0.2) { flag.land = 1; FX.dust(world.particles, ape.x, ape.y, 16, 1.6); FX.slamRing(world.particles, ape.x, ape.y, 60); world.camera.shake(7); sfx.push({ t: vt, name: 'ape_slam', gain: 1.1 }); }
    if (!flag.inN && pt >= 0.3) { flag.inN = 1; notify('입금 · 월급', '+2,500,000원', { plus: true, dur: 1.7 }); pay(2504500, 0.6); }
    if (!flag.inS && pt >= 0.75) { flag.inS = 1; speak('이번 달은 다르다', 1.5); }
    if (pt > 2.3) { go('chick'); release(chicks); camTo = { z: 2.55 }; }
  } else if (phase === 'chick') {
    ape.hp = ape.maxHp;
    if (!flag.c1 && (heard('ape_slam', marks.chick) || pt > 1.6)) { flag.c1 = 1; notify('출금 · 커피값 7잔', '-38,500원'); pay(2466000); }
    if (!flag.c2 && flag.c1 && vt > note.t0 + 0.7) { flag.c2 = 1; speak('커피값쯤이야', 1.5); }
    speed = pt > 3 ? 1.6 : 1;
    if ((alive(chicks) === 0 && pt > 3.2) || pt > 4.3) { speed = 1; go('dog'); clock = '09:01'; dogs = cut(dogs, 'dog', [[330, 630], [352, 612], [356, 652]], 170, 630); }
  } else if (phase === 'dog') {
    ape.hp = ape.maxHp;
    if (!flag.d1 && (heard('bite', marks.dog) || pt > 1.6)) { flag.d1 = 1; notify('출금 · 배달비 3건', '-76,000원'); pay(2390000); }
    if (!flag.d2 && flag.d1 && vt > note.t0 + 0.7) { flag.d2 = 1; speak('배달비도 뭐', 1.4); }
    speed = pt > 3 ? 1.6 : 1;
    if ((alive(dogs) === 0 && pt > 2.6) || pt > 3.4) { speed = 1; go('rhino'); clock = '09:02'; world.bounds.x0 = 20; world.bounds.x1 = 480; rhino = cut([rhino], 'rhino', [[430, 622]], 95, 638)[0]; }
  } else if (phase === 'rhino') {
    ape.hp = ape.maxHp;
    if (!flag.r1 && heard('rhino_ram', marks.rhino)) { flag.r1 = vt; slow = vt + 0.55; world.camera.shake(12); notify('출금 · 카드값', '-1,685,500원', { sub: '쓴 사람: 지난달의 나', dur: 2.9 }); pay(704500, 0.9); }
    speed = vt < slow ? 0.25 : 1;
    if (flag.r1 && !flag.r2 && vt > flag.r1 + 1.3) { flag.r2 = 1; speak('이걸 누가 썼어', 1.6); hold(rhino); }
    if (flag.r2 && vt > flag.r1 + 2.8) { go('dragon'); clock = '09:03'; drop1(rhino); dragon = cut([dragon], 'dragon', [[345, 640]], 88, 632)[0]; dragon.flyCD = 99; dragon.fireCD = 0.7; }
  } else if (phase === 'dragon') {
    if (!flag.g0) { flag.g0 = 1; speak('잠깐만요', 1.3, 0.2); }
    const f = heard('dragon_fire', marks.dragon);
    if (!flag.g1) { ape.hp = ape.maxHp; if (ape.state !== 'hit') ape.stun(9); }
    if (!flag.g1 && f && vt > f.t + 0.35) { flag.g1 = vt; ape.hp = 60; notify('출금 · 월세', '-700,000원', { dur: 2.6 }); pay(4500, 1.3); }
    if (flag.g1 && !flag.g2) { ape.hp = Math.max(ape.hp, vt < flag.g1 + 1.1 ? 30 : 0); if (vt > flag.g1 + 1.5 && ape.alive) { ape.hp = 0; ape.die(-1, 40); } }
    if (!ape.alive && !flag.g2) { flag.g2 = vt; marks.dead = vt; camTo = { x: 'ape', y: 'ape', z: 3.3 }; }
    if (flag.g2 && !flag.g3 && vt > flag.g2 + 0.7) { flag.g3 = 1; stamp.t0 = vt; sfx.push({ t: vt, name: 'place_ape', gain: 0.9 }); }
    if (flag.g2 && vt > flag.g2 + 2.2) { hold(dragon); ape.update = () => {}; go('sub'); marks.quiet = vt;
      bait = world.spawn('dummy', ape.x + 40, ape.y + 20, 0); bait.draw = bait.drawShadow = () => {}; bait.takeHit = () => {};
      sub = world.spawn('chicken', ape.x + 165, ape.y + 22, 1); }
  } else if (phase === 'sub') {
    const p = heard('chicken_peck', marks.sub);
    if (!flag.s1 && (p && vt > p.t + 0.25)) { flag.s1 = vt; notify('결제 실패 · 구독료 14,900원', '잔액 부족', { bad: true, dur: 9, sub: '내일 다시 결제할게요' }); shakeBal = vt; }
    if (flag.s1 && vt > flag.s1 + 2.1) go('end');
  } else if (phase === 'end') { if (pt > 2.7) done = true; }
}

function tick() {
  vt += DT; pt += DT; globalThis.__vt = vt;
  direct();
  if (bal !== balTo) { const d = balRate * DT; bal = Math.abs(balTo - bal) <= d ? balTo : bal + Math.sign(balTo - bal) * d; }
  acc += speed;
  while (acc >= 1) {
    acc -= 1;
    const pw = wait.particles; world.update(DT);
    wait.particles = { update() {}, spawn: (...a) => pw.spawn?.(...a), pool: pw.pool }; wait.camera = { update() {}, shake() {} };
    wait.update(DT); wait.particles = pw; wait.camera = world.camera;
  }
  // 카메라: 주인공을 따라가되 부드럽게
  const foe = phase === 'chick' ? chicks : phase === 'dog' ? dogs : phase === 'rhino' ? [rhino] : phase === 'dragon' ? [dragon] : [];
  let tx = 235, ty = 555, z = camTo.z;
  if (phase !== 'in') {
    const fs = foe.filter((u) => u.alive); let fx = ape.x, fy = ape.y;
    if (fs.length) { fx = fs.reduce((s, u) => s + u.x, 0) / fs.length; fy = fs.reduce((s, u) => s + u.y, 0) / fs.length; }
    const w = flag.g2 ? 0 : phase === 'dragon' ? 0.5 : 0.35;
    tx = lerp(ape.x, fx, w); ty = lerp(ape.y, fy, w) - (phase === 'dragon' ? 55 : 84);
    if (phase === 'dragon' && !flag.g2) z = clamp(1000 / (Math.abs(ape.x - dragon.x) + 190), 1.9, 2.4);
    if (phase !== 'dragon') ty = Math.min(ty, 552);
    if (phase === 'rhino') z = clamp(960 / (Math.abs(ape.x - rhino.x) + 110), 2, 2.5);
  }
  if (phase === 'sub' || phase === 'end') { z = 4.1; tx = ape.x + 14; ty = ape.y - 6; }
  const k = snap ? 1 : 1 - Math.exp(-(phase === 'in' ? 6 : 4) * DT); snap = false;
  cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.z += (z - cam.z) * k;
}

// ---- 그리기 ----
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function text(s, x, y, size, font, fill, o = {}) {
  ctx.font = `${size}px ${font}`; ctx.textAlign = o.align || 'center'; ctx.textBaseline = 'middle';
  if (o.sw) { ctx.lineJoin = 'round'; ctx.lineWidth = o.sw * 2; ctx.strokeStyle = o.stroke || INK; ctx.strokeText(s, x, y); }
  ctx.fillStyle = fill; ctx.fillText(s, x, y);
}
const wid = (s, size, font) => { ctx.font = `${size}px ${font}`; return ctx.measureText(s).width; };
function paper() {
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = '#e3dccb'; ctx.lineWidth = 3; ctx.beginPath();
  const g = 60 * cam.z, ox = W / 2 - cam.x * cam.z, oy = 1010 - cam.y * cam.z;
  for (let x = ((ox % g) + g) % g; x < W; x += g) { ctx.moveTo(x, 0); ctx.lineTo(x, H); }
  for (let y = ((oy % g) + g) % g; y < H; y += g) { ctx.moveTo(0, y); ctx.lineTo(W, y); }
  ctx.stroke();
}
const sx = (x) => W / 2 + (x - cam.x) * cam.z, sy = (y) => 1010 + (y - cam.y) * cam.z;
function tag(txt, wx, wy, main, a = 1) {
  const x = clamp(sx(wx), 90, W - 90), y = Math.max(570, sy(wy)); if (a <= 0) return;
  const s = main ? 50 : 42, w = wid(txt, s, 'P8') + 40, h = s + 26;
  ctx.save(); ctx.globalAlpha = a; rr(x - w / 2, y - h / 2, w, h, 16); ctx.fillStyle = main ? YEL : '#fff'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke();
  text(txt, x, y + 2, s, 'P8', INK); ctx.restore();
}
const here = (u) => world.units.includes(u) || wait.units.includes(u);
const grp = (us, up) => { const l = us.filter((u) => u.alive && here(u)); if (!l.length) return null; return [l.reduce((s, u) => s + u.x, 0) / l.length, Math.min(...l.map((u) => u.y)) - up]; };
function render() {
  paper();
  const z = cam.z;
  ctx.setTransform(z, 0, 0, z, W / 2 - cam.x * z, 1010 - cam.y * z);
  // 첫 0.2초: 하늘에서 떨어지는 고릴라
  const drop = vt < 0.2 && phase === 'in' ? (1 - (vt / 0.2) ** 2) * 75 : 0;
  // 고릴라: 흰 외곽선으로 강조. 코뿔소 장면에선 코뿔소에 가리지 않게 맨 위에 그림
  const top = phase === 'rhino', body = (g, a) => {
    og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(0, 0, W, H); og.setTransform(g.getTransform()); og.translate(0, -drop); og.lineCap = og.lineJoin = 'round';
    ape.constructor.prototype.draw.call(ape, og, a);
    const px = sx(ape.x), py = sy(ape.y), R = 260 * (z / 2.4), o = 4, bx = Math.max(0, px - R) | 0, by = Math.max(0, py - 1.7 * R) | 0, bw = Math.min(W - bx, 2 * R) | 0, bh = Math.min(H - by, 2.2 * R) | 0;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.filter = `drop-shadow(${o}px 0 0 #fff) drop-shadow(-${o}px 0 0 #fff) drop-shadow(0 ${o}px 0 #fff) drop-shadow(0 -${o}px 0 #fff)`;
    g.drawImage(oc, bx, by, bw, bh, bx, by, bw, bh); g.restore();
  };
  ape.draw = top ? () => {} : body;
  const keep = world.units; world.units = keep.concat(phase === 'sub' || phase === 'end' ? [] : wait.units);
  for (const u of world.units) u.flash = 0;
  world.render(ctx, speed < 1 ? acc : 0, false);
  world.units = keep; if (top) body(ctx, speed < 1 ? acc : 0); delete ape.draw;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // 이름표
  const quiet = phase === 'sub' || phase === 'end';
  let p;
  if (!quiet) {
    if (here(dragon)) tag('월세', dragon.x + 50, dragon.y - 78 - (dragon.alt || 0)); 
    if ((p = grp([rhino], 82))) tag('카드값', ...p);
    if ((p = grp(dogs, 48))) tag('배달비', ...p);
    if ((p = grp(chicks, 40))) tag('커피값', ...p);
  }
  if (ape.alive) tag('월급', ape.x, ape.y - 112 - drop, true);
  else if (quiet || vt > (flag.g2 || 0) + 0.8) tag('월급', ape.x, ape.y - 62, true);
  if (sub) tag('구독료', sub.x + 38, sub.y - 8);
  // 말풍선
  if (vt >= say.t0 && vt < say.t1 && ape.alive) {
    const k = out3((vt - say.t0) / 0.13), s = 60, w = wid(say.txt, s, 'P9') + 64, h = 108;
    const x = clamp(sx(ape.x) + 40, w / 2 + 30, W - w / 2 - 30), y = Math.max(640, sy(ape.y - 112) - 125);
    ctx.save(); ctx.translate(x, y + 54); ctx.scale(k, k); ctx.translate(-x, -y - 54);
    ctx.fillStyle = '#fff'; ctx.strokeStyle = INK; ctx.lineWidth = 5;
    const ax = clamp(sx(ape.x), x - w / 2 + 40, x + w / 2 - 70);
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, 34); ctx.stroke(); ctx.beginPath(); ctx.moveTo(ax, y + h / 2 - 3); ctx.lineTo(ax + 4, y + h / 2 + 30); ctx.lineTo(ax + 36, y + h / 2 - 3); ctx.fill(); ctx.stroke();
    rr(x - w / 2, y - h / 2, w, h, 34); ctx.fill();
    text(say.txt, x, y + 3, s, 'P9', INK); ctx.restore();
  }
  hud();
}
function hud() {
  // 고정 제목
  const s1 = 104, a = '월급', b = ' 250만 원', wa = wid(a, s1, 'P9'), wb = wid(b, s1, 'P9'), x0 = (W - wa - wb) / 2;
  text(a, x0, 215, s1, 'P9', YEL, { sw: 7, align: 'left' }); text(b, x0 + wa, 215, s1, 'P9', '#fff', { sw: 7, align: 'left' });
  const c = '3분 만에 ', d = '전사', wc = wid(c, s1, 'P9'), wd = wid(d, s1, 'P9'), x1 = (W - wc - wd) / 2;
  text(c, x1, 330, s1, 'P9', '#fff', { sw: 7, align: 'left' }); text(d, x1 + wc, 330, s1, 'P9', '#ff6a55', { sw: 7, align: 'left' });
  // 시계 + 잔액
  const low = bal < 5000, u = clamp((vt - shakeBal) / 0.35), jx = shakeBal && u < 1 ? Math.sin(vt * 95) * 10 * (1 - u) : 0;
  const bt = `${won(bal)}원`, w = 800, x = W / 2 + jx, y = 465;
  rr(x - w / 2, y - 48, w, 96, 48); ctx.fillStyle = low ? RED : INK; ctx.fill();
  text(clock, x - w / 2 + 44, y + 3, 44, 'P7', low ? '#ffe1dc' : '#b9b6ae', { align: 'left' });
  text('잔액', x - w / 2 + 210, y + 3, 40, 'P7', low ? '#ffe1dc' : '#b9b6ae', { align: 'left' });
  text(bt, x + w / 2 - 44, y + 3, 60, 'P9', '#fff', { align: 'right' });
  // 알림 카드
  if (note.on && vt < note.t1 && phase !== 'end' ) {
    const k = out3((vt - note.t0) / 0.18), q = clamp((note.t1 - vt) / 0.12), cw = 840, ch = note.sub ? 230 : 180, cx = 110, cy = 1330 + (1 - k) * 90;
    ctx.save(); ctx.globalAlpha = Math.min(k, q);
    ctx.shadowColor = 'rgba(50,40,15,.35)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10;
    rr(cx, cy, cw, ch, 38); ctx.fillStyle = '#fff'; ctx.fill(); ctx.shadowColor = 'transparent';
    ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke();
    const col = note.plus ? GRN : RED;
    ctx.beginPath(); ctx.arc(cx + 88, cy + 90, 48, 0, 7); ctx.fillStyle = col; ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 11; ctx.lineCap = 'round'; ctx.beginPath();
    const mx = cx + 88, my = cy + 90;
    if (note.bad) { ctx.moveTo(mx - 17, my - 17); ctx.lineTo(mx + 17, my + 17); ctx.moveTo(mx + 17, my - 17); ctx.lineTo(mx - 17, my + 17); }
    else { ctx.moveTo(mx - 22, my); ctx.lineTo(mx + 22, my); if (note.plus) { ctx.moveTo(mx, my - 22); ctx.lineTo(mx, my + 22); } }
    ctx.stroke();
    text(note.title, cx + 166, cy + 52, 42, 'P7', '#6d6a64', { align: 'left' });
    text(note.time, cx + cw - 40, cy + 52, 36, 'P7', '#a5a198', { align: 'right' });
    text(note.amt, cx + 166, cy + 120, 76, 'P9', col, { align: 'left' });
    if (note.sub) text(note.sub, cx + 166, cy + 188, 44, 'P8', INK, { align: 'left' });
    ctx.restore();
  }
  // 전사 도장
  if (vt >= stamp.t0 && phase === 'dragon') {
    const k = clamp((vt - stamp.t0) / 0.14), s = lerp(1.7, 1, out3(k));
    ctx.save(); ctx.translate(540, 780); ctx.rotate(-0.1); ctx.scale(s, s); ctx.globalAlpha = k;
    rr(-250, -80, 500, 160, 26); ctx.fillStyle = 'rgba(255,255,255,.92)'; ctx.fill(); ctx.lineWidth = 11; ctx.strokeStyle = RED; ctx.stroke();
    text('월급 전사', 0, 5, 104, 'P9', RED); ctx.restore();
  }
  // 댓글 질문
  if (phase === 'end') {
    const k = out3(pt / 0.16); ctx.save(); ctx.translate(540, 1400); ctx.scale(lerp(1.12, 1, k), lerp(1.12, 1, k)); ctx.globalAlpha = k;
    text('내 월급은', 0, -62, 88, 'P9', '#fff', { sw: 7 }); text('몇 분 버틸까?', 0, 44, 100, 'P9', YEL, { sw: 7 });
    text('댓글에 ○분', 0, 150, 58, 'P8', '#fff', { sw: 6 }); ctx.restore();
    text('게임: What If Wars', 540, 610, 48, 'P8', '#6d6a64');
  }
}
window.R = { ready: true, tick, render, done: () => done, shot: (q) => cv.toDataURL('image/jpeg', q), info: () => ({ vt, phase, bal: Math.round(bal), ape: [ape.x | 0, ape.y | 0, ape.alive] }), marks, sfx };
