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
const mk = () => { const w = new World(); w.teamMode = false; w.phase = 'fight'; w.bounds = { x0: -500, y0: 590, x1: 1100, y1: 680 }; w.drawTeamRings = () => {}; w.drawHpBar = () => {}; return w; };
const world = mk(), wait = mk();
wait.bounds = { x0: -900, y0: 0, x1: 1500, y1: 1200 };
wait.particles = world.particles;
wait.camera = world.camera;
const ape = world.spawn('ape', 190, 640, 0);
ape.introDone = true;
let chicks = [], dogs = [], rhino = null, dragon = null, sub = null, bait = null;
// 입장: 남은 적은 쓰러뜨리고, 다음 적을 화면 밖(고릴라 기준 dx)에 세움 → 스스로 달려 들어옴
function enter(type, list) {
  for (const u of world.units) if (u !== ape && u.alive) { if (Math.abs(u.x - ape.x) < 34) { FX.dust(world.particles, u.x, u.y, 6, 1); u.gone = 1; } else u.die(Math.sign(u.x - ape.x) || 1, 60); }
  world.units = world.units.filter((u) => !u.gone);   // 고릴라에 매달린 채 남지 않게
  ape.target = null;
  return list.map(([dx, dy]) => world.spawn(type, ape.x + dx, clamp(ape.y + dy, world.bounds.y0, world.bounds.y1), 1)).map((u, i) => { if (type === 'chicken') u.colorIdx = i % 2; return u; });   // 검은 닭은 고릴라와 헷갈려서 뺌
}
const drop1 = (u) => { for (const w of [world, wait]) { const i = w.units.indexOf(u); if (i >= 0) w.units.splice(i, 1); } };
function hold(u) { world.units.splice(world.units.indexOf(u), 1); u.world = wait; u.target = null; u.setState('idle'); wait.units.push(u); }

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
const cam = { x: 190, y: 590, z: 3 };
const flag = {};

// 날아가 쓰러지는 연출: 포물선으로 떠서 돌다가 쿵 → 엎어져 떨며 별이 돎 → (rise면) 일어남
let ko = null, dark = 0, white = 0;
const boom = (name, gain = 1) => sfx.push({ t: vt, name, gain });
function knock(o) {
  ko = { t: 0, h: 0, a: 0, star: 0, x0: ape.x, ...o };
  ape.soulOut = true; ape.setState('dying'); ape.burnT = o.burn ?? ape.burnT;
  ape.update = (dt) => {
    const k = ko; k.t += dt; ape.prevX = ape.x; ape.prevY = ape.y; ape.time += dt; ape.freeze = 0;
    ape.vx = ape.vy = ape.kx = ape.ky = 0;
    const u = clamp(k.t / k.air), b = clamp((k.t - k.air) / 0.32);
    k.h = 4 * k.up * u * (1 - u) + (u >= 1 ? 4 * k.up * 0.13 * b * (1 - b) : 0);
    k.a = k.spin * Math.PI * 2 * u;
    ape.x = k.x0 + k.dx * (1 - (1 - u) ** 1.5) + (u >= 1 && !k.up0 ? Math.sin(k.t * 55) * 0.7 * clamp(1.6 - (k.t - k.air), 0, 1) : 0);
    ape.deathA = 1.45 * clamp(u * 1.5);
    if (u >= 1 && !k.hit) { k.hit = vt; FX.dust(world.particles, ape.x, ape.y, 22, 2); FX.slamRing(world.particles, ape.x, ape.y, 80); world.camera.shake(k.power); boom('fall_heavy', 1.2); boom('ape_slam', 0.9); }
    if (k.hit && k.stars && k.t > k.star) { k.star = k.t + 0.7; FX.stars(world.particles, ape, 58); }
    if (k.rise && k.t > k.rise) {
      ape.deathA = 1.45 * (1 - out3((k.t - k.rise) / 0.5));
      if (k.t > k.rise + 0.5) { ape.deathA = 0; ape.setState('idle'); delete ape.update; ko = null; }
    }
    ape.computePose(dt);
  };
}
const mouth = () => { const V = dragon.mouthAt(), h = dragon.H; return [dragon.x + V.x * h, dragon.y + V.y * h + dragon.P.mouth[1] * h - dragon.alt]; };

