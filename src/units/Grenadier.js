import { Soldier } from './Soldier.js';
import { OUT, OW, seg, limb, hand, boot, backHead, eyes } from './parts.js';
import { charColors } from '../ai/Burn.js';
import { K, armIK } from '../anim/View.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, isFoe } from '../ai/Steering.js';
import { updateMorale } from '../ai/Morale.js';
import { shelter } from '../ai/Guard.js';
import { AIR, flightTime } from '../core/Grenades.js';
import * as SFX from '../audio/Sfx.js';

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
    const h = P.armN.f, hx = this.x + h.x, hz = Math.max(0, h.d * K - h.y);   // 손의 바닥 위치와 높이로 나눔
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

  // 몸 기준 좌표(앞 x, 아래 y, 오른쪽 s)로 잡고 보는 방향으로 돌림 (솔져와 같은 방식). 오른손으로 던짐
  computePose(dt) {
    super.computePose(dt);
    const H = this.H, P = this.P, L = this.L, v = this.view, q = this.throwQ, dying = this.state === 'dying';
    const [, tx, ty, ln, fx, fy] = throwKey(q);
    // 던지기 기울기만큼 상체를 엉덩이 기준으로 더 기울임
    const { hx, hipY, breath, tl } = P.body, lean = P.body.lean + ln, hd = P.body.hd + ln * 1.5;
    const nx = hx + Math.sin(lean) * tl, ny = hipY - Math.cos(lean) * tl + breath;
    P.neck = v.p(nx, ny);
    P.head = v.p(nx + Math.sin(hd) * 0.12 * H, ny - Math.cos(hd) * 0.12 * H);
    P.headA = hd * v.c;
    const Sx = hx + Math.sin(lean) * tl * 0.86, Sy = hipY - Math.cos(lean) * tl * 0.86 + breath;
    let hN = { x: Sx + tx * H, y: Sy + ty * H, s: (0.09 + 0.1 * Math.abs(v.n)) * H }, hF = { x: Sx + fx * H, y: Sy + fy * H, s: -0.08 * H };
    if (dying) {   // 한 팔은 배 위로, 한 팔은 머리 위로 늘어짐
      const k = Math.min(1, this.stateTime / 0.35);
      hN = { x: Sx + 0.13 * H, y: Sy + lerp(0.05, 0.17, k) * H, s: 0.03 * H };
      hF = { x: Sx + lerp(0.2, -0.06, k) * H, y: Sy - 0.3 * k * H, s: -0.08 * H };
    }
    P.armN = armIK(v, { x: Sx, y: Sy, s: 0.07 * H }, hN, L.a1, L.a2, 0.5, tx < 0 ? -1 : 1);
    P.armF = armIK(v, { x: Sx - 0.015 * H, y: Sy, s: -0.07 * H }, hF, L.a1, L.a2, -0.5);
    P.bombA = q > 0.05 && q < RELEASE ? Math.atan2(P.armN.f.y - P.armN.k.y, P.armN.f.x - P.armN.k.x) + Math.PI / 2 : 0.25 * v.c;
    // 던진 뒤엔 빈손이다가 다음 던지기 직전에 새로 꺼냄
    P.hold = !dying && q < RELEASE && (q > 0 || this.cooldown < 0.6);
    if (!this.hatF || Math.abs(v.c) > 0.2) this.hatF = v.f;   // 베레모가 처진 쪽 (정면에서 까딱거리지 않게)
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
    ctx.translate(this.x + ox, this.y + oy);
    if (this.deathA) ctx.rotate(-this.deathA * this.facing);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const v = this.view, legW = 0.105 * H, armW = 0.082 * H, torsoW = (0.225 + 0.035 * Math.abs(v.n)) * H, headR = 0.105 * H;
    const back = v.n < -0.35, front = v.n > 0.5, even = Math.abs(v.c) < 0.45;   // 등을 보임 / 얼굴을 보임 / 거의 정면·뒷면
    const nr = v.c >= 0 ? 'N' : 'F', fr = v.c >= 0 ? 'F' : 'N';                 // 보는 사람에게 가까운 쪽 / 먼 쪽 팔다리
    const legNr = P['leg' + nr], legFr = P['leg' + fr];
    const arm = (k, far) => {   // 오른손(N)이면 수류탄을 쥔 채로
      const A = P['arm' + k];
      const bomb = () => { if (k !== 'N' || !P.hold) return; ctx.save(); ctx.translate(A.f.x, A.f.y); ctx.rotate(P.bombA); drawGrenade(ctx, H, W ? WHITE : c); ctx.restore(); };
      if (!front) bomb();
      limb(ctx, A, armW, col(far ? 'uniformFar' : 'uniform'));
      if (front) bomb();   // 정면에선 팔보다 앞에 보임
      hand(ctx, A.f, H, col(far ? 'skinFar' : 'skin'));
    };
    if (back) { arm(fr, !even); if (even) arm(nr); }
    limb(ctx, legFr, legW, col(even ? 'pants' : 'pantsFar')); boot(ctx, v, legFr.f, H, col('boot'));
    if (!back && !front) arm(fr, true);
    // 가까운 다리 + 몸통 + 머리: 외곽선 먼저, 채우기 나중 (한 실루엣)
    for (const pass of [0, 1]) {
      const ow = pass ? 0 : OW;
      ctx.strokeStyle = pass ? col('pants') : OUT;
      seg(ctx, legNr.h, legNr.k, legW + ow); seg(ctx, legNr.k, legNr.f, legW + ow);
      ctx.strokeStyle = pass ? col('uniform') : OUT;
      seg(ctx, P.hip, P.neck, torsoW + ow);
      ctx.beginPath(); ctx.arc(P.head.x, P.head.y, headR + ow / 2, 0, TAU); ctx.fillStyle = pass ? col('skin') : OUT; ctx.fill();
    }
    boot(ctx, v, legNr.f, H, col('boot'));
    // 어깨끈(왼어깨 → 오른쪽 허리) + 허리띠 + 수류탄 주머니 (몸통 축 기준)
    const sg = clamp((v.c + v.n) * 1.5, -1, 1), hw = torsoW / 2, px = v.gx(-0.085 * H, 0.08 * H);
    ctx.save();
    ctx.translate(P.hip.x, P.hip.y); ctx.rotate(Math.atan2(P.neck.x - P.hip.x, P.hip.y - P.neck.y));
    ctx.lineCap = 'butt'; ctx.strokeStyle = col('strap'); ctx.lineWidth = 0.042 * H;
    ctx.beginPath(); ctx.moveTo(0.085 * H * sg, -0.27 * H); ctx.lineTo(-0.1 * H * sg, -0.06 * H); ctx.moveTo(-hw, -0.02 * H); ctx.lineTo(hw, -0.02 * H); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(px - 0.065 * H, -0.05 * H, 0.13 * H, 0.12 * H, 0.025 * H); fillOut(ctx, col('pouch'), OW * 0.65);
    ctx.beginPath(); ctx.moveTo(px - 0.065 * H, -0.005 * H); ctx.lineTo(px + 0.065 * H, -0.005 * H); ctx.stroke();
    ctx.restore();
    ctx.lineCap = 'round';
    // 얼굴 + 베레모
    if (!W) backHead(ctx, v, P.head, headR, c.hair, c.skin);
    eyes(ctx, v, P.head, H, this.state === 'dying' ? 'dead' : this.state === 'hit' && this.stunDur > 0 ? 'dizzy' : '', this.time);
    if (this.hasHelmet) {
      ctx.save(); ctx.translate(P.head.x, P.head.y); ctx.rotate(P.headA); ctx.scale(this.hatF, 1);
      ctx.translate(-0.005 * H, -0.022 * H); drawBeret(ctx, H, col('helmet'), clamp((-v.n - 0.12) / 0.4, 0, 1));
      ctx.restore();
    }
    if (front) { arm(fr); arm(nr); } else if (!back || !even) arm(nr);
    ctx.restore();
  }
}

