// 악령·영혼 그리기. 악령은 원래 유닛의 draw를 그대로 쓰되 색만 바꾸는 가짜 ctx(GhostCtx)로 모음 그림(atlas)에 그린 뒤 반투명으로 찍음
//  → 유닛마다 악령 그림을 새로 만들 필요가 없음. 새 유닛의 눈은 흰자(#f1ede4·#f7f3ea)나 EYE 색으로 칠하면 자동으로 빛남
import { EYE, OUT } from '../units/parts.js';
import { nativeRandom } from '../core/rng.js';

export const SOUL = '90,255,215';          // 영혼 빛깔
const SMOKE = '44,34,76';                  // 악령 연기
const LO = [30, 24, 50], HI = [104, 92, 150], LINE = '#0f0c1a', GLOW = '#7dffe0', FLASH = '#d9fff5';
const ALPHA = 0.86, TAU = Math.PI * 2;
const R = (a, b) => a + nativeRandom() * (b - a);

// ---- 색 바꾸는 ctx ----
const EYES = { [EYE]: 1, '#f1ede4': 1, '#f7f3ea': 1 };
const CMAP = new Map([[OUT, LINE], ['#fff', FLASH], ['#ffffff', FLASH]]);
for (const k in EYES) CMAP.set(k, GLOW);
function shade(v) {   // 밝기만 남겨 어두운 보라 계열로
  if (typeof v !== 'string') return v;
  let o = CMAP.get(v);
  if (o) return o;
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(v);
  if (!m) return v;
  const l = Math.pow((parseInt(m[1], 16) * 0.3 + parseInt(m[2], 16) * 0.59 + parseInt(m[3], 16) * 0.11) / 255, 0.9);
  o = `rgb(${LO.map((a, i) => Math.round(a + (HI[i] - a) * l))})`;
  if (CMAP.size < 4000) CMAP.set(v, o);
  return o;
}
class GhostCtx {
  constructor(c) { this.c = c; this.ghost = true; this.eyes = []; this.eye = false; this.pupil = 0; this.px = this.py = this.pr = 0; }
  get fillStyle() { return this.c.fillStyle; }
  set fillStyle(v) {
    this.eye = EYES[v] === 1;
    if (this.eye) this.pupil = 1;
    else if (this.pupil === 2 && v === OUT) { this.pupil = 0; this.c.fillStyle = GLOW; return; }   // 흰자 바로 다음의 검은자도 빛나게
    this.c.fillStyle = shade(v);
  }
  get strokeStyle() { return this.c.strokeStyle; }
  set strokeStyle(v) { this.c.strokeStyle = shade(v); }
  arc(x, y, r, a, b, d) { this.px = x; this.py = y; this.pr = r; this.c.arc(x, y, r, a, b, d); }
  ellipse(x, y, r, q, t, a, b, d) { this.px = x; this.py = y; this.pr = r; this.c.ellipse(x, y, r, q, t, a, b, d); }
  rect(x, y, w, h) { this.px = x + w / 2; this.py = y + h / 2; this.pr = Math.abs(w) * 0.6; this.c.rect(x, y, w, h); }
  fill(...a) {
    this.c.fill(...a);
    if (this.eye) { const m = this.c.getTransform(); this.eyes.push(m.a * this.px + m.c * this.py + m.e, m.b * this.px + m.d * this.py + m.f, this.pr * Math.hypot(m.a, m.b)); }
    if (this.pupil === 1) this.pupil = 2;
  }
}
for (const m of ['save', 'restore', 'translate', 'rotate', 'scale', 'transform', 'setTransform', 'getTransform', 'beginPath', 'closePath', 'moveTo', 'lineTo', 'quadraticCurveTo', 'bezierCurveTo',
  'arcTo', 'roundRect', 'clip', 'stroke', 'fillRect', 'strokeRect', 'clearRect', 'setLineDash', 'drawImage', 'fillText', 'strokeText']) GhostCtx.prototype[m] = function (...a) { return this.c[m](...a); };
for (const k of ['lineWidth', 'lineCap', 'lineJoin', 'miterLimit', 'globalAlpha', 'globalCompositeOperation', 'font', 'textAlign', 'textBaseline'])
  Object.defineProperty(GhostCtx.prototype, k, { set(v) { this.c[k] = v; }, get() { return this.c[k]; } });

