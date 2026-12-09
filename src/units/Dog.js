import { Unit } from './Unit.js';
import { Spring } from '../anim/Spring.js';
import { solve2 } from '../anim/IK.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, separation, isFoe } from '../ai/Steering.js';
import { initMorale, updateMorale, addFear } from '../ai/Morale.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';

const OUT = '#1a1a1a';
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 };
const fdir = { x: 0, y: 0 };
const ease = (k) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(k, 0, 1));

// 몸 도형 (시안 v2). 단위: H(어깨 높이), 앞 = +x, 위 = -y, 원점 = 발밑. 세 번째 값 1 = 뾰족한 점(두 번 넣어 모서리 유지)
const sharp = (a) => a.flatMap((p) => (p[2] ? [[p[0], p[1]], [p[0], p[1]]] : [[p[0], p[1]]]));
const TORSO = sharp([[-.78, -.62], [-.82, -.84], [-.62, -.96], [-.2, -.95], [.1, -1.0], [.22, -1.08, 1], [.27, -1.0], [.34, -1.13, 1], [.4, -1.03], [.46, -1.12, 1], [.55, -.98],
  [.66, -.78], [.62, -.45], [.42, -.3], [.12, -.36], [-.2, -.55], [-.5, -.58]]);
const HEAD = sharp([[.42, -1.05], [.62, -1.2], [.78, -1.22], [1.05, -1.08], [1.22, -1.03], [1.26, -.95], [1.18, -.89], [.96, -.86], [.78, -.8], [.56, -.8]]);
const EAR = sharp([[.6, -1.15], [.66, -1.42, 1], [.8, -1.18]]);
const EARF = sharp([[.5, -1.12], [.54, -1.38, 1], [.66, -1.16]]);
const EAR_IN = [[.67, -1.18], [.69, -1.34], [.76, -1.18]];
const TAIL = sharp([[-.76, -.86], [-.95, -.8], [-1.12, -.6], [-1.2, -.4, 1], [-1.1, -.48], [-1.06, -.42, 1], [-1.0, -.56], [-.86, -.68]]);
const HP = [.55, -.95];                                   // 머리 회전축 (목)
const TP = [-.8, -.8];                                    // 꼬리 회전축

// 걸음: 걷기 측면 순서, 달리기 앞둘·뒤둘(바운드)
const BETA = 0.6;
const PH_WALK = { HN: 0, FN: 0.25, HF: 0.5, FF: 0.75 };
const PH_RUN = { FN: 0, FF: 0.1, HN: 0.5, HF: 0.6 };
const LEGS = {
  FN: { root: [.5, -.7], home: .52, near: true, front: true },
  FF: { root: [.42, -.72], home: .44, near: false, front: true },
  HN: { root: [-.6, -.72], home: -.6, near: true, front: false },
  HF: { root: [-.52, -.72], home: -.52, near: false, front: false },
};

// 야생들개: 작고 빠름, 체력 낮음. 한 번 배치에 색 다른 3마리.
// 무리가 3마리 이상 모이면 한꺼번에 덤빔, 그 전엔 목표 주위를 맴돌며 간을 봄.
// 방패 든 방패병은 뒤로 돌아가 물고, 총알은 일정 확률로 옆으로 피함. 무리 없이 혼자 남으면 겁먹고 도망.
export class Dog extends Unit {
  constructor(world, x, y) {
    super(world, 'dog', x, y);
    this.H = this.def.height * this.variance.scale;
    this.colorIdx = (world.dogSeq = (world.dogSeq || 0) + 1) % this.def.colors.length;   // 황갈·회색·적갈 차례로
    this.phase = Math.random();
    this.runK = 0;
    const s = this.def.spring;
    this.sBob = new Spring(s.f, s.z);
    this.sPitch = new Spring(s.f * 0.8, s.z);
    this.sHead = new Spring(s.f * 1.4, 0.4);
    this.sTail = new Spring(s.f, 0.3);
    this.cooldown = rnd(0.2, 0.6);
    this.orbit = Math.random() < 0.5 ? -1 : 1;
    this.flankSide = Math.random() < 0.5 ? -1 : 1;
    this.deathK = 0; this.ghosted = false; this.landed = false;
    this.jump = 0;
    initMorale(this);
    this.neverFlee = false;
    this.P = {};
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }
  get running() { return this.runK > 0.5 && !!this.target; }
  setStateKeep(s) { if (this.state !== s) this.setState(s); }

