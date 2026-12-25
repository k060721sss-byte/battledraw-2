import { Unit } from './Unit.js';
import { matchup } from '../core/Matchup.js';
import { Spring } from '../anim/Spring.js';
import { solve2 } from '../anim/IK.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, separation, isFoe, touchR, effR } from '../ai/Steering.js';
import { skyWait, swat } from '../ai/Sky.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';
import { drawShield } from './Tanker.js';
import { View, K } from '../anim/View.js';
import { hull } from '../anim/Hull.js';
import { quadProj } from '../anim/Quad.js';
const SW = { x: 0, y: 0, run: false };
const NEAR = [];   // chargeHits 후보 목록 재사용

const OUT = '#1a1a1a';
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 };
const ease = (k) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(k, 0, 1));
const angDiff = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a));

// 몸 실루엣 (시안 v4). 단위: H(어깨 높이), 앞 = +x, 위 = -y, 원점 = 발밑. 뒤쪽(x<0)은 0.85배
const sx = (x) => (x < 0 ? x * 0.85 : x);
// 몸통과 머리를 나눔: 머리는 목(HP)을 축으로 스프링 따라 따로 끄덕임. 겹치는 부분은 한 실루엣으로 합쳐 그림
const TORSO = [[-1.2, -.72], [-1.12, -.92], [-.95, -1.0], [-.6, -.95], [-.25, -.93], [.1, -1.02], [.28, -1.07], [.45, -1.0], [.62, -.86],
  [.7, -.6], [.6, -.42], [.45, -.36], [.1, -.27], [-.4, -.28], [-.8, -.35], [-1.08, -.48]].map(([x, y]) => [sx(x), y]);
const HEAD = [[.48, -.97], [.6, -.86], [.82, -.66], [1.02, -.55], [1.22, -.45], [1.33, -.36], [1.34, -.22], [1.24, -.17], [1.0, -.22],
  [.78, -.34], [.6, -.42], [.44, -.52]];
const HP = [.56, -.7];
// 도형 조합용 조절점 (고릴라와 같은 방식: 점을 꼭짓점 삼아 매끈한 곡선으로 이음)
const TORSO2 = [[-1.0, -.5], [-1.06, -.94], [-.72, -1.04], [-.1, -.98], [.34, -1.24], [.76, -1.0], [.72, -.5], [.32, -.3], [-.4, -.28], [-.86, -.33]];
const HEAD2 = [[.38, -1.0], [.74, -.9], [1.1, -.62], [1.48, -.44], [1.48, -.1], [1.12, -.04], [.72, -.24], [.4, -.38]];
const EAR2 = [[.46, -.9], [.48, -1.22], [.64, -1.2], [.66, -.9]];                                  // 머리 회전축 (목)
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
function stateTimeLow(u) { return u.stateTime < 0.04; }
export class Rhino extends Unit {
  constructor(world, x, y) {
    super(world, 'rhino', x, y);
    const H = (this.H = this.def.height * this.variance.scale);
    this.phase = Math.random();
    this.runK = 0;
    const s = this.def.spring;
    this.sBob = new Spring(s.f, s.z);
    this.sPitch = new Spring(s.f * 0.8, s.z);
    this.sHead = new Spring(s.f * 1.5, 0.35);
    this.cooldown = rnd(0.3, 1.0);
    this.heading = this.facing > 0 ? 0 : Math.PI;
    this.hitSet = new Set();
    this.deathK = 0; this.ghosted = false; this.landed = false;
    this.P = {};
    this.view = new View(this.facing, 0.92);   // 몸이 길어 완전 정면까진 돌리지 않음
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }
  get charging() { return this.state === 'aim' || this.state === 'charge' || this.state === 'brake' || this.state === 'rest'; }
  // 열 게이지가 차면: 하던 돌진·공격을 멈추고 식히러 감 (ai/Burn.js fireHit에서 호출)
  startCool() { this.coolT = this.def.coolTime; this.hitSet?.clear(); if (this.charging) { this.vx *= 0.15; this.vy *= 0.15; }   // 돌진하다 열 차면 몸에 박힌 채 다리만 구르지 않게 속도 정리
    if (this.charging || this.attacking) this.setState('idle'); }
  setStateKeep(s) { if (this.state !== s) this.setState(s); }

  // 보는 방향: 돌진은 달리는 쪽, 겨눌 땐 목표, 그 밖엔 걷는 쪽
  turn(dt) {
    const v = this.view, t = this.target && this.target.alive ? this.target : null, st = this.state, sp = Math.hypot(this.vx, this.vy);
    if (st === 'charge') v.look(dt, Math.cos(this.heading), Math.sin(this.heading) * 0.75, 7);
    else if (st === 'brake' || st === 'rest' || st === 'hit') v.to(dt, v.t, 7);
    else if (t && !(this.coolT > 0) && (this.attacking || st === 'aim' || sp < 8 || Math.hypot(t.x - this.x, t.y - this.y) < 3 * this.H)) {
      const dx = t.x - this.x;      // 바짝 붙은 적 때문에 휙휙 돌지 않게 앞뒤 거리를 넉넉히
      v.look(dt, this.facing * Math.max(dx * this.facing, this.attacking ? 1.1 * this.H : 0.5 * this.H), t.y - this.y, 7);
    } else if (sp > 8) v.look(dt, this.vx, this.vy, 7);
    else v.to(dt, v.t, 7);
  }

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