// ---- 빛·연기 스프라이트 (한 번만 만듦) ----
const SPR = {};
function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function glowSprite(rgb) {
  if (SPR[rgb]) return SPR[rgb];
  const c = canvasOf(64, 64), g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, `rgba(${rgb},1)`); r.addColorStop(0.35, `rgba(${rgb},.45)`); r.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return (SPR[rgb] = c);
}
export function glow(ctx, x, y, r, a, rgb = SOUL, ry = r) {
  const o = ctx.globalAlpha;
  ctx.globalAlpha = o * a; ctx.drawImage(glowSprite(rgb), x - r, y - ry, 2 * r, 2 * ry); ctx.globalAlpha = o;
}
// 피어오르는 연기 혀: 흔들림 단계별로 미리 그려 둠
const WN = 16, WW = 72, WH = 128;
let WISP = null;
function wispSheet() {
  if (WISP) return WISP;
  WISP = canvasOf(WW * WN, WH);
  const g = WISP.getContext('2d'), w = 17;
  for (let k = 0; k < WN; k++) for (let i = 0; i < 26; i++) {
    const t = i / 25, x = WW * k + WW * 0.66 + Math.sin(k / WN * TAU + t * 4.2) * w * 0.6 * t - t * w * 1.0, y = WH - 20 - 100 * t;
    glow(g, x, y, w * (1.05 - t * 0.8), 0.42 * (1 - t) * Math.min(1, t * 6 + 0.3), SMOKE);
  }
  return WISP;
}
let FADE = null;   // 발끝이 연기처럼 사라지게 지우는 세로 그라데이션
function fadeSprite() {
  if (FADE) return FADE;
  FADE = canvasOf(1, 64);
  const g = FADE.getContext('2d'), r = g.createLinearGradient(0, 0, 0, 64);
  r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,0,1)'); g.fillStyle = r; g.fillRect(0, 0, 1, 64);
  return FADE;
}

// ---- 악령 ----
// h = 보이는 높이, w = 몸 폭의 절반쯤, b = 그림 칸 가로 반폭, up = 그림 칸 위쪽 (모두 ×H), f = 발끝이 흐려지는 높이(×h)
const SIZE = {
  soldier: { h: 1.03, w: 0.36, b: 1, up: 1.35, f: 0.3 }, grenadier: { h: 1.03, w: 0.36, b: 1, up: 1.4, f: 0.3 }, tanker: { h: 1.03, w: 0.5, b: 1, up: 1.35, f: 0.3 },
  viking: { h: 1.12, w: 0.4, b: 1.35, up: 1.7, f: 0.3 }, ballista: { h: 1.05, w: 0.75, b: 1.7, up: 1.7, f: 0.35 }, ape: { h: 0.95, w: 0.54, b: 1.2, up: 1.6, f: 0.3 },
  rhino: { h: 1.08, w: 1.05, b: 2.1, up: 1.9, f: 0.35 }, dog: { h: 1.16, w: 0.8, b: 2, up: 2.4, f: 0.3 }, chicken: { h: 1.55, w: 0.72, b: 1.9, up: 3, f: 0.2 }, eagle: { h: 1.02, w: 0.55, b: 2.3, up: 2.6, f: 0.2 },
};
const DEF_SIZE = { h: 1.05, w: 0.5, b: 1.5, up: 1.8, f: 0.3 };
export const wraithSize = (u) => SIZE[u.type] || DEF_SIZE;
const DOWN = 0.55;
const MAX_W = 2048, MAX_H = 2048;
let AT = null, GC = null;

