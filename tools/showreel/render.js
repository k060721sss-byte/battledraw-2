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
const { drawParticle } = await import('../../src/fx/effects.js');
const FX = await import('../../src/fx/effects.js');
world.placeFx = (x, y) => { sfxLog.push({ t: globalThis.__vt, name: 'place_viking', gain: 2, x }); FX.dust(world.particles, x, y, 12, 1.3); FX.slamRing(world.particles, x, y, 46); world.camera.shake(5); };   // 유닛을 놓는 순간
if (qs.get('dur')) sc.dur = +qs.get('dur');
if (qs.get('warm')) sc.warm = +qs.get('warm');
const refs = sc.setup(world, { rnd: (a, b) => a + Math.random() * (b - a) }) || {};

globalThis.__warm = true; globalThis.__vt = 0;
for (let t = 0; t < (sc.warm || 0) - 1e-6; t += 1 / FPS) { sc.tick?.(world, refs, t - sc.warm); world.update(1 / FPS); }
globalThis.__warm = false;

let f = 0, gt = 0, cam = null;
// 영상 한 프레임만큼 진행. 슬로모는 dt를 잘게 쪼개 진짜로 부드럽게, 빨리감기는 여러 번 나눠서
function advance() {
  const t = f / FPS, sp = sc.speed ? sc.speed(t) : 1, n = Math.max(1, Math.ceil(sp - 1e-6));
  globalThis.__vt = t;
  for (let i = 0; i < n; i++) { sc.tick?.(world, refs, gt); world.update(sp / n / FPS); gt += sp / n / FPS; }
  cam = sc.cam(t, world, refs); f++;   // 카메라도 프레임마다 한 번씩만 (따라가는 속도가 촬영 간격에 안 바뀌게)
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
// 주인공만 또렷하게: 나머지 전장은 흐리고 옅게 깔고, 주인공과 발밑 먼지를 그 위에 다시 그림
let soft = null;
function spotlight(k, heroes) {
  const M = ctx.getTransform(), hs = [...heroes].sort((a, b) => a.y - b.y), own = hs.map((h) => [h.draw, h.drawShadow]);
  for (const h of hs) h.draw = h.drawShadow = () => {};
  world.render(ctx, 1, false);
  hs.forEach((h, i) => { [h.draw, h.drawShadow] = own[i]; });
  soft ||= Object.assign(document.createElement('canvas'), { width: VW / 4, height: VH / 4 });
  const g = soft.getContext('2d'); g.filter = `blur(${2.2 * k}px)`; g.drawImage(cv, 0, 0, soft.width, soft.height);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = Math.min(1, k * 1.6); ctx.drawImage(soft, 0, 0, VW, VH);
  ctx.globalAlpha = 0.62 * k; ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, VW, VH); ctx.globalAlpha = 1;
  ctx.setTransform(M); ctx.translate(world.camera.ox, world.camera.oy);
  const near = (p) => p.on && hs.some((h) => Math.hypot(p.x - h.x, p.y - h.y) < 70), pool = world.particles.pool;
  for (const p of pool) if (p.layer === 'ground' && near(p)) drawParticle(ctx, p);
  for (const h of hs) h.drawShadow(ctx, 1);
  for (const h of hs) h.draw(ctx, 1);
  for (const p of pool) if (p.layer !== 'ground' && near(p)) drawParticle(ctx, p);
}
function render(q = 0.93, camOver) {
  const c = camOver || cam, z = c.z, r = c.r || 0;
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, VW, VH);
  const co = Math.cos(r) * z, si = Math.sin(r) * z;
  ctx.setTransform(co, si, -si, co, VW / 2 - c.x * co + c.y * si, VH / 2 - c.x * si - c.y * co);
  const R = Math.hypot(VW, VH) / 2 / z, g = 80, sx = world.camera.ox, sy = world.camera.oy;
  ctx.strokeStyle = '#e3dccb'; ctx.lineWidth = Math.min(3, Math.max(1.2, 1.67 * z)) / z; ctx.beginPath();
  for (let x = Math.floor((c.x - R) / g) * g; x <= c.x + R; x += g) { ctx.moveTo(x + sx, c.y - R); ctx.lineTo(x + sx, c.y + R); }
  for (let y = Math.floor((c.y - R) / g) * g; y <= c.y + R; y += g) { ctx.moveTo(c.x - R, y + sy); ctx.lineTo(c.x + R, y + sy); }
  ctx.stroke();
  const fo = sc.focus?.(Math.max(0, f - 1) / FPS, refs);
  if (fo && fo.k > 0.01) spotlight(fo.k, fo.heroes); else world.render(ctx, 1, false);
  vignette();
  return cv.toDataURL('image/jpeg', q);
}
const counts = () => { const o = {}; for (const u of world.units) if (u.alive) { const k = u.wraith ? 'wraith' : u.type; o[k] = (o[k] || 0) + 1; } return o; };
window.R = { ready: true, world, refs, advance, render, counts, frame: () => f, gt: () => gt, sfx: () => sfxLog, frames: Math.round(sc.dur * FPS) };
