import { drawFlame } from '../units/Dragon.js';
import * as FX from '../fx/effects.js';

// 불 피격 시스템. 열 게이지(u.heat, 화면에 표시 안 함) · 불붙음(u.burnT) · 그을림/털 벗겨짐(u.char 0~1)
//  - def.fireMode: 'burn'(기본: 맞으면 탐) / 'shield'(방패병: 앞에서 오는 불은 방패가 막고 방패만 달궈짐) /
//                  'sweat'(코뿔소: 안 타고 땀, 열 차면 도망갔다가 식혀서 복귀) / 'immune'(드래곤)
//  - def.burn: { time 불 지속(초), pct 초당 체력 비율, charTime 그을음 완성까지 타는 시간(초), panic 허둥대는 정도, look 'soot'|'bare'|'raw' }
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const BURN = { time: 4.5, pct: 0.07, charTime: 4, panic: 0.5, look: 'soot' };
const HEAT_TICK = { shield: 0.07, sweat: 0.07 };   // 불 한 번(0.1초) 맞을 때 열 게이지 증가
const IGNITE_TIME = 0.9;                            // 불에 이만큼(초) 닿아야 불붙음
const HEAT_DECAY = 0.12;                            // 초당 식는 양
const SPREAD = { every: 0.25, chance: 0.04 };       // 불붙은 유닛에 닿은 유닛: 0.25초마다 4% (너무 잘 옮겨붙지 않게)

// 드래곤 불이 닿을 때마다 (0.1초 간격) 호출
export function fireHit(o, f, src) {
  const m = o.def.fireMode;
  if (m === 'immune' || !o.alive) return;
  if (m === 'sweat') {
    o.heat = Math.min(1.3, o.heat + HEAT_TICK.sweat); o.heatSrc = src;
    if (o.heat >= 1 && !(o.coolT > 0)) o.startCool?.();
    return;
  }
  if (m === 'shield' && o.shieldOn && f * o.facing < -0.2 && o.state !== 'hit') {   // 불이 날아오는 쪽에 방패가 있으면 몸엔 안 붙고 방패만 달궈짐
    o.heat += HEAT_TICK.shield;
    if (o.heat >= 1) o.overheat();
    return;
  }
  // 불줄기에 0.9초 이상 이어서 닿아야 불이 붙음 (끊기면 0.3초 뒤 처음부터)
  const now = o.world.clock;
  o.fireExp = now - (o.fireLast ?? -9) > 0.3 ? 0.1 : o.fireExp + 0.1;
  o.fireLast = now;
  if (o.fireExp >= IGNITE_TIME - 0.001) ignite(o);
}

export function ignite(o) {
  const m = o.def.fireMode;
  if (m === 'immune' || m === 'sweat' || !o.alive) return;
  const b = o.def.burn || BURN;
  if (!(o.burnT > 0)) o.burnPhase = Math.random() * 9;
  o.burnT = Math.max(o.burnT, b.time ?? BURN.time);
}

