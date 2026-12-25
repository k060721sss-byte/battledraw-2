import { World, TEAMS } from './core/World.js';
import { DEFS } from './units/defs.js';
import { createPalette } from './ui/Palette.js';
import { unitIcon } from './ui/icons.js';
import { createHud } from './ui/Counter.js';
import { tr, applyStaticLang } from './lang.js';
applyStaticLang();   // index.html의 고정 글자를 현재 언어로
import * as SFX from './audio/Sfx.js';
import { createCost } from './mode/cost.js';
import { createResult } from './mode/result.js';
import { linkFor, readHash, shareLink, toast } from './mode/share.js';
import { createOnline } from './mode/online.js';
import { simRun } from './core/rng.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const world = new World();
let W = 0, H = 0, dpr = 1;
// 그림 해상도: 기기 배율 그대로(최대 3). 렉이 생길 때만 자동으로 낮추고 여유 생기면 되돌림
const DPR_MAX = Math.min(3, window.devicePixelRatio || 1);
let quality = 1;   // 1 = 원래 해상도, 낮을수록 가벼움 (배율 1 아래로는 안 내림)
// 화면 배율: 유닛을 작게 보이게 (월드 좌표 = 화면 좌표 / ZOOM)
const ZOOM = 0.6;
let SW = 0, SH = 0;
// 화면에서 전투 영역이 시작하는 위치(월드 단위). 온라인 대전은 두 기기가 같은 크기의 영역(arena)을 쓰고 화면 가운데에 놓음
const view = { x: 0, y: 0 };
let arena = null, natural = { x0: 0, y0: 0, x1: 800, y1: 600 };

function resize() {
  dpr = Math.max(1, DPR_MAX * quality);
  // 캔버스가 실제로 보이는 크기 기준. (폰에선 100vh가 주소창 높이만큼 innerHeight보다 커서, 섞어 쓰면 그림이 늘어나 터치 위치와 어긋남)
  SW = canvas.clientWidth || window.innerWidth; SH = canvas.clientHeight || window.innerHeight;
  canvas.width = SW * dpr; canvas.height = SH * dpr;
  W = SW / ZOOM; H = SH / ZOOM;
  // 노치/다이내믹 아일랜드/홈바 안전영역만큼 전투 영역을 안쪽으로 (모바일은 카운터 줄도 상단에 있음)
  const si = safeInsets();
  const mobile = window.matchMedia('(max-width: 700px), (max-height: 500px)').matches;
  // 태블릿은 카운터가 위쪽에 있으므로(index.html의 태블릿 배치) 그만큼 위를 비움
  const tablet = window.matchMedia('(min-width: 701px) and (max-width: 1100px) and (min-height: 501px)').matches;
  // 모바일은 화면이 작으니 여백을 줄여 배치 영역을 넓게 (가로로 눕히면 위쪽을 조금 더)
  const top = (mobile ? (SH < 500 ? 98 : 110) : tablet ? 196 : 110) + si.top, bottom = (mobile ? (SW <= 520 ? 88 : 62) : 90) + si.bottom, side = mobile ? 16 : 30;
  natural = { x0: (side + si.left) / ZOOM, y0: top / ZOOM, x1: W - (side + si.right) / ZOOM, y1: H - bottom / ZOOM };
  applyArena();
}
function applyArena() {
  if (!arena) { world.bounds = natural; world.midX = W / 2; view.x = view.y = 0; return; }
  world.bounds = { x0: 0, y0: 0, x1: arena.w, y1: arena.h };
  world.midX = arena.w / 2;
  view.x = (natural.x0 + natural.x1 - arena.w) / 2;
  view.y = (natural.y0 + natural.y1 - arena.h) / 2;
}
function safeInsets() {
  const d = document.createElement('div');
  d.style.cssText = 'position:fixed;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top,0px) env(safe-area-inset-right,0px) env(safe-area-inset-bottom,0px) env(safe-area-inset-left,0px)';
  document.body.appendChild(d);
  const c = getComputedStyle(d), r = { top: parseFloat(c.paddingTop) || 0, right: parseFloat(c.paddingRight) || 0, bottom: parseFloat(c.paddingBottom) || 0, left: parseFloat(c.paddingLeft) || 0 };
  d.remove();
  return r;
}
// 바닥: 종이 지도 느낌 (옅은 모눈 + 가장자리 어둡게)
const paper = document.createElement('canvas');
function buildPaper() {
  paper.width = SW * dpr; paper.height = SH * dpr;
  const g = paper.getContext('2d'); g.scale(dpr, dpr);
  g.fillStyle = '#f4f0e6'; g.fillRect(0, 0, SW, SH);
  g.strokeStyle = '#e6e0d0'; g.lineWidth = 1; g.beginPath();
  for (let x = 0; x <= SW; x += 48) { g.moveTo(x + .5, 0); g.lineTo(x + .5, SH); }
  for (let y = 0; y <= SH; y += 48) { g.moveTo(0, y + .5); g.lineTo(SW, y + .5); }
  g.stroke();
  const v = g.createRadialGradient(SW / 2, SH / 2, Math.min(SW, SH) * .35, SW / 2, SH / 2, Math.max(SW, SH) * .75);
  v.addColorStop(0, 'rgba(120,100,60,0)'); v.addColorStop(1, 'rgba(120,100,60,.2)');
  g.fillStyle = v; g.fillRect(0, 0, SW, SH);
}
window.addEventListener('resize', () => { resize(); buildPaper(); });
// 주소창이 접히거나 펴질 때 resize 이벤트 없이 캔버스 크기만 바뀌는 경우도 따라감
if (window.ResizeObserver) new ResizeObserver(() => { if (canvas.clientWidth !== SW || canvas.clientHeight !== SH) { resize(); buildPaper(); } }).observe(canvas);
// 모바일에서 앱 전환·메모리 부족 시 캔버스 내용이 날아가면(context lost) 바닥이 투명해져 잔상이 남음 → 다시 그림
paper.addEventListener('contextrestored', buildPaper);
canvas.addEventListener('contextrestored', buildPaper);
document.addEventListener('visibilitychange', () => { if (!document.hidden) buildPaper(); });
resize();
buildPaper();

