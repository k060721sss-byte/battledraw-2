// 숏츠 렌더 페이지: 시드 고정 전투를 고정 스텝(1/60초)으로 돌리고, 원하는 카메라로 1080x1920 프레임을 찍음
import { log as sfxLog } from './sfxrec.js';

function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const qs = new URLSearchParams(location.search);
const SEED = +(qs.get('seed') || 1);
const NCH = +(qs.get('n') || 100);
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
const apes = [];
for (let i = 0; i < NA; i++) apes.push(world.spawn('ape', 260 - (NA > 1 ? 40 : 0), world.bounds.y1 / 2 + (i - (NA - 1) / 2) * 240));
const ape = apes[0];
const cols = COLS, rows = NCH / 5 / cols;
for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
  world.place('chicken', 1020 + c * 85 * SP + (r % 2) * 30, world.bounds.y1 / 2 + (r - (rows - 1) / 2) * 105 * SP);
}

function meta() {
  let n = 0, near = 0, sx = 0, sy = 0;
  const R = 3 * ape.H;
  for (const u of world.units) if (u.type === 'chicken' && u.alive) {
    n++; sx += u.x; sy += u.y;
    if (Math.hypot(u.x - ape.x, (u.y - ape.y) * 1.5) < R) near++;
  }
  const na = apes.filter((a) => a.alive).length;
  return { step, n, near, na, hp: ape.alive ? ape.hp / ape.maxHp : 0, alive: apes.some((a) => a.alive), ax: ape.x, ay: ape.y - ape.H * 0.5, cx: n ? sx / n : ape.x, cy: n ? sy / n : ape.y };
}
function advance() { world.update(STEP); step++; globalThis.__gt = step * STEP; }
function stepTo(s) { while (step < s) advance(); }

// 끝까지 돌려 요약 (렌더 없음)
function analyze(max = 60 * 90) {
  const m = [];
  let end = null, endHold = 0;
  while (step < max) {
    advance();
    if (step % 6 === 0) m.push(meta());
    const mm = meta();
    if (!end && (!mm.alive || mm.n === 0)) end = { step, winner: mm.alive ? 'ape' : 'chicken', n: mm.n, na: mm.na, hp: mm.hp };
    if (end && ++endHold > 180) break;
  }
  return { seed: SEED, end, m, events: sfxLog.filter((e) => e.name === 'ape_slam').map((e) => e.t) };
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
function render(cam, alpha = 0, q = 0.9) {
  drawPaper(cam);
  ctx.setTransform(cam.z, 0, 0, cam.z, VW / 2 - cam.x * cam.z, VH / 2 - cam.y * cam.z);
  world.render(ctx, alpha, false);
  vignette();
  return cv.toDataURL('image/jpeg', q);
}

function unitPos(id) { const u = world.units.find((v) => v.id === id); return u ? { x: u.x, y: u.y - u.H * 0.5, alive: u.alive } : null; }
// 맨 앞(고릴라 쪽) 닭 id
function frontChicken() { let b = null; for (const u of world.units) if (u.type === 'chicken' && (!b || u.x < b.x)) b = u; return b.id; }
async function icon(type, size) { const { unitIcon } = await import('../../src/ui/icons.js'); return unitIcon(type, size); }
window.R = { ready: true, unitPos, frontChicken, icon, apeId: ape.id, stepTo, step: () => step, meta, analyze, render, sfx: () => sfxLog, apeH: ape.H };
