import { Unit } from './Unit.js';
import { charColors } from '../ai/Burn.js';
import { Spring } from '../anim/Spring.js';
import { View, PoseMix, legIK, armIK, reachDown, nearFoot, K } from '../anim/View.js';
import { OUT, OW, seg, limb, hand, boot, EYE } from './parts.js';
import { Gait } from '../anim/Gait.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, separation, isFoe, effR } from '../ai/Steering.js';
import { skyWait } from '../ai/Sky.js';
import * as FX from '../fx/effects.js';
import { initMorale, updateMorale } from '../ai/Morale.js';
import { forRanged } from '../ai/Guard.js';
import * as SFX from '../audio/Sfx.js';
const SW = { x: 0, y: 0, run: false };

// 상태별 방패 자세 (단위 H): x = 앞으로 내민 거리, y = 높이, r = 기울기(+ 앞으로), lean = 상체 숙임, head = 고개
const SHIELD = {
  carry: { x: 0.2, y: -0.45, r: 0, lean: 0, head: 0 },
  guard: { x: 0.24, y: -0.4, r: 0, lean: 0.2, head: 0.06 },          // 웅크려 방패를 땅에 붙임
  brace: { x: 0.18, y: -0.4, r: -0.1, lean: 0.3, head: 0.12 },       // 밀치기 전: 어깨를 방패에 댐
  sky: { x: 0.13, y: -0.74, r: -0.42, lean: -0.04, head: -0.28 },    // 독수리가 덮칠 때: 머리 위로 치켜듦
  bash: { x: 0.3, y: -0.44, r: 0.08, lean: 0.36, head: 0.0 },        // 밀치기: 온몸으로 밀어 냄
  stun: { x: 0.21, y: -0.4, r: 0.16, lean: 0.2, head: 0.45 },        // 방패에 기대 비틀
};
// 방패 없을 때 두 손 (어깨 기준, 앞·아래·옆): r = 오른손, l = 왼손
const BARE = {
  run: { rx: 0.1, ry: 0.17, rs: 0.13, lx: 0.1, ly: 0.17, ls: -0.13, lean: 0.17, head: -0.1 },
  cower: { rx: 0.15, ry: -0.08, rs: 0.07, lx: 0.16, ly: -0.16, ls: -0.05, lean: 0.12, head: 0.2 },    // 얼굴을 가리고 웅크림
  cock: { rx: -0.06, ry: 0.06, rs: 0.14, lx: 0.2, ly: 0.02, ls: -0.06, lean: -0.05, head: 0.05 },     // 주먹 당기기
  punch: { rx: 0.33, ry: 0.02, rs: 0.02, lx: 0.08, ly: 0.05, ls: -0.12, lean: 0.24, head: 0.05 },
  stand: { rx: 0.14, ry: 0.1, rs: 0.12, lx: 0.17, ly: 0.06, ls: -0.09, lean: 0.04, head: 0.05 },
  stun: { rx: 0.05, ry: 0.3, rs: 0.14, lx: 0.07, ly: 0.3, ls: -0.14, lean: 0.24, head: 0.45 },
};
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 };
const FRONT = 0.2, BACK = -0.35;   // 공격이 온 쪽과 보는 쪽 사이 각도(cos): FRONT보다 크면 방패로 막음, BACK보다 작으면 등
const GP = { x: 0, y: 0, threat: null, engage: false };
const GUARD_FAR = 2.5;   // ×H, 호위가 원거리 유닛 무리 앞으로 나가 서는 최대 거리
const GUARD_VS = { dog: 1, ape: 1, viking: 1, rhino: 1, dragon: 1, chicken: 1 };   // 호위가 막아서는 적 (근접)
const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));

// 방패 탱커: 평상시엔 방패 들고 느릿느릿, 적이 가까우면 무릎 굽혀 방패를 땅에 붙이고 아주 느리게 전진.
// 사거리 안이면 방패 밀치기(고릴라 상대로는 방어만). 앞에서 오는 공격은 방패가 막음.
// 고릴라에게 3~5번 막으면 방패가 깨지거나 버리고 아군 쪽으로 도망. 아군이 모이면 버린 방패를 주우러 돌아옴.
export class Tanker extends Unit {
  constructor(world, x, y) {
    super(world, 'tanker', x, y);
    const H = (this.H = this.def.height * this.variance.scale);
    this.view = new View(this.facing);
    this.pose = new PoseMix(SHIELD.carry); this.bare = new PoseMix(BARE.stand);
    this.L = { l1: 0.215 * H, l2: 0.215 * H, a1: 0.17 * H, a2: 0.17 * H };
    this.gait = new Gait([
      { id: 'legN', kind: 'leg', near: true, group: 0 },
      { id: 'legF', kind: 'leg', near: false, group: 1 },
    ]);
    this.gait.lastGroup = Math.random() < 0.5 ? 0 : 1;
    this.legs = { N: this.gait.limbs[0], F: this.gait.limbs[1] };
    const s = this.def.spring;
    this.sBob = new Spring(s.f * 1.2, s.z * 0.7);
    this.sLean = new Spring(s.f, s.z);
    this.sHead = new Spring(s.f * 1.4, 0.5);
    this.sCrouch = new Spring(s.f * 0.8, 0.9);
    this.sShieldRot = new Spring(s.f * 1.6, 0.35);
    this.sShieldX = new Spring(s.f * 1.8, 0.45);
    this.cooldown = rnd(0, 0.6);
    this.alert = false;
    this.crouch = 0;
    // 방패 내구도 (고릴라 근접을 앞에서 막은 횟수, 화면 표시 없음)
    const d = this.def;
    this.shieldOn = true; this.shieldHits = 0; this.shieldLimit = randInt(d.shieldBreakMin, d.shieldBreakMax);
    this.stubborn = Math.random() < d.stubborn;   // 방패 잃어도 안 도망가고 버티다 죽음
    this.dropped = null;                          // 버린 방패 (바닥 소품)
    this.mode = '';                               // 방패 잃은 뒤: hold 버팀 / flee 도망 / fetch 주우러 감
    initMorale(this); this.neverFlee = false; this.fearImmune = true;
    this.deathA = 0; this.deathV = 0; this.shieldFall = 0; this.shieldFallV = 0;
    this.ghosted = false; this.landed = false; this.shieldLanded = false; this.hasHelmet = true;
    this.P = {};
    this.gait.reset((l) => this.ideal(l));
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }
  setStateKeep(s) { if (this.state !== s) this.setState(s); }

  ideal(l) {
    const H = this.H, c = this.crouch, v = this.view, n = l.near ? 1 : -1;
    // 웅크리면 앞뒤로 벌린 버팀 자세 (오른발 뒤, 왼발 앞)
    const sx = -n * (0.015 + 0.07 * c) * H, ss = n * (0.06 + 0.02 * c) * H;
    return { x: this.x + this.vx * 0.14 + v.gx(sx, ss), y: this.y + this.vy * 0.14 + v.gy(sx, ss) };
  }
  // 보는 방향: 방패를 들었으면 뒷걸음질·옆걸음질을 하더라도 늘 적 쪽(등을 보이지 않게). 방패가 없으면 공격·숨기 중엔 적, 아니면 가는 쪽
  turn(dt) {
    const v = this.view, sp = Math.hypot(this.vx, this.vy);
    const t = this.target && this.target.alive ? this.target : this.shieldOn ? findTarget(this, this.world.units) : null;
    if (this.state === 'hit') v.to(dt, v.t, 10);
    else if (t && (this.shieldOn || this.attacking || this.alert || this.hiding)) v.look(dt, t.x - this.x, t.y - this.y, this.shieldOn ? this.def.turnRate : 13);
    else if (sp > 6) v.look(dt, this.vx, this.vy, this.shieldOn ? this.def.turnRate : 13);
    else v.look(dt, 0, 0);
  }

