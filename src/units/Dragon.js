import { fireHit } from '../ai/Burn.js';
import { Unit } from './Unit.js';
import { Spring } from '../anim/Spring.js';
import { solve2 } from '../anim/IK.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, separation, isFoe } from '../ai/Steering.js';
import { addFear } from '../ai/Morale.js';
import * as AI from '../ai/DragonBrain.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';
import { View, K } from '../anim/View.js';

// 드래곤 (신화): 4족 서양 드래곤. 몸통·목·꼬리·다리 모두 마디 도형 사슬(캡슐 연결), 마디마다 윤곽선.
// 단위는 R(= height). 원점 = 발밑, 앞 = +x, 위 = -y. 시안: previews/src/dragon-final.html
// 공격: 불 뿜기(파티클 불, 범위) / 꼬리 휘두르기(몸 둘레) / 물기(가까운 적)
// 어디로 날아갈지·불을 언제 어디에 뿜을지는 ai/DragonBrain.js가 고름
const OUT = '#1a1a1a';
const D = Math.PI / 180;
const rnd = (a, b) => a + Math.random() * (b - a);
const ease = (k) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(k, 0, 1));
const GRID = [];

const BETA = 0.62;                                          // 한 주기 중 디딤 비율
const PH = { HN: 0, FN: 0.25, HF: 0.5, FF: 0.75 };          // 걷기: 측면 순서
const LEGS = {   // 뿌리(몸 기준), 발목 기준 위치, 뼈 길이, 굵기, 굽는 방향
  FN: { root: [.15, -.74], home: .36, l1: .36, l2: .34, r: .2, front: true, near: true },
  FF: { root: [.32, -.74], home: .6, l1: .36, l2: .34, r: .18, front: true, near: false },
  HN: { root: [-.78, -.78], home: -.65, l1: .38, l2: .34, r: .26, front: false, near: true },
  HF: { root: [-.6, -.78], home: -.4, l1: .38, l2: .34, r: .23, front: false, near: false },
};
const DEPTH = 0.72;     // 몸이 길어 앞뒤 깊이는 조금 덜 누름
const FAR_DX = 0.16;
const MOUTH_X = AI.MOUTH_X;
const FL_DRAG = 1.4, FL_HIT = 0.22, FL_SHOW = 0.62, FL_SPREAD = 0.07, FL_LAND = 0.85;   // + 옆 퍼짐 비율 / 땅에 닿은 뒤 남는 속도   // 불: 공기 저항 / 땅에 닿기까지 시간(초) / 수명 중 불꽃으로 보이는 비율 (뒤는 연기)   // 먼 쪽 다리는 살짝 앞으로 밀어 그림 (깊이감)

// ---- 자세 목표 (각도: 도). 마디별 굽힘 값은 시안 그대로 ----
const IDLE = { neck: [-62, 22, 22, 12], head: -5, jaw: 6, tail: [-8, -5, 5, 8, 5, -4, -8], cdy: 0, hdy: 0, open: 0 };
const FIRE_W = { neck: [-74, 16, 14, 12], head: -20, jaw: 30, tail: [4, 14, 18, 18, 16, 10, 6], cdy: -0.05, hdy: 0.03, open: 1 };
const FIRE_S = { neck: [-50, 16, 16, 8], head: 0, jaw: 34, tail: [4, 14, 18, 18, 16, 10, 6], cdy: -0.03, hdy: 0.02, open: 1 };
const TAIL_W = { neck: [-62, 22, 22, 12], head: -5, jaw: 10, tail: [8, 16, 20, 20, 16, 12, 8], cdy: 0.04, hdy: -0.06, open: 0.55 };
const TAIL_S = { neck: [-45, 14, 24, 20], head: 12, jaw: 6, tail: [-30, -40, -35, -30, -25, -20, -10], cdy: 0.03, hdy: -0.02, open: 0.4 };
const BITE_W = { neck: [-80, 14, 16, 16], head: -8, jaw: 40, tail: [-8, -5, 5, 8, 5, -4, -8], cdy: -0.03, hdy: 0.02, open: 0.25 };
const BITE_S = { neck: [-20, 26, 26, 14], head: 14, jaw: 40, tail: [-8, -5, 5, 8, 5, -4, -8], cdy: 0.05, hdy: -0.01, open: 0.2 };
const TAKEOFF = { neck: [-40, 12, 10, 6], head: 4, jaw: 8, tail: [6, 4, 2, 0, -2, -3, -3], cdy: -0.1, hdy: 0.06, open: 1 };
const FLY = { neck: [-34, 10, 10, 6], head: 6, jaw: 4, tail: [2, 2, 0, -2, -2, 0, 0], cdy: -0.03, hdy: 0.03, open: 1 };
const LAND = { neck: [-58, 18, 18, 10], head: -6, jaw: 10, tail: [-6, -4, 2, 4, 4, 0, -4], cdy: -0.06, hdy: 0.05, open: 1 };
// 죽음: 고개를 떨구되 머리는 땅 위에 누움 (주둥이가 땅에 박히지 않게)
const DEAD = { neck: [10, 14, 10, 4], head: -30, jaw: 10, tail: [-2, 0, 2, 0, -2, 0, 2], cdy: 0.3, hdy: 0.3, open: 0 };
// 날개: 접은 자세 / 편 자세(날개 위) / 편 자세(날개 아래). fan = [손가락 각도, 길이]
const WING_FOLD = { a1: 235, a2: 165, fan: [[140, .55], [128, .52], [116, .48], [104, .42]] };
const WING_UP = { a1: 250, a2: 285, fan: [[215, .95], [190, 1.15], [165, 1.1], [122, 1.0]] };
const WING_DOWN = { a1: 296, a2: 335, fan: [[262, .85], [238, 1.0], [214, .95], [172, .88]] };
// 날 때 내려치는 날개: 팔을 뒤·아래로 휘둘러 막이 몸 옆으로 내려옴
const WING_LOW = { a1: 212, a2: 158, fan: [[158, .95], [136, 1.05], [114, .95], [94, .8]] };
const mixWing = (a, b, k) => ({ a1: lerp(a.a1, b.a1, k), a2: lerp(a.a2, b.a2, k), fan: a.fan.map(([x, l], i) => [lerp(x, b.fan[i][0], k), lerp(l, b.fan[i][1], k)]) });

const cloneT = (t) => ({ neck: t.neck.slice(), head: t.head, jaw: t.jaw, tail: t.tail.slice(), cdy: t.cdy, hdy: t.hdy, open: t.open });
const sumA = (a) => a.reduce((s, v) => s + v, 0);

export class Dragon extends Unit {
  constructor(world, x, y) {
    super(world, 'dragon', x, y);
    this.H = this.def.height * this.variance.scale;
    this.phase = Math.random();
    this.sBob = new Spring(1.6, 0.5);
    this.sHead = new Spring(2.2, 0.35);
    this.sTail = new Spring(1.8, 0.3);
    this.cur = cloneT(IDLE);
    this.flapPh = Math.random() * 6;
    this.flutter = -rnd(3, 8);          // 음수면 대기 중, 0 이상이면 날개를 파닥이는 중
    this.cooldown = rnd(0.05, 0.25);
    this.fireCD = 0;   // 처음 사정거리에 들어오면 바로 불
    this.escCD = 0; this.recentHit = 0; this.pain = 0; this.escape = false;
    this.goal = null; this.spot = null;   // 비행 목표 무리 / 내려앉을 곳
    this.mission = null; this.fanB = null; this.here = { v: 0, d: 0, n: 0 }; this.fireWait = 0;   // 판단 결과 (think)
    this.fpx = this.fpy = 0; this.aimO = null; this.aimT = 0; this.lostT = 0;   // 불이 떨어지는 지점 / 겨누는 적
    this.tailCD = 0;
    this.alt = 0;                     // 날 때 지면에서 뜬 높이(px)
    this.flyCD = rnd(0, 2);
    this.fireAcc = 0; this.tickT = 0;
    this.flames = [];                 // 판정용 불덩이 (그려지는 불 파티클과 같은 궤적, 시뮬레이션 쪽에서 따로 굴림)
    this.deathK = 0; this.ghosted = false; this.landed = false;
    this.P = {};
    this.view = new View(this.facing, 0.95);   // 몸이 아주 길어 비스듬한 앞·뒷모습까지만
    this.atk = null;
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }

  // 보는 방향: 불은 불줄기 쪽, 물 땐 목표, 걷고 날 땐 가는 쪽. 몸이 커서 천천히 돎
  turn(dt) {
    const v = this.view, H = this.H, f = this.facing, st = this.state, t = this.target && this.target.alive ? this.target : null, sp = Math.hypot(this.vx, this.vy);
    const rate = this.alt > 5 ? 6 : 5, at = (m) => v.look(dt, f * Math.max((t.x - this.x) * f, m * H), t.y - this.y, rate);
    if (this.attacking) {
      if (this.atk === 'fire' && st !== 'recover') v.look(dt, f, this.fireSlope ?? 0, rate);
      else if (this.atk === 'bite' && t) at(1.5);
      else v.to(dt, v.t, rate);
    } else if (st === 'hit') v.to(dt, v.t, rate);
    else if (st === 'fly' || st === 'takeoff' || st === 'land') { if (sp > 20) v.look(dt, f * Math.max(this.vx * f, 0.25 * sp), this.vy, rate); else v.side(dt, f, rate); }
    else if (t && (sp < 8 || Math.hypot(t.x - this.x, t.y - this.y) < 4 * H)) at(1);
    else if (sp > 8) v.look(dt, f * Math.max(this.vx * f, 0.1), this.vy, rate);
    else v.to(dt, v.t, rate);
  }
  // 그려진 입의 위치 (유닛 기준 바닥 좌표, H 단위). 불·물기 효과가 여기서 나감
  mouthAt() { const v = this.view, m = this.P.mouth[0]; return { x: m * v.c, y: m * v.n * K * DEPTH }; }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    this.flameStep(dt);
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H, vs = this.variance.speed;

    this.cooldown -= dt; this.fireCD -= dt; this.tailCD -= dt; this.flyCD -= dt; this.escCD -= dt; this.recentHit -= dt;
    this.pain *= Math.exp(-1.2 * dt);   // 최근 1초쯤 사이에 깎인 체력
    if (this.fireCD > 0) this.fireWait = 0; else if (!(this.attacking && this.atk === 'fire')) this.fireWait += dt;   // 불이 준비된 채 못 쓰고 있는 시간
    let fresh = false;
    if (!this.attacking) {
      this.retarget -= dt;
      if (this.retarget <= 0 || (this.target && !this.target.alive)) { this.think(); fresh = true; }
    }
    const t = this.target && this.target.alive ? this.target : null;
    if (this.flightStep(dt)) { this.turn(dt); this.computePose(dt); return; }
    let dvx = 0, dvy = 0, acc = d.accel;
    const st = this.state;

