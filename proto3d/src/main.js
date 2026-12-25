import * as THREE from '../lib/three.module.min.js';
import { Sim } from './sim.js';
import { Fx } from './fx.js';
import { View } from './view.js';
import { makeStage } from './scene.js';
import * as SFX from './sfx.js';
const $ = (i) => document.getElementById(i), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), rnd = (a, b) => a + Math.random() * (b - a);

let R;
try { R = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true, powerPreference: 'high-performance' }); } catch { $('load').textContent = '이 브라우저에서는 3D(WebGL)를 켤 수 없어요. PC 크롬에서 열어 주세요.'; throw new Error('no webgl'); }
R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(42, 1, 0.3, 1200);
let ratio = Math.min(devicePixelRatio || 1, 2);
const size = () => { const w = $('c').clientWidth, h = $('c').clientHeight; R.setPixelRatio(ratio); R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
const fx = new Fx(scene), sim = new Sim(fx), stage = makeStage(scene, sim.B), view = new View(scene); SFX.S.cam = cam;
addEventListener('resize', size); size();

// --- 배치 ---
let army = { ape: 12, man: 125 }, placed = [];
function setup() {
  sim.clear(); fx.clear(); view.clear(); auto.u = null; follow = null;
  const block = (k, n, gap, x0, dir) => { const rows = Math.max(1, Math.round(Math.sqrt(n * (k === 'ape' ? 2.2 : 3.2)))), per = Math.min(rows, Math.floor((sim.B * 1.85) / gap)); for (let i = 0; i < n; i++) { const r = i % per, c = Math.floor(i / per), last = Math.min(per, n - c * per); sim.add(k, x0 + dir * c * gap + rnd(-0.15, 0.15) * gap, (r - (last - 1) / 2) * gap + rnd(-0.15, 0.15) * gap, (dir < 0 ? 1 : -1) * Math.PI / 2); } };
  block('ape', army.ape, 3.4, -14, -1); block('man', army.man, 1.45, 12, 1);
  for (const [k, x, z] of placed) sim.add(k, x, z, x < 0 ? Math.PI / 2 : -Math.PI / 2);
  let x0 = 0, x1 = 0, z1 = 6; for (const u of sim.units) { x0 = Math.min(x0, u.x); x1 = Math.max(x1, u.x); z1 = Math.max(z1, Math.abs(u.z)); }
  cv.t = { x: (x0 + x1) / 2, z: z1 * 0.25, yaw: 0.3, pit: 0.4, d: clamp((x1 - x0) * 0.8 + z1 * 0.75, 16, 115) };
  document.body.dataset.s = 'set'; hud();
}
function begin() { if (!sim.n.ape || !sim.n.man) return; SFX.init(); sim.on = true; document.body.dataset.s = 'fight'; auto.on = true; auto.t = 0; hud(); }

// --- 카메라 ---
const cv = { x: 1, z: 0, yaw: 0.3, pit: 0.4, d: 40, t: { x: 1, z: 0, yaw: 0.42, pit: 0.36, d: 34 } }, auto = { on: true, t: 0, u: null, w: 0 }; let follow = null;
const keys = new Set(); let drag = null;
const manual = () => { if (auto.on) { auto.on = false; auto.u = null; hud(); } };
const el = $('c');
el.addEventListener('contextmenu', (e) => e.preventDefault());
el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); drag = { x: e.clientX, y: e.clientY, b: e.button, m: 0 }; });
el.addEventListener('pointermove', (e) => {
  if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.m += Math.abs(dx) + Math.abs(dy); if (drag.m < 5) return;
  const t = cv.t; if (sim.on) manual();
  if (drag.b === 2 || e.shiftKey) { const k = t.d * 0.0016, c = Math.cos(t.yaw), s = Math.sin(t.yaw); follow = null; t.x -= (dx * c + dy * s) * k; t.z -= (-dx * s + dy * c) * k; } else { t.yaw -= dx * 0.005; t.pit = clamp(t.pit + dy * 0.004, 0.05, 1.45); }
});
el.addEventListener('pointerup', (e) => { const d = drag; drag = null; if (!d || d.m >= 5 || d.b) return; click(e); });
el.addEventListener('pointercancel', () => (drag = null));
el.addEventListener('wheel', (e) => { e.preventDefault(); if (sim.on) manual(); cv.t.d = clamp(cv.t.d * Math.exp(e.deltaY * 0.001), 4, 130); }, { passive: false });
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hitP = new THREE.Vector3();
let tool = 'ape';
function click(e) {
  const r = el.getBoundingClientRect(); ray.setFromCamera({ x: ((e.clientX - r.left) / r.width) * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }, cam); if (!ray.ray.intersectPlane(plane, hitP)) return;
  if (sim.on) { let b = null, bd = 3; for (const u of sim.units) if (u.alive) { const p = ray.ray.distanceToPoint(new THREE.Vector3(u.x, 1.1, u.z)); if (p < bd) { bd = p; b = u; } } if (b) { manual(); follow = b; cv.t.d = b.kind === 'ape' ? 9 : 6; cv.t.pit = 0.24; hud(); } return; }
  if (Math.abs(hitP.x) > sim.B || Math.abs(hitP.z) > sim.B) return;
  for (let i = 0; i < (tool === 'ape' ? 1 : 5); i++) { const x = hitP.x + (i ? rnd(-2, 2) : 0), z = hitP.z + (i ? rnd(-2, 2) : 0); placed.push([tool, x, z]); const u = sim.add(tool, x, z, x < 0 ? Math.PI / 2 : -Math.PI / 2); fx.puff(x, 0, z, tool === 'ape' ? 0.35 : 0.15, 5, 2); u.bobV = -2; } hud();
}
addEventListener('keydown', (e) => { if (/INPUT/.test(e.target.tagName) && e.target.type !== 'range') return; keys.add(e.code); if (e.code === 'Space') { e.preventDefault(); if (sim.on) togglePause(); else begin(); } if (e.code === 'KeyF') toggleSlow(); if (e.code === 'KeyC') $('auto').click(); if (e.code === 'KeyR') setup(); });
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => keys.clear());

