import { Unit } from './Unit.js';
import { charColors } from '../ai/Burn.js';
import { Spring } from '../anim/Spring.js';
import { solve2 } from '../anim/IK.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, separation, isFoe } from '../ai/Steering.js';
import { skyWait } from '../ai/Sky.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';
import { View } from '../anim/View.js';
import { hull } from '../anim/Hull.js';
import { quadProj } from '../anim/Quad.js';
const SW = { x: 0, y: 0, run: false }; const FLOCK = [];

const OUT = '#1a1a1a';
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 };
const ease = (k) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(k, 0, 1));
const sharp = (a) => a.flatMap((p) => (p[2] ? [[p[0], p[1]], [p[0], p[1]]] : [[p[0], p[1]]]));

// 몸 도형. 단위 H(등 높이), 앞 = +x, 위 = -y, 원점 = 발밑
const V1 = {};
V1.BODY = [[-.62, -.74], [-.5, -.96], [-.15, -1.02], [.25, -.98], [.5, -.84], [.56, -.62], [.4, -.42], [0, -.34], [-.4, -.4], [-.6, -.54]];
V1.NECK_HEAD = [[.3, -.82], [.36, -1.1], [.4, -1.36], [.55, -1.5], [.74, -1.46], [.82, -1.3], [.78, -1.14], [.68, -1.02], [.66, -.84]];
V1.COMB = sharp([[.5, -1.46], [.5, -1.64], [.58, -1.55], [.64, -1.7, 1], [.7, -1.55], [.78, -1.62], [.76, -1.42]]);
V1.WATTLE = [[.74, -1.14], [.84, -1.1], [.84, -.96], [.76, -.98]];
V1.BEAK = [[.78, -1.35], [1.02, -1.26], [.8, -1.17]];
V1.TAIL = sharp([[-.5, -.84], [-.72, -1.1], [-.9, -1.26, 1], [-.86, -1.02], [-1.04, -1.08, 1], [-.84, -.78], [-.9, -.66, 1], [-.62, -.62]]);
// 시안 2: 통통한 둥근 몸, 목 없이 큰 머리, 큰 볏, 부채꼴 꼬리, 짧은 다리
const V2 = {
  BODY: [[-.7, -.62], [-.62, -.98], [-.3, -1.22], [.12, -1.26], [.5, -1.06], [.7, -.7], [.58, -.36], [.1, -.22], [-.4, -.26], [-.68, -.4]],
  NECK_HEAD: [[.18, -1.0], [.2, -1.3], [.34, -1.56], [.58, -1.7], [.84, -1.62], [.98, -1.4], [.96, -1.18], [.82, -1.0], [.6, -.92]],
  COMB: sharp([[.4, -1.64], [.4, -1.84], [.5, -1.78], [.56, -1.96, 1], [.66, -1.8], [.74, -1.94, 1], [.8, -1.76], [.74, -1.66]]),
  WATTLE: [[.88, -1.18], [.99, -1.14], [.97, -.98], [.88, -1.02]],
  BEAK: [[.94, -1.42], [1.14, -1.34], [.96, -1.26]],
  TAIL: sharp([[-.58, -.94], [-.78, -1.14], [-.84, -1.36, 1], [-.92, -1.14], [-1.06, -1.2, 1], [-.96, -.96], [-.74, -.8]]),
  EYE: [.72, -1.46], WING: [-.1, -.7], ER: 0.1, LEG: [.17, .18], LEGY: -.3,
};
V1.EYE = [.62, -1.34]; V1.WING = [-.12, -.78]; V1.ER = 0.065; V1.LEG = [.28, .3]; V1.LEGY = -.45;
const LOOKS = { 1: V1, 2: V2 };
const HP = [.5, -.95];                       // 머리 회전축 (목 아래)
const BETA = 0.55;
// 몸통 이미지 캐시: 닭이 CACHE_MIN마리 이상일 때만 사용. 그림 범위(×H): 뒤 BX0, 앞 BX1, 위 BY0, 아래 BY1
const SPRITES = new Map(), CACHE_MIN = 40, BX0 = 1.3, BX1 = 1.9, BY0 = 2.4, BY1 = 0.6;
const LEG = [{ root: [-.02, -.45], home: -.02, off: 0 }, { root: [.1, -.45], home: .1, off: 0.5 }];

// 닭: 아주 작고 약하고 빠름(체력 한 방, 약한 쪼기). 한 번 배치에 7마리, 접근해서 쪼기만 함. 죽으면 깃털만 흩날림.
export class Chicken extends Unit {
  constructor(world, x, y) {
    super(world, 'chicken', x, y);
    this.H = this.def.height * this.variance.scale;
    this.colorIdx = (world.chickSeq = (world.chickSeq || 0) + 1) % this.def.colors.length;
    this.phase = Math.random();
    this.runK = 0;
    this.cooldown = rnd(0.1, 0.5);
    this.deathK = 0; this.ghosted = false; this.landed = false;
    this.sBob = new Spring(this.def.spring.f, this.def.spring.z);
    this.sWing = new Spring(5, 0.3);
    this.pecked = false;
    this.popT = 0;                 // 배치 등장 연출 시간
    this.idleAct = null; this.idleWait = rnd(0.3, 1.5);   // 대기 동작(땅 쪼기·고개 갸웃)
    this.L = LOOKS[this.def.look || 1];
    this.P = {};
    this.view = new View(this.facing);
    this.fv = { c: 1, n: 0, f: 1 };   // 그릴 때 쓰는 방향: 왼쪽은 좌우로 뒤집어 그리므로 오른쪽 반만
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }
  get colors() { return charColors(this, this.def.colors[this.colorIdx % this.def.colors.length]); }