  // 보는 방향과 바닥 방향 (dx, dy)이 얼마나 같은지: 1 = 정면, 0 = 옆, -1 = 등
  toward(dx, dy) { const y = dy / K, l = Math.hypot(dx, y); return l > 0.001 ? (dx * this.view.c + y * this.view.n) / l : 1; }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H;

    // --- AI ---
    if (this.role === undefined && this.team != null) this.assignRole();
    this.retarget -= dt;
    if (this.retarget <= 0 || (this.target && !this.target.alive)) {
      this.retarget = 0.4;
      this.target = findTarget(this, this.world.units);
    }
    this.cooldown -= dt; if (this.skyT > 0) this.skyT -= dt;
    const t = this.target;
    let dvx = 0, dvy = 0, inRange = false;
    // 방패 없을 때 들개가 가까이 있으면 도망치지 않고 맨손으로 맞서 싸움
    let dog = null;
    if (!this.shieldOn) {
      let bd = d.brawlR * H;
      for (const o of this.world.ofType('dog')) {
        if (!o.alive || o.type !== 'dog' || !isFoe(this, o)) continue;
        const dd = Math.hypot(o.x - this.x, o.y - this.y);
        if (dd < bd) { bd = dd; dog = o; }
      }
    }
    if (dog) {
      this.target = dog; this.fleeing = false; this.hiding = false; this.alert = false; this.panicT = 0;
      if (this.state !== 'hit' && !this.attacking) {
        const dx = dog.x - this.x, dy = dog.y - this.y, l = Math.hypot(dx, dy) || 1;
        this.facing = Math.sign(dx) || this.facing;
        if (Math.hypot(dx, dy * 1.2) < d.range * H + (dog.radius || 0) + 0.15 * H) { if (this.cooldown <= 0) this.setState('windup'); }
        else { dvx = (dx / l) * d.nakedSpeed * this.variance.speed; dvy = (dy / l) * d.nakedSpeed * this.variance.speed; }
      }
    } else if (!this.shieldOn) {
      if (this.state !== 'hit') { const v = this.nakedMove(dt); dvx = v.x; dvy = v.y; }
    } else if (this.role === 'guard' && this.guardPlan(dt, GP) && this.state !== 'hit') {
      // 호위: 원거리 유닛 곁을 지키며, 원거리 유닛에게 다가오는 근접 적의 길목(적과 원거리 유닛 사이)에 끼어들어 막음
      const T = GP.threat;
      if (!this.attacking) {
        // 붙은 적이 없으면 자리를 옮기는 동안에도 가장 가까운 적을 봄
        const c = this.gClose, see = !GP.engage && c && c.alive ? c : T;
        if (see) { this.target = see; this.facing = Math.sign(see.x - this.x) || this.facing; }
        if (GP.engage) {   // 붙은 적: 평소처럼 웅크리고 밀치기 (고릴라는 버티기만)
          const dx = T.x - this.x, dy = T.y - this.y;
          this.alert = true;
          const inR = Math.hypot(dx, dy * 1.2) < d.range * H + (T.radius ? effR(this, T) : 0);
          if (T.type === 'ape') { /* 버팀 */ }
          else if (!inR) { const l = Math.hypot(dx, dy) || 1; dvx = (dx / l) * d.guardSpeed * this.variance.speed; dvy = (dy / l) * d.guardSpeed * this.variance.speed; }
          else if (this.cooldown <= 0 && !T.airborne && this.crouch > 0.6 && this.toward(dx, dy) > 0.5) this.setState('windup');
        } else {
          const gx = GP.x - this.x, gy = GP.y - this.y, gl = Math.hypot(gx, gy);
          const near = T && Math.hypot(T.x - this.x, T.y - this.y) < d.alertR * H * 0.6;
          this.alert = gl < 0.4 * H ? !!T : near;   // 자리에 닿으면 웅크려 방패를 세움, 가는 동안은 일어서서 빨리
          if (gl > 0.25 * H) { const sp = (T ? (this.alert ? d.guardSpeed * 2 : d.guardRun) : d.speed) * this.variance.speed * Math.min(1, gl / (0.8 * H)); dvx = gx / gl * sp; dvy = gy / gl * sp; }
        }
      }
    } else if (t && this.state !== 'hit' && !this.attacking && skyWait(this, t, SW)) {   // 하늘의 독수리: 방패를 세우고 버티다가 내려앉으면 다가감 (ai/Sky.js)
      this.alert = !SW.run && Math.hypot(t.x - this.x, t.y - this.y) < d.alertR * H;
      this.facing = Math.sign(t.x - this.x) || this.facing;
      const k = (SW.run ? d.guardRun : d.speed) * this.variance.speed; dvx = SW.x * k; dvy = SW.y * k;
    } else if (t && this.state !== 'hit') {
      const dx = t.x - this.x, dy = t.y - this.y;
      const dist = Math.hypot(dx, dy * 1.2);
      this.alert = dist < (this.alert ? d.alertR * 1.15 : d.alertR) * H;
      const reach = (d.range * H + (t.radius ? effR(this, t) : 0));
      inRange = dist < reach;
      const maxS = (this.alert ? d.guardSpeed : d.speed) * this.variance.speed;
      if (!this.attacking) {
        this.facing = Math.sign(dx) || this.facing;
        if (t.type === 'ape' && this.alert) {
          // 고릴라 상대: 공격 없이 제자리에서 방패만 세우고 버팀
        } else if (!inRange) {
          const l = Math.hypot(dx, dy) || 1;
          dvx = (dx / l) * maxS; dvy = (dy / l) * maxS;
        } else if (this.cooldown <= 0 && !t.airborne && this.crouch > 0.6 && this.toward(dx, dy) > 0.5) this.setState('windup');
      }
    } else if (!t) this.alert = false;
    separation(this, this.world.grid, sep);
    const maxS0 = d.speed * this.variance.speed;
    dvx += sep.x * maxS0 * 1.2; dvy += sep.y * maxS0 * 1.2;
    const speed0 = Math.hypot(this.vx, this.vy);
    if (!this.attacking && this.state !== 'hit') this.setStateKeep(speed0 > 4 ? 'move' : 'idle');

    // 밀치기 순간: 반 걸음 앞으로 튀어나감
    if (this.state === 'strike') { dvx = this.facing * d.bashLunge; dvy = 0; }
    else if (this.state === 'windup') { dvx *= 0.2; dvy *= 0.2; }