// 화면에 그리기 전에 악령을 모두 한 장에 모아 그려 둠 (유닛마다 캔버스를 오가면 폰에서 느려짐)
export function prepareWraiths(ctx, list, a) {
  if (!AT) { AT = canvasOf(512, 512); GC = new GhostCtx(AT.getContext('2d')); }
  const m = ctx.getTransform();
  let k = Math.hypot(m.a, m.b) || 1, W = 0, Ht = 0;
  for (let tries = 0; tries < 12; tries++, k *= 0.82) {   // 다 안 들어가면 해상도를 낮춰 다시 배치
    let x = 0, y = 0, row = 0; W = 0;
    for (const u of list) {
      const s = wraithSize(u), H = u.H, w = Math.ceil(2 * s.b * H * k) + 2, h = Math.ceil((s.up + DOWN) * H * k) + 2, c = u._wr || (u._wr = {});
      if (x + w > MAX_W) { x = 0; y += row; row = 0; }
      c.x = x; c.y = y; c.w = w; c.h = h; c.k = k;
      x += w; W = Math.max(W, x); row = Math.max(row, h);
    }
    Ht = y + row;
    if (Ht <= MAX_H && W <= MAX_W) break;
  }
  if (AT.width < W || AT.height < Ht) { AT.width = Math.min(MAX_W, Math.max(AT.width, Math.ceil(W / 256) * 256)); AT.height = Math.min(MAX_H, Math.max(AT.height, Math.ceil(Ht / 256) * 256)); }
  const g = GC.c;
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, AT.width, AT.height);
  for (const u of list) {
    const s = wraithSize(u), H = u.H, c = u._wr, ox = c.x + 1 + s.b * H * c.k, oy = c.y + 1 + s.up * H * c.k;
    g.save();
    g.beginPath(); g.rect(c.x, c.y, c.w, c.h); g.clip();
    g.translate(ox, oy); g.scale(c.k, c.k); g.translate(-u.x, -u.y);
    GC.eyes.length = 0; GC.pupil = 0; GC.eye = false;
    const al = u.alpha; u.alpha = 1; u.draw(GC, a); u.alpha = al;
    g.restore();
    const e = c.eyes || (c.eyes = []); e.length = 0;
    for (let i = 0; i < GC.eyes.length && i < 12; i += 3) e.push((GC.eyes[i] - ox) / c.k, (GC.eyes[i + 1] - oy) / c.k, GC.eyes[i + 2] / c.k);
    // 발끝 지우기 (유닛 발밑 = 원점, 보간된 위치로)
    const { ox: ix, oy: iy } = u.interp(a), f = s.f * s.h * H * c.k, fy = oy + iy * c.k;
    c.ix = ix; c.iy = iy;
    g.globalCompositeOperation = 'destination-out'; g.globalAlpha = 1;
    g.drawImage(fadeSprite(), c.x, fy - f, c.w, f * 1.08);
    const y1 = fy + f * 0.08 - 0.5; if (y1 < c.y + c.h) { g.fillStyle = '#000'; g.fillRect(c.x, y1, c.w, c.y + c.h - y1); }
    g.globalCompositeOperation = 'source-over';
  }
}

export function drawWraith(ctx, u) {
  const c = u._wr;
  if (!c) return;
  const s = wraithSize(u), H = u.H, h = s.h * H, W = s.w * H, t = u.world.clock;
  const rise = u.riseT > 0 ? 1 - u.riseT / u.riseDur : 1, k = rise * rise * (3 - 2 * rise);
  const x = u.x + c.ix, y = u.y + c.iy, al = u.alpha, bob = (3 + Math.sin(t * 3 + u.id) * 1.6) * H / 60;
  const lift = u.alive ? 0 : (1 - al) * 0.35 * H;   // 사라질 땐 떠오르며 흩어짐
  ctx.save(); ctx.translate(x, y); ctx.globalAlpha = al;
  glow(ctx, 0, 0, W * 1.5 * (1.35 - 0.35 * k), 0.35 + 0.6 * (1 - k), SOUL, W * 0.42);
  glow(ctx, 0, -h * 0.5 * k, W * 1.5, 0.2 * k, SOUL, h * 0.85);
  const ws = wispSheet(), dir = Math.abs(u.vx) > 15 ? Math.sign(u.vx) : u.facing;   // 연기는 가는 쪽 반대로 흘러감
  ctx.save(); ctx.scale(dir, 1);
  for (let i = 0; i < 4; i++) {
    const f = ((t * 9 + u.id * 5 + i * 5) | 0) % WN, L = h * (0.95 + 0.16 * ((i * 7) % 3)) * (0.35 + 0.65 * k), w = L * WW / WH * 0.95;
    ctx.globalAlpha = al * (0.62 + 0.2 * Math.sin(t * 2.1 + i * 2 + u.id));
    ctx.drawImage(ws, f * WW, 0, WW, WH, (i - 1.5) * W * 0.5 - W * 0.15 - w * 0.66, -h * (0.24 + 0.1 * (i % 2)) * k - L * 0.84, w, L);
  }
  ctx.restore();
  ctx.globalAlpha = al;
  glow(ctx, 0, -1, W * 1.35, 0.5, SMOKE, Math.min(8, h * 0.12));
  // 몸: 솟아오를 땐 땅 위로 나온 만큼만
  const top = s.up * H, down = (1 - k) * h, full = top + DOWN * H, vis = k < 1 ? Math.max(0.01, top - down) : full;
  ctx.globalAlpha = al * ALPHA;
  ctx.drawImage(AT, c.x + 1, c.y + 1, 2 * s.b * H * c.k, vis * c.k, -s.b * H - c.ix, -top + down - bob * k - lift - c.iy, 2 * s.b * H, vis);
  ctx.globalAlpha = al;
  const e = c.eyes;
  for (let i = 0; i < e.length; i += 3) {
    const ey = e[i + 1] + down - bob * k - lift - c.iy;
    if (ey < 0) glow(ctx, e[i] - c.ix, ey, Math.max(e[i + 2] * 3.4, 0.1 * H), 0.95);
  }
  ctx.restore();
}

