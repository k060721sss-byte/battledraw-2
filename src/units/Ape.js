import { Unit } from './Unit.js';
import { charColors } from '../ai/Burn.js';
import { Spring } from '../anim/Spring.js';
import { solve2 } from '../anim/IK.js';
import { Gait } from '../anim/Gait.js';
import { View, K } from '../anim/View.js';
import { sample, bodyHull, hull, even } from '../anim/Hull.js';
import { Ease, clamp, lerp } from '../anim/Ease.js';
import { findTarget, separation, isFoe } from '../ai/Steering.js';
import { skyWait, swat } from '../ai/Sky.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';
const SW = { x: 0, y: 0, run: false };

const OUT = '#1a1a1a';
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 };
const ik = {};
const TAU = Math.PI * 2;
// a0→a1로 dir 방향(+1/-1)으로 도는 각도 변화량
function sweep(a0, a1, dir) {
  let d = (((a1 - a0) % TAU) + TAU) % TAU;
  if (dir < 0) d -= TAU;
  return d;
}

// 고릴라: 반4족 너클 보행 + 양팔 내려찍기
// 앞에서 본 얼굴판의 점들 [앞, 아래, 옆 폭]
const FACE = [[0.1, -0.05, 0.13], [0.2, -0.055, 0.12], [0.3, -0.03, 0.06], [0.2, 0.06, 0.125], [0.31, 0.08, 0.075], [0.29, 0.15, 0.06], [0.14, 0.155, 0.08]];
export class Ape extends Unit {
  constructor(world, x, y) {
    super(world, 'ape', x, y);
    const H = (this.H = this.def.height * this.variance.scale);
    this.L = { a1: 0.295 * H, a2: 0.285 * H, l1: 0.19 * H, l2: 0.19 * H };
    this.reach = this.L.a1 + this.L.a2;
    // 걸음·자세는 '옆에서 본 평면'에서 계산하고(러닝머신처럼 tx가 앞으로 흐름), 그릴 때 보는 방향(view)으로 돌림 → 위아래로 뛰어도 같은 걸음
    this.view = new View(this.facing, 1.31);
    this.tx = 0; this.fwd = 0; this.lf = this.facing;
    // 팔꿈치 최대 굽힘 → 팔이 가질 수 있는 최소 길이
    this.vault = 0;
    this.running = false; this.gallop = false;
    this.slamHands = { N: { x: 0, y: 0 }, F: { x: 0, y: 0 } };
    // 대각선 쌍: (앞팔+뒷다리) / (뒷팔+앞다리)
    this.gait = new Gait([
      { id: 'armN', kind: 'arm', near: true, group: 0, ggroup: 0 },
      { id: 'legF', kind: 'leg', near: false, group: 0, ggroup: 1 },
      { id: 'armF', kind: 'arm', near: false, group: 1, ggroup: 0 },
      { id: 'legN', kind: 'leg', near: true, group: 1, ggroup: 1 },
    ]);
    this.gait.lastGroup = Math.random() < 0.5 ? 0 : 1;
    this.arms = { N: this.gait.limbs[0], F: this.gait.limbs[2] };
    this.legs = { N: this.gait.limbs[3], F: this.gait.limbs[1] };
    this.syncSprings(true);
    this.cooldown = rnd(0, 0.4);
    this.lookT = rnd(1, 3); this.lookTarget = 0;
    this.handStart = { N: { x: 0, y: 0 }, F: { x: 0, y: 0 } };
    this.slam = null;
    this.introDone = false; this.pounding = false; this.introDelay = rnd(0, 0.3);   // 배치 직후 양팔 쾅 → 돌진
    this.deathA = 0; this.deathV = 0; this.ghosted = false; this.landed = false;
    this.pose = { handN: null, handF: null };
    this.gait.reset((l) => this.ideal(l));
    this.computePose(1 / 60);
  }

  syncSprings(force) {
    const { f, z } = this.def.spring;
    if (!force && f === this._f && z === this._z) return;
    this._f = f; this._z = z;
    if (force) {
      this.sBodyY = new Spring(f, z); this.sLean = new Spring(f, z);
      this.sHead = new Spring(f * 1.6, 0.6); this.sSquash = new Spring(f * 2.2, 0.45, 0, 0);
      this.sPitch = new Spring(f * 1.4, 0.5);
    } else {
      this.sBodyY.set(f, z); this.sLean.set(f, z); this.sHead.set(f * 1.6, 0.6); this.sSquash.set(f * 2.2, 0.45); this.sPitch.set(f * 1.4, 0.5);
    }
  }

  // 몸통 기준 이상적인 발/주먹 위치 (월드)
  ideal(l) {
    const H = this.H, f = this.facing;
    let lx = l.kind === 'arm' ? (l.near ? 0.21 : 0.25) * H : (l.near ? -0.17 : -0.24) * H;
    // 갤럽: 팔은 더 멀리 앞으로 뻗고, 다리는 몸 아래로 당겨 들어옴
    // 갤럽 팔: 멀리 뻗어 짚고 → 짚은 채 몸 쪽으로 당김 → 어깨 아래쯤에서 들어 다시 앞으로
    if (this.gallop) lx = l.kind === 'arm' ? (l.near ? 0.6 : 0.55) * H : (l.near ? -0.09 : -0.13) * H;
    return { x: this.tx + f * lx, y: 0 };
  }
  // 옆 평면의 좌표 → 월드 바닥 위치
  ground(px) { const lx = (px - this.tx) * this.facing; return { x: this.x + this.view.gx(lx), y: this.y + this.view.gy(lx) }; }
  // 좌우를 바꿔 볼 때 팔다리 자세는 그대로 두고 몸만 돌아가게
  mirror() {
    if (this.lf === this.facing) return;
    this.lf = this.facing;
    const m = (x) => 2 * this.tx - x;
    for (const l of this.gait.limbs) { l.px = m(l.px); l.x = m(l.x); l.fx = m(l.fx); l.tx = m(l.tx); }
    for (const k of ['N', 'F']) { this.slamHands[k].x = m(this.slamHands[k].x); this.handStart[k].x *= -1; }
    for (const k of ['handN', 'handF']) if (this.pose[k]) this.pose[k].x = m(this.pose[k].x);
  }
  // 보는 방향: 내려칠 땐 목표, 아니면 가는 쪽 + 앞으로 간 거리만큼 걸음 진행
  turn(dt) {
    const v = this.view, t = this.target, sp = Math.hypot(this.vx, this.vy);
    if (t && t.alive && !this.pounding && (this.attacking || (sp <= 14 && Math.hypot(t.x - this.x, t.y - this.y) < 2 * this.H))) {
      // 내려치기는 옆으로 치는 동작(판정도 그럼)이라, 바짝 붙었을 때 옆으로 돌아서지 않게 앞뒤 거리를 넉넉히 봄
      const dx = t.x - this.x;
      v.look(dt, this.facing * Math.max(dx * this.facing, 0.75 * this.H), t.y - this.y, 10);
    }
    else if (sp > 14 && !this.attacking) v.look(dt, this.vx, this.vy, 10);
    else v.to(dt, v.t, 10);
    const l = Math.hypot(v.c, v.n * K) || 1, go = ((this.x - this.prevX) * v.c + (this.y - this.prevY) * v.n * K) / l;
    this.mirror();
    this.tx += this.facing * go; this.fwd = go / dt;
  }

