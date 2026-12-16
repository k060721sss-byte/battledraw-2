// 숏츠 렌더 페이지: 시드 고정 전투를 고정 스텝(1/60초)으로 돌리고, 원하는 카메라로 1080x1920 프레임을 찍음
import { log as sfxLog } from './sfxrec.js';

function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const qs = new URLSearchParams(location.search);
const SEED = +(qs.get('seed') || 1);
const NCH = +(qs.get('n') || 100);
const BIG = qs.get('big') || 'ape', SMALL = qs.get('small') || 'chicken', PB = SMALL === 'dog' ? 3 : SMALL === 'chicken' ? 5 : 1;
Math.random = mulberry(SEED);
const { World } = await import('../../src/core/World.js');

const STEP = 1 / 60;
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
const VW = cv.width, VH = cv.height;
const world = new World();
world.teamMode = false; world.phase = 'fight';
const SP = +(qs.get('sp') || 1), COLS = +(qs.get('cols') || 4);
world.bounds = { x0: 0, y0: 0, x1: Math.max(1700, 1020 + COLS * 85 * SP + 250), y1: Math.max(1300, 650 * 2 * (NCH / 5 / COLS) / 10) };
world.midX = 750;
let step = 0;
globalThis.__gt = 0;

// 배치: 고릴라 왼쪽, 닭 100마리(5마리씩 20번) 오른쪽 덩어리
const NA = +(qs.get('apes') || 1);
const STAGE = qs.has('stage');
const apes = [];
const BX = +(qs.get('bx') || 260);
const apePos = (i) => [BX - (NA > 1 ? 40 : 0), world.bounds.y1 / 2 + (i - (NA - 1) / 2) * 240];
if (!STAGE) for (let i = 0; i < NA; i++) apes.push(world.spawn(BIG, ...apePos(i)));
const cols = COLS, rows = Math.ceil(NCH / PB / cols);
const batches = [];
for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) if (batches.length < NCH / PB) batches.push([1020 + c * 85 * SP + (r % 2) * 30, world.bounds.y1 / 2 + (r - (rows - 1) / 2) * 105 * SP]);
if (!STAGE && NCH < PB) for (let i = 0; i < NCH; i++) world.spawn(SMALL, 1020 + i * 40, world.bounds.y1 / 2 + (i - (NCH - 1) / 2) * 50);
else if (!STAGE) for (const b of batches) world.place(SMALL, ...b);
// 등장 연출용: 시간표대로 고릴라·닭 배치, 전투 AI 없이 대기 동작만
const FX = await import('../../src/fx/effects.js');
let stageT = 0, stageApe = 0, stageB = 0;
const sched = JSON.parse(qs.get('sched') || '{"apes":[0.45,0.97],"c0":1.18,"c1":2.5}');
function stageTo(t) {
  while (stageT < t - 1e-6) {
    stageT += STEP; globalThis.__gt = stageT;
    while (stageApe < NA && stageT >= sched.apes[stageApe]) {
      const [x, y] = apePos(stageApe);
      const u = world.spawn(BIG, x, y, 0); u.team = null;
      for (let k = 0; k < 8; k++) u.update(STEP);
      apes.push(u); stageApe++;
      FX.dust(world.particles, x, y, 16, 1.6); FX.slamRing(world.particles, x, y, 60); world.camera.shake(6);
      sfxLog.push({ t: stageT, name: 'place_ape', gain: 1.2, x });
    }
    const want = Math.min(batches.length, Math.floor(((stageT - sched.c0) / (sched.c1 - sched.c0)) * batches.length) + 1);
    while (stageB < want && stageT >= sched.c0) {
      world.place(SMALL, ...batches[stageB]);
      if (stageB % 3 === 0) sfxLog.push({ t: stageT, name: 'place_chicken', gain: 0.6, x: batches[stageB][0] });
      stageB++;
    }
    world.resolveOverlap();
    for (const u of world.units) if (u.type !== BIG) u.idleTick?.(STEP);
    world.particles.update(STEP); world.camera.update(STEP);
  }
}
const ape = apes[0] || { x: 0, y: 0, H: 84, alive: true, hp: 1, maxHp: 1 };