// 자동 카메라: 한창 싸우는 고릴라 옆에 붙었다가 넓은 장면으로
function direct(dt) {
  auto.t -= dt; const u = auto.u;
  if (auto.t <= 0 || (u && !u.alive && (auto.end = (auto.end || 0) + dt) > 1.4)) {
    auto.end = 0; auto.w++; let cx = 0, cz = 0, n = 0, best = null, bs = -1;
    for (const a of sim.units) if (a.alive && a.kind === 'ape') { let c = 0; sim.near(a.x, a.z, 7, (o) => { if (o.kind === 'man') c++; }); const s = c + (a.act ? 3 : 0) + (a.running ? 2 : 0) + rnd(0, 4) - (a === u ? 5 : 0); if (s > bs) { bs = s; best = a; } }
    for (const a of sim.units) if (a.alive) { cx += a.x; cz += a.z; n++; }
    const wide = !best || (auto.w % 4 === 0 && sim.units.length > 30); auto.u = wide ? null : best; auto.t = wide ? 3.5 : 6;
    const d = wide ? clamp(16 + Math.sqrt(n) * 1.3, 20, 70) : rnd(9, 13), yaw = wide ? cv.yaw + 0.4 : (best.yaw + (Math.random() < 0.5 ? 1 : -1) * rnd(1.9, 2.6));
    Object.assign(cv.t, { yaw, pit: wide ? 0.42 : rnd(0.13, 0.3), d }); if (wide && n) { cv.t.x = cx / n; cv.t.z = cz / n; } if (auto.w > 1) { cv.yaw = yaw - 0.15; cv.pit = cv.t.pit; cv.d = d * 1.06; if (best && !wide) { cv.x = best.x; cv.z = best.z; } else { cv.x = cv.t.x; cv.z = cv.t.z; } }
  }
  cv.t.yaw += dt * 0.07; if (auto.u) { cv.t.x = auto.u.x; cv.t.z = auto.u.z; }
}
function camera(dt) {
  const t = cv.t, c = Math.cos(cv.yaw), s = Math.sin(cv.yaw), k = t.d * 0.9 * dt, f = (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0) - (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0), h = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  if (f || h) { if (sim.on) manual(); follow = null; t.x += (h * c + f * s) * k; t.z += (-h * s + f * c) * k; }
  if (keys.has('KeyQ')) t.yaw -= dt * 1.4; if (keys.has('KeyE')) t.yaw += dt * 1.4;
  if (sim.on && auto.on && !bench) direct(dt); else if (follow) { t.x = follow.x; t.z = follow.z; if (!follow.alive && follow.dead > 2.5) follow = null; } else if (!sim.on && !drag) t.yaw += dt * 0.03;
  t.x = clamp(t.x, -90, 90); t.z = clamp(t.z, -90, 90);
  const a = 1 - Math.exp(-dt * 7); for (const q of ['x', 'z', 'yaw', 'pit', 'd']) cv[q] += (t[q] - cv[q]) * a;
  const y = 1.25, sh = fx.shake, cp = Math.cos(cv.pit); cam.position.set(cv.x + Math.sin(cv.yaw) * cp * cv.d + rnd(-1, 1) * sh, Math.max(0.5, y + Math.sin(cv.pit) * cv.d + rnd(-1, 1) * sh), cv.z + Math.cos(cv.yaw) * cp * cv.d + rnd(-1, 1) * sh);
  cam.lookAt(cv.x, y, cv.z); cam.updateMatrixWorld();
  // 그림자는 보고 있는 곳만 또렷하게
  const r = clamp(cv.d * 1.15, 16, 105), L = stage.sun, g = (r * 2) / 2048 * 8, gx = Math.round(cv.x / g) * g, gz = Math.round(cv.z / g) * g, sc = L.shadow.camera; L.target.position.set(gx, 0, gz); L.target.updateMatrixWorld(); L.position.set(gx - 55, 90, gz + 38);
  if (Math.abs(sc.right - r) > r * 0.08) { sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.near = 1; sc.far = 260; sc.updateProjectionMatrix(); L.shadow.normalBias = r * 0.0016; }
}

