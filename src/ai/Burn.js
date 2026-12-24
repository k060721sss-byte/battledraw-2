import { drawFlame } from '../units/Dragon.js';
import * as FX from '../fx/effects.js';
import { nativeRandom } from '../core/rng.js';

// 불 피격 시스템. 열 게이지(u.heat, 화면에 표시 안 함) · 불붙음(u.burnT) · 그을림/털 벗겨짐(u.char 0~1)
//  - def.fireMode: 'burn'(기본: 맞으면 탐) / 'shield'(방패병: 앞에서 오는 불은 방패가 막고 방패만 달궈짐) /
//                  'sweat'(코뿔소: 안 타고 땀, 열 차면 도망갔다가 식혀서 복귀) / 'immune'(드래곤)
//  - def.burn: { time 불 지속(초), pct 초당 체력 비율, charTime 그을음 완성까지 타는 시간(초), panic 허둥대는 정도, look 'soot'|'bare'|'raw' }
const rnd = (a, b) => a + Math.random() * (b - a);
// 불꽃·땀·연기 전용: 파티클 수(기기마다 조금씩 다름)에 따라 뽑는 횟수가 달라지므로 전투 난수를 쓰면 온라인 대전 결과가 갈림
const vis = (a, b) => a + nativeRandom() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const BURN = { time: 4.5, pct: 0.07, charTime: 4, panic: 0.5, look: 'soot' };
const HEAT_TICK = { shield: 0.07, sweat: 0.07 };   // 불 한 번(0.1초) 맞을 때 열 게이지 증가
const IGNITE_TIME = 0.7;                            // 불에 이만큼(초) 닿아야 불붙음
const HEAT_DECAY = 0.12;                            // 초당 식는 양
const SPREAD = { every: 0.25, chance: 0.04 };       // 불붙은 유닛에 닿은 유닛: 0.25초마다 4% (너무 잘 옮겨붙지 않게)

// 드래곤 불이 닿을 때마다 (0.1초 간격) 호출
export function fireHit(o, f, src) {
  if (o.wraith) return;   // 악령은 불에 타지 않음 (직접 피해만)
  const m = o.def.fireMode;
  o.fireScareT = o.world.clock + 4;   // 불에 놀라 도망치는 동안 빨리 뜀 (fireRush)
  if (m === 'immune' || !o.alive) return;
  if (m === 'sweat') {
    o.heat = Math.min(1.3, o.heat + HEAT_TICK.sweat); o.heatSrc = src;
    if (o.heat >= 1 && !(o.coolT > 0)) o.startCool?.();
    return;
  }
  if (m === 'shield' && o.shieldOn && o.blocked) {   // 불이 날아오는 쪽에 방패가 있으면 몸엔 안 붙고 방패만 달궈짐
    o.heat += HEAT_TICK.shield;
    if (o.heat >= 1) o.overheat();
    return;
  }
  // 불줄기에 0.7초 이상 이어서 닿아야 불이 붙음 (끊기면 0.3초 뒤 처음부터)
  const now = o.world.clock;
  o.fireExp = now - (o.fireLast ?? -9) > 0.3 ? 0.1 : o.fireExp + 0.1;
  o.fireLast = now;
  if (o.fireExp >= IGNITE_TIME - 0.001) ignite(o);
}

// 지금 붙은 불만으로 앞으로 더 깎일 체력 (드래곤이 어차피 쓰러질 적에게 불을 낭비하지 않게)
export const burnLeft = (o) => (o.burnT > 0 && o.def.fireMode !== 'immune' ? o.maxHp * ((o.def.burn || BURN).pct ?? BURN.pct) * o.burnT : 0);
// 불붙기까지 진행된 정도 0~1 (불줄기가 끊기면 0)
export const igniteK = (o) => (o.world.clock - (o.fireLast ?? -9) > 0.3 ? 0 : Math.min(1, o.fireExp / IGNITE_TIME));

export function ignite(o) {
  const m = o.def.fireMode;
  if (m === 'immune' || m === 'sweat' || !o.alive || o.wraith) return;
  const b = o.def.burn || BURN;
  if (!(o.burnT > 0)) o.burnPhase = Math.random() * 9;
  o.burnT = Math.max(o.burnT, b.time ?? BURN.time);
}