function meta() {
  const ape = apes[0] || { x: apePos(0)[0], y: apePos(0)[1], H: 84, alive: true, hp: 1, maxHp: 1 };
  let n = 0, near = 0, sx = 0, sy = 0;
  const R = 3 * ape.H;
  for (const u of world.units) if (u.type === SMALL && u.alive) {
    n++; sx += u.x; sy += u.y;
    if (Math.hypot(u.x - ape.x, (u.y - ape.y) * 1.5) < R) near++;
  }
  const na = apes.filter((a) => a.alive).length;
  const b2 = apes[1] || { x: apePos(1)[0], y: apePos(1)[1], H: 84, alive: true, hp: 1, maxHp: 1 };
  return { step, n, near, na, tossed: apes[0]?.hitSet?.size || 0, hp: ape.alive ? ape.hp / ape.maxHp : 0, alive: apes.some((a) => a.alive), bx: b2.x, by: b2.y - b2.H * 0.5, bAlive: b2.alive, hp2: b2.alive ? b2.hp / b2.maxHp : 0, ax: ape.x, ay: ape.y - ape.H * 0.5, cx: n ? sx / n : ape.x, cy: n ? sy / n : ape.y };
}
// 영상용 과장 연출(fling=배율): 코뿔소 돌진에 맞은 유닛을 공중으로 띄워 빙글 돌며 날아가게 그림.
// 그림만 바꾸고 시뮬레이션 위치·결과는 그대로라 승패·맞은 수는 실제 게임과 같음.
const FLING = +(qs.get('fling') || 0);
const flung = new Map();
function flingTrack() {
  if (!FLING) return;
  for (const r of apes) if (r.hitSet) for (const o of r.hitSet) if (!flung.has(o)) {
    const sd = Math.sign(o.y - r.y) || (Math.random() < 0.5 ? -1 : 1);
    const horn = Math.abs(o.y - r.y) < r.def.hornW * r.H + o.radius * 0.3;
    const up = (horn ? 1 : 0.55) * FLING * (360 + Math.random() * 220);
    flung.set(o, { t0: step, vz: up, vx: r.facing * (horn ? 1 : 0.35) * FLING * (120 + Math.random() * 90), vy: sd * (horn ? 0.4 : 1) * FLING * (60 + Math.random() * 50), spin: (Math.random() < 0.5 ? -1 : 1) * (9 + Math.random() * 8) * Math.min(1.5, FLING), bounce: 0 });
    wrapFling(o);
  }
}
function flingState(o) {
  const f = flung.get(o); if (!f) return null;
  // 탄도: 높이 z, 화면 x/y 오프셋, 회전. 한 번 통 튀고 멈춤
  const t = (step - f.t0) * STEP, g = 1500;
  const t1 = 2 * f.vz / g, v2 = f.vz * 0.32, t2 = 2 * v2 / g;
  let z = 0, k;
  if (t < t1) { z = f.vz * t - g * t * t / 2; k = t; }
  else if (t < t1 + t2) { const u = t - t1; z = v2 * u - g * u * u / 2; k = t1 + u * 0.5; }
  else k = t1 + t2 * 0.5;
  return { z, ox: f.vx * k, oy: f.vy * k, rot: f.spin * Math.min(t, t1) + (t > t1 ? f.spin * 0.3 * Math.min(t - t1, t2) : 0) };
}
function wrapFling(o) {
  if (o.__fling) return; o.__fling = true;
  const d = o.draw.bind(o), sh = o.drawShadow.bind(o);
  o.draw = (g, al) => {
    const s = flingState(o); if (!s) return d(g, al);
    const cx = o.x + s.ox, cy = o.y + s.oy - s.z - o.H * 0.5;
    g.save(); g.translate(cx, cy); g.rotate(s.rot); g.translate(-o.x, -o.y + o.H * 0.5); d(g, al); g.restore();
  };
  o.drawShadow = (g, al) => {
    const s = flingState(o); if (!s) return sh(g, al);
    g.save(); g.translate(s.ox, s.oy); sh(g, al); g.restore();
  };
}
// still: 작은 유닛이 처음 맞기 전까지 대열 그대로 서 있음(기습 연출). 첫 돌진이 끝나면 정상 AI
const STILL = qs.has('still');
function stillWrap() {
  if (!STILL) return;
  for (const u of world.units) if (u.type === SMALL && !u.__still) {
    u.__still = true; const up = u.update.bind(u);
    u.update = (dt) => {
      const r = apes[0], free = !r || !r.alive || (r.hitSet && r.hitSet.has(u)) || (r.chargeId > 1) || u.state === 'dying';
      if (free) return up(dt);
      u.time += dt; u.stateTime += dt; u.vx = u.vy = 0; u.integrate(dt); u.computePose(dt);
    };
  }
}
// 슬로모 보간: 보간 기능 없는 유닛(솔져 등)도 위치·공중 높이·회전을 이전 스텝과 섞어 그림. tossK = 영상용 공중 높이 과장 배율
const TOSSK = +(qs.get('tossK') || 1);
function snapPrev() { for (const u of world.units) { u._px = u.x; u._py = u.y; u._pz = u.airZ || 0; u._pr = u.airRot || 0; } }
function lerpIn(alpha) {
  const saved = [];
  for (const u of world.units) {
    if (u._px == null) continue;
    saved.push([u, u.x, u.y, u.airZ, u.airRot]);
    if (!u.interp) { u.x = u._px + (u.x - u._px) * alpha; u.y = u._py + (u.y - u._py) * alpha; }
    const z = u._pz + ((u.airZ || 0) - u._pz) * alpha;
    u.airZ = z * TOSSK; u.airRot = u._pr + ((u.airRot || 0) - u._pr) * alpha;
  }
  return () => { for (const [u, x, y, z, r] of saved) { u.x = x; u.y = y; u.airZ = z; u.airRot = r; } };
}
function advance() { stillWrap(); snapPrev(); world.update(STEP); step++; globalThis.__gt = step * STEP; flingTrack(); }
function stepTo(s) { while (step < s) advance(); }

