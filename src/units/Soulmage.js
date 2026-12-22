import { Unit } from './Unit.js';
import { charColors } from '../ai/Burn.js';
import { Spring } from '../anim/Spring.js';
import { View, PoseMix, K } from '../anim/View.js';
import { hull, even } from '../anim/Hull.js';
import { OUT, OW } from './parts.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, separation } from '../ai/Steering.js';
import { dodge } from '../ai/Dodge.js';
import { shelter } from '../ai/Guard.js';
import { initMorale, updateMorale, addFear, scareAllies, MORALE } from '../ai/Morale.js';
import { soulNeed } from '../core/Souls.js';
import { glow, spiritBurst } from '../fx/wraith.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 }, fdir = { x: 0, y: 0 }, dgo = { x: 0, y: 0, k: 1 };

// 상태별 자세 (몸 기준, ×H). r = 지팡이 쥔 오른손(앞·아래), l = 왼손, sa = 지팡이가 앞으로 기운 각도, lean = 숙임, head = 고개
const POSE = {
  idle: { rx: 0.35, ry: -0.47, lx: 0.12, ly: -0.38, sa: 0.04, lean: 0.03, head: 0 },
  move: { rx: 0.35, ry: -0.43, lx: 0.04, ly: -0.34, sa: 0.2, lean: 0.14, head: 0.04 },
  absorb: { rx: 0.37, ry: -0.46, lx: 0.38, ly: -0.36, sa: 0.32, lean: -0.03, head: -0.1 },
  gather: { rx: 0.34, ry: -0.38, lx: 0.24, ly: -0.3, sa: -0.02, lean: 0.12, head: 0.2 },
  raise: { rx: 0.38, ry: -0.74, lx: 0.36, ly: -0.56, sa: 0.08, lean: -0.08, head: -0.2 },
  draw: { rx: 0.31, ry: -0.48, lx: 0.2, ly: -0.42, sa: -0.08, lean: -0.05, head: -0.05 },
  cast: { rx: 0.44, ry: -0.52, lx: 0.1, ly: -0.36, sa: 0.62, lean: 0.12, head: 0.06 },
  flee: { rx: 0.3, ry: -0.4, lx: 0.16, ly: -0.42, sa: 0.42, lean: 0.27, head: -0.12 },
  hit: { rx: 0.3, ry: -0.5, lx: 0.2, ly: -0.5, sa: -0.12, lean: -0.16, head: -0.18 },
  stun: { rx: 0.3, ry: -0.36, lx: 0.1, ly: -0.28, sa: 0.24, lean: 0.17, head: 0.4 },
};
const LEN = 0.46, TAIL = 0.42;   // 손에서 지팡이 끝까지 위·아래 (×H)

// 영혼 주술사: 사슴 머리뼈를 쓴 주술사. 아군 뒤에 떠다니며 죽은 아군의 영혼을 모아 악령으로 되살림 (영혼·악령은 core/Souls.js).
//  영혼이 없을 땐 약한 혼불을 쏨. 본체는 약하고 느려서 적이 붙으면 물러남
export class Soulmage extends Unit {
  constructor(world, x, y) {
    super(world, 'soulmage', x, y);
    const H = (this.H = this.def.height * this.variance.scale), s = this.def.spring;
    this.view = new View(this.facing);
    this.pose = new PoseMix(POSE.idle);
    this.sLean = new Spring(s.f, s.z); this.sHead = new Spring(s.f * 1.4, 0.45); this.sKick = new Spring(s.f * 2, 0.4);
    this.sHemX = new Spring(1.7, 0.45); this.sHemY = new Spring(1.7, 0.45);   // 옷자락은 움직임을 늦게 따라옴
    this.rangeVar = rnd(0.92, 1.08);
    this.cooldown = rnd(0.2, 1.2);
    this.bank = [];          // 되살릴 차례를 기다리는 유닛 종류
    this.part = {};          // 여러 영혼이 모여야 하는 종류(닭)가 모인 수
    this.incoming = 0;       // 날아오는 중인 영혼 수
    this.raiseCD = 0; this.absorbT = 0; this.raiseN = 0;
    this.act = '';           // 'raise' 되살리기 / 'bolt' 혼불
    this.engaged = false; this.backing = false; this.closeT = 0;
    this.orb = { x: 0, y: 0, z: H };   // 지팡이 끝 (유닛 기준 바닥 위치와 높이): 영혼이 빨려 드는 곳
    this.glowK = 0; this.deathK = 0;
    initMorale(this);
    this.P = {};
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }

  // 영혼이 지팡이에 닿음
  takeSoul(type) {
    const need = soulNeed(type), n = (this.part[type] || 0) + 1;
    if (n >= need) { this.bank.push(type); this.part[type] = 0; } else this.part[type] = n;
    this.glowK = Math.min(1.3, this.glowK + 0.5); this.absorbT = 0.35;
    SFX.soulAbsorb(this.x);
  }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H, maxS = d.speed * this.variance.speed, w = this.world;
    this.retarget -= dt;
    if (this.retarget <= 0 || (this.target && !this.target.alive)) { this.retarget = 0.4; this.target = findTarget(this, w.units); }
    this.cooldown -= dt; this.raiseCD -= dt; this.absorbT -= dt;

    // --- 판단: 사거리까지만 다가가고, 적이 붙으면 물러남 ---
    let dvx = 0, dvy = 0;
    const t = this.target, flee = this.state !== 'hit' && updateMorale(this, dt, fdir);
    this.engaged = false;
    if (this.state !== 'hit') {
      const dx = t ? t.x - this.x : 0, dy = t ? t.y - this.y : 0, dist = t ? Math.hypot(dx, dy * 1.2) : Infinity, R = d.range * H * this.rangeVar;
      const near = this.backing = dist < (this.backing ? d.nearFar : d.nearR) * H;
      this.closeT = dist < d.tooClose * H ? this.closeT + dt : 0;
      const sh = flee ? shelter(this, fdir) : null, hidden = sh && sh.safe;
      if (flee && !hidden) { dvx = (sh ? sh.x : fdir.x) * maxS * MORALE.fleeSpeed; dvy = (sh ? sh.y : fdir.y) * maxS * MORALE.fleeSpeed; }
      else if (near && !hidden) { this.backOff(t); dvx = fdir.x * maxS * d.nearSpeed; dvy = fdir.y * maxS * d.nearSpeed; }
      else if (t && dist > R) { const l = Math.hypot(dx, dy) || 1; dvx = dx / l * maxS; dvy = dy / l * maxS; }
      else if (t) this.engaged = true;
      if (!this.attacking) {
        if (this.bank.length && this.raiseCD <= 0 && t) this.begin('raise');
        else if (t && dist < R * 1.1 && this.cooldown <= 0 && (this.engaged || this.closeT > d.closeMax)) { this.begin('bolt'); this.aimAt = t; }
      }
      if (this.attacking) { const k = this.act === 'raise' ? d.raiseMove : 0; dvx *= k; dvy *= k; }   // 되살리는 동안엔 느리게만 움직임
      if (t && !dvx && !dvy) this.facing = Math.sign(dx) || this.facing;
    }
    separation(this, w.grid, sep);
    dvx += sep.x * maxS * 1.6; dvy += sep.y * maxS * 1.6;
    const sp0 = Math.hypot(this.vx, this.vy);
    if (!this.attacking && this.state !== 'hit') { const s = sp0 > 6 ? 'move' : 'idle'; if (this.state !== s) this.setState(s); }
    if (this.state !== 'hit' && dodge(this, dt, dgo)) { dvx = dgo.x * dgo.sp; dvy = dgo.y * dgo.sp; }

