import { Unit } from './Unit.js';
import { charColors } from '../ai/Burn.js';
import { Spring } from '../anim/Spring.js';
import { View, PoseMix, legIK, armIK, reachDown, nearFoot } from '../anim/View.js';
import { OUT, OW, seg, limb, hand, boot, backHair, eyes } from './parts.js';
import { Gait } from '../anim/Gait.js';
import { clamp, lerp } from '../anim/Ease.js';
import { dodge } from '../ai/Dodge.js';
const dgo = { x: 0, y: 0, k: 1 };
import { findTarget, separation } from '../ai/Steering.js';
import * as FX from '../fx/effects.js';
import { initMorale, updateMorale, addFear, scareAllies, MORALE } from '../ai/Morale.js';
import * as SFX from '../audio/Sfx.js';

// 상태별 자세 (단위 H, 어깨 기준). rx·ry·rs = 방아쇠 쪽 손 위치(앞·아래·오른쪽), a = 총 기울기, side = 총구가 몸 안쪽으로 비낀 정도,
//  lean = 상체 숙임, hip = 무릎 굽힘, head = 고개, st = 앞뒤로 벌린 발, one = 한 손으로 듦(다른 팔은 흔듦)
const POSE = {
  carry: { rx: 0.06, ry: 0.15, rs: 0.04, a: -1.0, side: 0.42, lean: 0, hip: 0, head: 0, st: 0, one: 0 },
  aim: { rx: 0.13, ry: 0.0, rs: 0.06, a: -0.03, side: 0, lean: 0.07, hip: 0.025, head: 0.13, st: 1, one: 0 },
  reload: { rx: 0.1, ry: 0.075, rs: 0.04, a: -0.3, side: 0.12, lean: 0.03, hip: 0.015, head: 0.24, st: 1, one: 0 },
  flee: { rx: 0.03, ry: 0.23, rs: 0.1, a: -0.12, side: 0, lean: 0.3, hip: 0.02, head: -0.14, st: 0, one: 1 },
  hit: { rx: 0.05, ry: 0.17, rs: 0.04, a: -0.7, side: 0.4, lean: -0.16, hip: 0.03, head: -0.18, st: 0.6, one: 0 },
  stun: { rx: 0.05, ry: 0.24, rs: 0.05, a: 0.85, side: 0.1, lean: 0.2, hip: 0.06, head: 0.42, st: 0.5, one: 0 },
};
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 };
const fdir = { x: 0, y: 0 };
import { shelter } from '../ai/Guard.js';

// 소총 솔져: 도형(원·캡슐)으로 만든 사람. 사거리 안이면 멈춰서 조준 → 발사 → 장전
export class Soldier extends Unit {
  constructor(world, x, y, type = 'soldier') {
    super(world, type, x, y);
    const H = (this.H = this.def.height * this.variance.scale);
    this.view = new View(this.facing);
    this.pose = new PoseMix(POSE.carry);
    this.L = { l1: 0.22 * H, l2: 0.22 * H, a1: 0.16 * H, a2: 0.16 * H };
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
    this.sAim = new Spring(s.f * 1.2, 0.85);
    this.sRecoil = new Spring(s.f * 2.4, 0.4);
    this.rangeVar = rnd(0.9, 1.1);
    this.cooldown = rnd(0, 0.8);
    this.engaged = false;
    initMorale(this);
    this.deathA = 0; this.deathV = 0; this.ghosted = false; this.landed = false; this.hasHelmet = true;
    this.P = {};
    this.gait.reset((l) => this.ideal(l));
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }
  setStateKeep(s) { if (this.state !== s) this.setState(s); }

  ideal(l) {
    const H = this.H, v = this.view, n = l.near ? 1 : -1, sx = -n * 0.075 * this.pose.v.st * H, ss = n * 0.05 * H;
    // 속도만큼 앞쪽을 기준으로 → 발이 엉덩이 앞뒤로 고르게 딛음. 조준할 땐 왼발을 앞으로 벌려 버팀
    return { x: this.x + this.vx * 0.14 + v.gx(sx, ss), y: this.y + this.vy * 0.14 + v.gy(sx, ss) };
  }
  // 보는 방향: 겨눌 땐 적, 아니면 가는 쪽
  turn(dt) {
    const v = this.view, t = this.target, sp = Math.hypot(this.vx, this.vy);
    if (this.state === 'hit') v.to(dt, v.t, 13);
    else if (t && (this.engaged || this.attacking)) v.look(dt, t.x - this.x, t.y - this.y);
    else if (sp > 10) v.look(dt, this.vx, this.vy);
    else v.look(dt, 0, 0);
  }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H;
    const maxS = d.speed * this.variance.speed;

