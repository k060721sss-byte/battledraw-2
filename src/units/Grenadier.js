import { Soldier, seg, limb, hand, boot } from './Soldier.js';
import { charColors } from '../ai/Burn.js';
import { solve2 } from '../anim/IK.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, isFoe } from '../ai/Steering.js';
import { updateMorale } from '../ai/Morale.js';
import { shelter } from '../ai/Guard.js';
import { AIR, flightTime } from '../core/Grenades.js';
import * as SFX from '../audio/Sfx.js';

const OUT = '#1a1a1a';
const OW = 3.2;
const TAU = Math.PI * 2;
const fdir = { x: 0, y: 0 };
const spot = { x: 0, y: 0 };

// 던지기 자세 열쇠: [진행 0~1, 던지는 손 x, y (어깨 기준 ×H), 몸 기울기, 앞손 x, y]
const RELEASE = 0.6;
const KEYS = [
  [0.0, 0.13, 0.10, 0.02, 0.17, 0.12],       // 들고 있기
  [0.42, -0.25, -0.10, -0.24, 0.27, -0.13],  // 뒤로 젖히고 앞손으로 겨눔
  [RELEASE, 0.24, -0.19, 0.16, 0.10, 0.12],  // 놓는 순간
  [0.75, 0.22, 0.14, 0.30, -0.10, 0.18],     // 휘두른 뒤
  [1.0, 0.13, 0.10, 0.02, 0.17, 0.12],
];
const key = [];
function throwKey(q) {
  let i = 0; while (i < KEYS.length - 2 && q > KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = clamp((q - a[0]) / (b[0] - a[0]), 0, 1), e = t * t * (3 - 2 * t);
  for (let j = 0; j < a.length; j++) key[j] = lerp(a[j], b[j], e);
  return key;
}

// 수류탄병: 뭉친 적에게 포물선으로 던져 한꺼번에 다치게 함. 적이 붙으면 물러나며 던짐.
// 몸·걸음·공포는 솔져와 같고, 판단과 던지는 동작만 다름
export class Grenadier extends Soldier {
  constructor(world, x, y) {
    super(world, x, y, 'grenadier');
    this.closeT = 0;
  }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H, maxS = d.speed * this.variance.speed;

    this.retarget -= dt;
    if (this.retarget <= 0 || (this.target && !this.target.alive)) {
      this.retarget = 0.4;
      this.target = findTarget(this, this.world.units);
    }
    this.cooldown -= dt;
    let dvx = 0, dvy = 0;
    const t = this.target;
    if (!t) this.engaged = false;
    const flee = this.state !== 'hit' && updateMorale(this, dt, fdir);
    if (t && this.state !== 'hit') {
      const dx = t.x - this.x, dy = t.y - this.y, dist = Math.hypot(dx, dy * 1.2);
      const R = d.range * H * this.rangeVar;
      const inR = dist < (this.engaged ? R * 1.1 : R);
      const near = this.backing = dist < (this.backing ? d.nearFar : d.nearR) * H;   // 물러나기 시작하면 넉넉히 벌어질 때까지
      this.closeT = dist < d.tooClose * H ? this.closeT + dt : 0;
      const sh = flee ? shelter(this, fdir) : null;
      const hidden = sh && sh.safe;   // 방패병 뒤에 숨음: 돌아서서 던짐
      const calm = !flee || hidden || dist > d.nearR * H;
      if (!this.attacking) {
        const ready = this.cooldown <= 0 && inR && calm && (this.closeT === 0 || this.closeT > d.closeMax);
        if (ready && this.pickSpot(R * 1.1)) {
          this.engaged = true;
          this.startAim();
        } else if (flee && !hidden) {
          this.engaged = false;
          dvx = (sh ? sh.x : fdir.x) * maxS * 1.4; dvy = (sh ? sh.y : fdir.y) * maxS * 1.4;
        } else if (near && !hidden) {
          this.engaged = false;
          this.backOff(t);
          dvx = fdir.x * maxS * d.nearSpeed; dvy = fdir.y * maxS * d.nearSpeed;
        } else if (!inR) {
          this.engaged = false;
          const l = Math.hypot(dx, dy) || 1;
          dvx = (dx / l) * maxS; dvy = (dy / l) * maxS;
        } else {
          this.engaged = true;
          this.facing = Math.sign(dx) || this.facing;
        }
      }
    } else if (flee) {
      this.engaged = false;
      dvx = fdir.x * maxS * 1.4; dvy = fdir.y * maxS * 1.4;
    }
    this.drive(dt, dvx, dvy, maxS);
  }

  // 적 반대쪽으로, 벽에 닿으면 벽을 따라 물러남
  backOff(t) {
    let ax = this.x - t.x, ay = this.y - t.y; const l = Math.hypot(ax, ay) || 1; ax /= l; ay /= l;
    const b = this.world.bounds, m = 0.6 * this.H;
    if ((this.x < b.x0 + m && ax < 0) || (this.x > b.x1 - m && ax > 0)) { ax = 0; ay = Math.sign(ay) || (this.id % 2 ? 1 : -1); }
    if ((this.y < b.y0 + m && ay < 0) || (this.y > b.y1 - m && ay > 0)) { ay = 0; ax = Math.sign(ax) || (this.x < (b.x0 + b.x1) / 2 ? 1 : -1); }
    fdir.x = ax; fdir.y = ay;
  }

  // 사거리 안에서 폭발에 가장 많이 휘말릴 적을 고름 (가까운 적·아직 아무도 안 노린 곳 우선). 땅에 있는 적이 없으면 false
  pickSpot(R) {
    const w = this.world, H = this.H, B = this.def.blast * H;
    let best = null, bs = 0;
    for (const o of w.units) {
      if (!o.alive || !isFoe(this, o) || (o.alt || 0) > AIR) continue;
      const dist = Math.hypot(o.x - this.x, (o.y - this.y) * 1.2);
      if (dist > R) continue;
      let v = 0;
      w.grid.query(o.x, o.y, B, (p) => {
        if (p.alive && isFoe(this, p) && Math.hypot(p.x - o.x, (p.y - o.y) * 1.4) < B) v += Math.min(1, p.hp / 40) + 0.25;
      });
      v *= 1.25 - 0.5 * dist / R;
      v /= 1 + w.grenades.incoming(this, o.x, o.y, B);
      if (v > bs) { bs = v; best = o; }
    }
    if (best) this.aimAt = best;
    return !!best;
  }

  startAim() {
    this.facing = Math.sign(this.aimAt.x - this.x) || this.facing;
    this.setState('windup');
  }

  // 놓는 순간: 노린 적이 움직이는 쪽을 조금 앞질러 던짐
  fire() {
    const P = this.P, H = this.H, w = this.world, d = this.def;
    let o = this.aimAt;
    if (!o || !o.alive || (o.alt || 0) > AIR) o = this.pickSpot(d.range * H * 1.2) ? this.aimAt : null;
    this.aimAt = null;
    if (!o) return;   // 던질 곳이 없어짐
    const hx = this.x + this.facing * P.armN.h.x, hz = -P.armN.h.y;
    const T = flightTime(Math.hypot(o.x - hx, o.y - this.y)) + d.fuse;
    const lead = Math.min(T, 0.8) * 0.85;
    spot.x = o.x + o.vx * lead; spot.y = o.y + o.vy * lead;
    // 사거리 밖으로는 못 던짐
    const dx = spot.x - this.x, dy = spot.y - this.y, l = Math.hypot(dx, dy), M = d.range * H * 1.25;
    if (l > M) { spot.x = this.x + dx / l * M; spot.y = this.y + dy / l * M; }
    const b = w.bounds;
    w.grenades.throw(this, hx, this.y, hz, clamp(spot.x, b.x0, b.x1), clamp(spot.y, b.y0, b.y1));
    SFX.grenadeThrow(this.x);
    this.closeT = 0;
  }

  // 던지기 동작의 진행 0~1
  get throwQ() {
    const d = this.def, t = this.stateTime;
    if (this.state === 'windup') return RELEASE * clamp(t / d.windup, 0, 1);
    if (this.state === 'strike') return RELEASE + 0.15 * clamp(t / d.strike, 0, 1);
    if (this.state === 'recover') return 0.75 + 0.25 * clamp(t / d.recover, 0, 1);
    return 0;
  }

  computePose(dt) {
    super.computePose(dt);
    const H = this.H, P = this.P, L = this.L, q = this.throwQ;
    const [, hx, hy, ln, fx, fy] = throwKey(q);
    // 던지기 기울기만큼 상체를 엉덩이 기준으로 돌림
    const c = Math.cos(ln), s = Math.sin(ln);
    for (const p of [P.neck, P.S, P.head]) {
      const x = p.x - P.hip.x, y = p.y - P.hip.y;
      p.x = P.hip.x + x * c - y * s; p.y = P.hip.y + x * s + y * c;
    }
    P.headA += ln * 0.5;
    const S = P.S, F = { x: S.x - 0.025 * H, y: S.y };
    const n = solve2(S.x, S.y, S.x + hx * H, S.y + hy * H, L.a1, L.a2, hx < 0 ? -1 : 1, {});
    const f = solve2(F.x, F.y, F.x + fx * H, F.y + fy * H, L.a1, L.a2, 1, {});
    P.armN = { s: S, e: { x: n.jx, y: n.jy }, h: { x: n.ex, y: n.ey } };
    P.armF = { s: F, e: { x: f.jx, y: f.jy }, h: { x: f.ex, y: f.ey } };
    P.bombA = q > 0.05 && q < RELEASE ? Math.atan2(n.ey - n.jy, n.ex - n.jx) + Math.PI / 2 : 0.25;
    // 던진 뒤엔 빈손이다가 다음 던지기 직전에 새로 꺼냄
    P.hold = this.state !== 'dying' && q < RELEASE && (q > 0 || this.cooldown < 0.6);
    // 다리 끝이 군화 밑으로 삐져나오지 않게 발목에서 끊음
    for (const l of [P.legN, P.legF]) l.a = { x: l.f.x, y: l.f.y - 0.045 * H };
  }

  dropHat(vx) {
    const H = this.H;
    this.world.particles.spawn({ kind: 'custom', drawFn: drawBeretProp, x: this.x, y: this.y, z: H, vx, vy: 0, vz: 170, gravity: 900, bounce: 0.2,
      rot: 0, rotVel: vx > 0 ? 7 : -7, maxLife: 1e9, size: H, color: this.def.colors.helmet, layer: 'ground' });
  }

  draw(ctx, a) {
    const { ox, oy } = this.interp(a);
    const P = this.P, H = this.H, c = charColors(this, this.def.colors);
    const W = this.flash > 0, col = (k) => (W ? '#fff' : c[k]);
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy); ctx.scale(this.facing, 1);
    if (this.deathA) ctx.rotate(-this.deathA);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const legW = 0.105 * H, armW = 0.082 * H, torsoW = 0.225 * H, headR = 0.105 * H;
    // 먼 쪽 다리·팔
    limb(ctx, { h: P.legF.h, k: P.legF.k, f: P.legF.a }, legW, col('pantsFar')); boot(ctx, P.legF, H, col('boot'));
    limb(ctx, { h: P.armF.s, k: P.armF.e, f: P.armF.h }, armW, col('uniformFar')); hand(ctx, P.armF.h, H, col('skinFar'));
    // 가까운 다리 + 몸통 + 머리: 외곽선 먼저, 채우기 나중 (한 실루엣)
    for (const pass of [0, 1]) {
      const ow = pass ? 0 : OW;
      ctx.strokeStyle = pass ? col('pants') : OUT;
      seg(ctx, P.legN.h, P.legN.k, legW + ow); seg(ctx, P.legN.k, P.legN.a, legW + ow);
      ctx.strokeStyle = pass ? col('uniform') : OUT;
      seg(ctx, P.hip, P.neck, torsoW + ow);
      ctx.beginPath(); ctx.arc(P.head.x, P.head.y, headR + ow / 2, 0, TAU); ctx.fillStyle = pass ? col('skin') : OUT; ctx.fill();
    }
    boot(ctx, P.legN, H, col('boot'));
    // 어깨끈 + 허리띠 + 수류탄 주머니 (몸통 축 기준)
    ctx.save();
    ctx.translate(P.hip.x, P.hip.y); ctx.rotate(Math.atan2(P.neck.x - P.hip.x, P.hip.y - P.neck.y));
    ctx.lineCap = 'butt'; ctx.strokeStyle = col('strap'); ctx.lineWidth = 0.042 * H;
    ctx.beginPath(); ctx.moveTo(0.085 * H, -0.27 * H); ctx.lineTo(-0.1 * H, -0.06 * H); ctx.moveTo(-0.112 * H, -0.02 * H); ctx.lineTo(0.112 * H, -0.02 * H); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(-0.15 * H, -0.05 * H, 0.13 * H, 0.12 * H, 0.025 * H); fillOut(ctx, col('pouch'), OW * 0.65);
    ctx.beginPath(); ctx.moveTo(-0.15 * H, -0.005 * H); ctx.lineTo(-0.02 * H, -0.005 * H); ctx.stroke();
    ctx.restore();
    // 눈 + 베레모
    ctx.save(); ctx.translate(P.head.x, P.head.y); ctx.rotate(P.headA);
    if (this.state === 'dying') {
      const x = 0.05 * H, y = -0.006 * H, r = 0.022 * H;
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); ctx.stroke();
    } else { ctx.fillStyle = OUT; ctx.beginPath(); ctx.arc(0.05 * H, -0.006 * H, 0.022 * H, 0, TAU); ctx.fill(); }
    if (this.hasHelmet) { ctx.translate(-0.005 * H, -0.022 * H); drawBeret(ctx, H, col('helmet')); }
    ctx.restore();
    // 수류탄 → 던지는 팔
    if (P.hold) { ctx.save(); ctx.translate(P.armN.h.x, P.armN.h.y); ctx.rotate(P.bombA); drawGrenade(ctx, H, W ? WHITE : c); ctx.restore(); }
    limb(ctx, { h: P.armN.s, k: P.armN.e, f: P.armN.h }, armW, col('uniform')); hand(ctx, P.armN.h, H, col('skin'));
    ctx.restore();
  }
}

