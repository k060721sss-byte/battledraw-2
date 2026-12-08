import { Unit } from './Unit.js';
import { Spring } from '../anim/Spring.js';
import { solve2 } from '../anim/IK.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, separation, isFoe } from '../ai/Steering.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';
import { drawShield } from './Tanker.js';

const OUT = '#1a1a1a';
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 };
const ease = (k) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(k, 0, 1));
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// 몸 실루엣 (시안 v4). 단위: H(어깨 높이), 앞 = +x, 위 = -y, 원점 = 발밑. 뒤쪽(x<0)은 0.85배
const sx = (x) => (x < 0 ? x * 0.85 : x);
const BODY = [[-1.2, -.72], [-1.12, -.92], [-.95, -1.0], [-.6, -.95], [-.25, -.93], [.1, -1.02], [.28, -1.07], [.45, -1.0], [.6, -.86],
  [.82, -.66], [1.02, -.55], [1.22, -.45], [1.33, -.36], [1.34, -.22], [1.24, -.17], [1.0, -.22], [.78, -.34], [.6, -.42], [.45, -.36],
  [.1, -.27], [-.4, -.28], [-.8, -.35], [-1.08, -.48]].map(([x, y]) => [sx(x), y]);
const EAR = [[.5, -.92], [.5, -1.08], [.58, -1.17], [.63, -1.06], [.62, -.9]];
const EAR_IN = [[.54, -.95], [.55, -1.07], [.58, -1.11], [.6, -.95]];
const HORN1 = [[1.08, -.48], [1.27, -.41], [1.27, -.62], [1.24, -.86], [1.2, -.95], [1.18, -.8], [1.1, -.6]];
const HORN2 = [[.9, -.6], [1.03, -.53], [1.02, -.64], [.99, -.76], [.95, -.67]];
// 다리 뿌리(몸 안쪽)와 굵기. f = 앞다리
const BETA = 0.62;                                   // 한 주기 중 디딤 비율
const PH_WALK = { HN: 0, FN: 0.25, HF: 0.5, FF: 0.75 };  // 걷기: 측면 순서
const PH_RUN = { FN: 0, FF: 0.12, HN: 0.5, HF: 0.62 };   // 돌진: 앞다리 둘, 뒷다리 둘
const LEGS = {
  FN: { root: [.33, -.62], home: .36, near: true, front: true },
  FF: { root: [.53, -.6], home: .56, near: false, front: true },
  HN: { root: [sx(-.86), -.64], home: sx(-.84), near: true, front: false },
  HF: { root: [sx(-.66), -.62], home: sx(-.64), near: false, front: false },
};

// 코뿔소: 멀면 느릿느릿, 거리가 되면 땅을 긁고 직선 돌진 (방향 전환 느림), 뿔로 들이받아 여럿을 날림.
// 돌진이 끝나면 미끄러지며 멈추고 잠깐 숨 고름. 가까운 적은 머리를 쳐올려 들이받기.
export class Rhino extends Unit {
  constructor(world, x, y) {
    super(world, 'rhino', x, y);
    const H = (this.H = this.def.height * this.variance.scale);
    this.phase = Math.random();
    this.runK = 0;
    const s = this.def.spring;
    this.sBob = new Spring(s.f, s.z);
    this.sPitch = new Spring(s.f * 0.8, s.z);
    this.cooldown = rnd(0.3, 1.0);
    this.heading = this.facing > 0 ? 0 : Math.PI;
    this.hitSet = new Set();
    this.deathK = 0; this.ghosted = false; this.landed = false;
    this.P = {};
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }
  get charging() { return this.state === 'aim' || this.state === 'charge' || this.state === 'brake' || this.state === 'rest'; }
  setStateKeep(s) { if (this.state !== s) this.setState(s); }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H, vs = this.variance.speed;