// --- 설정 / 디버그 ---
// 배포 빌드에선 디버그 UI 숨김 (주소 끝에 ?debug 붙이면 보임)
const DEV = import.meta.env.DEV || new URLSearchParams(location.search).has('debug');
const opts = { debug: false, slow: false };
let tool = 'soldier', prevTool = 'soldier', eraseBtn = null, palEl = null;
createPalette(document.getElementById('palette'), [
  { label: tr('사람'), items: [{ id: 'soldier', label: tr('솔져'), icon: unitIcon('soldier', 40) }, { id: 'tanker', label: tr('방패병'), icon: unitIcon('tanker', 40) }, { id: 'grenadier', label: tr('수류탄병'), icon: unitIcon('grenadier', 40) }, { id: 'viking', label: tr('바이킹'), icon: unitIcon('viking', 40) }, { id: 'ballista', label: tr('대형 석궁병'), icon: unitIcon('ballista', 40) }] },
  { label: tr('동물'), items: [{ id: 'ape', label: tr('고릴라'), icon: unitIcon('ape', 40) }, { id: 'rhino', label: tr('코뿔소'), icon: unitIcon('rhino', 40) }, { id: 'dog', label: tr('들개'), icon: unitIcon('dog', 40) }, { id: 'chicken', label: tr('닭'), icon: unitIcon('chicken', 40) }, { id: 'eagle', label: tr('독수리'), icon: unitIcon('eagle', 40) }] },
  { label: tr('신화'), items: [{ id: 'dragon', label: tr('드래곤'), icon: unitIcon('dragon', 40) }, { id: 'soulmage', label: tr('영혼 주술사'), icon: unitIcon('soulmage', 40) }] },
  ...(DEV ? [{ label: tr('도구'), items: [{ id: 'dummy', label: tr('허수아비') }, { id: 'hit', label: tr('때리기') }] }] : []),
], (id) => { tool = id; prevTool = id; setErase(false); });