    // --- AI: 사거리 밖이면 다가가고, 안이면 멈춰서 쏨 ---
    this.retarget -= dt;
    if (this.retarget <= 0 || (this.target && !this.target.alive)) {
      this.retarget = 0.4;
      this.target = findTarget(this, this.world.units);
    }
    this.cooldown -= dt;
    let dvx = 0, dvy = 0;
    const t = this.target;
    if (!t) this.engaged = false;
    // 공포가 넘치면 사격 멈추고 도망 (맵 안에서만)
    const flee = this.state !== 'hit' && updateMorale(this, dt, fdir);
    // 도망 중이어도 적이 충분히 멀고 사거리 안이면 돌아서서 쏨 (가까워지면 다시 도망)
    let kite = false;
    if (flee && t) {
      const dist = Math.hypot(t.x - this.x, (t.y - this.y) * 1.2);
      const kr = MORALE.kiteR * H * (this.attacking ? 0.8 : 1);
      kite = dist > kr && dist < d.range * H * this.rangeVar * 1.15;
    }
    // 아주 느린 적(방패병)이 가까이 오면 뛰어서 거리를 벌린 뒤 사격 재개
    let back = false;
    if (!flee && t && this.state !== 'hit') {
      const dist = Math.hypot(t.x - this.x, (t.y - this.y) * 1.2);
      const slowT = t.def && t.def.speed <= d.backSlow;
      if (this.backT > 0) {
        this.backT -= dt;
        if (!slowT || dist >= d.backFar * H) this.backT = 0;
        else back = true;
        if (this.backT <= 0) this.backCool = d.backCool;
      } else {
        this.backCool = (this.backCool || 0) - dt;
        if (slowT && dist < d.backNear * H && this.backCool <= 0) { this.backT = d.backMax; back = true; }
      }
    } else this.backT = 0;
    if (back) {
      if (this.attacking) this.setState('move');
      this.engaged = false;
      let ax = this.x - t.x, ay = this.y - t.y; const al = Math.hypot(ax, ay) || 1; ax /= al; ay /= al;
      const b = this.world.bounds, m = 0.6 * H;
      if ((this.x < b.x0 + m && ax < 0) || (this.x > b.x1 - m && ax > 0)) { ax = 0; ay = ay || (Math.random() < 0.5 ? 1 : -1); }
      if ((this.y < b.y0 + m && ay < 0) || (this.y > b.y1 - m && ay > 0)) { ay = 0; ax = ax || (this.x < t.x ? -1 : 1); }
      const bl = Math.hypot(ax, ay) || 1;
      dvx = ax / bl * maxS * d.backSpeed; dvy = ay / bl * maxS * d.backSpeed;
    } else if (kite) {
      this.engaged = true;
      if (!this.attacking) {
        this.facing = Math.sign(t.x - this.x) || this.facing;
        if (this.cooldown <= 0 && this.aim > 0.6) this.startAim();
      }
    } else if (flee) {
      const sh = shelter(this, fdir);
      if (sh && sh.safe && t) {   // 방패병 뒤에 숨음: 돌아서서 쏨
        this.engaged = true;
        if (!this.attacking) { this.facing = Math.sign(t.x - this.x) || this.facing; if (this.cooldown <= 0 && this.aim > 0.6) this.startAim(); }
      } else {
        if (this.attacking) this.setState('move');
        this.engaged = false;
        const fx = sh ? sh.x : fdir.x, fy = sh ? sh.y : fdir.y;
        dvx = fx * maxS * MORALE.fleeSpeed; dvy = fy * maxS * MORALE.fleeSpeed;
      }
    } else if (t && this.state !== 'hit') {
      const dx = t.x - this.x, dy = t.y - this.y;
      const dist = Math.hypot(dx, dy * 1.2);
      const R = d.range * H * this.rangeVar;
      this.engaged = dist < (this.engaged ? R * 1.15 : R);
      if (!this.attacking) {
        if (!this.engaged) {
          const l = Math.hypot(dx, dy) || 1;
          dvx = (dx / l) * maxS; dvy = (dy / l) * maxS;
        } else {
          this.facing = Math.sign(dx) || this.facing;
          if (this.cooldown <= 0 && this.aim > 0.6) this.startAim();
        }
      }
    }
    this.drive(dt, dvx, dvy, maxS);
  }

  // 정해진 이동 방향으로 움직이고 공격 상태·걸음을 갱신 (수류탄병도 같이 씀)
  drive(dt, dvx, dvy, maxS) {
    const d = this.def, H = this.H;
    separation(this, this.world.grid, sep);
    const sk = this.engaged ? 1.2 : 2;
    dvx += sep.x * maxS * sk; dvy += sep.y * maxS * sk;
    const speed0 = Math.hypot(this.vx, this.vy);
    if (!this.attacking && this.state !== 'hit') this.setStateKeep(speed0 > 6 ? 'move' : 'idle');

    // 코뿔소 돌진 회피
    if (this.state !== 'hit' && dodge(this, dt, dgo)) {
      if (this.attacking) this.setState('move');
      this.engaged = false;
      dvx = dgo.x * dgo.sp; dvy = dgo.y * dgo.sp;
    }

    // --- 물리 ---
    const dl = Math.hypot(dvx, dvy), cl = speed0;
    const acc = dl > cl ? d.accel : d.decel;
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey);
    const step = acc * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);
    if (!this.engaged && !this.attacking && Math.abs(this.vx) > 10) this.facing = Math.sign(this.vx);

    // --- 상태 ---
    const st = this.state, ts = this.stateTime;
    if (st === 'windup' && ts >= d.windup) { this.fire(); this.setState('strike'); }
    else if (st === 'strike' && ts >= d.strike) this.setState('recover');
    else if (st === 'recover' && ts >= d.recover) { this.cooldown = d.cooldown * this.variance.cooldown; this.setState('idle'); }
    else if (st === 'hit' && ts >= Math.max(0.3, this.stunDur || 0)) { if (this.stunDur > 0) addFear(this, MORALE.stunWake); this.stunDur = 0; this.setState('idle'); }
    if (this.state === 'hit' && this.stunDur > 0 && (this.starT = (this.starT || 0) - dt) <= 0) {
      this.starT = 0.7; FX.stars(this.world.particles, this, this.H * 1.15);
    }

    this.turn(dt);
    // --- 걸음 ---
    const speed = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    this.gait.update(dt, (l) => this.ideal(l), {
      enabled: true,
      stride: 0.3 * H * (1 + Math.min(1, speed / maxS) * 0.3),
      vx: this.vx + this.kx, vy: this.vy + this.ky, speed,
      liftH: 0.3 * H,
      onLand: (l) => {
        this.sBob.impulse(0.35 * H * Math.min(1, speed / maxS));
        if (speed > maxS * 0.7 && Math.random() < 0.25) FX.dust(this.world.particles, l.x, l.y, 1, 0.4);
      },
    });
    this.computePose(dt);
  }

  startAim() {
    if (this.target) this.facing = Math.sign(this.target.x - this.x) || this.facing;
    this.setState('windup');
  }

  fire() {
    const P = this.P, H = this.H, w = this.world, d = this.def, m = P.muzzle, v = this.view;
    const mx = this.x + m.x, my = this.y + m.d * 0.55, mz = my - this.y - m.y;   // 바닥 위치와 높이로 나눔
    FX.muzzleFlash(w.particles, mx, my, mz, v.c, this.variance.scale, v.n * 0.55);
    SFX.gunshot(mx);
    FX.shell(w.particles, this.x + P.R.x, this.y, -P.R.y, -v.f);
    this.sRecoil.impulse(9);
    this.sLean.impulse(-0.8);
    const t = this.target;
    if (t && t.alive) {
      w.bullets.fire({ x: mx, y: my + 0.001, z: mz, target: t, hit: Math.random() < d.accuracy,
        dmg: d.damage * rnd(0.85, 1.15), knock: d.knock, speed: d.bulletSpeed, scale: H / 48 });
    }
  }

  // 근접 공격에 맞음: 비틀거리고 공격 취소
  onHit(dx, dy, k) {
    this.sLean.impulse(-dx * this.facing * k * 0.03);
    this.sBob.impulse(-k * 0.15);
    if (this.state !== 'dying') {
      this.setState('hit');
      if (k > 120 && this.hp > 0) FX.stars(this.world.particles, this, this.H * 1.15);
    }
  }
  // 총알 같은 가벼운 피격: 움찔만
  onLightHit(dx, dy, k) {
    this.sLean.impulse(-dx * this.facing * 2.5);
  }
  onDie(dx, k) {
    scareAllies(this);
    this.facing = -(Math.sign(dx) || this.facing);   // 맞은 방향 반대로 뒤로 넘어짐
    this.deathV = 1.0 + k / 220;
    this.flash = 3;
    this.target = null;
    if (this.hasHelmet) {
      this.hasHelmet = false;
      this.dropHat(Math.sign(dx) * (40 + k * 0.3));
    }
  }
  dropHat(vx) {
    const H = this.H;
    FX.helmetProp(this.world.particles, this.x, this.y, 1.0 * H, vx, this.def.colors.helmet, H / 48);
    // 소총은 손에서 놓쳐 앞쪽 바닥에 떨어짐
    this.world.particles.spawn({ kind: 'custom', drawFn: drawRifleProp, x: this.x - this.facing * 0.1 * H, y: this.y + 3, z: 0.6 * H, vx: -this.facing * 30, vy: 6, vz: 90,
      gravity: 800, bounce: 0.2, dir: this.facing, maxLife: 3.4, size: H, colors: this.def.colors, layer: 'ground' });
  }

  updateDying(dt) {
    const t = this.stateTime, H = this.H;
    this.vx *= Math.exp(-6 * dt); this.vy *= Math.exp(-6 * dt);
    const x0 = this.x, y0 = this.y;
    this.integrate(dt);
    // 넉백으로 밀려도 발은 몸과 같이 미끄러짐 (다리가 뒤에 남아 늘어지지 않게)
    for (const l of this.gait.limbs) { l.px += this.x - x0; l.x += this.x - x0; l.py += this.y - y0; l.y += this.y - y0; }
    // 간이 래그돌: 무릎이 꺾이고 → 중력처럼 가속하며 뒤로 넘어짐 → 바닥에서 한 번 튐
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
      FX.ghost(this.world.particles, this.x - this.facing * 0.55 * H, this.y, 0.25 * H, this.def.colors.helmet, this.variance.scale * 0.85);
    }
    if (t > 2.6) this.alpha = Math.max(0, 1 - (t - 2.6) / 0.8);
    if (t > 3.4) this.remove = true;
    this.view.side(dt, this.facing, 22);
    this.gait.update(dt, (l) => this.ideal(l), { enabled: false, liftH: 0 });
    this.computePose(dt);
  }

  // 몸 기준 좌표(앞 x, 아래 y, 오른쪽 s)로 자세를 잡고 보는 방향(view)으로 돌려 화면 좌표(P)로 바꿈
  computePose(dt) {
    const H = this.H, P = this.P, L = this.L, v = this.view, st = this.state;
    const dying = st === 'dying', stun = st === 'hit' && this.stunDur > 0;
    const maxS = this.def.speed * this.variance.speed;
    const speed = Math.hypot(this.vx, this.vy);
    const moveK = dying ? 0 : clamp(speed / maxS, 0, 1);
    const aimT = !dying && (this.engaged || this.attacking) ? 1 : 0;
    this.aim = clamp(this.sAim.update(dt, aimT), -0.2, 1.2);
    const running = !aimT && speed > maxS * 1.15;
    const q = this.pose.to(dt, POSE[dying || stun ? 'stun' : st === 'hit' ? 'hit' : st === 'recover' ? 'reload' : aimT ? 'aim' : running || this.fleeing && speed > 10 ? 'flee' : 'carry'],
      st === 'hit' ? 16 : st === 'windup' ? 18 : 11);
    const rec = this.sRecoil.update(dt, 0), r = Math.max(-0.5, rec);
    const sway = stun ? Math.sin(this.time * 4.5) : 0, breath = (1 - moveK) * Math.sin(this.time * 2.3) * 0.006 * H;
    const lean = this.sLean.update(dt, moveK * 0.14 * (1 - q.st * 0.6) + q.lean + sway * 0.1) - Math.max(0, rec) * 0.012;
    const bob = this.sBob.update(dt, 0);
    let lift = 0;
    for (const l of this.gait.limbs) lift = Math.max(lift, l.lift);
    // 엉덩이 높이: 걸을 때 살짝 낮게, 발을 들면 살짝 올라감, 죽을 때 무릎 꺾임 → 누우면 다시 펴짐
    const lie = this.deathA / 1.5;
    let hipY = -0.42 * H + 0.015 * H * moveK + bob * 0.03 - lift * 0.12 + q.hip * H * (dying ? 0 : 1);
    if (dying) hipY += Math.min(1, this.stateTime / 0.15) * 0.07 * H * (1 - lie);
    const hx = 0.01 * H;
    if (!dying) hipY = reachDown(v.gx(hx), hipY + v.gy(hx), this.gait.limbs.map((l) => [...nearFoot(l.x - this.x, l.y - this.y, 0.32 * H), l.lift]), L.l1 + L.l2, 0.06 * H) - v.gy(hx);
    const sl = Math.sin(lean), cl = Math.cos(lean), tl = 0.27 * H;
    P.hip = v.p(hx, hipY); P.neck = v.p(hx + sl * tl, hipY - cl * tl + breath);
    const S = { x: hx + sl * tl * 0.86, y: hipY - cl * tl * 0.86 + breath };
    const hy = this.sHead.update(dt, lean);       // 머리는 몸통 기울기를 살짝 늦게 따라감
    const hd = lean + (hy - lean) * 0.8 + (dying ? 0.1 : q.head + sway * 0.12);
    P.headA = hd * v.c;
    P.head = v.p(hx + sl * tl + Math.sin(hd) * 0.12 * H, hipY - cl * tl + breath - Math.cos(hd) * 0.12 * H);

    P.body = { hx, hipY, lean, hd, breath, tl };   // 몸 기준 자세 (수류탄병이 던지는 동작을 얹을 때 씀)

    // 소총
    const run = running || this.fleeing ? q.one : 0, sw = Math.sin(this.time * 13) * moveK * run;
    const ang = q.a - r * 0.05 + sw * 0.12;
    const cs = Math.cos(q.side), ux = Math.cos(ang) * cs, uy = Math.sin(ang), us = -Math.sin(q.side) * Math.cos(ang * 0.6);
    const R = { x: S.x + (q.rx + 0.1 * sw) * H - r * 0.006 * H, y: S.y + q.ry * H - r * 0.002 * H, s: q.rs * H };
    const at = (d, k = 0) => ({ x: R.x + ux * d * H - uy * k * H, y: R.y + uy * d * H + ux * k * H, s: R.s + us * d * H });
    P.R = v.p(R.x, R.y, R.s); P.muzzle = at(0.45); P.muzzle = v.p(P.muzzle.x, P.muzzle.y, P.muzzle.s);
    let hN = at(0, 0.035), hF = at(0.19, 0.02);
    if (st === 'recover') {   // 노리쇠: 손을 올려 뒤로 당겼다 밀어 넣음
      const k = clamp(this.stateTime / this.def.recover, 0, 1), b = Math.sin(Math.PI * clamp((k - 0.15) / 0.7, 0, 1));
      hN = at(0.05 - 0.13 * b, 0.02 - 0.07 * Math.min(1, b * 2));
    }
    if (q.one > 0.01) {       // 도망: 왼팔은 힘껏 흔듦
      const p = { x: S.x + (0.1 - 0.17 * sw) * H, y: S.y + (0.16 - 0.05 * Math.abs(sw)) * H, s: -0.09 * H }, k = q.one;
      hF = { x: lerp(hF.x, p.x, k), y: lerp(hF.y, p.y, k), s: lerp(hF.s, p.s, k) };
    }
    if (dying) {              // 총을 놓치고 한 팔은 머리 위로, 한 팔은 배 위로 늘어짐
      const k = Math.min(1, this.stateTime / 0.35);
      hN = { x: S.x + 0.13 * H, y: S.y + lerp(0.05, 0.17, k) * H, s: 0.03 * H };
      hF = { x: S.x + lerp(0.2, -0.06, k) * H, y: S.y - 0.3 * k * H, s: -0.08 * H };
    }
    P.armN = armIK(v, { x: S.x, y: S.y, s: 0.07 * H }, hN, L.a1, L.a2, 0.35 + q.st * 0.5);
    P.armF = armIK(v, { x: S.x - 0.015 * H, y: S.y, s: -0.07 * H }, hF, L.a1, L.a2, -0.35 - q.st * 0.5);

    // 다리: 월드에 고정된 발까지 IK. 누우면 가지런히 펴짐
    for (const key of ['N', 'F']) {
      const l = this.legs[key], n = key === 'N' ? 1 : -1, hip = v.p(hx, hipY, n * 0.04 * H);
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
    ctx.ellipse(this.x + ox - this.facing * lie * 0.45 * H, this.y + oy, (0.2 + lie * 0.3) * H, 0.07 * H, 0, 0, Math.PI * 2);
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

    const v = this.view, legW = 0.1 * H, armW = 0.075 * H, dead = this.state === 'dying';
    const back = v.n < -0.35, front = v.n > 0.5;             // 등을 보임 / 얼굴을 보임
    const nr = v.c >= 0 ? 'N' : 'F', fr = v.c >= 0 ? 'F' : 'N';   // 보는 사람에게 가까운 쪽 / 먼 쪽 팔다리
    const legNr = P['leg' + nr], legFr = P['leg' + fr], armNr = P['arm' + nr], armFr = P['arm' + fr];
    const even = Math.abs(v.c) < 0.45;                       // 정면·뒷면에선 양쪽 색이 같음
    const rifle = () => { if (!dead) drawRifle(ctx, P.R, P.muzzle, v, H, col('wood'), col('metal')); };
    if (back) { rifle(); limb(ctx, armFr, armW, col('uniformFar')); hand(ctx, armFr.f, H, col('skinFar')); if (even) { limb(ctx, armNr, armW, col('uniform')); hand(ctx, armNr.f, H, col('skin')); } }
    limb(ctx, legFr, legW, col(even ? 'pants' : 'pantsFar'));
    boot(ctx, v, legFr.f, H, col('boot'));
    if (!back && !front) { limb(ctx, armFr, armW, col('uniformFar')); hand(ctx, armFr.f, H, col('skinFar')); }

    // 가까운 다리 + 몸통 + 머리: 외곽선 먼저, 채우기 나중 (한 실루엣)
    const torsoW = (0.2 + 0.05 * Math.abs(v.n)) * H, headR = 0.105 * H;
    for (const pass of [0, 1]) {
      const ow = pass ? 0 : OW;
      ctx.strokeStyle = pass ? col('pants') : OUT;
      seg(ctx, legNr.h, legNr.k, legW + ow); seg(ctx, legNr.k, legNr.f, legW + ow);
      ctx.strokeStyle = pass ? col('uniform') : OUT;
      seg(ctx, P.hip, P.neck, torsoW + ow);
      ctx.beginPath(); ctx.arc(P.head.x, P.head.y, headR + ow / 2, 0, Math.PI * 2);
      ctx.fillStyle = pass ? col('skin') : OUT; ctx.fill();
    }
    boot(ctx, v, legNr.f, H, col('boot'));
    // 벨트
    ctx.strokeStyle = W ? '#fff' : c.belt; ctx.lineWidth = 0.05 * H; ctx.lineCap = 'butt';
    ctx.beginPath();
    const bx = P.hip.x + (P.neck.x - P.hip.x) * 0.12, by = P.hip.y + (P.neck.y - P.hip.y) * 0.12;
    ctx.moveTo(bx - torsoW / 2, by); ctx.lineTo(bx + torsoW / 2, by); ctx.stroke();
    ctx.lineCap = 'round';
    if (!W) backHair(ctx, v, P.head, headR, c.hair);
    eyes(ctx, v, P.head, H, dead ? 'dead' : this.state === 'hit' && this.stunDur > 0 ? 'dizzy' : '', this.time);
    // 헬멧
    if (this.hasHelmet) {
      ctx.save(); ctx.translate(P.head.x, P.head.y); ctx.rotate(P.headA);
      FX.drawHelmet(ctx, 0.005 * H * v.c, -0.02 * H, H / 48, col('helmet'), v);
      ctx.restore();
    }
    if (front) { limb(ctx, armFr, armW, col('uniform')); limb(ctx, armNr, armW, col('uniform')); rifle(); hand(ctx, armFr.f, H, col('skin')); hand(ctx, armNr.f, H, col('skin')); }
    else if (!back) { rifle(); limb(ctx, armNr, armW, col('uniform')); hand(ctx, armNr.f, H, col('skin')); }
    else if (!even) { limb(ctx, armNr, armW, col('uniform')); hand(ctx, armNr.f, H, col('skin')); }
    ctx.restore();
  }

  drawDebug(ctx) {
    const H = this.H;
    ctx.fillStyle = '#333'; ctx.font = '10px system-ui';
    ctx.fillText(`${Math.ceil(this.hp)}`, this.x - 8, this.y + 14);
    ctx.strokeStyle = 'rgba(60,120,255,.25)'; ctx.lineWidth = 1;
    const R = this.def.range * H * this.rangeVar;
    ctx.beginPath(); ctx.ellipse(this.x, this.y, R, R / 1.2, 0, 0, Math.PI * 2); ctx.stroke();
    for (const l of this.gait.limbs) { ctx.fillStyle = l.stepping ? '#f44' : '#38f'; ctx.fillRect(l.x - 2, l.y - 2, 4, 4); }
  }
}