    // --- 물리 (미끄러지듯 떠다님) ---
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey), step = (Math.hypot(dvx, dvy) > sp0 ? d.accel : d.decel) * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += ex / el * step; this.vy += ey / el * step; }
    this.integrate(dt);
    if (!this.engaged && !this.attacking && Math.abs(this.vx) > 10) this.facing = Math.sign(this.vx);

    // --- 상태 ---
    const st = this.state, ts = this.stateTime, T = this.act === 'raise' ? d.raise : d.bolt;
    if (st === 'windup' && ts >= T.windup) { if (this.act === 'raise') this.raise(); else this.fire(); this.setState('strike'); }
    else if (st === 'strike' && ts >= T.strike) this.setState('recover');
    else if (st === 'recover' && ts >= T.recover) {
      if (this.act === 'raise') this.raiseCD = d.raise.cooldown; else this.cooldown = d.bolt.cooldown * this.variance.cooldown;
      this.setState('idle');
    } else if (st === 'hit' && ts >= Math.max(0.3, this.stunDur || 0)) { if (this.stunDur > 0) addFear(this, MORALE.stunWake); this.stunDur = 0; this.setState('idle'); }
    if (this.state === 'hit' && this.stunDur > 0 && (this.starT = (this.starT || 0) - dt) <= 0) { this.starT = 0.7; FX.stars(w.particles, this, H * 1.2); }

    // --- 보는 방향 ---
    const v = this.view;
    if (this.state === 'hit') v.to(dt, v.t, 13);
    else if (t && (this.engaged || this.attacking)) v.look(dt, t.x - this.x, t.y - this.y, 9);
    else if (Math.hypot(this.vx, this.vy) > 10) v.look(dt, this.vx, this.vy, 9);
    else v.look(dt, 0, 0);
    this.computePose(dt);
  }

  begin(act) { this.act = act; this.setState('windup'); if (act === 'raise') SFX.soulRaise(this.x); }

  // 적 반대쪽으로, 벽에 닿으면 벽을 따라 물러남
  backOff(t) {
    let ax = this.x - t.x, ay = this.y - t.y; const l = Math.hypot(ax, ay) || 1; ax /= l; ay /= l;
    const b = this.world.bounds, m = 0.6 * this.H;
    if ((this.x < b.x0 + m && ax < 0) || (this.x > b.x1 - m && ax > 0)) { ax = 0; ay = Math.sign(ay) || (this.id % 2 ? 1 : -1); }
    if ((this.y < b.y0 + m && ay < 0) || (this.y > b.y1 - m && ay > 0)) { ay = 0; ax = Math.sign(ax) || (this.x < (b.x0 + b.x1) / 2 ? 1 : -1); }
    fdir.x = ax; fdir.y = ay;
  }

  // 모아 둔 영혼을 악령으로: 한 번에 raise.load만큼 (작은 유닛은 여럿, 큰 유닛은 하나)
  raise() {
    const w = this.world, H = this.H, t = this.target, cap = this.def.raise.load;
    let load = 0, i = 0, tx = t ? t.x - this.x : this.facing, ty = t ? t.y - this.y : 0;
    const l = Math.hypot(tx, ty) || 1; tx /= l; ty /= l;
    while (this.bank.length) {
      const type = this.bank[0], k = this.def.raise.weight[type] ?? 1;
      if (i > 0 && load + k > cap + 0.001) break;
      this.bank.shift(); load += k;
      const sd = ((i + this.raiseN) % 2 ? 1 : -1) * Math.ceil(i / 2 + 0.5) * 0.55, fw = 1.15 + (type === 'rhino' || type === 'ape' || type === 'ballista' ? 0.5 : 0);   // 적 쪽 앞에 옆으로 벌려서
      w.souls.raise(this, type, this.x + (tx * fw - ty * sd) * H, this.y + (ty * fw + tx * sd) * H * 0.8);
      i++;
    }
    this.raiseN++;
    this.glowK = 1.3; this.sKick.impulse(3);
    FX.slamRing(w.particles, this.x, this.y, 0.7 * H);
  }

  // 혼불: 약하지만 끝까지 따라감
  fire() {
    let t = this.aimAt; this.aimAt = null;
    if (!t || !t.alive) t = this.target;
    if (!t || !t.alive) return;
    const o = this.orb, d = this.def.bolt;
    this.world.souls.bolts.push({ x: this.x + o.x, y: this.y + o.y, z: o.z, px: this.x + o.x, py: this.y + o.y, pz: o.z, vx: 0, vy: 0, vz: 0, t: 0, sp: d.speed, target: t, dmg: d.damage * rnd(0.85, 1.15), knock: d.knock });
    this.sKick.impulse(4);
    SFX.soulBolt(this.x);
  }

  onHit(dx, dy, k) {
    this.sLean.impulse(-dx * this.facing * k * 0.03);
    if (this.state !== 'dying') { this.setState('hit'); if (k > 120 && this.hp > 0) FX.stars(this.world.particles, this, this.H * 1.2); }
  }
  onLightHit(dx) { this.sLean.impulse(-dx * this.facing * 2.5); }
  onDie(dx, k) {
    scareAllies(this);
    const H = this.H, P = this.world.particles, z = -this.P.head.y, v = this.view;
    this.flash = 3; this.target = null; this.bank.length = 0;
    spiritBurst(P, this.x, this.y, H, 10, 1.6);
    // 머리뼈와 지팡이는 떨어져 바닥에 남음
    P.spawn({ kind: 'custom', drawFn: drawSkullProp, x: this.x + this.P.head.x, y: this.y + 1, z, vx: Math.sign(dx) * (40 + Math.min(500, k) * 0.25), vy: rnd(-10, 10), vz: 150, gravity: 900, bounce: 0.3, rot: 0, rotVel: Math.sign(dx) * 5, maxLife: 1e9, size: H, dir: v.f, colors: this.def.colors, layer: 'ground' });
    P.spawn({ kind: 'custom', drawFn: drawStaffProp, x: this.x + v.f * 0.3 * H, y: this.y + 3, z: 0.5 * H, vx: v.f * 25, vy: 6, vz: 70, gravity: 800, bounce: 0.2, rot: 0, rotVel: 0, dir: v.f, maxLife: 3.4, size: H, colors: this.def.colors, layer: 'ground' });
  }
  updateDying(dt) {
    const t = this.stateTime;
    this.vx *= Math.exp(-6 * dt); this.vy *= Math.exp(-6 * dt);
    this.integrate(dt);
    this.deathK = clamp((t - 0.05) / 0.4, 0, 1) ** 2;   // 몸은 사라지고 옷만 털썩 내려앉음
    if (this.deathK >= 1 && !this.landed) { this.landed = true; SFX.bodyFall(this.x); FX.dust(this.world.particles, this.x, this.y, 6, 0.8); }
    if (t > 2.6) this.alpha = Math.max(0, 1 - (t - 2.6) / 0.8);
    if (t > 3.4) this.remove = true;
    this.computePose(dt);
  }

  computePose(dt) {
    const H = this.H, P = this.P, v = this.view, st = this.state, maxS = this.def.speed * this.variance.speed;
    const sp = Math.hypot(this.vx, this.vy), mk = clamp(sp / maxS, 0, 1), stun = st === 'hit' && this.stunDur > 0;
    let name = sp > maxS * 1.15 ? 'flee' : sp > 12 ? 'move' : 'idle';
    if (stun) name = 'stun'; else if (st === 'hit') name = 'hit';
    else if (this.attacking) name = this.act === 'raise' ? (st === 'windup' ? 'gather' : 'raise') : st === 'windup' ? 'draw' : 'cast';
    else if (this.absorbT > 0) name = 'absorb';
    const q = this.pose.to(dt, POSE[name], st === 'strike' ? 24 : 10);
    this.glowK += ((this.attacking && st === 'windup' ? 1.1 : Math.min(1, 0.25 + this.bank.length * 0.15)) - this.glowK) * Math.min(1, dt * 4);
    const kick = this.sKick.update(dt, 0), lean = this.sLean.update(dt, q.lean + (stun ? Math.sin(this.time * 4.5) * 0.08 : 0)) - kick * 0.03;
    const head = this.sHead.update(dt, lean + q.head);
    const hem = Math.min(1, maxS / 60);
    P.hemX = this.sHemX.update(dt, -this.vx / maxS * 0.15 * hem); P.hemY = this.sHemY.update(dt, -this.vy / maxS * 0.035 * hem);
    const fl = this.def.hover * H * (1 + 0.25 * Math.sin(this.time * 2.6)) * (1 - this.deathK);   // 살짝 떠 있음
    P.lift = fl; P.lean = lean; P.headA = head; P.mk = mk;
    P.base = v.p((lean * 0.62 + 0.05) * H, -0.79 * H - fl);
    P.head = v.p((lean * 0.62 + 0.05) * H, -0.85 * H - fl);
    // 지팡이 (몸 기준 3차원) → 화면
    const dg = Math.max(0, v.c * v.n) * 2;   // 오른손이 몸 앞을 지나는 비스듬한 방향에서는 지팡이를 바깥으로 빼 얼굴을 안 가리게
    const R = { x: (q.rx * (1 - 0.35 * dg) + lean * 0.3) * H, y: q.ry * H - fl - kick * 0.012 * H, s: (0.1 + 0.14 * Math.abs(v.n) + 0.2 * dg) * H }, a = q.sa + kick * 0.03, ux = Math.sin(a), uy = -Math.cos(a);
    let tail = TAIL; if (R.y - uy * tail * H > -0.01 * H) tail = (R.y + 0.01 * H) / (uy * H);   // 땅속으로 들어가지 않게
    P.R = v.p(R.x, R.y, R.s); P.L = v.p((q.lx + lean * 0.3) * H, q.ly * H - fl, -(0.1 + 0.07 * Math.abs(v.n)) * H);
    P.top = v.p(R.x + ux * LEN * H, R.y + uy * LEN * H, R.s); P.bot = v.p(R.x - ux * tail * H, R.y - uy * tail * H, R.s);
    P.shR = v.p(lean * 0.6 * H, -0.6 * H - fl, 0.09 * H); P.shL = v.p(lean * 0.6 * H, -0.6 * H - fl, -0.09 * H);
    const ox = R.x + ux * (LEN + 0.06) * H, oy = R.y + uy * (LEN + 0.06) * H;
    this.orb.x = v.gx(ox, R.s); this.orb.y = v.gy(ox, R.s); this.orb.z = -oy;
  }

  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a); this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }
  drawShadow(ctx, a) {
    const { ox, oy } = this.interp(a), H = this.H;
    ctx.globalAlpha = 0.16 * this.alpha; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(this.x + ox, this.y + oy, (0.25 + 0.08 * this.deathK) * H, 0.075 * H, 0, 0, TAU); ctx.fill();
    ctx.globalAlpha = 1;
  }

  draw(ctx, a) {
    const { ox, oy } = this.interp(a), H = this.H, P = this.P, v = this.view, c = charColors(this, this.def.colors), W = this.flash > 0, col = (k) => (W ? '#fff' : c[k]);
    ctx.save(); ctx.globalAlpha = this.alpha; ctx.translate(this.x + ox, this.y + oy); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    if (this.deathK || !this.alive) {   // 빈 옷만 내려앉음
      const k = this.deathK; ctx.scale(1 + 0.3 * k, 1 - 0.76 * k);
      drawRobe(ctx, H, v, P, col, this.time, 0.05 * H); ctx.restore(); return;
    }
    const g = this.glowK;
    glow(ctx, P.top.x, P.top.y - 0.06 * H, (0.2 + 0.17 * g) * H, 0.75 + 0.2 * Math.sin(this.time * 5));
    glow(ctx, 0, -0.01 * H, 0.3 * H, 0.5, undefined, 0.07 * H);
    if (this.attacking && this.act === 'raise') glow(ctx, 0, 0, 0.75 * H, this.state === 'windup' ? clamp(this.stateTime / this.def.raise.windup, 0, 1) * 0.8 : 0.8 * (1 - (this.state === 'recover' ? this.stateTime / this.def.raise.recover : 0)), undefined, 0.24 * H);
    const back = v.n < -0.35, front = v.n > 0.5, even2 = Math.abs(v.c) < 0.45, rNear = v.c >= 0;
    const staff = () => drawStaff(ctx, H, P.bot, P.top, col, W);
    const right = (far) => { staff(); drawSleeve(ctx, H, P.shR, P.R, col(far ? 'robeFar' : 'sleeve'), col(far ? 'handFar' : 'hand')); };
    const left = (far) => drawSleeve(ctx, H, P.shL, P.L, col(far ? 'robeFar' : 'sleeve'), col(far ? 'handFar' : 'hand'));
    if (back) { if (even2) { right(true); left(true); } else if (rNear) left(true); else right(true); }
    else if (!front) { if (rNear) left(true); else right(true); }
    if (back && !even2 && rNear) staff();
    drawRobe(ctx, H, v, P, col, this.time, 0);
    drawSkull(ctx, H, v, P.base.x, P.base.y, P.headA, col, this.state === 'hit' && this.stunDur > 0 ? 'dizzy' : W ? 'flash' : '', this.time);
    if (front) { left(false); right(false); }
    else if (!back) { if (rNear) right(false); else left(false); }
    else if (!even2) { if (rNear) drawSleeve(ctx, H, P.shR, P.R, col('sleeve'), col('hand')); else left(false); }
    ctx.restore();
  }
  drawDebug(ctx) { ctx.fillStyle = '#333'; ctx.font = '10px system-ui'; ctx.fillText(`${Math.ceil(this.hp)} ${this.state} 영혼${this.bank.length}+${this.incoming}`, this.x - 16, this.y + 14); }
}