    // --- 물리 ---
    const acc = this.panicT > 0 ? d.panicAccel : Math.hypot(dvx, dvy) > speed0 ? d.accel : d.decel;
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey);
    const step = (this.state === 'strike' ? 2000 : acc) * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);

    // --- 상태 ---
    const st = this.state, ts = this.stateTime;
    if (st === 'windup' && ts >= d.windup) { this.setState('strike'); this.sShieldX.impulse(d.bashPush); this.bashed = false; }
    else if (st === 'strike') {
      if (!this.bashed && ts >= d.strike * 0.5) { this.bashed = true; this.bash(); }
      if (ts >= d.strike) this.setState('recover');
    } else if (st === 'recover' && ts >= d.recover) { this.cooldown = d.cooldown * this.variance.cooldown; this.setState('idle'); }
    else if (st === 'hit' && ts >= Math.max(0.3, this.stunDur || 0)) { this.stunDur = 0; this.setState('idle'); }
    if (this.state === 'hit' && this.stunDur > 0 && (this.starT = (this.starT || 0) - dt) <= 0) {
      this.starT = 0.7; FX.stars(this.world.particles, this, this.H * 1.1);
    }

    this.turn(dt);
    // --- 걸음 ---
    const c = this.crouch;
    const speed = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    this.gait.update(dt, (l) => this.ideal(l), {
      enabled: true,
      stride: lerp(0.32, 0.13, c) * H,
      vx: this.vx + this.kx, vy: this.vy + this.ky, speed,
      liftH: lerp(0.22, 0.08, c) * H,
      onLand: (l) => {
        // 무거운 걸음: 착지마다 몸이 출렁, 좌우로 무게 이동
        const k = Math.min(1, speed / (d.speed * 0.6));
        this.sBob.impulse(lerp(0.6, 0.25, c) * H * k);
        this.sLean.impulse((l.near ? 1 : -1) * 0.5 * k);
        this.sShieldRot.impulse((l.near ? -1 : 1) * 0.35 * k);
        if (Math.random() < 0.3 * k) FX.dust(this.world.particles, l.x, l.y, 1, 0.35);
      },
    });
    this.computePose(dt);
  }

  // 역할: 팀전 전투가 시작될 때 한 번. 원거리 유닛 곁(진영 방향 기준 원거리 유닛보다 앞이 아님)에 놓인 방패병은 호위, 나머지는 전선
  //  기준 원거리 유닛: 반경 4H 안의 아군 원거리 유닛들의 무게중심 (멀리 떨어진 다른 원거리 유닛 무리는 안 봄). 난수 없음 (온라인 결정론)
  assignRole() {
    const H = this.H, dir = this.team === 0 ? 1 : -1;
    let n = 0, cx = 0, front = 1.5;
    forRanged(this.world, this.team, (o) => { if (Math.hypot(o.x - this.x, o.y - this.y) < (o.def.guardR ?? 4) * H) { n++; cx += o.x; if (o.def.guardFront) front = o.def.guardFront; } });
    this.role = this.def.guard && n && (this.x - cx / n) * dir < front * H ? 'guard' : 'front';
  }

  // 호위 계획: 지킬 원거리 유닛들(반경 8H) 중 근접 적이 노리는 원거리 유닛를 골라, 적과 그 원거리 유닛 사이 자리를 out에 담음
  //  - 적이 방패병을 돌아 들어와도(들개 저격조) 적의 지금 위치로 길목을 매 순간 다시 잡음
  //  - 한 적에 호위 최대 2명, 고른 적은 최소 2초 유지 (우왕좌왕 방지), 내 자리에서 5H 넘게 떨어진 길목은 포기
  //  - 지킬 원거리 유닛가 없으면 전선 역할로 바뀜 (false 반환 → 평소 방패병 행동)
  guardPlan(dt, out) {
    const H = this.H, w = this.world, dir = this.team === 0 ? 1 : -1;
    this.guardT = (this.guardT || 0) - dt;
    if (this.guardT <= 0) {
      this.guardT = 0.2;
      let n = 0, cx = 0, cy = 0;
      forRanged(w, this.team, (o) => { if (Math.hypot(o.x - this.x, o.y - this.y) < 8 * H) { n++; cx += o.x; cy += o.y; } });
      if (!n) { this.role = 'front'; this.gThreat = null; return false; }
      this.gAx = cx / n; this.gAy = cy / n;
      const near = findTarget(this, w.units), was = this.gClose;
      if (!(was && was.alive && near && Math.hypot(was.x - this.x, was.y - this.y) < 1.3 * Math.hypot(near.x - this.x, near.y - this.y))) this.gClose = near;   // 비슷하게 가까우면 보던 적 유지 (두리번 방지)
      // 적 고르기: 근접 적 중 아군 원거리 유닛에게 가장 가까운 것 (원거리 유닛를 노리는 적은 더 위급)
      const keep = this.gThreat && this.gThreat.alive && this.gHold > w.clock ? this.gThreat : null;
      let best = keep, bs = keep ? -1e9 : 1e9, bw = keep ? this.gWard : null;
      if (!keep) for (const o of w.units) {
        if (!o.alive || !isFoe(this, o) || !GUARD_VS[o.type] || (o.alt || 0) > 10) continue;
        if (o.type === 'rhino' && (o.state === 'aim' || o.state === 'charge')) continue;   // 돌진 길목엔 안 섬
        let ward = null, wd = 7 * H;
        forRanged(w, this.team, (s) => {
          if (Math.hypot(s.x - this.gAx, s.y - this.gAy) > 8 * H) return;
          const dd = Math.hypot(o.x - s.x, o.y - s.y); if (dd < wd) { wd = dd; ward = s; }
        });
        if (!ward) continue;
        let c = 0;   // 이 적을 이미 맡은 다른 호위
        for (const g of w.ofType('tanker')) if (g !== this && g.alive && g.team === this.team && g.gThreat === o && g.shieldOn) c++;
        if (c >= 2) continue;
        const sc = wd * (o.target && o.target.def.ranged ? 0.6 : 1) + Math.hypot(o.x - this.x, o.y - this.y) * 0.3;
        if (sc < bs) { bs = sc; best = o; bw = ward; }
      }
      if (best !== this.gThreat) this.gHold = w.clock + 2;
      this.gThreat = best; this.gWard = bw;
    }
    // 바로 곁에 붙은 적이 있으면 길목으로 가던 것보다 그 적을 먼저 상대 (맡은 적만 보다가 등을 내주지 않게)
    const c = this.gClose;
    if (c && c.alive && Math.hypot(c.x - this.x, (c.y - this.y) * 1.2) < this.def.range * H + effR(this, c) + 0.6 * H) { out.threat = c; out.engage = true; return true; }
    const T = this.gThreat && this.gThreat.alive ? this.gThreat : null, W = this.gWard && this.gWard.alive ? this.gWard : null;
    out.threat = T; out.engage = false;
    if (T && W) {
      const dx = T.x - W.x, dy = T.y - W.y, l = Math.hypot(dx, dy) || 1;
      // 길목: 원거리 유닛에게서 적 쪽으로, 적이 멀면 최대 GUARD_FAR만큼 나가서 일찍 맞음 (원거리 유닛 바로 옆에서 난전이 벌어지지 않게)
      const k = clamp(l - 1.2 * H, W.radius + this.radius + 0.25 * H, GUARD_FAR * H);
      out.x = W.x + dx / l * k; out.y = W.y + dy / l * k;
      if (Math.hypot(out.x - this.x, out.y - this.y) > 5 * H) { this.gThreat = null; out.threat = null; }
      else {
        const td = Math.hypot(T.x - this.x, (T.y - this.y) * 1.2);
        out.engage = td < this.def.range * H + (T.radius ? effR(this, T) : 0) + 0.6 * H && Math.hypot(this.x - W.x, this.y - W.y) < 3 * H;
        return true;
      }
    }
    // 적 없음: 원거리 유닛 무리 앞쪽(진영 방향) 가장자리에서 대기
    out.threat = null;
    out.x = this.gAx + dir * GUARD_FAR * H; out.y = clamp(this.y, this.gAy - 2.5 * H, this.gAy + 2.5 * H);
    if (Math.hypot(out.x - this.x, out.y - this.y) < 1.2 * H) { out.x = this.x; out.y = this.y; }
    const e = this.target;   // 가까이 온 적은 평소처럼 상대 (멀리 있는 적에게 걸어 나가지는 않음)
    if (e && e.alive && Math.hypot(e.x - this.x, (e.y - this.y) * 1.2) < this.def.alertR * H * 0.7) { out.threat = e; out.engage = true; }
    return true;
  }

  // 근처(packR) 방패 든 아군 방패병 수 (최대 packMax) — 뭉칠수록 단단·공격력 상승
  packN() {
    const d = this.def, H = this.H; let n = 0;
    this.world.grid.query(this.x, this.y, d.packR * H, (o) => { if (o !== this && o.alive && o.type === 'tanker' && o.shieldOn && !isFoe(this, o)) n++; });
    return Math.min(n, d.packMax);
  }

  bash() {
    const d = this.def, H = this.H, f = this.facing, w = this.world;
    let hit = false;
    for (const o of w.units) {
      if (o === this || !o.alive || !isFoe(this, o)) continue;
      const dx = (o.x - this.x) * f, dy = Math.abs(o.y - this.y);
      if (dx > -0.1 * H && dx < d.range * H * 1.4 + (o.radius ? effR(this, o) : 0) && dy < 0.45 * H) {
        o.takeHit(d.damage * (this.shieldOn ? 1 + d.packAtk * this.packN() : d.nakedDamage) * rnd(0.85, 1.15), f, (o.y - this.y) * 0.02, d.knock, false, o.x - this.x, o.y - this.y);
        if (o.alive && o.type !== 'ape') o.stun?.(d.bashStun);
        o.freeze = Math.max(o.freeze, 4);
        hit = true;
      }
    }
    if (hit) {
      this.freeze = 3;
      w.camera.shake(2);
      const bx = this.x + this.view.gx(0.45 * H), by = this.y + this.view.gy(0.45 * H);
      SFX.bash(bx);
      FX.impact(w.particles, bx, by + 0.001, 0.45 * H, H / 40);
      FX.dust(w.particles, bx, by, 3, 0.6);
    }
  }

  // 앞에서 오는 공격은 방패가 막음. 등에 맞으면 뭉침 효과 없이 더 아픔
  //  (ax, ay): 공격이 날아온 바닥 방향. 넉백 방향(dirx, diry)은 위아래를 눌러 쓴 값이 많아서 따로 받음
  takeHit(dmg, dirx, diry, force, light = false, ax = dirx, ay = diry) {
    if (!this.alive) return;
    const face = this.toward(-ax, -ay), back = this.shieldOn && face < BACK;
    if (back) dmg *= this.def.backTaken;
    else if (this.shieldOn) { const k = 1 + this.def.packDef * this.packN(); dmg /= k; force /= Math.sqrt(k); }   // 뭉칠수록 단단
    const front = this.shieldOn && face > FRONT && this.state !== 'hit';
    if (front) {
      const d = this.def, H = this.H;
      dmg *= light ? d.blockBullet : d.blockMelee;
      force *= light ? 0.15 : d.blockKnock;
      this.sShieldRot.impulse(light ? -0.8 : -2.5);
      this.sShieldX.impulse(light ? -6 : -20);
      this.sCrouch.impulse(light ? 0.3 : 1.2);
      const bx = this.x + this.view.gx(0.36 * H), by = this.y + this.view.gy(0.36 * H);
      FX.impact(this.world.particles, bx, by + 0.002, rnd(0.3, 0.65) * H, H / 48);
      if (!light) { this.world.camera.shake(1.5); FX.dust(this.world.particles, bx, by, 2, 0.5); this.shieldHits++; }
      this.blocked = true;
      (light ? SFX.shieldPing : SFX.shieldClang)(this.x);
    } else {
      this.blocked = false;
      if (!light) force *= this.def.meleeKnock;   // 방패 없이/뒤에서 맞은 근접
      if (!this.shieldOn && !light) dmg *= this.def.nakedTaken;   // 방패 없으면 맨몸 솔져처럼 약함
    }
    if (!this.shieldOn && light && !this.fireDmg) dmg = Math.max(dmg, this.hp);   // 방패 없으면 총 한 발에 사망
    super.takeHit(dmg, dirx, diry, force, light);
    if (this.alive && this.shieldOn && this.shieldHits >= this.shieldLimit) this.loseShield();
  }

  // 방패 한계: 고집쟁이는 깨진 채 버팀, 나머지는 반반으로 깨지거나 버리고 도망
  loseShield(hot = false) {
    const d = this.def, H = this.H, f = this.facing, w = this.world, sh = this.P.shield;
    this.shieldOn = false; this.blocked = false;
    const cx = this.x + f * sh.x, cy = this.y;
    if (!hot && (this.stubborn || Math.random() < d.breakChance)) {
      for (let i = 0; i < 5; i++) {
        w.particles.spawn({ kind: 'custom', drawFn: drawShard, x: cx + rnd(-0.1, 0.1) * H, y: cy + rnd(-2, 2), z: rnd(0.1, 0.8) * H,
          vx: f * rnd(-40, 120), vy: rnd(-25, 25), vz: rnd(80, 220), gravity: 900, bounce: 0.3, rot: rnd(0, 6), rotVel: rnd(-14, 14),
          size: rnd(0.08, 0.16) * H, maxLife: rnd(1.6, 2.4), colors: d.colors, layer: 'top' });
      }
      FX.impact(w.particles, cx, cy + 0.002, 0.45 * H, H / 30);
      FX.dust(w.particles, cx, cy, 6, 0.9);
      w.camera.shake(3);
      SFX.shieldBreak(cx);
      this.stun(d.breakStun);
    } else {
      // 방패를 앞으로 떨굼: 앞 아래 모서리 기준으로 넘어져 바닥에 남음
      const px = this.x + f * (sh.x + 0.2 * H);
      this.dropped = w.particles.spawn({ kind: 'custom', drawFn: drawDroppedShield, x: px, y: cy - 0.01, z: 0,
        cx: px + f * 0.25 * H, cy, facing: f, H, colors: d.colors, owner: this, maxLife: 1e9, layer: 'ground' });
      this.sLean.impulse(-1.5);
      SFX.shieldDrop(px);
    }
    const hold = this.stubborn && !hot;
    this.mode = hold ? 'hold' : 'flee';
    this.panicT = hold ? 0 : d.panicTime;   // 처음 3초는 전력 질주
  }

  // 독수리가 덮치기 직전: 그쪽으로 돌며 방패를 머리 위로 치켜듦 (ai/Sky.js)
  onDive(e, eta) {
    if (!this.shieldOn || this.state === 'hit') return false;
    this.target = e; this.retarget = 0.6; this.skyT = eta + 0.35;
    return true;
  }
  // 독수리가 방패를 낚아채 감 (다시 주울 수 없음). 코뿔소 뿔에 걸렸을 때처럼 달아남
  giveShield() {
    this.shieldOn = false; this.blocked = false; this.dropped = null; this.skyT = 0;
    this.mode = this.stubborn ? 'hold' : 'flee'; this.panicT = this.stubborn ? 0 : this.def.panicTime;
    this.sLean.impulse(-2); this.sBob.impulse(-0.4 * this.H); SFX.shieldDrop(this.x);
    return { H: this.H, colors: this.def.colors };
  }
  // 치켜든 방패로 독수리를 쳐 냄
  shove() { this.sShieldX.impulse(this.def.bashPush * 0.6); this.sBob.impulse(-0.5 * this.H); this.freeze = 3; SFX.bash(this.x); this.world.camera.shake(2); }

  // 방패가 불에 너무 달궈짐: 버리고 도망 (고집·깨짐 없이 항상 버림)
  overheat() { if (this.shieldOn) { this.heat = 0; this.loseShield(true); } }

  // 방패 없는 상태의 이동 (원하는 속도 반환)
  nakedMove(dt) {
    const d = this.def, H = this.H, out = this._mv || (this._mv = { x: 0, y: 0 }), w = this.world;
    out.x = 0; out.y = 0; this.hiding = false;
    let threat = null, td = Infinity;
    for (const o of w.units) {
      if (!o.alive || !isFoe(this, o)) continue;
      const dd = Math.hypot(o.x - this.x, o.y - this.y);
      if (dd < td) { td = dd; threat = o; }
    }
    const faceThreat = () => { if (threat) this.facing = Math.sign(threat.x - this.x) || this.facing; };
    if (this.mode === 'hold') { this.alert = true; this.fleeing = false; faceThreat(); return out; }
    if (this.panicT > 0) this.panicT -= dt;
    const sp = (this.panicT > 0 ? d.panicSpeed : d.nakedSpeed) * this.variance.speed;

    // 복귀: 방패 든 아군이 근처에 rallyCount 이상 + 버린 방패 근처에 고릴라 없음 → 주우러 감
    const sh = this.dropped && this.dropped.on && this.dropped.owner === this ? this.dropped : (this.dropped = null);
    if (sh) {
      let n = 0;
      w.grid.query(this.x, this.y, d.rallyR * H, (o) => { if (o !== this && o.alive && !isFoe(this, o) && o.type === this.type && o.shieldOn) n++; });
      let apeNear = false;
      for (const o of w.units) if (o.alive && o.type === 'ape' && isFoe(this, o) && Math.hypot(o.x - sh.cx, o.y - sh.cy) < d.fetchSafe * H) apeNear = true;
      this.mode = !apeNear && (this.mode === 'fetch' || n >= d.rallyCount) ? 'fetch' : 'flee';
      if (this.mode === 'fetch') {
        this.alert = false; this.fleeing = false;
        const dx = sh.cx - this.x, dy = sh.cy - this.y, l = Math.hypot(dx, dy) || 1;
        if (l < 0.3 * H) { this.pickUp(sh); return out; }
        this.facing = Math.sign(dx) || this.facing;
        out.x = (dx / l) * sp; out.y = (dy / l) * sp;
        return out;
      }
    } else this.mode = 'flee';

    // 팀전: 적 반대편(뒤쪽)에 있는 아군 무리 쪽으로 도망
    if (this.team != null && threat) {
      const myD = Math.hypot(threat.x - this.x, threat.y - this.y), R = 3 * H;
      let best = null, bs = -1;
      for (const o of w.units) {
        if (o === this || !o.alive || isFoe(this, o)) continue;
        const od = Math.hypot(threat.x - o.x, threat.y - o.y);
        if (od < myD + 2 * H) continue;               // 나보다 뒤쪽에 있는 아군만
        let n = 0;
        w.grid.query(o.x, o.y, R, (q) => { if (q.alive && !isFoe(this, q)) n++; });
        const sc = n * 100 - Math.hypot(o.x - this.x, o.y - this.y) * 0.1;
        if (sc > bs) { bs = sc; best = o; }
      }
      const b = w.bounds, m = 0.5 * H;
      let gx, gy;
      if (best) { gx = best.x; gy = best.y; }
      else { gx = this.team === 0 ? b.x0 + m : b.x1 - m; gy = this.y; }   // 무리 없으면 아군 진영 끝으로
      gx = clamp(gx, b.x0 + m, b.x1 - m); gy = clamp(gy, b.y0 + m, b.y1 - m);
      const dx = gx - this.x, dy = gy - this.y, l = Math.hypot(dx, dy) || 1;
      this.fleeing = true; this.alert = false;
      if (l < 1.0 * H) { this.hiding = true; this.alert = true; faceThreat(); return out; }
      this.facing = Math.sign(dx) || this.facing;
      out.x = (dx / l) * sp; out.y = (dy / l) * sp;
      return out;
    }
    // 난전: 방패 든 다른 방패병 뒤에 숨거나, 없으면 아예 도망
    let ally = null, ad = d.allySeekR * H;
    for (const o of w.units) {
      if (o === this || !o.alive || o.type !== this.type || isFoe(this, o) || !o.shieldOn) continue;
      const dd = Math.hypot(o.x - this.x, o.y - this.y);
      if (dd < ad) { ad = dd; ally = o; }
    }
    if (this.hidePref === undefined) this.hidePref = Math.random() < 0.5;   // 난전: 아군 뒤에 숨을지 그냥 도망갈지 (방패 잃을 때마다 랜덤)
    if (ally && this.hidePref) {
      let gx = ally.x, gy = ally.y;
      if (threat) {
        const ax = ally.x - threat.x, ay = ally.y - threat.y, al = Math.hypot(ax, ay) || 1;
        gx += (ax / al) * d.hideDist * H; gy += (ay / al) * d.hideDist * H;
      }
      const b = w.bounds, m = 0.5 * H;
      gx = clamp(gx, b.x0 + m, b.x1 - m); gy = clamp(gy, b.y0 + m, b.y1 - m);
      const dx = gx - this.x, dy = gy - this.y, l = Math.hypot(dx, dy) || 1;
      this.fleeing = true; this.alert = false;
      if (l < 0.3 * H) { this.hiding = true; this.alert = true; faceThreat(); return out; }
      this.facing = Math.sign(dx) || this.facing;
      const k = Math.min(1, l / H);
      out.x = (dx / l) * sp * k; out.y = (dy / l) * sp * k;
      return out;
    }
    // 아군 없음: 위협 반대쪽 아무 데나 (솔져 도망 로직 재사용, 맵 밖 금지, 구석이면 웅크림)
    this.fear = 100;
    if (updateMorale(this, dt, out)) {
      this.alert = false;
      this.facing = Math.sign(out.x) || this.facing;
      out.x *= sp; out.y *= sp;
    } else { out.x = 0; out.y = 0; this.alert = true; faceThreat(); }
    return out;
  }

  pickUp(sh) {
    sh.on = false; this.dropped = null;
    SFX.shieldPick(this.x);
    const d = this.def;
    this.shieldOn = true; this.shieldHits = 0; this.shieldLimit = randInt(d.shieldBreakMin, d.shieldBreakMax);
    this.mode = ''; this.fleeing = false; this.fear = 0; this.hiding = false; this.hidePref = undefined;
    this.facing = sh.facing;
    this.sCrouch.impulse(2); this.sShieldRot.impulse(1.5);
    FX.dust(this.world.particles, sh.cx, sh.cy, 4, 0.6);
  }
  onHit(dx, dy, k) {
    this.sLean.impulse(-dx * this.facing * k * 0.02);
    this.sBob.impulse(-k * 0.1);
    if (!this.blocked && this.state !== 'dying') this.setState('hit');
  }
  onLightHit(dx) { if (!this.blocked) this.sLean.impulse(-dx * this.facing * 1.5); }
  onDie(dx, k) {
    this.deathV = 0.8 + k / 260;
    this.shieldFallV = 0.5;
    this.flash = 3;
    this.target = null;
    if (this.hasHelmet) {
      this.hasHelmet = false;
      const H = this.H;
      FX.helmetProp(this.world.particles, this.x, this.y, 1.0 * H, -this.facing * (40 + k * 0.2), this.def.colors.helm, H / 48);
    }
  }

  updateDying(dt) {
    const t = this.stateTime, H = this.H;
    this.vx *= Math.exp(-6 * dt); this.vy *= Math.exp(-6 * dt);
    const x0 = this.x, y0 = this.y;
    this.integrate(dt);
    for (const l of this.gait.limbs) { l.px += this.x - x0; l.x += this.x - x0; l.py += this.y - y0; l.y += this.y - y0; }
    // 몸은 뒤로, 방패는 앞으로 쓰러짐
    if (t > 0.1) {
      this.deathV += (4 + 14 * Math.sin(this.deathA)) * dt;
      this.deathA += this.deathV * dt;
      if (this.deathA >= 1.5) {
        this.deathA = 1.5;
        if (this.deathV > 0.8) {
          if (!this.landed) { this.landed = true; SFX.bodyFall(this.x); FX.dust(this.world.particles, this.x - this.facing * 0.6 * H, this.y, 6, 0.8); this.world.camera.shake(1.5); }
          this.deathV = -this.deathV * 0.2;
        } else this.deathV = 0;
      }
    }
    this.shieldFallV += (3 + 14 * Math.sin(this.shieldFall)) * dt;
    this.shieldFall += this.shieldFallV * dt;
    if (this.shieldFall >= 1.45) {
      this.shieldFall = 1.45;
      if (!this.shieldLanded) { this.shieldLanded = true; FX.dust(this.world.particles, this.x + this.facing * 0.8 * H, this.y, 7, 0.9); }
      this.shieldFallV = Math.abs(this.shieldFallV) > 1 ? -this.shieldFallV * 0.2 : 0;
    }
    if (!this.ghosted && t > 0.6) {
      this.ghosted = true;
      FX.ghost(this.world.particles, this.x - this.facing * 0.55 * H, this.y, 0.25 * H, this.def.colors.uni, this.variance.scale * 0.95);
    }
    if (t > 2.8) this.alpha = Math.max(0, 1 - (t - 2.8) / 0.8);
    if (t > 3.6) this.remove = true;
    this.view.side(dt, this.facing, 22);
    this.gait.update(dt, (l) => this.ideal(l), { enabled: false, liftH: 0 });
    this.computePose(dt);
  }

  // 몸 기준 좌표(앞 x, 아래 y, 오른쪽 s)로 자세를 잡고 보는 방향(view)으로 돌려 화면 좌표(P)로 바꿈
  computePose(dt) {
    const H = this.H, P = this.P, L = this.L, d = this.def, v = this.view;
    const st = this.state, ts = this.stateTime, dying = st === 'dying', stun = st === 'hit' && this.stunDur > 0, sOn = this.shieldOn || dying;
    const speed = Math.hypot(this.vx, this.vy);
    const moveK = dying ? 0 : clamp(speed / (d.speed * this.variance.speed), 0, 1);
    // 웅크림: 경계 중이거나 공격 동작 중
    let cT = this.alert || this.attacking ? 1 : 0;
    if (st === 'windup') cT = 1.25;                     // 밀치기 전 더 웅크림
    if (st === 'strike') cT = 0.7;                      // 튀어나가며 살짝 일어섬
    if (stun) cT = 0.7;
    if (this.skyT > 0) cT = 0.55;
    if (dying) cT = 0.4;
    const c = (this.crouch = clamp(this.sCrouch.update(dt, cT), -0.2, 1.5));
    const fast = st === 'strike' ? 30 : this.skyT > 0 ? 18 : st === 'windup' || st === 'hit' ? 14 : 9;
    const q = this.pose.to(dt, SHIELD[dying ? 'carry' : stun ? 'stun' : st === 'windup' ? 'brace' : st === 'strike' ? 'bash' : this.skyT > 0 ? 'sky' : this.alert || st === 'recover' ? 'guard' : 'carry'], fast);
    const b = this.bare.to(dt, BARE[stun ? 'stun' : st === 'windup' ? 'cock' : st === 'strike' ? 'punch' : speed > 12 ? 'run' : this.alert || this.hiding ? 'cower' : 'stand'], fast);
    const sway = stun ? Math.sin(this.time * 4) : 0, breath = (1 - moveK) * Math.sin(this.time * 1.9) * 0.006 * H;
    const bob = this.sBob.update(dt, 0);
    let lift = 0;
    for (const l of this.gait.limbs) lift = Math.max(lift, l.lift);
    const lean = this.sLean.update(dt, moveK * 0.05 + (sOn ? q.lean : b.lean) + sway * 0.09);
    const lie = this.deathA / 1.5, hx = -0.03 * H;
    let hipY = -0.42 * H + c * 0.1 * H + bob * 0.03 - lift * 0.08;
    if (dying) hipY += Math.min(1, ts / 0.15) * 0.06 * H * (1 - lie);
    else hipY = reachDown(v.gx(hx), hipY + v.gy(hx), this.gait.limbs.map((l) => [...nearFoot(l.x - this.x, l.y - this.y, 0.3 * H), l.lift]), L.l1 + L.l2, 0.08 * H) - v.gy(hx);
    const sl = Math.sin(lean), cl = Math.cos(lean), tl = 0.3 * H;
    P.hip = v.p(hx, hipY); P.neck = v.p(hx + sl * tl, hipY - cl * tl + breath);
    P.tilt = Math.atan2(P.neck.x - P.hip.x, P.hip.y - P.neck.y);
    P.long = Math.hypot(P.neck.x - P.hip.x, P.neck.y - P.hip.y) / tl;
    const S = { x: hx + sl * tl * 0.85, y: hipY - cl * tl * 0.85 + breath };
    const hd = this.sHead.update(dt, lean * 0.4) + (dying ? 0.1 : (sOn ? q.head : b.head) + sway * 0.12);
    P.headA = hd * v.c;
    P.head = v.p(hx + sl * tl + Math.sin(hd) * 0.14 * H, hipY - cl * tl + breath - Math.cos(hd) * 0.14 * H);

    // 방패: 평상시엔 살짝 들고, 웅크리면 밑을 땅에 붙이고 앞으로 세움. 밀치기 땐 앞으로 쾅
    const push = this.sShieldX.update(dt, 0), rot = this.sShieldRot.update(dt, 0);
    const sx = q.x * H + push, sy = q.y * H + bob * 0.02 - lift * 0.04 * (1 - clamp(c, 0, 1));
    P.shield = v.p(sx, sy); P.shield.rot = clamp(q.r + rot + sway * 0.04, -0.5, 0.5); P.shield.lx = sx; P.shield.ly = sy;
    // 양손이 방패 안쪽 손잡이를 잡음 / 맨손
    let hN, hF;
    if (this.shieldOn && !dying) { hN = { x: sx - 0.09 * H, y: sy + 0.02 * H, s: 0.09 * H }; hF = { x: sx - 0.09 * H, y: sy - 0.1 * H, s: -0.09 * H }; }
    else if (dying) {
      const k = Math.min(1, ts / 0.4);
      hN = { x: S.x + 0.2 * H, y: S.y + lerp(0.05, 0.16, k) * H, s: 0.05 * H }; hF = { x: S.x + lerp(0.2, -0.08, k) * H, y: S.y - 0.31 * k * H, s: -0.12 * H };
    } else {
      const sw = st === 'idle' || st === 'move' ? Math.sin(this.time * 12) * 0.13 * H * clamp(speed / 50, 0, 1) : 0;
      hN = { x: S.x + b.rx * H + sw, y: S.y + b.ry * H - Math.abs(sw) * 0.3, s: b.rs * H }; hF = { x: S.x + b.lx * H - sw, y: S.y + b.ly * H - Math.abs(sw) * 0.3, s: b.ls * H };
    }
    P.armN = armIK(v, { x: S.x, y: S.y, s: 0.13 * H }, hN, L.a1, L.a2, 0.4);
    P.armF = armIK(v, { x: S.x + 0.02 * H, y: S.y, s: -0.13 * H }, hF, L.a1, L.a2, -0.4);

    for (const key of ['N', 'F']) {
      const l = this.legs[key], n = key === 'N' ? 1 : -1, hip = v.p(hx + (n > 0 ? 0 : 0.04) * H, hipY, n * 0.075 * H);
      let [fx, fy] = nearFoot(l.x - this.x, l.y - this.y, 0.3 * H); fy -= l.lift;
      if (dying) { const g = v.p(hx + (n > 0 ? 0.06 : -0.03) * H, hipY + (n > 0 ? 0.36 : 0.42) * H, 0), k = Math.min(1, lie * 1.2); fx = lerp(fx, g.x, k); fy = lerp(fy, g.y, k); }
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
    ctx.ellipse(this.x + ox + (this.view.c * 0.06 - this.facing * lie * 0.4) * H, this.y + oy + this.view.n * 0.03 * H, (0.3 + lie * 0.25) * H, (0.08 + 0.02 * Math.abs(this.view.n)) * H, 0, 0, Math.PI * 2);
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
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    // 죽으면 방패는 몸과 따로 앞으로 쓰러짐 (방패 앞 아래 모서리 기준)
    const dyingShield = this.state === 'dying' && this.shieldOn, sOn = this.shieldOn && !dyingShield;
    ctx.save();
    if (this.deathA) ctx.rotate(-this.deathA * this.facing);

    const v = this.view, legW = 0.15 * H, armW = 0.095 * H, an = Math.abs(v.n);
    const back = v.n < -0.3, front = v.n > 0.5, even = Math.abs(v.c) < 0.45;
    const nr = v.c >= 0 ? 'N' : 'F', fr = v.c >= 0 ? 'F' : 'N';   // 보는 사람에게 가까운 쪽 / 먼 쪽 팔다리
    const legNr = P['leg' + nr], legFr = P['leg' + fr], armNr = P['arm' + nr], armFr = P['arm' + fr];
    const arm = (A, far) => { limb(ctx, A, armW, col(far && !even ? 'uniFar' : 'uni')); if (!sOn) hand(ctx, A.f, H, col('skin')); };
    const shield = () => {
      const sh = P.shield;
      ctx.save(); ctx.translate(sh.x, sh.y); ctx.scale(v.f * (1 + 0.24 * an), 1);
      drawShield(ctx, 0, 0, sh.rot * Math.abs(v.c), H, W, c, an, v.n < -0.12); ctx.restore();
    };
    if (sOn && back) shield();                               // 등을 보이면 방패는 몸 너머에
    if (back) { arm(armFr, true); arm(armNr, false); }
    limb(ctx, legFr, legW * 0.93, col(even ? 'pants' : 'pantsFar'));
    boot(ctx, v, legFr.f, H, col('boot'), 0.16, 0.075);
    if (!back && !front) arm(armFr, true);

    // 가까운 다리 + 몸통 + 머리: 외곽선 먼저, 채우기 나중
    const sl = Math.sin(P.tilt), cl = Math.cos(P.tilt), tw = (0.36 + 0.04 * an) * H;
    const tb = { x: P.hip.x + sl * 0.04 * H, y: P.hip.y - cl * 0.04 * H };
    const tt = { x: P.neck.x - sl * 0.02 * H, y: P.neck.y + cl * 0.02 * H };
    for (const pass of [0, 1]) {
      const ow = pass ? 0 : OW;
      ctx.strokeStyle = pass ? col('pants') : OUT;
      seg(ctx, legNr.h, legNr.k, legW + ow); seg(ctx, legNr.k, legNr.f, legW + ow);
      ctx.strokeStyle = pass ? col('uni') : OUT;
      seg(ctx, tb, tt, tw + ow);
      ctx.beginPath(); ctx.arc(P.head.x, P.head.y, 0.11 * H + ow / 2, 0, Math.PI * 2);
      ctx.fillStyle = pass ? col('skin') : OUT; ctx.fill();
    }
    boot(ctx, v, legNr.f, H, col('boot'), 0.16, 0.075);
    // 방탄조끼 + 벨트 (몸통 기울기 따라)
    ctx.save();
    ctx.translate(P.hip.x + 0.01 * H * v.c, P.hip.y); ctx.rotate(P.tilt);
    const vh = 0.38 * H * P.long;
    ctx.beginPath(); ctx.roundRect(-tw / 2, -vh, tw, vh - 0.04 * H, 0.09 * H);
    ctx.fillStyle = col('vest'); ctx.fill(); ctx.lineWidth = OW * 0.8; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.strokeStyle = W ? '#fff' : c.belt; ctx.lineWidth = 0.05 * H; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(-tw / 2, -0.02 * H); ctx.lineTo(tw / 2, -0.02 * H); ctx.stroke();
    ctx.lineCap = 'round';
    ctx.restore();
    // 투구
    if (this.hasHelmet) {
      ctx.save(); ctx.translate(P.head.x, P.head.y); ctx.rotate(P.headA); ctx.scale(v.f, 1);
      drawHelm(ctx, H, W, c, v.n);
      ctx.restore();
    }
    // 가까운 팔 (대부분 방패에 가려짐)
    if (front) arm(armFr, true);
    if (!back) arm(armNr, false);
    if (sOn && !back) shield();
    ctx.restore();

    if (dyingShield) {
      // 방패 아래 앞쪽 모서리를 축으로 앞으로 넘어짐
      const sh = P.shield;
      const px = sh.lx + 0.2 * H, py = sh.ly + 0.43 * H;
      ctx.save(); ctx.scale(this.facing, 1); ctx.translate(px, py); ctx.rotate(this.shieldFall);
      drawShield(ctx, sh.lx - px, sh.ly - py, 0, H, W, c);
      ctx.restore();
    }
    ctx.restore();
  }

  drawDebug(ctx) {
    const H = this.H;
    ctx.fillStyle = '#333'; ctx.font = '10px system-ui';
    ctx.fillText(`${Math.ceil(this.hp)}`, this.x - 8, this.y + 14);
    ctx.strokeStyle = 'rgba(255,120,60,.25)'; ctx.lineWidth = 1;
    const R = this.def.alertR * H;
    ctx.beginPath(); ctx.ellipse(this.x, this.y, R, R / 1.2, 0, 0, Math.PI * 2); ctx.stroke();
    for (const l of this.gait.limbs) { ctx.fillStyle = l.stepping ? '#f44' : '#38f'; ctx.fillRect(l.x - 2, l.y - 2, 4, 4); }
  }
}

