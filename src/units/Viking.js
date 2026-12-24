import { Unit } from './Unit.js';
import { charColors } from '../ai/Burn.js';
import { Spring } from '../anim/Spring.js';
import { View, PoseMix, legIK, armIK, reachDown, nearFoot } from '../anim/View.js';
import { OUT, OW, seg, limb, hand, boot, backHair, eyes } from './parts.js';
import { Gait } from '../anim/Gait.js';
import { clamp, lerp } from '../anim/Ease.js';
import { dodge } from '../ai/Dodge.js';
const dgo = { x: 0, y: 0, k: 1 };
import { findTarget, separation, isFoe, effR } from '../ai/Steering.js';
import { skyWait, swat } from '../ai/Sky.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';
const SW = { x: 0, y: 0, run: false };

const AX = 1.35;               // 도끼날 크기 (시안 v3 확정)
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 };
// 상태별 자세 (단위 H, 어깨 기준). x·y·s = 아래쪽 손(앞·아래·오른쪽), a = 도끼 자루 기울기(-π/2 = 위), side = 자루가 바깥으로 비낀 정도,
//  ab·sb = 등을 보일 때의 a·side (도끼가 몸에 가리지 않게), lean = 상체 숙임, hip = 무릎 굽힘, head = 고개, st = 앞뒤로 벌린 발
const POSE = {
  carry: { x: 0.11, y: 0.18, s: 0.05, a: -2.2, side: 0.5, lean: 0, hip: 0, head: 0, st: 0 },         // 어깨에 멤
  run: { x: 0.12, y: 0.15, s: 0.05, a: -2.4, side: 0.5, lean: 0.3, hip: 0.03, head: -0.1, st: 0 },
  guard: { x: 0.13, y: 0.17, s: 0.03, a: -1.0, side: 0.25, lean: 0.12, hip: 0.035, head: 0.05, st: 0.8 },   // 틈 보기: 도끼를 앞에 세워 잡음
  raised: { x: -0.03, y: -0.25, s: 0.02, a: -2.75, side: 0.2, ab: -1.95, sb: 0.3, lean: -0.14, hip: 0.02, head: -0.1, st: 1 },  // 머리 위로 치켜듦
  down: { x: 0.24, y: 0.1, s: 0.0, a: 0.55, side: 0.12, ab: 0.3, sb: 0.6, lean: 0.44, hip: 0.07, head: 0.05, st: 1.3 },       // 내려찍어 박힘
  hit: { x: 0.08, y: 0.17, s: 0.05, a: -1.8, side: 0.5, lean: -0.2, hip: 0.03, head: -0.2, st: 0.8 },
  stun: { x: 0.13, y: 0.25, s: 0.05, a: 0.95, side: 0.2, lean: 0.24, hip: 0.07, head: 0.4, st: 0.5 },       // 도끼를 땅에 늘어뜨리고 비틀
};
for (const k in POSE) { const p = POSE[k]; p.ab ??= p.a; p.sb ??= p.side; }
const mixP = (p, q, k, o) => { for (const i in q) o[i] = lerp(p[i], q[i], k); return o; };
const ease = (k) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(k, 0, 1));

// 바이킹: 뿔투구 + 큰 양손도끼. 빠르게 뛰어다니며 머리 위에서 내려찍기 (느리지만 강함, 앞쪽 여러 명)
export class Viking extends Unit {
  constructor(world, x, y) {
    super(world, 'viking', x, y);
    const H = (this.H = this.def.height * this.variance.scale);
    this.view = new View(this.facing);
    this.pose = new PoseMix(POSE.carry);
    this.L = { l1: 0.22 * H, l2: 0.22 * H, a1: 0.165 * H, a2: 0.165 * H };
    this.gait = new Gait([
      { id: 'legN', kind: 'leg', near: true, group: 0 },
      { id: 'legF', kind: 'leg', near: false, group: 1 },
    ]);
    this.gait.lastGroup = Math.random() < 0.5 ? 0 : 1;
    this.legs = { N: this.gait.limbs[0], F: this.gait.limbs[1] };
    const s = this.def.spring;
    this.sBob = new Spring(s.f * 1.3, s.z * 0.8);
    this.sLean = new Spring(s.f, s.z);
    this.sHead = new Spring(s.f * 1.5, 0.45);
    this.sRun = new Spring(s.f, 0.9);
    this.cooldown = rnd(0, 0.5);
    this.strafe = Math.random() < 0.5 ? -1 : 1;
    this.strafeT = 0;
    this.deathA = 0; this.deathV = 0; this.ghosted = false; this.landed = false; this.hasHelmet = true; this.hasAxe = true;
    this.P = {};
    this.gait.reset((l) => this.ideal(l));
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }
  setStateKeep(s) { if (this.state !== s) this.setState(s); }