// 지우개 / 전체 비우기 (작은 아이콘 버튼)
palEl = document.getElementById('palette');
const tools2 = document.createElement('div'); tools2.className = 'tools2';
const ICON = {
  erase: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8.5 19.5 3.8 14.8a1.6 1.6 0 0 1 0-2.3l8.4-8.4a1.6 1.6 0 0 1 2.3 0l5.7 5.7a1.6 1.6 0 0 1 0 2.3L12 19.5"/><path d="M8.5 19.5H21M7 9l8 8"/></svg>',
  clear: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.2a1.6 1.6 0 0 0 1.6 1.4h6.8a1.6 1.6 0 0 0 1.6-1.4L18 7M9 7V4.6A.6.6 0 0 1 9.6 4h4.8a.6.6 0 0 1 .6.6V7"/></svg>',
};
eraseBtn = document.createElement('button'); eraseBtn.innerHTML = ICON.erase; eraseBtn.dataset.tip = tr('지우개'); eraseBtn.setAttribute('aria-label', tr('지우개'));
const clearBtn = document.createElement('button'); clearBtn.innerHTML = ICON.clear; clearBtn.dataset.tip = tr('전체 비우기'); clearBtn.setAttribute('aria-label', tr('전체 비우기'));
const sndBtn = document.createElement('button');
const SND = {
  on: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/></svg>',
  off: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5"/></svg>',
};
function syncSnd() { const m = SFX.isMuted(); sndBtn.innerHTML = m ? SND.off : SND.on; sndBtn.dataset.tip = tr(m ? '소리 켜기' : '소리 끄기'); sndBtn.setAttribute('aria-label', sndBtn.dataset.tip); }
sndBtn.onclick = (e) => { SFX.unlock(e); SFX.setMuted(!SFX.isMuted()); syncSnd(); };
syncSnd();
tools2.append(eraseBtn, clearBtn, sndBtn);
const sep2 = document.createElement('i');
palEl.append(sep2, tools2);
function setErase(on) {
  if (!eraseBtn) return;
  eraseBtn.classList.toggle('on', on); palEl.classList.toggle('erasing', on);
  canvas.style.cursor = on ? 'cell' : '';
  tool = on ? 'erase' : prevTool;
}
eraseBtn.onclick = () => setErase(tool !== 'erase');
clearBtn.onclick = () => {
  if (online.active) { if (online.canEdit(online.myTeam === 0 ? world.bounds.x0 : world.bounds.x1)) for (const u of world.units) if (u.team === online.myTeam) u.remove = true; return; }
  world.clear();
};

const dbg = document.getElementById('debug');
if (!DEV) { dbg.style.display = 'none'; document.getElementById('help').style.display = 'none'; }
dbg.innerHTML = `
  <b>디버그</b>
  <label>착지점 표시 [D]<input type="checkbox" id="o-debug"></label>
  <label>슬로모션 0.25x [S]<input type="checkbox" id="o-slow"></label>
  <label>스프링 f <span id="v-f"></span><input type="range" id="o-f" min="0.5" max="6" step="0.1"></label>
  <label>스프링 z <span id="v-z"></span><input type="range" id="o-z" min="0.1" max="1.5" step="0.05"></label>
  <label>팔꿈치 한계 <span id="v-e"></span><input type="range" id="o-e" min="5" max="120" step="5"></label>
  <div class="row"><button id="b-1">1:3 테스트</button><button id="b-s">고릴라 vs 솔져</button><button id="b-20">20 vs 20</button><button id="b-100">100마리</button><button id="b-t">탱커 vs 솔져</button><button id="b-ta">탱커 vs 고릴라</button><button id="b-v">바이킹 vs 솔져</button><button id="b-vt">바이킹 vs 탱커</button><button id="b-va">바이킹 vs 고릴라</button><button id="b-r">코뿔소 vs 솔져</button><button id="b-rt">코뿔소 vs 탱커</button><button id="b-ra">코뿔소 vs 고릴라</button><button id="b-d">드래곤 vs 솔져</button><button id="b-da">드래곤 vs 고릴라</button><button id="b-clr">지우기</button></div>`;