  // 보는 방향: 가는 쪽, 쫄 땐 목표, 쉴 땐 옆모습
  turn(dt) {
    const v = this.view, H = this.H, t = this.target && this.target.alive ? this.target : null, sp = Math.hypot(this.vx, this.vy);
    if (this.state === 'hit') v.to(dt, v.t, 14);
    else if (t && (this.attacking || (sp < 12 && Math.hypot(t.x - this.x, t.y - this.y) < 6 * H))) {
      const dx = t.x - this.x;
      v.look(dt, Math.abs(dx) < 0.1 * H ? 0.01 * v.f : dx, t.y - this.y, 14);
    } else if (sp > 12) v.look(dt, this.vx, this.vy, 14);
    else if (!t) v.side(dt, this.facing, 14);
    else v.to(dt, v.t, 14);
  }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt; this.popT += dt;
    this.tickIdle(dt);
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H, vs = this.variance.speed;
    if (!this.attacking) {
      this.retarget -= dt;
      if (this.retarget <= 0 || (this.target && !this.target.alive)) { this.retarget = 0.5; this.target = findTarget(this, this.world.units); }
    }
    this.cooldown -= dt;
    const t = this.target && this.target.alive ? this.target : null;
    let dvx = 0, dvy = 0, acc = d.accel;
    const st = this.state;
    if (st === 'windup' || st === 'recover') { acc = d.decel; if (t && Math.abs(t.x - this.x) > 0.2 * H) this.facing = Math.sign(t.x - this.x); }
    else if (st === 'strike') acc = d.decel;
    else if (st !== 'hit' && this.scatT > 0) {   // 독수리가 덮침: 푸드덕 흩어짐 (ai/Sky.js)
      this.scatT -= dt; dvx = Math.cos(this.scatA) * d.runSpeed * 1.35 * vs; dvy = Math.sin(this.scatA) * d.runSpeed * 1.1 * vs; acc = d.accel * 2;
      if (this.fly) { this.fly.t += dt; if (this.fly.t >= this.fly.dur) this.fly = null; }
      if (Math.abs(dvx) > 3) this.facing = Math.sign(dvx);
    } else if (st !== 'hit' && t && skyWait(this, t, SW)) {   // 하늘의 독수리: 모이 쪼며 어슬렁거리다가 내려앉으면 몰려감
      if (this.fly) { this.fly.t += dt; if (this.fly.t >= this.fly.dur) this.fly = null; }
      const k = (SW.run ? d.runSpeed : d.speed) * vs; dvx = SW.x * k; dvy = SW.y * k; if (Math.abs(dvx) > 3) this.facing = Math.sign(dvx);
    } else if (st !== 'hit' && t) {
      // 둘러싸기: 닭마다 목표 둘레의 자기 자리(각도)로 먼저 돌아 들어가고, 가까워지면 곧장 덤벼듦
      if (this.slotT !== t) { this.slotT = t; this.slotAng = Math.atan2((this.y - t.y) / 0.7, this.x - t.x) + rnd(-1, 1) * 3.1; /* 온 방향 기준 좌우로 넓게 */ this.engaged = false; }
      const R = 3.2 * H, rdx = t.x - this.x, rdy = t.y - this.y, rd = Math.hypot(rdx, rdy * 1.4);
      if (rd < 1.4 * H + t.radius && this.engaged !== false) this.engaged = true;
      let gx = t.x, gy = t.y;
      if (!this.engaged) {
        // 고리 위를 자기 자리 쪽으로 돌아가며 접근 (목표 바로 옆을 가로지르지 않음)
        const cur = Math.atan2((this.y - t.y) / 0.7, this.x - t.x);
        const diff = Math.atan2(Math.sin(this.slotAng - cur), Math.cos(this.slotAng - cur));
        if (Math.abs(diff) < 0.4 && rd < R * 1.3) this.engaged = true;
        const ga = cur + clamp(diff, -0.8, 0.8);
        gx = t.x + Math.cos(ga) * R; gy = t.y + Math.sin(ga) * R * 0.7;
      }
      const tdx = gx - this.x, tdy = gy - this.y, td = this.engaged ? rd : Math.max(rd, 2.6 * H), l = Math.hypot(tdx, tdy) || 1;
      const reach = d.range * H + this.radius + t.radius;
      if (td > reach) {
        // 불규칙한 뛰기: 0.2~0.6초마다 방향 틀기·속도 변화·가끔 멈칫 (가까울수록 덜 흔들림)
        const w = this.wob || (this.wob = { t: 0, ang: 0, k: 1 });
        w.t -= dt;
        if (w.t <= 0) {
          w.t = rnd(0.2, 0.6);
          w.ang = rnd(-1, 1) * 0.9;
          w.k = Math.random() < 0.15 ? 0.1 : rnd(0.55, 1.25);
        }
        // 가끔 푸드덕 날아오름 (0.5~0.9초, 빨라짐)
        if (this.fly) { this.fly.t += dt; if (this.fly.t >= this.fly.dur) this.fly = null; }
        else if (td > 2.5 * H && Math.random() < dt * 0.35) this.fly = { t: 0, dur: rnd(0.5, 0.9) };
        const near = clamp((td - reach) / (2.5 * H), 0.25, 1);
        const a = Math.atan2(tdy, tdx) + w.ang * near, sp = (td > 2 * H ? d.runSpeed : d.speed) * (1 + (w.k - 1) * near) * (this.fly ? 1.35 : 1);
        dvx = Math.cos(a) * sp * vs; dvy = Math.sin(a) * sp * vs;
        if (Math.abs(dvx) > 3) this.facing = Math.sign(dvx);
      } else {
        if (Math.abs(tdx) > 0.2 * H) this.facing = Math.sign(tdx);
        if (this.cooldown <= 0 && !t.airborne) { this.setState('windup'); this.pecked = false; }
      }
    }
    if (st !== 'strike' && st !== 'windup') {
      separation(this, this.world.grid, sep);
      dvx += sep.x * d.speed * 1.2; dvy += sep.y * d.speed * 1.2;
    }
    if (st === 'hit') { dvx = 0; dvy = 0; }
    if (!this.attacking && st !== 'hit') this.setState2(Math.hypot(this.vx, this.vy) > 5 ? 'move' : 'idle');
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey), step = acc * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);

    const s2 = this.state, ts = this.stateTime;
    if (s2 === 'windup' && ts >= d.windup) this.setState('strike');
    else if (s2 === 'strike') {
      if (!this.pecked && ts >= d.strike * 0.5) {
        this.pecked = true;
        const tg = this.target && this.target.alive ? this.target : null;
        if (tg && Math.hypot(tg.x - this.x, (tg.y - this.y) * 1.4) < d.range * H + this.radius + tg.radius + 0.15 * H) this.peck(tg);
      }
      if (ts >= d.strike) this.setState('recover');
    } else if (s2 === 'recover' && ts >= d.recover) { this.cooldown = d.cooldown * this.variance.cooldown; this.setState('idle'); }
    else if (s2 === 'hit' && ts >= Math.max(0.2, this.stunDur || 0)) { this.stunDur = 0; this.setState('idle'); }

    const speed = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    this.runK = lerp(this.runK, clamp((speed - d.speed) / (d.runSpeed - d.speed), 0, 1), Math.min(1, dt * 8));
    this.phase = (this.phase + (speed * BETA) / (2 * this.stepA()) * dt) % 1;
    this.turn(dt);
    this.computePose(dt);
  }
  // 배치 중(전투 전)에도 호출됨: 등장 연출 + 대기 동작만 진행
  idleTick(dt) {
    this.time += dt; this.popT += dt; this.stateTime += dt;
    this.tickIdle(dt); this.view.side(dt, this.facing, 14);
    this.computePose(dt);
  }
  tickIdle(dt) {
    const quiet = this.state === 'idle' && Math.hypot(this.vx, this.vy) < 8;
    if (!quiet) { this.idleAct = null; this.idleWait = Math.max(this.idleWait, rnd(0.2, 0.6)); return; }
    if (this.idleAct) { this.idleAct.t += dt; if (this.idleAct.t >= this.idleAct.dur) { this.idleAct = null; this.idleWait = rnd(0.4, 1.8); } return; }
    this.idleWait -= dt;
    if (this.idleWait <= 0) {
      const r = Math.random();
      this.idleAct = r < 0.55 ? { kind: 'peck', t: 0, dur: rnd(0.35, 0.55), n: Math.random() < 0.4 ? 2 : 1 }
        : r < 0.9 ? { kind: 'look', t: 0, dur: rnd(0.5, 0.9) }
        : { kind: 'turn', t: 0, dur: 0.2, done: false };
    }
  }
  onDive(e) {
    for (const o of this.world.near(this.x, this.y, 70, FLOCK)) {
      if (o.type !== 'chicken' || !o.alive || o.airborne || isFoe(this, o) || o.state === 'hit' || o.scatT > 0) continue;
      const a = o === this ? e.hdg + rnd(-0.7, 0.7) : Math.atan2(o.y - this.y, o.x - this.x) + rnd(-0.5, 0.5);
      o.scatA = a; o.scatT = rnd(0.45, 0.8); o.fly = { t: 0, dur: rnd(0.4, 0.7) }; o.engaged = false; if (o.attacking) o.setState('move');
    }
    FX.feathers(this.world.particles, this.x, this.y, 0.7 * this.H, 3, this.colors.body);
  }
  setState2(s) { if (this.state !== s) this.setState(s); }
  stepA() { return (0.16 + 0.14 * this.runK) * this.H; }

  peck(t) {
    const d = this.def, dx = t.x - this.x, dy = t.y - this.y, l = Math.hypot(dx, dy) || 1;
    const f0 = t.flash, now = performance.now();
    t.takeHit(d.damage * rnd(0.85, 1.15), dx / l, dy / l, d.knock, true);   // light: 쪼기로는 경직(스턴락) 안 걸림
    // 쪼기도 흰 깜빡임. 단 떼로 쪼면 계속 하얗게 보이므로 대상당 0.15초에 한 번만
    if (t.alive) { if (now - (t.peckFlashAt || 0) < 150) t.flash = f0; else t.peckFlashAt = now; }
    SFX.peck(this.x, !t.blocked);
  }

  takeHit(dmg, dirx, diry, force, light = false) {
    if (!this.alive) return;
    FX.feathers(this.world.particles, this.x, this.y, 0.7 * this.H, 3, this.colors.body);
    super.takeHit(dmg, dirx, diry, force, light);
  }
  onHit(dx, dy, k) { this.sBob.impulse(-k * 0.02); if (this.state !== 'dying') this.setState('hit'); }
  onLightHit() { this.sBob.impulse(-6); }
  onDie(dx, k) {
    this.flash = 2; this.target = null; this.vx += dx * k * 0.3;
    FX.feathers(this.world.particles, this.x, this.y, 0.7 * this.H, 9, this.colors.body, this.colors.wing);
  }
  updateDying(dt) {
    const t = this.stateTime;
    this.vx *= Math.exp(-5 * dt); this.vy *= Math.exp(-5 * dt);
    this.integrate(dt);
    this.deathK = clamp((t - 0.02) / 0.25, 0, 1) ** 2;
    if (this.deathK >= 1 && !this.landed) { this.landed = true; SFX.bodyFall(this.x); }
    if (!this.ghosted && t > 0.5) { this.ghosted = true; FX.ghost(this.world.particles, this.x, this.y, 0.5 * this.H, null, this.variance.scale * 0.5); }
    if (t > 1.6) this.alpha = Math.max(0, 1 - (t - 1.6) / 0.6);
    if (t > 2.3) this.remove = true;
    this.view.side(dt, this.facing, 20);
    this.computePose(dt);
  }

  foot(i) {
    const H = this.H, L = LEG[i], speed = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    const amp = clamp(speed / 25, 0, 1), A = this.stepA() * amp;
    const ph = (this.phase - L.off + 1) % 1;
    let x, lift = 0;
    if (ph < BETA) x = lerp(A, -A, ph / BETA);
    else { const k = (ph - BETA) / (1 - BETA); x = lerp(-A, A, ease(k)); lift = Math.sin(Math.PI * k) * (0.14 + 0.1 * this.runK) * H * amp; }
    return [x + L.home * H, (i ? -0.02 : 0.02) * H - lift - (this.flyLift || 0) * 0.75];
  }

  computePose(dt) {
    const H = this.H, P = this.P, d = this.def, st = this.state, ts = this.stateTime;
    let hx = 0, hy = 0, pitch = 0, crouch = 0, rigid = 0;
    if (st === 'windup') { const k = ease(ts / d.windup); hx = -0.18 * k; hy = -0.06 * k; pitch = -0.05 * k; }
    else if (st === 'strike') { const k = clamp(ts / d.strike, 0, 1), s = Math.sin(Math.PI * Math.min(1, k * 1.2)); hx = lerp(-0.18, 0.5, ease(k * 2)) * (1 - 0.5 * ease(k * 2 - 1)); hy = 0.38 * s; pitch = 0.12 * s; }
    else if (st === 'recover') { const k = ease(ts / d.recover); hx = 0.2 * (1 - k); hy = 0.1 * (1 - k); }
    else if (st === 'move' || st === 'idle') {
      // 걸을 때 머리를 앞뒤로 까딱
      const sp = clamp(Math.hypot(this.vx, this.vy) / 25, 0, 1);
      hx = Math.sin(this.phase * Math.PI * 2 * 2) * 0.07 * sp + 0.06 * this.runK;
      pitch = 0.1 * this.runK;
      const ia = this.idleAct;
      if (ia) {
        const k = clamp(ia.t / ia.dur, 0, 1);
        if (ia.kind === 'peck') {
          // 땅 쪼기: 고개를 앞아래로 콕 (n번)
          const q = Math.sin(Math.PI * ((k * ia.n) % 1)) ** 2;
          hx += 0.3 * q; hy += 0.55 * q; pitch += 0.3 * q; rigid = q;   // 머리 통째로 내림 (찌그러지지 않게)
        } else if (ia.kind === 'look') {
          // 고개 갸웃: 뒤로 멈칫 → 앞으로 멈칫 (닭 특유의 끊어지는 머리 움직임)
          hx += k < 0.45 ? -0.08 : k < 0.8 ? 0.07 : 0; hy += k < 0.45 ? -0.04 : 0;
        } else if (ia.kind === 'turn' && !ia.done && this.team == null) { ia.done = true; this.facing *= -1; }
      }
    }
    else if (st === 'hit' && this.stunDur > 0.3) { hx = 0.08 + 0.07 * Math.sin(this.time * 8); hy = 0.2 + 0.05 * Math.cos(this.time * 8); pitch = 0.08; rigid = 1; }   // 기절: 고개를 떨구고 빙글
    else if (st === 'hit') { hx = -0.14; hy = 0.04; pitch = -0.12; }
    P.hx = hx; P.hy = hy; P.rigid = rigid;
    P.pitch = pitch;
    const bob = this.sBob.update(dt, 0);
    const running = this.runK > 0.2 ? Math.abs(Math.sin(this.phase * Math.PI * 2)) * 0.05 : 0;
    const fk = this.fly ? Math.sin(Math.PI * clamp(this.fly.t / this.fly.dur, 0, 1)) : 0;
    this.flyLift = fk * 0.85 * H;
    P.wing = this.sWing.update(dt, this.runK * 0.5 + (st === 'strike' ? 0.2 : 0) + (st === 'hit' ? 0.5 : 0)) + (this.fly ? 0.9 + 0.7 * Math.sin(this.time * 38) : 0);
    P.dy = clamp(bob * 0.4, -0.1 * H, 0.1 * H) + crouch * H - running * H + this.deathK * 0.1 * H
      + (st === 'idle' ? Math.sin(this.time * 3) * 0.008 * H : 0) - this.flyLift;
    const c = Math.cos(P.pitch), s = Math.sin(P.pitch), py = -0.6 * H;
    P.tb = (x, y) => { const X = x * H, Y = y * H - py; return [X * c - Y * s, X * s + Y * c + py + P.dy]; };
    P.th = (x, y) => { const w = Math.max(clamp((-y - 0.9) / 0.35, 0, 1), P.rigid); return P.tb(x + P.hx * w, y + P.hy * w); };   // 머리: 위쪽일수록 많이 이동 (목이 늘어남)
    P.legs = [];
    for (let i = 0; i < 2; i++) {
      const [rx, ry] = P.tb(LEG[i].root[0], this.L.LEGY);
      let [fx, fy] = this.foot(i);
      if (this.deathK) { fx = lerp(fx, (i ? 0.3 : -0.12) * H, this.deathK); fy = lerp(fy, 0.02 * H, this.deathK); }   // 뒤집힌 채 다리 뻣뻣
      const o = solve2(rx, ry, fx, fy, this.L.LEG[0] * H, this.L.LEG[1] * H, -1, {});
      P.legs[i] = [[rx, ry], [o.jx, o.jy], [o.ex, o.ey]];
    }
  }

  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a);
    this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }
  drawShadow(ctx, a) {
    const { ox, oy } = this.interp(a);
    const up = clamp((this.flyLift || 0) / this.H, 0, 1), sk = (1 - 0.45 * up) * this.popScale();   // 날아오르면 그림자가 작고 옅어짐
    ctx.globalAlpha = 0.12 * (1 - 0.5 * up) * this.alpha; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(this.x + ox, this.y + oy, (0.6 - 0.12 * Math.abs(this.view.n)) * this.H * sk, (0.08 + 0.12 * Math.abs(this.view.n)) * this.H * sk, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  // 배치 등장: 0에서 튀어나와 살짝 넘쳤다가 제자리 (0.28초)
  popScale() {
    const k = clamp(this.popT / 0.28, 0, 1);
    if (k >= 1) return 1;
    const c1 = 2.2, c3 = c1 + 1, x = k - 1;
    return 1 + c3 * Math.pow(x, 3) + c1 * x ** 2;
  }
  draw(ctx, a) {
    const { ox, oy } = this.interp(a);
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy);
    const ps = this.popScale(), sq = this.popT < 0.28 ? 1 + 0.12 * Math.sin(Math.PI * clamp(this.popT / 0.28, 0, 1)) : 1;
    ctx.scale(ps * sq, ps / sq);
    // 닭이 많을 땐 몸통(외곽선 포함)을 미리 그린 이미지로 찍음 — 선 그리기가 렉의 대부분이라서. 다리·날개는 그대로 움직임
    // 왼쪽은 뒤집어 그림. 닭이 많으면 방향을 다섯 단계로 끊어 이미지 수를 줄임
    const v = this.fv, many = !ctx.ghost && (this.world.chickN || 0) >= CACHE_MIN && !this.deathK && !(this.char > 0.02);
    let e = Math.asin(clamp(this.view.n, -1, 1));
    if (many) e = clamp(Math.round(e / 0.72), -2, 2) * 0.72;
    v.c = Math.cos(e); v.n = Math.sin(e);
    let img = null;
    if (many) {
      const tf = ctx.getTransform(), sf = Math.max(0.5, Math.ceil(Math.hypot(tf.a, tf.b) * 2) / 2);
      img = this.bodySprite(sf);
    }
    this.figure(ctx, img);
    ctx.restore();
  }
  bodySprite(sf) {
    const P = this.P, H = this.H, q = (v, n) => Math.round(v * n);
    // 아주 많을 땐 자세를 듬성듬성 끊어 비슷한 자세끼리 같은 이미지를 씀 (촘촘하면 프레임마다 수십 장을 새로 그리게 됨)
    const crowd = this.world.manyChick, pn = crowd ? 8 : 20;
    const key = `${this.def.look}|${this.colorIdx}|${this.flash > 0}|${crowd ? 'c' : q(H, 1)}|${q(this.fv.n, 10)}|${sf}|${q(P.hx, pn)}|${q(P.hy, pn)}|${q(P.pitch, crowd ? 6 : 20)}|${q(P.rigid || 0, 4)}|${this.state === 'strike'}|${this.state === 'hit' && this.stunDur > 0.3}`;
    let cv = SPRITES.get(key);
    if (cv) return cv;
    if (SPRITES.size >= 900) { let n = 0; for (const k of SPRITES.keys()) { SPRITES.delete(k); if (++n >= 150) break; } }
    cv = document.createElement('canvas');
    const w = (BX0 + BX1) * H, h = (BY0 + BY1) * H;
    cv.width = Math.ceil(w * sf); cv.height = Math.ceil(h * sf);
    const g = cv.getContext('2d');
    g.setTransform(cv.width / w, 0, 0, cv.height / h, BX0 * H * cv.width / w, BY0 * H * cv.height / h);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const dy = P.dy; P.dy = 0;   // 위아래 흔들림은 찍을 때 위치로 적용
    this.drawBody(g);
    P.dy = dy;
    SPRITES.set(key, cv);
    return cv;
  }
  proj() {
    const P = this.P;
    return quadProj(this.fv, this.H, P.tb, P.th, HP, { depth: 0.75, headDepth: 0.45, headBack: 0.5, squash: 0 });
  }
  // 닭 그림 본체 (원점 = 발밑). img가 있으면 몸통은 캐시 이미지로
  figure(ctx, img) {
    const P = this.P, H = this.H, c = this.colors, W = this.flash > 0, L = this.L, v = this.fv, { flat, body: B, lat } = this.proj();
    ctx.scale(this.view.f, 1);
    if (this.deathK) {          // 죽으면 뒤로 발라당: 등을 대고 누워 다리가 하늘로
      const k = this.deathK; ctx.translate(0, -0.62 * H + 0.12 * H * k); ctx.rotate(-k * 2.5); ctx.translate(0, 0.62 * H);
    }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const front = v.n > 0.5, back = v.n < -0.5, crowd = img && this.world.manyChick;   // 아주 많을 땐 다리·날개를 가볍게
    // 다리 (가는 주황 선 + 발가락) — 다리+발가락을 한 경로로. sd: 이쪽(1)·저쪽(-1)
    const leg = (js, color, sd) => {
      const s = 0.17 * lat * sd * H, J = js.map(([x, y]) => flat(x - 0.04 * sd * lat * H, y, s)), [ex, ey] = J[2];
      ctx.beginPath(); ctx.moveTo(J[0][0], J[0][1]); ctx.lineTo(J[1][0], J[1][1]); ctx.lineTo(ex, ey);
      const toe = (x, z) => { const q = flat(x * H, 0, z * H); ctx.moveTo(ex, ey); ctx.lineTo(ex + q[0], ey + q[1]); };
      toe(.14, 0); toe(.1, .07); toe(-.07, .035); if (lat > 0.5) toe(.1, -.07);
      ctx.strokeStyle = OUT; ctx.lineWidth = 4.2; ctx.stroke();
      ctx.strokeStyle = W ? '#fff' : color; ctx.lineWidth = 2.2; ctx.stroke();
    };
    const wing = (tx, ty, ang, fill, sx = 1) => {
      if (crowd) {
        const im = stamp(ctx, 'wing' + fill, 10, 10, (g) => { wingPath(g, 19); g.fillStyle = fill; g.fill(); g.lineWidth = 1.4; g.strokeStyle = OUT; g.stroke(); }), r = 10 * H / 19;
        const w = ang * Math.sign(sx);
        ctx.translate(tx, ty); ctx.rotate(w); ctx.scale(sx, 1); ctx.drawImage(im, -r, -r, 2 * r, 2 * r);
        ctx.scale(1 / sx, 1); ctx.rotate(-w); ctx.translate(-tx, -ty);   // save/restore보다 가벼움
        return;
      }
      ctx.save(); ctx.translate(tx, ty); ctx.rotate(ang * Math.sign(sx)); ctx.scale(sx, 1);
      wingPath(ctx, H);
      ctx.restore();
      ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = OUT; ctx.stroke();
    };
    const sx = Math.max(0.5, v.c), nearWing = () => { if (W) return; const q = B(L.WING[0], L.WING[1], 0.5 * lat); wing(q[0], q[1], -P.wing * 0.6 - (front ? 0.5 : back ? -0.3 : 0) * lat, c.wing, sx); };
    const farWing = () => { if (W) return; const q = B(L.WING[0], L.WING[1], -0.5 * lat); wing(q[0], q[1], -P.wing * 0.6 - (front ? 0.5 : -0.3) * lat, c.wing, -sx); };
    const legN = () => leg(P.legs[0], c.leg, 1), legF = () => leg(P.legs[1], lat > 0.5 ? c.leg : c.legFar, -1);
    if (crowd) {   // 두 다리를 한 경로로, 발가락은 하나만
      ctx.beginPath();
      for (let i = 0; i < 2; i++) {
        const sd = i ? -1 : 1, s = 0.17 * lat * sd * H, o = 0.04 * sd * lat * H, js = P.legs[i];
        const k = flat(js[1][0] - o, js[1][1], s), e = flat(js[2][0] - o, js[2][1], s), h0 = flat(js[0][0] - o, js[0][1], s), q = flat(.14 * H, 0, 0);
        ctx.moveTo(h0[0], h0[1]); ctx.lineTo(k[0], k[1]); ctx.lineTo(e[0], e[1]); ctx.lineTo(e[0] + q[0], e[1] + q[1]);
      }
      ctx.strokeStyle = OUT; ctx.lineWidth = 4.2; ctx.stroke(); ctx.strokeStyle = W ? '#fff' : c.leg; ctx.lineWidth = 2.2; ctx.stroke();
    } else { legF(); if (front || back) legN(); }
    if (this.fly && !W && !front && !back) {
      // 날 때 반대쪽 날개: 등 위로 솟아 엇박자로 퍼덕임
      const q = B(L.WING[0] + 0.2, L.WING[1] - 0.5, -0.2 * lat);
      wing(q[0], q[1], 0.7 + 0.8 * (0.5 + 0.5 * Math.sin(this.time * 38 + Math.PI)), c.far);
    }
    if (front) farWing();      // 앞모습: 저쪽 날개는 몸 뒤로 끝만 보임
    if (img) {
      const w = (BX0 + BX1) * H, h = (BY0 + BY1) * H;
      ctx.drawImage(img, -BX0 * H, -BY0 * H + P.dy, w, h);
    } else this.drawBody(ctx);
    // 날개: 몸통 위 둥근 깃 (달릴 때 살짝 들림). 뒷모습에선 양옆에
    if (v.n < -0.85) farWing();
    nearWing();
    if (!front && !back && !crowd) legN();
  }
  // 몸통·머리·볏·부리·눈 (외곽선 포함)
  drawBody(ctx) {
    const H = this.H, c = this.colors, W = this.flash > 0, L = this.L, v = this.fv, n = v.n;
    const { body: B, head: D, ring, lat } = this.proj();
    const col = (k) => (W ? '#fff' : c[k]), front = n > 0.5, back = n < -0.5, big = L === V2;
    // 납작한 부위(꼬리·볏·턱볏)는 앞·뒤에서 봐도 폭이 남게
    const fan = (f, src, cx, m, s = 0) => src.map(([x, y]) => { const q = f(cx + (x - cx) * (1 - lat * 0.5), y, s), k = Math.max(0, m - v.c); return [q[0] + (x - cx) * H * k, q[1]]; });
    const bodyP = [{ t: L.BODY.map(([x, y]) => B(x * (1 - 0.4 * lat), y)), color: col('body') }], headP = [{ t: L.NECK_HEAD.map(([x, y]) => D(x, y)), color: col('body') }];
    if (lat > 0.1) {
      bodyP.push({ t: ring(B, big ? [[-.02, -.72, .58, .42], [.3, -.7, .46, .34], [-.4, -.72, .46, .32]] : [[0, -.68, .42, .3], [.3, -.68, .36, .24], [-.35, -.7, .34, .22]]), color: col('body') });
      headP.push({ t: ring(D, big ? [[.6, -1.32, .34, .3], [.5, -1.02, .38, .12]] : [[.6, -1.28, .2, .18], [.5, -1.0, .2, .12]]), color: col('body') });
    }
    const red = W ? '#fff' : c.comb, tail = { t: fan(B, L.TAIL.map(([x, y]) => [x + 0.2 * lat, y]), -.82 + 0.2 * lat, 0.75), color: col('far') }, comb = { t: fan(D, L.COMB, .6, 0.6), color: red }, wat = { t: fan(D, L.WATTLE, .92, 0.7), color: red };
    if (back) { this.drawBeak(ctx, D, lat); drawMerged(ctx, [wat, ...headP, comb], 2.4); if (n > -0.9) this.drawEyes(ctx, D, lat); drawMerged(ctx, bodyP, 2.4); drawMerged(ctx, [tail], 2.4); return; }
    if (front) { drawMerged(ctx, [tail, ...bodyP], 2.4); drawMerged(ctx, [comb, ...headP], 2.4); drawMerged(ctx, [wat], 2); } else drawMerged(ctx, [tail, ...bodyP, ...headP, comb, wat], 2.4);
    this.drawBeak(ctx, D, lat); this.drawEyes(ctx, D, lat);
  }
  // 부리 (입 벌림: 쪼는 순간)
  drawBeak(ctx, D, lat) {
    const H = this.H, W = this.flash > 0, open = this.state === 'strike' ? 0.03 : 0, b = this.L.BEAK, my = (b[0][1] + b[2][1]) / 2;
    let q = b.map(([x, y], i) => D(x, y + (i === 2 ? open : 0)));
    if (lat > 0.2) q = hull([...q, D(b[0][0], my, 0.1 * lat), D(b[0][0], my, -0.1 * lat)]);
    ctx.beginPath(); ctx.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length; i++) ctx.lineTo(q[i][0], q[i][1]); ctx.closePath();
    ctx.fillStyle = W ? '#fff' : this.colors.beak; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = OUT; ctx.stroke();
  }
  // 눈: 흰자 + 앞쪽으로 쏠린 검은 눈동자. 기절은 빙글빙글, 죽으면 X
  drawEyes(ctx, D, lat) {
    const H = this.H, L = this.L, W = this.flash > 0, r = L.ER * H, stun = this.state === 'hit' && this.stunDur > 0.3, n = this.fv.n;
    for (const sd of n > 0.6 ? [-1, 1] : [1]) {
      const [ex, ey] = D(L.EYE[0], L.EYE[1], 0.21 * lat * sd);
      ctx.strokeStyle = OUT;
      if (this.deathK > 0.3) {
        const k = r * 0.8; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(ex - k, ey - k); ctx.lineTo(ex + k, ey + k); ctx.moveTo(ex + k, ey - k); ctx.lineTo(ex - k, ey + k); ctx.stroke(); continue;
      }
      ctx.fillStyle = W ? '#fff' : '#f7f3ea'; ctx.beginPath(); ctx.ellipse(ex, ey, r, r * 0.92, 0, 0, Math.PI * 2); ctx.fill();
      ctx.lineWidth = 1.1; ctx.stroke();
      if (stun) { ctx.beginPath(); ctx.arc(ex, ey, r * 0.45, 0.4, 4.8); ctx.stroke(); continue; }
      ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(ex + 0.02 * H * sd * (1 - 0.3 * lat), ey + 0.012 * H * Math.max(0, n), r * 0.52, r * 0.62, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
  drawDebug(ctx) { ctx.fillStyle = '#333'; ctx.font = '9px system-ui'; ctx.fillText(`${Math.ceil(this.hp)}`, this.x - 6, this.y + 10); }
}

// 닭이 아주 많을 때(CHICK_MANY마리 이상): 모양이 같은 그림자·링·날개를 한 번만 그려 두고 이미지로 찍음. 선 그리기보다 훨씬 가벼움
export const CHICK_MANY = 70;
const STAMPS = new Map();
// (0,0)을 가운데로 가로 ±w, 세로 ±h 범위를 fn으로 그린 이미지. 지금 화면 배율에 맞춰 선명하게
function stamp(ctx, key, w, h, fn) {
  const m = ctx.getTransform(), sf = Math.max(1, Math.ceil(Math.hypot(m.a, m.b) * 2) / 2), k = key + '|' + sf;
  let cv = STAMPS.get(k);
  if (!cv) {
    if (STAMPS.size > 60) STAMPS.clear();
    cv = document.createElement('canvas'); cv.width = Math.ceil(2 * w * sf); cv.height = Math.ceil(2 * h * sf);
    const g = cv.getContext('2d'); g.setTransform(cv.width / (2 * w), 0, 0, cv.height / (2 * h), cv.width / 2, cv.height / 2);
    g.lineCap = 'round'; g.lineJoin = 'round'; fn(g);
    STAMPS.set(k, cv);
  }
  return cv;
}
export function drawChickShadows(ctx, units, a) {
  const im = stamp(ctx, 'shadow', 11, 11, (g) => { g.fillStyle = '#000'; g.beginPath(); g.arc(0, 0, 10, 0, Math.PI * 2); g.fill(); });
  ctx.globalAlpha = 0.12;
  for (const u of units) {
    if (u.type !== 'chicken' || u.wraith) continue;
    if (u.flyLift || u.alpha < 1 || u.popT < 0.28) { u.drawShadow(ctx, a); ctx.globalAlpha = 0.12; continue; }   // 나는·사라지는·막 놓은 닭은 따로
    const { ox, oy } = u.interp(a), n = Math.abs(u.view.n), w = (0.6 - 0.12 * n) * u.H * 1.1, h = (0.08 + 0.12 * n) * u.H * 1.1;
    ctx.drawImage(im, u.x + ox - w, u.y + oy - h, 2 * w, 2 * h);
  }
  ctx.globalAlpha = 1;
}
const RING_R = 12;   // World.drawTeamRing의 최소 반경 (닭은 늘 이 크기)
export function drawChickRings(ctx, units, a, teams) {
  const im = teams.map((t, i) => stamp(ctx, 'ring' + i, RING_R + 2, RING_R * 0.32 + 2, (g) => {
    g.beginPath(); g.ellipse(0, 0, RING_R, RING_R * 0.32, 0, 0, Math.PI * 2);
    g.globalAlpha = 0.14; g.fillStyle = t.color; g.fill(); g.globalAlpha = 0.85; g.strokeStyle = t.color; g.lineWidth = 2; g.stroke();
  }));
  const w = RING_R + 2, h = RING_R * 0.32 + 2;
  for (const u of units) {
    if (u.type !== 'chicken' || u.team == null || !u.alive) continue;
    const { ox, oy } = u.interp(a);
    ctx.drawImage(im[u.team], u.x + ox - w, u.y + oy - h, 2 * w, 2 * h);
  }
}

function wingPath(ctx, H) {
  ctx.beginPath(); ctx.moveTo(.3 * H, -.04 * H);
  ctx.quadraticCurveTo(.22 * H, -.22 * H, -.15 * H, -.2 * H);
  ctx.quadraticCurveTo(-.4 * H, -.1 * H, -.42 * H, .06 * H);
  ctx.quadraticCurveTo(-.1 * H, .26 * H, .3 * H, -.04 * H);
}
function smoothPath(ctx, q, begin = true) {
  const n = q.length;
  if (begin) ctx.beginPath();
  ctx.moveTo((q[n - 1][0] + q[0][0]) / 2, (q[n - 1][1] + q[0][1]) / 2);
  for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
  ctx.closePath();
}
// 윤곽선은 한 번에 그리고, 채우기는 같은 색끼리 묶어서 (그리기 호출 10번 → 4번)
function drawMerged(ctx, parts, lw) {
  ctx.beginPath();
  for (const p of parts) smoothPath(ctx, p.t, false);
  ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke();
  let i = 0;
  while (i < parts.length) {
    const col = parts[i].color;
    ctx.beginPath();
    while (i < parts.length && parts[i].color === col) smoothPath(ctx, parts[i++].t, false);
    ctx.fillStyle = col; ctx.fill('nonzero');
  }
}