// --- 도형 그리기 ---
const WHITE = { stick: '#fff', bomb: '#fff' };
function fillOut(ctx, color, w) { ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = w; ctx.stroke(); }
// 베레모: 뒤로 처진 납작한 모자 + 띠
function drawBeret(ctx, H, color) {
  ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(0.115 * H, -0.045 * H);
  ctx.bezierCurveTo(0.13 * H, -0.15 * H, -0.02 * H, -0.175 * H, -0.12 * H, -0.12 * H);
  ctx.bezierCurveTo(-0.19 * H, -0.08 * H, -0.17 * H, -0.02 * H, -0.11 * H, -0.035 * H);
  ctx.closePath(); fillOut(ctx, color, OW * 0.8);
  ctx.lineCap = 'butt'; ctx.lineWidth = 0.035 * H;
  ctx.beginPath(); ctx.moveTo(-0.11 * H, -0.035 * H); ctx.lineTo(0.115 * H, -0.045 * H); ctx.stroke();
}
function drawBeretProp(ctx, p, x, y) {
  ctx.globalAlpha = 1;
  ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot); ctx.translate(0, 0.08 * p.size);
  drawBeret(ctx, p.size, p.color);
  ctx.restore();
}
// 막대 수류탄: 쥔 손이 원점, 머리는 위(-y)
export function drawGrenade(ctx, H, c) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.roundRect(-0.018 * H, -0.12 * H, 0.036 * H, 0.18 * H, 0.012 * H); fillOut(ctx, c.stick, OW * 0.6);
  ctx.beginPath(); ctx.roundRect(-0.05 * H, -0.22 * H, 0.1 * H, 0.115 * H, 0.018 * H); fillOut(ctx, c.bomb, OW * 0.7);
}