  ideal(l) {
    const H = this.H, v = this.view, n = l.near ? 1 : -1, sx = -n * 0.1 * this.pose.v.st * H, ss = n * 0.055 * H;
    const k = Math.min(1, 0.16 * H / (Math.hypot(this.vx, this.vy) * 0.13 + 0.01));   // 뛰어들 때 발이 몸보다 너무 앞서지 않게
    return { x: this.x + this.vx * 0.13 * k + v.gx(sx, ss), y: this.y + this.vy * 0.13 * k + v.gy(sx, ss) };
  }
  // 보는 방향: 싸우는 거리면 적, 아니면 가는 쪽
  turn(dt) {
    const v = this.view, t = this.target, sp = Math.hypot(this.vx, this.vy);
    if (this.state === 'hit') v.to(dt, v.t, 13);
    else if (t && t.alive && (this.attacking || Math.hypot(t.x - this.x, t.y - this.y) < 2.2 * this.H)) v.look(dt, t.x - this.x, t.y - this.y);
    else if (sp > 10) v.look(dt, this.vx, this.vy);
    else v.look(dt, 0, 0);
  }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H, vs = this.variance.speed;

    // --- AI: 멀면 달려가고, 가까우면 내려찍기. 쿨다운 동안은 옆으로 깡충깡충 돌며 틈을 봄 ---
    this.retarget -= dt;
    if (this.retarget <= 0 || (this.target && !this.target.alive)) {
      this.retarget = 0.4;
      this.target = findTarget(this, this.world.units);
    }
    this.cooldown -= dt;
    let dvx = 0, dvy = 0, maxS = d.speed * vs, running = false;
    const t = this.target;
    if (t && this.state !== 'hit' && !this.attacking && skyWait(this, t, SW)) {   // 하늘의 독수리: 노려보다가 내려앉으면 달려듦 (ai/Sky.js)
      running = SW.run; maxS = (running ? d.runSpeed : d.speed) * vs; dvx = SW.x * maxS; dvy = SW.y * maxS;
      this.facing = Math.sign(t.x - this.x) || this.facing;
    } else if (t && this.state !== 'hit' && !this.attacking) {
      const dx = t.x - this.x, dy = t.y - this.y;
      const dist = Math.hypot(dx, dy * 1.4);
      const l = Math.hypot(dx, dy) || 1;
      const reach = d.range * H + effR(this, t);
      if (dist > reach * 0.9 || this.cooldown <= 0) this.facing = Math.sign(dx) || this.facing;
      if (dist > d.runDist * H) {
        running = true; maxS = d.runSpeed * vs;
        dvx = (dx / l) * maxS; dvy = (dy / l) * maxS;
      } else if (this.cooldown > 0) {
        // 틈 보기: 사거리 살짝 밖에서 위아래로 돌며 들썩임
        this.strafeT -= dt;
        if (this.strafeT <= 0) { this.strafeT = rnd(0.5, 1.1); if (Math.random() < 0.5) this.strafe *= -1; }
        const want = reach * 1.15;
        const rad = (dist - want) / H;
        maxS = d.speed * vs;
        dvx = (dx / l) * clamp(rad, -1, 1) * maxS + (-dy / l) * this.strafe * maxS * 0.6;
        dvy = (dy / l) * clamp(rad, -1, 1) * maxS + (dx / l) * this.strafe * maxS * 0.6;
      } else if (dist > reach * 0.85) {
        // 사거리 직전까지는 감속 없이 달려듦
        running = dist > reach * 1.4; maxS = d.runSpeed * vs;
        dvx = (dx / l) * maxS; dvy = (dy / l) * maxS * 1.3;
        if (dist < reach + d.lungeDist * H) this.startWindup();
      } else this.startWindup();
    }
    if (this.attacking) { maxS = d.runSpeed * vs; }
    separation(this, this.world.grid, sep);
    dvx += sep.x * d.speed * 1.5; dvy += sep.y * d.speed * 1.5;
    this.running = running;

    // 코뿔소 돌진 회피
    if (this.state !== 'hit' && dodge(this, dt, dgo)) {
      if (this.attacking) this.setState('move');
      this.engaged = false;
      dvx = dgo.x * dgo.sp; dvy = dgo.y * dgo.sp;
    }