const $ = (id) => document.getElementById(id);
const sp = DEFS.ape.spring;
$('o-f').value = sp.f; $('o-z').value = sp.z;
const showSpring = () => { $('v-f').textContent = sp.f.toFixed(1); $('v-z').textContent = sp.z.toFixed(2); };
showSpring();
$('o-f').oninput = (e) => { sp.f = +e.target.value; showSpring(); };
$('o-z').oninput = (e) => { sp.z = +e.target.value; showSpring(); };
$('o-e').value = DEFS.ape.elbowMax; $('v-e').textContent = DEFS.ape.elbowMax + '°';
$('o-e').oninput = (e) => { DEFS.ape.elbowMax = +e.target.value; $('v-e').textContent = e.target.value + '°'; };
$('o-debug').onchange = (e) => (opts.debug = e.target.checked);
$('o-slow').onchange = (e) => (opts.slow = e.target.checked);
$('b-1').onclick = () => scene1();
$('b-s').onclick = () => sceneSoldier(2, 10);
$('b-20').onclick = () => sceneN(20, 20);
$('b-100').onclick = () => sceneN(100, 30);
$('b-t').onclick = () => sceneTanker(4, 10);
$('b-ta').onclick = () => sceneTanker(6, 0, 1);
$('b-v').onclick = () => sceneVs('viking', 5, 'soldier', 10);
$('b-vt').onclick = () => sceneVs('viking', 5, 'tanker', 4);
$('b-va').onclick = () => sceneVs('viking', 6, 'ape', 1);
$('b-r').onclick = () => sceneVs('rhino', 2, 'soldier', 12);
$('b-rt').onclick = () => sceneVs('rhino', 2, 'tanker', 4);
$('b-ra').onclick = () => sceneVs('rhino', 1, 'ape', 2);
$('b-d').onclick = () => sceneVs('dragon', 1, 'soldier', 14);
$('b-da').onclick = () => sceneVs('dragon', 1, 'ape', 2);
$('b-clr').onclick = () => world.clear();

// 일시정지 / 속도 (스페이스바 = 일시정지 토글)
let paused = false, speed = 1;
const ctl = $('ctl'), pauseBtn = $('c-pause'), timerEl = $('c-time');
const speedBtn = $('c-speed');
function syncCtl() {
  pauseBtn.classList.toggle('on', paused);
  speedBtn.textContent = `${speed}×`;
  speedBtn.classList.toggle('on', speed !== 1);
}
function setPaused(v) { paused = v; syncCtl(); }
pauseBtn.onclick = () => setPaused(!paused);
speedBtn.onclick = () => { speed = speed === 1 ? 2 : 1; syncCtl(); };
syncCtl();
window.addEventListener('keydown', (e) => {
  if (e.code !== 'Space' || e.repeat) return;
  const t = e.target;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA')) return;
  e.preventDefault();
  if (document.activeElement && document.activeElement.tagName === 'BUTTON') document.activeElement.blur();
  setPaused(!paused);
});

// 전투 타이머 + 팀전 시작 버튼
const startBtn = $('b-start');
world.autoStart = DEV;
startBtn.onclick = () => { if (online.active) { if (online.state === 'ready') online.unready(); else online.ready(); return; } setPaused(false); world.start(); result.onStart(); };
let timerSig = '';
const fmt = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function updateTimer() {
  const prep = online.prepLeft();   // 온라인: 배치 남은 시간
  const left = prep != null ? prep : result.timeLeft();   // 잉크 모드: 남은 시간(3분)으로 표시
  const t = left == null ? fmt(world.time) : fmt(Math.ceil(left));
  const hurry = left != null && left <= 10 && (prep != null || world.phase !== 'prep');
  if (t !== timerSig || hurry !== timerEl.classList.contains('hurry')) { timerSig = t; timerEl.textContent = t; timerEl.classList.toggle('hurry', hurry); }
  const undo = online.active && online.showUnready();
  const showStart = online.active ? undo || online.showReady() : world.canStart;
  startBtn.classList.toggle('show', showStart);
  startBtn.classList.toggle('undo', undo);
  if (!showStart) return;   // 사라지는 동안 글자가 바뀌어 보이지 않게
  const label = undo ? tr('배치 수정') : online.active ? 'Ready' : 'Start';
  if (startBtn.textContent !== label) startBtn.textContent = label;
}