    if (this.attacking) {
      acc = this.air ? d.flyAccel : d.decel;
      const fire = this.atk === 'fire';
      if (st === 'windup' && this.atk === 'bite' && t) this.facing = Math.sign(t.x - this.x) || this.facing;
      if (fire && st !== 'recover') this.aimFire(dt);
      // 공격 중에도 목표 쪽(위아래 깊이)으로 조금씩 몸을 틀어 따라감 → 정면에 서 있지 않아도 맞음
      if (st !== 'recover' && (fire || t)) dvy = clamp(((fire ? this.fpy : t.y) - this.y) * 2.5, -40, 40);
      if (this.air) {   // 날면서 뿜기: 불이 가장 잘 닿는 거리를 맞추며 미끄러지듯 다가감. 이 시간도 비행 시간에 포함
        this.flyT += dt;
        const gap = (this.fpx - this.x) * this.facing - 3.3 * H;
        dvx = this.facing * clamp(gap * 2.2, -45, d.flySpeed * 0.6) * vs;
        dvy = clamp((this.fpy - this.y) * 1.4, -100, 100);
      }
      if (fire && st === 'strike') {
        this.fireTick(dt);
        if (this.lostT > 0.2 && this.stateTime > 0.3) { this.onStrikeEnd(); this.setState('recover'); }   // 태울 적이 없으면 불을 아낌
        else if (!this.air && this.escCD <= 0 && this.inTrouble()) { this.escCD = 2; this.onStrikeEnd(); const m = this.mission, raid = !!m && m.o.alive && Math.max(m.shoot, m.hurt) >= 2.2; this.takeOff(raid ? m : null, raid); return; }   // 뿜는 사이 둘러싸여 두들겨 맞으면 끊고 날아오름
        else if (!this.air && (this.fpx - this.x) * this.facing > d.fireMax * H * 0.75) dvx = this.facing * d.speed * 0.5 * vs;   // 멀어지는 목표는 불을 뿜으며 따라감
      }
    } else if (st !== 'hit' && t) {
      if (fresh && (this.decide(t) || (this.cooldown <= 0 && this.closeAttack(t)))) { this.turn(dt); this.computePose(dt); return; }
      const dx = t.x - this.x, dy = t.y - this.y;
      if (Math.abs(dx) > 0.25 * H) this.face(dx);
      const f = this.facing, fx = dx * f, ady = Math.abs(dy) * 1.6, biteR = d.biteRange * H + t.radius;
      // 접근: 불이 준비됐으면 사정거리 안쪽까지만, 아니면 물 수 있는 거리까지. 줄(y)도 맞춤
      const stopX = this.fireCD <= 0 ? d.fireMax * H * 0.6 : biteR * 0.9;
      const l = Math.hypot(dx, dy) || 1;
      const fireOK = this.fireCD <= 0 && this.fanB && this.fanB.v > 0.4;   // 여기서 태울 수 있음 → 자리 옮기지 않음
      if (fx > stopX || fx < -0.3 * H || (ady > 1.2 * H + t.radius && !fireOK)) {
        const want = fx > stopX || fx < -0.3 * H;
        dvx = want ? (dx / l) * d.speed * vs : 0;
        dvy = (want ? dy / l : Math.sign(dy) * 0.8) * d.speed * vs;
        if (!want && ady < 0.9 * H) dvy = 0;
      }
    }
    if (!this.attacking) {
      separation(this, this.world.grid, SEP);
      dvx += SEP.x * d.speed * 1.2; dvy += SEP.y * d.speed * 1.2;
    }
    if (this.state === 'hit') { dvx = 0; dvy = 0; }
    if (!this.attacking && this.state !== 'hit') {
      const s = Math.hypot(this.vx, this.vy) > 5 ? 'move' : 'idle';
      if (this.state !== s) this.setState(s);
    }
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey), step = acc * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);
    if (this.air) this.alt += (d.flyAlt * H - this.alt) * (1 - Math.exp(-4 * dt));   // 날면서 공격할 땐 높이 유지

    // 공격 단계 전환
    const a = this.atk, ts = this.stateTime, s2 = this.state;
    const T = d[a] || d.fire;
    if (s2 === 'windup' && ts >= (this.air ? T.windup * 0.35 : T.windup)) {   // 공중에선 준비 동작을 짧게 (날면서 바로 뿜음)
      this.setState('strike'); this.onStrikeStart(); }
    else if (s2 === 'strike' && ts >= (a === 'fire' ? this.fireDur() : T.strike)) { this.onStrikeEnd(); this.setState('recover'); }
    else if (s2 === 'recover' && ts >= T.recover * (this.air ? 0.4 : 1)) { this.cooldown = (a === 'bite' ? d.bite.cooldown : d.cooldown) * this.variance.cooldown; this.atk = null; this.retarget = 0; if (this.escape) { this.escape = false; this.think(); const m = this.mission, raid = !!m && Math.max(m.shoot, m.hurt) >= 2.2; this.takeOff(raid ? m : null, raid); } else if (this.air) { this.air = false; this.setState('fly'); } else this.setState('idle'); }
    else if (s2 === 'hit' && ts >= Math.max(0.3, this.stunDur || 0)) { this.stunDur = 0; this.setState('idle'); }

    // 걸음: 위상 기반 사족 보행. 디딤 구간에서 발이 몸 속도로 뒤로 → 땅에 붙어 보임
    const speed = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    const A = this.stepA();
    const prev = this.phase;
    this.phase = (this.phase + (speed * BETA) / (2 * A) * dt) % 1;
    if (speed > 8) {
      const x0 = (prev - PH.FN + 1) % 1, x1 = (this.phase - PH.FN + 1) % 1;
      if (x1 < x0) {   // 앞발 착지: 들썩 + 쿵
        this.sBob.impulse(0.45); this.sHead.impulse(8); this.sTail.impulse(-4);
        SFX.rhinoStep(this.x); this.world.camera.shake(0.9);
        FX.dust(this.world.particles, this.x + this.view.gx(0.4 * H), this.y + this.view.gy(0.4 * H) + 0.02 * H, 2, 0.7);
      }
    }
    // 적이 없어 쉴 때 가끔 꼬리를 한 번씩 휘적
    if (!this.attacking && !t && this.alt < 1) {
      this.wagT = (this.wagT === undefined ? rnd(1, 3) : this.wagT) - dt;
      if (this.wagT <= 0) { this.sTail.impulse(rnd(0.5, 1) * (Math.random() < 0.5 ? -9 : 9)); this.sBob.impulse(0.15); this.wagT = rnd(3, 6); }
    }
    // 가끔 날개 파닥 (쉴 때만)
    if (!this.attacking && st !== 'move') {
      if (this.flutter < 0) { this.flutter += dt; if (this.flutter >= 0) this.flutter = 1e-4; }
      else { this.flutter += dt; if (this.flutter > 1.3) this.flutter = -rnd(4, 10); }
    } else if (this.flutter > 0) this.flutter = -rnd(4, 10);
    this.turn(dt);
    this.computePose(dt);
  }

  // 판단: 적마다 가치를 매기고, 날아갈 무리·뿜을 방향·상대할 적을 고름 (ai/DragonBrain.js)
  think() {
    const H = this.H;
    this.retarget = this.cooldown > 0 ? Math.min(AI.THINK, this.cooldown + 0.001) : AI.THINK;   // 다시 공격할 수 있게 되는 순간엔 바로 판단
    const B = AI.scan(this);
    this.here = AI.around(this, this.x, this.y, 2.4);
    this.fanB = this.fireCD <= 0 ? this.bestFan(3, 0.5) : null;
    this.mission = AI.pickMission(this, 2.7);
    // 땅에서 상대할 적: 가깝고 가치가 크고 적이 몰려 있는 쪽
    let best = null, bs = -1e9;
    for (let i = 0; i < B.list.length; i++) {
      const o = B.list[i], sc = B.v[i] - AI.gap(this, o) / H * 0.8 + (o === this.target ? 1.2 : 0) - (o.airborne ? 6 : 0);
      if (sc > bs) { bs = sc; best = o; }
    }
    this.target = best || findTarget(this, this.world.units);
  }
  // 앞뒤 가운데 불이 더 많이 통하는 쪽 (보던 쪽을 조금 우선)
  bestFan(lanes, lead) {
    const f = this.facing, a = AI.fan(this, this.x, this.y, f, lanes, lead), b = AI.fan(this, this.x, this.y, -f, lanes, lead);
    return b.v > a.v * 1.15 + 0.3 ? b : a;
  }

  // 큰 결정: 날아오를지, 불을 뿜을지. 시작했으면 true
  decide(t) {
    const d = this.def, H = this.H, here = this.here, m = this.mission, fan = this.fanB, fv = fan ? fan.v : 0;
    if (this.flyCD <= 0 && AI.chargeEta(this) < 0.8) { this.takeOff(); return true; }   // 코뿔소가 받으러 오면 뛰어올라 피함
    // 멀리서 나를 쏘는 무리나 다친 적
    const far = m ? Math.max(m.shoot, m.hurt) : 0, raid = far >= 2.2 && far > here.v * 0.2;
    if (this.escCD <= 0 && (here.n >= 3 && here.d >= 4.4 || this.inTrouble())) {   // 둘러싸이면: 꼬리로 한 번 밀고 → 날아오름
      this.escCD = 2;
      if (this.tailCD <= 0) { this.escape = true; this.startAttack('tail'); } else this.takeOff(raid ? m : null, raid);
      return true;
    }
    // 코앞에 근접 적이 있어도 놔두고 날아가 처리 (여기서 불로 더 많이 태울 수 있으면 먼저 뿜음)
    if (this.flyCD <= d.raidEarly && raid && fv < m.v * 0.9) { this.takeOff(m, true); return true; }
    if (fan && this.cooldown <= 0) {
      const need = clamp(3.2 - this.fireWait * 1.3, 0.4, 3.2);   // 많이 태울 자리를 잠깐 기다렸다가, 안 나오면 그냥 뿜음
      const hold = raid && this.flyCD < d.raidEarly + 0.6 && m.v > fv * 1.3;     // 곧 날아가 더 큰 무리를 태울 거면 아낌
      if (fv >= need && !hold) { this.facing = fan.f; this.startFire(fan.o); return true; }
    }
    // 불은 준비됐는데 적이 입 밑에 바짝 붙어 못 태우면: 날아올라 거리를 벌리고 태움 (방패병은 등 뒤로 넘어가서)
    if (this.flyCD <= 0 && this.fireWait > 0.8 && here.v > 1.5) { this.takeOff(); return true; }
    // 근처에 적이 없으면 날아서 다가감 (맞고 있을 땐 더 가까워도)
    if (this.flyCD <= 0 && m && here.v < 0.5 && Math.hypot(t.x - this.x, (t.y - this.y) * 1.2) > (this.recentHit > 0 ? 2.6 : d.flyDist) * H) { this.takeOff(m); return true; }
    return false;
  }
  // 근접 적에게 크게 얻어맞는 중
  inTrouble() { return this.pain > this.maxHp * 0.09 && AI.around(this, this.x, this.y, 2.4).d >= 3; }
  startAttack(a) { this.atk = a; this.setState('windup'); this.hitSet = null; }
  startFire(o) {
    this.startAttack('fire');
    this.aimO = o; this.aimT = 0; this.lostT = 0; this.faceAt = this.time;
    this.fpx = o.x; this.fpy = o.y;
    SFX.rhinoCharge(this.x + this.facing * this.H);
  }
  takeOff(goal = null, raid = false) { this.goal = goal; this.raid = raid; this.side = 0; this.chaseT = 0;  // raid: 뒤쪽 무리를 치러 가는 비행 → 발밑의 근접 적에게 한눈팔지 않음
    this.spot = null; this.flyT = 0; this.setState('takeoff'); this.flyCD = 0; }

  // 좌우로 돌아봄: 방금 돌았으면 잠깐 참음 (고개를 이리저리 휙휙 돌리지 않게)
  face(dx) {
    const f = Math.sign(dx) || this.facing;
    if (f === this.facing || this.time - (this.faceAt ?? -9) < 0.6) return;
    this.facing = f; this.faceAt = this.time;
  }
  startLand(sec) { this.spot = AI.landSpot(this, Math.max(1.5 * this.H, sec * this.def.flySpeed)); this.setState('land'); }

  fireDur() { return this.def.fire.strike * (this.air ? 0.5 : 1); }   // 공중 사격은 짧게 (지나치며 멀리 벗어나지 않게)

  // 비행: 이륙 → 목표 무리의 사격 자리로 → 불 → 덮치듯 착지. 불이 없으면 바로 덮침
  flightStep(dt) {
    const st = this.state;
    if (st !== 'takeoff' && st !== 'fly' && st !== 'land') return false;
    const d = this.def, H = this.H, vs = this.variance.speed, ts = this.stateTime, b = this.world.bounds;
    let dvx = 0, dvy = 0;
    if (st !== 'land') {
      this.goalT = (this.goalT || 0) - dt;
      if (this.goalT <= 0 || !this.goal || !this.goal.o.alive) { this.goalT = 0.15; this.goal = AI.pickMission(this, 0, this.goal && this.goal.o, this.raid ? 2.2 : 1.35); }
    }
    const g = this.goal;
    if (st === 'takeoff') {
      if (g) { const dx = g.x - this.x; if (Math.abs(dx) > 0.5 * H) this.face(dx); dvx = this.facing * d.flySpeed * 0.35 * vs; }
      if (ts >= d.takeoffTime) this.setState('fly');
    } else if (st === 'fly') {
      this.flyT += dt;
      const left = d.flyMax - this.flyT;
      if (!g || left <= 0) this.startLand(0.3);
      else {
        let tx, ty;
        if (this.fireCD <= 0 || this.fireCD < Math.min(1.2, left - 1)) {   // 불이 준비됐거나 곧 됨: 온 쪽에서 불이 잘 닿는 거리로
          if (this.fireCD <= 0) {
            const fan = this.bestFan(2, 0.4);
            const near = Math.hypot(g.x - this.x, g.y - this.y) - 3.6 * H < (left - 0.6) * d.flySpeed;   // 이번 비행으로 목표까지 갈 수 있으면 지나는 길의 적은 그냥 넘어감
            if (fan.v > 0.3 && fan.v >= Math.min(g.v * 0.6, near ? 1e9 : 12) * clamp(left - 0.8, 0.2, 1)) { this.facing = fan.f; this.air = true; this.startFire(fan.o); return true; }
          }
          if (!this.side || Math.hypot(g.x - this.sideX, g.y - this.sideY) > 4 * H) { this.side = AI.fireSide(this, g, 3.6); this.sideX = g.x; this.sideY = g.y; }   // 갈 쪽은 한 번 정하면 그대로 (이리저리 왔다 갔다 하지 않게)
          tx = clamp(g.x + this.side * 3.6 * H, b.x0, b.x1); ty = g.y;
          if (this.fireCD <= 0) this.chaseT += dt;
          if (this.chaseT > 0.9 && AI.gap(this, g) < 2.4 * H) {   // 발밑으로 계속 따라붙어 거리가 안 나면: 그대로 내려찍음
            const s = AI.landSpot(this, 1.5 * H);
            if (s.o) { this.spot = s; this.setState('land'); return true; }
            this.chaseT = 0;
          }
        } else {   // 불이 없으면: 무리 한가운데로 덮침
          this.spotT = (this.spotT || 0) - dt;
          if (!this.spot || this.spotT <= 0) { this.spotT = 0.3; this.spot = AI.landSpot(this, Math.max(1.5 * H, left * d.flySpeed)); }
          tx = this.spot.x; ty = this.spot.y;
          if (Math.hypot(tx - this.x, ty - this.y) < 1.9 * H) { this.setState('land'); return true; }
        }
        const mx = tx - this.x, my = ty - this.y, l = Math.hypot(mx, my) || 1, sp = d.flySpeed * vs * clamp(l / (1.6 * H), 0, 1);
        dvx = (mx / l) * sp; dvy = (my / l) * sp;
        const look = Math.abs(dvx) > 60 ? dvx : g.x - this.x; if (Math.abs(look) > 0.4 * H) this.face(look);   // 나는 쪽을 봄 (뒤로 날지 않게)
      }
    } else {
      const s = this.spot, o = s && s.o && s.o.alive && !s.o.airborne ? s.o : null;
      if (o) { s.x = o.x; s.y = o.y; }
      if (s) { dvx = (s.x - this.x) * 2.2; dvy = (s.y - this.y) * 2.2; const m = Math.hypot(dvx, dvy), cap = Math.min(240, 60 + Math.max(0, this.alt - 10) * 2.4); if (m > cap) { dvx *= cap / m; dvy *= cap / m; } }   // 높이 있을 때는 빠르게 덮칠 곳으로 가며 내려옴
      if (Math.abs(dvx) > 60) this.face(dvx);
    }
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey), step = d.flyAccel * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);
    const goal = st === 'land' ? 0 : d.flyAlt * H, rate = st === 'takeoff' ? 2.4 : st === 'land' ? 4 : 4;
    this.alt += (goal - this.alt) * (1 - Math.exp(-rate * dt));
    if (st === 'land') {
      this.alt = Math.max(0, this.alt - 45 * dt);
      if (this.alt < 1.5) {   // 착지: 쿵 + 먼지
        this.alt = 0; this.goal = this.spot = null; this.retarget = 0; this.setState('idle'); this.cooldown = 0.3; this.flyCD = d.flyCooldown;
        this.sBob.impulse(1.2); this.sHead.impulse(10); this.world.camera.shake(3.5);
        FX.dust(this.world.particles, this.x, this.y, 10, 1.2);
        SFX.bodyFall(this.x, true);
        SFX.rhinoStep(this.x);
        const LD = d.land, H2 = this.H; let lh = 0;   // 착지 충격: 주변 적 피해 + 바깥으로 날림
        this.world.grid.query(this.x, this.y, LD.r * H2 + 40, (o) => {
          if (o === this || !o.alive || !isFoe(this, o)) return;
          const ox = o.x - this.x, oy = (o.y - this.y) * 1.6, dd = Math.hypot(ox, oy);
          if (dd > LD.r * H2 + o.radius) return;
          const fall = 1 - 0.5 * clamp(dd / (LD.r * H2), 0, 1);
          o.takeHit(LD.damage * fall * rnd(0.9, 1.1), Math.sign(ox) || this.facing, (o.y - this.y) / (dd || 1) * 0.6, LD.knock * fall, false, o.x - this.x, o.y - this.y);
          if (o.alive && !o.blocked && o.type !== 'ape') o.stun?.(LD.stun * (o.type === 'rhino' ? 0.35 : 1));   // 코뿔소는 기절 짧게 (곧바로 반격)
          o.freeze = 3; lh++;
        });
        FX.dust(this.world.particles, this.x, this.y, 14, 1.8);
        if (lh) { FX.impact(this.world.particles, this.x, this.y + 0.002, 0.6 * H2, H2 / 30); this.world.camera.shake(5); }
      }
    }
    if (st === 'takeoff' && ts < 0.05) FX.dust(this.world.particles, this.x, this.y, 8, 1.0);
    return true;
  }

  // 붙은 적 상대: 꼬리(둘레를 쓸어 냄)와 물기(앞의 한 명을 세게) 가운데 이득이 큰 쪽. 시작했으면 true
  closeAttack(t) {
    const d = this.def, H = this.H, f = this.facing, B = this.brain;
    const cx = this.x - f * 0.6 * H, tail = this.tailCD <= 0; let tv = 0, bv = 0, best = null;
    for (let i = 0; i < B.list.length; i++) {
      const o = B.list[i]; if (!o.alive || Math.abs(o.x - this.x) > 4 * H) continue;
      const ady = Math.abs(o.y - this.y) * 1.6, v = B.v[i], block = o.shieldOn && (this.x - o.x) * o.facing > 0 ? 0.35 : 1;   // 방패 앞에선 잘 안 먹힘
      if (tail && !(o.airborne && !o.low) && Math.abs(o.x - cx) < d.tailR * H * 0.8 + o.radius && ady < 1.3 * H + o.radius)
        tv += v * (0.4 + 0.6 * Math.min(1, d.tail.damage / o.hp)) * block * ((o.x - this.x) * f < 0.5 * H ? 1 : 0.5);   // 뒤·옆에 붙은 적일수록 꼬리
      if ((o.airborne && o.alt > 1.9 * H) || Math.abs(o.x - this.x) > d.biteRange * H + o.radius || ady > 1.4 * H + o.radius) continue;
      const s = v * (0.5 + 0.8 * Math.min(1, d.bite.damage / o.hp)) * block * ((o.x - this.x) * f > -0.2 * H ? 1 : 0.5);
      if (s > bv) { bv = s; best = o; }
    }
    if (tv <= 0.02 && bv <= 0.02) return false;
    if (tv >= bv) { this.startAttack('tail'); return true; }
    this.target = best; this.facing = Math.sign(best.x - this.x) || f;
    this.startAttack('bite');
    return true;
  }

  onStrikeStart() {
    const H = this.H, f = this.facing, w = this.world;
    if (this.atk === 'fire') { this.tickT = 0; this.fireAcc = 0; SFX.dragonFire(this.x + f * 1.5 * H); }
    else if (this.atk === 'tail') SFX.axeSwing(this.x - f * 1.5 * H);
    else if (this.atk === 'bite') SFX.bite(this.x + f * 1.5 * H, false);
    this.sHead.impulse(this.atk === 'bite' ? -10 : -3);
    if (this.atk === 'tail') w.camera.shake(1.5);
  }
  onStrikeEnd() {
    if (this.atk === 'fire') this.fireCD = this.def.fireCooldown * this.variance.cooldown * (0.4 + 0.6 * Math.min(1, this.stateTime / this.fireDur()));   // 짧게 끊으면 그만큼 빨리 다시 뿜음
    else if (this.atk === 'tail') { this.tailCD = this.def.tail.cooldown; this.tailHit(); }
    else if (this.atk === 'bite') this.biteHit();
  }

  // 불 겨누기: 떨어지는 지점(fpx, fpy)을 호스처럼 끌고 다님. 안 타는 적을 불붙을 때까지 지지고 다음 적으로 (ai/DragonBrain.js aimBest)
  aimFire(dt) {
    const H = this.H, f = this.facing, wind = this.state === 'windup';
    this.aimT -= dt;
    if (this.aimT <= 0 || !(this.aimO && this.aimO.alive)) {
      this.aimT = 0.1; AI.scan(this);
      const a = AI.aimBest(this, this.aimO, this.fireSlope || 0);
      this.aimO = a ? a.o : null;
      if (a) { this.aimNear = a.near; this.aimFar = a.far; }
      // 무리가 입 밑으로 파고들어 뒤처진 몇 명만 태우게 되면 그만 뿜음
      const u = AI.around(this, this.x + f * 0.5 * H, this.y, 1.9); this.missed = !!a && u.v > 3 && a.v < u.v * 0.3;
    }
    const o = this.aimO;
    this.lostT = o && !this.missed ? 0 : this.lostT + dt;
    const x0 = this.x + f * MOUTH_X * H;   // 불줄기는 입에서 시작
    if (o) {
      const lead = 0.27 + (wind ? Math.max(0, this.def.fire.windup * (this.air ? 0.35 : 1) - this.stateTime) : 0);   // 불이 닿을 때쯤 목표가 있을 곳
      let px = o.x + (o.vx + o.kx) * lead, py = o.y + (o.vy + o.ky) * lead;
      const span = this.aimFar - this.aimNear, ax = (px - x0) * f;
      if (span > 0.5 * H && ax > 0.3 * H) {   // 같은 줄에 앞뒤로 서 있으면 앞뒤로 훑음
        const q = lerp(this.aimNear, this.aimFar, 0.5 + 0.5 * Math.sin(this.stateTime * 6)) / ax;
        px = x0 + f * ax * q; py = this.y + (py - this.y) * q;
      }
      const k = 1 - Math.exp(-(wind ? 20 : 13) * dt), mx = (px - this.fpx) * k, my = (py - this.fpy) * k, l = Math.hypot(mx, my), cap = 15 * H * dt;
      const c = l > cap ? cap / l : 1;
      this.fpx += mx * c; this.fpy += my * c;
    }
    const ax = Math.max(0.7 * H, (this.fpx - x0) * f), L = Math.max(0.9 * H, ax);
    this.fpx = x0 + f * ax; this.fpy = this.y + clamp(this.fpy - this.y, -0.9 * L, 0.9 * L);
    this.fireSlope = (this.fpy - this.y) / L;
  }
  // 겨눈 적이 하늘에 있으면(독수리) 그 높이, 아니면 땅
  aimZ() { const o = this.aimO; return o && o.alive && o.airborne ? o.alt + 0.65 * (o.H || 40) + (o.climbV || 0) * 0.25 : 0; }

  // 불 뿜기: 입에서 파티클 불. 겨냥한 지점까지 약 FL_HIT초에 닿도록 속도를 맞춤 (멀면 빠르게)
  fireTick(dt) {
    const H = this.H, f = this.facing, w = this.world, P = this.P, m = P.mouth;
    const k = clamp(this.stateTime / this.fireDur(), 0, 1);
    const fade = k > 0.85 ? Math.max(0, (1 - k) / 0.15) : 1;   // 끝에서 잦아듦
    this.fireAcc += (this.def.fire.rate * fade) * dt;
    const V = this.mouthAt(), mx = this.x + V.x * H, my = this.y + V.y * H, mz = -m[1] * H + this.alt;   // 날 때는 뜬 높이만큼 입이 위에 있음
    const sc = H / 100;
    let dx = this.fpx - mx, dy = this.fpy - my, dz = this.aimZ() - mz;
    if (dx * f < 0.4 * H) dx = f * 0.4 * H;
    const L = Math.hypot(dx, dy, dz) || 1, g = Math.hypot(dx, dy) || 1; dx /= L; dy /= L; dz /= L;
    const spM = clamp(L * FL_DRAG / (1 - Math.exp(-FL_DRAG * FL_HIT)), 700 * sc, 2400 * sc), nx = -dy * L / g, ny = dx * L / g;
    while (this.fireAcc >= 1) {
      this.fireAcc -= 1;
      const sp = spM * rnd(0.85, 1.18), side = rnd(-1, 1) * (35 * sc + sp * FL_SPREAD) * (this.air ? 1.4 : 1);   // 멀리 갈수록 옆으로 퍼짐 (한 점에만 떨어지지 않게)
      const p = { x: mx + rnd(-3, 3) * sc, y: my + 0.001 + rnd(-1, 1), z: mz + rnd(-3, 3) * sc,
        vx: dx * sp + nx * side, vy: dy * sp + ny * side, vz: dz * sp, gravity: -rnd(25, 45) * sc, maxLife: rnd(0.5, 0.95), size: rnd(7, 11) * sc };
      const q = w.particles.spawn({ kind: 'custom', drawFn: drawFlame, k: 0, ...p, drag: FL_DRAG, bounce: 0, landK: FL_LAND, layer: 'top' });
      p.life = 0; p.f = f; p.blk = null; p.vis = q; if (q) q.src = p; this.flames.push(p);
    }
    if (Math.random() < dt * 24) {
      const sp = spM * rnd(0.75, 1.1);
      w.particles.spawn({ kind: 'custom', drawFn: drawFlame, k: 1, x: mx, y: my + 0.001, z: mz, vx: dx * sp + rnd(-70, 70) * sc, vy: dy * sp + rnd(-40, 40) * sc, vz: dz * sp + rnd(-30, 90) * sc,
        drag: 1.2, gravity: -rnd(150, 250) * sc, bounce: 0, maxLife: rnd(0.5, 1.0), size: 2.2 * Math.max(0.7, sc * 1.3), layer: 'top' });
    }
  }

  // 판정용 불덩이: 그려지는 불 파티클(fx/Particles.js)과 똑같이 움직이고, 불꽃으로 보이는 동안(수명 62%까지) 닿은 적만 태움
  // → 불이 실제로 지나간 곳에만 피해 (불을 뿜고 난 뒤에도 날아가던 불은 계속 태움)
  flameStep(dt) {
    const F = this.flames;
    if (!F.length) return;
    let n = 0, x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    const fr = Math.exp(-FL_DRAG * dt), gr = Math.exp(-6 * dt);
    // 방패 든 방패병: 앞에서 오는 불을 방패가 막음 → 불이 방패에 부딪혀 퍼지고 뒤로 못 넘어감 (뒤에 숨은 아군 보호)
    let SHD = null;
    for (const o of this.world.ofType('tanker')) if (o.alive && o.shieldOn && isFoe(this, o) && Math.abs(o.x - this.x) < 9 * this.H) (SHD ||= []).push(o);
    for (const p of F) {
      p.life += dt;
      if (p.life >= p.maxLife) continue;
      F[n++] = p;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.vz -= p.gravity * dt;
      if (p.z < 0) { p.z = 0; p.vz = 0; p.vx *= FL_LAND; p.vy *= FL_LAND; }
      if (SHD && !p.blk && p.life < p.maxLife * FL_SHOW) for (const o of SHD) {
        const ax = (p.x - o.x) * o.facing;
        if (p.vx * o.facing >= 0 || ax < -0.1 * o.H || ax > o.radius + 0.3 * o.H || Math.abs(p.y - o.y) > o.radius * 1.4 || p.z > o.H * 1.05) continue;
        p.blk = o; p.x = o.x + o.facing * (o.radius + 0.25 * o.H);   // 방패 앞면에 붙어 위·옆으로 퍼짐
        const sp = Math.hypot(p.vx, p.vy, p.vz) * 0.22;
        p.vx = o.facing * sp * 0.25; p.vy = rnd(-1, 1) * sp; p.vz = Math.abs(p.vz) * 0.2 + sp * 0.5;
        const q = p.vis; if (q && q.on && q.src === p) { q.x = p.x; q.y = p.y; q.z = p.z; q.vx = p.vx; q.vy = p.vy; q.vz = p.vz; }   // 그려지는 불도 똑같이
        break;
      }
      if (p.z === 0 && p.vz === 0) { p.vx *= gr; p.vy *= gr; }
      p.vx *= fr; p.vy *= fr; p.vz *= fr;
      if (p.life < p.maxLife * FL_SHOW) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); }
    }
    F.length = n;
    this.tickT -= dt;
    if (this.tickT > 0 || x0 > x1) return;
    const d = this.def, w = this.world;
    this.tickT = d.fire.tick;
    let hit = 0;
    w.grid.query((x0 + x1) / 2, (y0 + y1) / 2, Math.hypot(x1 - x0, y1 - y0) / 2 + 2 * this.H, (o) => {
      if (o === this || !o.alive || !isFoe(this, o)) return;
      const hw = o.radius * (o.def.stretchX || 1), hd = o.radius * 0.8, oh = (o.H || o.def.height * o.variance.scale) * (o.type === 'dragon' ? 1.6 : 1.05);
      let c = 0, f = 0;
      for (const p of F) {
        if (p.life >= p.maxLife * FL_SHOW || (p.blk && p.blk !== o)) continue;   // 방패에 막힌 불은 그 방패병에게만
        if (p.blk === o) { if (p.z < oh * 1.3) { f += p.f; if (++c >= 2) break; } continue; }   // 방패 앞면에서 퍼지는 불: 몸에서는 떨어져 있어도 방패는 달궈짐
        const pr = flameR(p);   // 그려지는 불꽃 크기 그대로 (작게 잡으면 불이 몸에 겹쳐 보이는데도 안 맞음)
        if (Math.abs(p.x - o.x) < hw + pr && Math.abs(p.y - o.y) < hd + pr && p.z < oh + pr + (o.airborne ? o.alt : 0) && !(o.airborne && p.z < o.alt - pr)) { f += p.f; if (++c >= 2) break; }
      }
      if (c < 2) return;
      f = f > 0 ? 1 : -1;
      o.fireDmg = true;   // (방패병: 방패 없을 때 한 방 사망 규칙을 불에는 적용 안 함)
      o.takeHit(d.fire.damage * (o.def.fireResist ?? 1) * rnd(0.9, 1.1), f, (o.y - this.y) * 0.01, d.fire.knock * (o.def.fireKnock ?? 1), true, f * Math.max(Math.abs(o.x - this.x), 1), o.y - this.y);
      o.fireDmg = false;
      if (o.fear !== undefined && o.alive) addFear(o, d.fire.fear);
      o.freeze = Math.max(o.freeze, 1); hit++;
      fireHit(o, f, this);   // 열 게이지·불붙음 (ai/Burn.js)
    });
    if (hit) w.camera.shake(0.6);
  }

  // 꼬리 휘두르기: 엉덩이 둘레 타원 안의 모든 적을 바깥쪽으로 날림
  tailHit() {
    const d = this.def, H = this.H, f = this.facing, w = this.world, T = d.tail;
    const cx = this.x - f * 0.6 * H;
    let hit = 0;
    w.grid.query(cx, this.y, T.reach * H + 40, (o) => {
      if (o === this || !o.alive || !isFoe(this, o)) return;
      const dx = o.x - cx, dy = (o.y - this.y) * 1.6;
      if (Math.abs(dx) > T.reach * H + o.radius || Math.abs(dy) > 1.3 * H + o.radius) return;
      const sd = Math.sign(dx) || -f;
      o.takeHit(T.damage * rnd(0.9, 1.05), sd, (o.y - this.y) * 0.02, T.knock, false, o.x - this.x, o.y - this.y);
      if (o.alive && !o.blocked && o.type !== 'ape') o.stun?.(T.stun * (o.type === 'rhino' ? 0.35 : 1));   // 코뿔소는 기절 짧게 (곧바로 반격)
      o.freeze = 3; hit++;
    });
    const bx = this.x - this.view.gx(1.9 * H), by = this.y - this.view.gy(1.9 * H) * DEPTH;
    FX.dust(w.particles, bx, by, hit ? 7 : 4, 1.1);
    SFX.rhinoRam(bx, hit > 0);
    if (hit) { FX.impact(w.particles, bx, by + 0.002, 0.5 * H, H / 32); this.freeze = 3; w.camera.shake(4); }
  }

  // 독수리가 덮치기 직전: 고개를 들어 덥석 (ai/Sky.js)
  onDive(e, eta) {
    if (this.attacking || this.alt > 5 || this.state === 'hit' || this.cooldown > 0.3) return false;
    this.target = e; this.retarget = 0.8; if (Math.abs(e.x - this.x) > 0.25 * this.H) this.facing = Math.sign(e.x - this.x);
    this.atk = 'bite'; this.setState('windup'); this.stateTime = Math.max(0, this.def.bite.windup + this.def.bite.strike - Math.max(eta, 0.24)); this.hitSet = null;
    return true;
  }
  // 물기: 입(머리 끝) 둘레
  biteHit() {
    const d = this.def, H = this.H, f = this.facing, w = this.world, B = d.bite;
    const m = this.P.mouth;
    const mx = this.x + f * m[0] * H;
    let hit = 0;
    w.grid.query(mx, this.y, 1.5 * H, (o) => {
      if (o === this || !o.alive || !isFoe(this, o)) return;
      const ax = (o.x - mx) * f;
      if (ax < -0.75 * H - o.radius || ax > 0.55 * H + o.radius || Math.abs(o.y - this.y) * 1.6 > 1.4 * H + o.radius) return;
      if (o.airborne) { if (o.alt > 1.9 * H || (!o.low && Math.random() < 0.5)) return; o.reached = true; }   // 목이 길어 머리 위를 나는 독수리도 물 수 있음 (절반은 피함)
      o.takeHit(B.damage * rnd(0.9, 1.05), f, (o.y - this.y) * 0.02, B.knock, false, o.x - this.x, o.y - this.y);
      o.reached = false;
      if (o.alive && !o.blocked && o.type !== 'ape') o.stun?.(B.stun * (o.type === 'rhino' ? 0.35 : 1));   // 코뿔소는 기절 짧게 (곧바로 반격)
      o.freeze = 3; hit++;
    });
    SFX.bite(mx, hit > 0);
    if (hit) { const V = this.mouthAt(); FX.impact(w.particles, this.x + V.x * H, this.y + V.y * H + 0.002, 0.4 * H, H / 36); this.freeze = 3; w.camera.shake(2.5); }
  }

  // 비늘: 총알 같은 가벼운 공격은 많이 튕겨냄 (느리게 걸어 다가가는 동안 버티게)
  takeHit(dmg, dirx, diry, force, light = false) {
    this.recentHit = 2;
    if (this.alt > 14 && !(light && Math.random() < 0.55)) return;   // 공중에선 근접은 닿지 않고, 총알만 55%로 맞음
    dmg *= light ? this.def.lightArmor : this.def.armor;
    const hp = this.hp;
    super.takeHit(dmg, dirx, diry, force, light);
    if (!light) this.pain += hp - this.hp;
  }
  onHit(dx, dy, k) {
    this.sBob.impulse(-k * 0.0015);
    this.sHead.impulse(-dx * this.facing * k * 0.03);
  }
  onLightHit() { this.sHead.impulse(-1); }
  stun(sec) { if (!this.attacking && this.alt < 2 && this.state !== 'takeoff' && this.state !== 'fly' && this.state !== 'land') super.stun(Math.min(sec, 0.25)); }
  onDie(dx) {
    this.air = false; this.goal = this.spot = null; this.escape = false;
    this.flash = 3;
    this.target = null;
    this.hitSet = null;
  }

  updateDying(dt) {
    const t = this.stateTime, H = this.H;
    if (this.remove) this.flames.length = 0;
    this.vx *= Math.exp(-4 * dt); this.vy *= Math.exp(-4 * dt);
    this.integrate(dt);
    if (this.alt > 0) { this.fallV = (this.fallV || 0) + 900 * dt; this.alt = Math.max(0, this.alt - this.fallV * dt); if (this.alt === 0) { this.world.camera.shake(5); FX.dust(this.world.particles, this.x, this.y, 12, 1.3); } }
    this.deathK = clamp((t - 0.05) / 0.8, 0, 1) ** 2;
    if (this.deathK >= 1 && !this.landed) {
      this.landed = true; SFX.bodyFall(this.x, true); this.world.camera.shake(5);
      FX.dust(this.world.particles, this.x, this.y, 12, 1.3);
    }
    if (!this.ghosted && t > 0.9) {
      this.ghosted = true;
      FX.ghost(this.world.particles, this.x + this.facing * 0.2 * H, this.y, 0.9 * H, this.def.colors.body, this.variance.scale * 1.8);
    }
    if (t > 3.2) this.alpha = Math.max(0, 1 - (t - 3.2) / 0.8);
    if (t > 4.0) this.remove = true;
    this.view.side(dt, this.facing, 5);
    this.computePose(dt);
  }

  stepA() { return 0.2 * this.H; }

  // 발목 위치 (로컬 R 단위): 디딤 구간엔 +A → -A 직선, 들 때는 곡선으로 앞으로
  foot(id) {
    const L = LEGS[id];
    const speed = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    const amp = clamp(speed / 22, 0, 1), A = 0.22 * amp;
    const ph = (this.phase - PH[id] + 1) % 1;
    let x, lift = 0;
    if (ph < BETA) x = lerp(A, -A, ph / BETA);
    else { const k = (ph - BETA) / (1 - BETA); x = lerp(-A, A, ease(k)); lift = Math.sin(Math.PI * k) * 0.14 * amp; }
    return [L.home + x, -L.r * 0.45 - lift];
  }

  computePose(dt) {
    const H = this.H, P = this.P, d = this.def, st = this.state, ts = this.stateTime, a = this.atk;
    // 목표 자세 고르기
    let tgt = IDLE, rate = 6, jawK = null;
    if (st === 'windup') { tgt = a === 'fire' ? FIRE_W : a === 'tail' ? TAIL_W : BITE_W; rate = a === 'bite' ? 12 : 8; }
    else if (st === 'strike') { tgt = a === 'fire' ? FIRE_S : a === 'tail' ? TAIL_S : BITE_S; rate = a === 'fire' ? 9 : 32; }
    else if (st === 'recover') { tgt = IDLE; rate = 6; }
    else if (st === 'takeoff') { tgt = TAKEOFF; rate = 6; }
    else if (st === 'fly') { tgt = FLY; rate = 4; }
    else if (st === 'land') { tgt = LAND; rate = 6; }
    else if (st === 'dying') { tgt = DEAD; rate = 5; }
    const cur = this.cur, k = 1 - Math.exp(-rate * dt);
    for (let i = 0; i < 4; i++) cur.neck[i] = lerp(cur.neck[i], tgt.neck[i], k);
    for (let i = 0; i < 7; i++) cur.tail[i] = lerp(cur.tail[i], tgt.tail[i], k);
    cur.head = lerp(cur.head, tgt.head, k); cur.jaw = lerp(cur.jaw, tgt.jaw, k);
    cur.cdy = lerp(cur.cdy, tgt.cdy, k); cur.hdy = lerp(cur.hdy, tgt.hdy, k); cur.open = lerp(cur.open, tgt.open, k);

    // 날개 펼침/파닥: 공격 중엔 펴고 파닥, 쉴 때 가끔 파닥
    let open = cur.open, flapRate = 0;
    if (st === 'windup' && a === 'fire') flapRate = 13;
    else if (st === 'strike' && a === 'fire') flapRate = 17;
    else if (st === 'windup' || st === 'strike') flapRate = 10;
    else if (st === 'takeoff') flapRate = 12;
    else if (st === 'fly') flapRate = 8;
    else if (st === 'land') flapRate = 9;
    if (this.flutter > 0 && !this.attacking) { open = Math.sin(Math.PI * clamp(this.flutter / 1.3, 0, 1)) * 0.55; flapRate = 12; }
    this.flapPh += flapRate * dt;
    const flapS = flapRate ? 0.5 + 0.5 * Math.sin(this.flapPh) : 0.35;
    P.open = clamp(open, 0, 1);
    this.low = lerp(this.low || 0, this.alt > 8 ? 1 : 0, 1 - Math.exp(-6 * dt));      // 공중에선 날개를 몸 아래까지 내려침
    P.wing = mixWing(WING_FOLD, mixWing(WING_UP, mixWing(WING_DOWN, WING_LOW, this.low), flapS), P.open);

    // 몸: 척추 3점 (엉덩이·가운데·가슴)
    const speed = Math.hypot(this.vx, this.vy);
    const dk = this.deathK;
    const bob = this.sBob.update(dt, 0);
    const walkBob = Math.sin(this.phase * Math.PI * 4) * 0.012 * clamp(speed / 22, 0, 1);
    const breath = Math.sin(this.time * 1.9) * 0.008 * (1 - dk);
    const air = st === 'takeoff' || st === 'fly' || st === 'land';
    P.dy = clamp(bob, -0.06, 0.06) + walkBob + breath + (air ? Math.sin(this.flapPh - 1.2) * 0.035 : 0);
    P.dead = dk > 0.5;
    const cdy = cur.cdy + (st === 'strike' && a === 'fire' ? Math.sin(this.time * 17) * 0.012 : 0);
    const hip = { x: -.7, y: -.88 + P.dy + cur.hdy, r: .4 }, mid = { x: -.28, y: -.92 + P.dy + (cur.hdy + cdy) / 2, r: .44 }, chest = { x: .2, y: -.92 + P.dy + cdy, r: .46 };
    P.hip = hip; P.mid = mid; P.chest = chest;

    // 목·머리 (스프링으로 끄덕임 + 걸을 때 흔들)
    const hy = this.sHead.update(dt, 0), wk = Math.sin(this.phase * Math.PI * 4) * 2 * clamp(speed / 22, 0, 1);
    const idleSway = (st === 'idle' || st === 'move') ? Math.sin(this.time * 0.9) * 2.5 : 0;
    const bu = (this.biteUp = lerp(this.biteUp || 0, a === 'bite' && this.target && this.target.airborne ? 1 : 0, 1 - Math.exp(-10 * dt)));   // 하늘의 적을 물 땐 목을 위로
    const nk = [cur.neck[0] - 26 * bu + wk + idleSway, cur.neck[1] + hy * 0.4, cur.neck[2] + hy * 0.4 + idleSway * 0.4, cur.neck[3] + hy * 0.2];
    let head = cur.head, jaw = cur.jaw;
    if (st === 'strike' && a === 'fire') {
      // 불: 목표 쪽 지면으로 살짝 내려 겨누고, 좌우 위아래로 훑음
      const sweep = Math.sin(clamp(ts / this.fireDur(), 0, 1) * Math.PI * 3) * 2.5;   // 고개를 살짝 흔듦 (앞뒤로 훑는 건 겨냥점이 함)
      head = this.fireAim - sumA(nk) + sweep;
    }
    if (st === 'strike' && a === 'bite') jaw = lerp(cur.jaw, 0, ease(ts / d.bite.strike));
    if (st === 'recover' && a === 'bite') jaw = lerp(0, cur.jaw, ease(ts / 0.2));
    P.neck = chain(chest.x + .1, chest.y - .1, .3, [[nk[0], .36, .27], [nk[1], .36, .24], [nk[2], .34, .21], [nk[3], .3, .19]]);
    const hd = P.neck[P.neck.length - 1];
    P.hd = hd;
    P.headAng = hd.a + head;
    const ha = P.headAng * D;
    P.head = [{ ...hd, r: .19 }, { x: hd.x + Math.cos(ha) * .5, y: hd.y + Math.sin(ha) * .5, r: .07 }];
    const jawA = (P.headAng + jaw) * D;
    P.jaw = [{ x: hd.x, y: hd.y, r: .13 }, { x: hd.x + Math.cos(jawA) * .46, y: hd.y + Math.sin(jawA) * .46, r: .05 }];
    P.jawDeg = jaw;
    P.mouth = [hd.x + Math.cos(ha) * .52, hd.y + Math.sin(ha) * .52];

    // 꼬리: 마디마다 사인으로 흔들림 (걸을 때·쉴 때)
    const atkT = (st === 'windup' || st === 'strike') && a === 'tail' ? 0.2 : 1;
    const ts2 = this.sTail.update(dt, 0), mv = clamp(speed / 22, 0, 1);
    const tl = [];
    for (let i = 0; i < 7; i++) {
      const w = Math.sin(this.time * 1.2 - i * 0.25) * (0.8 + i * 0.25) * (1 - mv * 0.3) + Math.sin(this.phase * Math.PI * 2 - i * 0.3) * (1 + i * 0.2) * mv;
      const fw = air ? Math.sin(this.flapPh - 0.9 - i * 0.18) * (2 + i * 0.9) : 0;   // 날 때: 날갯짓에 맞춰 꼬리가 뒤로 갈수록 크게 물결
      tl.push(cur.tail[i] + w * atkT * (air ? 0.4 : 1) + fw + (i < 3 ? ts2 * 0.5 : 0));
    }
    const rs = [.33, .29, .25, .2, .16, .12, .08];
    P.tail = chain(hip.x - .1, hip.y + .02, .36, tl.map((v, i) => [v, .34, rs[i]]), 180);

    // 다리 IK
    P.legs = {};
    for (const id in LEGS) {
      const L = LEGS[id];
      const off = P.dy + (L.front ? cdy * 0.8 : cur.hdy * 0.8);
      const rx = L.root[0], ry = L.root[1] + off;
      let [fx, fy] = this.foot(id);
      const tk = clamp(this.alt / (0.6 * H), 0, 1);
      if (tk) {   // 날 때: 앞다리는 가슴 아래로 접고, 뒷다리는 뒤로 쭉 뻗어 늘어뜨림
        const wing = Math.sin(this.flapPh - 0.6) * 0.04;
        const tx = L.front ? rx + (L.near ? 0.3 : 0.38) : rx - (L.near ? 0.62 : 0.52), ty = L.front ? ry + 0.4 + wing : ry + 0.3 + wing;
        fx = lerp(fx, tx, tk); fy = lerp(fy, ty, tk);
      }
      if (dk) { fx = lerp(fx, rx + (L.front ? 0.35 : -0.3), dk); fy = lerp(fy, -L.r * 0.45, dk); }
      const o = solve2(rx, ry, fx, fy, L.l1, L.l2, L.front ? 1 : -1, {});
      const j = [{ x: rx, y: ry, r: L.r }, { x: o.jx, y: o.jy, r: L.r * .7 }, { x: o.ex, y: o.ey, r: L.r * .5 }];
      j.push({ x: o.ex + .2, y: o.ey, r: L.r * .4 });
      P.legs[id] = j;
    }
    // 불 겨냥 각도: 입 높이와 불이 떨어질 지점까지 거리로 정함 (불줄기는 거의 직선으로 날아가 그 지점에 떨어짐)
    if ((st === 'windup' || st === 'strike') && a === 'fire') {
      const f = this.facing, dist = Math.max(0.6 * H, Math.hypot(Math.max(0, (this.fpx - this.x) * f - P.mouth[0] * H), this.fpy - this.y));
      const aim = clamp(Math.atan2(-P.mouth[1] * H + this.alt - this.aimZ(), dist) / D, -50, 72);
      this.fireAim = this.fireAim === undefined || st === 'windup' ? aim : this.fireAim + (aim - this.fireAim) * Math.min(1, dt * 12);
    } else if (this.fireAim === undefined) this.fireAim = 14;
  }

  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a);
    this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }

  drawShadow(ctx, a) {
    const { ox, oy } = this.interp(a);
    const H = this.H;
    const hk = 1 / (1 + this.alt / (1.6 * H));   // 높이 뜰수록 그림자는 작고 옅게
    ctx.globalAlpha = 0.16 * this.alpha * (0.4 + 0.6 * hk);
    ctx.fillStyle = '#000';
    ctx.beginPath();
    const v = this.view, m = Math.abs(v.n);
    ctx.ellipse(this.x + ox - v.gx(0.5 * H), this.y + oy - v.gy(0.5 * H) * DEPTH, (1.9 - 0.5 * m) * H * (0.5 + 0.5 * hk), (0.14 + 0.2 * m) * H * (0.5 + 0.5 * hk), v.c * v.n * 0.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  draw(ctx, a) {
    const { ox, oy } = this.interp(a);
    const H = this.H;
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy - this.alt);
    ctx.scale(this.view.f * H, H);      // 왼쪽은 뒤집어 그림
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    drawDragon(ctx, this.P, this.def.colors, this.flash > 0, Math.abs(this.view.c), this.view.n);
    ctx.restore();
  }

  drawDebug(ctx) {
    const H = this.H;
    ctx.fillStyle = '#333'; ctx.font = '10px system-ui';
    ctx.fillText(`${Math.ceil(this.hp)} ${this.state}${this.atk ? ':' + this.atk : ''}`, this.x - 14, this.y + 14);
  }
}
const SEP = { x: 0, y: 0 };