// --- 진행 ---
let slow = false, pause = false, fpsT = 0, fpsN = 0, laggy = 0;
export function advance(real) {
  const dt = Math.min(real, 0.05) * (slow ? 0.22 : 1) * (pause ? 0 : 1);
  if (dt > 0) { const n = Math.ceil(dt / (1 / 58)); for (let i = 0; i < n; i++) sim.step(dt / n); }
  stage.tick(dt); camera(Math.min(real, 0.05)); fx.update(dt, sim, cam);
  const total = sim.units.length; view.lodK = total > 1200 ? 1.5 : 1;
  view.drawn = view.sync(sim, cam, dt, total > 1500 ? 4 : total > 500 ? 12 : 40);
}
export const render = () => R.render(scene, cam);
let last = 0;
function frame(now) {
  if (window.__stop) return; requestAnimationFrame(frame); const real = (now - last) / 1000; last = now; if (real > 1) return;
  try { advance(real); render(); } catch (e) { console.error(e); }
  if (bench) benchTick(real);
  fpsT += real; fpsN++; if (fpsT > 0.4) { $('fps').textContent = `${Math.round(fpsN / fpsT)} fps`; if (fpsN / fpsT < 32 && sim.on && !bench && !pause) { if (++laggy > 8 && ratio > 1) { ratio = Math.max(1, ratio - 0.5); laggy = 0; size(); } } else laggy = 0; fpsT = fpsN = 0; hud(true); }   // 계속 버벅이면 해상도를 낮춤
}