  // 근처(packR) 같은 편 들개 수 (자기 포함)
  packCount(r) {
    let n = 1;
    this.world.grid.query(this.x, this.y, r, (o) => { if (o !== this && o.alive && o.type === 'dog' && !isFoe(this, o)) n++; });
    return n;
  }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H, vs = this.variance.speed;

    if (!this.attacking) {
      this.retarget -= dt;
      if (this.retarget <= 0 || (this.target && !this.target.alive)) { this.retarget = 0.4; this.target = findTarget(this, this.world.units); }
    }
    this.cooldown -= dt;
    // 무리: 3마리 이상 모여 있으면 사냥 모드 (한 번 달려들면 잠깐 유지)
    const pack = this.packCount(d.packR * H);
    if (pack >= d.packMin) this.packT = d.packHold;
    else this.packT = Math.max(0, (this.packT || 0) - dt);
    const hunting = this.packT > 0;
    // 혼자 남음: 겁먹고 도망 (Morale)
    // 무리(2마리 이상)와 함께면 겁 없음. 혼자 남으면 공포가 쌓여 도망 (Morale: 맵 밖 금지, 구석에 몰리면 반격)
    let flee = false;
    if (pack >= 2) { this.fleeing = false; this.fear = Math.max(0, this.fear - 20 * dt); }
    else {
      if (this.world.units.some((o) => o.alive && isFoe(this, o))) addFear(this, d.aloneFear * dt);
      flee = this.state !== 'hit' && !this.attacking && updateMorale(this, dt, fdir);
      // 오래 도망치면 궁지에 몰린 듯 돌아서서 덤빔 (무한 도망 방지)
      this.fleeT = flee ? (this.fleeT || 0) + dt : 0;
      if (this.fleeT > d.fleeMax) { this.fleeing = false; flee = false; this.fear = 0; this.cornerCD = d.braveTime; this.fleeT = 0; this.packT = d.braveTime; }
    }

    const t = this.target && this.target.alive ? this.target : null;
    let dvx = 0, dvy = 0, acc = d.accel;
    const st = this.state;