// ================= 그리기 (R 단위 좌표, ctx는 이미 R만큼 확대됨) =================
// 마디 사슬: 시작점, 시작 굵기, [각도(도), 길이, 끝 굵기]... → 관절 목록
function chain(x, y, r, segs, base = 0) {
  const J = [{ x, y, r }]; let a = base;
  for (const [da, l, r1] of segs) { a += da; x += Math.cos(a * D) * l; y += Math.sin(a * D) * l; J.push({ x, y, r: r1, a }); }
  return J;
}
// 두 관절을 잇는 캡슐(굵기가 변함)
function cap(p, q, k = 1) {
  const dx = q.x - p.x, dy = q.y - p.y, L = Math.hypot(dx, dy) || 1e-6, a = Math.atan2(dy, dx), r0 = p.r * k, r1 = q.r * k;
  const c = Math.max(-1, Math.min(1, (r0 - r1) / L)), b = Math.acos(c);
  const pa = new Path2D();
  pa.arc(p.x, p.y, r0, a + b, a + 2 * Math.PI - b); pa.arc(q.x, q.y, r1, a - b, a + b); pa.closePath();
  return pa;
}
function chainPath(J, k = 1) { const P = new Path2D(); for (let i = 0; i < J.length - 1; i++) P.addPath(cap(J[i], J[i + 1], k)); return P; }
// 외곽선을 전부 먼저, 채우기를 나중에 → 겹친 부위 사이 선이 사라져 한 덩어리
function mergedDraw(ctx, paths, col, lw = 0.038) {
  ctx.strokeStyle = OUT; ctx.lineWidth = lw;
  for (const p of paths) ctx.stroke(p);
  ctx.fillStyle = col;
  for (const p of paths) ctx.fill(p);
}
// 마디마다 윤곽선 (홀수 마디는 살짝 어둡게 → 비늘/갑각판)
// up: 시작 쪽부터 그려 끝 쪽 마디가 위로 (끝이 보는 사람 쪽일 때)
function plates(ctx, J, col, tone, W, up = false) {
  for (let q = J.length - 2; q >= 0; q--) {
    const i = up ? J.length - 2 - q : q;
    const p = cap(J[i], J[i + 1], .97);
    ctx.fillStyle = col; ctx.fill(p);
    if (i % 2 && !W) { ctx.fillStyle = 'rgba(0,0,0,' + tone + ')'; ctx.fill(p); }
    ctx.lineWidth = 0.017; ctx.strokeStyle = OUT; ctx.stroke(p);
  }
}
// 모서리를 둥글린 다각형 (뾰족한 모서리에서도 선이 튀지 않게 반경을 변 길이에 맞춰 줄임)
function poly(ctx, pts, rad = .02) {
  const n = pts.length;
  ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = pts[(i + n - 1) % n], b = pts[i], c = pts[(i + 1) % n];
    const la = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, lc = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1;
    const ra = Math.min(rad, la * 0.45), rc = Math.min(rad, lc * 0.45);
    const p1x = b[0] + (a[0] - b[0]) / la * ra, p1y = b[1] + (a[1] - b[1]) / la * ra;
    const p2x = b[0] + (c[0] - b[0]) / lc * rc, p2y = b[1] + (c[1] - b[1]) / lc * rc;
    if (i === 0) ctx.moveTo(p1x, p1y); else ctx.lineTo(p1x, p1y);
    ctx.quadraticCurveTo(b[0], b[1], p2x, p2y);
  }
  ctx.closePath();
}
function fillPoly(ctx, pts, col, rad, lw = 0.018) {
  poly(ctx, pts, rad); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = lw; ctx.strokeStyle = OUT; ctx.stroke();
}
// 발톱: 옆모습에선 앞발톱 하나가 크게, 뒤쪽 작은 발톱 하나가 살짝 가려져 보임. 앞·뒷모습에선 셋이 벌어짐
//  L = 화면에 놓은 다리 관절, V = { c, n, lat }
function foot(ctx, L, far, C, W, V) {
  const a = L[L.length - 1], x0 = a.x + a.r * .75 * V.c, y0 = a.y + a.r * .75 * V.n * K * DEPTH;
  const claws = [[-.03, -8, .7, 'rgba(0,0,0,.18)', -1], [.015, 12, 1, null, 1]];
  if (V.lat > .5) claws.splice(1, 0, [0, 6, 1, null, 0]);
  for (const [o, ang, k, sh, sd] of claws) {
    const w = .032 * k, len = (far ? .11 : .15) * k, bx = x0 - sd * .07 * V.lat * V.n, by = y0 + o * (1 - .5 * V.lat) + sd * .03 * V.lat * V.c;
    let dx = len * Math.cos(ang * D) * V.c - sd * .03 * V.lat, dy = len * Math.sin(ang * D) + .02 + len * V.n * K * V.lat;
    const l = Math.hypot(dx, dy) || 1, nx = -dy / l * w, ny = dx / l * w; if (l < .06) { dx *= .06 / l; dy *= .06 / l; }
    const b0 = bx - dx / l * .025, b1 = by - dy / l * .025;
    ctx.beginPath(); ctx.moveTo(b0 - nx, b1 - ny);
    ctx.quadraticCurveTo(bx + dx * .7 - nx * .6, by + dy * .55 - ny * .6, bx + dx, by + dy);
    ctx.quadraticCurveTo(bx + dx * .3 + nx * .8, by + dy * .3 + ny * .8, b0 + nx, b1 + ny); ctx.closePath();
    ctx.fillStyle = W ? '#fff' : C.horn; ctx.fill(); if (sh && !W) { ctx.fillStyle = sh; ctx.fill(); }
    ctx.lineWidth = 0.016; ctx.strokeStyle = OUT; ctx.stroke();
  }
}
// 박쥐 날개: 팔뼈(어깨→팔꿈치→손목) + 손가락뼈 4개 + 막(손가락 끝 사이는 안쪽으로 파임, 아랫끝은 엉덩이 쪽 몸통에 붙음) + 엄지 발톱
//  옆모습 평면에서 자세를 잡고, 앞·뒷모습에선 어깨에서 멀수록 옆으로 벌어지게 (펼칠수록 크게)
function drawWing(ctx, P, sd, C, W, V) {
  const w = P.wing, { chest, hip } = P, far = sd < 0, o = far ? .16 * (1 - V.lat) : 0, S0 = { x: chest.x - .12 + o, y: chest.y - .4 }, A1 = w.a1 * D, A2 = w.a2 * D;
  const E0 = { x: S0.x + Math.cos(A1) * .55, y: S0.y + Math.sin(A1) * .55 }, W0 = { x: E0.x + Math.cos(A2) * .6, y: E0.y + Math.sin(A2) * .6 };
  const at = (x, y, r = 0) => {      // 어깨 기준으로 옆으로 벌림
    const dx = x - S0.x, l = Math.hypot(dx, y - S0.y), q = V.pr(S0.x + dx * (1 - .3 * P.open * V.lat), y, sd * V.lat * (.24 + l * (.12 + .5 * P.open))); q.r = r; return q;
  };
  const on = (x, y) => V.pr(x, y, sd * V.lat * .3);
  const S = at(S0.x, S0.y, .075), E = at(E0.x, E0.y, .055), Wr = at(W0.x, W0.y, .045);
  const tips = w.fan.map(([a, l]) => at(W0.x + Math.cos(a * D) * l, W0.y + Math.sin(a * D) * l, .012));
  const mem = [[S.x, S.y], [E.x, E.y], [Wr.x, Wr.y]];
  tips.forEach((t, i) => { mem.push([t.x, t.y]); if (i < tips.length - 1) { const n = tips[i + 1]; mem.push([(t.x + n.x) / 2 * .55 + Wr.x * .45, (t.y + n.y) / 2 * .55 + Wr.y * .45]); } });
  const last = tips[tips.length - 1], a1 = on(hip.x + .02 + o * .5, hip.y - .12), a2 = on(S0.x - .28 + o * .3, S0.y + .42);
  // 막 아랫선: 마지막 손가락 끝에서 엉덩이로, 손목 쪽으로 살짝 파임
  mem.push([(last.x + a1.x) / 2 * .8 + Wr.x * .2, (last.y + a1.y) / 2 * .8 + Wr.y * .2], [a1.x, a1.y], [(a1.x + a2.x) / 2, (a1.y + a2.y) / 2 - .12], [a2.x, a2.y]);
  fillPoly(ctx, mem, W ? '#fff' : far && V.lat < .5 ? C.wingFar : C.wing, .012, far ? .018 : .024);
  if (!far && !W) {   // 막 주름
    ctx.strokeStyle = 'rgba(0,0,0,.22)'; ctx.lineWidth = .012;
    for (const t of tips) { ctx.beginPath(); ctx.moveTo(Wr.x * .6 + t.x * .4, Wr.y * .6 + t.y * .4); ctx.lineTo(Wr.x * .25 + t.x * .75 + (a1.x - Wr.x) * .08, Wr.y * .25 + t.y * .75); ctx.stroke(); }
  }
  const bone = W ? '#fff' : far && V.lat < .5 ? C.far : C.body;
  plates(ctx, [S, E, Wr], bone, .12, W);
  for (const t of tips) { const p = cap(Wr, t, 1); ctx.fillStyle = bone; ctx.fill(p); ctx.lineWidth = far ? .014 : .018; ctx.strokeStyle = OUT; ctx.stroke(p); }
  ctx.beginPath(); ctx.arc(Wr.x, Wr.y, .05, 0, 7); ctx.fillStyle = bone; ctx.fill(); ctx.lineWidth = .018; ctx.strokeStyle = OUT; ctx.stroke();
  const ta = (w.a2 - 35) * D, tp = at(W0.x + Math.cos(ta) * .2, W0.y + Math.sin(ta) * .2), tl = Math.hypot(tp.x - Wr.x, tp.y - Wr.y) || 1, tx = -(tp.y - Wr.y) / tl * .04, ty = (tp.x - Wr.x) / tl * .04;
  fillPoly(ctx, [[Wr.x + tx, Wr.y + ty], [tp.x, tp.y], [Wr.x - tx, Wr.y - ty]], W ? '#fff' : C.horn, .005, .015);
}