// --- 도형 그리기 ---
function fillOut(ctx, color, w = OW) { ctx.lineWidth = w; ctx.strokeStyle = OUT; ctx.stroke(); ctx.fillStyle = color; ctx.fill(); }   // 외곽선은 바깥 반만 보임
function bez(ctx, p, w, color) {
  ctx.beginPath(); ctx.moveTo(p[0][0], p[0][1]); ctx.bezierCurveTo(p[1][0], p[1][1], p[2][0], p[2][1], p[3][0], p[3][1]);
  ctx.lineWidth = w + OW; ctx.strokeStyle = OUT; ctx.stroke(); ctx.lineWidth = w; ctx.strokeStyle = color; ctx.stroke();
}
// 옷자락 + 털 어깨. 폭은 옆모습에서 등 쪽이 더 불룩하고, 정면·뒷면에선 좌우가 같음
const HEM = [[0.13, -0.16, 0.26, -0.03], [0.38, -0.13, 0.51, -0.02], [0.64, -0.13, 0.77, -0.035], [0.87, -0.15, 1, -0.11]];
const FUR = [[0.72, 0.03, 0.62, 0.12], [0.33, 0.05, 0.02, 0.14], [-0.27, 0.05, -0.52, 0.13], [-0.8, 0.03, -1, 0.06]];
function drawRobe(ctx, H, v, P, col, time, drop) {
  const c = v.c, w = 1.12, lean = P.lean, y0 = -P.lift + drop;
  const X = (u, y) => (u * w + lean * -y * 0.9 * c + (y > -0.35 ? P.hemX * (1 + y / 0.35) * 1.5 : 0)) * H;
  const Y = (y) => y0 + (y + lean * -y * 0.9 * v.n * K + (y > -0.35 ? P.hemY * (1 + y / 0.35) * 1.5 : 0)) * H;
  const side = (q, avg, diff) => q * avg - diff * c;
  const l = (avg, diff) => side(-1, avg, diff), r = (avg, diff) => side(1, avg, diff);
  ctx.beginPath(); ctx.moveTo(X(l(0.095, 0.005), -0.72), Y(-0.72));
  ctx.bezierCurveTo(X(l(0.185, 0.015), -0.62), Y(-0.62), X(l(0.185, 0.015), -0.34), Y(-0.34), X(l(0.235, 0.035), -0.1), Y(-0.1));
  const a = l(0.235, 0.035), b = r(0.235, 0.035), at = (t) => a + (b - a) * t;
  HEM.forEach(([t1, y1, t2, y2], i) => { const wv = 0.01 * Math.sin(time * 3 + i * 1.7); ctx.quadraticCurveTo(X(at(t1), y1), Y(y1), X(at(t2), y2), Y(y2 + wv)); });
  ctx.bezierCurveTo(X(r(0.185, 0.015), -0.35), Y(-0.35), X(r(0.18, 0.01), -0.6), Y(-0.6), X(r(0.095, 0.005), -0.72), Y(-0.72)); ctx.closePath();
  fillOut(ctx, col('robe'));
  // 털 어깨 (한 덩어리)
  const fx = X(-0.01 * c, -0.63), fy = Y(-0.63);
  ctx.save(); ctx.translate(fx, fy); ctx.rotate(lean * c);
  const F = 0.19 * H;
  ctx.beginPath(); ctx.moveTo(-F, 0.06 * H); ctx.quadraticCurveTo(-1.03 * F, -0.13 * H, 0, -0.13 * H); ctx.quadraticCurveTo(1.03 * F, -0.13 * H, F, 0.05 * H);
  for (const [cx, cy, x, y] of FUR) ctx.quadraticCurveTo(cx * F, cy * H, x * F, y * H);
  ctx.closePath(); fillOut(ctx, col('fur')); ctx.restore();
}
// 넓은 소매: 어깨 → 소맷부리 + 손
function drawSleeve(ctx, H, s, h, color, skin) {
  let dx = h.x - s.x, dy = h.y - s.y; const l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, nx = -uy, ny = ux;
  const mx = s.x + dx * 0.5, my = s.y + dy * 0.5 + 0.05 * H, a = 0.05 * H, b = 0.085 * H, e = 0.045 * H, sg = uy < -0.3 && ux < 0 ? -1 : 1;
  ctx.beginPath(); ctx.arc(h.x + ux * 0.03 * H, h.y + uy * 0.03 * H, 0.043 * H, 0, TAU); fillOut(ctx, skin, OW * 1.2);
  const f = nx * 0 + ny >= 0 ? 1 : -1;   // 소맷부리는 늘 아래쪽으로 처짐
  ctx.beginPath(); ctx.moveTo(s.x + nx * a * f, s.y + ny * a * f);
  ctx.quadraticCurveTo(mx + nx * a * 1.2 * f, my + ny * a * 1.2 * f, h.x + nx * b * f, h.y + ny * b * f + 0.03 * H * sg);
  ctx.lineTo(h.x - nx * e * f, h.y - ny * e * f); ctx.quadraticCurveTo(mx - nx * a * f, my - ny * a * f - 0.02 * H, s.x - nx * a * f, s.y - ny * a * f);
  ctx.arc(s.x, s.y, a, Math.atan2(-ny * f, -nx * f), Math.atan2(ny * f, nx * f), f > 0); ctx.closePath(); fillOut(ctx, color);
}
// 지팡이: 나무 자루 + 뼈 집게가 감싼 혼불 구슬
function drawStaff(ctx, H, bot, top, col, W) {
  ctx.beginPath(); ctx.moveTo(bot.x, bot.y); ctx.lineTo(top.x, top.y);
  ctx.lineWidth = 0.036 * H + OW; ctx.strokeStyle = OUT; ctx.stroke(); ctx.lineWidth = 0.036 * H; ctx.strokeStyle = col('wood'); ctx.stroke();
  const b = [top.x, top.y];
  for (const s of [-1, 1]) bez(ctx, [[b[0] + s * 0.01 * H, b[1] + 0.03 * H], [b[0] + s * 0.12 * H, b[1] - 0.02 * H], [b[0] + s * 0.11 * H, b[1] - 0.13 * H], [b[0] + s * 0.03 * H, b[1] - 0.16 * H]], 0.026 * H, col('bone'));
  ctx.beginPath(); ctx.arc(b[0], b[1] - 0.06 * H, 0.05 * H, 0, TAU); fillOut(ctx, W ? '#fff' : '#8ff5dc', OW * 0.9);
  if (!W) glow(ctx, b[0], b[1] - 0.065 * H, 0.045 * H, 0.95, '255,255,255');
}
// 사슴 머리뼈: 머리통 + 주둥이 덩어리를 보는 방향으로 돌려 한 실루엣으로. (bx, by) = 머리 중심, pitch = 고개 숙임
const SNOUT = [[0.03, -0.02, 0.1, 0.085], [0.1, 0.025, 0.07, 0.058], [0.205, 0.075, 0.042, 0.036]];   // x, y, 옆 폭, 위아래 폭
const ANTLER = [   // 옆에서 본 뿔 가지: [x, y, 옆으로 벌어짐] 네 점 + 굵기
  [[-0.05, -0.19, 0.06], [-0.02, -0.29, 0.1], [0, -0.33, 0.12], [0.05, -0.36, 0.13], 0.026],
  [[0, -0.09, 0.045], [-0.02, -0.25, 0.09], [-0.22, -0.19, 0.17], [-0.24, -0.39, 0.2], 0.034],
];
const RINGS = 12;
function drawSkull(ctx, H, v, bx, by, pitch, col, mode, time) {
  const c = v.c, n = v.n, lat = Math.min(1, Math.abs(n) * 1.25), cp = Math.cos(pitch + 0.06), sp = Math.sin(pitch + 0.06), dk = n > 0 ? 0.95 : 0.7;
  const at = (x, y, s) => { const X = x * cp - y * sp, Y = x * sp + y * cp; return [bx + (X * c - s * n) * H, by + (Y + (X * n * dk + s * c * lat) * K) * H]; };
  const antlers = () => {
    for (const sd of c >= 0 ? [-1, 1] : [1, -1]) {
      const far = (sd * c < 0 ? 1 : 0) * Math.min(1, Math.abs(c) * 1.4), px = 0.07 * far;   // 옆모습에선 먼 쪽 뿔이 조금 앞에 비껴 보임
      for (const A of ANTLER) bez(ctx, [0, 1, 2, 3].map((i) => at(A[i][0] + px, A[i][1], A[i][2] * sd)), A[4] * H, col(far > 0.4 ? 'antlerFar' : 'antler'));
    }
  };
  if (n > -0.45) antlers();
  const pts = [];
  for (const [x, y, w, h] of SNOUT) for (let i = 0; i < RINGS; i++) { const a = i / RINGS * TAU; pts.push(at(x + (1 - lat) * Math.cos(a) * h * 0.8, y + Math.sin(a) * h, Math.cos(a) * w * lat)); }
  const sn = even(hull(pts), 14), cr = at(-0.02, -0.035, 0), r = 0.108 * H;
  const snout = () => { ctx.beginPath(); const m = sn.length; ctx.moveTo((sn[m - 1][0] + sn[0][0]) / 2, (sn[m - 1][1] + sn[0][1]) / 2); for (let i = 0; i < m; i++) { const p = sn[i], q = sn[(i + 1) % m]; ctx.quadraticCurveTo(p[0], p[1], (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); } ctx.closePath(); };
  const cran = () => { ctx.beginPath(); ctx.arc(cr[0], cr[1], r, 0, TAU); };
  ctx.lineWidth = OW; ctx.strokeStyle = OUT; snout(); ctx.stroke(); cran(); ctx.stroke();
  ctx.fillStyle = col('bone'); snout(); ctx.fill(); cran(); ctx.fill();
  // 눈구멍 속 혼불 + 콧구멍
  for (const sd of [-1, 1]) {
    if (0.03 * n + sd * 0.075 * c < 0.004) continue;
    const e = at(0.03, -0.025, 0.066 * sd), sq = 1 - 0.18 * lat;
    ctx.beginPath(); ctx.ellipse(e[0], e[1], 0.041 * H * sq, 0.038 * H, 0.3 * v.f * (1 - lat), 0, TAU); ctx.fillStyle = mode === 'flash' ? '#bbb' : '#17131c'; ctx.fill();
    if (mode === 'dizzy') { ctx.strokeStyle = '#8ff5dc'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(e[0], e[1], 0.02 * H, time * 9, time * 9 + 4.4); ctx.stroke(); }
    else if (mode === '') { glow(ctx, e[0], e[1], 0.068 * H, 0.9); ctx.fillStyle = '#d6fff4'; ctx.beginPath(); ctx.arc(e[0], e[1], 0.019 * H, 0, TAU); ctx.fill(); }
    if (n > -0.3) { const q = at(0.2, 0.062, 0.02 * sd * lat); ctx.fillStyle = '#17131c'; ctx.beginPath(); ctx.ellipse(q[0], q[1], (0.019 - 0.007 * lat) * H, 0.011 * H, 0.6 * v.f * (1 - lat), 0, TAU); ctx.fill(); }
  }
  if (n <= -0.45) antlers();
}
const SIDE = { c: 1, n: 0, f: 1 };
function drawSkullProp(ctx, p, x, y) {
  if (p.z === 0 && p.vz === 0) p.rot += (Math.round(p.rot / TAU) * TAU - p.rot) * 0.2;   // 멈추면 바로 앉음
  ctx.globalAlpha = 1; ctx.save(); ctx.translate(x, y - 0.09 * p.size); ctx.scale(p.dir, 1); ctx.rotate(p.rot * p.dir); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  drawSkull(ctx, p.size, SIDE, 0, 0, 0, (k) => p.colors[k], 'dead', 0); ctx.restore();
}
function drawStaffProp(ctx, p, x, y, t) {
  const k = Math.min(1, p.life / 0.35), a = 0.1 + 1.35 * k * k, H = p.size, u = [Math.sin(a), -Math.cos(a)];
  ctx.globalAlpha = t > 0.76 ? (1 - t) / 0.24 : 1; ctx.save(); ctx.translate(x, y); ctx.scale(p.dir, 1); ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  drawStaff(ctx, H, { x: -u[0] * TAIL * H, y: -u[1] * TAIL * H - 2 }, { x: u[0] * LEN * H, y: u[1] * LEN * H }, (n) => p.colors[n], false); ctx.restore();
}