    if (!this.charging && !this.attacking) {
      this.retarget -= dt;
      if (this.retarget <= 0 || (this.target && !this.target.alive)) { this.retarget = 0.5; this.target = findTarget(this, this.world.units); }
    }
    this.cooldown -= dt;
    const t = this.target && this.target.alive ? this.target : null;
    let dvx = 0, dvy = 0, acc = d.accel;
    const st = this.state;

    if (st === 'charge') {
      // 직선 돌진: 목표 쪽으로 아주 천천히만 꺾임
      if (t && !this.hitSet.has(t)) {
        const want = Math.atan2((t.y - this.y) * 1.2, t.x - this.x);
        const ax = (t.x - this.x) * Math.cos(this.heading) + (t.y - this.y) * Math.sin(this.heading);
        if (ax > 0.3 * H) this.heading += clamp(angDiff(this.heading, want), -d.turnRate * dt, d.turnRate * dt);
      }
      const sp = d.chargeSpeed * vs;
      dvx = Math.cos(this.heading) * sp; dvy = Math.sin(this.heading) * sp * 0.75;
      acc = d.chargeAccel;
      this.facing = Math.sign(Math.cos(this.heading)) || this.facing;
      this.chargeDist += Math.hypot(this.vx, this.vy) * dt;
      this.chargeHits();
      // 끝: 목표를 지나쳤거나, 너무 멀리 갔거나, 벽
      const b = this.world.bounds;
      const wall = this.x <= b.x0 + 2 || this.x >= b.x1 - 2;
      // 목표가 죽어도 그 자리까지는 계속 밀고 나감
      if (t) this.aimX = t.x;
      const passed = (this.aimX - this.x) * this.facing < -d.overrun * H && this.chargeDist > 2 * H;
      if (this.state === 'charge' && (passed || this.chargeDist > this.chargeLimit || wall)) this.setState('brake');
    } else if (st === 'brake') {
      acc = d.brakeDecel;
      if (Math.random() < 0.5) FX.dust(this.world.particles, this.x + this.facing * 0.4 * H, this.y, 1, 0.7);
      if (Math.hypot(this.vx, this.vy) < 15) { this.setState('rest'); this.sPitch.impulse(1.5); }
    } else if (st === 'rest') {
      acc = d.decel;
      if (this.stateTime > d.restTime) { this.cooldown = d.cooldown * this.variance.cooldown; this.setState('idle'); }
    } else if (st === 'aim') {
      // 멈춰서 땅을 긁으며 노려봄
      acc = d.decel;
      if (t) { this.facing = Math.sign(t.x - this.x) || this.facing; }
      if (this.stateTime % 0.3 < dt) { FX.dust(this.world.particles, this.x + this.facing * 0.2 * H, this.y, 2, 0.5); }
      if (this.stateTime > d.aimTime) {
        if (t) this.heading = Math.atan2((t.y - this.y) * 1.2, t.x - this.x);
        this.facing = Math.sign(Math.cos(this.heading)) || this.facing;
        this.chargeDist = 0; this.hitSet.clear(); this.hornCount = 0; this.aimX = t ? t.x : this.x + this.facing * 4 * H;
        this.chargeLimit = Math.max(d.chargeMax * H, (t ? Math.hypot(t.x - this.x, t.y - this.y) : 0) + 3 * H);
        this.setState('charge');
        SFX.apeRage(this.x);
      }
    } else if (this.attacking) {
      acc = d.decel;
    } else if (st !== 'hit' && t) {
      const dx = t.x - this.x, dy = t.y - this.y;
      const dist = Math.hypot(dx, dy * 1.4), l = Math.hypot(dx, dy) || 1;
      const reach = d.range * H + t.radius;
      this.facing = Math.sign(dx) || this.facing;
      if (this.cooldown <= 0 && dist > d.chargeMin * H && dist < d.chargeRange * H) this.setState('aim');
      else if (dist > reach * 0.9) { dvx = (dx / l) * d.speed * vs; dvy = (dy / l) * d.speed * vs; }
      else if (this.cooldown <= 0) this.setState('windup');
    }
    if (!this.charging) {
      separation(this, this.world.grid, sep);
      dvx += sep.x * d.speed * 1.2; dvy += sep.y * d.speed * 1.2;
    }
    if (this.state === 'hit') { dvx = 0; dvy = 0; }
    if (!this.charging && !this.attacking && this.state !== 'hit') this.setStateKeep(Math.hypot(this.vx, this.vy) > 5 ? 'move' : 'idle');

    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey), step = acc * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);

    // 들이받기 (가까운 적)
    const s2 = this.state, ts = this.stateTime;
    if (s2 === 'windup' && ts >= d.windup) { this.setState('strike'); this.sPitch.impulse(-3); }
    else if (s2 === 'strike' && ts >= d.strike) { this.gore(); this.setState('recover'); }
    else if (s2 === 'recover' && ts >= d.recover) { this.cooldown = d.goreCooldown * this.variance.cooldown; this.setState('idle'); }
    else if (s2 === 'hit' && ts >= Math.max(0.3, this.stunDur || 0)) { this.stunDur = 0; this.setState('idle'); }

    // 걸음: 위상 기반 사족 보행. 디딤 구간에서 발이 몸 속도로 뒤로 → 땅에 붙어 보임
    const speed = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    this.runK = lerp(this.runK, clamp((speed - d.speed) / (d.chargeSpeed - d.speed), 0, 1), Math.min(1, dt * 6));
    const A = this.stepA();
    const prev = this.phase;
    this.phase = (this.phase + (speed * BETA) / (2 * A) * dt) % 1;
    // 앞발 착지 순간: 들썩임 + 먼지 + 쿵
    const land = (ph) => { const off = PH_WALK.FN * (1 - this.runK) + PH_RUN.FN * this.runK; const x0 = (prev - off + 1) % 1, x1 = (this.phase - off + 1) % 1; return x1 < x0; };
    if (speed > 8 && land()) {
      this.sBob.impulse((0.2 + 0.6 * this.runK) * H);
      if (this.runK > 0.4) {
        FX.dust(this.world.particles, this.x + this.facing * 0.4 * H, this.y + 0.03 * H, 2, 0.8);
        SFX.apeStep(this.x); this.world.camera.shake(0.8);
      }
    }
    this.computePose(dt);
  }

  // 돌진 충돌 (사용자 규칙):
  // 뿔 정면(좁은 폭)에 걸린 사람 → 솔져·바이킹 즉사, 탱커는 방패가 날아가며 90% 즉사 / 10% 3초 기절.
  // 몸통 옆에 스친 적 → 옆으로 튕겨 넘어짐(짧은 기절, 피해 적게).
  // 받을 때마다 기세(속도)가 줄고, 절반 아래면 멈춤. 무거운 상대(고릴라 등)에 막히면 튕기며 멈춤.
  chargeHits() {
    const d = this.def, H = this.H, w = this.world;
    const c = Math.cos(this.heading), s = Math.sin(this.heading);
    const speed = Math.hypot(this.vx, this.vy);
    if (speed < d.chargeSpeed * 0.35) return;
    const pow = clamp(speed / d.chargeSpeed, 0.4, 1);
    let stopped = false, horn = 0, side = 0;
    for (const o of w.units) {
      if (o === this || !o.alive || !isFoe(this, o) || this.hitSet.has(o)) continue;
      const rx = o.x - this.x, ry = o.y - this.y;
      const ax = rx * c + ry * s, lat = (-rx * s + ry * c) * 1.5, al = Math.abs(lat);
      if (ax < 0.5 * H || ax > 1.45 * H + o.radius || al > d.sideW * H + o.radius) continue;
      this.hitSet.add(o);
      const sd = Math.sign(lat) || (Math.random() < 0.5 ? -1 : 1);
      const human = o.type === 'soldier' || o.type === 'viking' || o.type === 'tanker';
      o.freeze = 3;
      if (al < d.hornW * H + o.radius * 0.5) {
        // 뿔 정면
        horn++;
        const kx = c - s * sd * 0.35, ky = s + c * sd * 0.35;
        if (o.type === 'tanker') {
          if (o.shieldOn) this.flingShield(o, sd);
          if (Math.random() < d.tankerKill) o.takeHit(o.hp + 999, kx, ky * 2, d.chargeKnock * pow);
          else { o.takeHit(d.sideDamage, kx, ky * 2, d.chargeKnock * pow * 0.6); if (o.alive) o.stun?.(d.tankerStun); }
        } else if (human) {
          o.takeHit(o.hp + 999, kx, ky * 2, d.chargeKnock * pow);
        } else {
          o.takeHit(d.chargeDamage * pow * rnd(0.9, 1.1), kx, ky * 2, d.chargeKnock * pow);
          if (o.alive && o.type !== 'ape') o.stun?.(d.chargeStun);
          if ((o.def.mass ?? 1) >= d.stopMass) stopped = true;
        }
      } else {
        // 몸통 옆: 옆으로 튕겨냄
        side++;
        const kx = c * 0.4 - s * sd, ky = s * 0.4 + c * sd;
        if (o.type === 'tanker' && o.shieldOn) o.blocked = false;
        o.takeHit(d.sideDamage * pow, kx, ky * 2, d.sideKnock * pow);
        if (o.alive && o.type !== 'ape') o.stun?.(d.sideStun);
        if ((o.def.mass ?? 1) >= d.stopMass * 1.5) stopped = true;
      }
    }
    if (!horn && !side) return;
    this.hornCount = (this.hornCount || 0) + horn;
    const bx = this.x + this.facing * 1.25 * H;
    if (horn) FX.impact(w.particles, bx, this.y + 0.002, 0.35 * H, H / 30);
    FX.dust(w.particles, bx, this.y, 3 + horn * 2, 1.1);
    w.camera.shake(stopped ? 6 : horn ? 4 : 2);
    SFX.apeSlam(bx, true);
    if (horn) { this.freeze = 2; this.sPitch.impulse(-2.5); }
    // 기세 소모
    const k = d.hornSlow ** horn * d.sideSlow ** side;
    this.vx *= k; this.vy *= k;
    // 최소 minHorn명을 뿔로 받기 전엔 기세가 꺾이지 않음 (속도 하한 유지)
    if (this.hornCount < d.minHorn) {
      const sp = Math.hypot(this.vx, this.vy), lo = d.chargeSpeed * (d.stopSpeed + 0.08);
      if (sp < lo && sp > 0) { this.vx *= lo / sp; this.vy *= lo / sp; }
    }
    if (stopped) {
      this.vx *= -0.3; this.vy *= -0.3;
      this.setState('rest');
    } else if (this.hornCount >= d.minHorn && Math.hypot(this.vx, this.vy) < d.chargeSpeed * d.stopSpeed) this.setState('brake');
  }

  // 탱커 방패가 뿔에 걸려 빙글빙글 날아감 (바닥에 남지만 주울 수 없음)
  flingShield(o, sd) {
    const H = o.H, f = this.facing;
    o.shieldOn = false; o.blocked = false; o.dropped = null;
    o.mode = 'flee'; o.panicT = o.def.panicTime;
    this.world.particles.spawn({ kind: 'custom', drawFn: drawFlyingShield, x: o.x + f * 0.2 * H, y: o.y + 0.01, z: 0.5 * H,
      vx: f * rnd(120, 200) - Math.sin(this.heading) * 0, vy: sd * rnd(30, 70), vz: rnd(260, 340), gravity: 900, bounce: 0.25,
      rot: 0, rotVel: f * rnd(10, 16), maxLife: 1e9, H, colors: o.def.colors, layer: 'ground' });
    SFX.shieldBreak(o.x);
  }

  gore() {
    const d = this.def, H = this.H, w = this.world, f = this.facing;
    let hit = 0;
    for (const o of w.units) {
      if (o === this || !o.alive || !isFoe(this, o)) continue;
      const ax = (o.x - this.x) * f, ay = Math.abs(o.y - this.y) * 1.6;
      if (ax > 0.5 * H - o.radius && ax < (d.range + 0.9) * H + o.radius && ay < 0.4 * H + o.radius) {
        o.takeHit(d.damage * rnd(0.9, 1.1), f, (o.y - this.y) * 0.02, d.knock);
        if (o.alive && !o.blocked && o.type !== 'ape') o.stun?.(0.4);
        o.freeze = 3; hit++;
      }
    }
    const bx = this.x + f * 1.3 * H;
    FX.dust(w.particles, bx, this.y, hit ? 4 : 6, 0.9);
    if (hit) { FX.impact(w.particles, bx, this.y + 0.002, 0.5 * H, H / 34); this.freeze = 3; w.camera.shake(3.5); }
    SFX.apeSlam(bx, hit > 0);
  }

  onHit(dx, dy, k) {
    this.sPitch.impulse(-dx * this.facing * k * 0.004);
    this.sBob.impulse(-k * 0.05);
    // 돌진·공격 중엔 안 끊김
    if (this.state !== 'dying' && !this.charging && !this.attacking && k > 120) this.setState('hit');
  }
  onLightHit(dx) { this.sPitch.impulse(-dx * this.facing * 0.3); }
  stun(sec) { if (!this.charging) super.stun(sec); }
  onDie(dx, k) {
    this.flash = 3;
    this.target = null;
    this.deathRoll = Math.sign(dx) * this.facing >= 0 ? 1 : -1;
  }

  updateDying(dt) {
    const t = this.stateTime, H = this.H;
    this.vx *= Math.exp(-4 * dt); this.vy *= Math.exp(-4 * dt);
    this.integrate(dt);
    // 다리가 꺾이며 털썩 주저앉음
    this.deathK = clamp((t - 0.05) / 0.45, 0, 1) ** 2;
    if (this.deathK >= 1 && !this.landed) {
      this.landed = true; SFX.bodyFall(this.x, true); this.world.camera.shake(4);
      FX.dust(this.world.particles, this.x, this.y, 10, 1.2);
    }
    if (!this.ghosted && t > 0.7) {
      this.ghosted = true;
      FX.ghost(this.world.particles, this.x + this.facing * 0.3 * H, this.y, 0.6 * H, this.def.colors.body, this.variance.scale * 1.3);
    }
    if (t > 2.8) this.alpha = Math.max(0, 1 - (t - 2.8) / 0.8);
    if (t > 3.6) this.remove = true;
    this.computePose(dt);
  }

  stepA() { return (0.13 + 0.17 * this.runK) * this.H; }

  // 발 위치 (로컬, 앞 = +x): 디딤 구간엔 +A → -A 직선, 들 때는 곡선으로 앞으로
  foot(id) {
    const H = this.H, L = LEGS[id], d = this.def;
    const speed = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    const amp = clamp(speed / 25, 0, 1), A = this.stepA() * amp;
    const off = PH_WALK[id] * (1 - this.runK) + PH_RUN[id] * this.runK;
    const ph = (this.phase - off + 1) % 1;
    let x, lift = 0;
    if (ph < BETA) x = lerp(A, -A, ph / BETA);
    else { const k = (ph - BETA) / (1 - BETA); x = lerp(-A, A, 0.5 - 0.5 * Math.cos(Math.PI * k)); lift = Math.sin(Math.PI * k) * (0.1 + 0.16 * this.runK) * H * amp; }
    x += L.home * H;
    // 노려볼 때 앞발로 땅 긁기
    if (this.state === 'aim' && id === 'FN') { const s = Math.sin(this.stateTime * 11); x += s * 0.14 * H; lift = Math.max(lift, Math.max(0, Math.cos(this.stateTime * 11)) * 0.07 * H); }
    return [x, (L.near ? 0.03 : -0.03) * H - lift];
  }

  // 몸 변환: 어깨 아래(피벗) 기준 숙임/쳐들기 + 들썩임
  computePose(dt) {
    const H = this.H, P = this.P, d = this.def, st = this.state, ts = this.stateTime;
    const speed = Math.hypot(this.vx, this.vy);
    const runK = clamp(speed / d.chargeSpeed, 0, 1);
    let pitch = 0;                                  // +: 머리 숙임
    if (st === 'aim') pitch = 0.1 + 0.03 * Math.sin(ts * 18);
    else if (st === 'charge') pitch = 0.13 + 0.03 * Math.sin(this.time * 16);
    else if (st === 'brake') pitch = -0.05;
    else if (st === 'windup') pitch = 0.16 * ease(ts / d.windup);
    else if (st === 'strike') pitch = lerp(0.16, -0.22, clamp(ts / d.strike, 0, 1));
    else if (st === 'recover') pitch = lerp(-0.22, 0, ease(ts / d.recover));
    else if (st === 'rest') pitch = 0.04 * Math.sin(ts * 9) * Math.max(0, 1 - ts);
    const p = this.sPitch.update(dt, pitch);
    const bob = this.sBob.update(dt, 0);
    P.pitch = p * 0.6;
    P.dy = clamp(bob * 0.5, -0.05 * H, 0.05 * H) + 0.02 * H * this.runK + this.deathK * 0.3 * H;
    P.roll = this.deathK * 0.1;
    const c = Math.cos(P.pitch), s = Math.sin(P.pitch), py = -0.6 * H;
    P.tb = (x, y) => { const X = x * H, Y = y * H - py; return [X * c - Y * s, X * s + Y * c + py + P.dy]; };
    // 다리 IK (로컬)
    P.legs = {};
    for (const id in LEGS) {
      const L = LEGS[id];
      const [rx, ry] = P.tb(L.root[0], L.root[1]);
      let [fx, fy] = this.foot(id);
      if (this.deathK) { fx = lerp(fx, L.root[0] * H + (L.front ? 0.12 : -0.12) * H, this.deathK); fy = lerp(fy, -0.02 * H, this.deathK); }
      const l1 = (L.front ? 0.33 : 0.35) * H, l2 = (L.front ? 0.31 : 0.31) * H;
      const o = solve2(rx, ry, fx, fy, l1, l2, L.front ? -1 : 1, {});
      P.legs[id] = { r: [rx, ry], k: [o.jx, o.jy], f: [o.ex, o.ey], front: L.front };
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
    ctx.globalAlpha = 0.16 * this.alpha;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(this.x + ox + this.facing * 0.1 * H, this.y + oy, 1.15 * H, 0.12 * H, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  draw(ctx, a) {
    const { ox, oy } = this.interp(a);
    const P = this.P, H = this.H, c = this.def.colors;
    const W = this.flash > 0;
    const col = (k) => (W ? '#fff' : c[k]);
    const T = (pts) => pts.map(([x, y]) => P.tb(x, y));
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy);
    ctx.scale(this.facing, 1);
    if (P.roll) ctx.rotate(-P.roll);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    // 먼 다리 (어둡게)
    for (const id of ['FF', 'HF']) {
      poly(ctx, legShape(P.legs[id], H), 0.025 * H);
      ctx.fillStyle = col('far'); ctx.fill(); ctx.lineWidth = 1.8; ctx.strokeStyle = OUT; ctx.stroke();
    }
    const body = T(BODY), ear = T(EAR), legsN = [legShape(P.legs.FN, H), legShape(P.legs.HN, H)];
    // 한 실루엣: 외곽선 먼저, 채우기 나중
    ctx.strokeStyle = OUT; ctx.lineWidth = 3.6;
    for (const s of [body, ear]) { poly(ctx, s, 0.05 * H); ctx.stroke(); }
    for (const s of legsN) { poly(ctx, s, 0.025 * H); ctx.stroke(); }
    ctx.fillStyle = col('body');
    for (const s of [body, ear]) { poly(ctx, s, 0.05 * H); ctx.fill(); }
    // 배 쪽 그늘
    if (!W) {
      ctx.save(); poly(ctx, body, 0.05 * H); ctx.clip();
      const [b0x, b0y] = P.tb(-1.3, -0.42), [b1x, b1y] = P.tb(0.0, -0.52), [b2x, b2y] = P.tb(0.62, -0.44);
      ctx.globalAlpha = 0.45; ctx.fillStyle = c.far;
      ctx.beginPath(); ctx.moveTo(b0x, b0y); ctx.quadraticCurveTo(b1x, b1y, b2x, b2y); ctx.lineTo(b2x, H); ctx.lineTo(b0x, H); ctx.fill();
      ctx.restore();
    }
    // 가까운 다리: 몸 위에 얹고 윤곽은 배 아래쪽만
    const cut = P.tb(0, -0.6)[1];
    for (const s of legsN) {
      poly(ctx, s, 0.025 * H); ctx.fillStyle = col('body'); ctx.fill();
      if (!W) { ctx.save(); poly(ctx, s, 0.025 * H); ctx.clip(); ctx.globalAlpha = 0.35; ctx.fillStyle = c.far; ctx.fillRect(-2 * H, -0.34 * H + P.dy * 0.3, 4 * H, H); ctx.restore(); }
      ctx.save(); ctx.beginPath(); ctx.rect(-2 * H, cut, 4 * H, 2 * H); ctx.clip();
      poly(ctx, s, 0.025 * H); ctx.lineWidth = 1.8; ctx.strokeStyle = OUT; ctx.stroke(); ctx.restore();
    }
    // 콧구멍
    const [nx, ny] = P.tb(1.235, -0.335);
    ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(nx, ny, 0.05 * H, 0.024 * H, -0.6 + P.pitch, 0, Math.PI * 2); ctx.fill();
    // 귀 안쪽
    poly(ctx, T(EAR_IN), 0.01 * H); ctx.fillStyle = col('far'); ctx.fill();
    // 꼬리
    const [t0x, t0y] = P.tb(-1.0, -0.85), [t1x, t1y] = P.tb(-1.08, -0.6);
    const wag = Math.sin(this.time * 3) * 0.03 * H;
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(t0x, t0y); ctx.lineTo(t1x + wag, t1y); ctx.stroke();
    // 뿔
    ctx.lineWidth = 1.7; ctx.strokeStyle = OUT; ctx.fillStyle = col('horn');
    for (const h of [HORN1, HORN2]) { poly(ctx, T(h), 0.01 * H); ctx.fill(); ctx.stroke(); }
    // 눈: 흰자 + 앞쪽 검은자, 윗부분 일자로 잘린 매서운 눈매 (고릴라와 같은 방식)
    const [ex, ey] = P.tb(0.8, -0.52);
    ctx.save(); ctx.translate(ex, ey); ctx.rotate(P.pitch);
    ctx.save(); ctx.beginPath();
    ctx.moveTo(-0.07 * H, -0.055 * H); ctx.lineTo(0.07 * H, -0.015 * H); ctx.lineTo(0.08 * H, 0.07 * H); ctx.lineTo(-0.08 * H, 0.07 * H); ctx.closePath(); ctx.clip();
    ctx.beginPath(); ctx.ellipse(0, 0, 0.055 * H, 0.042 * H, 0, 0, Math.PI * 2); ctx.fillStyle = W ? '#fff' : '#f1ede4'; ctx.fill();
    ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(0.02 * H, 0.006 * H, 0.024 * H, 0.03 * H, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(0, 0, 0.055 * H, 0.042 * H, 0, 0, Math.PI * 2); ctx.lineWidth = 1.3; ctx.stroke();
    ctx.restore();
    const mad = this.charging || this.attacking ? 0.012 * H : 0;
    ctx.strokeStyle = W ? '#999' : '#24201d'; ctx.lineWidth = 2.0;
    ctx.beginPath(); ctx.moveTo(-0.065 * H, -0.055 * H - mad); ctx.lineTo(0.065 * H, -0.02 * H + mad); ctx.stroke();
    ctx.restore();
    // 입
    const [m0x, m0y] = P.tb(1.33, -0.25), [m1x, m1y] = P.tb(1.2, -0.24);
    ctx.lineWidth = 1.3; ctx.strokeStyle = OUT; ctx.beginPath(); ctx.moveTo(m0x, m0y); ctx.lineTo(m1x, m1y); ctx.stroke();
    ctx.restore();
  }

  drawDebug(ctx) {
    const H = this.H;
    ctx.fillStyle = '#333'; ctx.font = '10px system-ui';
    ctx.fillText(`${Math.ceil(this.hp)} ${this.state}`, this.x - 14, this.y + 14);
    if (this.state === 'charge') {
      ctx.strokeStyle = 'rgba(200,80,40,.5)'; ctx.beginPath(); ctx.moveTo(this.x, this.y);
      ctx.lineTo(this.x + Math.cos(this.heading) * 3 * H, this.y + Math.sin(this.heading) * 3 * H); ctx.stroke();
    }
  }
}

// 굵은 기둥 다리: 뿌리(몸 안) → 무릎 → 넓적한 발
function legShape(L, H) {
  const [rx, ry] = L.r, [kx, ky] = L.k, [fx, fy] = L.f;
  const n = (ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; };
  const [n1x, n1y] = n(rx, ry, kx, ky), [n2x, n2y] = n(kx, ky, fx, fy);
  const nkx = (n1x + n2x) / 2, nky = (n1y + n2y) / 2;
  const wr = (L.front ? 0.2 : 0.23) * H, wk = 0.125 * H, wf = 0.11 * H, foot = 0.15 * H;
  return [
    [rx + n1x * wr, ry + n1y * wr], [kx + nkx * wk, ky + nky * wk], [fx + n2x * wf, fy + n2y * wf - 0.06 * H],
    [fx - foot, fy], [fx + foot, fy],
    [fx - n2x * wf, fy - n2y * wf - 0.06 * H], [kx - nkx * wk, ky - nky * wk], [rx - n1x * wr, ry - n1y * wr],
  ];
}
function poly(ctx, pts, r) {
  if (r < 0.03 * 60) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); return; }
  const n = pts.length, m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  ctx.beginPath();
  const s = m(pts[n - 1], pts[0]); ctx.moveTo(s[0], s[1]);
  for (let i = 0; i < n; i++) { const b = pts[i], c = m(b, pts[(i + 1) % n]); ctx.arcTo(b[0], b[1], c[0], c[1], r); }
  ctx.closePath();
}

function drawFlyingShield(ctx, p, x, y) {
  // 공중에선 빙글빙글, 바닥에 멈추면 옆으로 납작하게 누움
  const H = p.H;
  if (p.z === 0 && p.vz === 0) {
    if (!p.flat) { p.flat = true; p.rot = Math.PI / 2 * (Math.sin(p.rot) >= 0 ? 1 : -1); }
    p.rotVel = 0;
  }
  ctx.save(); ctx.translate(x, y - (p.flat ? 0.1 * H : 0.25 * H)); ctx.rotate(p.rot);
  drawShield(ctx, 0, 0, 0, H, false, p.colors);
  ctx.restore();
}