// c, n: 보는 방향 (c = 옆모습 정도 0~1, n = 앞(+)·뒤(-)). 옆 평면에서 잡은 관절을 방향대로 돌려 놓고, 보는 사람에게서 먼 것부터 그림
function drawDragon(ctx, P, C, W, c, n) {
  const col = (k) => (W ? '#fff' : C[k]), lat = Math.min(1, Math.abs(n) * 1.25), front = n > .25, back = n < -.25;
  const pr = (x, y, s = 0) => ({ x: x * c - s * n, y: y + (x * n * DEPTH + s * c) * K });
  const V = { c, n, lat, pr }, J = (js, s = 0, dx = 0) => js.map((j) => { const q = pr(j.x + dx, j.y, s); q.r = j.r; q.a = j.a; return q; });
  const spine = J([P.hip, P.mid, P.chest]), neck = J(P.neck), tail = J(P.tail), head = J(P.head), jaw = J(P.jaw);
  const farC = col(lat > .5 ? 'body' : 'far');
  const legs = {};
  for (const id in P.legs) legs[id] = J(P.legs[id], (LEGS[id].near ? .3 : -.3) * lat, LEGS[id].near ? .07 * lat : FAR_DX * (1 - lat) - .07 * lat);
  const leg = (id) => {
    const near = LEGS[id].near, k = near ? col('body') : farC;
    mergedDraw(ctx, [chainPath(legs[id])], k, near ? .038 : .03); plates(ctx, legs[id], k, .12, W); foot(ctx, legs[id], !near, C, W, V);
  };
  // 가시: 옆 평면에서 등 쪽으로 난 삼각형
  const spikes = (js, neckOnly) => {
    for (const j of js) {
      const a = (neckOnly ? (j.a || -60) - 90 : -90) * D, s = Math.max(.07, j.r * .4), ca = Math.cos(a), sa = Math.sin(a), bx = j.x + ca * j.r * .95, by = j.y + sa * j.r * .95, m = Math.max(.55, c);
      const b = pr(bx, by), t = pr(bx + ca * s * 1.8, by + sa * s * 1.8), l = Math.hypot(t.x - b.x, t.y - b.y) || 1, nx = -(t.y - b.y) / l * s * m, ny = (t.x - b.x) / l * s * m;
      fillPoly(ctx, [[b.x - nx * .7, b.y - ny * .7], [t.x, t.y], [b.x + nx * .9, b.y + ny * .9]], col('spike'), .01, .015);
    }
  };
  const tailSpikes = () => spikes(P.tail.slice(1).reverse());
  const blade = () => {        // 꼬리 끝 칼날
    const te = P.tail[P.tail.length - 1], ta = te.a * D, m = Math.max(.6, c), T = pr(te.x, te.y), q = pr(te.x + Math.cos(ta), te.y + Math.sin(ta)), l = Math.hypot(q.x - T.x, q.y - T.y) || 1, ux = (q.x - T.x) / l, uy = (q.y - T.y) / l;
    const f = (u, w) => [T.x + ux * u - uy * w * m, T.y + uy * u + ux * w * m];
    fillPoly(ctx, [f(-.04, -.06), f(.3, -.16), f(.2, 0), f(.34, .15), f(-.04, .06)], col('spike'), .01, .018);
  };
  const drawTail = () => { mergedDraw(ctx, [chainPath(tail)], col('body')); plates(ctx, tail, col('body'), .1, W, back); tailSpikes(); blade(); };
  const drawHead = () => { drawDragonHead(ctx, P, C, W, V, head, jaw, col); };
  if (front) {                 // 머리가 이쪽: 꼬리 → 저쪽 날개·다리 → 몸통 → 이쪽 뒷다리·날개·앞다리 → 목 → 머리
    drawTail(); drawWing(ctx, P, -1, C, W, V); leg('HF');
    mergedDraw(ctx, [chainPath(spine)], col('body')); plates(ctx, spine, col('body'), .1, W, true); spikes([P.hip, P.mid]);
    leg('HN'); leg('FF'); spikes([P.chest]); spikes(P.neck.slice(0, -1), true); drawWing(ctx, P, 1, C, W, V); leg('FN');
    mergedDraw(ctx, [chainPath(neck)], col('body')); plates(ctx, neck, col('body'), .1, W, true); drawHead();
  } else if (back) {           // 꼬리가 이쪽: 머리 → 목 → 앞다리·저쪽 날개 → 몸통 → 뒷다리·이쪽 날개 → 꼬리
    drawHead(); mergedDraw(ctx, [chainPath(neck)], col('body')); plates(ctx, neck, col('body'), .1, W); spikes(P.neck.slice(0, -1), true);
    leg('FF'); drawWing(ctx, P, -1, C, W, V); leg('FN'); leg('HF');
    mergedDraw(ctx, [chainPath(spine)], col('body')); plates(ctx, spine, col('body'), .1, W); spikes([P.chest, P.mid, P.hip]);
    drawWing(ctx, P, 1, C, W, V); leg('HN'); drawTail();
  } else {
    drawWing(ctx, P, -1, C, W, V); leg('FF'); leg('HF');
    // 몸 전체: 하나의 실루엣 (꼬리·척추·목·머리·가까운 다리)
    mergedDraw(ctx, [chainPath(tail), chainPath(spine), chainPath(neck), chainPath(head), chainPath(legs.FN), chainPath(legs.HN)], col('body'));
    plates(ctx, tail, col('body'), .1, W); plates(ctx, spine, col('body'), .1, W); plates(ctx, neck, col('body'), .1, W);
    plates(ctx, legs.FN, col('body'), .1, W); plates(ctx, legs.HN, col('body'), .1, W);
    foot(ctx, legs.FN, false, C, W, V); foot(ctx, legs.HN, false, C, W, V);
    // 등 가시 (척추·목·꼬리 관절마다)
    tailSpikes(); spikes([P.hip, P.mid, P.chest]); spikes(P.neck.slice(0, -1), true); blade();
    drawHead(); drawWing(ctx, P, 1, C, W, V);
    if (P.open > .3) drawHead();   // 펼친 날개가 뒤로 젖힌 머리를 가리지 않게
  }
}