  // 불붙었을 때 도망 방향: 가까운 적(불 뿜는 드래곤은 가중치 큼)에서 멀어지는 쪽, 벽은 따라 미끄러짐. 구석에 몰려 갈 곳이 없으면 null(맞서 싸움)
  burnFlee() {
    const H = this.H, b = this.world.bounds; let tx = 0, ty = 0, near = 1e9;
    for (const o of this.world.units) {
      if (o === this || !o.alive || !isFoe(this, o)) continue;
      const dx = this.x - o.x, dy = this.y - o.y, dd = Math.hypot(dx, dy) || 1;
      if (dd > 10 * H) continue;
      if (dd < near) near = dd;
      const w = (o.type === 'dragon' ? 4 : 1) / (dd * dd);
      tx += dx * w; ty += dy * w;
    }
    if (near > 1e8) return null;
    let l = Math.hypot(tx, ty) || 1, fx = tx / l, fy = ty / l;
    const wr = 1.5 * H, wall = (v) => (v < wr ? (wr - v) / wr : 0);
    const wx = wall(this.x - b.x0) - wall(b.x1 - this.x), wy = wall(this.y - b.y0) - wall(b.y1 - this.y);
    if ((wx > 0 && fx < 0) || (wx < 0 && fx > 0)) fx *= 1 - Math.abs(wx);
    if ((wy > 0 && fy < 0) || (wy < 0 && fy > 0)) fy *= 1 - Math.abs(wy);
    fx += wx * 0.6; fy += wy * 0.6;
    l = Math.hypot(fx, fy);
    if (l < 0.35 && near < 2 * H) return null;
    return { x: fx / (l || 1), y: fy / (l || 1) };
  }

  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    if (this.freeze > 0) { this.freeze--; return; }   // 히트스톱
    if (this.rageT > 0) this.rageT -= dt;
    if (this.flash > 0) this.flash--;
    this.syncSprings(false);
    this.time += dt; this.stateTime += dt;
    const d = this.def, H = this.H;
    const maxS = d.speed * this.variance.speed;

    if (this.state === 'dying') { this.updateDying(dt); return; }

    // --- AI ---
    this.retarget -= dt;
    if (this.retarget <= 0 || (this.target && !this.target.alive)) {
      this.retarget = 0.3;
      this.target = findTarget(this, this.world.units);
    }
    this.cooldown -= dt;
    let dvx = 0, dvy = 0;
    if (!this.attacking && this.state !== 'hit') {
      const t = this.target;
      const bf = this.burnT > 0 ? this.burnFlee() : null;   // 불붙으면 불을 뿜는 쪽(주로 드래곤)에서 멀리 도망
      if (bf) {
        const sp = d.runSpeed * this.variance.speed;
        dvx = bf.x * sp; dvy = bf.y * sp; this.running = true; this.chargeLock = 0;
      } else if (t && skyWait(this, t, SW)) {   // 하늘의 독수리: 노려보다가 내려앉으면 달려듦 (ai/Sky.js)
        this.running = SW.run; const s = SW.run ? d.runSpeed * this.variance.speed : maxS;
        dvx = SW.x * s; dvy = SW.y * s; if (!SW.run && Math.abs(t.x - this.x) > 0.3 * H) this.facing = Math.sign(t.x - this.x);
      } else if (t) {
        // 접근 방향: 기본은 내가 있는 쪽. 그쪽 자리에 다른 고릴라가 있으면 반대쪽으로 (몰려서 못 때리는 것 방지)
        let side = Math.sign(this.x - t.x) || this.facing;
        if (this.slotT !== t) { this.slotT = t; this.slotSide = 0; this.flankY = this.y >= t.y ? 1 : -1; }
        const long = (t.def.stretchX || 1) > 1;   // 몸이 긴 상대(드래곤): 앞·뒤 끝에 서서 막히지 말고 옆구리로 붙어서 내려침
        if (this.slotSide) side = this.slotSide;
        else if (this.slotTaken(t, side) && !this.slotTaken(t, -side)) side = this.slotSide = -side;
        let gx = t.x + side * d.range * H * 0.95, gy = t.y;
        if (long) {
          const bd = this.world.bounds, gap = 0.85 * (this.radius + t.radius) / 1.6 + 2;
          if ((this.flankY > 0 && t.y + gap > bd.y1 - 10) || (this.flankY < 0 && t.y - gap < bd.y0 + 10)) this.flankY = -this.flankY;
          gy = t.y + this.flankY * gap;
        }
        const dx = gx - this.x, dy = gy - this.y;
        const dist = Math.hypot(dx, dy);
        // 멀면 질주, 가까워지면 걷기로 (히스테리시스)
        // 멀면 돌진 시작. 한번 돌진하면 공격할 때까지 속도를 줄이지 않음
        // 배치 후 처음 목표를 잡았을 때, 멀면 한 번만 양팔로 바닥을 쾅 치고 돌진 (연출, 데미지 없음)
        const holding = !this.introDone;   // 쾅 치기 전엔 제자리
        if (holding) {
          this.introDelay -= dt;
          if (this.introDelay <= 0) {
            this.introDone = true;
            if (dist > d.runDist * H * 1.2) { this.pounding = true; this.startWindup(); }
          }
        }
        if (dist > d.runDist * H) this.running = true;
        // 도망치는 목표는 걸어서 쫓지 않고 바로 돌진 (같은 속도로 졸졸 따라가는 잡기놀이 방지)
        if (t.fleeing && dist > 0.3 * H) this.running = true;
        // 처치 직후엔 가까운 대상이라도 돌진 (최소 한 번은 팔 짚고 도약한 뒤 공격)
        if (this.chargeNext) { this.chargeNext = false; this.running = true; this.chargeLock = 0.8; }
        if (dist > 3 && !holding) {
          const top = this.running ? d.runSpeed * this.variance.speed : maxS;
          const s = this.running ? top : top * Math.min(1, dist / 30);
          // 돌진 중엔 목표 몸통을 향해 곧장 (거의 부딪힐 듯이)
          // 가까워지면(1.2H) 몸통 말고 공격 자리(같은 높이 옆)로 → 위아래로 겹쳐서 못 때리는 것 방지
          const body = this.running && Math.hypot(t.x - this.x, t.y - this.y) > 1.2 * H;
          const ax = body ? t.x - this.x : dx, ay = body ? t.y - this.y : dy;
          const al = Math.hypot(ax, ay) || 1;
          dvx = (ax / al) * s; dvy = (ay / al) * s;
        }
        // 돌진 중이면 미끄러질 거리만큼 미리 공격 시작 → 멈추는 지점에서 내려찍음
        const v = Math.hypot(this.vx, this.vy);
        const slide = this.running ? (v * v) / (2 * d.attackDecel) : 0;
        // 내려찍는 순간 목표가 있을 자리를 예측해서 판정
        const lead = d.windup + d.strike;
        const px = t.x + (t.vx || 0) * lead, py = t.y + (t.vy || 0) * lead;
        const inRange = Math.abs(px - this.x) < d.range * H * 1.15 + slide && Math.abs(py - this.y) * (long ? 1.3 : 1.8) < (d.aoe * H + t.radius) * 0.85;   // 착지 판정과 같은 높이 허용
        if (this.chargeLock > 0) this.chargeLock -= dt;
        if (inRange && this.cooldown <= 0 && !(this.chargeLock > 0) && !(t.alt > 14)) this.startWindup();   // 공중에 뜬 목표(드래곤)는 못 맞히니 내려치지 않음
        else if (dist < 0.5 * H) this.facing = -side;
      }
      separation(this, this.world.grid, sep);
      dvx += sep.x * maxS * 2.5; dvy += sep.y * maxS * 2.5;
      const sp = Math.hypot(this.vx, this.vy);
      if (!this.attacking) this.setStateKeep(sp > 6 ? 'move' : 'idle');
    }

