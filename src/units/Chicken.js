import { Unit } from './Unit.js';
import { charColors } from '../ai/Burn.js';
import { Spring } from '../anim/Spring.js';
import { solve2 } from '../anim/IK.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, separation } from '../ai/Steering.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';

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

// 닭: 아주 작고 약하고 빠름(체력 한 방, 약한 쪼기). 한 번 배치에 5마리, 접근해서 쪼기만 함. 죽으면 깃털만 흩날림.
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
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }
  get colors() { return charColors(this, this.def.colors[this.colorIdx % this.def.colors.length]); }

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
    else if (st !== 'hit' && t) {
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
        if (this.cooldown <= 0) { this.setState('windup'); this.pecked = false; }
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
    this.computePose(dt);
  }
  // 배치 중(전투 전)에도 호출됨: 등장 연출 + 대기 동작만 진행
  idleTick(dt) {
    this.time += dt; this.popT += dt; this.stateTime += dt;
    this.tickIdle(dt);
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
    P.hx = hx; P.hy = hy; P.rigid = rigid;
    P.pitch = pitch;
    const bob = this.sBob.update(dt, 0);
    const running = this.runK > 0.2 ? Math.abs(Math.sin(this.phase * Math.PI * 2)) * 0.05 : 0;
    const fk = this.fly ? Math.sin(Math.PI * clamp(this.fly.t / this.fly.dur, 0, 1)) : 0;
    this.flyLift = fk * 0.85 * H;
    P.wing = this.sWing.update(dt, this.runK * 0.5 + (st === 'strike' ? 0.2 : 0)) + (this.fly ? 0.9 + 0.7 * Math.sin(this.time * 38) : 0);
    P.dy = clamp(bob * 0.4, -0.1 * H, 0.1 * H) + crouch * H - running * H + this.deathK * 0.1 * H
      + (st === 'idle' ? Math.sin(this.time * 3) * 0.008 * H : 0) - this.flyLift;
    const c = Math.cos(P.pitch), s = Math.sin(P.pitch), py = -0.6 * H;
    P.tb = (x, y) => { const X = x * H, Y = y * H - py; return [X * c - Y * s, X * s + Y * c + py + P.dy]; };
    P.th = (x, y) => { const w = Math.max(clamp((-y - 0.9) / 0.35, 0, 1), P.rigid); return P.tb(x + P.hx * w, y + P.hy * w); };   // 머리: 위쪽일수록 많이 이동 (목이 늘어남)
    P.legs = [];
    for (let i = 0; i < 2; i++) {
      const [rx, ry] = P.tb(LEG[i].root[0], this.L.LEGY);
      let [fx, fy] = this.foot(i);
      if (this.deathK) { fx = lerp(fx, LEG[i].root[0] * H + (i ? 0.25 : -0.1) * H, this.deathK); fy = lerp(fy, -0.2 * H, this.deathK); }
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
    ctx.beginPath(); ctx.ellipse(this.x + ox, this.y + oy, 0.6 * this.H * sk, 0.08 * this.H * sk, 0, 0, Math.PI * 2); ctx.fill();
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
    let img = null;
    if ((this.world.chickN || 0) >= CACHE_MIN && !this.deathK && !(this.char > 0.02)) {
      const tf = ctx.getTransform(), sf = Math.max(0.5, Math.ceil(Math.hypot(tf.a, tf.b) * 2) / 2);
      img = this.bodySprite(sf);
    }
    this.figure(ctx, img);
    ctx.restore();
  }
  bodySprite(sf) {
    const P = this.P, H = this.H, q = (v, n) => Math.round(v * n);
    const key = `${this.def.look}|${this.colorIdx}|${this.flash > 0}|${q(H, 2)}|${sf}|${q(P.hx, 25)}|${q(P.hy, 25)}|${q(P.pitch, 25)}|${q(P.rigid || 0, 4)}|${this.state === 'strike'}`;
    let cv = SPRITES.get(key);
    if (cv) return cv;
    if (SPRITES.size >= 600) { let n = 0; for (const k of SPRITES.keys()) { SPRITES.delete(k); if (++n >= 150) break; } }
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
  // 닭 그림 본체 (원점 = 발밑). img가 있으면 몸통은 캐시 이미지로
  figure(ctx, img) {
    const P = this.P, H = this.H, c = this.colors, W = this.flash > 0, L = this.L;
    ctx.scale(this.facing, 1);
    if (this.deathK) { ctx.translate(0, -0.45 * H); ctx.rotate(this.deathK * 1.45); ctx.translate(0, 0.45 * H); }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    // 다리 (가는 주황 선 + 발가락 3개) — 다리+발가락을 한 경로로
    const leg = (js, color) => {
      const [ex, ey] = js[2];
      ctx.beginPath(); ctx.moveTo(js[0][0], js[0][1]); ctx.lineTo(js[1][0], js[1][1]); ctx.lineTo(ex, ey);
      ctx.moveTo(ex, ey); ctx.lineTo(ex + .14 * H, ey);
      ctx.moveTo(ex, ey); ctx.lineTo(ex + .1 * H, ey + .04 * H);
      ctx.moveTo(ex, ey); ctx.lineTo(ex - .07 * H, ey + .02 * H);
      ctx.strokeStyle = OUT; ctx.lineWidth = 4.2; ctx.stroke();
      ctx.strokeStyle = W ? '#fff' : color; ctx.lineWidth = 2.2; ctx.stroke();
    };
    const wing = (tx, ty, ang, fill, sc = 1) => {
      ctx.save(); ctx.translate(tx, ty); ctx.rotate(ang); if (sc !== 1) ctx.scale(sc, sc);
      ctx.beginPath(); ctx.moveTo(.3 * H, -.04 * H);
      ctx.quadraticCurveTo(.22 * H, -.22 * H, -.15 * H, -.2 * H);
      ctx.quadraticCurveTo(-.4 * H, -.1 * H, -.42 * H, .06 * H);
      ctx.quadraticCurveTo(-.1 * H, .26 * H, .3 * H, -.04 * H);
      ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = 1.4; ctx.strokeStyle = OUT; ctx.stroke();
      ctx.restore();
    };
    leg(P.legs[1], c.legFar);
    if (this.fly && !W) {
      // 날 때 반대쪽 날개: 등 위로 솟아 엇박자로 퍼덕임
      const [tx, ty] = P.tb(L.WING[0] + 0.2, L.WING[1] - 0.5);
      wing(tx, ty, 0.7 + 0.8 * (0.5 + 0.5 * Math.sin(this.time * 38 + Math.PI)), c.far);
    }
    if (img) {
      const w = (BX0 + BX1) * H, h = (BY0 + BY1) * H;
      ctx.drawImage(img, -BX0 * H, -BY0 * H + P.dy, w, h);
    } else this.drawBody(ctx);
    // 날개: 몸통 위 둥근 깃 (달릴 때 살짝 들림)
    if (!W) { const [tx, ty] = P.tb(L.WING[0], L.WING[1]); wing(tx, ty, -P.wing * 0.6, c.wing); }
    leg(P.legs[0], c.leg);
  }
  // 몸통·머리·볏·부리·눈 (외곽선 포함)
  drawBody(ctx) {
    const P = this.P, H = this.H, c = this.colors, W = this.flash > 0, L = this.L;
    const col = (k) => (W ? '#fff' : c[k]);
    const T = (pts) => pts.map(([x, y]) => P.tb(x, y));
    const TH = (pts) => pts.map(([x, y]) => P.th(x, y));
    drawMerged(ctx, [
      { t: T(L.TAIL), color: col('far') },
      { t: T(L.BODY), color: col('body') },
      { t: TH(L.NECK_HEAD), color: col('body') },
      { t: TH(L.COMB), color: W ? '#fff' : c.comb },
      { t: TH(L.WATTLE), color: W ? '#fff' : c.comb },
    ], 2.4);
    // 부리 (입 벌림: 쪼는 순간)
    const open = this.state === 'strike';
    const bk = TH(L.BEAK);
    ctx.beginPath(); ctx.moveTo(bk[0][0], bk[0][1]); ctx.lineTo(bk[1][0], bk[1][1]); ctx.lineTo(bk[2][0], bk[2][1] + (open ? 0.03 * H : 0)); ctx.closePath();
    ctx.fillStyle = W ? '#fff' : c.beak; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = OUT; ctx.stroke();
    // 눈: 흰자 + 앞쪽으로 쏠린 검은 눈동자
    const [ex, ey] = P.th(L.EYE[0], L.EYE[1]);
    ctx.fillStyle = W ? '#fff' : '#f7f3ea'; ctx.beginPath(); ctx.ellipse(ex, ey, L.ER * H, L.ER * 0.92 * H, 0, 0, Math.PI * 2); ctx.fill();
    ctx.lineWidth = 1.1; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(ex + 0.02 * H, ey, L.ER * 0.52 * H, L.ER * 0.62 * H, 0, 0, Math.PI * 2); ctx.fill();
  }
  drawDebug(ctx) { ctx.fillStyle = '#333'; ctx.font = '9px system-ui'; ctx.fillText(`${Math.ceil(this.hp)}`, this.x - 6, this.y + 10); }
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