// 머리: 턱 → 위턱 → 뿔·눈·이빨. w = 머리 가운데에서 옆으로 벌어진 거리
function drawDragonHead(ctx, P, C, W, V, head, jaw, col) {
  const { n, lat, pr } = V, hd = P.hd, ha = P.headAng, hA = ha * D, c = Math.cos(hA), s = Math.sin(hA);
  // 아래턱 (따로), 위턱을 다시 위에
  const jp = chainPath(jaw); ctx.lineWidth = .03; ctx.strokeStyle = OUT; ctx.stroke(jp); ctx.fillStyle = col('far'); ctx.fill(jp);
  mergedDraw(ctx, [chainPath(head)], col('body'), .03);
  const Hh = (u, v, w = 0) => { const q = pr(hd.x + c * u - s * v, hd.y + s * u + c * v, w * lat); return [q.x, q.y]; };
  const curl = (u, v, k, sd) => {
    const x = hd.x + c * u - s * v, y = hd.y + s * u + c * v;
    const J = chain(x, y, .075 * k, [[0, .15 * k, .065 * k], [-30, .14 * k, .055 * k], [-45, .13 * k, .045 * k], [-50, .12 * k, .033 * k], [-45, .1 * k, .02 * k]], ha + 225).map((j, i) => { const q = pr(j.x, j.y, sd * lat * (.12 + i * .055)); q.r = j.r; return q; });
    mergedDraw(ctx, [chainPath(J)], col('horn'), .026);
    if (W) return;
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = .013;
    for (let i = 1; i < J.length - 1; i++) { const p = J[i], q = J[i - 1], an = Math.atan2(p.y - q.y, p.x - q.x) + Math.PI / 2; ctx.beginPath(); ctx.moveTo(p.x + Math.cos(an) * p.r * .9, p.y + Math.sin(an) * p.r * .9); ctx.lineTo(p.x - Math.cos(an) * p.r * .9, p.y - Math.sin(an) * p.r * .9); ctx.stroke(); }
  };
  const far = lerp(1, 1.2, lat), fu = lerp(.03, -.08, lat);
  curl(fu, -.18, far, -1); curl(-.12, -.19, 1.3, 1);
  const T0 = Hh(0, 0), T1 = Hh(.3, 0), tA = Math.atan2(T1[1] - T0[1], Math.max(.12, T1[0] - T0[0]));
  for (const sd of n > .55 ? [-1, 1] : [1]) {
    const w = .13 * sd, tilt = sd > 0 ? tA + .25 : tA - .5, k = sd > 0 ? 1 : .8, e = Hh(.1, -.07, w), e2 = Hh(.11, -.07, w);
    ctx.lineWidth = .016; ctx.strokeStyle = OUT;
    if (P.dead) { ctx.lineWidth = .024; ctx.beginPath(); ctx.moveTo(e[0] - .05, e[1]); ctx.quadraticCurveTo(e[0], e[1] + .035, e[0] + .05, e[1] + .01); ctx.stroke(); continue; }
    ctx.fillStyle = col('eye'); ctx.beginPath(); ctx.ellipse(e[0], e[1], .055 * k, .04, tilt, 0, 7); ctx.fill(); ctx.stroke();
    ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(e2[0], e2[1], .012, .032, tilt, 0, 7); ctx.fill();
    ctx.lineWidth = .03; ctx.beginPath(); ctx.moveTo(...Hh(0, -.14, w)); ctx.lineTo(...Hh(.22, -.08, w * .5)); ctx.stroke();
  }
  if (n < -.6) return;
  ctx.fillStyle = OUT;
  for (const sd of n > .55 ? [-1, 1] : [1]) { ctx.beginPath(); ctx.ellipse(...Hh(.5, -.02, .035 * sd), .022, .012, tA, 0, 7); ctx.fill(); }
  ctx.lineWidth = .01; ctx.strokeStyle = OUT;
  for (const sd of n > .55 ? [-1, 1] : [1]) for (const u of [.22, .34, .44]) {
    const w = (.17 - u * .24) * sd, a = Hh(u, .07, w), b = Hh(u, .14, w);
    ctx.beginPath(); ctx.moveTo(a[0] - .03, a[1]); ctx.lineTo(b[0], b[1]); ctx.lineTo(a[0] + .03, a[1]);
    ctx.fillStyle = W ? '#fff' : '#f2ecdc'; ctx.fill(); ctx.stroke();
  }
}

