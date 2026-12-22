// 쇼릴 촬영 페이지: ?scene=<id> 장면을 시드 고정으로 돌리며 1080x1920 프레임을 찍음
import { log as sfxLog } from './sfxrec.js';
import { SCENES } from './scenes.js';

function mulberry(a) {
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const qs = new URLSearchParams(location.search);
const sc = SCENES.find((s) => s.id === qs.get('scene'));
Math.random = mulberry(+(qs.get('seed') || sc.seed || 1));   // 게임 모듈을 불러오기 전에 바꿔야 그림용 난수도 고정됨
const { World } = await import('../../src/core/World.js');

const FPS = 60;
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
const VW = cv.width, VH = cv.height;
const world = new World();
world.phase = 'fight';
world.bounds = { x0: 0, y0: 0, x1: 3000, y1: 3000, ...sc.bounds };
world.midX = 1500;
world.drawTeamRing = () => {};   // 편 구분 고리는 게임 UI라 영상에선 숨김
const FX = await import('../../src/fx/effects.js');
world.dropHelmet = (x, y) => { const p = FX.helmetProp(world.particles, x, y, 0, 0, '#5a6b3a'); if (p) Object.assign(p, { rot: Math.random() - 0.5, rotVel: 0, vz: 0, vy: 0 }); };   // 전쟁이 끝난 자리의 헬멧
if (qs.get('dur')) sc.dur = +qs.get('dur');
if (qs.get('warm')) sc.warm = +qs.get('warm');
const refs = sc.setup(world, { rnd: (a, b) => a + Math.random() * (b - a) }) || {};

globalThis.__warm = true; globalThis.__vt = 0;
for (let t = 0; t < (sc.warm || 0) - 1e-6; t += 1 / FPS) { sc.tick?.(world, refs, t - sc.warm); world.update(1 / FPS); }
globalThis.__warm = false;

let f = 0, gt = 0;
// 영상 한 프레임만큼 진행. 슬로모는 dt를 잘게 쪼개 진짜로 부드럽게, 빨리감기는 여러 번 나눠서
function advance() {
  const t = f / FPS, sp = sc.speed ? sc.speed(t) : 1, n = Math.max(1, Math.ceil(sp - 1e-6));
  globalThis.__vt = t;
  for (let i = 0; i < n; i++) { sc.tick?.(world, refs, gt); world.update(sp / n / FPS); gt += sp / n / FPS; }
  f++;
}

let vig = null;
function vignette() {
  if (!vig) {
    vig = document.createElement('canvas'); vig.width = VW; vig.height = VH;
    const g = vig.getContext('2d'), v = g.createRadialGradient(VW / 2, VH / 2, VW * 0.5, VW / 2, VH / 2, VH * 0.62);
    v.addColorStop(0, 'rgba(90,70,40,0)'); v.addColorStop(1, 'rgba(90,70,40,.30)');
    g.fillStyle = v; g.fillRect(0, 0, VW, VH);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(vig, 0, 0);
}
function render(q = 0.93, camOver) {
  const c = camOver || sc.cam(Math.max(0, f - 1) / FPS, world, refs), z = c.z, r = c.r || 0;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, VW, VH);
  const co = Math.cos(r) * z, si = Math.sin(r) * z;
  ctx.setTransform(co, si, -si, co, VW / 2 - c.x * co + c.y * si, VH / 2 - c.x * si - c.y * co);
  const R = Math.hypot(VW, VH) / 2 / z, g = 80, sx = world.camera.ox, sy = world.camera.oy;
  ctx.strokeStyle = '#e3dccb'; ctx.lineWidth = Math.min(3, Math.max(1.2, 1.67 * z)) / z; ctx.beginPath();
  for (let x = Math.floor((c.x - R) / g) * g; x <= c.x + R; x += g) { ctx.moveTo(x + sx, c.y - R); ctx.lineTo(x + sx, c.y + R); }
  for (let y = Math.floor((c.y - R) / g) * g; y <= c.y + R; y += g) { ctx.moveTo(c.x - R, y + sy); ctx.lineTo(c.x + R, y + sy); }
  ctx.stroke();
  world.render(ctx, 1, false);
  vignette();
  return cv.toDataURL('image/jpeg', q);
}
const counts = () => { const o = {}; for (const u of world.units) if (u.alive) { const k = u.wraith ? 'wraith' : u.type; o[k] = (o[k] || 0) + 1; } return o; };
window.R = { ready: true, world, refs, advance, render, counts, frame: () => f, gt: () => gt, sfx: () => sfxLog, frames: Math.round(sc.dur * FPS) };