    if (flee) {
      dvx = fdir.x * d.runSpeed * vs; dvy = fdir.y * d.runSpeed * vs;
      this.facing = Math.sign(dvx) || this.facing;
    } else if (st === 'windup') {
      acc = d.decel;
      if (t) this.facing = Math.sign(t.x - this.x) || this.facing;
    } else if (st === 'strike') {
      // 덤벼들기: 목표 쪽으로 도약
      acc = 4000;
      const sp = d.leapSpeed * vs;
      dvx = Math.cos(this.leapA) * sp; dvy = Math.sin(this.leapA) * sp * 0.7;
      if (t && !this.bit) {
        const dx = t.x - this.x, dy = (t.y - this.y) * 1.4;
        if (Math.hypot(dx, dy) < this.radius + t.radius + 0.35 * H) this.bite(t);
      }
    } else if (st === 'recover') {
      acc = d.decel;
    } else if (st !== 'hit' && t) {
      // 목표 지점: 방패병이 방패를 들고 있으면 등 뒤로
      let gx = t.x, gy = t.y;
      const shielded = t.type === 'tanker' && t.shieldOn;
      if (shielded) { gx = t.x - t.facing * d.flankR * H; gy = t.y + this.flankSide * 0.35 * H; }
      const dx = gx - this.x, dy = gy - this.y, l = Math.hypot(dx, dy) || 1;
      const tdx = t.x - this.x, tdy = t.y - this.y, td = Math.hypot(tdx, tdy * 1.4);
      const reach = d.range * H + this.radius + t.radius;
      // 방패 정면 쪽에 있으면 크게 옆으로 돌아감
      const front = shielded && (this.x - t.x) * t.facing > -0.2 * H;
      if (!hunting && td < d.stalkR * H) {
        // 간 보기: 거리를 두고 목표 주위를 맴돎
        const ux = tdx / (td || 1), uy = tdy / (td || 1);
        const rad = (td - d.stalkR * 0.8 * H) / H;
        dvx = (-uy * this.orbit + ux * rad) * d.speed * vs; dvy = (ux * this.orbit + uy * rad) * d.speed * vs;
        this.facing = Math.sign(tdx) || this.facing;
      } else if (front) {
        const sy = Math.sign(this.y - t.y) || this.flankSide;
        const wx = t.x + t.facing * 0.2 * H, wy = t.y + sy * d.flankR * 1.2 * H;
        const ax = gx - this.x + (wx - this.x), ay = gy - this.y + (wy - this.y), al = Math.hypot(ax, ay) || 1;
        dvx = ax / al * d.runSpeed * vs; dvy = ay / al * d.runSpeed * vs;
        this.facing = Math.sign(dvx) || this.facing;
      } else if (td > reach || l > 0.4 * H) {
        const sp = l > 2.5 * H ? d.runSpeed : d.speed * 1.4;
        dvx = (dx / l) * sp * vs; dvy = (dy / l) * sp * vs;
        this.facing = Math.sign(dvx) || this.facing;
        if (td < reach * 1.3 && this.cooldown <= 0) this.startWindup(t);
      } else if (this.cooldown <= 0) this.startWindup(t);
      else this.facing = Math.sign(tdx) || this.facing;
    }
    if (st !== 'strike') {
      separation(this, this.world.grid, sep);
      dvx += sep.x * d.speed * 1.4; dvy += sep.y * d.speed * 1.4;
    }
    if (this.state === 'hit') { dvx = 0; dvy = 0; }
    if (!this.attacking && this.state !== 'hit') this.setStateKeep(Math.hypot(this.vx, this.vy) > 5 ? 'move' : 'idle');

    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey), step = acc * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);

    const s2 = this.state, ts = this.stateTime;
    if (s2 === 'windup' && ts >= d.windup) {
      const tg = this.target && this.target.alive ? this.target : null;
      this.leapA = tg ? Math.atan2(tg.y - this.y, tg.x - this.x) : (this.facing > 0 ? 0 : Math.PI);
      this.bit = false; this.setState('strike'); this.sHead.impulse(-3);
    } else if (s2 === 'strike' && ts >= d.strike) { this.vx *= 0.3; this.vy *= 0.3; this.setState('recover'); this.sBob.impulse(0.3 * this.H); }
    else if (s2 === 'recover' && ts >= d.recover) { this.cooldown = d.cooldown * this.variance.cooldown; this.setState('idle'); }
    else if (s2 === 'hit' && ts >= Math.max(0.25, this.stunDur || 0)) { this.stunDur = 0; this.setState('idle'); }

    // 걸음 위상
    const speed = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    this.runK = lerp(this.runK, clamp((speed - d.speed) / (d.runSpeed - d.speed), 0, 1), Math.min(1, dt * 6));
    const A = this.stepA(), prev = this.phase;
    this.phase = (this.phase + (speed * BETA) / (2 * A) * dt) % 1;
    const x0 = prev, x1 = this.phase;
    if (speed > 10 && x1 < x0) { this.sBob.impulse((0.15 + 0.5 * this.runK) * H); this.sHead.impulse(0.6 + this.runK); }
    this.computePose(dt);
  }

  startWindup(t) {
    this.setState('windup');
    this.facing = Math.sign(t.x - this.x) || this.facing;
    this.sTail.impulse(3);
  }

  // 물기: 뒤에서 물면 방패에 안 막힘 (공격 방향 = 들개 → 목표)
  bite(t) {
    const d = this.def, H = this.H;
    this.bit = true;
    const dx = t.x - this.x, dy = t.y - this.y, l = Math.hypot(dx, dy) || 1;
    t.takeHit(d.damage * rnd(0.85, 1.1), dx / l, dy / l, d.knock);
    if (t.alive && !t.blocked && t.type !== 'ape' && t.type !== 'rhino') t.stun?.(d.biteStun);
    t.freeze = Math.max(t.freeze, 2); this.freeze = 2;
    if (t.blocked) { this.vx = -this.vx * 0.5; this.vy = -this.vy * 0.5; this.setState('recover'); this.flankSide = -this.flankSide; }
    FX.impact(this.world.particles, this.x + this.facing * 0.9 * H, this.y + 0.002, 0.6 * H, H / 40);
    SFX.bite(this.x, !t.blocked);
  }

  // 총알: 일정 확률로 옆으로 휙 피함 (피해 없음)
  takeHit(dmg, dirx, diry, force, light = false) {
    if (!this.alive) return;
    if (light && !this.attacking && Math.random() < this.def.dodge) {
      const sd = Math.random() < 0.5 ? -1 : 1;
      this.kx += -diry * 0 + rnd(-20, 20); this.ky += sd * this.def.dodgeKick;
      this.sBob.impulse(-0.4 * this.H);
      return;
    }
    super.takeHit(dmg, dirx, diry, force, light);
  }
  onHit(dx, dy, k) {
    this.sPitch.impulse(-dx * this.facing * k * 0.006);
    this.sBob.impulse(-k * 0.05);
    if (this.state !== 'dying' && k > 60 && this.state !== 'strike') this.setState('hit');
  }
  onLightHit(dx) { this.sPitch.impulse(-dx * this.facing * 0.5); }
  onDie(dx, k) {
    this.flash = 3; this.target = null;
    this.vx += dx * k * 0.3;
    // 무리가 죽으면 남은 들개 겁먹음
    this.world.grid.query(this.x, this.y, this.def.packR * this.H, (o) => { if (o !== this && o.alive && o.type === 'dog' && !isFoe(this, o)) addFear(o, this.def.packDied); });
  }

  updateDying(dt) {
    const t = this.stateTime, H = this.H;
    this.vx *= Math.exp(-5 * dt); this.vy *= Math.exp(-5 * dt);
    this.integrate(dt);
    this.deathK = clamp((t - 0.03) / 0.35, 0, 1) ** 2;
    if (this.deathK >= 1 && !this.landed) { this.landed = true; SFX.bodyFall(this.x); FX.dust(this.world.particles, this.x, this.y, 5, 0.7); }
    if (!this.ghosted && t > 0.6) {
      this.ghosted = true;
      FX.ghost(this.world.particles, this.x, this.y, 0.5 * H, this.colors.body, this.variance.scale * 0.8);
    }
    if (t > 2.6) this.alpha = Math.max(0, 1 - (t - 2.6) / 0.8);
    if (t > 3.4) this.remove = true;
    this.computePose(dt);
  }

  get colors() { return this.def.colors[this.colorIdx % this.def.colors.length]; }
  stepA() { return (0.16 + 0.22 * this.runK) * this.H; }

  foot(id) {
    const H = this.H, L = LEGS[id], st = this.state;
    const speed = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    const amp = clamp(speed / 25, 0, 1), A = this.stepA() * amp;
    const off = PH_WALK[id] * (1 - this.runK) + PH_RUN[id] * this.runK;
    const ph = (this.phase - off + 1) % 1;
    let x, lift = 0;
    if (ph < BETA) x = lerp(A, -A, ph / BETA);
    else { const k = (ph - BETA) / (1 - BETA); x = lerp(-A, A, ease(k)); lift = Math.sin(Math.PI * k) * (0.12 + 0.14 * this.runK) * H * amp; }
    x += L.home * H;
    let y = (L.near ? 0.03 : -0.03) * H - lift;
    // 덤벼들기: 앞발은 앞으로 쭉, 뒷발은 뒤로 차고 나감
    if (st === 'strike') {
      const k = ease(this.stateTime / this.def.strike * 2);
      if (L.front) { x = lerp(x, L.home * H + 0.5 * H, k); y = lerp(y, -0.45 * H, k); }
      else { x = lerp(x, L.home * H - 0.35 * H, k); y = lerp(y, -0.1 * H, k); }
    }
    return [x, y];
  }

  computePose(dt) {
    const H = this.H, P = this.P, d = this.def, st = this.state, ts = this.stateTime;
    let pitch = 0, head = 0, crouch = 0, jump = 0;
    if (st === 'windup') { const k = ease(ts / d.windup); pitch = 0.1 * k; head = 0.15 * k; crouch = 0.12 * k; }
    else if (st === 'strike') { const k = clamp(ts / d.strike, 0, 1); pitch = -0.22; head = -0.15; jump = Math.sin(Math.PI * k) * 0.3; }
    else if (st === 'recover') { const k = ease(ts / d.recover); pitch = lerp(0.05, 0, k); head = lerp(0.1, 0, k); }
    else if (this.fleeing) { pitch = 0.04; head = 0.18; }
    else if (st === 'move' || st === 'idle') { pitch = 0.04 * this.runK; head = -0.05 + 0.1 * this.runK; }
    if (st === 'dying') head = 0.2 * this.deathK;
    P.headA = clamp(this.sHead.update(dt, head), -0.6, 0.6);
    P.pitch = this.sPitch.update(dt, pitch) * 0.8 + Math.sin(this.phase * Math.PI * 2) * 0.06 * this.runK;
    const bob = this.sBob.update(dt, 0);
    P.tail = this.sTail.update(dt, (this.fleeing ? -0.5 : 0) + Math.sin(this.time * 4) * 0.08) ;
    P.dy = clamp(bob * 0.4, -0.08 * H, 0.08 * H) + crouch * H - jump * H + this.deathK * 0.38 * H
      + Math.sin(this.time * 2.6) * 0.01 * H * (1 - this.runK) * (1 - this.deathK);
    P.roll = this.deathK * 0.12;
    const c = Math.cos(P.pitch), s = Math.sin(P.pitch), py = -0.7 * H;
    P.tb = (x, y) => { const X = x * H, Y = y * H - py; return [X * c - Y * s, X * s + Y * c + py + P.dy]; };
    const hc = Math.cos(P.headA), hs = Math.sin(P.headA);
    P.th = (x, y) => { const X = x - HP[0], Y = y - HP[1]; return P.tb(HP[0] + X * hc - Y * hs, HP[1] + X * hs + Y * hc); };
    const tc = Math.cos(P.tail), tsn = Math.sin(P.tail);
    P.tt = (x, y) => { const X = x - TP[0], Y = y - TP[1]; return P.tb(TP[0] + X * tc - Y * tsn, TP[1] + X * tsn + Y * tc); };
    P.legs = {};
    for (const id in LEGS) {
      const L = LEGS[id];
      const [rx, ry] = P.tb(L.root[0], L.root[1]);
      let [fx, fy] = this.foot(id);
      if (this.deathK) { fx = lerp(fx, L.root[0] * H + (L.front ? 0.3 : -0.3) * H, this.deathK); fy = lerp(fy, -0.05 * H, this.deathK); }
      if (L.front) {
        // 앞다리: 어깨 → 팔꿈치(뒤로) → 발
        const o = solve2(rx, ry, fx, fy, 0.36 * H, 0.38 * H, 1, {});
        P.legs[id] = { js: [[rx, ry], [o.jx, o.jy], [o.ex, o.ey]], front: true };
      } else {
        // 뒷다리: 엉덩이 → 무릎(앞) → 발목(뒤로 꺾임) → 발
        const hx = fx - 0.14 * H, hy = fy - 0.2 * H;
        const o = solve2(rx, ry, hx, hy, 0.3 * H, 0.3 * H, -1, {});
        P.legs[id] = { js: [[rx, ry], [o.jx, o.jy], [o.ex, o.ey], [fx, fy]], front: false };
      }
    }
  }

  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a);
    this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }

  drawShadow(ctx, a) {
    const { ox, oy } = this.interp(a);
    const H = this.H;
    ctx.globalAlpha = 0.12 * this.alpha;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(this.x + ox, this.y + oy, 0.85 * H, 0.1 * H, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  draw(ctx, a) {
    const { ox, oy } = this.interp(a);
    const P = this.P, H = this.H, c = this.colors;
    const W = this.flash > 0;
    const col = (k) => (W ? '#fff' : c[k]);
    const T = (pts) => pts.map(([x, y]) => P.tb(x, y));
    const TH = (pts) => pts.map(([x, y]) => P.th(x, y));
    const TT = (pts) => pts.map(([x, y]) => P.tt(x, y));
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy);
    ctx.scale(this.facing, 1);
    if (P.roll) ctx.rotate(-P.roll);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const lw = 3.2;

    // 먼 다리·먼 귀·꼬리·몸통·머리·귀를 한 실루엣으로
    drawMerged(ctx, [
      { t: legPart(P.legs.FF, H), color: col('far') },
      { t: legPart(P.legs.HF, H), color: col('far') },
      { t: TH(EARF), color: col('far') },
      { t: TT(TAIL), color: col('body') },
      { t: T(TORSO), color: col('body') },
      { t: TH(HEAD), color: col('body') },
      { t: TH(EAR), color: col('body') },
    ], lw);
    if (!W) {
      // 등 안장(어두운 털)·가슴 밝은 털
      ctx.save(); smoothPath(ctx, T(TORSO)); ctx.clip();
      ctx.fillStyle = c.back; ctx.beginPath();
      let q = P.tb(-.9, -.78); ctx.moveTo(q[0], q[1]);
      const m = P.tb(-.1, -.86), e = P.tb(.5, -.88); ctx.quadraticCurveTo(m[0], m[1], e[0], e[1]);
      for (const p of [[.6, -1.3], [-.9, -1.3]]) { q = P.tb(p[0], p[1]); ctx.lineTo(q[0], q[1]); }
      ctx.fill();
      ctx.fillStyle = c.belly; ctx.beginPath();
      q = P.tb(.2, -.2); ctx.moveTo(q[0], q[1]);
      const m2 = P.tb(.45, -.65), e2 = P.tb(.7, -.7); ctx.quadraticCurveTo(m2[0], m2[1], e2[0], e2[1]);
      q = P.tb(.7, 0); ctx.lineTo(q[0], q[1]); ctx.fill();
      ctx.restore();
      // 꼬리 끝
      ctx.save(); smoothPath(ctx, TT(TAIL)); ctx.clip(); ctx.fillStyle = c.back;
      ctx.beginPath(); for (const [i, p] of [[-1.3, -.55], [-.95, -.55], [-.95, -.25], [-1.3, -.25]].entries()) { const r = P.tt(p[0], p[1]); i ? ctx.lineTo(r[0], r[1]) : ctx.moveTo(r[0], r[1]); } ctx.fill();
      ctx.restore();
      // 귀 안쪽
      smoothPath(ctx, TH(EAR_IN)); ctx.fillStyle = c.back; ctx.fill();
      // 주둥이 밝게
      ctx.save(); smoothPath(ctx, TH(HEAD)); ctx.clip(); ctx.fillStyle = c.belly; ctx.beginPath();
      for (const [i, p] of [[.85, -.96], [1.3, -.98], [1.3, -.8], [.7, -.8]].entries()) { const r = P.th(p[0], p[1]); i ? ctx.lineTo(r[0], r[1]) : ctx.moveTo(r[0], r[1]); }
      ctx.fill(); ctx.restore();
    }
    // 가까운 다리
    drawMerged(ctx, [{ t: legPart(P.legs.HN, H), color: col('body') }, { t: legPart(P.legs.FN, H), color: col('body') }], lw * 0.9);

    // 머리 로컬 좌표계로 얼굴
    const [hx, hy] = P.th(0, 0);
    ctx.save(); ctx.translate(hx, hy); ctx.rotate(P.pitch + P.headA);
    // 코
    ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(1.23 * H, -1.0 * H, 0.05 * H, 0.035 * H, 0, 0, Math.PI * 2); ctx.fill();
    // 입: 덤빌 땐 벌림 + 송곳니
    const open = this.state === 'windup' || this.state === 'strike';
    if (open) {
      ctx.beginPath(); const mp = [[1.0, -.94], [1.2, -.9], [1.16, -.78], [.96, -.84]];
      smoothPath(ctx, mp.map(([x, y]) => [x * H, y * H])); ctx.fillStyle = '#5a1f1f'; ctx.fill(); ctx.lineWidth = 1.3; ctx.strokeStyle = OUT; ctx.stroke();
      ctx.fillStyle = '#f1ede4';
      for (const x of [1.04, 1.12]) { ctx.beginPath(); ctx.moveTo(x * H, -.92 * H); ctx.lineTo((x + .03) * H, -.92 * H); ctx.lineTo((x + .015) * H, -.86 * H); ctx.fill(); }
    } else {
      ctx.lineWidth = 1.3; ctx.strokeStyle = OUT; ctx.beginPath(); ctx.moveTo(1.16 * H, -.91 * H); ctx.lineTo(.98 * H, -.9 * H); ctx.stroke();
    }
    // 눈: 흰자 + 앞쪽 검은자, 윗부분 일자로 잘린 매서운 눈매
    ctx.translate(0.84 * H, -1.04 * H);
    ctx.save(); ctx.beginPath();
    ctx.moveTo(-0.07 * H, -0.045 * H); ctx.lineTo(0.07 * H, -0.005 * H); ctx.lineTo(0.08 * H, 0.07 * H); ctx.lineTo(-0.08 * H, 0.07 * H); ctx.closePath(); ctx.clip();
    ctx.beginPath(); ctx.ellipse(0, 0, 0.06 * H, 0.042 * H, 0, 0, Math.PI * 2); ctx.fillStyle = W ? '#fff' : '#f1ede4'; ctx.fill();
    ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(0.022 * H, 0.006 * H, 0.026 * H, 0.032 * H, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, 0.06 * H, 0.042 * H, 0, 0, Math.PI * 2); ctx.lineWidth = 1.3; ctx.strokeStyle = OUT; ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = W ? '#999' : '#24201d'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-0.07 * H, -0.045 * H); ctx.lineTo(0.07 * H, -0.005 * H); ctx.stroke();
    ctx.restore();
    ctx.restore();
  }

  drawDebug(ctx) {
    ctx.fillStyle = '#333'; ctx.font = '10px system-ui';
    ctx.fillText(`${Math.ceil(this.hp)} ${this.fleeing ? 'flee' : this.state}`, this.x - 14, this.y + 12);
  }
}