// ================= 불 파티클 (일반 합성, 진한 색: 노랑 → 주황 → 빨강 → 검은 연기) =================
const RAMP = [[255, 214, 60], [255, 170, 40], [255, 128, 24], [240, 84, 24], [214, 44, 22], [150, 30, 20]];
let SPR = null;
function sprite(rgb) {   // 가운데 진하고 가장자리 투명한 둥근 점 (미리 그려 두고 확대해서 찍음)
  const c = document.createElement('canvas'); c.width = c.height = 48;
  const g = c.getContext('2d'), gr = g.createRadialGradient(24, 24, 0, 24, 24, 24);
  gr.addColorStop(0, `rgba(${rgb},1)`); gr.addColorStop(0.55, `rgba(${rgb},.5)`); gr.addColorStop(1, `rgba(${rgb},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 48, 48);
  return c;
}
// 불꽃이 눈에 보이는 반경 (drawFlame의 크기 식과 같음, 가장자리 투명한 부분 제외 0.7)
function flameR(p) {
  const t = p.life / p.maxLife;
  return p.size * (0.8 + Math.sin(Math.min(1, t * 1.4) * Math.PI) * 1.8) * (1.2 - t * 0.3) * 0.7;
}
export function drawFlame(ctx, p, x, y, t) {
  if (!SPR) SPR = { fire: RAMP.map(sprite), smoke: sprite([52, 40, 40]) };
  if (p.k) {   // 불티
    ctx.globalAlpha = 1 - t; ctx.fillStyle = `rgb(255,${170 + 60 * (1 - t) | 0},80)`;
    ctx.beginPath(); ctx.arc(x, y, p.size * (1 - t * 0.6), 0, Math.PI * 2); ctx.fill();
    return;
  }
  if (t > 0.55) {   // 연기
    const a = (1 - t) * 0.5, r = p.size * (1.6 + t * 2.2);
    ctx.globalAlpha = a; ctx.drawImage(SPR.smoke, x - r, y - t * 10 - r, r * 2, r * 2);
  }
  const r = p.size * (0.8 + Math.sin(Math.min(1, t * 1.4) * Math.PI) * 1.8) * (1.2 - t * 0.3);
  const idx = t < 0.12 ? 0 : t < 0.25 ? 1 : t < 0.42 ? 2 : t < 0.6 ? 3 : t < 0.8 ? 4 : 5;
  ctx.globalAlpha = Math.min(0.9, (1 - t) * 1.3);
  ctx.drawImage(SPR.fire[idx], x - r, y - r, r * 2, r * 2);
}