window.addEventListener('keydown', (e) => {
  if (!DEV) return;
  if (e.key === 'd' || e.key === 'D') { opts.debug = !opts.debug; $('o-debug').checked = opts.debug; }
  if (e.key === 's' || e.key === 'S') { opts.slow = !opts.slow; $('o-slow').checked = opts.slow; }
  if (e.key === 'a' || e.key === 'A') for (const u of world.units) if (u.type === 'ape' && u.alive && !u.attacking) u.startWindup();
});

function scene1() {
  world.clear();
  const cy = (world.bounds.y0 + world.bounds.y1) / 2;
  world.spawn('ape', W * 0.25, cy);
  world.spawn('dummy', W * 0.62, cy - 50);
  world.spawn('dummy', W * 0.7, cy + 40);
  world.spawn('dummy', W * 0.78, cy - 10);
}
function sceneTanker(nT, nSol, nApe = 0) {
  world.clear();
  const b = world.bounds, h = b.y1 - b.y0;
  for (let i = 0; i < nT; i++) world.spawn('tanker', W * 0.12 + Math.random() * W * 0.08, b.y0 + h * (0.25 + 0.5 * (i + 0.5) / nT));
  for (let i = 0; i < nSol; i++) world.spawn('soldier', W * 0.7 + Math.random() * W * 0.15, b.y0 + h * (0.15 + 0.7 * Math.random()));
  for (let i = 0; i < nApe; i++) world.spawn('ape', W * 0.75 + Math.random() * W * 0.1, b.y0 + h * (0.4 + 0.2 * Math.random()));
}
function sceneVs(a, nA, b2, nB) {
  world.clear();
  const b = world.bounds, h = b.y1 - b.y0;
  for (let i = 0; i < nA; i++) world.spawn(a, W * 0.15 + Math.random() * W * 0.1, b.y0 + h * (0.2 + 0.6 * Math.random()));
  for (let i = 0; i < nB; i++) world.spawn(b2, W * 0.68 + Math.random() * W * 0.15, b.y0 + h * (0.2 + 0.6 * Math.random()));
}
if (DEV) { window.__sceneVs = sceneVs; window.__world = world; }
function sceneSoldier(nApe, nSol) {
  world.clear();
  const b = world.bounds, h = b.y1 - b.y0;
  for (let i = 0; i < nApe; i++) world.spawn('ape', W * 0.15 + Math.random() * W * 0.1, b.y0 + h * (0.3 + 0.4 * Math.random()));
  for (let i = 0; i < nSol; i++) world.spawn('soldier', W * 0.65 + Math.random() * W * 0.2, b.y0 + h * (0.15 + 0.7 * Math.random()));
}
function sceneN(nApe, nDummy) {
  world.clear();
  const b = world.bounds, h = b.y1 - b.y0;
  for (let i = 0; i < nApe; i++) world.spawn('ape', b.x0 + 40 + Math.random() * W * 0.4, b.y0 + Math.random() * h);
  for (let i = 0; i < nDummy; i++) world.spawn('dummy', W * 0.6 + Math.random() * W * 0.3, b.y0 + Math.random() * h);
}