// 매 프레임 (World.update): 불붙음 처리 + 열 게이지 식히기
export function burnTick(u, dt) {
  const d = u.def, b = d.burn || BURN, w = u.world, P = w.particles, H = u.H || d.height;
  if (u.heat > 0) {
    const cool = d.fireMode === 'sweat' ? (u.coolT > 0 ? 0.4 : HEAT_DECAY) : 0.08;
    u.heat = Math.max(0, u.heat - cool * dt);
    if (d.fireMode === 'sweat' && u.alive && u.heat > 0.08 && Math.random() < dt * (3 + 14 * Math.min(1, u.heat))) sweat(u, H);
  }
  if (!(u.burnT > 0)) return;
  const alive = u.alive;
  u.burnT -= alive ? dt : dt * 2;   // 죽은 뒤엔 금방 꺼짐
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
    if (u.hp <= 0) { u.hp = 0; u.setState('dying'); u.onDie?.(-u.facing, 0.3); }
    // 허둥대기: 공포를 채워 도망 + 제멋대로 뛰어다님
    if (u.fear !== undefined) u.fear = 100;
    const pn = b.panic ?? BURN.panic;
    if (pn > 0 && u.alive && u.state !== 'hit') {
      u.burnPT = (u.burnPT || 0) - dt;
      if (u.burnPT <= 0) { u.burnPT = rnd(0.25, 0.6); u.burnPA = Math.random() * Math.PI * 2; }
      const S = (d.runSpeed || d.speed * 2) * 0.8 * pn;
      u.kx += Math.cos(u.burnPA) * S * 7 * dt; u.ky += Math.sin(u.burnPA) * S * 7 * dt * 0.6;
    }
    // 옮겨붙기: 닿은 유닛에게 낮은 확률로
    u.spreadT = (u.spreadT || 0) - dt;
    if (u.spreadT <= 0) {
      u.spreadT = SPREAD.every;
      w.grid.query(u.x, u.y, u.radius * 2.2 + 12, (o) => {
        if (o === u || !o.alive || o.burnT > 0 || o.def.fireMode === 'immune' || o.def.fireMode === 'sweat' || o.shieldOn) return;
        if (Math.hypot(o.x - u.x, (o.y - u.y) * 1.6) > (u.radius + o.radius) * 1.15) return;
        if (Math.random() < SPREAD.chance) ignite(o);
      });
    }
  }
  // 불꽃·연기
  const rate = (alive ? 16 : 9) * Math.min(1.6, Math.max(0.6, H / 45)) * busy;
  let n = rate * dt; n = Math.floor(n) + (Math.random() < n % 1 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    P.spawn({ kind: 'custom', drawFn: drawFlame, k: 0, x: u.x + rnd(-0.28, 0.28) * H, y: u.y + 0.001 + rnd(-1, 1), z: rnd(0.1, 0.85) * H,
      vx: u.vx * 0.5 + rnd(-12, 12), vy: rnd(-6, 6), vz: rnd(25, 70), drag: 1.2, gravity: -rnd(60, 120), bounce: 0, maxLife: rnd(0.4, 0.8), size: rnd(0.055, 0.09) * H, layer: 'top' });
  }
  if (Math.random() < dt * 7 * busy) {
    P.spawn({ kind: 'dust', x: u.x + rnd(-0.2, 0.2) * H, y: u.y + 0.001, z: rnd(0.5, 1.0) * H, vx: rnd(-8, 8), vy: 0, vz: rnd(25, 45), drag: 1, size: 0.07 * H, sizeVel: 0.08 * H, maxLife: rnd(0.7, 1.1), color: '#4a4440', layer: 'top' });
  }
}

// 땀방울 (코뿔소): 머리·목 근처에서 튀어 떨어짐
function sweat(u, H) {
  const f = u.facing, P = u.world.particles;
  P.spawn({ kind: 'custom', drawFn: drawSweat, x: u.x + f * rnd(0.3, 1.2) * H, y: u.y + 0.002, z: rnd(0.85, 1.2) * H,
    vx: f * rnd(-10, 40), vy: rnd(-8, 8), vz: rnd(60, 130), gravity: 520, bounce: 0, drag: 0.5, size: 0.07 * H, maxLife: rnd(0.5, 0.8), layer: 'top' });
}
function drawSweat(ctx, p, x, y, t) {
  ctx.globalAlpha = t > 0.6 ? (1 - t) / 0.4 : 1;
  const s = p.size;
  ctx.beginPath(); ctx.moveTo(x, y - s * 1.7); ctx.quadraticCurveTo(x + s * 1.1, y - s * 0.3, x, y + s * 0.6); ctx.quadraticCurveTo(x - s * 1.1, y - s * 0.3, x, y - s * 1.7);
  ctx.fillStyle = '#a8defa'; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#3b7fa6'; ctx.stroke();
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