    // --- 물리: 가속/감속 ---
    const dl = Math.hypot(dvx, dvy), cl = Math.hypot(this.vx, this.vy);
    let acc = this.attacking ? d.attackDecel : dl > cl ? d.accel : d.decel;
    // 추격 공격: 팔을 드는 동안에도 달아나는 목표를 계속 쫓음 (멈춰서 헛치는 것 방지, 사용자 요청)
    const ct = this.target;
    if ((this.state === 'windup' || this.state === 'strike') && ct && ct.alive && !this.pounding && !ct.airborne) {
      const ax = ct.x + (ct.vx || 0) * 0.15 - this.x, ay = ct.y + (ct.vy || 0) * 0.15 - this.y;
      if (Math.abs(ax) > d.range * H * 0.8 || Math.abs(ay) * 1.8 > d.aoe * H * 0.6) {
        const gx = ax - Math.sign(ax || this.facing) * d.range * H * 0.8;
        const gl = Math.hypot(gx, ay) || 1;
        const sp = Math.min(d.runSpeed * this.variance.speed, Math.max(maxS, Math.hypot(ct.vx || 0, ct.vy || 0) * 1.3));
        dvx = (gx / gl) * sp; dvy = (ay / gl) * sp; acc = d.accel * 1.5;
      }
    }
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey);
    const step = acc * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);
    if (!this.attacking && Math.abs(this.vx) > 14) {
      const nf = Math.sign(this.vx);
      if (nf !== this.facing && !(this.target && Math.hypot(this.target.x - this.x, this.target.y - this.y) < H)) this.facing = nf;
    }

    // --- 상태 진행 ---
    const st = this.state, t = this.stateTime;
    if (st === 'windup' && t >= d.windup) this.setState('strike');
    else if (st === 'strike' && this.sky && t >= d.strike * 0.55) swat(this, d.damage * 1.3, 1.35 * H);
    else if (st === 'strike' && t >= d.strike) {
      this.impact();
      if (this.pounding) {
        // 쾅 직후 바로 돌진
        this.pounding = false;
        this.gait.plant('armN', this.slamHands.N.x, this.slamHands.N.y);
        this.gait.plant('armF', this.slamHands.F.x, this.slamHands.F.y);
        this.running = true; this.chargeHit = true; this.cooldown = 0;
        this.vx = this.facing * d.runSpeed * 0.35;
        this.setState('move');
      } else this.setState('recover');
    }
    else if (st === 'recover' && t >= d.recover) {
      this.gait.plant('armN', this.slamHands.N.x, this.slamHands.N.y);
      this.gait.plant('armF', this.slamHands.F.x, this.slamHands.F.y);
      this.cooldown = d.cooldown * this.variance.cooldown;
      this.setState('move');
    } else if (st === 'hit' && t >= 0.12) this.setState('move');   // 맞은 뒤 굳는 시간 (0.25→0.12, 드래곤 꼬리에 맞고 오래 못 움직인다는 지적)

    this.turn(dt);
    // --- 걸음 ---
    const speed = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    if (!this.attacking) {
      const was = this.gallop;
      // 질주를 시작하면 바로 갤럽으로 (걷다가 넘어가는 어중간한 구간 없이)
      if (this.running && speed > maxS * 0.5) this.gallop = true;
      else if (!this.running && speed < maxS * 1.05) this.gallop = false;
      // 갤럽 첫 동작은 반드시 팔을 앞으로 뻗는 것부터
      if (this.gallop && !was) { this.gait.lastGroup = 1; this.gallopKick = true; }
    } else this.gallop = false;
    const gal = this.gallop;
    this.gait.update(dt, (l) => this.ideal(l), {
      enabled: !this.attacking,
      gallop: gal,
      // 갤럽 순서: 팔 착지(도약) → 짚은 채 팔이 뒤로 → 뒷다리가 앞으로 → 팔이 위+앞으로
      legDur: () => this.hopDur || 0.3,
      gate: (g, need) => {
        const f = this.facing, aN = this.arms.N;
        const handX = (aN.px - this.tx) * f;
        if (g === 1) return !aN.stepping && !this.gallopKick; // 팔이 닿자마자 뒷다리가 떠서 도약 동안 천천히 앞으로
        if (this.gallopKick) { this.gallopKick = false; return true; }
        return handX <= 0.04 * H || need > 1.6;
      },
      stride: gal ? 0.62 * H : 0.36 * H * (1 + Math.min(1, speed / maxS) * 0.4),
      vx: this.facing * this.fwd, vy: 0, speed,
      liftH: (gal ? 0.3 : 0.13) * H,
      onLand: (l) => {
        const P = this.world.particles, g = this.ground(l.x);
        if (gal) {
          // 갤럽: 양팔 "쿵" → 상체 앞으로 숙음, 양다리 "쿵" → 상체 다시 들림
          if (l.kind === 'arm') {
            // 앞으로 뻗은 양팔이 땅에 닿는 순간 그 팔을 짚고 도약 → 몸이 떠오르고 앞이 들림
            if (l.near) { this.chargeLock = 0; this.hopT = 0; this.hopDur = Math.min(0.5, (Math.max(0, (l.px - this.tx) * this.facing - 0.02 * H)) / Math.max(speed, 40)); this.sPitch.impulse(-1.2); }
            FX.dust(P, g.x, g.y, 3, 0.7);
            FX.skid(P, g.x, g.y, this.view.c, clamp(speed / d.runSpeed, 0.5, 1.2));
            if (l.near) { SFX.apeStep(g.x); this.landK = 1; }
          } else {
            // 뒷다리 착지: 몸이 내려앉고 다시 앞으로 숙이며 팔을 뻗을 준비
            if (l.near) { if (this.hopT !== undefined) this.hopT = Math.max(this.hopT, this.hopDur * 0.85); this.sBodyY.impulse(1.0 * H); this.sPitch.impulse(1.4); }
            FX.dust(P, g.x, g.y, 2, 0.6);
            if (l.near) FX.skid(P, g.x, g.y, this.view.c, 0.6);
          }
        } else if (l.kind === 'arm') {
          this.sBodyY.impulse(0.9 * H);   // 주먹 디딜 때 상체가 묵직하게 내려앉음
          if (speed > 45 && Math.random() < 0.5) FX.dust(P, g.x, g.y, 2, 0.5);
        } else this.sBodyY.impulse(0.3 * H);
      },
    });
    this.updateGallopFx(dt, speed);
    this.computePose(dt);
  }

  // 질주 연출: 속도선
  updateGallopFx(dt, speed) {
    const H = this.H, f = this.facing, P = this.world.particles;
    this.landK = Math.max(0, (this.landK || 0) - dt * 5);
    if (!this.gallop || this.state === 'dying') { this.fxT = 0; return; }
    this.fxT = (this.fxT || 0) - dt;
    if (this.fxT <= 0) {
      this.fxT = 0.06 + Math.random() * 0.05;
      if (Math.random() < 0.5) FX.streak(P, this.x - f * 0.35 * H, this.y - H * (0.1 + Math.random() * 0.45), f, H * (0.5 + Math.random() * 0.5));
    }
  }

  setStateKeep(s) { if (this.state !== s) { this.state = s; this.stateTime = 0; } }

  startWindup() {
    if (this.target) this.facing = Math.sign(this.target.x - this.x) || this.facing;
    this.computePose(0);
    const p = this.pose;
    this.handStart.N = { x: p.handN.x - this.tx, y: p.handN.y };
    this.handStart.F = { x: p.handF.x - this.tx, y: p.handF.y };
    const away = this.target && ((this.target.vx || 0) * Math.sign(this.target.x - this.x) > 15 || this.target.fleeing);
    if (!this.running && !away) { this.vx *= 0.3; this.vy *= 0.3; }
    this.chargeHit = this.running;   // 돌진에서 이어진 첫 타격
    this.running = false;
    this.setState('windup');
  }

  // 독수리가 덮치기 직전: 두 팔을 치켜들어 내리침 (ai/Sky.js)
  onDive(e, eta) {
    const d = this.def;
    if (this.attacking || this.state === 'hit' || this.cooldown > 0.3 || this.burnT > 0) return false;
    this.target = e; this.retarget = 0.8; this.running = false; this.startWindup(); this.chargeHit = false; this.sky = e;
    this.stateTime = Math.max(0, d.windup + d.strike - Math.max(eta - 0.09, 0.18));
    return true;
  }
  slamPoint() {
    return { x: this.x + this.facing * this.def.range * this.H, y: this.y };
  }

  // t의 side쪽 공격 자리에 다른 고릴라가 서 있나
  slotTaken(t, side) {
    const H = this.H, gx = t.x + side * this.def.range * H * 0.95;
    for (const o of this.world.ofType(this.type)) {
      if (o === this || o.type !== this.type || !o.alive || isFoe(this, o)) continue;
      if (Math.abs(o.x - gx) < 0.45 * H && Math.abs(o.y - t.y) < 0.3 * H) return true;
    }
    return false;
  }

  impact() {
    const d = this.def, H = this.H, w = this.world;
    const hN = this.slamHands.N, hF = this.slamHands.F;
    const s = (this.slam = { x: this.x + (hN.x + hF.x) / 2 - this.tx, y: this.y });
    const R = d.aoe * H;
    let hit = 0;
    const hitSet = new Set();
    for (const o of w.units) {
      if (this.pounding || o === this || !o.alive || !isFoe(this, o) || (o.type === 'eagle' && o.alt > 40)) continue;
      // 판정: 착지 지점 원 + 몸 앞~착지 지점 사이 (바로 코앞에 붙은 적도 맞게)
      const f = this.facing, ax = (o.x - this.x) * f, sx = (s.x - this.x) * f;
      const cx = this.x + f * clamp(ax, 0, sx);
      const dx = o.x - (ax < sx ? cx : s.x), dy = (o.y - s.y) * (o.def.stretchX > 1 ? 1.3 : 1.8);   // 몸이 두꺼운 드래곤은 옆구리 판정 넉넉히
      const main = o === this.target ? 1.25 : 1;   // 노린 상대는 판정을 조금 넉넉하게
      if (dx * dx + dy * dy < (R * main + o.radius) ** 2) {
        let dmg = d.damage * (this.rageT > 0 ? d.rageMul : 1);
        // 돌진 첫 타격: 솔져는 즉사 아니면 기절
        const charge = this.chargeHit && (o.type === 'soldier' || o.type === 'ballista' || o.type === 'grenadier' || o.type === 'soulmage');
        const kill = charge && Math.random() < d.chargeKill;
        if (kill) dmg = Math.max(dmg, o.hp);
        else if (o.def.apeSurvive && o.hp >= o.maxHp * 0.9) dmg = Math.min(dmg, o.hp - o.maxHp * o.def.apeSurvive);   // 멀쩡한 들개는 한 방엔 안 죽고 피가 조금 남음
        o.takeHit(dmg, o.x - this.x, o.y - this.y, d.knock * (o.fleeing ? 1.4 : 1));   // 도망치다 등에 맞으면 더 멀리
        if (charge && !kill && o.alive) o.stun?.(d.chargeStun);
        o.freeze = 3;
        hit++; hitSet.add(o);
        if (!o.alive) this.onKill(o);
      }
    }
    // 충격파: 판정에 안 맞은 주변 유닛도 바깥으로 살짝 밀림 (데미지·깜빡임·소리 없음, 가까울수록·가벼울수록 많이)
    if (!this.pounding) {
      const R2 = R * d.shockR;
      for (const o of w.units) {
        if (o === this || !o.alive || hitSet.has(o) || (o.alt || 0) > 14) continue;
        const dx = o.x - s.x, dy = (o.y - s.y) * 1.8, dist = Math.hypot(dx, dy);
        if (dist >= R2) continue;
        const nx = dist > 0.001 ? dx / dist : this.facing, ny = dist > 0.001 ? dy / 1.8 / dist : 0;
        const k = (d.shockPush * (1 - dist / R2)) / (o.def.mass ?? 1);
        o.kx += nx * k; o.ky += ny * k * 0.5;
        o.onLightHit?.(nx, ny, k * 0.3);
      }
    }
    if (!this.pounding) this.chargeHit = false;
    if (hit) this.freeze = 3;
    const g = this.ground((hN.x + hF.x) / 2);      // 보이는 주먹 자리
    FX.dust(w.particles, g.x, g.y, 12, 1.3);
    FX.slamRing(w.particles, g.x, g.y, R);
    w.camera.shake(hit ? 6 : 3.5);
    SFX.apeSlam(s.x, hit);
    this.sSquash.impulse(-2.2);   // 약 6% 눌림
    this.sBodyY.impulse(1.4 * H);
  }

  // 처치 보상: 최대 체력 15% 회복 + 3초간 공격력 증가
  onKill(victim) {
    const d = this.def, swarm = victim?.def.swarm;       // 떼로 몰려오는 약한 유닛(닭·들개)은 회복·분노를 거의 안 줌
    this.hp = Math.min(this.maxHp, this.hp + this.maxHp * d.killHeal * (swarm ? d.swarmHeal : 1));
    this.showHp();
    if (!swarm) { this.rageT = d.rageTime; SFX.apeRage(this.x); }
    this.chargeNext = true;
  }

  onHit(dx, dy, k) {
    this.sLean.impulse(dx * this.facing * k * 0.6);
    this.sBodyY.impulse(-k * 0.3);
    if (this.state === 'idle' || this.state === 'move') this.setState('hit');
    if (this.state !== 'dying') FX.stars(this.world.particles, this, this.H * 1.0);
  }

  onDie(dx, k) {
    this.facing = -(Math.sign(dx) || 1);     // 맞은 방향으로 뒤로 넘어짐
    this.deathV = 0.8 + k / 250;
    this.flash = 3;
    this.target = null;
    this.world.camera.shake(4);
  }

  updateDying(dt) {
    const t = this.stateTime, H = this.H;
    this.vx *= Math.exp(-6 * dt); this.vy *= Math.exp(-6 * dt);
    this.integrate(dt);
    // 간이 래그돌: 무릎이 꺾인 뒤 중력처럼 가속하며 넘어짐, 바닥에서 한 번 튐
    if (t > 0.06) {
      this.deathV += (4 + 14 * Math.sin(this.deathA)) * dt;
      this.deathA += this.deathV * dt;
      if (this.deathA >= 1.45) {
        this.deathA = 1.45;
        if (this.deathV > 0.8) {
          if (!this.landed) {
            this.landed = true;
            SFX.bodyFall(this.x, true);
            FX.dust(this.world.particles, this.x + this.facing * 0.2 * H, this.y, 10, 1.1);
            this.world.camera.shake(3);
          }
          this.deathV = -this.deathV * 0.22;
        } else this.deathV = 0;
      }
    }
    if (!this.ghosted && t > 0.5) {
      this.ghosted = true;
      FX.ghost(this.world.particles, this.x, this.y, 0.45 * H, null, this.variance.scale * 1.2);
    }
    if (t > 2.6) this.alpha = Math.max(0, 1 - (t - 2.6) / 0.8);
    if (t > 3.4) this.remove = true;
    this.mirror(); this.view.side(dt, this.facing, 14);
    this.gait.update(dt, (l) => this.ideal(l), { enabled: false, liftH: 0 });
    this.computePose(dt);
  }

  // 옆 평면 자세 (원점: x = tx, 바닥 y = 0). 그릴 때 flat()으로 보는 방향에 맞게 돌림
  computePose(dt) {
    const H = this.H, f = this.facing, d = this.def, st = this.state, t = this.stateTime;
    const P = this.pose;
    const maxS = d.speed * this.variance.speed;
    const eb = (d.elbowMax * Math.PI) / 180;
    this.minD = Math.sqrt(this.L.a1 ** 2 + this.L.a2 ** 2 + 2 * this.L.a1 * this.L.a2 * Math.cos(eb));
    const kb = (d.kneeMax * Math.PI) / 180;
    this.legMinD = Math.sqrt(this.L.l1 ** 2 + this.L.l2 ** 2 + 2 * this.L.l1 * this.L.l2 * Math.cos(kb));
    let raise = 0, slam = 0, q = 0;
    if (st === 'windup') raise = Ease.outCubic(clamp(t / d.windup, 0, 1));
    else if (st === 'strike') { q = Ease.inQuad(clamp(t / d.strike, 0, 1)); raise = 1 - q; slam = q; }
    else if (st === 'recover') slam = 1 - Ease.inOutSine(clamp(t / d.recover, 0, 1));

    let armLift = this.arms.N.lift + this.arms.F.lift;
    const speedN = Math.min(1, Math.hypot(this.vx, this.vy) / maxS);
    const dying = st === 'dying';
    const step = dt || 1 / 60;
    const by = dt ? this.sBodyY.update(step, -armLift * (this.gallop ? 0 : 0.3) + (dying ? 0.1 * H : 0)) : this.sBodyY.y;
    const pitch = dt ? this.sPitch.update(step, this.gallop ? 0.12 : 0) : this.sPitch.y;
    const lean = dt ? this.sLean.update(step, clamp(this.fwd / maxS, -1, 2.2) * 0.06 * H) : this.sLean.y;
    const sq = dt ? this.sSquash.update(step, 0) : this.sSquash.y;
    if (dt) {
      this.lookT -= dt;
      if (this.lookT <= 0) { this.lookT = rnd(1.5, 4); this.lookTarget = st === 'idle' && Math.random() < 0.6 ? rnd(-1, 1) : 0; }
      this.sHead.update(step, this.lookTarget);
    }
    const look = this.sHead.y;
    const breath = this.gallop ? Math.sin(this.time * 15) * 0.55 : Math.sin(this.time * 2.3) * (1 - speedN);

    const x = this.tx, y = 0;
    // 질주 자세: 사족 동물처럼 상체를 낮추고 앞으로 숙여 등이 수평에 가까워짐
    if (dt) this.runPose = lerp(this.runPose || 0, this.gallop ? 1 : 0, 1 - Math.exp(-6 * step));
    const rp = this.runPose || 0;
    P.squash = 1 + sq * 0.03;
    P.breath = 1 + breath * 0.015;
    P.hips = { x: x - f * (0.21 - rp * 0.09) * H + lean * 0.3, y: y - (0.34 - rp * 0.0) * H + by * 0.4 };
    P.chest = {
      x: x + f * (0.06 * H - raise * 0.07 * H + slam * 0.10 * H) + lean,
      y: y - 0.55 * H + by - raise * 0.22 * H + slam * 0.09 * H,
    };
    P.chest.x += f * rp * 0.1 * H; P.chest.y += rp * 0.07 * H;
    // 도약: 앞으로 뻗은 팔이 닿은 순간부터 몸이 포물선으로 떠올랐다 내려옴
    let hop = 0;
    if (this.hopT !== undefined && this.hopT < this.hopDur) {
      if (dt) this.hopT += dt;
      const k = Math.min(1, this.hopT / this.hopDur);
      hop = Math.sin(Math.PI * k) * 0.14 * H * (this.gallop ? 1 : 0);
    }
    P.chest.y -= hop; P.hips.y -= hop * 0.8;
    this.hopH = hop / (0.14 * H);
    // 질주 중 팔(어깨)을 앞쪽 위로 들어 올리는 만큼 상체가 앞으로 숙여짐
    const swing = this.gallop ? Math.min(1, armLift / (0.6 * H)) : 0;
    this.swingS = dt ? lerp(this.swingS || 0, swing, 1 - Math.exp(-14 * step)) : this.swingS || 0;
    P.chestRot = f * (0.32 - raise * 0.55 + slam * 0.3 + pitch + rp * 0.18 + this.swingS * 0.16);
    P.head = {
      x: P.chest.x + f * (0.21 * H - raise * 0.05 * H + slam * 0.04 * H + look * 0.025 * H),
      y: P.chest.y + 0.01 * H - raise * 0.06 * H + slam * 0.07 * H + rp * 0.04 * H + (this.swingS || 0) * 0.05 * H,
    };
    P.look = look;
    P.shN = { x: P.chest.x + f * (0.07 * H - raise * 0.04 * H), y: P.chest.y - 0.05 * H };
    P.shF = { x: P.chest.x + f * (0.18 * H - raise * 0.04 * H), y: P.chest.y - 0.08 * H };
    P.hipN = { x: P.hips.x + f * 0.05 * H, y: P.hips.y + 0.03 * H };
    P.hipF = { x: P.hips.x - f * 0.02 * H, y: P.hips.y - 0.03 * H };

    // --- 팔: 팔꿈치는 거의 펴고(최대 굽힘 제한) 어깨 회전으로 움직임 ---
    const walkHand = (limb) => ({ x: limb.x, y: limb.y - limb.lift });
    let gN = walkHand(this.arms.N), gF = walkHand(this.arms.F);
    // 너클 보행 볼트: 짚은 팔이 거의 펴진 막대라서, 몸이 그 팔 위로 넘어가며 들림
    // 반대로 멀리 뻗어 짚은 팔이 닿지 않으면 상체가 그쪽으로 낮아짐
    let vault = 0;
    if (!this.attacking && !dying) {
      let lift = 0, drop = 0;
      const maxD = this.reach * 0.98;
      for (const [g, sh, l] of [[gN, P.shN, this.arms.N], [gF, P.shF, this.arms.F]]) {
        const dx = g.x - sh.x, cur = g.y - sh.y;
        if (!this.gallop && Math.abs(dx) < this.minD) lift = Math.max(lift, Math.sqrt(this.minD * this.minD - dx * dx) - cur);
        if (!this.gallop && !l.stepping && Math.abs(dx) < maxD) drop = Math.max(drop, cur - Math.sqrt(maxD * maxD - dx * dx));
      }
      vault = lift > 0 ? lift : -Math.min(drop, 0.12 * H);
    }
    this.vault = dt ? lerp(this.vault, vault, 1 - Math.exp(-18 * step)) : this.vault;
    const v = this.vault;
    for (const k of ['chest', 'head', 'shN', 'shF']) P[k].y -= v;
    P.hips.y -= v * 0.35; P.hipN.y -= v * 0.35; P.hipF.y -= v * 0.35;

    const R = this.reach * 0.98;
    const hand = (key, g, near) => {
      const sh = near ? P.shN : P.shF;
      if (dying) {
        const tgt = { x: sh.x + f * 0.3 * H, y: sh.y + 0.6 * H };
        const prev = P[key] || g;
        const k = 1 - Math.exp(-7 * step);
        return { x: lerp(prev.x, tgt.x, k), y: lerp(prev.y, tgt.y, k) };
      }
      if (!this.attacking) return g;
      if (st === 'recover') return this.slamHands[near ? 'N' : 'F'];
      const aUp = -Math.PI / 2 - f * (near ? 0.45 : 0.3);
      if (st === 'windup') {
        const hs = this.handStart[near ? 'N' : 'F'];
        const sx = x + hs.x, sy = y + hs.y;
        const a0 = Math.atan2(sy - sh.y, sx - sh.x), d0 = Math.hypot(sx - sh.x, sy - sh.y);
        const a = a0 + sweep(a0, aUp, -f) * raise;
        const r = lerp(d0, R, raise);
        return { x: sh.x + Math.cos(a) * r, y: sh.y + Math.sin(a) * r };
      }
      // strike: 어깨를 축으로 위에서 앞쪽 땅까지 한 번에 휘두름
      const gy = y + (near ? 0.05 : -0.05) * H;
      const th = Math.asin(clamp((gy - sh.y) / R, -1, 1));
      const aDown = f > 0 ? th : Math.PI - th;
      const a = aUp + sweep(aUp, aDown, f) * q;
      this.slamHands[near ? 'N' : 'F'] = { x: sh.x + Math.cos(aDown) * R, y: gy };
      return { x: sh.x + Math.cos(a) * R, y: sh.y + Math.sin(a) * R };
    };
    P.handN = hand('handN', gN, true);
    P.handF = hand('handF', gF, false);
    // 질주 중 공중에 든 팔은 팔꿈치를 펴고 어깨로만 휘두름 (주먹이 안쪽으로 말리지 않게)
    if (this.gallop && !this.attacking && !dying) {
      for (const [k, l, sh] of [['handN', this.arms.N, P.shN], ['handF', this.arms.F, P.shF]]) {
        if (!l.stepping) continue;
        const h = P[k], dx = h.x - sh.x, dy = h.y - sh.y, d = Math.hypot(dx, dy) || 1;
        const want = this.reach * 0.97;
        if (d < want) P[k] = { x: sh.x + (dx / d) * want, y: sh.y + (dy / d) * want };
      }
    }
    P.footN = { x: this.legs.N.x, y: this.legs.N.y - this.legs.N.lift };
    P.footF = { x: this.legs.F.x, y: this.legs.F.y - this.legs.F.lift };
    // 질주 중 뒷다리: 이동에 크게 관여하지 않음. 서 있는 자리 근처에서
    // 팔을 뻗을 땐 살짝 뒤로, 도약 중엔 살짝 들려 앞으로 따라옴 (엉덩이 회전 작게)
    if (this.gallop) {
      const hopK = this.hopT !== undefined && this.hopT < this.hopDur ? this.hopT / this.hopDur : -1;
      const reachK = clamp(((this.arms.N.x - x) * f - 0.3 * H) / (0.3 * H), 0, 1);
      for (const [k, l] of [['footN', this.legs.N], ['footF', this.legs.F]]) {
        const base = this.ideal({ kind: 'leg', near: l.near });
        let off = -0.14 * H * reachK, lift = 0;
        if (hopK >= 0) { off = lerp(-0.14 * H, 0.06 * H, hopK); lift = Math.sin(Math.PI * hopK) * 0.11 * H; }
        P[k] = { x: base.x + f * off, y: base.y - lift };
      }
    }
    // 돌진 후 공격하며 미끄러지는 동안: 발이 뒤에 박혀 다리가 늘어나지 않게 계속 종종걸음으로 따라옴
    const sv = Math.hypot(this.vx, this.vy);
    if (this.attacking && sv > 8 && !dying) {
      const k01 = Math.min(1, sv / 80);
      for (const [k, l, ph] of [['footN', this.legs.N, 0], ['footF', this.legs.F, Math.PI]]) {
        const base = this.ideal({ kind: 'leg', near: l.near });
        const lift = Math.max(0, Math.sin(this.time * 20 + ph)) * 0.07 * H * k01;
        P[k] = { x: base.x, y: base.y - lift };
        l.px = l.x = base.x; l.py = l.y = base.y;   // 멈추면 그 자리에 딛음
      }
    }
    if (dying) this.collapse(P, x, f, clamp(this.deathA / 1.45, 0, 1));
    P.raise = raise;
  }
  // 죽음: 앞으로 풀썩 엎어져 배를 깔고 눕고 팔은 앞으로 늘어짐
  collapse(P, x, f, k) {
    const H = this.H, to = (o, lx, ly, e = k) => { o.x = lerp(o.x, x + f * lx * H, e); o.y = lerp(o.y, ly * H, e); };
    to(P.hips, -0.24, -0.19); to(P.chest, 0.08, -0.23); to(P.head, 0.36, -0.13, k * k);
    to(P.shN, 0.13, -0.24); to(P.shF, 0.2, -0.26); to(P.hipN, -0.2, -0.16); to(P.hipF, -0.26, -0.2);
    to(P.handN, 0.56, -0.02, k * k); to(P.handF, 0.72, -0.05, k * k); to(P.footN, -0.12, 0); to(P.footF, -0.42, -0.02);
    P.chestRot = lerp(P.chestRot, f * 0.42, k);
  }

  // --- 그리기 ---
  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a);
    this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }

  drawShadow(ctx, a) {
    const { ox, oy } = this.interp(a);
    const H = this.H;
    const lie = this.deathA / 1.45;
    const hk = this.hopH || 0, lk = this.landK || 0;   // 도약 높이(0~1) / 착지 직후
    ctx.globalAlpha = (0.16 * (1 - 0.45 * hk) + 0.06 * lk) * this.alpha;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(this.x + ox + this.view.c * 0.1 * H, this.y + oy + (0.01 - 0.04 * this.view.n) * H, ((0.48 - 0.12 * Math.abs(this.view.n)) + lie * 0.08) * H * (1 - 0.2 * hk + 0.05 * lk), (0.12 + 0.07 * Math.abs(this.view.n)) * H * (1 - 0.25 * hk), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  draw(ctx, a) {
    const { ox, oy } = this.interp(a);
    const P = this.pose, H = this.H, v = this.view, f = this.facing;
    const c = charColors(this, this.def.colors);
    const white = this.flash > 0;
    const body = white ? '#fff' : c.body, far = white ? '#fff' : c.far, face = white ? '#fff' : c.plate;
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy);
    if (P.squash !== 1) ctx.scale(1 / P.squash, P.squash);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    // lat: 옆모습 0 → 앞·뒷모습 1. 팔다리 사이 간격과 얼굴 폭이 벌어짐
    const lat = (this.lat = Math.min(1, Math.abs(v.n) * 1.3)), front = v.n > 0.35, back = v.n < -0.35;
    const wA = lerp(0.09, 0.24, lat) * H * v.f, wL = lerp(0.09, 0.17, lat) * H * v.f, dx = 0.055 * lat * H * f;
    const shN = { x: P.shN.x + dx, y: P.shN.y }, shF = { x: P.shF.x - dx, y: P.shF.y };
    const legN = this.legPart(P.hipN, P.footN, body, wL), legF = this.legPart(P.hipF, P.footF, front || back ? body : far, -wL);
    const armN = this.armPart(shN, P.handN, body, wA), armF = this.armPart(shF, P.handF, front || back ? body : far, -wA);
    const torso = { t: this.torsoPath(P), color: body }, head = [{ t: this.headPath(P), color: body }, this.browPart(P, body)];
    const belly = () => {       // 배 쪽의 밝은 털 (몸통 안으로 잘라 그림). 등을 보이면 안 보임
      const k = clamp(1 + v.n * 2.5, 0, 1);
      if (white || !k) return;
      const ux = (P.chest.x - P.hips.x) * f, uy = P.chest.y - P.hips.y, d = Math.hypot(ux, uy) || 1, bx = -uy / d * 0.17 * H * f, by = ux / d * 0.17 * H;   // 몸통 축에서 배 쪽으로
      const A = this.flat(P.hips.x + bx, P.hips.y + by), B = this.flat(P.chest.x + bx, P.chest.y + by);
      ctx.save();
      smoothPath(ctx, torso.t); ctx.clip();
      ctx.fillStyle = this.def.colors.silver;
      ctx.beginPath();
      ctx.ellipse((A.x + B.x) / 2, (A.y + B.y) / 2, Math.hypot(B.x - A.x, B.y - A.y) / 2 + 0.1 * H, (0.09 + 0.07 * lat) * k * H, Math.atan2(B.y - A.y, B.x - A.x), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };
    if (front) {                // 얼굴이 이쪽: 뒷다리 → 몸통 → 팔 → 머리
      drawMerged(ctx, [legF]); drawMerged(ctx, [legN]); drawMerged(ctx, [torso]); belly();
      drawMerged(ctx, [armF]); drawMerged(ctx, [armN]); drawMerged(ctx, head); this.drawFace(ctx, P, face);
    } else if (back) {          // 등이 이쪽: 얼굴 → 머리 → 팔 → 몸통 → 뒷다리
      this.drawFace(ctx, P, face); drawMerged(ctx, head); drawMerged(ctx, [armF]); if (lat > 0.9) drawMerged(ctx, [armN]);
      drawMerged(ctx, [torso]); belly();
      drawMerged(ctx, [legF]); drawMerged(ctx, lat > 0.9 ? [legN] : [legN, armN]);
    } else {
      // 뒤쪽 팔다리 + 몸통 + 머리를 하나의 실루엣으로 (외곽선 먼저, 채우기 나중)
      drawMerged(ctx, [legF, armF, torso, ...head]); belly(); this.drawFace(ctx, P, face);
      // 앞쪽 다리·팔 (몸통 위에 겹치므로 따로 외곽선)
      drawMerged(ctx, [legN, armN]);
    }
    ctx.restore();
  }

  // 옆 평면 좌표 + 옆으로 벌어진 거리 s → 화면 (발밑 기준)
  flat(px, py, s = 0) {
    const x = (px - this.tx) * this.facing, v = this.view, o = v.p(x, py, s);
    if (v.n < 0) o.y -= x * v.n * K * 0.35;   // 뒷모습은 앞뒤 길이가 위로 쌓여 키가 커 보이므로 덜 누름
    return o;
  }
  // 옆모습 윤곽(조절점)을 보는 방향의 덩어리로. rings = [앞뒤, 위아래, 옆 폭, 위아래 폭] (옆 평면 좌표)
  // 머리는 앞뒤로 덜 눌러(깊이를 줄여) 앞에서 봤을 때 길쭉해지지 않게
  onHead(x, y, w = 0) {
    const h = this.headAt(this.pose), H = this.H, o = this.flat(h.x, h.y), v = this.view, q = v.p(x * H, y * H, w * this.lat * H * v.f);
    return { x: o.x + q.x, y: o.y + q.y - (x - 0.05) * H * v.n * K * 0.5 };
  }
  blob(q, rings) {
    const v = this.view, f = this.facing, L = (x) => (x - this.tx) * f;
    if (Math.abs(v.n) < 0.1) return q.map(([x, y]) => { const o = v.p(L(x), y); return [o.x, o.y]; });
    return bodyHull(v, sample(q, 2).map(([x, y]) => [L(x), y]), rings.map(([x, y, w, h]) => [L(x), y, w, h]));
  }

  // 몸통: 엉덩이~등~어깨~가슴을 하나의 매끈한 곡선으로 (타원 두 개를 붙이면 등에 혹이 생김)
  torsoPath(P) {
    const H = this.H, f = this.facing, C = P.chest, Hp = P.hips, b = P.breath;
    const r = P.chestRot - f * 0.32, cr = Math.cos(r), sr = Math.sin(r);
    const c = (lx, ly) => { const x = f * lx * H * b, y = ly * H * b; return [C.x + x * cr - y * sr, C.y + x * sr + y * cr]; };
    const h = (lx, ly) => [Hp.x + f * lx * H, Hp.y + ly * H];
    const q = [h(-0.13, 0.08), h(-0.16, -0.04), h(-0.11, -0.12), c(-0.22, -0.17), c(0.04, -0.25), c(0.3, -0.02), c(0.2, 0.2), h(0.24, 0.22), h(0.04, 0.18), h(-0.08, 0.14)];
    const C0 = c(0.03, -0.01), H0 = h(0.03, 0.02);
    return this.blob(q, [[C0[0], C0[1], 0.27 * H, 0.2 * H], [H0[0], H0[1], 0.21 * H, 0.15 * H]]);
  }

  // 머리: 뒤쪽 위로 뾰족 솟은 정수리(시상릉), 목 없이 어깨에 붙음
  // 뒷모습에선 머리가 어깨에 다 가리지 않게 살짝 위로
  headAt(P) { const n = Math.max(0, -this.view.n - 0.12); return { x: P.head.x, y: P.head.y - 0.14 * n * this.H }; }
  headPath(P) {
    const H = this.H, f = this.facing, h = this.headAt(P);
    const q = (lx, ly) => [h.x + f * lx * H, h.y + ly * H];
    const v = this.view, side = [q(0.0, -0.18), q(-0.22, -0.17), q(-0.14, 0.0), q(-0.1, 0.13), q(0.12, 0.19), q(0.2, 0.12), q(0.25, -0.07), q(0.13, -0.165)];
    if (Math.abs(v.n) < 0.1) return this.blob(side);
    // 옆모습의 앞뒤 폭을 줄인 윤곽 + 좌우로 둥근 머리통
    const k = 1 - 0.6 * this.lat;
    return this.blob(side.map(([x, y]) => [h.x + (x - h.x) * k, y]), [[h.x, h.y - 0.02 * H, 0.185 * H, 0.15 * H], [h.x + f * 0.05 * H, h.y + 0.05 * H, 0.15 * H, 0.12 * H]]);
  }

  // 눈썹 선반: 머리 실루엣에 붙어서 앞으로 튀어나온 처마
  browPart(P, color) {
    const H = this.H, f = this.facing, h = P.head, mad = this.attacking ? 0.015 : 0;
    const at = (x, y, w) => { const o = this.onHead(x, y, w); return [o.x, o.y]; };
    const n = [at(0.0, -0.1, 0.13), at(0.13, -0.095, 0.12), at(0.245, -0.07 + mad, 0)];
    return { m: this.lat > 0.2 ? [...n, at(0.13, -0.095, -0.12), at(0.0, -0.1, -0.13)] : n, w: 0.065 * H, color };
  }

  // 관절은 옆 평면에서 풀고, 세 점을 보는 방향으로 돌린 뒤 굵기를 입힘. w = 몸 가운데에서 옆으로 벌어진 거리
  armPart(sh, hand, color, w) {
    solve2(sh.x, sh.y, hand.x, hand.y, this.L.a1, this.L.a2, this.facing, ik, this.minD);
    const H = this.H, a = this.flat(sh.x, sh.y, w * 0.85), j = this.flat(ik.jx, ik.jy, w), e = this.flat(ik.ex, ik.ey, w);
    // 어깨는 두껍고 손목으로 갈수록 가늘어지는 기둥 + 각진 주먹(너클)
    return { t: taper([a.x, a.y, j.x, j.y, e.x, e.y], [0.3 * H, 0.21 * H, 0.15 * H], 'fist', this.view.f, H), color };
  }

  legPart(hip, foot, color, w) {
    solve2(hip.x, hip.y, foot.x, foot.y, this.L.l1, this.L.l2, -this.facing, ik, this.legMinD);
    const H = this.H, a = this.flat(hip.x, hip.y, w), j = this.flat(ik.jx, ik.jy, w), e = this.flat(ik.ex, ik.ey, w);
    return { t: taper([a.x, a.y, j.x, j.y, e.x, e.y], [0.23 * H, 0.17 * H, 0.16 * H], 'foot', this.view.f, H, Math.abs(this.view.c)), color };
  }

  // 얼굴: 옆모습에선 한쪽 눈만, 앞모습에선 두 눈·콧구멍이 다 보임
  drawFace(ctx, P, face) {
    const H = this.H, f = this.facing, h = P.head, V = this.view, lat = this.lat, n = V.n, white = this.flash > 0;
    const at = (x, y, w = 0) => this.onHead(x, y, w);
    // 얼굴판: 위는 일자(눈썹 선반), 아래로 좁아지며 주둥이가 앞으로 불룩한 방패 모양. 털보다 밝음
    ctx.fillStyle = face; ctx.lineWidth = n < -0.35 ? 3 : 1.7; ctx.strokeStyle = OUT;
    if (lat < 0.15) {
      const m = (...a) => { const o = []; for (let i = 0; i < a.length; i += 2) { const q = at(a[i], a[i + 1]); o.push(q.x, q.y); } return o; };
      ctx.beginPath(); ctx.moveTo(...m(0.07, 0));
      for (const q of [[0.07, -0.05, 0.12, -0.05], [0.18, -0.05, 0.22, -0.04], [0.29, -0.03, 0.31, 0.05], [0.31, 0.15, 0.17, 0.15], [0.08, 0.14, 0.07, 0.07]]) ctx.quadraticCurveTo(...m(...q));
      ctx.closePath();
    } else {
      const pts = [];
      for (const [x, y, w] of FACE) for (const sd of [-1, 1]) { const o = at(x, y, w * sd); pts.push([o.x, o.y]); }
      smoothPath(ctx, even(hull(pts), 14));
    }
    ctx.fill(); ctx.stroke();
    if (n < -0.55) return;
    const mad = this.attacking ? 0.012 : 0, ink = white ? '#999' : '#24201d', dead = this.state === 'dying';
    for (const sd of n > 0.4 ? [-1, 1] : [1]) {
      // 눈: 흰자 + 앞쪽으로 쏠린 검은 눈동자, 윗부분은 눈썹뼈에 눌려 일자로 잘림 (매서운 눈매). g = 코가 있는 쪽
      const e = at(0.15, -0.02, 0.075 * sd), g = V.f * sd, ew = 0.032 * H, eh = 0.026 * H;
      const X = (x) => e.x + g * (x - 0.15) * H, Y = (y) => e.y + (y + 0.02) * H;
      ctx.lineCap = 'round';
      if (dead) {
        const r = 0.022 * H; ctx.strokeStyle = ink; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(e.x - r, e.y - r); ctx.lineTo(e.x + r, e.y + r); ctx.moveTo(e.x + r, e.y - r); ctx.lineTo(e.x - r, e.y + r); ctx.stroke();
        continue;
      }
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(X(0.1), Y(-0.04)); ctx.lineTo(X(0.21), Y(-0.03 + mad));
      ctx.lineTo(X(0.22), Y(0.04)); ctx.lineTo(X(0.09), Y(0.04)); ctx.closePath();
      ctx.clip();
      ctx.beginPath(); ctx.ellipse(e.x, e.y, ew, eh, 0, 0, Math.PI * 2);
      ctx.fillStyle = white ? '#fff' : '#f1ede4'; ctx.fill();
      ctx.fillStyle = OUT;
      ctx.beginPath(); ctx.ellipse(e.x + g * 0.012 * H, e.y + 0.003 * H, 0.015 * H, 0.018 * H, 0, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.ellipse(e.x, e.y, ew, eh, 0, 0, Math.PI * 2);
      ctx.lineWidth = 1.3; ctx.strokeStyle = OUT; ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = ink; ctx.lineWidth = 2.0;
      ctx.beginPath(); ctx.moveTo(X(0.11), Y(-0.04)); ctx.lineTo(X(0.19), Y(-0.032 + mad)); ctx.stroke();
    }
    // 코: 콧등 없이 납작하고 넓은 코 덩어리 + 앞을 향한 콧구멍
    const q = at(0.245, 0.025);
    ctx.fillStyle = white ? '#bbb' : '#6b6158';
    ctx.beginPath(); ctx.ellipse(q.x, q.y, 0.05 * H, 0.032 * H, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = ink;
    for (const sd of n > 0.4 ? [-1, 1] : [1]) { const o = at(0.27, 0.032, 0.022 * sd); ctx.beginPath(); ctx.ellipse(o.x, o.y, 0.014 * H, 0.011 * H, 0, 0, Math.PI * 2); ctx.fill(); }
    // 입: 양끝이 처진 굳은 입
    ctx.lineWidth = 1.8; ctx.strokeStyle = ink; ctx.lineCap = 'round';
    ctx.beginPath();
    const dr = 0.009 * lat, a0 = at(0.2, 0.106 + dr * 1.8, 0.06), a1 = at(0.24, 0.098, 0.03), a2 = at(0.28, 0.102 - dr);
    ctx.moveTo(a0.x, a0.y); ctx.quadraticCurveTo(a1.x, a1.y, a2.x, a2.y);
    if (n > 0.4) { const b1 = at(0.24, 0.098, -0.03), b0 = at(0.2, 0.106 + dr * 1.8, -0.06); ctx.quadraticCurveTo(b1.x, b1.y, b0.x, b0.y); }
    ctx.stroke();
  }

  drawDebug(ctx) {
    ctx.fillStyle = '#e33';
    for (const l of this.gait.limbs) { const g = this.ground(l.px); ctx.beginPath(); ctx.arc(g.x, g.y, 3, 0, Math.PI * 2); ctx.fill(); }
    ctx.fillStyle = '#333'; ctx.font = '10px system-ui';
    ctx.fillText(this.state, this.x - 14, this.y + 16);
  }
}

// 외곽선을 전부 먼저 그리고 채우기를 나중에 → 겹치는 부위 사이 선이 사라져 한 덩어리로 보임
function drawMerged(ctx, parts) {
  for (let pass = 0; pass < 2; pass++) {
    for (const p of parts) {
      ctx.strokeStyle = pass ? p.color : OUT;
      ctx.fillStyle = pass ? p.color : OUT;
      if (p.m) {
        ctx.beginPath(); ctx.moveTo(p.m[0][0], p.m[0][1]); for (let i = 1; i < p.m.length; i++) ctx.lineTo(p.m[i][0], p.m[i][1]);
        ctx.lineWidth = p.w + (pass ? 0 : 3.6); ctx.stroke();
      } else if (p.l) {
        const [ax, ay, jx, jy, ex, ey] = p.l;
        ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(jx, jy); ctx.lineTo(ex, ey);
        ctx.lineWidth = p.w + (pass ? 0 : 3.6); ctx.stroke();
        if (p.end) { ctx.beginPath(); ctx.arc(ex, ey - p.end * 0.25, p.end + (pass ? 0 : 2.5), 0, Math.PI * 2); ctx.fill(); }
      } else if (p.t) {
        smoothPath(ctx, p.t);
        if (pass) ctx.fill(); else { ctx.lineWidth = 3.6; ctx.stroke(); }
      } else if (p.p) {
        // 닫힌 곡선: 각 변의 중점을 지나는 2차 곡선 (꼭짓점은 조절점)
        const q = p.p, n = q.length;
        ctx.beginPath();
        ctx.moveTo((q[n - 1][0] + q[0][0]) / 2, (q[n - 1][1] + q[0][1]) / 2);
        for (let i = 0; i < n; i++) {
          const a = q[i], b = q[(i + 1) % n];
          ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
        }
        ctx.closePath();
        if (pass) ctx.fill(); else { ctx.lineWidth = 3.6; ctx.stroke(); ctx.fill(); }
      } else {
        const [x, y, rx, ry, rot] = p.e;
        ctx.beginPath(); ctx.ellipse(x, y, rx + (pass ? 0 : 2.5), ry + (pass ? 0 : 2.5), rot, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
}

// 가늘어지는 팔다리 다각형: 관절 3점(A,J,E)과 각 지점 굵기. 끝은 주먹(fist) 또는 발(foot)
// cs: 발이 옆으로 보이는 정도 (1 = 옆모습, 0 = 앞·뒷모습이면 발이 짧고 둥글게)
function taper(l, w, end, f, H, cs = 1) {
  const [ax, ay, jx, jy, ex, ey] = l;
  const n = (dx, dy) => { const d = Math.hypot(dx, dy) || 1; return [-dy / d, dx / d]; };
  const n1 = n(jx - ax, jy - ay), n2 = n(ex - jx, ey - jy);
  let nj = [n1[0] + n2[0], n1[1] + n2[1]]; const dj = Math.hypot(nj[0], nj[1]) || 1; nj = [nj[0] / dj, nj[1] / dj];
  const L = [], R = [];
  const add = (x, y, nn, ww) => { L.push([x + nn[0] * ww / 2, y + nn[1] * ww / 2]); R.push([x - nn[0] * ww / 2, y - nn[1] * ww / 2]); };
  add(ax, ay, n1, w[0]); add(jx, jy, nj, w[1]);
  const tip = [];
  const d2l = Math.hypot(ex - jx, ey - jy) || 1, dx = (ex - jx) / d2l, dy = (ey - jy) / d2l;
  if (end === 'fist') {
    // 팔뚝 방향 기준의 각진 주먹(너클): 손목에서 살짝 넓어지고 끝은 평평
    const r = w[2] * 0.62;
    add(ex - dx * r * 0.9, ey - dy * r * 0.9, n2, w[2]);
  } else {
    add(ex, ey - 0.09 * H, n2, w[2]);
    // 발: 굵은 발목이 발등으로 넓게 이어지고, 발가락·뒤꿈치는 둥글게
    const k = 0.62 + 0.38 * cs, X = (a) => ex + f * a * k * H, dn = 0.02 * (1 - cs);
    tip.push([X(0.08), ey - 0.05 * H], [X(0.13), ey - 0.02 * H], [X(0.13), ey + (0.01 + dn) * H],
      [X(0.09), ey + (0.02 + dn) * H], [X(-0.03), ey + (0.02 + dn) * H], [X(lerp(-0.12, -0.08, cs)), ey + (0.005 + dn) * H], [X(lerp(-0.12, -0.085, cs)), ey - 0.04 * H]);
  }
  // L/R 중 앞쪽(f 방향) 면을 먼저 → 끝 → 뒤쪽 면
  const front = (L[L.length - 1][0] - R[R.length - 1][0]) * f > 0 ? L : R, back = front === L ? R : L;
  if (end === 'fist') {
    const r = w[2] * 0.62, sg = front === L ? 1 : -1, nx = n2[0] * sg, ny = n2[1] * sg;
    tip.push([ex - dx * r * 0.5 + nx * r, ey - dy * r * 0.5 + ny * r], [ex + dx * r * 0.3 + nx * r * 0.85, ey + dy * r * 0.3 + ny * r * 0.85],
      [ex + dx * r * 0.3 - nx * r * 0.7, ey + dy * r * 0.3 - ny * r * 0.7], [ex - dx * r * 0.5 - nx * r, ey - dy * r * 0.5 - ny * r]);
  }
  // 어깨/엉덩이 쪽은 둥근 반원 캡 (몸통 위에 평평한 윗변이 보이지 않게)
  const d0 = Math.hypot(jx - ax, jy - ay) || 1, ux = (ax - jx) / d0, uy = (ay - jy) / d0;
  const cap = [], r0 = w[0] / 2;
  const fs = front === L ? 1 : -1;  // 앞면 쪽 법선 부호
  for (let i = 1; i < 6; i++) {
    const t = (i / 6) * Math.PI;
    const cx = Math.cos(t), sx = Math.sin(t);
    // back 쪽 법선 → 위(u) → front 쪽 법선 으로 반원
    cap.push([ax + (-fs * n1[0] * cx + ux * sx) * r0, ay + (-fs * n1[1] * cx + uy * sx) * r0]);
  }
  return [...front, ...tip, ...back.reverse(), ...cap];
}

function smoothPath(ctx, q) {
  const n = q.length;
  ctx.beginPath();
  ctx.moveTo((q[n - 1][0] + q[0][0]) / 2, (q[n - 1][1] + q[0][1]) / 2);
  for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; ctx.quadraticCurveTo(a[0], a[1], (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); }
  ctx.closePath();
}
