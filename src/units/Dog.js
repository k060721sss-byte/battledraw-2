import { Unit } from './Unit.js';
import { charColors } from '../ai/Burn.js';
import { Spring } from '../anim/Spring.js';
import { solve2 } from '../anim/IK.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, separation, isFoe } from '../ai/Steering.js';
import { skyWait } from '../ai/Sky.js';
import { initMorale } from '../ai/Morale.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';
import { RANGED } from '../ai/Guard.js';
import { View } from '../anim/View.js';
import { quadProj } from '../anim/Quad.js';
const SW = { x: 0, y: 0, run: false };

const OUT = '#1a1a1a';
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 };
const fdir = { x: 0, y: 0 };
const dgo = { x: 0, y: 0 };
const kv = { x: 0, y: 0 };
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
    this.kiteK = rnd(0.7, 1.15);
    this.flankSide = Math.random() < 0.5 ? -1 : 1;
    this.deathK = 0; this.ghosted = false; this.landed = false;
    this.jump = 0;
    this.brave = 0; this.loneT = 0; this.loneMode = null;
    initMorale(this);
    this.neverFlee = false;
    this.P = {};
    this.view = new View(this.facing, 1.1);
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }
  get running() { return this.runK > 0.5 && !!this.target; }
  // 좌우 방향은 차이가 작으면 안 바꿈 (바로 위·아래에 있을 때 몸이 파닥파닥 뒤집히는 것 방지)
  faceTo(dx, dead = 0.15) { if (Math.abs(dx) > dead * this.H) this.facing = Math.sign(dx); }
  setStateKeep(s) { if (this.state !== s) this.setState(s); }

  // 근처(packR) 같은 편 들개 수 (자기 포함)
  packCount(r) {
    let n = 1;
    this.world.grid.query(this.x, this.y, r, (o) => { if (o !== this && o.alive && o.type === 'dog' && !isFoe(this, o)) n++; });
    return n;
  }

  // 보는 방향: 덤빌 땐 목표, 달릴 땐 달리는 쪽, 가까이서 서성일 땐 목표를 노려봄
  turn(dt) {
    const v = this.view, H = this.H, st = this.state, sp = Math.hypot(this.vx, this.vy), w = this.loneMode === 'watch' ? this.threat : null;
    const t = w && w.alive ? w : this.target && this.target.alive ? this.target : null;
    if (st === 'hit') { v.to(dt, v.t, 12); return; }
    if (st === 'strike') { v.look(dt, Math.cos(this.leapA), Math.sin(this.leapA) * 0.7, 18); return; }
    const near = t && !this.fleeing && Math.hypot(t.x - this.x, t.y - this.y) < (this.runK > 0.6 ? 1.6 : 4) * H;
    if (t && (this.attacking || near || (sp < 10 && !this.fleeing))) {
      const f = Math.sign(t.x - this.x) || v.f;      // 바짝 붙었을 때 휙휙 돌지 않게 앞뒤 거리를 넉넉히
      v.look(dt, Math.abs(t.x - this.x) < 0.15 * H ? v.f * 0.3 * H : f * Math.max(Math.abs(t.x - this.x), 0.3 * H), t.y - this.y, 12);
    } else if (sp > 10) v.look(dt, this.vx, this.vy, 12);
    else v.to(dt, v.t, 12);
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
      if (this.retarget <= 0 || (this.target && !this.target.alive)) { this.retarget = 0.4; this.target = findTarget(this, this.world.units); this.pickSniper(); }
    }
    this.cooldown -= dt;
    // 무리: 3마리 이상 모여 있으면 사냥 모드 (한 번 달려들면 잠깐 유지)
    const pack = this.packCount(d.packR * H);
    if (pack >= d.packMin) this.packT = d.packHold;
    else this.packT = Math.max(0, (this.packT || 0) - dt);
    // 혼자 남음: 다른 들개에게 합류 → 없으면 거리 벌려 도망 → 멀찍이 경계 → fleeMax 뒤 돌아서 덤빔
    if (this.brave > 0 && !(this.target && this.target.alive && this.target.fleeing)) this.brave -= dt;   // 상대가 도망치는 동안은 계속 쫓음
    const lone = pack < 2 && this.brave <= 0 ? this.loneMove(dt, fdir) : null;
    if (!lone) { this.fleeing = false; this.wasFlee = false; if (pack >= 2) { this.loneT = 0; this.loneMode = null; } }
    if (this.brave > 0) this.packT = Math.max(this.packT, this.brave);
    const hunting = this.packT > 0;

    const t = this.target && this.target.alive ? this.target : null;
    let dvx = 0, dvy = 0, acc = d.accel;
    const st = this.state;

    if (lone && st !== 'hit' && !this.attacking) {
      const sp = lone === 'flee' || lone === 'regroup' ? d.runSpeed : d.speed * 0.45;
      dvx = fdir.x * sp * vs; dvy = fdir.y * sp * vs;
      this.facing = lone === 'watch' ? (Math.sign(this.threat.x - this.x) || this.facing) : (Math.sign(dvx) || this.facing);
    } else if (st === 'windup') {
      acc = d.decel;
      if (t) this.faceTo(t.x - this.x);
    } else if (st === 'strike') {
      // 덤벼들기: 목표 쪽으로 도약
      acc = 4000;
      // 목표에 닿을 만큼만 뛰고, 문 뒤엔 그 자리에 멈춤 (지나쳐 반대편으로 넘어가지 않게)
      const sp = this.bit ? 0 : Math.min(d.leapSpeed, this.leapD / (d.strike * 0.8)) * vs;
      dvx = Math.cos(this.leapA) * sp; dvy = Math.sin(this.leapA) * sp * 0.7;
      if (t && !this.bit) {
        const dx = t.x - this.x, dy = (t.y - this.y) * 1.4;
        if (Math.hypot(dx, dy) < this.radius + t.radius + (this.skyLeap ? 0.9 : 0.35) * H && (!t.airborne || t.low)) this.bite(t);
      }
    } else if (st === 'recover') {
      // 물고 난 뒤 바로 뒤로 빠짐 (붙어 있지 않기)
      acc = d.decel * 1.4;
      if (t) {
        const ax = this.x - t.x, ay = this.y - t.y, al = Math.hypot(ax, ay) || 1;
        const k = 1 - this.stateTime / d.recover;
        dvx = (ax / al) * d.retreatSpeed * k * vs; dvy = (ay / al) * d.retreatSpeed * k * vs * 0.8;
        this.faceTo(t.x - this.x);
      }
    } else if (st !== 'hit' && t) {
      const tdx = t.x - this.x, tdy = t.y - this.y, td = Math.hypot(tdx, tdy * 1.4);
      const reach = d.range * H + this.radius + t.radius;
      const shielded = t.type === 'tanker' && t.shieldOn;
      if (skyWait(this, t, SW)) {   // 하늘의 독수리: 올려다보며 서성이다가 내려앉으면 달려듦 (ai/Sky.js)
        const k = (SW.run ? d.runSpeed : d.speed) * vs; dvx = SW.x * k; dvy = SW.y * k;
        if (!SW.run) { const o = d.speed * 0.35 * vs * this.orbit; dvx += -tdy / (td || 1) * o; dvy += tdx / (td || 1) * o; }
        this.faceTo(tdx);
      } else if (!hunting && td < d.stalkR * H) {
        // 간 보기: 거리를 두고 목표 주위를 맴돎
        const ux = tdx / (td || 1), uy = tdy / (td || 1);
        const rad = (td - d.stalkR * 0.8 * H) / H;
        dvx = (-uy * this.orbit + ux * rad) * d.speed * vs; dvy = (ux * this.orbit + uy * rad) * d.speed * vs;
        this.facing = Math.sign(tdx) || this.facing;
      } else if (shielded) {
        this.flankMove(t, vs, fdir);
        dvx = fdir.x; dvy = fdir.y;
        if (this.kiteMove(t, td, reach, vs, kv)) { dvx += kv.x; dvy += kv.y; }
      } else if (this.surround(t, vs, fdir, dt)) {
        dvx = fdir.x; dvy = fdir.y;
        if (this.kiteMove(t, td, reach, vs, kv)) { dvx += kv.x; dvy += kv.y; }
      } else {
        const l = Math.hypot(tdx, tdy) || 1;
        if (this.cooldown > 0.04 && td < reach * 1.05 + d.kiteGap * H && this.kiteMove(t, td, reach, vs, kv)) {
          // 치고 빠지기: 쿨다운 동안 거리를 벌렸다가 옆으로 서성이며 다시 다가옴
          dvx = kv.x; dvy = kv.y;
          this.faceTo(tdx, 0.05);
        } else if (td > reach) {
          const sp = l > 2.5 * H ? d.runSpeed : d.speed * 1.4;
          dvx = (tdx / l) * sp * vs; dvy = (tdy / l) * sp * vs;
          if (this.sniping) this.avoidShield(sp * vs, tdx / l, tdy / l, fdir) && (dvx = fdir.x, dvy = fdir.y);
          this.facing = Math.sign(dvx) || this.facing;
          if (td < reach * 1.3 && this.cooldown <= 0) this.startWindup(t);
        } else if (this.cooldown <= 0) this.startWindup(t);
        else this.facing = Math.sign(tdx) || this.facing;
      }
    }
    // 코뿔소 돌진 회피: 날렵하게 옆으로 튐 (물려고 뛰어든 중에도 몸 틀어 피함)
    if (st !== 'hit' && this.rhinoDodge(dt, dgo)) {
      if (this.attacking) this.setState('move');
      dvx = dgo.x * d.runSpeed * d.rhinoDodgeK * vs; dvy = dgo.y * d.runSpeed * d.rhinoDodgeK * vs;
      acc = d.accel * 2.2;
      if (Math.abs(dgo.x) > 0.5) this.facing = Math.sign(dgo.x);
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
      this.leapD = tg ? Math.max(0.6 * H, Math.hypot(tg.x - this.x, (tg.y - this.y) * 1.4) - (this.radius + tg.radius) * 0.6 + 0.4 * H) : d.leapSpeed;
      this.bit = false; this.setState('strike'); this.sHead.impulse(-3);
    } else if (s2 === 'strike' && ts >= d.strike * (this.skyLeap ? 1.7 : 1)) { this.skyLeap = false; this.vx *= 0.3; this.vy *= 0.3; this.setState('recover'); this.sBob.impulse(0.3 * this.H); }
    else if (s2 === 'recover' && ts >= d.recover) { this.cooldown = d.cooldown * this.variance.cooldown; this.setState('idle'); }
    else if (s2 === 'hit' && ts >= Math.max(0.25, this.stunDur || 0)) { this.stunDur = 0; this.setState('idle'); }

    this.turn(dt);
    // 걸음 위상
    const speed = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    this.runK = lerp(this.runK, clamp((speed - d.speed) / (d.runSpeed - d.speed), 0, 1), Math.min(1, dt * 6));
    const A = this.stepA(), prev = this.phase;
    this.phase = (this.phase + (speed * BETA) / (2 * A) * dt) % 1;
    const x0 = prev, x1 = this.phase;
    if (speed > 10 && x1 < x0) { this.sBob.impulse((0.15 + 0.5 * this.runK) * H); this.sHead.impulse(0.6 + this.runK); }
    this.computePose(dt);
  }

  // 치고 빠지기 이동: 쿨다운이 줄수록 목표 거리(gap)가 줄어 정확히 공격 시각에 사거리에 닿음 (공격 주기 유지)
  kiteMove(t, td, reach, vs, out) {
    const d = this.def, H = this.H;
    if (this.cooldown <= 0.04 || this.rThreat) return false;
    const gap = Math.min(d.kiteGap * H * this.kiteK, this.cooldown * d.kiteApproach);
    const want = reach + gap;
    const ux = (this.x - t.x), uy = (this.y - t.y), l = Math.hypot(ux, uy) || 1;
    const rx = ux / l, ry = uy / l;
    const err = want - td;                                     // +면 더 벌어져야 함
    if (this.kiteFlip === undefined || this.kiteCd < this.cooldown) this.orbit = Math.random() < 0.5 ? -1 : 1;
    this.kiteCd = this.cooldown;
    const radial = clamp(err / (0.5 * H), -1, 1) * d.retreatSpeed;
    const tang = d.speed * 0.55 * this.orbit * (gap > 0.15 * H ? 1 : 0.3);
    out.x = (rx * radial - ry * tang) * vs; out.y = (ry * radial + rx * tang) * vs * 0.8;
    this.kiteFlip = 1;
    return true;
  }

  // 독수리가 덮치기 직전: 뛰어올라 물기 (ai/Sky.js)
  onDive(e, eta) {
    if (this.attacking || this.state === 'hit' || this.cooldown > 0.2 || this.fleeing) return false;
    this.target = e; this.retarget = 0.8; this.faceTo(e.x - this.x);
    this.leapA = Math.atan2(e.y - this.y, e.x - this.x); this.leapD = Math.max(0.6 * this.H, Math.hypot(e.x - this.x, e.y - this.y) * 0.5);
    this.bit = false; this.skyLeap = true; this.setState('strike'); this.sHead.impulse(-4);
    return true;
  }
  startWindup(t) {
    if (this.rThreat || t.airborne) return;
    this.setState('windup');
    this.faceTo(t.x - this.x);
    this.sTail.impulse(3);
  }

  // 혼자 남았을 때 이동. 반환: 'regroup' | 'flee' | 'watch' | null(덤빔), out = 방향
  loneMove(dt, out) {
    const d = this.def, H = this.H, w = this.world, b = w.bounds;
    // 위협: 가까운 적들 (거리 제곱 반비례 가중)
    let tx = 0, ty = 0, nd = Infinity, near = null;
    for (const o of w.units) {
      if (!o.alive || !isFoe(this, o)) continue;
      const dx = this.x - o.x, dy = (this.y - o.y) * 1.2, dd = Math.hypot(dx, dy) || 1;
      if (dd < nd) { nd = dd; near = o; }
      if (dd < 20 * H) { const k = 1 / (dd * dd); tx += dx * k; ty += dy * k; }
    }
    this.threat = near;
    if (!near) { this.fleeing = false; this.loneT = 0; this.loneMode = null; return null; }
    // 다른 무리 들개가 있으면 그쪽으로 합류
    let ally = null, ad = 30 * H;
    for (const o of w.units) {
      if (o === this || !o.alive || o.type !== 'dog' || isFoe(this, o)) continue;
      const dd = Math.hypot(o.x - this.x, o.y - this.y);
      if (dd < ad) { ad = dd; ally = o; }
    }
    if (ally) {
      this.fleeing = false; this.wasFlee = false; this.loneMode = 'regroup';
      let ax = (ally.x - this.x) / ad, ay = (ally.y - this.y) / ad;
      if (nd < 4 * H) { const tl = Math.hypot(tx, ty) || 1; ax += tx / tl * 0.6; ay += ty / tl * 0.6; }
      const l = Math.hypot(ax, ay) || 1; out.x = ax / l; out.y = ay / l;
      return 'regroup';
    }
    // 혼자 버틴 시간이 차면 돌아서서 덤빔
    this.loneT = (this.loneT || 0) + dt;
    if (this.loneT > d.fleeMax) return this.goBrave();
    // 도망 ↔ 경계 (거리 히스테리시스)
    if (this.loneMode !== 'flee' && nd < d.fleeNear * H) this.loneMode = 'flee';
    else if (this.loneMode === 'flee' && nd > d.fleeSafe * H) this.loneMode = 'watch';
    else if (!this.loneMode || this.loneMode === 'regroup') this.loneMode = nd < d.fleeSafe * H ? 'flee' : 'watch';
    if (this.loneMode === 'watch') {
      this.wasFlee = false;
      // 멀찍이 서서 적을 보며 옆걸음으로 서성임 (거리 유지)
      this.fleeing = false;
      const ux = (near.x - this.x), uy = (near.y - this.y), l = Math.hypot(ux, uy) || 1;
      const rad = clamp((l - d.fleeSafe * 1.1 * H) / (2 * H), -1, 1);
      if (Math.random() < dt * 0.4) this.orbit = -this.orbit;
      out.x = (-uy / l) * this.orbit + (ux / l) * rad; out.y = ((ux / l) * this.orbit + (uy / l) * rad) * 0.6;
      this.wallSlide(out, 1);
      return 'watch';
    }
    // 도망: 위협 반대쪽, 벽은 따라 미끄러짐. 방향은 부드럽게 꺾음 (지그재그 방지)
    this.fleeing = true;
    const tl = Math.hypot(tx, ty) || 1;
    out.x = tx / tl; out.y = ty / tl;
    const m = this.wallSlide(out, 1.8);
    if (m < 0.35 && nd < 3 * H) return this.goBrave();          // 구석에 몰림: 반격
    const want = Math.atan2(out.y, out.x);
    if (this.fleeA === undefined || !this.wasFlee) this.fleeA = want;
    let da = want - this.fleeA; da = Math.atan2(Math.sin(da), Math.cos(da));
    this.fleeA += clamp(da, -d.fleeTurn * dt, d.fleeTurn * dt);
    this.wasFlee = true;
    out.x = Math.cos(this.fleeA); out.y = Math.sin(this.fleeA);
    return 'flee';
  }
  goBrave() {
    this.brave = this.def.braveTime; this.loneT = 0; this.loneMode = null; this.fleeing = false; this.wasFlee = false;
    this.sTail.impulse(4); this.sHead.impulse(-2);
    return null;
  }
  // 벽 근처: 벽 쪽 성분 지우고 벽 따라가게 + 살짝 안쪽으로. 반환: 남은 세기(작으면 구석)
  wallSlide(out, wr) {
    const b = this.world.bounds, R = wr * 2 * this.H;
    const wall = (v) => (v < R ? (R - v) / R : 0);
    const wx = wall(this.x - b.x0) - wall(b.x1 - this.x), wy = wall(this.y - b.y0) - wall(b.y1 - this.y);
    if ((wx > 0 && out.x < 0) || (wx < 0 && out.x > 0)) out.x *= 1 - Math.abs(wx);
    if ((wy > 0 && out.y < 0) || (wy < 0 && out.y > 0)) out.y *= 1 - Math.abs(wy);
    const m = Math.hypot(out.x, out.y);
    out.x += wx * 0.5; out.y += wy * 0.5;
    const l = Math.hypot(out.x, out.y) || 1; out.x /= l; out.y /= l;
    return m;
  }

  // 방패 든 방패병: 방패 줄(앞) 밖으로 비켜서 옆구리·뒤 자리로. 방패병이 돌아서도 반대편까지 가로지르지 않음
  flankMove(t, vs, out) {
    const d = this.def, H = this.H;
    // 방패병이 자주 돌아서므로 '뒤쪽'은 1.2초 이상 그쪽을 볼 때만 바꿈 (우왕좌왕 방지)
    if (this.flankT !== t) { this.bF = t.facing; this.bFT = 0; }
    else if (t.facing !== this.bF) { this.bFT += 1 / 60; if (this.bFT > 1.2) { this.bF = t.facing; this.bFT = 0; } }
    else this.bFT = 0;
    const f = this.bF;
    if (this.flankT !== t) {
      this.flankT = t;
      // 위/아래 쪽은 지금 있는 쪽, 한쪽에 둘 이상 몰리면 반대쪽
      let side = Math.sign(this.y - t.y) || (this.id % 2 ? 1 : -1), n = 0;
      for (const o of this.world.ofType('dog')) if (o !== this && o.alive && o.type === 'dog' && o.flankT === t && o.flankSide === side) n++;
      if (n >= 2) side = -side;
      this.flankSide = side;
      this.slotX = n >= 1 ? rnd(0.6, 0.9) : rnd(0, 0.2);     // 먼저 온 놈은 옆구리, 다음 놈은 대각선 뒤
    }
    const sd = this.flankSide;
    const gx = this.slotX < 0.4 ? t.x + clamp(this.x - t.x, -0.15 * H, 0.15 * H) : t.x - f * this.slotX * H, gy = t.y + sd * (this.slotX > 0.4 ? 0.75 : 1.0) * H;
    const rx = this.x - t.x, ry = this.y - t.y;
    // 방패 앞 줄에 있으면 먼저 옆으로 빠짐
    const inFront = rx * t.facing > 0.3 * H && Math.abs(ry) < 0.9 * H;
    let wx = gx, wy = gy;
    if (inFront) { wx = this.x - f * 0.3 * H; wy = t.y + sd * 1.4 * H; }
    const dx = wx - this.x, dy = wy - this.y, l = Math.hypot(dx, dy);
    const sp = (l > 2.5 * H ? d.runSpeed : d.speed * 1.4) * Math.min(1, l / (0.6 * H) + 0.15) * vs;
    out.x = l > 0.05 * H ? (dx / l) * sp : 0; out.y = l > 0.05 * H ? (dy / l) * sp : 0;
    // 자리 근처: 방패에 안 막히는 각도면 물기
    const td = Math.hypot(rx, ry * 1.4), reach = d.range * H + this.radius + t.radius;
    const bx = -rx / (Math.hypot(rx, ry) || 1);
    if (!inFront && td < reach * 1.15 && this.cooldown <= 0 && bx * t.facing > -0.15) this.startWindup(t);
    if (l > 0.9 * H && Math.abs(dx) > 0.3 * H) this.faceTo(dx); else this.faceTo(t.x - this.x);
  }

  // 포위: 거의 가만히 있는 목표에 3마리 이상 붙으면 둘레에 고르게 나눠 서서 여러 방향에서 물기
  surround(t, vs, out, dt) {
    const d = this.def, H = this.H;
    this.tSpd = lerp(this.tSpd ?? 0, Math.hypot(t.vx || 0, t.vy || 0), Math.min(1, dt * 3));
    if (this.tSpd > d.ringSlow) return false;
    const mates = [];
    for (const o of this.world.ofType('dog')) if (o.alive && o.type === 'dog' && o.target === t && !isFoe(this, o) && !o.fleeing) mates.push(o);
    if (mates.length < d.packMin) return false;
    mates.sort((a, b) => a.id - b.id);
    const n = mates.length;
    if (mates.indexOf(this) < 0) return false;
    // 기준 각: 무리가 처음 몰려온 쪽 (포위가 풀리면 다시 정함)
    const now = this.world.time || this.time;
    if (!t._ring || now - t._ring.t > 1) {
      let cx = 0, cy = 0; for (const o of mates) { cx += o.x; cy += o.y; }
      t._ring = { a: Math.atan2((cy / n - t.y) * 1.4, cx / n - t.x), t: now };
    }
    t._ring.t = now;
    // 자리 배정: 다들 덜 돌아가도록 (가까운 자리끼리 짝). 프레임당 한 번만 계산
    const R0 = t._ring;
    if (R0.f !== now || R0.n !== n) {
      R0.f = now; R0.n = n; R0.slot = new Map();
      const slots = []; for (let i = 0; i < n; i++) slots.push(R0.a + (i - (n - 1) / 2) * (Math.PI * 2 / n));
      const ang = mates.map((o) => Math.atan2((o.y - t.y) * 1.4, o.x - t.x));
      const used = new Array(n).fill(false);
      const dist = (x, y) => Math.abs(Math.atan2(Math.sin(x - y), Math.cos(x - y)));
      // 탐욕 배정: 가장 가까운 (들개, 자리) 쌍부터
      const pairs = [];
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) pairs.push([dist(ang[i], slots[j]), i, j]);
      pairs.sort((p, q) => p[0] - q[0]);
      for (const [, i, j] of pairs) if (!R0.slot.has(mates[i]) && !used[j]) { R0.slot.set(mates[i], slots[j]); used[j] = true; }
    }
    const a = R0.slot.get(this);
    const reach = d.range * H + this.radius + t.radius;
    const rx = this.x - t.x, ry = (this.y - t.y) * 1.4, td = Math.hypot(rx, ry);
    const ca = Math.atan2(ry, rx);
    let da = a - ca; da = Math.atan2(Math.sin(da), Math.cos(da));
    let gx, gy;
    if (Math.abs(da) > 0.5) {
      // 자리까지 목표 둘레를 돌아서 감 (목표를 가로지르지 않음)
      const R = Math.max(reach * 1.4, 1.3 * H), sd = Math.sign(da);
      const ux = rx / (td || 1), uy = ry / (td || 1);
      const rad = clamp((R - td) / H, -1, 1);
      gx = -uy * sd + ux * rad; gy = (ux * sd + uy * rad) / 1.4;
      const l = Math.hypot(gx, gy) || 1, sp = d.runSpeed * vs;
      out.x = gx / l * sp; out.y = gy / l * sp;
      this.faceTo(out.x, 0.05);
    } else {
      const R = reach * 0.9;
      gx = t.x + Math.cos(a) * R - this.x; gy = t.y + Math.sin(a) * R / 1.4 - this.y;
      const l = Math.hypot(gx, gy), sp = (l > 2.5 * H ? d.runSpeed : d.speed * 1.4) * Math.min(1, l / (0.5 * H) + 0.2) * vs;
      out.x = l > 0.05 * H ? gx / l * sp : 0; out.y = l > 0.05 * H ? gy / l * sp : 0;
      this.faceTo(t.x - this.x);
      if (td < reach * 1.2 && this.cooldown <= 0) this.startWindup(t);
    }
    return true;
  }

  // 팀전: 방패병 뒤에 원거리 유닛(defs의 ranged)이 있으면 무리 일부(약 1/3)가 방패병을 돌아 원거리를 노림
  pickSniper() {
    this.sniping = false;
    const t = this.target;
    if (this.team == null || !t || t.type !== 'tanker' || !t.shieldOn || this.id % 3 !== 0) return;
    if (this.packCount(this.def.packR * this.H) < this.def.packMin) return;
    const dir = Math.sign(t.x - this.x) || 1;
    let best = null, bd = 1e9;
    for (const k of RANGED) for (const o of this.world.ofType(k)) {   // 원거리 유닛 전체 (defs의 ranged)
      if (!o.alive || !isFoe(this, o)) continue;
      if ((o.x - t.x) * dir < 0.5 * this.H) continue;                    // 방패병 뒤쪽
      const dd = Math.hypot(o.x - t.x, o.y - t.y);
      if (dd < 10 * t.H && dd < bd) { bd = dd; best = o; }
    }
    if (best) { this.target = best; this.sniping = true; this.retarget = 1.5; }
  }

  // 방패병 앞을 지날 땐 위/아래로 크게 돌아감 (정면 교전 영역 회피)
  avoidShield(sp, ux, uy, out) {
    let ox = ux, oy = uy, hit = false;
    for (const o of this.world.ofType('tanker')) {
      if (!o.alive || o.type !== 'tanker' || !isFoe(this, o)) continue;
      const dx = o.x - this.x, dy = o.y - this.y;
      if (Math.hypot(dx, dy) > 5 * this.H) continue;
      const side = (this.y - o.y) >= 0 ? 1 : -1;
      oy += side * 1.6; hit = true;
    }
    if (!hit) return false;
    const l = Math.hypot(ox, oy) || 1;
    out.x = ox / l * sp; out.y = oy / l * sp;
    return true;
  }

  // 코뿔소 돌진(조준·돌진) 경로에 있으면 옆으로 튐. 반응 빠르고 거의 다 피함
  rhinoDodge(dt, out) {
    const d = this.def, H = this.H;
    // 코뿔소가 여럿이면 가장 위험한(경로 위·가장 가까운) 하나를 봄. 돌진 중이 조준 중보다 우선
    let r = null, best = 1e9, c = 1, s = 0, ax = 0, lat = 0, tg = null;
    for (const o of this.world.ofType('rhino')) {
      if (o.type !== 'rhino' || !o.alive || !isFoe(this, o) || (o.state !== 'aim' && o.state !== 'charge')) continue;
      if (Math.hypot(o.x - this.x, o.y - this.y) > 16 * o.H) continue;
      const t2 = o.target && o.target.alive ? o.target : null;
      const h2 = o.state === 'charge' ? o.heading : (t2 ? Math.atan2((t2.y - o.y) * 1.2, t2.x - o.x) : o.heading);
      const c2 = Math.cos(h2), s2 = Math.sin(h2), rx = this.x - o.x, ry = this.y - o.y;
      const a2 = rx * c2 + ry * s2, l2 = (-rx * s2 + ry * c2) * 1.5, ln = o.def.sideW * o.H + this.radius;
      const inPath = a2 > -1.1 * o.H && Math.abs(l2) < ln * 2.5;
      const score = (inPath ? 0 : 1e5) + (o.state === 'charge' ? 0 : 5e4) + Math.max(0, a2);
      if (score < best) { best = score; r = o; c = c2; s = s2; ax = a2; lat = l2; tg = t2; }
    }
    const g = this.rdg;
    this.rThreat = false;
    if (!r) { this.rdg = null; return false; }
    const lane = r.def.sideW * r.H + this.radius;
    const key = r.id + ':' + (r.chargeId || 0);
    // 돌진 경로 근처면 물려고 뛰어들지 않음 (도약 중엔 못 피하니까)
    // 옆구리에 붙어 물고 있던 들개: 돌진 시작 전에 몸에서 떨어짐
    const flank = ax > -1.1 * r.H && ax < 2 * r.H && Math.abs(lat) < lane * 2.4;
    if (flank || (ax > -0.2 * r.H && Math.abs(lat) < lane * 2.5)) this.rThreat = true;
    if (!g || g.key !== key) {
      // 조준 중엔 목표가 나일 때만 대비, 돌진하면 경로 위 들개 모두
      this.rdg = { key, sd: Math.sign(lat) || (Math.random() < 0.5 ? -1 : 1), delay: g ? rnd(0.02, 0.06) : Math.random() < Math.min(0.15, d.rhinoMiss + 0.02 * this.nearAllies(4 * H)) ? rnd(0.3, 0.45) : rnd(0.03, 0.1) };   // 이미 경계 중이면(다른 코뿔소에서 바뀜) 바로 반응
      return false;
    }
    if (ax < -0.2 * r.H && !flank) return false;                       // 이미 지나감
    if (flank) g.sd = Math.sign(lat) || g.sd;                          // 옆구리면 바깥쪽으로
    // 부딪히기까지 남은 시간으로 판단 (내가 코뿔소 쪽으로 달려가고 있으면 더 일찍)
    const closing = Math.max(60, Math.hypot(r.vx, r.vy) - (this.vx * c + this.vy * s));
    const tti = (ax - 1.7 * r.H) / closing;
    const close = flank || (r.state === 'charge' ? tti < d.rhinoSee : ax < (tg === this ? 4 : 6) * r.H);
    if (!close || (!flank && Math.abs(lat) > lane * 1.7)) { if (Math.abs(lat) > lane * 1.7) g.sd = Math.sign(lat) || g.sd; return false; }
    if (g.delay > 0 && r.state !== 'aim') { g.delay -= dt; return false; }   // 조준(땅 긁기) 중엔 바로 비켜남
    // 맵 끝이라 그쪽으로 못 가면 반대쪽
    const b = this.world.bounds, py = this.y + c * g.sd * 2 * H, px = this.x - s * g.sd * 2 * H;
    if (py < b.y0 || py > b.y1 || px < b.x0 || px > b.x1) { if (Math.abs(lat) < lane * 0.5) g.sd = -g.sd; }
    // 코뿔소 몸 판정은 가로로 긴 상자(몸길이 쪽 x, 폭 좁은 y)라, 옆으로 돌진할 땐 위아래로 빠지는 게 가장 빠름
    if (Math.abs(s) < 0.6) {
      if (!g.jumped || flank || g.sy === undefined) {   // 옆 회피로 먼저 뛰었으면 sy가 없음 → 여기서 정함 (없으면 NaN으로 게임 멈춤)
        const tA = Math.max(0, ax) / Math.max(80, Math.hypot(r.vx, r.vy));
        const py0 = r.y + r.vy * Math.min(tA, 0.6);
        g.sy = Math.sign(this.y - py0) || g.sd;
        if ((g.sy < 0 && this.y < b.y0 + 1.5 * H) || (g.sy > 0 && this.y > b.y1 - 1.5 * H)) g.sy = -g.sy;
      }
      out.x = c * 0.2; out.y = g.sy;
    } else { out.x = -s * g.sd + c * 0.1; out.y = c * g.sd + s * 0.1; }
    const l = Math.hypot(out.x, out.y) || 1; out.x /= l; out.y /= l;
    if (!g.jumped) { g.jumped = true; this.sBob.impulse(-0.3 * H); this.sTail.impulse(2); }
    return true;
  }

  // 코뿔소 몸에 닿기 직전 펄쩍 옆으로 (Rhino에서 호출)
  evadeRhino(sd, c, s) {
    if (this.attacking) this.setState('move');
    this.vx = c * 90 + rnd(-20, 20); this.vy = sd * 260;
    this.sBob.impulse(-0.45 * this.H); this.sTail.impulse(3);
    if (Math.abs(c) > 0.3) this.facing = Math.sign(c);
  }

  nearAllies(r) { let n = 0; this.world.grid.query(this.x, this.y, r, (o) => { if (o !== this && o.alive && !isFoe(this, o)) n++; }); return n; }

  // 물기: 뒤에서 물면 방패에 안 막힘 (공격 방향 = 들개 → 목표)
  bite(t) {
    const d = this.def, H = this.H;
    this.bit = true;
    const dx = t.x - this.x, dy = t.y - this.y, l = Math.hypot(dx, dy) || 1;
    t.takeHit(d.damage * (t.type === 'rhino' ? d.vsRhino : 1) * rnd(0.85, 1.1), dx / l, dy / l, d.knock);
    if (t.alive && !t.blocked && t.type !== 'ape' && t.type !== 'rhino') t.stun?.(d.biteStun);
    t.freeze = Math.max(t.freeze, 2); this.freeze = 2;
    if (t.blocked) { this.vx = -this.vx * 0.5; this.vy = -this.vy * 0.5; this.setState('recover'); this.flankSide = -this.flankSide; }
    FX.impact(this.world.particles, this.x + this.view.gx(0.9 * H), this.y + this.view.gy(0.9 * H) + 0.002, 0.6 * H, H / 40);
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
    this.view.side(dt, this.facing, 14);
    this.computePose(dt);
  }

  get colors() { return charColors(this, this.def.colors[this.colorIdx % this.def.colors.length]); }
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
    else if (st === 'strike') { const k = clamp(ts / (d.strike * (this.skyLeap ? 1.7 : 1)), 0, 1); pitch = -0.22; head = -0.15; jump = Math.sin(Math.PI * k) * (this.skyLeap ? 1.3 : 0.3); if (this.skyLeap) pitch = -0.5 * Math.cos(Math.PI * k * 0.7); }
    else if (st === 'recover') { const k = ease(ts / d.recover); pitch = lerp(0.05, 0, k); head = lerp(0.1, 0, k); }
    else if (this.fleeing) { pitch = 0.04; head = 0.18; }
    else if (st === 'move' || st === 'idle') { pitch = 0.04 * this.runK; head = -0.05 + 0.1 * this.runK; }
    if (st === 'hit') { pitch = 0.05; head = 0.38 + 0.06 * Math.sin(this.time * 7); crouch = 0.07; }   // 기절: 고개 떨구고 다리 풀림
    if (st === 'dying') { pitch = 0.03; head = 0.42 * this.deathK; }
    P.headA = clamp(this.sHead.update(dt, head), -0.6, 0.6);
    P.pitch = this.sPitch.update(dt, pitch) * 0.8 + Math.sin(this.phase * Math.PI * 2) * 0.06 * this.runK;
    const bob = this.sBob.update(dt, 0);
    P.tail = this.sTail.update(dt, (this.fleeing || st === 'hit' ? -0.55 : st === 'windup' ? 0.35 : 0) + Math.sin(this.time * 4) * 0.08) ;
    P.dy = clamp(bob * 0.4, -0.08 * H, 0.08 * H) + crouch * H - jump * H
      + Math.sin(this.time * 2.6) * 0.01 * H * (1 - this.runK) * (1 - this.deathK);
    P.flat = 1 - 0.46 * this.deathK;      // 죽으면 옆으로 쓰러져 누움: 높이가 바닥에 눕는 만큼 납작해짐
    P.ear = this.sEar = lerp(this.sEar || 0, this.fleeing || st === 'hit' || this.attacking ? 1 : 0, Math.min(1, dt * 12));   // 귀 젖힘
    const c = Math.cos(P.pitch), s = Math.sin(P.pitch), py = -0.7 * H;
    P.tb = (x, y) => { const X = x * H, Y = y * H - py; return [X * c - Y * s, (X * s + Y * c + py + P.dy) * P.flat + (1 - P.flat) * 0.3 * H]; };
    const hc = Math.cos(P.headA), hs = Math.sin(P.headA);
    P.th = (x, y) => { const X = x - HP[0], Y = y - HP[1]; return P.tb(HP[0] + X * hc - Y * hs, HP[1] + X * hs + Y * hc); };
    const tc = Math.cos(P.tail), tsn = Math.sin(P.tail);
    P.tt = (x, y) => { const X = x - TP[0], Y = y - TP[1]; return P.tb(TP[0] + X * tc - Y * tsn, TP[1] + X * tsn + Y * tc); };
    P.legs = {};
    for (const id in LEGS) {
      const L = LEGS[id];
      const [rx, ry] = P.tb(L.root[0], L.root[1]);
      let [fx, fy] = this.foot(id);
      if (this.deathK) { fx = lerp(fx, L.root[0] * H + (L.front ? (L.near ? 0.3 : 0.5) : (L.near ? -0.2 : -0.02)) * H, this.deathK); fy = lerp(fy, (L.near ? 0.16 : 0.04) * H, this.deathK); }   // 다리는 옆으로 늘어짐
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
const v = this.view, m = Math.abs(v.n);
    ctx.ellipse(this.x + ox, this.y + oy, (0.85 - 0.25 * m) * H, (0.1 + 0.13 * m + 0.06 * this.deathK) * H, v.c * v.n * 0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  draw(ctx, a) {
    const { ox, oy } = this.interp(a);
    const P = this.P, H = this.H, c = this.colors, v = this.view, n = v.n;
    const W = this.flash > 0;
    const col = (k) => (W ? '#fff' : c[k]);
    const { flat, body: B, head: D, ring, lat } = quadProj(v, H, P.tb, P.th, HP, { headDepth: 0.5, squash: 0.1 });
    const front = n > 0.3, back = n < -0.3, nr = v.f, lw = 3.2;
    const farC = col(lat > 0.5 ? 'body' : 'far');
    // 몸통·머리: 옆모습 윤곽 + 두께 (옆모습에선 윤곽 안에 숨음)
    const torso = [TORSO.map(([x, y]) => B(x, y))], head = [HEAD.map(([x, y]) => D(x, y))];
    if (lat > 0.12) {
      torso.push(ring(B, [[.42, -.68, .23, .27], [0, -.72, .2, .2], [-.6, -.76, .19, .16]]));
      head.push(ring(D, [[.66, -1.02, .19, .15], [.9, -1.0, .13, .1], [1.14, -.96, .08, .06]]));
    }
    // 귀: 옆모습에선 앞뒤로, 앞·뒷모습에선 양옆으로. 도망·기절·공격 땐 뒤로 젖힘
    const ear = (sd, src, cx) => src.map(([x, y]) => {
      const o = D(cx - 0.1 * P.ear * Math.max(0, -y - 1.18) * 5, y + 0.1 * P.ear * Math.max(0, -y - 1.18) * 4, 0.13 * sd * lat);
      return [o[0] + (x - cx) * H * v.f * Math.max(0.72, Math.abs(v.c)), o[1]];
    });
    const cxN = .7, cxF = .57 + .13 * lat;
    const earN = ear(nr, EAR, cxN), earF = ear(-nr, lat > 0.5 ? EAR : EARF, cxF);
    const leg = (id, color) => {
      const L = P.legs[id], sd = LEGS[id].near ? 1 : -1, dx = -0.04 * sd * lat * H;
      return { t: legPart({ js: L.js.map(([x, y]) => flat(x + dx, y, 0.15 * lat * nr * sd * H)), front: L.front }, H, v), color };
    };
    // 꼬리: 엉덩이에서 뒤로 (앞·뒷모습에선 옆으로 살랑)
    const tail = TAIL.map(([x, y]) => { const q = P.tt(x, y), o = flat(q[0], q[1], 0); return [o[0] + (x - TP[0]) * H * lat * (0.25 * v.f + 0.25 * Math.sin(this.time * 4)), o[1]]; });
    const body = torso.map((t) => ({ t, color: col('body') })), headP = head.map((t) => ({ t, color: col('body') }));

    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    const tailTip = () => {
      if (W) return;
      ctx.save(); smoothPath(ctx, tail); ctx.clip(); ctx.fillStyle = c.back;
      const q = tail[4], r = 0.24 * H; ctx.beginPath(); ctx.arc(q[0], q[1], r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
    };
    const coat = () => {        // 등 안장(어두운 털)·가슴 밝은 털
      if (W) return;
      for (const t of torso) {
        ctx.save(); smoothPath(ctx, t); ctx.clip();
        const s = 0.17 * nr * lat, up = 0.5 * H;
        ctx.fillStyle = c.back; ctx.beginPath();
        const q = B(-.95, -.78, s), m = B(-.1, -.86, s), e = B(.5, -.88, s), e2 = B(.5, -.95, -s * 1.3), q2 = B(-.95, -.85, -s * 1.3);
        ctx.moveTo(q[0], q[1]); ctx.quadraticCurveTo(m[0], m[1], e[0], e[1]);
        ctx.lineTo(e2[0] + (e[0] - q[0]) * 0.1, Math.min(e[1], e2[1]) - (front ? 0.05 * H : up)); ctx.lineTo(q2[0] - (e[0] - q[0]) * 0.1, q2[1] - up); ctx.fill();
        if (!back) {
          const g = B(.2, -.2), m2 = B(.45, -.65), h2 = B(.7, -.7), z = B(.7, 0);
          ctx.fillStyle = c.belly; ctx.beginPath(); ctx.moveTo(g[0], g[1]); ctx.quadraticCurveTo(m2[0], m2[1], h2[0], h2[1]);
          if (front) { const k = B(.62, -.5, -s); ctx.lineTo(k[0] + 0.1 * H * v.f, k[1]); }
          ctx.lineTo(z[0], z[1]); ctx.fill();
        }
        ctx.restore();
      }
    };
    const mask = () => {        // 귀 안쪽·주둥이 밝게
      if (W || back) return;
      ctx.fillStyle = c.back;
      smoothPath(ctx, ear(nr, EAR_IN, cxN)); ctx.fill();
      if (lat > 0.5) { smoothPath(ctx, ear(-nr, EAR_IN, cxF)); ctx.fill(); }
      for (const t of head) {
        ctx.save(); smoothPath(ctx, t); ctx.clip(); ctx.fillStyle = c.belly; ctx.beginPath();
        const s = 0.2 * lat;
        for (const [i, p] of [[.85, -.96, s * nr], [1.3, -.98 - .03 * lat, 0], ...(front ? [[.9, -.96, -s * nr], [.8, -.75, -s * nr]] : [[1.3, -.8, 0]]), [.7, -.8, s * nr]].entries()) { const r = D(p[0], p[1], p[2]); i ? ctx.lineTo(r[0], r[1]) : ctx.moveTo(r[0], r[1]); }
        ctx.fill(); ctx.restore();
      }
    };
    const T = { t: tail, color: col('body') }, EN = { t: earN, color: col('body') }, EF = { t: earF, color: farC };
    if (front) {                // 얼굴이 이쪽: 꼬리·뒷다리 → 몸통 → 앞다리 → 머리
      drawMerged(ctx, [T, leg('HF', farC), leg('HN', col('body')), leg('FF', farC), ...body], lw); tailTip(); coat();
      drawMerged(ctx, [leg('HN', col('body'))], lw * 0.9); drawMerged(ctx, [leg('FN', col('body'))], lw * 0.9);
      drawMerged(ctx, [EF, EN, ...headP], lw); mask(); this.drawFace(ctx, D, W);
    } else if (back) {          // 엉덩이가 이쪽: 머리 → 앞다리 → 몸통 → 뒷다리 → 꼬리
      this.drawFace(ctx, D, W); drawMerged(ctx, [...headP, EF, EN], lw); if (n > -0.75) this.drawFace(ctx, D, W, true);
      drawMerged(ctx, [leg('FF', farC), leg('HF', farC), ...body], lw); coat();
      drawMerged(ctx, [leg('FN', col('body'))], lw * 0.9); drawMerged(ctx, [leg('HN', col('body'))], lw * 0.9);
      drawMerged(ctx, [T], lw * 0.9); tailTip();
    } else {
      // 먼 다리·먼 귀·꼬리·몸통·머리·귀를 한 실루엣으로
      drawMerged(ctx, [leg('FF', farC), leg('HF', farC), EF, T, ...body, ...headP, EN], lw);
      coat(); tailTip(); mask();
      // 가까운 다리
      drawMerged(ctx, [leg('HN', col('body')), leg('FN', col('body'))], lw * 0.9);
      this.drawFace(ctx, D, W);
    }
    ctx.restore();
  }

  // 코·입·눈. eyeOnly = 비스듬한 뒷모습에서 이쪽 눈만
  drawFace(ctx, D, W, eyeOnly = false) {
    const H = this.H, P = this.P, v = this.view, n = v.n, lat = Math.min(1, Math.abs(n) * 1.25), nr = v.f, tilt = (P.pitch + P.headA) * v.c * P.flat;
    const ink = W ? '#999' : '#24201d', dead = this.state === 'dying' && this.deathK > 0.4, stun = this.state === 'hit' && this.stunDur > 0.3;
    const path = (pts) => { ctx.beginPath(); pts.forEach(([x, y, s], i) => { const q = D(x, y, s); i ? ctx.lineTo(q[0], q[1]) : ctx.moveTo(q[0], q[1]); }); };
    if (!eyeOnly) {
      const q = D(1.23, -1.0);
      ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(q[0], q[1], 0.05 * H, 0.035 * H + 0.008 * H * lat, tilt, 0, Math.PI * 2); ctx.fill();
      // 입: 덤빌 땐 벌림 + 송곳니
      const s = 0.07 * lat * nr;
      if (this.state === 'windup' || this.state === 'strike') {
        const mp = [[1.0, -.94, s], [1.2, -.9, 0], ...(n > 0.4 ? [[1.02, -.93, -s], [1.0, -.82, -s]] : []), [1.16, -.78, 0], [.96, -.84, s]].map((p) => D(p[0], p[1], p[2]));
        smoothPath(ctx, mp); ctx.fillStyle = '#5a1f1f'; ctx.fill(); ctx.lineWidth = 1.3; ctx.strokeStyle = OUT; ctx.stroke();
        ctx.fillStyle = '#f1ede4';
        for (const [x, z] of n > 0.4 ? [[1.1, s * 0.7], [1.1, -s * 0.7]] : [[1.04, s], [1.12, s * 0.5]]) { path([[x, -.92, z], [x + .03, -.92, z * 0.7], [x + .015, -.86, z * 0.85]]); ctx.fill(); }
      } else {
        ctx.lineWidth = 1.3; ctx.strokeStyle = OUT;
        path(n > 0.4 ? [[1.0, -.89, s], [1.16, -.91, 0], [1.0, -.89, -s]] : [[1.16, -.91, 0], [.98, -.9, s]]); ctx.stroke();
      }
    }
    // 눈: 흰자 + 앞쪽 검은자, 윗부분 일자로 잘린 매서운 눈매. 앞모습에선 양쪽
    for (const sd of n > 0.6 ? [-1, 1] : [1]) {
      const [ex, ey] = D(0.84, -1.04, (sd > 0 ? 0.115 : 0.085) * sd * nr * lat);
      ctx.save(); ctx.translate(ex, ey); ctx.rotate(tilt); ctx.scale(nr * sd * (1 - 0.15 * lat), 1);
      ctx.strokeStyle = ink; ctx.lineWidth = 2;
      if (dead || stun) { ctx.beginPath(); ctx.moveTo(-0.06 * H, -0.005 * H); ctx.quadraticCurveTo(0, (dead ? 0.045 : 0.01) * H, 0.06 * H, 0.005 * H); ctx.stroke(); ctx.restore(); continue; }
      ctx.save(); ctx.beginPath();
      ctx.moveTo(-0.07 * H, -0.045 * H); ctx.lineTo(0.07 * H, -0.005 * H); ctx.lineTo(0.08 * H, 0.07 * H); ctx.lineTo(-0.08 * H, 0.07 * H); ctx.closePath(); ctx.clip();
      ctx.beginPath(); ctx.ellipse(0, 0, 0.06 * H, 0.042 * H, 0, 0, Math.PI * 2); ctx.fillStyle = W ? '#fff' : '#f1ede4'; ctx.fill();
      ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(0.022 * H, 0.006 * H, 0.026 * H, 0.032 * H, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(0, 0, 0.06 * H, 0.042 * H, 0, 0, Math.PI * 2); ctx.lineWidth = 1.3; ctx.strokeStyle = OUT; ctx.stroke();
      ctx.restore();
      ctx.beginPath(); ctx.moveTo(-0.07 * H, -0.045 * H); ctx.lineTo(0.07 * H, -0.005 * H); ctx.stroke();
      ctx.restore();
    }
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
function legPart(L, H, v) {
  const js = L.js, ws = (L.front ? [.26, .1, .075] : [.32, .14, .09, .075]).map((w) => w * H);
  const A = [], B = [];
  for (let i = 0; i < js.length; i++) {
    const a = js[Math.max(0, i - 1)], b = js[Math.min(js.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], dl = Math.hypot(dx, dy) || 1, nx = -dy / dl, ny = dx / dl;
    A.push([js[i][0] + nx * ws[i] / 2, js[i][1] + ny * ws[i] / 2]); B.push([js[i][0] - nx * ws[i] / 2, js[i][1] - ny * ws[i] / 2]);
  }
  const [ex, ey] = js[js.length - 1];
const k = v.f * (0.6 + 0.4 * Math.abs(v.c)), X = (a) => ex + a * k * H, bk = 0.06 + 0.03 * (1 - Math.abs(v.c));
  const paw = v.f > 0 ? [[X(-bk), ey], [X(-bk), ey + .04 * H], [X(.13), ey + .04 * H], [X(.12), ey - .01 * H]] : [[X(.12), ey - .01 * H], [X(.13), ey + .04 * H], [X(-bk), ey + .04 * H], [X(-bk), ey]];
  const [rx, ry] = js[0];
  return [...A, ...paw, ...B.reverse(), [rx, ry - ws[0] * 0.55]];
}