// 소총: 나무 개머리판+몸통 (사다리꼴) + 쇠 총열 (직선). R = 방아쇠 위치, M = 총구 (화면 좌표). 보는 쪽으로 향하면 짧아 보임
function drawRifle(ctx, R, M, v, H, wood, metal) {
  const dx = M.x - R.x, dy = M.y - R.y;
  ctx.save(); ctx.translate(R.x, R.y); ctx.rotate(Math.atan2(dy, dx)); ctx.scale(1, v.f);
  rifleShape(ctx, H, clamp(Math.hypot(dx, dy) / (0.45 * H), 0.3, 1.1), wood, metal);
  ctx.restore();
}
function rifleShape(ctx, s, k, wood, metal) {
  const ow = OW * 0.55, l = s * k;
  ctx.lineJoin = 'round'; ctx.strokeStyle = OUT;
  // 총열 (쇠, 얇은 직선)
  ctx.lineCap = 'butt';
  ctx.lineWidth = 0.03 * s + ow; ctx.beginPath(); ctx.moveTo(0.2 * l, -0.015 * s); ctx.lineTo(0.48 * l, -0.015 * s); ctx.stroke();
  ctx.strokeStyle = metal; ctx.lineWidth = 0.03 * s; ctx.stroke();
  // 나무 개머리판 + 총몸 (한 도형)
  ctx.beginPath();
  ctx.moveTo(-0.15 * l, -0.045 * s);
  ctx.lineTo(0.34 * l, -0.04 * s);
  ctx.lineTo(0.34 * l, 0.02 * s);
  ctx.lineTo(0.05 * l, 0.025 * s);
  ctx.lineTo(-0.15 * l, 0.075 * s);
  ctx.closePath();
  ctx.fillStyle = wood; ctx.fill(); ctx.lineWidth = ow; ctx.strokeStyle = OUT; ctx.stroke();
}
// 떨어뜨린 소총 (파티클 custom): 돌면서 떨어져 바닥에 납작하게 누움
function drawRifleProp(ctx, p, x, y, t) {
  const k = Math.min(1, p.life / 0.3);
  ctx.globalAlpha = t > 0.76 ? (1 - t) / 0.24 : 1;
  ctx.save(); ctx.translate(x, y); ctx.scale(p.dir, 1); ctx.rotate(-1 + 1.12 * k);
  rifleShape(ctx, p.size, 1, p.colors.wood, p.colors.metal);
  ctx.restore();
}