// --- 성능 재기: 양쪽을 늘려 가며 평균 프레임을 잼 ---
let bench = null;
const STEPS = [200, 400, 800, 1200, 1600, 2400, 3200, 4800];
function benchStart() { bench = { i: 0, t: 0, n: 0, res: [], keep: { ...army }, placed }; placed = []; pause = slow = false; $('res').hidden = true; benchNext(); }
function benchNext() { const n = STEPS[bench.i]; army = { ape: Math.round(n * 0.08), man: Math.round(n * 0.92) }; setup(); Object.assign(cv.t, { x: 0, z: 0, yaw: 0.4, pit: 0.5, d: 60 }); sim.on = true; document.body.dataset.s = 'bench'; bench.t = bench.n = 0; $('bt').textContent = `${n.toLocaleString()}마리로 재는 중`; }
function benchTick(dt) {
  bench.t += dt; if (bench.t < 1.5) return; bench.n++; if (bench.t < 5) return;
  const fps = bench.n / (bench.t - 1.5); bench.res.push([STEPS[bench.i], fps]); if (fps > 22 && ++bench.i < STEPS.length) return benchNext();
  const res = bench.res, ok = (f) => res.filter((r) => r[1] >= f).pop()?.[0]; army = bench.keep; placed = bench.placed; bench = null; setup();
  const a = ok(55), b = ok(28), f = (n) => n.toLocaleString() + '마리';
  $('rt').textContent = a ? `이 PC에서는 ${f(a)}까지 부드러워요` : b ? `이 PC에서는 ${f(b)}까지 할 만해요` : '이 PC에서는 200마리도 버거워요';
  $('rb').replaceChildren(...res.map(([n, q]) => { const r = document.createElement('tr'); for (const v of [f(n), `${Math.round(q)} fps`]) { const d = document.createElement('td'); d.textContent = v; r.append(d); } return r; })); $('res').hidden = false;
}

// --- 화면 ---
function hud(light) {
  $('na').textContent = sim.n.ape; $('nm').textContent = sim.n.man;
  if (sim.winner && document.body.dataset.s === 'fight') { document.body.dataset.s = 'end'; $('win').textContent = sim.winner === 'ape' ? '고릴라 승리' : sim.winner === 'man' ? '솔져 승리' : '무승부'; }
  if (light) return;
  $('ra').value = army.ape; $('rm').value = army.man; $('oa').textContent = army.ape; $('om').textContent = army.man;
  $('auto').setAttribute('aria-pressed', auto.on); $('slow').setAttribute('aria-pressed', slow); $('pause').setAttribute('aria-pressed', pause); $('snd').setAttribute('aria-pressed', SFX.S.on);
  for (const k of ['ape', 'man']) $('t' + k).setAttribute('aria-pressed', tool === k);
  for (const b of document.querySelectorAll('[data-p]')) b.setAttribute('aria-pressed', b.dataset.p === `${army.ape},${army.man}`);
}
const toggleSlow = () => { slow = !slow; hud(); }, togglePause = () => { pause = !pause; hud(); };
for (const b of document.querySelectorAll('[data-p]')) b.onclick = () => { const [a, m] = b.dataset.p.split(',').map(Number); army = { ape: a, man: m }; placed = []; setup(); };
$('ra').oninput = (e) => { army.ape = +e.target.value; setup(); }; $('rm').oninput = (e) => { army.man = +e.target.value; setup(); };
$('go').onclick = begin; for (const i of ['again', 'again2']) $(i).onclick = () => { pause = false; setup(); };
$('slow').onclick = toggleSlow; $('pause').onclick = togglePause; $('auto').onclick = () => { auto.on = !auto.on; auto.t = 0; follow = null; hud(); };
$('snd').onclick = () => { SFX.S.on = !SFX.S.on; hud(); }; $('tape').onclick = () => { tool = 'ape'; hud(); }; $('tman').onclick = () => { tool = 'man'; hud(); };
$('bench').onclick = benchStart; $('rc').onclick = () => ($('res').hidden = true);
document.addEventListener('click', (e) => e.target.closest('button')?.blur());

window.__g = { sim, view, fx, cv, cam, scene, R, advance, render, setup, begin, auto, set: (a, m) => { army = { ape: a, man: m }; placed = []; setup(); }, size, hud };
setup(); $('load').remove(); requestAnimationFrame((t) => { last = t; frame(t); });