// --- 입력: 클릭/드래그 배치 ---
let down = false, lastPlace = { x: -999, y: 0 };
function act(x, y, first, touch) {
  const b = world.bounds;
  if (online.active && !online.canEdit(x)) return;   // 온라인: 배치 중 + 내 진영만
  if (tool === 'erase') {
    if (cost.locked()) return;
    for (const u of world.units) {
      if (u.remove) continue;
      // 큰 유닛(드래곤 등)은 판정을 몸 크기에 맞게 키움: 가로로 긴 타원
      const sx = u.def.stretchX || 1, R = Math.max(46, u.radius * 1.4);
      if (((u.x - x) / sx) ** 2 + (u.y - (u.H || 0) * 0.5 - (u.alt || 0) - y) ** 2 < R * R) u.remove = true;
    }
    return;
  }
  if (tool === 'hit') {
    if (!first) return;
    let best = null, bd = 50 * 50;
    for (const u of world.units) {
      if (!u.alive) continue;
      const d = (u.x - x) ** 2 + (u.y - u.H * 0.5 - y) ** 2;
      if (d < bd) { bd = d; best = u; }
    }
    if (best) {
      best.takeHit(40, best.x - x || (Math.random() - 0.5), 0, 240);
      best.freeze = 3;
      world.camera.shake(2.5);
    }
    return;
  }
  if (touch) {
    // 손가락: 발끝이 아니라 유닛 몸 가운데가 터치한 곳에 오게. 영역을 살짝 벗어난 터치는 가장자리에 놓음
    y += (DEFS[tool]?.height || 0) * 0.5;
    const m = 40;
    if (y > b.y0 - m && y < b.y1 + m) y = Math.max(b.y0, Math.min(b.y1, y));
  }
  if (y < b.y0 || y > b.y1) return;
  // 드래그 배치: 유닛 크기에 맞춰 간격 확보 (큰 유닛이 세로로 겹쳐 쌓이지 않게)
  const td = DEFS[tool], gap = td && td.personal ? 2.6 * td.height : td && td.radius ? Math.max(28, 2 * td.radius * td.height) : 28;
  if (!first && Math.hypot(x - lastPlace.x, (y - lastPlace.y) * 1.2) < gap) return;
  lastPlace = { x, y };
  if (!cost.canPlace(tool, x)) return;
  cost.tag(world.place(tool, x, y), tool);
  SFX.place(tool, x);
}
// 화면 좌표 → 월드 좌표 (캔버스의 실제 위치·크기로 환산)
function pointAct(e, first) {
  const r = canvas.getBoundingClientRect();
  act(((e.clientX - r.left) * SW) / r.width / ZOOM - view.x, ((e.clientY - r.top) * SH) / r.height / ZOOM - view.y, first, e.pointerType === 'touch');
}
canvas.addEventListener('pointerdown', (e) => { SFX.unlock(e); down = true; pointAct(e, true); });
canvas.addEventListener('pointermove', (e) => { if (down) pointAct(e, false); });
window.addEventListener('pointercancel', () => (down = false));
window.addEventListener('pointerup', () => (down = false));

// --- 팀전 토글 (오른쪽 아래) ---
const teamEl = $('o-team');
teamEl.checked = world.teamMode;
teamEl.onchange = () => { if (teamEl.checked) cost.setOn(false); world.setTeamMode(teamEl.checked); syncMode(); };
// Mode 버튼: 누르면 Team / Cost 토글이 펼쳐짐, 바깥을 누르면 접힘
const modeEl = $('mode');
modeEl.querySelector('.mbtn').onclick = () => modeEl.classList.toggle('open');
document.addEventListener('pointerdown', (e) => { if (!modeEl.contains(e.target)) modeEl.classList.remove('open'); });
function syncMode() { $('mode-now').textContent = cost.on ? 'Cost' : world.teamMode ? 'Team' : 'Free'; }