    if (this.coolT > 0 && st !== 'hit') {
      // 열이 차서 불에서 멀어짐: 불 쪽 반대로 걸어가 식힌 뒤 복귀
      this.coolT -= dt;
      if (this.coolT <= 0 && this.heat > 0.35) this.coolT = 0.3;
      const src = this.heatSrc && this.heatSrc.alive ? this.heatSrc : t;
      let ax = src ? this.x - src.x : -this.facing, ay = src ? (this.y - src.y) * 1.2 : 0;
      const b = this.world.bounds, m = 2 * H;
      if ((this.x < b.x0 + m && ax < 0) || (this.x > b.x1 - m && ax > 0)) ax = -ax * 0.3;   // 벽에 몰리면 덜 가고 옆으로
      if ((this.y < b.y0 + m && ay < 0) || (this.y > b.y1 - m && ay > 0)) ay = -ay;
      if (Math.abs(ay) < 0.2 * Math.abs(ax)) ay = (this.y < (b.y0 + b.y1) / 2 ? 1 : -1) * 0.3 * Math.abs(ax);
      const l = Math.hypot(ax, ay) || 1;
      dvx = (ax / l) * d.coolSpeed * vs; dvy = (ay / l) * d.coolSpeed * vs * 0.75; acc = d.accel * 1.5;
      this.facing = Math.sign(dvx) || this.facing;
      if (this.charging || this.attacking) this.setState('idle');
      if (this.coolT <= 0) { this.heatSrc = null; this.cooldown = Math.max(this.cooldown, 0.6); }
    } else if (st === 'charge') {
      // 직선 돌진: 목표 쪽으로 아주 천천히만 꺾임
      if (t && !this.hitSet.has(t)) {
        const want = Math.atan2((t.y - this.y) * 1.2, t.x - this.x);
        const ax = (t.x - this.x) * Math.cos(this.heading) + (t.y - this.y) * Math.sin(this.heading);
        const dg = t.dg && t.dg.delay <= 0 && (t.dg.mode === 'side' || t.dg.mode === 'late');   // 옆으로 피하는 상대는 못 따라감(직진 고정)
        if (ax > 0.3 * H && !dg) this.heading += clamp(angDiff(this.heading, want), -d.turnRate * dt, d.turnRate * dt);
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
      if (Math.random() < 0.5) FX.dust(this.world.particles, this.x + this.view.gx(0.4 * H), this.y + this.view.gy(0.4 * H), 1, 0.7);
      if (Math.hypot(this.vx, this.vy) < 15) { this.setState('rest'); this.sPitch.impulse(1.5); }
    } else if (st === 'rest') {
      acc = d.decel;
      if (this.stateTime > d.restTime) { this.cooldown = d.cooldown * this.variance.cooldown; this.setState('idle'); }
    } else if (st === 'aim') {
      // 멈춰서 땅을 긁으며 노려봄
      acc = d.decel;
      if (t) { this.facing = Math.sign(t.x - this.x) || this.facing; }
      if (this.stateTime % 0.3 < dt) { FX.dust(this.world.particles, this.x + this.view.gx(0.2 * H), this.y + this.view.gy(0.2 * H), 2, 0.5); }
      if (this.stateTime > d.aimTime * (this.chargeId > 1 ? 0.8 : 1)) {   // 첫 돌진 이후(전투 중)엔 준비 20% 단축
        if (t) this.heading = Math.atan2((t.y - this.y) * 1.2, t.x - this.x);
        this.facing = Math.sign(Math.cos(this.heading)) || this.facing;
        this.chargeDist = 0; this.hitSet.clear(); this.hornCount = 0; this.aimX = t ? t.x : this.x + this.facing * 4 * H;
        this.chargeLimit = Math.max(d.chargeMax * H, (t ? Math.hypot(t.x - this.x, t.y - this.y) : 0) + 3 * H);
        this.setState('charge');
        SFX.rhinoCharge(this.x);
      }
    } else if (this.attacking) {
      acc = d.decel;
      // 근접 들이받기: 뒤로 물러났다가(windup) 짧게 돌진(strike) 후 미끄러짐
      if (st === 'windup') {
        if (this.stateTime < d.windup * 0.75) { dvx = -this.facing * d.backSpeed * vs; acc = d.accel * 3; }
        if (this.stateTime % 0.12 < dt) FX.dust(this.world.particles, this.x + this.view.gx(0.2 * H), this.y + this.view.gy(0.2 * H), 1, 0.4);
      } else if (st === 'strike') {
        dvx = this.facing * d.lungeSpeed * vs;
        if (t) dvy = clamp((t.y - this.y) * 4, -60, 60);
        acc = d.accel * 6;
      }
      // 공격 준비 중엔 목표 쪽을 계속 바라봄 (뒤로 돌아간 적에게 헛방 방지)
      if (t && st === 'windup') this.facing = Math.sign(t.x - this.x) || this.facing;
    } else if (st !== 'hit' && t) {
      const dx = t.x - this.x, dy = t.y - this.y;
      const dist = Math.hypot(dx, dy * 1.4), l = Math.hypot(dx, dy) || 1;
      const reach = d.range * H + touchR(this, t);   // 몸 반경 + 상대 반경 + 뿔 거리
      this.facing = Math.sign(dx) || this.facing;
      if (skyWait(this, t, SW)) { const k = d.speed * vs * (SW.run ? 2.6 : 1.2); dvx = SW.x * k; dvy = SW.y * k; if (SW.run) acc = d.accel * 1.6; }   // 하늘의 독수리: 노려보다가 내려앉으면 달려듦 (ai/Sky.js)
      else if (t.alt > 14) {   // 하늘에 뜬 목표(드래곤)엔 돌진·들이받기가 안 닿음: 멀뚱히 서지 말고 쫓아가서 내려앉을 자리 밑에서 기다림
        if (Math.abs(dx) > 1.3 * H || Math.abs(dy) > 0.8 * H) { dvx = (dx / l) * d.speed * vs * 1.6; dvy = (dy / l) * d.speed * vs * 1.6; }
      }
      else if (this.cooldown <= 0 && dist > d.chargeMin * H && dist < d.chargeRange * H) { this.chargeId = (this.chargeId || 0) + 1; this.setState('aim'); }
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
    if (s2 === 'windup' && ts >= d.windup) { this.setState('strike'); this.sHead.impulse(-4); }
    else if (s2 === 'strike' && this.sky && ts >= d.strike * 0.35 && this.hornAt(this.sky)) { this.sky.tossUp = true; swat(this, d.damage * 1.5, 2.4 * H); }
    else if (s2 === 'strike' && ts >= d.strike) { this.gore(); this.toss = false; this.sky = null; this.setState('recover'); }
    else if (s2 === 'recover' && ts >= d.recover) { this.cooldown = d.goreCooldown * this.variance.cooldown; this.setState('idle'); }
    else if (s2 === 'hit' && ts >= Math.max(0.3, this.stunDur || 0)) { this.stunDur = 0; this.setState('idle'); }

    this.turn(dt);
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
      this.sHead.impulse(0.8 + 1.5 * this.runK);
      if (this.runK > 0.4) {
        FX.dust(this.world.particles, this.x + this.view.gx(0.4 * H), this.y + this.view.gy(0.4 * H) + 0.03 * H, 2, 0.8);
        SFX.rhinoStep(this.x); this.world.camera.shake(0.8);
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
    // 판정은 화면에 그려진 모습 기준: 가로(facing)·세로(발 깊이 y)로 보고, 뿔끝은 현재 자세(머리 숙임/몸 기울기)의 실제 위치를 씀
    const f = this.facing, c = f, s = 0, v = this.view;   // 앞(v.c, v.n) 기준: 비스듬히 달리면 판정 상자도 몸과 같이 돌아감
    const speed = Math.hypot(this.vx, this.vy);
    if (speed < d.chargeSpeed * 0.15) return;
    const pow = clamp(speed / d.chargeSpeed, 0.4, 1);
    const tip = Math.max(0.6 * H, this.P.th(1.36, -0.42)[0]);
    let stopped = false, horn = 0, side = 0, heavy = null;
    // 몸 주변(뿔끝·옆구리 판정 범위 + 여유)만 검사
    for (const o of w.near(this.x, this.y, Math.max(tip, 0.9 * H) + 1.2 * H, NEAR)) {
      if (o === this || !o.alive || !isFoe(this, o) || this.hitSet.has(o) || o.alt > 52) continue;   /* 돌진하는 뿔은 낮아서 갓 떠오른 독수리까지만 */   // 공중(드래곤)은 안 닿음
      const ox = o.x - this.x, oy = o.y - this.y, ax = ox * v.c + (oy / K) * v.n, dy = (oy * v.c - ox * v.n * K) * f, al = Math.abs(dy);
      const hw = d.hornW * H + o.radius * ((o.def.stretchX || 1) > 1 ? 0.9 : 0.3), sw = d.sideW * H + o.radius * ((o.def.stretchX || 1) > 1 ? 0.9 : 0.3);
      // 뿔끝이 상대 몸에 닿았나 / 몸통이 스치나(뿔 지난 뒤 몸 옆구리)
      const ex = (o.def.stretchX || 1) > 1 ? effR(this, o) * 0.7 : o.radius * 0.5;   // 몸이 긴 상대(드래곤)는 충돌 타원 끝에서 막히므로 뿔 닿는 범위를 그만큼 늘림
      const inHorn = al < hw && ax > 0.55 * H && ax < tip + ex;
      const inSide = al < sw && ax > -0.9 * H && ax < tip + ex;
      if (!inHorn && !inSide) continue;
      const lat = dy;
      this.hitSet.add(o);
      const sd = Math.sign(lat) || (Math.random() < 0.5 ? -1 : 1);
      // 날렵한 유닛(들개)은 마지막 순간 펄쩍 뛰어 비킬 때가 있음
      const ev = o.def.rhinoEvade;
      if (ev && o.state !== 'hit' && o.evadeRhino && Math.random() < (inHorn ? ev[0] : ev[1])) { o.evadeRhino(sd, c, s); continue; }
      const human = o.type === 'soldier' || o.type === 'viking' || o.type === 'tanker' || o.type === 'ballista' || o.type === 'grenadier' || o.type === 'soulmage';
      o.freeze = 3;
      if (inHorn) {
        // 뿔 정면
        horn++;
        const kx = c - s * sd * 0.35, ky = s + c * sd * 0.35;
        if (o.type === 'tanker') {
          const had = o.shieldOn;
          if (had) this.flingShield(o, sd);
          if (!had || Math.random() < d.tankerKill) o.takeHit(o.hp + 999, kx, ky * 2, d.chargeKillKnock * pow);   // 즉사: 크게 날아감
          else { o.takeHit(d.sideDamage, kx, ky * 2, d.chargeKnock * pow * 0.6); if (o.alive) o.stun?.(d.tankerStun); }
        } else if (human) {
          o.takeHit(o.hp + 999, kx, ky * 2, d.chargeKillKnock * pow);   // 즉사: 크게 날아감
        } else {
          o.takeHit(d.chargeDamage * matchup('rhino', o.type) * pow * rnd(0.9, 1.1), kx, ky * 2, d.chargeKnock * pow);
          if (o.alive && o.type !== 'ape') o.stun?.(d.chargeStun);
          if ((o.def.mass ?? 1) >= d.stopMass) stopped = true;
          if ((o.def.mass ?? 1) >= 10) { heavy = o; o.freeze = 7; }
        }
      } else {
        // 몸통 옆: 옆으로 튕겨냄
        side++;
        const kx = c * 0.4 - s * sd, ky = s * 0.4 + c * sd;
        if (o.type === 'tanker' && o.shieldOn) o.blocked = false;
        o.takeHit(d.sideDamage * (0.7 + 0.3 * pow), kx, ky * 2, d.sideKnock * pow);
        if (o.alive && o.type !== 'ape') o.stun?.(d.sideStun);
        if ((o.def.mass ?? 1) >= d.stopMass * 1.5) stopped = true;
      }
    }
    if (!horn && !side) return;
    const big = heavy && horn;   // 드래곤처럼 아주 무거운 상대를 정면으로 받음: 묵직한 타격감
    this.hornCount = (this.hornCount || 0) + horn;
    const bx = this.x + v.gx(1.25 * H), by = this.y + v.gy(1.25 * H);
    if (horn) FX.impact(w.particles, bx, by + 0.002, 0.35 * H, H / 30);
    FX.dust(w.particles, bx, by, 3 + horn * 2, 1.1);
    w.camera.shake(big ? 11 : stopped ? 6 : horn ? 4 : 2);
    SFX.rhinoRam(bx, true);
    if (big) {   // 쾅: 큰 섬광 2겹 + 먼지 + 양쪽 멈칫 + 드래곤 몸이 출렁
      FX.impact(w.particles, bx, by + 0.002, 0.5 * H, H / 14); FX.impact(w.particles, bx, by + 0.002, 0.3 * H, H / 22);
      FX.dust(w.particles, bx, by, 10, 1.8); FX.dust(w.particles, heavy.x - this.facing * 0.2 * H, heavy.y, 6, 1.2);
      SFX.rhinoRam(bx, true);
      this.freeze = 7; heavy.sBob?.impulse(0.9); heavy.sHead?.impulse(-this.facing * 14);
    }
    if (horn) { this.freeze = 2; this.sPitch.impulse(-1.5); this.sHead.impulse(-5); }
    // 기세 소모
    const k = Math.pow(d.hornSlow, horn) * Math.pow(d.sideSlow, side);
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

  // 독수리가 덮치기 직전: 뿔을 쳐올림 (ai/Sky.js)
  onDive(e, eta) {
    const d = this.def;
    if (this.charging || this.attacking || this.state === 'hit' || this.cooldown > 0.3 || this.coolT > 0) return false;
    this.target = e; this.retarget = 0.8; this.facing = Math.sign(e.x - this.x) || this.facing;
    this.setState('windup'); this.stateTime = Math.max(0, d.windup + d.strike - Math.max(eta - 0.08, 0.16));
    if (this.stateTime >= d.windup) { this.setState('strike'); this.stateTime = d.strike - Math.max(eta - 0.08, 0.16); this.sHead.impulse(-7); }
    this.toss = true; this.sky = e;
    return true;
  }
  // 치켜든 뿔 끝에 독수리가 닿았는지
  hornAt(e) { return Math.hypot(e.x - this.x - this.view.gx(1.2 * this.H), e.y - this.y - this.view.gy(1.2 * this.H)) < 0.72 * this.H && e.alt < 1.25 * this.H; }
  gore() {
    const d = this.def, H = this.H, w = this.world;
    const tg = this.target && this.target.alive ? this.target : null;
    if (tg && Math.abs(tg.x - this.x) > 0.2 * H) this.facing = Math.sign(tg.x - this.x);   // 타격 직전 목표 쪽으로 재정렬
    const f = this.facing;
    let hit = 0;
    for (const o of w.units) {
      if (o === this || !o.alive || !isFoe(this, o) || o.alt > 34) continue;   // 공중은 안 닿음 (덮치는 독수리는 swat에서)
      const ax = (o.x - this.x) * f, ay = Math.abs(o.y - this.y) * 1.6;
      if (ax > -0.1 * H - o.radius && ax < (d.range + 1.1) * H + touchR(this, o) - this.radius && ay < 0.7 * H + o.radius) {
        const zone = ax < 0 ? d.goreBack : ay > 0.35 * H ? d.goreSide : d.damage;   // 뒤 25 / 옆 30 / 정면 40
        o.takeHit(zone * matchup('rhino', o.type) * rnd(0.9, 1.0), f, (o.y - this.y) * 0.02, d.knock, false, o.x - this.x, o.y - this.y);
        if (o.alive && !o.blocked && o.type !== 'ape') o.stun?.(0.4);
        o.freeze = 3; hit++;
      }
    }
    const bx = this.x + this.view.gx(1.3 * H), by = this.y + this.view.gy(1.3 * H);
    FX.dust(w.particles, bx, by, hit ? 4 : 6, 0.9);
    if (hit) { FX.impact(w.particles, bx, by + 0.002, 0.5 * H, H / 34); this.freeze = 3; w.camera.shake(3.5); }
    SFX.rhinoRam(bx, hit > 0);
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
    this.view.side(dt, this.facing, 9);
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
    else { const k = (ph - BETA) / (1 - BETA); x = lerp(-A, A, 0.5 - 0.5 * Math.cos(Math.PI * k)); lift = Math.sin(Math.PI * k) * (0.09 + 0.09 * this.runK) * H * amp; }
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
    let pitch = 0, head = 0;                        // +: 숙임 (몸통 / 머리 따로)
    if (st === 'aim') { pitch = 0.06; head = 0.12 + 0.06 * Math.sin(ts * 11); }
    else if (st === 'charge') { pitch = 0.08 + 0.02 * Math.sin(this.time * 16); head = 0.16; }
    else if (st === 'brake') { pitch = -0.05; head = -0.12; }
    else if (st === 'windup') { const k = ease(ts / d.windup); pitch = 0.06 * k; head = 0.32 * k; }
    else if (st === 'strike') { const k = clamp(ts / d.strike, 0, 1); pitch = lerp(0.06, -0.08, k); head = this.toss ? lerp(0.2, -0.85, k) : lerp(0.32, -0.5, Math.max(0, (k - 0.55) / 0.45)); }
    else if (st === 'recover') { const k = ease(ts / d.recover); pitch = lerp(-0.08, 0, k); head = lerp(-0.5, 0, k); }
    else if (st === 'rest') { pitch = 0.04; head = 0.14 + 0.1 * Math.sin(ts * 9) * Math.max(0.35, 1 - ts * 0.8); }   // 숨 고르기: 고개 떨구고 헐떡임
    else if (st === 'hit') { pitch = 0.05; head = 0.2 + 0.06 * Math.sin(ts * 6); }                                         // 기절: 고개를 떨군 채 휘청
    else if (this.coolT > 0) head = -0.1 + 0.08 * Math.sin(this.time * 12);                                          // 뜨거워서 고개를 들고 털어 냄
    else if (st === 'dying') { pitch = -0.03 * this.deathK; head = -0.2 * this.deathK; }
    const p = this.sPitch.update(dt, pitch);
    const sp = this.sHead.update(dt, head), tk = (this.tossK = lerp(this.tossK || 0, this.toss && st === 'strike' ? 1 : 0, 1 - Math.exp(-(this.toss ? 26 : 5) * dt)));   // 하늘로 쳐올릴 땐 고개를 빠르게 치켜듦
    P.headA = clamp(lerp(sp, -0.85, tk), -0.85, 0.6);
    const bob = this.sBob.update(dt, 0);
    P.pitch = p * 0.6;
    P.dy = clamp(bob * 0.5, -0.05 * H, 0.05 * H) + 0.02 * H * this.runK + this.deathK * 0.3 * H
      + Math.sin(this.time * 2.2) * 0.008 * H * (1 - this.runK) * (1 - this.deathK);   // 가만히 있을 때 숨쉬기
    P.roll = this.deathK * 0.1;
    const c = Math.cos(P.pitch), s = Math.sin(P.pitch), py = -0.6 * H;
    P.tb = (x, y) => { const X = x * H, Y = y * H - py; return [X * c - Y * s, X * s + Y * c + py + P.dy]; };
    const hc = Math.cos(P.headA), hs = Math.sin(P.headA);
    P.th = (x, y) => { const X = x - HP[0], Y = y - HP[1]; return P.tb(HP[0] + X * hc - Y * hs, HP[1] + X * hs + Y * hc); };
    // 다리 IK (로컬)
    P.legs = {};
    for (const id in LEGS) {
      const L = LEGS[id];
      const [rx, ry] = P.tb(L.root[0], L.root[1]);
      let [fx, fy] = this.foot(id);
      if (this.deathK) { fx = lerp(fx, (L.root[0] + (L.front ? 0.3 : 0.48)) * H, this.deathK); fy = lerp(fy, (L.near ? 0.02 : -0.04) * H, this.deathK); }   // 배를 깔고 다리는 앞으로 접힘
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
    const v = this.view, m = Math.abs(v.n);
    ctx.ellipse(this.x + ox + v.gx(0.1 * H), this.y + oy + v.gy(0.1 * H), (1.15 - 0.25 * m) * H, (0.12 + 0.14 * m) * H, v.c * v.n * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  draw(ctx, a) {
    const { ox, oy } = this.interp(a);
    const P = this.P, H = this.H, c = this.def.colors, v = this.view, n = v.n;
    const W = this.flash > 0, dead = this.state === 'dying' && this.deathK > 0.5;
    const col = (k) => (W ? '#fff' : c[k]);
    const { flat, body: B, head: D, ring, lat } = quadProj(v, H, P.tb, P.th, HP);   // 몸 기준 점 → 화면
    const T = (pts) => pts.map(([x, y]) => B(x, y));
    const sN = 0.38 * lat * v.f, front = n > 0.28, back = n < -0.28;
    // 몸통·머리의 두께 (옆모습에선 윤곽 안에 숨음)
    const torso = [{ t: T(TORSO2), color: col('body') }, { t: ring(B, [[0.42, -0.72, 0.52, 0.32 + 0.04 * lat], [-0.25, -0.64 + 0.02 * lat, 0.6, 0.29 + 0.07 * lat], [-0.78 - 0.08 * lat, -0.67 - 0.03 * lat, 0.5, 0.28 + 0.08 * lat]]), color: col('body') }];
    const ear = (sd) => ({ t: EAR2.map(([x, y]) => D(x, y, 0.28 * sd * lat)), color: col('body') });
    const head = [{ t: HEAD2.map(([x, y]) => D(x, y)), color: col('body') }, { t: ring(D, [[0.65, -0.64, 0.36, 0.18 + 0.07 * lat], [0.99, -0.41, 0.3, 0.17 + 0.05 * lat], [1.28, -0.25, 0.27, 0.13 + 0.04 * lat]]), color: col('body') }];
    const ears = lat > 0.2 ? [ear(-v.f), ear(v.f)] : [ear(0)];
    const leg = (id, color) => {
      const L = P.legs[id], sd = LEGS[id].near ? 1 : -1, dx = 0.09 * sd * lat * H, run = 0.45 * lat * this.runK * (1 - this.deathK);      // 돌진 보폭은 앞·뒤에서 볼 때 줄임 (발이 배 위로 올라가 뭉쳐 보이지 않게)
      const q = (k) => flat(lerp(L[k][0], LEGS[id].home * H, k === 'f' ? run : 0) + dx, L[k][1], sN * sd * H);
      const r = q('r'), k = q('k'), f = q('f'), st = 0.7 * lat;      // 앞·뒤에서 보면 무릎 굽힘이 거의 안 보임
      k[0] = lerp(k[0], (r[0] + f[0]) / 2, st); k[1] = lerp(k[1], (r[1] + f[1]) / 2, st);
      return { t: legPart({ r, k, f, front: L.front }, H, v, lat), color };
    };
    const open = clamp((Math.abs(n) - 0.28) / 0.25, 0, 1);   // 돌아설수록 허벅지 윗선을 지워 몸에서 이어져 내려오게
    const farC = col(lat > 0.45 ? 'body' : 'far');
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy);
    if (P.roll) ctx.rotate(-P.roll * v.c);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    const inner = () => {      // 귀 안쪽 (앞·옆에서만)
      if (back) return;
      ctx.fillStyle = col('far');
      for (const sd of lat > 0.2 ? [-1, 1] : [0]) { smoothPath(ctx, [[.52, -.95], [.53, -1.14], [.6, -1.13], [.61, -.95]].map(([x, y]) => D(x, y, 0.28 * sd * lat))); ctx.fill(); }
    };
    if (front) {               // 얼굴이 이쪽: 뒷다리 → 몸통 → 앞다리 → 머리
      this.drawTail(ctx, B); drawLimbs(ctx, [leg('HF', farC), leg('FF', farC), ...torso], [leg('HN', col('body')), leg('FN', col('body'))], open);
      drawMerged(ctx, [...ears, ...head]); inner(); this.drawFace(ctx, D, W, dead);
    } else if (back) {         // 엉덩이가 이쪽: 머리 → 앞다리 → 몸통 → 뒷다리 → 꼬리
      this.drawFace(ctx, D, W, dead, true); drawMerged(ctx, [...ears, ...head]); this.drawFace(ctx, D, W, dead);
      const both = n < -0.45;      // 많이 돌아서면 엉덩이 아래로 뒷다리 둘 다 보임
      const FN = leg('FN', col('body')), HN = leg('HN', col('body')), HF = leg('HF', farC), FF = leg('FF', farC);
      drawLimbs(ctx, both ? [FF, ...torso] : [FF, HF, ...torso], both ? [FN, HF, HN] : [FN, HN], open); this.drawTail(ctx, B);
    } else {
      // 먼 다리 + 몸통 + 머리 + 귀를 한 실루엣으로 (외곽선 먼저, 채우기 나중)
      drawMerged(ctx, [leg('FF', farC), leg('HF', farC), ...torso, ...ears, ...head]); inner();
      // 가까운 다리: 몸 위에 따로 (고릴라 앞팔다리처럼)
      drawMerged(ctx, [leg('HN', col('body')), leg('FN', col('body'))]);
      this.drawTail(ctx, B); this.drawFace(ctx, D, W, dead);
    }
    ctx.restore();
  }

  drawTail(ctx, B) {
    // 뒤에서 보면 두 뒷다리 사이로 늘어지고 끝에 털 뭉치가 보임
    const wag = Math.sin(this.time * 3) * 0.03, bk = Math.max(0, -this.view.n), s = 0.36 * bk * this.view.f;
    const [x0, y0] = B(-0.92, -0.84 - 0.08 * bk, s), [x1, y1] = B(-1.04 + wag, -0.6 - 0.04 * bk, s + wag * 2 * bk);
    ctx.strokeStyle = OUT; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    if (bk > 0.4) { ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x1 + (x1 - x0) * 0.2, y1 + 0.07 * this.H); ctx.stroke(); }
  }

  // 뿔·콧구멍·눈·입. hornsOnly = 뒷모습에서 머리 뒤에 가려질 뿔만 먼저
  drawFace(ctx, D, W, dead, hornsOnly = false) {
    const H = this.H, P = this.P, v = this.view, n = v.n, c = this.def.colors, near = v.f, lat = Math.min(1, Math.abs(n) * 1.25);
    const horns = () => {      // 어느 쪽에서 봐도 굵기가 남는 원뿔
      ctx.lineWidth = 1.7; ctx.strokeStyle = OUT; ctx.fillStyle = W ? '#fff' : c.horn;
      for (const [q0, q1, tip, r] of [[[1.08, -.52], [1.36, -.42], [1.24, -1.04], 0.15], [[.88, -.66], [1.06, -.58], [.97, -.86], 0.11]]) {
        const m = [(q0[0] + q1[0]) / 2, (q0[1] + q1[1]) / 2], pts = [D(q0[0], q0[1]), D(q1[0], q1[1]), D(tip[0], tip[1])];
        if (lat > 0.1) { pts.push(D(m[0], m[1], r * lat), D(m[0], m[1], -r * lat)); }
        const h = pts.length > 3 ? hull(pts) : pts;
        ctx.beginPath(); ctx.moveTo(h[0][0], h[0][1]); for (let i = 1; i < h.length; i++) ctx.lineTo(h[i][0], h[i][1]); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    };
    if (hornsOnly) { horns(); return; }
    if (n >= -0.28) horns();
    const tilt = (P.pitch + P.headA) * v.c, ink = W ? '#999' : '#24201d', mad = this.charging || this.attacking ? 0.012 * H : 0;
    if (n > -0.28) {
      ctx.fillStyle = OUT;
      for (const sd of n > 0.4 ? [-1, 1] : [near]) {
        const [nx, ny] = D(1.33, -0.28, 0.14 * sd * lat);
        ctx.beginPath(); ctx.ellipse(nx, ny, 0.045 * H * (1 - 0.25 * lat), 0.022 * H, -0.5 * (sd === near ? 1 : -1) * near + tilt, 0, Math.PI * 2); ctx.fill();
      }
    }
    // 눈: 흰자 + 앞쪽 검은자, 윗부분 일자로 잘린 매서운 눈매 (고릴라와 같은 방식)
    {   // 반대쪽 눈은 콧등과 뿔에 가림
      const [ex, ey] = D(0.84, -0.6, 0.29 * near * lat);
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(tilt); ctx.scale(near, 1);
      if (dead) {
        ctx.strokeStyle = ink; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-0.06 * H, -0.01 * H); ctx.quadraticCurveTo(0, 0.035 * H, 0.06 * H, 0); ctx.stroke();
      } else {
      ctx.save(); ctx.beginPath();
      ctx.moveTo(-0.07 * H, -0.055 * H); ctx.lineTo(0.07 * H, -0.015 * H); ctx.lineTo(0.08 * H, 0.07 * H); ctx.lineTo(-0.08 * H, 0.07 * H); ctx.closePath(); ctx.clip();
      ctx.beginPath(); ctx.ellipse(0, 0, 0.055 * H, 0.042 * H, 0, 0, Math.PI * 2); ctx.fillStyle = W ? '#fff' : '#f1ede4'; ctx.fill();
      ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(0.02 * H, 0.006 * H, 0.024 * H, 0.03 * H, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 0, 0.055 * H, 0.042 * H, 0, 0, Math.PI * 2); ctx.lineWidth = 1.3; ctx.strokeStyle = OUT; ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = ink; ctx.lineWidth = 2.0;
      ctx.beginPath(); ctx.moveTo(-0.065 * H, -0.055 * H - mad); ctx.lineTo(0.065 * H, -0.02 * H + mad); ctx.stroke();
      }
      ctx.restore();
    }
    // 입
    if (n > -0.5) {
      const w = 0.17 * near * lat, a = D(1.25, -0.15, w), m = D(1.43, -0.16, w * 0.3);
      ctx.lineWidth = 1.5; ctx.strokeStyle = OUT; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(m[0], m[1]);
      if (n > 0.55) { const b = D(1.3, -0.15, -w); ctx.lineTo(b[0], b[1]); }
      ctx.stroke();
    }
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

export function drawFlyingShield(ctx, p, x, y) {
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

// --- 도형 조합 (고릴라와 같은 방식) ---
function smoothPath(ctx, q) {
  const n = q.length;
  ctx.beginPath();
  ctx.moveTo((q[n - 1][0] + q[0][0]) / 2, (q[n - 1][1] + q[0][1]) / 2);
  for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
  ctx.closePath();
}
// 외곽선을 전부 먼저, 채우기를 나중에 → 겹친 부위 사이 선이 사라져 한 덩어리
function drawMerged(ctx, parts) {
  for (let pass = 0; pass < 2; pass++) for (const p of parts) {
    smoothPath(ctx, p.t);
    if (pass) { ctx.fillStyle = p.color; ctx.fill(); } else { ctx.lineWidth = 3.6; ctx.strokeStyle = OUT; ctx.stroke(); }
  }
}
// 몸통과 다리를 한 덩어리로 그리고, 다리 양옆 선만 안쪽에 그음. open 1이면 허벅지 윗선(둥근 캡)이 사라짐
function drawLimbs(ctx, base, legs, open) {
  drawMerged(ctx, [...base, ...legs]);
  ctx.strokeStyle = OUT; ctx.lineWidth = 3.6;                  // 바깥 반만 보임 (채우기가 안쪽을 덮음)
  for (const { t, color } of legs) {
    const n = t.length, m = (i) => [(t[i % n][0] + t[(i + 1) % n][0]) / 2, (t[i % n][1] + t[(i + 1) % n][1]) / 2];
    const line = (from, to) => {
      const q = m(from); let len = 0, px = q[0], py = q[1]; ctx.beginPath(); ctx.moveTo(px, py);
      for (let i = from + 1; i <= to; i++) { const e = m(i), c = t[i % n]; ctx.quadraticCurveTo(c[0], c[1], e[0], e[1]); len += Math.hypot(e[0] - px, e[1] - py); px = e[0]; py = e[1]; }
      return len;
    };
    line(0, 9); ctx.stroke();                                  // 허벅지 옆 → 발 → 반대쪽 옆
    if (open < 1) { const len = line(9, n) * 1.03, d = len * (1 - open) / 2; ctx.setLineDash([d, len - 2 * d, d, len]); ctx.stroke(); ctx.setLineDash([]); }   // 윗선은 가운데부터 끊김
    smoothPath(ctx, t); ctx.fillStyle = color; ctx.fill();
  }
}
// 굵은 기둥 다리: 뿌리(둥근 캡) → 무릎 → 살짝 넓어지는 뭉툭한 발
function legPart(L, H, v, lat = 0) {
  const [ax, ay] = L.r, [jx, jy] = L.k, [ex, ey] = L.f;
  // 굵은 허벅지 → 가는 발목 → 넓적한 발 (코끼리 발처럼 바닥으로 퍼짐)
  const w = L.front ? [0.36 * H, 0.2 * H, 0.15 * H] : [0.44 * H, 0.21 * H, 0.15 * H];
  w[0] *= 1 + 0.06 * lat; w[1] *= 1 + 0.45 * lat; w[2] *= 1 + 0.35 * lat;      // 앞·뒤에서 보면 허벅지부터 발목까지 고르게 굵은 기둥
  const n = (dx, dy) => { const d = Math.hypot(dx, dy) || 1; return [-dy / d, dx / d]; };
  const n1 = n(jx - ax, jy - ay), n2 = n(ex - jx, ey - jy);
  let nj = [n1[0] + n2[0], n1[1] + n2[1]]; const dj = Math.hypot(nj[0], nj[1]) || 1; nj = [nj[0] / dj, nj[1] / dj];
  const A = [], B = [];
  const add = (x, y, nn, ww) => { A.push([x + nn[0] * ww / 2, y + nn[1] * ww / 2]); B.push([x - nn[0] * ww / 2, y - nn[1] * ww / 2]); };
  add(ax, ay, n1, w[0]); add(jx, jy, nj, w[1]); add(ex, ey - 0.1 * H, n2, w[2]);
  // 발: 발목 아래로 넓게 퍼지고 바닥은 평평, 앞쪽이 조금 더 나옴
  const fb = v.f > 0 ? 0.12 : 0.13, ff = v.f > 0 ? 0.14 : 0.12, dn = 0.012 + 0.015 * Math.abs(v.n);
  const foot = [[ex - fb * H, ey - 0.02 * H], [ex - fb * H, ey + dn * H], [ex + ff * H, ey + dn * H], [ex + ff * H, ey - 0.02 * H]];
  const d0 = Math.hypot(jx - ax, jy - ay) || 1, ux = (ax - jx) / d0, uy = (ay - jy) / d0, r0 = w[0] / 2;
  const cap = [];
  for (let i = 1; i < 6; i++) { const t = (i / 6) * Math.PI, cx = Math.cos(t), sn = Math.sin(t); cap.push([ax + (-n1[0] * cx + ux * sn) * r0, ay + (-n1[1] * cx + uy * sn) * r0]); }
  return [...A, ...foot, ...B.reverse(), ...cap];
}
