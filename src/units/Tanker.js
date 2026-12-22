import { Unit } from './Unit.js';
import { charColors } from '../ai/Burn.js';
import { Spring } from '../anim/Spring.js';
import { solve2 } from '../anim/IK.js';
import { Gait } from '../anim/Gait.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, separation, isFoe, effR } from '../ai/Steering.js';
import * as FX from '../fx/effects.js';
import { initMorale, updateMorale } from '../ai/Morale.js';
import { forRanged } from '../ai/Guard.js';
import * as SFX from '../audio/Sfx.js';

const OUT = '#1a1a1a';
const OW = 3.2;
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 };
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
    const H = this.H, c = this.crouch;
    // 웅크리면 앞뒤로 벌린 버팀 자세 (가까운 발 뒤, 먼 발 앞)
    const sx = (l.near ? -1 : 1) * (0.015 + 0.07 * c) * H;
    return { x: this.x + this.vx * 0.14 + this.facing * sx, y: this.y + this.vy * 0.14 + (l.near ? 0.02 : -0.02) * H };
  }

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
    this.cooldown -= dt;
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
      if (T) this.target = T;
      if (!this.attacking) {
        if (T) this.facing = Math.sign(T.x - this.x) || this.facing;
        if (GP.engage) {   // 붙은 적: 평소처럼 웅크리고 밀치기 (고릴라는 버티기만)
          const dx = T.x - this.x, dy = T.y - this.y;
          this.alert = true;
          const inR = Math.hypot(dx, dy * 1.2) < d.range * H + (T.radius ? effR(this, T) : 0);
          if (T.type === 'ape') { /* 버팀 */ }
          else if (!inR) { const l = Math.hypot(dx, dy) || 1; dvx = (dx / l) * d.guardSpeed * this.variance.speed; dvy = (dy / l) * d.guardSpeed * this.variance.speed; }
          else if (this.cooldown <= 0 && this.crouch > 0.6) this.setState('windup');
        } else {
          const gx = GP.x - this.x, gy = GP.y - this.y, gl = Math.hypot(gx, gy);
          const near = T && Math.hypot(T.x - this.x, T.y - this.y) < d.alertR * H * 0.6;
          this.alert = gl < 0.4 * H ? !!T : near;   // 자리에 닿으면 웅크려 방패를 세움, 가는 동안은 일어서서 빨리
          if (gl > 0.25 * H) { const sp = (T ? (this.alert ? d.guardSpeed * 2 : d.guardRun) : d.speed) * this.variance.speed * Math.min(1, gl / (0.8 * H)); dvx = gx / gl * sp; dvy = gy / gl * sp; }
        }
      }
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
        } else if (this.cooldown <= 0 && this.crouch > 0.6) this.setState('windup');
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
        o.takeHit(d.damage * (this.shieldOn ? 1 + d.packAtk * this.packN() : d.nakedDamage) * rnd(0.85, 1.15), f, (o.y - this.y) * 0.02, d.knock);
        if (o.alive && o.type !== 'ape') o.stun?.(d.bashStun);
        o.freeze = Math.max(o.freeze, 4);
        hit = true;
      }
    }
    if (hit) {
      this.freeze = 3;
      w.camera.shake(2);
      SFX.bash(this.x + f * 0.45 * H);
      FX.impact(w.particles, this.x + f * 0.45 * H, this.y + 0.001, 0.45 * H, H / 40);
      FX.dust(w.particles, this.x + f * 0.4 * H, this.y, 3, 0.6);
    }
  }

  // 앞에서 오는 공격은 방패가 막음
  takeHit(dmg, dirx, diry, force, light = false) {
    if (!this.alive) return;
    if (this.shieldOn) { const k = 1 + this.def.packDef * this.packN(); dmg /= k; force /= Math.sqrt(k); }   // 뭉칠수록 단단
    const front = this.shieldOn && dirx * this.facing < -0.2 && this.state !== 'hit';
    if (front) {
      const d = this.def, H = this.H;
      dmg *= light ? d.blockBullet : d.blockMelee;
      force *= light ? 0.15 : d.blockKnock;
      this.sShieldRot.impulse(light ? -0.8 : -2.5);
      this.sShieldX.impulse(light ? -6 : -20);
      this.sCrouch.impulse(light ? 0.3 : 1.2);
      FX.impact(this.world.particles, this.x + this.facing * 0.36 * H, this.y + 0.002, rnd(0.3, 0.65) * H, H / 48);
      if (!light) { this.world.camera.shake(1.5); FX.dust(this.world.particles, this.x + this.facing * 0.3 * H, this.y, 2, 0.5); this.shieldHits++; }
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
    this.gait.update(dt, (l) => this.ideal(l), { enabled: false, liftH: 0 });
    this.computePose(dt);
  }

  // 로컬 좌표 (앞 = +x, 위 = -y, 원점 = 발밑)
  computePose(dt) {
    const H = this.H, f = this.facing, P = this.P, L = this.L, d = this.def;
    const dying = this.state === 'dying';
    const speed = Math.hypot(this.vx, this.vy);
    const moveK = dying ? 0 : clamp(speed / (d.speed * this.variance.speed), 0, 1);
    // 웅크림: 경계 중이거나 공격 동작 중
    const st = this.state, ts = this.stateTime;
    let cT = this.alert || this.attacking ? 1 : 0;
    if (st === 'windup') cT = 1.25;                     // 밀치기 전 더 웅크림
    if (st === 'strike') cT = 0.7;                      // 튀어나가며 살짝 일어섬
    if (dying) cT = 0.4;
    const c = (this.crouch = clamp(this.sCrouch.update(dt, cT), -0.2, 1.5));
    const bob = this.sBob.update(dt, 0);
    let lift = 0;
    for (const l of this.gait.limbs) lift = Math.max(lift, l.lift);
    // 몸통 앞으로 기울기: 걷기 + 웅크림, windup 땐 방패에 어깨를 댐
    let leanT = moveK * 0.05 + c * 0.2;
    if (st === 'windup') leanT += 0.08;
    if (!this.shieldOn && moveK > 0.5) leanT += 0.12;   // 맨몸으로 달릴 땐 더 숙임
    const lean = this.sLean.update(dt, leanT);
    let hipY = -0.42 * H + c * 0.1 * H + bob * 0.03 - lift * 0.08;
    if (dying) hipY += Math.min(1, ts / 0.15) * 0.06 * H;
    P.hip = { x: -0.03 * H, y: hipY };
    const sl = Math.sin(lean), cl = Math.cos(lean);
    const tl = 0.3 * H;
    P.lean = lean;
    P.neck = { x: P.hip.x + sl * tl, y: P.hip.y - cl * tl };
    P.S = { x: P.hip.x + sl * tl * 0.85, y: P.hip.y - cl * tl * 0.85 };
    const hy = this.sHead.update(dt, lean * 0.5);
    P.headA = hy + (dying ? 0.3 : 0);
    P.head = { x: P.neck.x + Math.sin(P.headA) * 0.14 * H, y: P.neck.y - Math.cos(P.headA) * 0.14 * H };

    // 방패: 평상시엔 살짝 들고, 웅크리면 밑을 땅에 붙이고 앞으로 세움. 밀치기 땐 앞으로 쾅
    const push = this.sShieldX.update(dt, st === 'windup' ? -0.05 * H : 0);
    const rot = this.sShieldRot.update(dt, st === 'windup' ? -0.06 : st === 'strike' ? 0.04 : 0);
    const cc = clamp(c, 0, 1.2);
    P.shield = {
      x: (0.2 + 0.04 * cc) * H + push,
      y: (-0.45 + 0.05 * cc) * H + bob * 0.02 - lift * 0.04 * (1 - cc),
      rot: clamp(rot, -0.5, 0.5),
    };
    // 양손이 방패 안쪽 손잡이를 잡음
    const sh = P.shield;
    let hN, hF;
    if (this.shieldOn || dying) {
      hN = { x: sh.x - 0.11 * H, y: sh.y - 0.02 * H };
      hF = { x: sh.x - 0.08 * H, y: sh.y - 0.12 * H };
    } else if (speed > 12) {
      // 맨몸으로 뜀: 팔을 앞뒤로 흔듦
      const sw = Math.sin(this.time * 10) * 0.12 * H;
      hN = { x: P.S.x + 0.04 * H + sw, y: P.S.y + 0.25 * H };
      hF = { x: P.S.x + 0.06 * H - sw, y: P.S.y + 0.24 * H };
    } else {
      // 멈춤: 두 팔로 얼굴을 가리고 웅크림
      hN = { x: P.head.x + 0.12 * H, y: P.head.y + 0.08 * H };
      hF = { x: P.head.x + 0.13 * H, y: P.head.y - 0.03 * H };
    }
    const SF = { x: P.S.x + 0.03 * H, y: P.S.y };
    const aN = solve2(P.S.x, P.S.y, hN.x, hN.y, L.a1, L.a2, 1, {});
    const aF = solve2(SF.x, SF.y, hF.x, hF.y, L.a1, L.a2, 1, {});
    P.armN = { s: P.S, e: { x: aN.jx, y: aN.jy }, h: { x: aN.ex, y: aN.ey } };
    P.armF = { s: SF, e: { x: aF.jx, y: aF.jy }, h: { x: aF.ex, y: aF.ey } };

    for (const key of ['N', 'F']) {
      const l = this.legs[key];
      const fx = (l.x - this.x) * f, fy = l.y - this.y - l.lift;
      const hip = { x: P.hip.x + (key === 'N' ? -0.02 : 0.03) * H, y: P.hip.y };
      const o = solve2(hip.x, hip.y, fx, fy, L.l1, L.l2, -1, {});
      P['leg' + key] = { h: hip, k: { x: o.jx, y: o.jy }, f: { x: o.ex, y: o.ey } };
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
    ctx.ellipse(this.x + ox + this.facing * (0.06 - lie * 0.4) * H, this.y + oy, (0.3 + lie * 0.25) * H, 0.08 * H, 0, 0, Math.PI * 2);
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
    ctx.scale(this.facing, 1);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    // 죽으면 방패는 몸과 따로 앞으로 쓰러짐 (방패 앞 아래 모서리 기준)
    const dyingShield = this.state === 'dying' && this.shieldOn;
    ctx.save();
    if (this.deathA) ctx.rotate(-this.deathA);

    const legW = 0.15 * H, armW = 0.095 * H;
    // 먼 다리 + 먼 팔
    limb(ctx, P.legF, legW * 0.93, col('pantsFar'));
    boot(ctx, P.legF, H, col('boot'));
    limb(ctx, { h: P.armF.s, k: P.armF.e, f: P.armF.h }, armW, col('uniFar'));

    // 가까운 다리 + 몸통 + 머리: 외곽선 먼저, 채우기 나중
    const sl = Math.sin(P.lean), cl = Math.cos(P.lean);
    const tb = { x: P.hip.x + sl * 0.04 * H, y: P.hip.y - cl * 0.04 * H };
    const tt = { x: P.neck.x - sl * 0.02 * H, y: P.neck.y + cl * 0.02 * H };
    for (const pass of [0, 1]) {
      const ow = pass ? 0 : OW;
      ctx.strokeStyle = pass ? col('pants') : OUT;
      seg(ctx, P.legN.h, P.legN.k, legW + ow); seg(ctx, P.legN.k, P.legN.f, legW + ow);
      ctx.strokeStyle = pass ? col('uni') : OUT;
      seg(ctx, tb, tt, 0.36 * H + ow);
      ctx.beginPath(); ctx.arc(P.head.x, P.head.y, 0.11 * H + ow / 2, 0, Math.PI * 2);
      ctx.fillStyle = pass ? col('skin') : OUT; ctx.fill();
    }
    boot(ctx, P.legN, H, col('boot'));
    // 방탄조끼 + 벨트 (몸통 기울기 따라)
    ctx.save();
    ctx.translate(P.hip.x, P.hip.y); ctx.rotate(P.lean);
    ctx.beginPath(); ctx.roundRect(-0.17 * H, -0.38 * H, 0.36 * H, 0.34 * H, 0.09 * H);
    ctx.fillStyle = col('vest'); ctx.fill(); ctx.lineWidth = OW * 0.8; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.strokeStyle = W ? '#fff' : c.belt; ctx.lineWidth = 0.05 * H; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(-0.17 * H, -0.02 * H); ctx.lineTo(0.18 * H, -0.02 * H); ctx.stroke();
    ctx.lineCap = 'round';
    ctx.restore();
    // 투구
    if (this.hasHelmet) {
      ctx.save(); ctx.translate(P.head.x, P.head.y); ctx.rotate(P.headA);
      drawHelm(ctx, H, W, c);
      ctx.restore();
    }
    // 가까운 팔 (대부분 방패에 가려짐)
    limb(ctx, { h: P.armN.s, k: P.armN.e, f: P.armN.h }, armW, col('uni'));
    if (this.shieldOn && !dyingShield) drawShield(ctx, P.shield.x, P.shield.y, P.shield.rot, H, W, c);
    ctx.restore();

    if (dyingShield) {
      // 방패 아래 앞쪽 모서리를 축으로 앞으로 넘어짐
      const sh = P.shield;
      const px = sh.x + 0.2 * H, py = sh.y + 0.43 * H;
      ctx.save(); ctx.translate(px, py); ctx.rotate(this.shieldFall);
      drawShield(ctx, sh.x - px, sh.y - py, 0, H, W, c);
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

// --- 도형 그리기 ---
function seg(ctx, a, b, w) {
  ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}
function limb(ctx, L, w, color) {
  ctx.strokeStyle = OUT;
  ctx.beginPath(); ctx.moveTo(L.h.x, L.h.y); ctx.lineTo(L.k.x, L.k.y); ctx.lineTo(L.f.x, L.f.y);
  ctx.lineWidth = w + OW; ctx.stroke();
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
}
function boot(ctx, L, H, color) {
  const x = L.f.x, y = L.f.y;
  ctx.beginPath();
  ctx.roundRect(x - 0.06 * H, y - 0.06 * H, 0.16 * H, 0.075 * H, 0.03 * H);
  ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = OW * 0.8; ctx.strokeStyle = OUT; ctx.stroke();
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
function drawHelm(ctx, H, W, c) {
  const hx = 0, hy = -0.04 * H;
  ctx.lineJoin = 'round';
  helmShell(ctx, hx, hy, H);
  ctx.fillStyle = W ? '#fff' : c.helm; ctx.fill();
  ctx.save(); ctx.clip();
  ctx.strokeStyle = W ? '#fff' : c.helmBand; ctx.lineWidth = 0.028 * H; ctx.lineCap = 'butt';
  ctx.beginPath(); ctx.moveTo(hx - 0.14 * H, hy - 0.035 * H); ctx.quadraticCurveTo(hx, hy - 0.055 * H, hx + 0.16 * H, hy - 0.03 * H); ctx.stroke();
  if (!W) {
    ctx.beginPath(); ctx.rect(hx + 0.03 * H, hy - 0.025 * H, 0.15 * H, 0.05 * H);
    ctx.fillStyle = c.skin; ctx.fill();
    ctx.fillStyle = 'rgba(60,40,30,.45)'; ctx.fillRect(hx + 0.03 * H, hy - 0.025 * H, 0.15 * H, 0.018 * H);
    ctx.lineJoin = 'miter'; ctx.lineWidth = OW * 0.4; ctx.strokeStyle = OUT; ctx.stroke(); ctx.lineJoin = 'round';
  }
  ctx.restore();
  helmShell(ctx, hx, hy, H);
  ctx.lineWidth = OW * 0.75; ctx.strokeStyle = OUT; ctx.lineCap = 'round'; ctx.stroke();
  ctx.beginPath(); ctx.roundRect(hx + 0.105 * H, hy - 0.045 * H, 0.026 * H, 0.095 * H, 0.012 * H);
  ctx.fillStyle = W ? '#fff' : c.helm; ctx.fill(); ctx.lineWidth = OW * 0.35; ctx.stroke();
}

// 철제 방패: 정면에서 30° 돌아간 모습 (원점 = 방패 중심)
const SL = [-0.21, -0.38, 0.39], SR = [0.21, -0.43, 0.43];
function shieldPath(ctx, H) {
  const L = [SL[0] * H, SL[1] * H, SL[2] * H], R = [SR[0] * H, SR[1] * H, SR[2] * H], bow = 0.035 * H;
  ctx.beginPath();
  ctx.moveTo(L[0], L[1]);
  ctx.quadraticCurveTo((L[0] + R[0]) / 2, (L[1] + R[1]) / 2 - bow, R[0], R[1]);
  ctx.quadraticCurveTo(R[0] + 0.03 * H, (R[1] + R[2]) / 2, R[0], R[2]);
  ctx.quadraticCurveTo((L[0] + R[0]) / 2, (L[2] + R[2]) / 2 + bow, L[0], L[2]);
  ctx.quadraticCurveTo(L[0] + 0.02 * H, (L[1] + L[2]) / 2, L[0], L[1]);
  ctx.closePath();
}
const RIVETS = [[-0.19, -0.33], [0.01, -0.38], [0.19, -0.38], [-0.19, 0.35], [0.01, 0.39], [0.19, 0.39], [-0.19, 0.01], [0.2, -0.01]];
function drawShield(ctx, x, y, rot, H, W, c) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  ctx.lineJoin = 'round';
  // 두께 (뒤쪽 면)
  ctx.save(); ctx.translate(-0.04 * H, 0.005 * H); shieldPath(ctx, H);
  ctx.fillStyle = W ? '#fff' : c.steelDark; ctx.fill(); ctx.lineWidth = OW * 0.7; ctx.strokeStyle = OUT; ctx.stroke(); ctx.restore();
  shieldPath(ctx, H);
  ctx.fillStyle = W ? '#fff' : c.steel; ctx.fill();
  if (!W) {
    ctx.save(); ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,.18)';
    ctx.beginPath(); ctx.moveTo(-0.14 * H, -0.5 * H); ctx.lineTo(-0.06 * H, -0.5 * H); ctx.lineTo(-0.12 * H, 0.5 * H); ctx.lineTo(-0.2 * H, 0.5 * H); ctx.fill();
    ctx.lineCap = 'butt'; ctx.strokeStyle = c.steelDark; ctx.lineWidth = 0.05 * H;
    ctx.beginPath(); ctx.moveTo(0.01 * H, -0.6 * H); ctx.lineTo(0.01 * H, 0.5 * H);
    ctx.moveTo(-0.3 * H, 0.0); ctx.lineTo(0.3 * H, -0.03 * H); ctx.stroke();
    shieldPath(ctx, H); ctx.lineWidth = 0.07 * H; ctx.stroke();
    ctx.restore();
  }
  shieldPath(ctx, H);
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