// ---- 영혼 (혼불) ---- (x, y) = 화면, s = 크기, (dx, dy) = 날아가는 화면 방향, k = 진하기
export function drawSoul(ctx, x, y, s, dx, dy, ph, k = 1) {
  const l = Math.hypot(dx, dy) || 1, c = dx / l, n = dy / l, f = c >= 0 ? 1 : -1, sp = Math.min(1, l / 160);
  ctx.save(); ctx.globalAlpha *= k;
  for (let i = 0; i < 6; i++) { const t = i / 5; glow(ctx, x - c * t * s * 3.4 * sp, y - n * t * s * 3.4 * sp + Math.sin(ph + t * 3) * s * 0.5 * t, s * (1.6 - t), 0.62 * (1 - t * 0.85)); }
  ctx.translate(x, y); ctx.rotate(Math.atan2(n * f, c * f) * sp); ctx.scale(f, 1);
  const L = 1 + sp, e = Math.sin(ph) * s * 0.35;
  ctx.beginPath(); ctx.arc(0, 0, s * 0.62, -1.75, 1.75);
  ctx.quadraticCurveTo(-s * 0.9, s * 0.62, -s * L, e - (1 - sp) * s * 0.9); ctx.quadraticCurveTo(-s * 0.9, -s * 0.5, -0.178 * s * 0.62, -0.984 * s * 0.62); ctx.closePath();
  ctx.lineWidth = Math.min(2.2, s * 0.3); ctx.lineJoin = 'round'; ctx.strokeStyle = OUT; ctx.stroke(); ctx.fillStyle = FLASH; ctx.fill();
  ctx.fillStyle = OUT; ctx.beginPath(); ctx.arc(-0.02 * s, -0.03 * s, 0.11 * s, 0, TAU); ctx.arc(0.36 * s, -0.03 * s, 0.11 * s, 0, TAU); ctx.fill();
  ctx.restore();
}

// ---- 흩어지는 연기·빛 알갱이 ----
function drawMote(ctx, p, x, y, t) { ctx.globalAlpha = 1; glow(ctx, x, y, p.size * (1 - t * 0.5), (1 - t) * 0.95); }
function drawPuff(ctx, p, x, y, t) { ctx.globalAlpha = 1; glow(ctx, x, y, p.size * (0.7 + t * 1.3), Math.sin(Math.min(1, t * 1.3 + 0.15) * Math.PI) * 0.6, SMOKE); }
export function spiritBurst(P, x, y, H, n = 6, power = 1) {
  for (let i = 0; i < n; i++) P.spawn({ kind: 'custom', drawFn: drawPuff, x: x + R(-0.3, 0.3) * H, y: y + 0.01, z: R(0.1, 0.7) * H, vx: R(-26, 26) * power, vy: R(-6, 6), vz: R(20, 60) * power, drag: 1.5, size: R(0.14, 0.24) * H, maxLife: R(0.5, 0.9) });
  for (let i = 0; i < n; i++) P.spawn({ kind: 'custom', drawFn: drawMote, x: x + R(-0.3, 0.3) * H, y: y + 0.02, z: R(0.1, 0.8) * H, vx: R(-45, 45) * power, vy: R(-10, 10), vz: R(30, 100) * power, drag: 1.4, size: R(0.05, 0.1) * H, maxLife: R(0.5, 1) });
}
export function soulSpark(P, x, y, z, s) {
  for (let i = 0; i < 4; i++) P.spawn({ kind: 'custom', drawFn: drawMote, x, y: y + 0.02, z, vx: R(-60, 60), vy: R(-10, 10), vz: R(-30, 70), drag: 3, size: R(0.3, 0.6) * s, maxLife: R(0.25, 0.5) });
}