// 불에 타거나 불이 무서워 도망치는 유닛은 평소보다 빠르게 뜀 (World.update에서 유닛 update 직후 호출: 이번 프레임 이동량을 늘려 줌)
const RUSH = 0.7;   // 이동량 +70%
export function fireRush(u) {
  const w = u.world;
  if (!(u.burnT > 0 || (u.fleeing && u.fireScareT > w.clock)) || u.state === 'hit' || u.state === 'dying') return;
  const mx = u.x - u.prevX, my = u.y - u.prevY;
  if (!(mx || my) || !Number.isFinite(mx + my)) return;
  const b = w.bounds;
  u.x = clamp(u.x + mx * RUSH, b.x0, b.x1); u.y = clamp(u.y + my * RUSH, b.y0, b.y1);
}

// 매 프레임 (World.update): 불붙음 처리 + 열 게이지 식히기
export function burnTick(u, dt) {
  const d = u.def, b = d.burn || BURN, w = u.world, P = w.particles, H = u.H || d.height;
  if (u.heat > 0) {
    const cool = d.fireMode === 'sweat' ? (u.coolT > 0 ? 0.4 : HEAT_DECAY) : 0.08;
    u.heat = Math.max(0, u.heat - cool * dt);
    if (d.fireMode === 'sweat' && u.alive && u.heat > 0.08 && Math.random() < dt * (0.5 + 1.6 * Math.min(1, u.heat))) sweat(u, H);
  }
  if (!(u.burnT > 0)) return;
  const alive = u.alive, up = u.def.flies ? u.alt : 0;
  u.burnT -= alive ? dt : dt * 2;
  if (alive && d.sweatBurn) { u.sweatT = (u.sweatT ?? rnd(0, 0.4)) - dt; if (u.sweatT <= 0) { u.sweatT = rnd(0.55, 0.95); sweat(u, H); } }   // 타는 동안 땀 흘림 (고릴라)   // 죽은 뒤엔 금방 꺼짐
  const busy = P.count > 1000 ? 0.3 : P.count > 600 ? 0.6 : 1;   // 파티클이 많으면 불꽃을 솎음

  if (alive) {
    // 그을림 진행 (털 벗겨짐·생닭 모습 등은 u.char로 색을 바꿔 그림)
    const c0 = u.char;
    u.char = Math.min(1, u.char + dt / (b.charTime ?? BURN.charTime));
    if ((b.look === 'raw') && Math.floor(c0 * 3) < Math.floor(u.char * 3)) FX.feathers(P, u.x, u.y, 0.7 * H, 5, u.colors?.body || '#f4f0e6');   // 깃털이 뭉텅 빠짐
    // 지속 피해
    u.hp -= u.maxHp * (b.pct ?? BURN.pct) * dt;
    u.burnShow = (u.burnShow || 0) - dt;
    if (u.burnShow <= 0) { u.burnShow = 0.3; u.showHp(); }
    if (u.hp <= 0) u.die(-u.facing, 0.3);
    // 허둥대기: 공포를 채워 도망 + 제멋대로 뛰어다님
    if (u.fear !== undefined) u.fear = 100;
    const pn = b.panic ?? BURN.panic;
    if (pn > 0 && u.alive && u.state !== 'hit') {
      u.burnPT = (u.burnPT || 0) - dt;
      if (u.burnPT <= 0) { u.burnPT = rnd(0.25, 0.6); u.burnPA = Math.random() * Math.PI * 2; }
      const S = (d.runSpeed || d.speed * 2) * 0.8 * pn;
      u.kx += Math.cos(u.burnPA) * S * 7 * dt; u.ky += Math.sin(u.burnPA) * S * 7 * dt * 0.6;
    }
    // 불 끄려고 몸을 털고 두드림: 움찔 + 연기 한 줌 (불은 그대로 — 그냥 필사적인 몸짓)
    u.patT = (u.patT ?? rnd(0.1, 0.4)) - dt;
    if (u.patT <= 0 && u.state !== 'hit') {
      u.patT = rnd(0.4, 0.75);
      u.onLightHit?.(Math.random() < 0.5 ? -1 : 1, 0, 1.4);
      if (busy > 0.5) FX.dust(P, u.x + vis(-0.2, 0.2) * H, u.y, 2, 0.45);
    }
    // 옮겨붙기: 닿은 유닛에게 낮은 확률로
    u.spreadT = (u.spreadT || 0) - dt;
    if (u.spreadT <= 0) {
      u.spreadT = SPREAD.every;
      w.grid.query(u.x, u.y, u.radius * 2.2 + 12, (o) => {
        if (o === u || !o.alive || o.airborne || u.airborne || o.burnT > 0 || o.def.fireMode === 'immune' || o.def.fireMode === 'sweat' || o.shieldOn) return;
        if (Math.hypot(o.x - u.x, (o.y - u.y) * 1.6) > (u.radius + o.radius) * 1.15) return;
        if (Math.random() < SPREAD.chance) ignite(o);
      });
    }
  }
  // 불꽃·연기
  const rate = (alive ? 16 : 9) * Math.min(1.6, Math.max(0.6, H / 45)) * busy;
  let n = rate * dt; n = Math.floor(n) + (nativeRandom() < n % 1 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    P.spawn({ kind: 'custom', drawFn: drawFlame, k: 0, x: u.x + vis(-0.28, 0.28) * H, y: u.y + 0.001 + vis(-1, 1), z: up + vis(0.1, 0.85) * H,
      vx: u.vx * 0.5 + vis(-12, 12), vy: vis(-6, 6), vz: vis(25, 70), drag: 1.2, gravity: -vis(60, 120), bounce: 0, maxLife: vis(0.4, 0.8), size: vis(0.055, 0.09) * H, layer: 'top' });
  }
  if (nativeRandom() < dt * 7 * busy) {
    P.spawn({ kind: 'dust', x: u.x + vis(-0.2, 0.2) * H, y: u.y + 0.001, z: up + vis(0.5, 1.0) * H, vx: vis(-8, 8), vy: 0, vz: vis(25, 45), drag: 1, size: 0.07 * H, sizeVel: 0.08 * H, maxLife: vis(0.7, 1.1), color: '#4a4440', layer: 'top' });
  }
}