// --- 도형 그리기 ---
const WHITE = { stick: '#fff', bomb: '#fff' };
function fillOut(ctx, color, w) { ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = w; ctx.stroke(); }
// 베레모: 뒤로 처진 납작한 모자 + 띠. bk 1 = 뒤에서 봄: 처진 천이 뒤통수를 넉넉히 덮고 띠는 가늘게
function drawBeret(ctx, H, color, bk = 0) {
  const d = 0.04 * bk * H;
  ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(0.115 * H, -0.045 * H + d);
  ctx.bezierCurveTo(0.13 * H, -0.15 * H, -0.02 * H, -0.175 * H, -0.12 * H, -0.12 * H);
  ctx.bezierCurveTo(-0.19 * H, -0.08 * H, -0.17 * H, -0.02 * H + d, -0.11 * H, -0.035 * H + d);
  if (bk) ctx.quadraticCurveTo(0, -0.04 * H + d * 1.6, 0.115 * H, -0.045 * H + d);
  ctx.closePath(); fillOut(ctx, color, OW * 0.8);
  if (bk > 0.5) return;
  ctx.lineCap = 'butt'; ctx.lineWidth = 0.035 * H;
  ctx.beginPath(); ctx.moveTo(-0.11 * H, -0.035 * H + d); ctx.lineTo(0.115 * H, -0.045 * H + d); ctx.stroke();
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