    // --- 물리 ---
    const speed0 = Math.hypot(this.vx, this.vy);
    if (!this.attacking && this.state !== 'hit') this.setStateKeep(speed0 > 6 ? 'move' : 'idle');
    let acc = Math.hypot(dvx, dvy) > speed0 ? d.accel : d.decel;
    if (this.attacking) {
      dvx = 0; dvy = 0; acc = d.attackDecel;
      // 도끼를 드는 동안에도 도망가는 상대를 쫓아감
      if (this.state === 'windup' && t && t.alive && !t.airborne) {
        const dx = t.x - this.x, dy = t.y - this.y, l = Math.hypot(dx, dy) || 1;
        if (Math.hypot(dx, dy * 1.4) > (d.range * H + effR(this, t)) * 0.6) { dvx = (dx / l) * d.runSpeed * vs; dvy = (dy / l) * d.runSpeed * vs * 1.2; acc = d.accel; }
      }
    }
    if (this.state === 'hit') { dvx = 0; dvy = 0; }
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey);
    const step = acc * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);
    if (!t && !this.attacking && Math.abs(this.vx) > 10) this.facing = Math.sign(this.vx);

    // --- 상태 ---
    const st = this.state, ts = this.stateTime;
    const tw = this.target;
    const far = st === 'windup' && tw && tw.alive && Math.hypot(tw.x - this.x, (tw.y - this.y) * 1.4) > d.range * H + effR(this, tw) + 1.6 * H;
    if (far && ts >= d.windup * 0.8) {
      // 상대가 너무 멀어졌으면 헛스윙 대신 도끼 내리고 계속 쫓음
      this.setState('move');
    } else if (st === 'windup' && ts >= d.windup) {
      this.setState('strike');
      // 내려찍으며 한 걸음 앞으로 뛰어듦
      const tt = this.target;
      let ly = 0, lu = d.lunge * 0.5;
      if (tt && tt.alive && !tt.airborne) {
        const py = tt.y + tt.vy * d.strike;
        ly = clamp((py - this.y) / H, -0.7, 0.7);
        // 남은 거리만큼 뛰어듦 (도끼날 끝이 상대에 닿게)
        const gap = Math.abs(tt.x + (tt.vx + tt.kx) * d.strike - this.x) - (d.range * H * 0.6);
        lu = clamp(gap / d.strike, d.lunge * 0.4, d.lunge * 1.8);
      }
      this.vx = this.facing * lu; this.vy = (ly * H) / (d.strike + 0.05);
      SFX.axeSwing(this.x);
    } else if (st === 'strike' && this.sky && ts >= d.strike * 0.5) { swat(this, d.damage, 1.5 * H);
    } else if (st === 'strike' && ts >= d.strike) { this.impact(); this.setState('recover'); }
    else if (st === 'recover' && ts >= d.recover) { this.cooldown = d.cooldown * this.variance.cooldown; this.setState('idle'); }
    else if (st === 'hit' && ts >= Math.max(0.25, this.stunDur || 0)) { this.stunDur = 0; this.setState('idle'); }
    if (this.state === 'hit' && this.stunDur > 0 && (this.starT = (this.starT || 0) - dt) <= 0) {
      this.starT = 0.7; FX.stars(this.world.particles, this, this.H * 1.2);
    }

    this.turn(dt);
    // --- 걸음 ---
    const speed = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    const runK = clamp((speed - d.speed * 0.8) / (d.runSpeed * 0.5), 0, 1);
    this.gait.update(dt, (l) => this.ideal(l), {
      enabled: true,
      stride: (0.32 + 0.25 * runK) * H,
      vx: this.vx + this.kx, vy: this.vy + this.ky, speed,
      liftH: (0.3 + 0.12 * runK) * H,
      onLand: (l) => {
        this.sBob.impulse((0.35 + 0.4 * runK) * H * Math.min(1, speed / d.speed));
        if (runK > 0.5 && Math.random() < 0.35) FX.dust(this.world.particles, l.x, l.y, 1, 0.5);
      },
    });
    this.computePose(dt);
  }

  // 독수리가 덮치기 직전: 도끼를 치켜들어 받아침 (ai/Sky.js)
  onDive(e, eta) {
    const d = this.def;
    if (this.attacking || this.state === 'hit' || this.cooldown > 0.3) return false;
    this.target = this.sky = e; this.retarget = 0.8; this.facing = Math.sign(e.x - this.x) || this.facing;
    this.setState('windup'); this.stateTime = Math.max(0, d.windup + d.strike - Math.max(eta - 0.07, 0.18));
    return true;
  }
  startWindup() {
    if (this.target && this.target.airborne) return;   // 하늘에 뜬 적: 헛스윙하지 않고 밑에서 따라다님
    if (this.target) this.facing = Math.sign(this.target.x - this.x) || this.facing;
    this.setState('windup');
  }

  // 도끼 착지: 앞쪽 부채꼴(몸 앞 ~ 도끼날) 안의 적 모두
  impact() {
    const d = this.def, H = this.H, w = this.world, f = this.facing;
    const R = d.range * H;
    let hit = 0;
    for (const o of w.units) {
      if (o === this || !o.alive || !isFoe(this, o) || (o.type === 'eagle' && o.alt > 40)) continue;   // 떠오른 독수리는 swat에서
      const ax = (o.x - this.x) * f, ay = Math.abs(o.y - this.y) * 1.6;
      const main = o === this.target ? 1.25 : 1;   // 노린 상대는 판정을 조금 넉넉하게
      if (ax > -0.15 * H - o.radius && ax < R * main + effR(this, o) && ay < d.width * H * main + o.radius) {
        // 탱커 방패: 막히면 금 0.5회만 (고릴라보다 느리게 부숨). takeHit 안에서 +1 되므로 미리 빼 둠
        const sh = o.shieldOn && o.shieldHits != null;
        if (sh) o.shieldHits += d.shieldBonus;
        o.takeHit(d.damage * (o.type === 'ape' ? d.vsApe ?? 1 : 1) * rnd(0.9, 1.1), o.x - this.x || f, (o.y - this.y) * 0.3, d.knock * (o.fleeing ? 1.4 : 1), false, o.x - this.x, o.y - this.y);
        if (sh && !o.blocked && o.shieldOn) o.shieldHits -= d.shieldBonus;
        if (o.alive && !o.blocked && (o.type === 'soldier' || o.type === 'ballista' || o.type === 'grenadier' || o.type === 'soulmage')) o.stun?.(d.stun);
        o.freeze = 4;
        hit++;
      }
    }
    const bx = this.x + this.view.gx(R * 0.85), by = this.y + this.view.gy(R * 0.85);
    FX.dust(w.particles, bx, by, hit ? 6 : 9, 1.0);
    FX.impact(w.particles, bx, by + 0.002, 0.08 * H, H / 36);
    if (hit) this.freeze = 4;
    w.camera.shake(hit ? 4.5 : 2);
    SFX.axeChop(bx, hit);
    this.sBob.impulse(0.8 * H);
  }

  onHit(dx, dy, k) {
    this.sLean.impulse(-dx * this.facing * k * 0.025);
    this.sBob.impulse(-k * 0.12);
    // 바이킹은 끈질김: 공격 중엔 큰 충격만 끊김
    if (this.state !== 'dying' && (!this.attacking || k > 150)) this.setState('hit');
  }
  onLightHit(dx) { this.sLean.impulse(-dx * this.facing * 2); }
  onDie(dx, k) {
    this.facing = -(Math.sign(dx) || this.facing);
    this.deathV = 1.0 + k / 220;
    this.flash = 3;
    this.target = null;
    const H = this.H, P = this.world.particles, c = this.def.colors, s = H / 60;
    if (this.hasHelmet) {
      this.hasHelmet = false;
      P.spawn({ kind: 'custom', drawFn: drawHelmetProp, x: this.x, y: this.y, z: 0.95 * H, vx: Math.sign(dx) * (40 + k * 0.3), vy: rnd(-15, 15), vz: rnd(150, 210),
        gravity: 900, bounce: 0.35, rot: 0, rotVel: rnd(-10, 10), maxLife: 1e9, size: s, color: c.helm, layer: 'ground' });
    }
    if (this.hasAxe) {
      this.hasAxe = false;
      P.spawn({ kind: 'custom', drawFn: drawAxeProp, x: this.x + this.facing * -0.2 * H, y: this.y + 0.01, z: 0.5 * H, vx: -this.facing * rnd(20, 50), vy: rnd(-10, 10), vz: rnd(80, 130),
        gravity: 900, bounce: 0.25, rot: -0.6 * this.facing, rotVel: rnd(-6, 6), maxLife: 1e9, size: s, dir: -this.facing, layer: 'ground' });
    }
  }

  updateDying(dt) {
    const t = this.stateTime, H = this.H;
    this.vx *= Math.exp(-6 * dt); this.vy *= Math.exp(-6 * dt);
    const x0 = this.x, y0 = this.y;
    this.integrate(dt);
    for (const l of this.gait.limbs) { l.px += this.x - x0; l.x += this.x - x0; l.py += this.y - y0; l.y += this.y - y0; }
    if (t > 0.08) {
      this.deathV += (4 + 16 * Math.sin(this.deathA)) * dt;
      this.deathA += this.deathV * dt;
      if (this.deathA >= 1.5) {
        this.deathA = 1.5;
        if (this.deathV > 0.8) {
          if (!this.landed) { this.landed = true; SFX.bodyFall(this.x); FX.dust(this.world.particles, this.x - this.facing * 0.6 * H, this.y, 6, 0.8); }
          this.deathV = -this.deathV * 0.25;
        } else this.deathV = 0;
      }
    }
    if (!this.ghosted && t > 0.5) {
      this.ghosted = true;
      FX.ghost(this.world.particles, this.x - this.facing * 0.55 * H, this.y, 0.25 * H, this.def.colors.tunic, this.variance.scale * 0.85);
    }
    if (t > 2.6) this.alpha = Math.max(0, 1 - (t - 2.6) / 0.8);
    if (t > 3.4) this.remove = true;
    this.view.side(dt, this.facing, 22);
    this.gait.update(dt, (l) => this.ideal(l), { enabled: false, liftH: 0 });
    this.computePose(dt);
  }

  // 몸 기준 좌표(앞 x, 아래 y, 오른쪽 s)로 자세를 잡고 보는 방향(view)으로 돌려 화면 좌표(P)로 바꿈
  computePose(dt) {
    const H = this.H, P = this.P, L = this.L, d = this.def, v = this.view;
    const st = this.state, ts = this.stateTime, dying = st === 'dying', stun = st === 'hit' && this.stunDur > 0;
    const speed = Math.hypot(this.vx, this.vy);
    const moveK = dying ? 0 : clamp(speed / d.speed, 0, 1);
    const runK = (this.runK = clamp(this.sRun.update(dt, dying || this.attacking ? 0 : clamp((speed - d.speed * 0.8) / (d.runSpeed * 0.5), 0, 1)), 0, 1));
    // 공격은 정해진 시간표대로: 들기 → 내려찍기 → 박힘 → 다시 앞에 세워 잡기. 나머지는 상태별 자세로 부드럽게
    const q = this.pose.v;
    if (st === 'windup') { if (ts < 0.02 || !this.p0) this.p0 = { ...q }; mixP(this.p0, POSE.raised, ease(ts / d.windup), q); }
    else if (st === 'strike') { const k = clamp(ts / d.strike, 0, 1); mixP(POSE.raised, POSE.down, k * k, q); }
    else if (st === 'recover') mixP(POSE.down, POSE.guard, ease((ts / d.recover - 0.35) / 0.65), q);
    else {
      const t = this.target, near = t && t.alive && Math.hypot(t.x - this.x, t.y - this.y) < 2.2 * H;
      this.p0 = null;
      this.pose.to(dt, dying || stun ? POSE.stun : st === 'hit' ? POSE.hit : runK > 0.4 ? POSE.run : near ? POSE.guard : POSE.carry, st === 'hit' ? 15 : 9);
    }
    P.front = st === 'strike' || (st === 'recover' && ts < d.recover * 0.6);

    const sway = stun ? Math.sin(this.time * 4) : 0, breath = (1 - moveK) * Math.sin(this.time * 2.1) * 0.007 * H, rw = Math.sin(this.time * 14) * runK;
    const bob = this.sBob.update(dt, 0);
    const lean = this.sLean.update(dt, moveK * 0.12 + q.lean + sway * 0.1);
    let lift = 0;
    for (const l of this.gait.limbs) lift = Math.max(lift, l.lift);
    const lie = this.deathA / 1.5, hx = -0.02 * q.st * H;
    let hipY = -0.43 * H + 0.02 * H * moveK + bob * 0.03 - lift * 0.12 + (dying ? 0 : q.hip * H);
    if (dying) hipY += Math.min(1, ts / 0.15) * 0.07 * H * (1 - lie);
    else hipY = reachDown(v.gx(hx), hipY + v.gy(hx), this.gait.limbs.map((l) => [...nearFoot(l.x - this.x, l.y - this.y, 0.32 * H), l.lift]), L.l1 + L.l2, 0.13 * H) - v.gy(hx);
    const sl = Math.sin(lean), cl = Math.cos(lean), tl = 0.29 * H;
    P.hip = v.p(hx, hipY); P.neck = v.p(hx + sl * tl, hipY - cl * tl + breath);
    P.tilt = Math.atan2(P.neck.x - P.hip.x, P.hip.y - P.neck.y);
    P.long = Math.hypot(P.neck.x - P.hip.x, P.neck.y - P.hip.y) / tl;     // 숙인 채 앞뒤를 보면 몸통이 짧아 보임
    const S = { x: hx + sl * tl * 0.85, y: hipY - cl * tl * 0.85 + breath };
    const hy = this.sHead.update(dt, lean);
    const hd = lean * 0.5 + (hy - lean) * 0.8 + (dying ? 0.1 : q.head + sway * 0.12);
    P.headA = hd * v.c;
    P.head = v.p(hx + sl * tl + Math.sin(hd) * 0.12 * H, hipY - cl * tl + breath - Math.cos(hd) * 0.12 * H);

    // 도끼: G = 아래 손, u = 자루 방향 (보는 쪽으로 향하면 짧아 보임)
    const an = Math.abs(v.n), bk = Math.max(0, -v.n);
    const ang = lerp(q.a, q.ab, bk) + rw * 0.12 + sway * 0.06, side = lerp(q.side * an, q.sb, bk), cs = Math.cos(side);
    const ux = Math.cos(ang) * cs, uy = Math.sin(ang) * cs, us = Math.sin(side);
    const G = { x: S.x + q.x * H, y: S.y + (q.y + 0.02 * rw) * H, s: q.s * H };
    P.G = v.p(G.x, G.y, G.s);
    P.au = v.p(ux, uy, us);
    let hN = G, hF = { x: G.x + ux * 0.15 * H, y: G.y + uy * 0.15 * H, s: G.s + us * 0.15 * H };
    if (dying) {
      const k = Math.min(1, ts / 0.35);
      hN = { x: S.x + 0.15 * H, y: S.y + lerp(0.05, 0.17, k) * H, s: 0.03 * H };
      hF = { x: S.x + lerp(0.2, -0.06, k) * H, y: S.y - 0.31 * k * H, s: -0.09 * H };
    }
    P.armN = armIK(v, { x: S.x, y: S.y, s: 0.1 * H }, hN, L.a1, L.a2, 0.45);
    P.armF = armIK(v, { x: S.x - 0.02 * H, y: S.y, s: -0.1 * H }, hF, L.a1, L.a2, -0.45);

    for (const key of ['N', 'F']) {
      const l = this.legs[key], n = key === 'N' ? 1 : -1, hip = v.p(hx, hipY, n * 0.05 * H);
      let [fx, fy] = nearFoot(l.x - this.x, l.y - this.y, 0.32 * H); fy -= l.lift;
      if (dying) { const g = v.p(hx + (n > 0 ? 0.05 : -0.02) * H, hipY + (n > 0 ? 0.37 : 0.43) * H, 0), k = Math.min(1, lie * 1.2); fx = lerp(fx, g.x, k); fy = lerp(fy, g.y, k); }
      P['leg' + key] = legIK(v, hip, fx, fy, L.l1, L.l2);
    }
  }

  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a);
    this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }

  drawShadow(ctx, a) {
    const { ox, oy } = this.interp(a);
    const H = this.H, lie = this.deathA / 1.5;
    ctx.globalAlpha = 0.16 * this.alpha;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(this.x + ox - this.facing * lie * 0.45 * H, this.y + oy, (0.23 + lie * 0.3) * H, 0.075 * H, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  draw(ctx, a) {
    const { ox, oy } = this.interp(a);
    const P = this.P, H = this.H, c = charColors(this, this.def.colors);
    const W = this.flash > 0;
    const col = (k) => (W ? '#fff' : c[k]);
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy);
    if (this.deathA) ctx.rotate(-this.deathA * this.facing);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    const v = this.view, legW = 0.12 * H, armW = 0.085 * H, an = Math.abs(v.n);
    const back = v.n < -0.35, front = v.n > 0.5, even = Math.abs(v.c) < 0.45;
    const nr = v.c >= 0 ? 'N' : 'F', fr = v.c >= 0 ? 'F' : 'N';   // 보는 사람에게 가까운 쪽 / 먼 쪽 팔다리
    const legNr = P['leg' + nr], legFr = P['leg' + fr], armNr = P['arm' + nr], armFr = P['arm' + fr];
    const arm = (A, far) => { limb(ctx, A, armW, col(far && !even ? 'tunicFar' : 'tunic')); hand(ctx, A.f, H, col('skin')); };
    // 도끼가 몸 앞인지 뒤인지: 날 끝이 보는 사람 쪽이면 앞
    const axeIn = this.hasAxe && (back || front ? P.G.d + P.au.d * 0.4 * H > 0.02 * H : P.front || P.au.x * v.f > 0);
    const axe = () => drawAxe(ctx, P, v, H, col('wood'), col('steel'));
    if (this.hasAxe && !axeIn) axe();
    if (back) { arm(armFr, true); if (even) arm(armNr, false); }
    limb(ctx, legFr, legW, col(even ? 'pants' : 'pantsFar'));
    boot(ctx, v, legFr.f, H, col('boot'), 0.15, 0.075);
    if (!back && !front) arm(armFr, true);
    if (back) this.drawBeard(ctx, v, H, col('beard'));

    // 가까운 다리 + 몸통 + 머리 한 실루엣
    const up = { x: Math.sin(P.tilt), y: -Math.cos(P.tilt) };
    for (const pass of [0, 1]) {
      const ow = pass ? 0 : OW;
      ctx.strokeStyle = pass ? col('pants') : OUT;
      seg(ctx, legNr.h, legNr.k, legW + ow); seg(ctx, legNr.k, legNr.f, legW + ow);
      ctx.strokeStyle = pass ? col('tunic') : OUT;
      seg(ctx, { x: P.hip.x, y: P.hip.y - 0.03 * H }, { x: P.neck.x, y: P.neck.y + 0.02 * H }, (0.28 + 0.03 * an) * H + ow);
      ctx.beginPath(); ctx.arc(P.head.x, P.head.y, 0.105 * H + ow / 2, 0, Math.PI * 2);
      ctx.fillStyle = pass ? col('skin') : OUT; ctx.fill();
    }
    boot(ctx, v, legNr.f, H, col('boot'), 0.15, 0.075);

    // 몸통 장식: 튜닉 자락, 벨트, 털 어깨 (몸통 기울기 따라)
    const w1 = (0.14 + 0.015 * an) * H, w2 = (0.16 + 0.015 * an) * H, ox1 = -0.01 * H * v.c;
    ctx.save(); ctx.translate(P.hip.x + ox1, P.hip.y); ctx.rotate(P.tilt);
    ctx.beginPath();
    ctx.moveTo(-w1, -0.07 * H); ctx.lineTo(w1, -0.07 * H); ctx.lineTo(w2, 0.1 * H); ctx.lineTo(-w2, 0.1 * H); ctx.closePath();
    ctx.fillStyle = col('tunic'); ctx.fill(); ctx.lineWidth = OW * 0.8; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.strokeStyle = col('belt'); ctx.lineWidth = 0.045 * H; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(-w1, -0.05 * H); ctx.lineTo(w1, -0.05 * H); ctx.stroke(); ctx.lineCap = 'round';
    ctx.beginPath(); ctx.ellipse(-0.02 * H * v.c, -0.28 * H * P.long, (0.17 + 0.02 * an) * H, 0.07 * H, -0.1 * v.c, 0, Math.PI * 2);
    ctx.fillStyle = col('fur'); ctx.fill(); ctx.lineWidth = OW * 0.8; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.restore();

    // 머리: 수염 + 뿔투구 (눈 없음). 등을 보이면 붉은 뒷머리
    if (!W) backHair(ctx, v, P.head, 0.105 * H, c.hair);
    if (!back) this.drawBeard(ctx, v, H, col('beard'));
    if (this.hasHelmet) {
      ctx.save(); ctx.translate(P.head.x, P.head.y); ctx.rotate(P.headA); ctx.scale(v.f, 1);
      drawHornHelmet(ctx, H, col('helm'), col('helmBand'), col('horn'), col(even ? 'horn' : 'hornFar'));
      ctx.restore();
    }
    if (ctx.ghost && !back) eyes(ctx, v, { x: P.head.x, y: P.head.y + 0.03 * H }, H, '', 0);   // 악령만 투구 밑에서 눈이 빛남
    if (front) { limb(ctx, armFr, armW, col('tunic')); limb(ctx, armNr, armW, col('tunic')); if (axeIn) axe(); hand(ctx, armFr.f, H, col('skin')); hand(ctx, armNr.f, H, col('skin')); }
    else { if (axeIn) axe(); if (!back || !even) arm(armNr, false); }
    ctx.restore();
  }

  // 수염: 뺨~가슴까지 한 덩어리. 옆모습 ↔ 정면 모양을 섞음. 등을 보이면 옆으로 조금만 삐져나옴
  drawBeard(ctx, v, H, color) {
    const P = this.P, k = clamp(v.n * 1.15, 0, 1), sx = v.f * (v.n < 0 ? Math.abs(v.c) : 1);
    ctx.save(); ctx.translate(P.head.x, P.head.y); ctx.rotate(P.headA);
    beardPath(ctx, H, k, sx);
    ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = OW * 0.7; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.restore();
  }

  drawDebug(ctx) {
    const H = this.H;
    ctx.fillStyle = '#333'; ctx.font = '10px system-ui';
    ctx.fillText(`${Math.ceil(this.hp)}`, this.x - 8, this.y + 14);
    ctx.strokeStyle = 'rgba(200,80,40,.35)'; ctx.lineWidth = 1;
    const R = this.def.range * H, f = this.facing;
    ctx.strokeRect(Math.min(this.x - f * 0.15 * H, this.x + f * R), this.y - this.def.width * H / 1.6, R + 0.15 * H, 2 * this.def.width * H / 1.6);
    for (const l of this.gait.limbs) { ctx.fillStyle = l.stepping ? '#f44' : '#38f'; ctx.fillRect(l.x - 2, l.y - 2, 4, 4); }
  }
}