// 볼까지 덮는 강철 투구 + 일자 눈 트임 + 코 보호대 (원점 = 머리 중심)
function helmShell(ctx, hx, hy, H) {
  ctx.beginPath();
  ctx.moveTo(hx - 0.125 * H, hy + 0.09 * H);
  ctx.lineTo(hx - 0.13 * H, hy - 0.01 * H);
  ctx.bezierCurveTo(hx - 0.13 * H, hy - 0.16 * H, hx + 0.13 * H, hy - 0.17 * H, hx + 0.14 * H, hy - 0.02 * H);
  ctx.quadraticCurveTo(hx + 0.15 * H, hy + 0.06 * H, hx + 0.12 * H, hy + 0.11 * H);
  ctx.quadraticCurveTo(hx, hy + 0.13 * H, hx - 0.125 * H, hy + 0.09 * H);
  ctx.closePath();
}
// n: 1 = 정면(눈 트임이 가운데), 0 = 옆, -1 = 뒤(눈 트임 안 보임)
function drawHelm(ctx, H, W, c, n = 0) {
  const e0 = (n > 0 ? lerp(0.03, -0.09, n) : lerp(0.03, 0.17, -n * 1.25)) * H, e1 = lerp(0.18, 0.09, Math.max(0, n)) * H, nx = lerp(0.105, -0.013, Math.max(0, n)) * H;
  const hx = 0, hy = -0.04 * H;
  ctx.lineJoin = 'round';
  helmShell(ctx, hx, hy, H);
  ctx.fillStyle = W ? '#fff' : c.helm; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.strokeStyle = W ? '#fff' : c.helmBand; ctx.lineWidth = 0.028 * H; ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.moveTo(hx - 0.14 * H, hy - 0.035 * H); ctx.quadraticCurveTo(hx, hy - 0.055 * H, hx + 0.16 * H, hy - 0.03 * H); ctx.stroke();
  if (!W && e1 > e0) {
    ctx.beginPath(); ctx.rect(hx + e0, hy - 0.025 * H, e1 - e0, 0.05 * H);
    ctx.fillStyle = ctx.ghost ? EYE : c.skin; ctx.fill();   // 악령은 눈 트임이 빛남
    ctx.fillStyle = 'rgba(60,40,30,.45)'; if (!ctx.ghost) ctx.fillRect(hx + e0, hy - 0.025 * H, e1 - e0, 0.018 * H);
    ctx.lineJoin = 'miter'; ctx.lineWidth = OW * 0.4; ctx.strokeStyle = OUT; ctx.stroke(); ctx.lineJoin = 'round';
  }
  ctx.restore();
  helmShell(ctx, hx, hy, H);
  ctx.lineWidth = OW * 0.75; ctx.strokeStyle = OUT; ctx.lineCap = 'round'; ctx.stroke();
  if (n < -0.45) return;
  ctx.beginPath(); ctx.roundRect(hx + nx, hy - 0.045 * H, 0.026 * H, 0.095 * H, 0.012 * H);
  ctx.fillStyle = W ? '#fff' : c.helm; ctx.fill(); ctx.lineWidth = OW * 0.35; ctx.stroke();
}