// --- 잉크 모드 (팀마다 잉크 100) ---
const cost = createCost(world, {
  toggleEl: $('o-cost'), barEl: $('cost'), paletteEl: palEl, teams: TEAMS,
  onToggle: (on) => {
    world.autoStart = DEV && !on;   // 코스트 모드는 개발 중에도 Start 버튼으로 시작
    queueMicrotask(syncMode);
    // 코스트 모드는 팀전을 내포: Team 토글은 꺼진 채 비활성화
    teamEl.disabled = on; $('team').classList.toggle('disabled', on);
    if (!on) { teamEl.checked = false; world.setTeamMode(false); return; }
    teamEl.checked = false;
    if (!world.teamMode) world.setTeamMode(true);
    world.clear();
  },
});
const result = createResult(world, {
  el: $('result'), teams: TEAMS, isOn: () => cost.on,
  onReplay: (snap) => { world.clear(); result.restore(snap); setPaused(false); world.start(); result.onStart(); },
  onEdit: (snap) => { world.clear(); result.restore(snap); },
  onNew: () => world.clear(),
  onShare: (snap) => shareLink(linkFor(snap)),
  online: () => (online.active ? { myTeam: online.myTeam, peerGone: online.peerGone } : null),
  onNext: () => online.next(),
  onLeave: () => online.leave(),
});