// --- 도형 그리기 ---
const BEARD_S = [-0.04, 0.02, 0.01, 0.02, 0.05, 0.04, 0.105, 0.03, 0.12, 0.12, 0.07, 0.2, 0.03, 0.23, -0.01, 0.17, -0.06, 0.11];
const BEARD_F = [-0.1, 0.03, 0.0, 0.05, 0.05, 0.05, 0.1, 0.03, 0.125, 0.13, 0.055, 0.2, 0.0, 0.245, -0.055, 0.2, -0.125, 0.13];
function beardPath(ctx, H, k, sx) {
  const X = (i) => lerp(BEARD_S[i], BEARD_F[i], k) * H * sx, Y = (i) => lerp(BEARD_S[i], BEARD_F[i], k) * H;
  ctx.beginPath(); ctx.moveTo(X(0), Y(1)); ctx.lineTo(X(2), Y(3));
  ctx.quadraticCurveTo(X(4), Y(5), X(6), Y(7)); ctx.quadraticCurveTo(X(8), Y(9), X(10), Y(11));
  ctx.lineTo(X(12), Y(13)); ctx.lineTo(X(14), Y(15)); ctx.quadraticCurveTo(X(16), Y(17), X(0), Y(1)); ctx.closePath();
}
// 큰 뿔투구 (시안 A2): 눈썹까지 덮는 둥근 철모 + 양쪽 뿔
function drawHornHelmet(ctx, H, helm, band, horn, hornFar) {
  const hy = -0.045 * H, r = 0.148 * H;
  ctx.lineWidth = OW * 0.75; ctx.strokeStyle = OUT;
  for (const s of [-1, 1]) {
    const bx = s * (r - 0.028 * H), by = hy - 0.03 * H;
    ctx.beginPath(); ctx.moveTo(bx, by + 0.03 * H);
    ctx.quadraticCurveTo(bx + s * 0.12 * H, by, bx + s * 0.1 * H, by - 0.15 * H);
    ctx.quadraticCurveTo(bx + s * 0.06 * H, by - 0.05 * H, bx - s * 0.02 * H, by - 0.03 * H);
    ctx.closePath(); ctx.fillStyle = s > 0 ? horn : hornFar; ctx.fill(); ctx.stroke();
  }
  ctx.beginPath(); ctx.moveTo(-r, hy + 0.03 * H); ctx.arc(0, hy, r, Math.PI, 0); ctx.lineTo(r, hy + 0.03 * H); ctx.closePath();
  ctx.fillStyle = helm; ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.roundRect(-r - 0.01 * H, hy + 0.005 * H, 2 * r + 0.02 * H, 0.035 * H, 0.012 * H);
  ctx.fillStyle = band; ctx.fill(); ctx.lineWidth = OW * 0.5; ctx.stroke();
}
// 큰 양손도끼: G = 아래 손, u = 자루 방향(화면에 눌러 그린 벡터). 날은 늘 넓은 면이 보이게 그림. f = 날이 붙는 쪽(±1)
function drawAxe(ctx, P, v, H, wood, steel) {
  const u = P.au, l = Math.hypot(u.x, u.y);
  ctx.save(); ctx.translate(P.G.x, P.G.y); ctx.rotate(Math.atan2(u.y, u.x)); ctx.scale(1, v.f);
  axeShape(ctx, H, wood, steel, Math.max(0.45, l));
  ctx.restore();
}
function axeShape(ctx, H, wood, steel, k = 1) {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = OUT; ctx.lineWidth = 0.035 * H + OW;
  ctx.beginPath(); ctx.moveTo(-0.1 * k * H, 0); ctx.lineTo(0.68 * k * H, 0); ctx.stroke();
  ctx.strokeStyle = wood; ctx.lineWidth = 0.035 * H; ctx.stroke();
  ctx.save(); ctx.translate(0.54 * k * H, 0); ctx.scale(AX * Math.max(0.72, k), -AX);
  ctx.beginPath();
  ctx.moveTo(0, -0.02 * H); ctx.lineTo(0.03 * H, -0.02 * H);
  ctx.quadraticCurveTo(0.05 * H, -0.12 * H, 0.12 * H, -0.17 * H);
  ctx.quadraticCurveTo(-0.02 * H, -0.2 * H, -0.1 * H, -0.14 * H);
  ctx.quadraticCurveTo(-0.03 * H, -0.1 * H, -0.02 * H, -0.02 * H);
  ctx.closePath();
  ctx.fillStyle = steel; ctx.fill(); ctx.lineWidth = OW * 0.7 / AX; ctx.strokeStyle = OUT; ctx.stroke();
  ctx.restore();
}
// 죽은 뒤 바닥에 남는 소품 (파티클 custom)
function drawHelmetProp(ctx, p, x, y) {
  const H = 60 * p.size;
  ctx.save(); ctx.translate(x, y + 0.045 * H); ctx.rotate(p.rot);
  drawHornHelmet(ctx, H, p.color, '#6c737b', '#ece3cf', '#cfc4ad');
  ctx.restore();
}
function drawAxeProp(ctx, p, x, y) {
  const H = 60 * p.size;
  ctx.save(); ctx.translate(x, y); ctx.scale(p.dir, 1); ctx.rotate(p.rot); ctx.translate(-0.3 * H, 0);
  axeShape(ctx, H, '#8a5a32', '#b4bac0');
  ctx.restore();
}