// 철제 방패: 정면에서 30° 돌아간 모습 (원점 = 방패 중심)
const SL = [-0.21, -0.38, 0.39], SR = [0.21, -0.43, 0.43];
function shieldPath(ctx, H, k = 0) {   // k: 1이면 정면(양쪽 변 길이가 같음)
  const L = [SL[0] * H, lerp(SL[1], SR[1], k) * H, lerp(SL[2], SR[2], k) * H], R = [SR[0] * H, SR[1] * H, SR[2] * H], bow = 0.035 * H;
  ctx.beginPath();
  ctx.moveTo(L[0], L[1]);
  ctx.quadraticCurveTo((L[0] + R[0]) / 2, (L[1] + R[1]) / 2 - bow, R[0], R[1]);
  ctx.quadraticCurveTo(R[0] + 0.03 * H, (R[1] + R[2]) / 2, R[0], R[2]);
  ctx.quadraticCurveTo((L[0] + R[0]) / 2, (L[2] + R[2]) / 2 + bow, L[0], L[2]);
  ctx.quadraticCurveTo(L[0] + (0.02 - 0.05 * k) * H, (L[1] + L[2]) / 2, L[0], L[1]);
  ctx.closePath();
}
const RIVETS = [[-0.19, -0.33], [0.01, -0.38], [0.19, -0.38], [-0.19, 0.35], [0.01, 0.39], [0.19, 0.39], [-0.19, 0.01], [0.2, -0.01]];
// inner: 뒤에서 본 안쪽 면 (손잡이 띠만)
function drawShield(ctx, x, y, rot, H, W, c, k = 0, inner = false) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  ctx.lineJoin = 'round';
  // 두께 (뒤쪽 면)
  ctx.save(); ctx.translate((inner ? 0.03 : -0.04) * H * (1 - k), 0.005 * H); shieldPath(ctx, H, k);
  ctx.fillStyle = W ? '#fff' : c.steelDark; ctx.fill(); ctx.lineWidth = OW * 0.7; ctx.strokeStyle = OUT; ctx.stroke(); ctx.restore();
  shieldPath(ctx, H, k);
  ctx.fillStyle = W ? '#fff' : inner ? c.steelDark : c.steel; ctx.fill();
  if (inner) {
    ctx.lineWidth = OW * 0.7; ctx.strokeStyle = OUT; ctx.stroke();
    if (!W) { ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth = 0.045 * H; ctx.beginPath(); ctx.moveTo(-0.17 * H, 0.02 * H); ctx.lineTo(0.17 * H, 0.02 * H); ctx.moveTo(0, -0.36 * H); ctx.lineTo(0, 0.36 * H); ctx.stroke(); }
    ctx.restore(); return;
  }
  if (!W) {
    ctx.save(); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    ctx.beginPath(); ctx.moveTo(-0.14 * H, -0.5 * H); ctx.lineTo(-0.06 * H, -0.5 * H); ctx.lineTo(-0.12 * H, 0.5 * H); ctx.lineTo(-0.2 * H, 0.5 * H); ctx.fill();
    ctx.lineCap = 'butt'; ctx.strokeStyle = c.steelDark; ctx.lineWidth = 0.05 * H;
    ctx.beginPath(); ctx.moveTo(0.01 * H, -0.6 * H); ctx.lineTo(0.01 * H, 0.5 * H);
    ctx.moveTo(-0.3 * H, 0.0); ctx.lineTo(0.3 * H, -0.03 * H); ctx.stroke();
    shieldPath(ctx, H, k); ctx.lineWidth = 0.07 * H; ctx.stroke();
    ctx.restore();
  }
  shieldPath(ctx, H, k);
  ctx.lineWidth = OW * 0.7; ctx.strokeStyle = OUT; ctx.lineCap = 'round'; ctx.stroke();
  if (!W) {
    for (const [rx, ry] of RIVETS) {
      ctx.beginPath(); ctx.arc(rx * H, ry * H, 0.017 * H, 0, Math.PI * 2);
      ctx.fillStyle = c.steelEdge; ctx.fill(); ctx.lineWidth = 0.6; ctx.strokeStyle = OUT; ctx.stroke();
    }
  }
  // 가운데 돌기
  ctx.beginPath(); ctx.arc(0.01 * H, -0.01 * H, 0.07 * H, 0, Math.PI * 2);
  ctx.fillStyle = W ? '#fff' : c.steelEdge; ctx.fill(); ctx.lineWidth = OW * 0.5; ctx.strokeStyle = OUT; ctx.stroke();
  if (!W) { ctx.beginPath(); ctx.arc(0.01 * H, -0.01 * H, 0.03 * H, 0, Math.PI * 2); ctx.fillStyle = c.steel; ctx.fill(); }
  ctx.restore();
}