// --- 도형 조합 (고릴라·코뿔소와 같은 방식) ---
function smoothPath(ctx, q) {
  const n = q.length;
  ctx.beginPath();
  ctx.moveTo((q[n - 1][0] + q[0][0]) / 2, (q[n - 1][1] + q[0][1]) / 2);
  for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
  ctx.closePath();
}
function drawMerged(ctx, parts, lw) {
  for (let pass = 0; pass < 2; pass++) for (const p of parts) {
    smoothPath(ctx, p.t);
    if (pass) { ctx.fillStyle = p.color; ctx.fill(); } else { ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke(); }
  }
}
// 가는 다리: 관절 체인을 따라 가늘어지는 다각형 + 작은 발
function legPart(L, H) {
  const js = L.js, ws = (L.front ? [.26, .1, .075] : [.32, .14, .09, .075]).map((w) => w * H);
  const A = [], B = [];
  for (let i = 0; i < js.length; i++) {
    const a = js[Math.max(0, i - 1)], b = js[Math.min(js.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], dl = Math.hypot(dx, dy) || 1, nx = -dy / dl, ny = dx / dl;
    A.push([js[i][0] + nx * ws[i] / 2, js[i][1] + ny * ws[i] / 2]); B.push([js[i][0] - nx * ws[i] / 2, js[i][1] - ny * ws[i] / 2]);
  }
  const [ex, ey] = js[js.length - 1];
  const paw = [[ex - .06 * H, ey], [ex - .06 * H, ey + .04 * H], [ex + .13 * H, ey + .04 * H], [ex + .12 * H, ey - .01 * H]];
  const [rx, ry] = js[0];
  return [...A, ...paw, ...B.reverse(), [rx, ry - ws[0] * 0.55]];
}
