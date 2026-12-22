// 숏츠 렌더 페이지 (드래곤 1마리 vs 닭 n마리). 게임의 결정론 난수를 그대로 써서 dragon-sim.mjs 와 같은 시드 = 같은 결과
import { log as sfxLog } from './sfxrec.js';
import { setup, STEP } from './dragon-setup.js';
import { simRun } from '../../src/core/rng.js';

const qs = new URLSearchParams(location.search);
const cv = document.getElementById('c'), ctx = cv.getContext('2d');
const VW = cv.width, VH = cv.height;
const { world, dragon } = setup(+(qs.get('n') || 7), +(qs.get('seed') || 1));
world.drawTeamRings = () => {}; world.drawMidLine = () => {}; world.drawHpBar = () => {};   // 영상엔 팀 표시 없음, 체력 바는 따로 크게
let step = 0;
globalThis.__gt = 0;
function stepTo(s) { while (step < s) { simRun(() => world.update(STEP)); step++; globalThis.__gt = step * STEP; } }

function meta() {
  let n = 0, sx = 0, sy = 0;
  for (const u of world.units) if (u.type === 'chicken' && u.alive) { n++; sx += u.x; sy += u.y; }
  const x = dragon.x, y = dragon.y - dragon.H * 0.7 - (dragon.alt || 0) * 0.7;
  return { step, n, na: dragon.alive ? 1 : 0, hp: dragon.alive ? dragon.hp / dragon.maxHp : 0, alive: dragon.alive, ax: x, ay: y, bx: x, by: y, cx: n ? sx / n : x, cy: n ? sy / n : y };
}

function drawPaper(cam) {
  const z = cam.z, x0 = cam.x - VW / 2 / z, y0 = cam.y - VH / 2 / z, x1 = cam.x + VW / 2 / z, y1 = cam.y + VH / 2 / z;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, VW, VH);
  ctx.setTransform(z, 0, 0, z, VW / 2 - cam.x * z, VH / 2 - cam.y * z);
  ctx.strokeStyle = '#e3dccb'; ctx.lineWidth = Math.min(2.6, Math.max(1.2, 1.67 * z)) / z;
  ctx.beginPath();
  const g = 80;
  for (let x = Math.floor(x0 / g) * g; x <= x1; x += g) { ctx.moveTo(x, y0); ctx.lineTo(x, y1); }
  for (let y = Math.floor(y0 / g) * g; y <= y1; y += g) { ctx.moveTo(x0, y); ctx.lineTo(x1, y); }
  ctx.stroke();
}
const vig = document.createElement('canvas'); vig.width = VW; vig.height = VH;
{
  const g = vig.getContext('2d'), v = g.createRadialGradient(VW / 2, VH / 2, VW * 0.45, VW / 2, VH / 2, VH * 0.62);
  v.addColorStop(0, 'rgba(120,100,60,0)'); v.addColorStop(1, 'rgba(120,100,60,.22)');
  g.fillStyle = v; g.fillRect(0, 0, VW, VH);
}
// 드래곤만 따로 그린 뒤 흰 테두리를 한 번에 입힘 (닭 떼 속에서도 잘 보이게)
const oc = document.createElement('canvas'); oc.width = VW; oc.height = VH; const og = oc.getContext('2d');
const drawRaw = dragon.draw.bind(dragon);
dragon.draw = (g, al) => {
  const T = g.getTransform();
  og.setTransform(1, 0, 0, 1, 0, 0); og.clearRect(0, 0, VW, VH); og.setTransform(T);
  const fl = dragon.flash; dragon.flash = 0; drawRaw(og, al); dragon.flash = fl;   // 쪼일 때 하얗게 깜빡이는 효과는 영상에서 뺌
  g.save(); g.setTransform(1, 0, 0, 1, 0, 0);
  const o = 3;
  g.filter = `drop-shadow(${o}px 0 0 #fff) drop-shadow(-${o}px 0 0 #fff) drop-shadow(0 ${o}px 0 #fff) drop-shadow(0 -${o}px 0 #fff)`;
  g.drawImage(oc, 0, 0); g.restore();
};
function hpBar(z, alpha) {
  if (!dragon.alive) return;
  const { ox, oy } = dragon.interp(alpha), k = Math.max(0.05, dragon.hp / dragon.maxHp);   // 살아 있으면 끝이 조금은 보이게
  const w = 260 / z, h = 26 / z, b = 5 / z, x = dragon.x + ox, y = dragon.y + oy - (dragon.alt || 0) - dragon.H * 3;
  ctx.fillStyle = '#fff'; ctx.strokeStyle = '#1c1c1f'; ctx.lineWidth = b;
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = k > 0.5 ? '#3fb950' : k > 0.25 ? '#f2b400' : '#e5483a';
  if (k > 0.01) { ctx.beginPath(); ctx.roundRect(x - w / 2 + b / 2, y - h / 2 + b / 2, (w - b) * k, h - b, (h - b) / 2); ctx.fill(); }
}
function render(cam, alpha = 0, q = 0.9) {
  drawPaper(cam);
  // 화면 밖 닭은 그리지 않음 (수천 마리일 때 속도)
  const all = world.units, mx = VW / 2 / cam.z + 60, my = VH / 2 / cam.z + 80;
  world.units = all.filter((u) => u === dragon || (Math.abs(u.x - cam.x) < mx && Math.abs(u.y - cam.y) < my));
  world.render(ctx, alpha, false);
  world.units = all;
  hpBar(cam.z, alpha);
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(vig, 0, 0);
  return cv.toDataURL('image/jpeg', q);
}
async function icon(type, size) { const { unitIcon } = await import('../../src/ui/icons.js'); return unitIcon(type, size); }
window.R = { ready: true, stepTo, meta, render, icon, sfx: () => sfxLog, dragon };