// 바닥에 버린 방패 (파티클 custom). 앞 아래 모서리를 축으로 넘어진 뒤 바닥에 누움
function drawDroppedShield(ctx, p, x, y) {
  const H = p.H, t = p.life;
  let a = Math.min(1, (t / 0.45) ** 2) * 1.45;
  if (t > 0.45 && t < 0.6) a -= Math.sin(((t - 0.45) / 0.15) * Math.PI) * 0.12;   // 쿵 하고 살짝 튐
  ctx.save(); ctx.translate(x, y); ctx.scale(p.facing, 1); ctx.rotate(a);
  drawShield(ctx, -0.2 * H, -0.43 * H, 0, H, false, p.colors);
  ctx.restore();
}
// 깨진 방패 조각
function drawShard(ctx, p, x, y, t) {
  const s = p.size, c = p.colors;
  ctx.globalAlpha = t > 0.75 ? (1 - t) / 0.25 : 1;
  ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot);
  ctx.beginPath(); ctx.moveTo(-s, -s * 0.5); ctx.lineTo(s * 0.7, -s * 0.8); ctx.lineTo(s, s * 0.4); ctx.lineTo(-s * 0.3, s * 0.7); ctx.closePath();
  ctx.fillStyle = c.steel; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = OUT; ctx.stroke();
  ctx.restore();
}
export { drawShield };