// 끝까지 돌려 요약 (렌더 없음)
function analyze(max = 60 * 90) {
  const m = [];
  let end = null, endHold = 0;
  const deaths = [];
  while (step < max) {
    advance();
    for (const a of apes) if (!a.alive && !deaths.find((d) => d.id === a.id)) deaths.push({ id: a.id, t: step / 60, n: meta().n });
    if (step % 6 === 0) m.push(meta());
    const mm = meta();
    if (!end && (!mm.alive || mm.n === 0)) end = { step, winner: mm.alive ? 'ape' : 'chicken', n: mm.n, na: mm.na, hp: mm.hp };
    if (end && ++endHold > 180) break;
  }
  return { seed: SEED, end, deaths, m, events: sfxLog.filter((e) => e.name === 'ape_slam').map((e) => e.t) };
}

function drawPaper(cam) {
  const z = cam.z, x0 = cam.x - VW / 2 / z, y0 = cam.y - VH / 2 / z, x1 = cam.x + VW / 2 / z, y1 = cam.y + VH / 2 / z;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, VW, VH);
  ctx.setTransform(z, 0, 0, z, VW / 2 - cam.x * z, VH / 2 - cam.y * z);
  ctx.strokeStyle = '#e3dccb';
  ctx.lineWidth = Math.min(2.6, Math.max(1.2, 1.67 * z)) / z;
  ctx.beginPath();
  const g = 80;
  for (let x = Math.floor(x0 / g) * g; x <= x1; x += g) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
  for (let y = Math.floor(y0 / g) * g; y <= y1; y += g) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
  ctx.stroke();
}
let vig = null;
function vignette() {
  if (!vig) {
    vig = document.createElement('canvas'); vig.width = VW; vig.height = VH;
    const g = vig.getContext('2d');
    const v = g.createRadialGradient(VW / 2, VH / 2, VW * 0.45, VW / 2, VH / 2, VH * 0.62);
    v.addColorStop(0, 'rgba(120,100,60,0)'); v.addColorStop(1, 'rgba(120,100,60,.22)');
    g.fillStyle = v; g.fillRect(0, 0, VW, VH);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(vig, 0, 0);
}
// 영상 가독성 옵션: nob=검은 닭 빼기, outline=고릴라 흰 테두리, hpbar=고릴라 머리 위 체력 바(숫자 없음)
const NOB = qs.has('nob'), OUTLINE = qs.has('outline'), HPBAR = qs.has('hpbar');
const oc = document.createElement('canvas'); oc.width = VW; oc.height = VH; const og = oc.getContext('2d');
function wrapApe(a) {
  if (a.__wrapped || !OUTLINE) return;
  const d = a.draw.bind(a);
  // 고릴라만 따로 그린 뒤 한 번에 흰 테두리(drop-shadow) 필터 적용 — 도형마다 필터 걸면 너무 느림
  a.draw = (g, al) => {
    if (!a.alive) return d(g, al);
    const T = g.getTransform(), z = Math.hypot(T.a, T.b);
    const px = T.a * a.x + T.c * a.y + T.e, py = T.b * a.x + T.d * a.y + T.f, r = a.H * 2.2 * z;
    const bx = Math.max(0, Math.floor(px - r)), by = Math.max(0, Math.floor(py - r * 1.3)), bw = Math.min(VW - bx, Math.ceil(r * 2)), bh = Math.min(VH - by, Math.ceil(r * 1.9));
    og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(bx, by, bw, bh);
    og.setTransform(T); og.lineCap = 'round'; og.lineJoin = 'round';
    d(og, al);
    const o = 3;
    g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
    g.filter = `drop-shadow(${o}px 0 0 #fff) drop-shadow(-${o}px 0 0 #fff) drop-shadow(0 ${o}px 0 #fff) drop-shadow(0 -${o}px 0 #fff) drop-shadow(0 5px 7px rgba(40,30,10,.45))`;
    if (bw > 0 && bh > 0) g.drawImage(oc, bx, by, bw, bh, bx, by, bw, bh); g.restore();
  };
  a.__wrapped = true;
}
function hpBar(cam, alpha) {
  for (const a of apes) {
    if (!a.alive) continue;
    const { ox, oy } = a.interp(alpha);
    const x = a.x + ox, y = a.y + oy - a.H * 1.45, w = 64, h = 7, k = Math.max(0, a.hp / a.maxHp);
    ctx.save();
    ctx.lineWidth = 2.5 / cam.z * 1.6;
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.strokeStyle = '#1c1c1f';
    ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = k > 0.5 ? '#3fb950' : k > 0.25 ? '#f2b400' : '#e5483a';
    ctx.beginPath(); ctx.roundRect(x - w / 2 + 1.2, y - h / 2 + 1.2, Math.max(0, (w - 2.4) * k), h - 2.4, (h - 2.4) / 2); ctx.fill();
    ctx.restore();
  }
}
function render(cam, alpha = 0, q = 0.9) {
  drawPaper(cam);
  if (NOB) for (const u of world.units) if (u.type === SMALL && u.colorIdx % 3 === 2) u.colorIdx = u.id % 2;
  for (const a of apes) wrapApe(a);
  ctx.setTransform(cam.z, 0, 0, cam.z, VW / 2 - cam.x * cam.z, VH / 2 - cam.y * cam.z);
  const undo = lerpIn(alpha);
  world.render(ctx, alpha, false);
  undo();
  if (HPBAR) hpBar(cam, alpha);
  vignette();
  return cv.toDataURL('image/jpeg', q);
}

function unitPos(id) { const u = world.units.find((v) => v.id === id); return u ? { x: u.x, y: u.y - u.H * 0.5, alive: u.alive } : null; }
// 맨 앞(고릴라 쪽) 닭 id
function frontChicken() { let b = null; for (const u of world.units) if (u.type === SMALL && (!b || u.x < b.x)) b = u; return b.id; }
async function icon(type, size) { const { unitIcon } = await import('../../src/ui/icons.js'); return unitIcon(type, size); }
window.R = { ready: true, world, apes, stageTo, unitPos, frontChicken, icon, apeId: ape.id, stepTo, step: () => step, meta, analyze, render, sfx: () => sfxLog, apeH: ape.H };