function direct() {
  if (phase === 'in') {
    if (!flag.land && pt >= 0.2) { flag.land = 1; FX.dust(world.particles, ape.x, ape.y, 16, 1.6); FX.slamRing(world.particles, ape.x, ape.y, 60); world.camera.shake(7); sfx.push({ t: vt, name: 'ape_slam', gain: 1.1 }); }
    if (!flag.inN && pt >= 0.3) { flag.inN = 1; notify('입금 · 월급', '+2,500,000원', { plus: true, dur: 1.7 }); pay(2504500, 0.6); }
    if (!flag.inS && pt >= 0.75) { flag.inS = 1; speak('이번 달은 다르다', 1.5); }
    if (pt > 2.3) { go('chick'); chicks = enter('chicken', [[205, 0], [225, -18], [232, 16], [250, -4], [262, 22], [272, -20], [288, 6]]); }
  } else if (phase === 'chick') {
    ape.hp = ape.maxHp;
    if (!flag.c1 && (heard('ape_slam', marks.chick) || pt > 1.6)) { flag.c1 = 1; notify('출금 · 커피값 7잔', '-38,500원'); pay(2466000); }
    if (!flag.c2 && flag.c1 && vt > note.t0 + 0.7) { flag.c2 = 1; speak('커피값쯤이야', 1.5); }
    speed = pt > 3 ? 1.6 : 1;
    if ((alive(chicks) === 0 && pt > 3.2) || pt > 4.3) { speed = 1; go('dog'); clock = '09:01'; dogs = enter('dog', [[-215, 0], [-240, -20], [-248, 20]]); }
  } else if (phase === 'dog') {
    ape.hp = ape.maxHp;
    if (!flag.d1 && (heard('bite', marks.dog) || pt > 1.6)) { flag.d1 = 1; notify('출금 · 배달비 3건', '-76,000원'); pay(2390000); }
    if (!flag.d2 && flag.d1 && vt > note.t0 + 0.7) { flag.d2 = 1; speak('배달비도 뭐', 1.4); }
    speed = pt > 3 ? 1.6 : 1;
    if ((alive(dogs) === 0 && pt > 2.6) || pt > 3.4) { speed = 1; go('rhino'); clock = '09:02'; rhino = enter('rhino', [[330, -4]])[0];
      rhino.def = { ...rhino.def, stopMass: 99, hornSlow: 1, sideSlow: 1, chargeMax: 30, overrun: 30, chargeSpeed: 330, chargeAccel: 620, aimTime: 0.55 };
      const b = world.spawn('dummy', -499, ape.y, 0); b.draw = b.drawShadow = () => {}; b.takeHit = () => {}; }
  } else if (phase === 'rhino') {
    ape.hp = ape.maxHp;
    if (!flag.r1) { if (ape.state !== 'hit') ape.stun(9); ape.facing = 1; }
    if (!flag.r1 && heard('rhino_ram', marks.rhino)) {
      flag.r1 = vt; slow = vt + 0.75; world.camera.shake(16); white = 0.55; boom('ape_slam', 1.2); boom('bash', 1.2);
      FX.impact(world.particles, ape.x + 20, ape.y + 1, 40, 4); FX.dust(world.particles, ape.x, ape.y, 16, 1.8);
      knock({ dx: -120, up: 125, spin: -1, air: 0.95, rise: 2.6, power: 11, stars: true });
      notify('출금 · 월세', '-700,000원', { dur: 2.8 }); pay(1690000, 0.9);
    }
    speed = vt < slow ? 0.22 : 1;
    if (rhino && here(rhino) && flag.r1 && sx(rhino.x) < -260) drop1(rhino);   // 그대로 달려 화면 밖으로
    if (ko && ko.hit && !flag.r2 && vt > ko.hit + 0.35) { flag.r2 = 1; speak('월세… 너무 아파', 1.6); }
    if (flag.r1 && !ko) { go('dragon'); clock = '09:03'; drop1(rhino); dragon = enter('dragon', [[480, 4]])[0];
      dragon.def = { ...dragon.def, fireMin: 0.6, biteRange: 0.1, tailR: 0, landDist: 5, fire: { ...dragon.def.fire, windup: 0.6, rate: 620, knock: 0, damage: 0.01 } }; dragon.flyCD = 0; dragon.fireCD = 99; }
  } else if (phase === 'dragon') {
    if (!flag.g0) { flag.g0 = 1; speak('설마… 카드값?', 1.5, 0.7); }
    if (!ko) { ape.hp = ape.maxHp; if (ape.state !== 'hit') ape.stun(9); ape.facing = 1; }
    // 1) 날아와 쿵 내려앉음
    if (!flag.g4 && dragon.alt < 2 && Math.abs(dragon.x - ape.x) < 330) { flag.g4 = vt; world.camera.shake(13); FX.dust(world.particles, dragon.x, dragon.y, 24, 2.4); boom('fall_heavy', 1.2); dragon.flyCD = 99; }
    if (flag.g4 && !flag.g5 && vt > flag.g4 + 0.25) { flag.g5 = vt; dragon.fireCD = 0; dragon.cooldown = 0; }
    // 2) 화면이 어두워지며 입에 불을 모음 (느리게)
    const wind = flag.g5 && dragon.atk === 'fire' && dragon.state === 'windup';
    if (wind) { speed = 0.5; dark = Math.min(1, dark + DT / 0.5); world.camera.shake(1 + dark * 2); }
    // 3) 발사
    const f = heard('dragon_fire', marks.dragon);
    if (!flag.g1 && f) { flag.g1 = vt; speed = 1; dark = 0; white = 1; world.camera.shake(20); boom('grenade_boom', 1.1); notify('출금 · 카드값', '-1,685,500원', { sub: '쓴 사람: 지난달의 나', dur: 3.4 }); pay(4500, 1.5); }
    if (flag.g1 && !flag.g2) {
      world.camera.shake(7); ape.char = clamp((vt - flag.g1) / 1.3); ape.x = Math.max(ape.x - 14 * DT, -480);
      // 4) 폭발하며 날아감
      if (vt > flag.g1 + 1.45) {
        flag.g2 = vt; marks.dead = vt; slow = vt + 0.7; white = 1; world.camera.shake(26);
        FX.explosion(world.particles, ape.x, ape.y, 150); FX.explosion(world.particles, ape.x + 30, ape.y - 6, 90); boom('grenade_boom', 1.3); boom('rhino_ram', 1);
        dragon.setState('recover'); dragon.fireCD = 99; dragon.def = { ...dragon.def, fireMax: 0 };
        knock({ dx: -170, up: 190, spin: -2, air: 1.25, power: 18, burn: 3 });
      }
    }
    if (flag.g2) { speed = vt < slow ? 0.25 : 1; dark = Math.max(0, dark - DT / 0.6); }
    if (ko && ko.hit && !flag.g3 && vt > ko.hit + 0.4) { flag.g3 = vt; stamp.t0 = vt; boom('place_ape', 0.9); }
    if (flag.g3 && vt > flag.g3 + 1.25) { hold(dragon); dark = 0; ape.update = () => {}; ape.burnT = 0; go('sub'); marks.quiet = vt;
      bait = world.spawn('dummy', ape.x + 40, ape.y + 20, 0); bait.draw = bait.drawShadow = () => {}; bait.takeHit = () => {};
      sub = world.spawn('chicken', ape.x + 165, ape.y + 22, 1); sub.colorIdx = 0; }
  } else if (phase === 'sub') {
    const p = heard('chicken_peck', marks.sub);
    if (!flag.s1 && (p && vt > p.t + 0.25)) { flag.s1 = vt; notify('결제 실패 · 구독료 14,900원', '잔액 부족', { bad: true, dur: 9, sub: '내일 다시 결제할게요' }); shakeBal = vt; }
    if (flag.s1 && vt > flag.s1 + 1.9) go('end');
  } else if (phase === 'end') { if (pt > 2.4) done = true; }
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
  white = Math.max(0, white - DT / 0.28);
  // 드래곤 불꽃을 더 크게
  if (dragon) for (const p of dragon.flames) if (!p.big) { p.big = 1; p.size *= 1.75; if (p.vis) p.vis.size *= 1.75; }
  // 카메라: 주인공을 따라가되 부드럽게
  const foe = phase === 'chick' ? chicks : phase === 'dog' ? dogs : phase === 'rhino' ? [rhino] : phase === 'dragon' ? [dragon] : [];
  let tx = 190, ty = 590, z = 3;
  if (phase !== 'in') {
    const near = foe.filter((u) => u && u.alive && here(u) && Math.abs(u.x - ape.x) < (phase === 'dragon' ? 460 : 330)), n = near.length;
    const fx = n ? near.reduce((a, u) => a + u.x, 0) / n : ape.x, fy = n ? near.reduce((a, u) => a + u.y, 0) / n : ape.y;
    const w = flag.g3 ? 0 : flag.g2 ? 0.25 : phase === 'dragon' ? 0.5 : flag.r1 && phase === 'rhino' ? 0 : 0.35;
    tx = lerp(ape.x, fx, w); ty = lerp(ape.y, fy, w) - 50;
    z = phase === 'dragon' ? (flag.g3 ? 3.2 : flag.g2 ? 2.2 : flag.g1 ? 2.05 : dark > 0 ? 2.35 : 2.0) : phase === 'rhino' ? (flag.r1 && !flag.r2 ? 2.4 : 2.7) : 2.9;
  }
  if (phase === 'sub' || phase === 'end') { z = 4.1; tx = ape.x + 14; ty = ape.y - 6; }
  const k = 1 - Math.exp(-(phase === 'in' ? 6 : 4) * DT);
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
// 불을 뿜고 폭발하는 동안: 붉은 배경 + 만화 집중선
function heatBg() {
  if (!flag.g1 || phase !== 'dragon') return;
  const a = flag.g2 ? clamp(1 - (vt - flag.g2 - 0.45) / 0.5) : clamp((vt - flag.g1) / 0.1); if (a <= 0) return;
  const X = sx(ape.x) + 60, Y = sy(ape.y - 30);
  ctx.save(); ctx.globalAlpha = a;
  const g = ctx.createRadialGradient(X, Y, 80, X, Y, 1350); g.addColorStop(0, '#d8481f'); g.addColorStop(0.35, '#b02f1a'); g.addColorStop(0.75, '#7d1a14'); g.addColorStop(1, '#4d0d0d');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  const n = 34, step = Math.floor(vt * 20);
  ctx.fillStyle = 'rgba(255,190,110,.28)';
  for (let i = 0; i < n; i++) {
    const h = Math.abs(Math.sin((i + 1) * 91.7 + step * 13.3)), t = (i / n) * 6.2832 + h * 0.12, w = 0.012 + 0.03 * h, r0 = 420 + 260 * h;
    ctx.beginPath(); ctx.moveTo(X + Math.cos(t) * r0, Y + Math.sin(t) * r0); ctx.lineTo(X + Math.cos(t - w) * 2300, Y + Math.sin(t - w) * 2300); ctx.lineTo(X + Math.cos(t + w) * 2300, Y + Math.sin(t + w) * 2300); ctx.fill();
  }
  ctx.restore();
}
const sx = (x) => W / 2 + (x - cam.x) * cam.z, sy = (y) => 1010 + (y - cam.y) * cam.z;
function tag(txt, wx, wy, main, a = 1) {
  if (sx(wx) < -30 || sx(wx) > W + 30) return;
  const x = clamp(sx(wx), 90, W - 90), y = Math.max(570, sy(wy)); if (a <= 0) return;
  const s = main ? 50 : 42, w = wid(txt, s, 'P8') + 40, h = s + 26;
  ctx.save(); ctx.globalAlpha = a; rr(x - w / 2, y - h / 2, w, h, 16); ctx.fillStyle = main ? YEL : '#fff'; ctx.fill(); ctx.lineWidth = 4; ctx.strokeStyle = INK; ctx.stroke();
  text(txt, x, y + 2, s, 'P8', INK); ctx.restore();
}
const here = (u) => world.units.includes(u) || wait.units.includes(u);
const grp = (us, up) => { const l = us.filter((u) => u && u.alive && here(u)); if (!l.length) return null; return [l.reduce((s, u) => s + u.x, 0) / l.length, Math.min(...l.map((u) => u.y)) - up]; };
function render() {
  paper(); heatBg();
  const z = cam.z;
  ctx.setTransform(z, 0, 0, z, W / 2 - cam.x * z, 1010 - cam.y * z);
  // 첫 0.2초: 하늘에서 떨어지는 고릴라
  const drop = vt < 0.2 && phase === 'in' ? (1 - (vt / 0.2) ** 2) * 75 : 0;
  // 고릴라: 흰 외곽선으로 강조. 코뿔소 장면에선 코뿔소에 가리지 않게 맨 위에 그림
  const top = phase === 'rhino', body = (g, a) => {
    og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(0, 0, W, H); og.setTransform(g.getTransform()); og.translate(0, -drop - (ko ? ko.h : 0)); if (ko && ko.a) { og.translate(ape.x, ape.y - 32); og.rotate(ko.a); og.translate(-ape.x, 32 - ape.y); } og.lineCap = og.lineJoin = 'round';
    ape.constructor.prototype.draw.call(ape, og, a);
    const px = sx(ape.x), py = sy(ape.y - (ko ? ko.h : 0)) + (ko ? 60 : 0), R = 260 * (z / 2.4), o = 4, bx = Math.max(0, px - R) | 0, by = Math.max(0, py - 1.7 * R) | 0, bw = Math.min(W - bx, 2 * R) | 0, bh = Math.min(H - by, 2.2 * R) | 0;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.filter = `drop-shadow(${o}px 0 0 #fff) drop-shadow(-${o}px 0 0 #fff) drop-shadow(0 ${o}px 0 #fff) drop-shadow(0 -${o}px 0 #fff)`;
    g.drawImage(oc, bx, by, bw, bh, bx, by, bw, bh); g.restore();
  };
  ape.draw = top ? () => {} : body;
  const keep = world.units; world.units = keep.concat(phase === 'sub' || phase === 'end' ? [] : wait.units);
  for (const u of world.units) u.flash = 0;
  world.render(ctx, speed < 1 ? acc : 0, false);
  world.units = keep; if (top) body(ctx, speed < 1 ? acc : 0); delete ape.draw;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if ((dark > 0 || (flag.g1 && !flag.g2)) && phase === 'dragon') {
    const [mx, my] = mouth(), X = sx(mx), Y = sy(my), fire = flag.g1 && !flag.g2, q = fire ? 1 : dark;
    if (!fire) { const v = ctx.createRadialGradient(X, Y, 60, X, Y, 1300); v.addColorStop(0, 'rgba(40,8,0,0)'); v.addColorStop(0.35, `rgba(30,8,6,${0.5 * dark})`); v.addColorStop(1, `rgba(16,6,10,${0.82 * dark})`); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H); }
    ctx.save(); ctx.globalCompositeOperation = fire ? 'overlay' : 'screen';
    if (!flag.g2 && !fire) { const R = (fire ? 900 : 60 + 260 * dark) * (1 + 0.08 * Math.sin(vt * 60)), GX = fire ? (X + sx(ape.x)) / 2 : X, g = ctx.createRadialGradient(GX, Y, 0, GX, Y, R);
      g.addColorStop(0, `rgba(255,236,150,${q})`); g.addColorStop(0.25, `rgba(255,150,40,${0.8 * q})`); g.addColorStop(1, 'rgba(255,70,10,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, W, H); }
    ctx.restore();
  }
  if (white > 0) { ctx.fillStyle = `rgba(255,250,235,${white * 0.9})`; ctx.fillRect(0, 0, W, H); }
  // 이름표
  const quiet = phase === 'sub' || phase === 'end';
  let p;
  if (!quiet) {
    if (dragon && here(dragon)) tag('카드값', dragon.x + 50, dragon.y - 78 - (dragon.alt || 0)); 
    if ((p = grp([rhino], 82))) tag('월세', ...p);
    if ((p = grp(dogs, 48))) tag('배달비', ...p);
    if ((p = grp(chicks, 40))) tag('커피값', ...p);
  }
  if (ape.alive) tag('월급', ape.x, ape.y - 112 - drop, true);
  else if (!ko || ko.hit) tag('월급', ape.x, ape.y - (ko && ko.stars ? 84 : 62), true);
  if (sub) tag('구독료', sub.x + 38, sub.y - 8);
  // 말풍선
  if (vt >= say.t0 && vt < say.t1 && (ape.alive || ko)) {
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
// 그리기가 쓴 난수는 되돌림 → 어떤 프레임을 그리든 전투는 똑같음 (나눠서 동시에 렌더 가능)
const draw = () => { const k = sd; render(); sd = k; };
window.R = { ready: true, tick, render: draw, done: () => done, shot: (q) => cv.toDataURL('image/jpeg', q), info: () => ({ vt, phase, bal: Math.round(bal), ape: [ape.x | 0, ape.y | 0, ape.alive] }), marks, sfx };