// --- 온라인 대전 (코스트 모드) ---
const online = createOnline({
  world, cost, result, teams: TEAMS,
  nativeArena: () => ({ w: natural.x1 - natural.x0, h: natural.y1 - natural.y0 }),
  setArena: (a) => { arena = a; applyArena(); },
  onEnter: () => {
    cost.setOn(true); world.autoStart = false;
    modeEl.classList.remove('open'); document.body.classList.add('online');
    setPaused(false); setErase(false);
  },
  onExit: () => { document.body.classList.remove('online'); world.autoStart = DEV && !cost.on; },
  onFight: () => setPaused(false),
});
const onlBtn = document.createElement('button'); onlBtn.type = 'button'; onlBtn.className = 'pill onl-open'; onlBtn.innerHTML = 'Online <span class="live"></span>';
onlBtn.onclick = () => { modeEl.classList.remove('open'); online.open(); };
modeEl.querySelector('.opts').appendChild(onlBtn);
{ const m = /[#&]room=(\d{4})/.exec(location.hash); if (m) { history.replaceState(null, '', location.pathname + location.search); setTimeout(() => online.joinCode(m[1]), 300); } }
// 공유 버튼 (코스트 모드에서만 보임): 지금 배치를 링크로
const shareBtn = document.createElement('button'); shareBtn.className = 'share-b';
shareBtn.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M5 12.5v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
shareBtn.dataset.tip = tr('대결 공유'); shareBtn.setAttribute('aria-label', tr('대결 공유'));
shareBtn.onclick = () => {
  const snap = world.phase === 'prep' ? result.capture() : (result.snapshot || result.capture());
  if (!snap.some((s) => s.team === 0) || !snap.some((s) => s.team === 1)) { toast('양쪽에 유닛을 놓아주세요'); return; }
  shareLink(linkFor(snap));
};
tools2.insertBefore(shareBtn, sndBtn);

// 공유 링크로 들어오면: 코스트 모드로 그 편성을 놓고 Start 대기
const shared = readHash();
if (shared) {
  cost.setOn(true);
  const b = world.bounds, w = b.x1 - b.x0, h = b.y1 - b.y0;
  for (const g of shared) {
    let x = b.x0 + g.nx * w;
    x = g.team === 0 ? Math.min(x, world.midX - 2) : Math.max(x, world.midX + 2);
    cost.tag(world.place(g.type, x, b.y0 + g.ny * h), g.type);
  }
  history.replaceState(null, '', location.pathname + location.search);
  window.gtag?.('event', 'open_shared_battle');
  setTimeout(() => toast('공유받은 대결이에요 · Start를 눌러보세요'), 2600);
}



window.addEventListener('keydown', (e) => SFX.unlock(e));
SFX.setPan((x) => (((x + view.x) * ZOOM) / SW) * 1.4 - 0.7);

// --- 루프: 60Hz 고정 업데이트 + 렌더 보간 ---
const hud = createHud(world, DEV);
let hudT = 0;
const STEP = 1 / 60;
let acc = 0, last = performance.now(), fps = 60, fpsAcc = 0, fpsN = 0;
// 프레임 간격 평균을 보고 해상도 조절 (그리기 비용은 픽셀 수에 비례하는 부분이 커서)
let ftAvg = 1 / 60, slowT = 0, fastT = 0, upWait = 4, sinceUp = 99;
function adaptQuality(real) {
  if (real > 0.24 || document.hidden) return;   // 탭 전환 등 튀는 값 무시
  if (quality >= 1 && (performance.now() < 3000 || world.units.length < 60)) { slowT = 0; return; }   // 시작 직후·유닛 적을 땐 화질 그대로
  ftAvg += (real - ftAvg) * 0.1; sinceUp += real;
  if (ftAvg > 1 / 45) { slowT += real; fastT = 0; } else if (ftAvg < 1 / 56) { fastT += real; slowT = 0; } else { slowT = 0; fastT = 0; }
  let q = quality;
  if (slowT > 0.6) { q = Math.max(1 / DPR_MAX, quality - 0.15); if (sinceUp < 5) upWait = Math.min(60, upWait * 2); }   // 올리자마자 다시 느려지면 다음엔 더 오래 기다렸다 올림 (깜빡임 방지)
  else if (fastT > upWait) { q = Math.min(1, quality + 0.15); sinceUp = 0; }
  else return;
  slowT = 0; fastT = 0;
  if (q === quality) return;
  quality = q;
  const nd = Math.max(1, DPR_MAX * q);
  if (Math.abs(nd - dpr) > 0.01) { resize(); buildPaper(); }
}
let errN = 0;
function frame(now) {
  requestAnimationFrame(frame);   // 먼저 예약: 한 프레임에서 예외가 나도 게임이 멈추지 않게
  try { step(now); } catch (e) { if (errN++ < 5) console.error(e); }
}
function step(now) {
  const real = Math.min(0.25, (now - last) / 1000);
  last = now;
  fpsAcc += real; fpsN++;
  if (fpsAcc > 0.5) { fps = Math.round(fpsN / fpsAcc); fpsAcc = 0; fpsN = 0; }
  if (!paused && !result.frozen) {
    acc += real * speed * (opts.slow ? 0.25 : 1);
    // 한 프레임에 따라잡는 로직 횟수 제한: 느려진 프레임에서 업데이트가 몰려 더 느려지는 악순환(렉 폭주) 방지 → 대신 잠깐 슬로모션처럼 됨
    acc = Math.min(acc, STEP * (speed > 1 ? 5 : 3));
    // 결과 판정(result.tick)도 스텝마다: 시간 종료 순간에 멈춰야 온라인 양쪽 결과가 같음
    while (acc >= STEP && !result.frozen) { simRun(() => world.update(STEP)); acc -= STEP; result.tick(); online.onStep(); }
  }
  adaptQuality(real);

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#f4f0e6'; ctx.fillRect(0, 0, SW, SH);   // 바닥 이미지가 비어도 매 프레임 지워지게
  ctx.drawImage(paper, 0, 0, SW, SH);
  ctx.setTransform(dpr * ZOOM, 0, 0, dpr * ZOOM, view.x * ZOOM * dpr, view.y * ZOOM * dpr);
  world.render(ctx, acc / STEP, opts.debug);
  online.drawOverlay(ctx);
  result.draw(ctx);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  if (hudT++ % 10 === 0) hud(fps);
  updateTimer();
  cost.update();
  online.update();
  if (!paused) result.update(real);
}
if (DEV) scene1();
window.__world = world; window.__online = online; window.__scenes = { scene1, sceneSoldier, sceneN, sceneTanker }; window.__zoom = ZOOM;
requestAnimationFrame(frame);

// 모바일 확대 방지 (iOS 핀치/더블탭)
for (const ev of ['gesturestart', 'gesturechange', 'gestureend']) document.addEventListener(ev, e => e.preventDefault());
document.addEventListener('touchmove', e => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