// 땀: 머리에서 물줄기가 부채꼴로 튀어 흩날림 (반투명 물빛 스프라이트 + 속도 방향 잔상, 큰 방울이 앞장서고 작은 방울이 따름),
//     바닥에 닿으면 물결 + 튀는 물방울, 열이 높은 코뿔소는 등에서 김. 불 파티클처럼 윤곽선 없이 겹쳐 그림.
function sweat(u, H) {
  const f = u.facing, P = u.world.particles, hot = Math.min(1, u.heat || 1);
  const at = u.def.sweatAt || { x: 0.9, z: 1.0 };
  const n = 5 + (nativeRandom() * 4 | 0);
  for (let i = 0; i < n; i++) {
    const lead = i === 0, a = vis(0.35, 1.25);   // 튀는 각도(라디안, 위쪽 기준 앞으로 쏠림)
    const sp = lead ? vis(150, 190) : vis(90, 190);
    P.spawn({ kind: 'custom', drawFn: drawSweat, x: u.x + f * at.x * H + vis(-2, 2), y: u.y + 0.002 + vis(-3, 3), z: at.z * H + vis(-3, 3),
      vx: f * Math.sin(a) * sp * vis(0.7, 1.1) + u.vx * 0.4, vy: vis(-22, 22), vz: Math.cos(a) * sp * vis(0.8, 1.15), gravity: 520, bounce: 0, drag: 0.25, land: undefined,
      size: (lead ? 0.085 : vis(0.03, 0.06)) * H * (0.9 + 0.2 * hot), maxLife: 1.6, layer: 'top' });
  }
  if (hot > 0.45 && u.def.fireMode === 'sweat' && nativeRandom() < 0.35) {
    P.spawn({ kind: 'custom', drawFn: drawSteam, x: u.x + vis(-0.7, 0.5) * H, y: u.y + 0.002, z: vis(0.75, 1.0) * H,
      vx: vis(-6, 6), vy: vis(-3, 3), vz: vis(22, 40), gravity: 0, drag: 0.3, size: vis(0.12, 0.18) * H, maxLife: vis(0.9, 1.4), layer: 'top' });
  }
}
function blob(stops) {   // 가운데 밝고 가장자리 투명한 둥근 스프라이트
  const c = document.createElement('canvas'); c.width = c.height = 48;
  const g = c.getContext('2d'), gr = g.createRadialGradient(24, 24, 0, 24, 24, 24);
  for (const [o, col] of stops) gr.addColorStop(o, col);
  g.fillStyle = gr; g.fillRect(0, 0, 48, 48);
  return c;
}
let STEAM = null, WATER = null;
function drawSteam(ctx, p, x, y, t) {
  STEAM ||= blob([[0, 'rgba(255,255,255,.95)'], [0.5, 'rgba(236,244,250,.5)'], [1, 'rgba(236,244,250,0)']]);
  const r = p.size * (0.7 + t * 1.8);
  ctx.globalAlpha = Math.sin(Math.min(1, t * 1.15) * Math.PI) * 0.7;
  ctx.drawImage(STEAM, x - r, y - r, r * 2, r * 2);
}
function drawSweat(ctx, p, x, y, t) {
  WATER ||= blob([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(190,232,252,.95)'], [0.65, 'rgba(96,176,230,.6)'], [1, 'rgba(60,140,210,0)']]);
  if (p.z <= 0.5) {   // 바닥에 닿으면: 납작한 물결 + 사방으로 튀는 짧은 물보라
    if (p.land === undefined) p.land = t;
    const k = Math.max(0, (t - p.land) / 0.2);
    if (k >= 1) return;
    const rr = p.size * (1.2 + 3.2 * k);
    ctx.globalAlpha = (1 - k) * 0.75; ctx.lineWidth = 1.1; ctx.strokeStyle = '#bfe6fa';
    ctx.beginPath(); ctx.ellipse(x, y, rr, rr * 0.36, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.globalAlpha = (1 - k) * 0.9; ctx.fillStyle = '#e6f6ff';
    for (let i = 0; i < 4; i++) { const an = i * 1.7 + p.size * 40, d = rr * (0.6 + 0.5 * k), h = p.size * 2.4 * Math.sin(Math.PI * k);
      ctx.beginPath(); ctx.arc(x + Math.cos(an) * d, y + Math.sin(an) * d * 0.36 - h, Math.max(0.6, p.size * 0.28 * (1 - k)), 0, Math.PI * 2); ctx.fill(); }
    return;
  }
  const sp = Math.hypot(p.vx, p.vz), L = p.size * (1.1 + Math.min(3.2, sp / 55));   // 빠를수록 길게 늘어난 잔상
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(-p.vz, p.vx));
  ctx.globalAlpha = (t > 0.8 ? (1 - t) / 0.2 : 1) * 0.85;
  ctx.drawImage(WATER, -L, -p.size * 1.15, L * 1.5, p.size * 2.3);
  ctx.globalAlpha = (t > 0.8 ? (1 - t) / 0.2 : 1);
  ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.beginPath(); ctx.arc(L * 0.3, 0, p.size * 0.42, 0, Math.PI * 2); ctx.fill();   // 앞쪽 하이라이트
  ctx.restore();
}

// ---- 그을림 색 ----
const SOOT = '#241f1c';
const BARE = { body: '#b39a8a', far: '#917868' };           // 털 벗겨진 고릴라 피부
const RAW = { body: '#f0bfa6', far: '#d9a088', wing: '#e8ae94' };   // 생닭
const hex = (s) => [parseInt(s.slice(1, 3), 16), parseInt(s.slice(3, 5), 16), parseInt(s.slice(5, 7), 16)];
function mix(a, b, t) {
  if (t <= 0) return a; if (t >= 1) return b;
  const A = hex(a), B = hex(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
function tint(v, k, q, look) {
  if (look === 'bare') {
    if (BARE[k]) return mix(mix(v, SOOT, 0.65 * clamp(q / 0.4, 0, 1)), mix(BARE[k], SOOT, 0.22), clamp((q - 0.4) / 0.5, 0, 1));
    return mix(v, SOOT, 0.3 * q);
  }
  if (look === 'raw') {
    if (RAW[k]) return mix(mix(v, SOOT, 0.3 * clamp(q / 0.25, 0, 1)), RAW[k], clamp((q - 0.2) / 0.5, 0, 1));
    return mix(v, SOOT, 0.35 * q);
  }
  return mix(v, SOOT, 0.55 * q);
}
// 그리기에 쓸 색 표 (그을림 정도가 바뀔 때만 다시 계산)
export function charColors(u, base) {
  if (!(u.char > 0.02)) return base;
  const q = Math.round(clamp(u.char, 0, 1) * 20) / 20;
  if (u._ccQ === q && u._ccB === base) return u._cc;
  const look = (u.def.burn && u.def.burn.look) || 'soot', out = {};
  for (const k in base) { const v = base[k]; out[k] = typeof v === 'string' && v[0] === '#' && v.length === 7 ? tint(v, k, q, look) : v; }
  u._cc = out; u._ccQ = q; u._ccB = base;
  return out;
}
