import { fireHit } from '../ai/Burn.js';
import { Unit } from './Unit.js';
import { Spring } from '../anim/Spring.js';
import { solve2 } from '../anim/IK.js';
import { clamp, lerp } from '../anim/Ease.js';
import { findTarget, separation, isFoe } from '../ai/Steering.js';
import { addFear } from '../ai/Morale.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';

// 드래곤 (신화): 4족 서양 드래곤. 몸통·목·꼬리·다리 모두 마디 도형 사슬(캡슐 연결), 마디마다 윤곽선.
// 단위는 R(= height). 원점 = 발밑, 앞 = +x, 위 = -y. 시안: previews/src/dragon-final.html
// 공격: 불 뿜기(파티클 불, 범위) / 꼬리 휘두르기(몸 둘레) / 물기(가까운 적)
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
const FAR_DX = 0.16;
const MOUTH_X = 1.65;   // 몸 중심에서 입까지 앞쪽 거리 (×R, 불 뿜는 자세)
const FL_DRAG = 1.4, FL_HIT = 0.22, FL_SHOW = 0.62;   // 불: 공기 저항 / 땅에 닿기까지 시간(초) / 수명 중 불꽃으로 보이는 비율 (뒤는 연기)   // 먼 쪽 다리는 살짝 앞으로 밀어 그림 (깊이감)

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
const mixWing = (a, b, k) => ({ a1: lerp(a.a1, b.a1, k), a2: lerp(a.a2, b.a2, k), fan: a.fan.map(([x, l], i) => [lerp(x, b.fan[i][0], k), lerp(l, b.fan[i][1], k)]) });

const cloneT = (t) => ({ neck: t.neck.slice(), head: t.head, jaw: t.jaw, tail: t.tail.slice(), cdy: t.cdy, hdy: t.hdy, open: t.open });
const sumA = (a) => a.reduce((s, v) => s + v, 0);

// 위협도: 드래곤에게 실제로 피해를 주는 정도 (총 든 병사·고릴라·코뿔소는 높고, 방패병은 낮음, 닭은 거의 0)
const THREAT = { soldier: 3, grenadier: 3, ape: 3, rhino: 3, viking: 2, dragon: 3, dog: 1, tanker: 0.5, chicken: 0.15 };
const threat = (o) => THREAT[o.type] ?? 1.5;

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
    this.escCD = 0; this.recentHit = 0; this.escMode = false; this.escape = false;
    this.tailCD = 0;
    this.alt = 0;                     // 날 때 지면에서 뜬 높이(px)
    this.flyCD = rnd(0, 2);
    this.fireAcc = 0; this.tickT = 0;
    this.flames = [];                 // 판정용 불덩이 (그려지는 불 파티클과 같은 궤적, 시뮬레이션 쪽에서 따로 굴림)
    this.deathK = 0; this.ghosted = false; this.landed = false;
    this.P = {};
    this.atk = null;
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    this.flameStep(dt);
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H, vs = this.variance.speed;

    if (!this.attacking) {
      this.retarget -= dt;
      if (this.retarget <= 0 || (this.target && !this.target.alive)) { this.retarget = 0.5; this.target = this.pickTarget() || findTarget(this, this.world.units); }
    }
    this.cooldown -= dt; this.fireCD -= dt; this.tailCD -= dt; this.flyCD -= dt; this.escCD -= dt; this.recentHit -= dt;
    const t = this.target && this.target.alive ? this.target : null;
    if (this.flightStep(dt, t)) { this.computePose(dt); return; }
    let dvx = 0, dvy = 0, acc = d.accel;
    const st = this.state;

    if (this.attacking) {
      acc = this.air ? d.flyAccel : d.decel;
      if (st === 'windup' && this.atk === 'bite' && t) this.facing = Math.sign(t.x - this.x) || this.facing;
      // 공격 중에도 목표 쪽(위아래 깊이)으로 조금씩 몸을 틀어 따라감 → 정면에 서 있지 않아도 맞음
      if (t && st !== 'recover') dvy = clamp((t.y - this.y) * 2.5, -40, 40);
      if (this.air) this.flyT = (this.flyT || 0) + dt;   // 공중에서 공격하는 시간도 비행 시간에 포함 (안 그러면 적이 많을 때 영영 착지 안 함)
      if (this.air) {   // 날면서 쏠 때도 속도를 거의 안 줄이고 계속 날아감
        const spd = d.flySpeed * this.variance.speed * (this.escMode ? 0.25 : 0.6);   // 탈출 중 뒤돌아 쏠 땐 거의 제자리 (뒤로 빠르게 미끄러지듯 날지 않게)
        if (this.escMode) { dvx = Math.sign(this.escX - this.x) * spd; dvy = clamp((this.escY - this.y) * 2, -spd, spd); }
        else if (t) {   // 스쳐 지나가며 선회: 속도는 일정하게 유지, 진행 방향만 제한된 각속도로 목표 쪽으로 틀어 큰 호를 그림
          if (this.hdg === undefined) this.hdg = Math.atan2(this.vy, this.vx || this.facing);
          const want = Math.atan2(t.y - this.y, t.x - this.x);
          let df = want - this.hdg; df = Math.atan2(Math.sin(df), Math.cos(df));
          const tr = Math.abs(df) > 1.57 ? 4.2 : 2.6;   // 지나쳐서 목표가 뒤쪽이면 더 급하게 돌아 멀리 안 벗어남
          this.hdg += clamp(df, -tr * dt, tr * dt);
          dvx = Math.cos(this.hdg) * spd; dvy = Math.sin(this.hdg) * spd * 0.8;
          if (Math.abs(t.x - this.x) > 0.5 * H) this.facing = Math.sign(t.x - this.x);
        }
      }
      if (this.atk === 'fire' && t && st !== 'recover') {   // 불은 목표 쪽으로 비스듬히
        const lead = st === 'windup' ? 0.3 + Math.max(0, this.def.fire.windup - this.stateTime) : 0.3;   // 불이 닿을 때쯤 목표가 있을 곳을 겨냥
        const py = t.y + (t.vy + t.ky) * lead, px = t.x + (t.vx + t.kx) * lead;
        const close = Math.abs(px - this.x) < 2.6 * H;   // 바짝 붙은 적: 불이 좌우로 휘청이지 않게 각도를 좁히고 천천히 따라감
        const want = clamp((py - this.y) / Math.max(1.0 * H, (px - this.x) * this.facing - MOUTH_X * H), close ? -0.45 : -0.8, close ? 0.45 : 0.8);   // 불줄기는 입에서 시작 → 입 기준 기울기
        this.aimX = px; this.aimY = py;
        this.fireBase = lerp(this.fireBase || 0, want, Math.min(1, dt * (close ? 3 : st === 'windup' ? 8 : 10)));
        // 여러 대상: 고개를 좌우로(깊이 방향 ±약 30°) 돌려 훑으며 갈김. 대상이 하나면 거의 고정
        if (st === 'strike') {
          if (this.fireAmp === undefined) {   // 앞쪽 적들의 방향 범위를 구해 그 사이만 훑음
            let lo = 9, hi = -9, n = 0; const fmx = this.def.fireMax * H;
            this.world.grid.query(this.x + this.facing * fmx * 0.5, this.y, fmx * 0.6, (o) => {
              if (o === this || !o.alive || !isFoe(this, o)) return;
              const ax = (o.x - this.x) * this.facing; if (ax < -0.5 * H) return;
              const sl = clamp((o.y - this.y) / Math.max(1.0 * H, ax - MOUTH_X * H), -0.8, 0.8); lo = Math.min(lo, sl); hi = Math.max(hi, sl); n++;
            });
            this.fireMid = n ? (lo + hi) / 2 : 0; this.fireAmp = n >= 2 ? clamp((hi - lo) / 2 + 0.1, 0.12, 0.6) : 0.1;
          }
          this.fireSlope = (this.fireMid || 0) + Math.sin(clamp(this.stateTime / this.fireDur(), 0, 1) * Math.PI * 2 - Math.PI / 2 + Math.PI / 2) * this.fireAmp;
          if (this.fireAmp > 0.1) {   // 여러 적을 훑을 때: 지금 불줄기 방향에 가장 가까운 적까지의 거리로 겨눔
            let best = null, bd = 0.25; const fmx = this.def.fireMax * H;
            this.world.grid.query(this.x + this.facing * fmx * 0.5, this.y, fmx * 0.6, (o) => {
              if (o === this || !o.alive || !isFoe(this, o)) return;
              const ax = (o.x - this.x) * this.facing; if (ax < 0.5 * H) return;
              const e = Math.abs((o.y - this.y) / Math.max(1.0 * H, ax - MOUTH_X * H) - this.fireSlope);
              if (e < bd) { bd = e; best = o; }
            });
            if (best) { this.aimX = best.x; this.aimY = best.y; }
          }
        } else { this.fireSlope = this.fireBase; this.fireAmp = undefined; }
      }
      if (st === 'strike' && this.atk === 'fire') {
        this.fireTick(dt);
        if (this.stateTime > 0.25) {   // 적이 너무 가까워져 불이 어색해지면 멈춤 (멀리 남은 적이 없고 가까운 적만 있을 때)
          let near = 0, far = 0; const f0 = this.facing;
          this.world.grid.query(this.x + f0 * 3 * H, this.y, this.def.fire.len * H, (o) => {
            if (o === this || !o.alive || !isFoe(this, o) || Math.abs(o.y - this.y) * 1.6 > 1.7 * H + o.radius) return;
            const ax = (o.x - this.x) * f0; if (ax > 1.5 * H) far++; else if (ax > -0.3 * H) near++;
          });
          if ((near > 0 && far === 0 && this.stateTime > 0.6) || (near + far === 0 && this.stateTime > 0.7)) { this.onStrikeEnd(); this.setState('recover'); }   // 가까워졌거나 맞출 적이 없으면 끝
        }
        if (!this.air && t && (t.x - this.x) * this.facing > this.def.fireMax * H * 0.75) dvx = this.facing * d.speed * 0.5 * vs;   // 멀어지는 목표는 불을 뿜으며 따라감
      }
    } else if (st !== 'hit' && t) {
      const dx = t.x - this.x, dy = t.y - this.y;
      const ax = dx * (Math.sign(dx) || this.facing);   // 목표 쪽으로 본 거리
      if (this.escCD <= 0) {   // 둘러싸이면: 꼬리로 한 번 밀고 → 날아서 다른 곳에 착지
        let ring = 0; this.world.grid.query(this.x, this.y, 2.2 * H, (o) => { if (o !== this && o.alive && isFoe(this, o) && Math.hypot(o.x - this.x, (o.y - this.y) * 1.6) < 1.9 * H) ring++; });
        if (ring >= 3) {
          this.escCD = 2; this.escape = true;
          if (this.tailCD <= 0) { this.atk = 'tail'; this.setState('windup'); this.hitSet = null; return; }
          this.beginEscape(); return;
        }
      }
      const tailNow = this.tailCD <= 0 && this.pickAttack(t, 0, 99, 0) === 'tail';   // 방향을 돌리기 전에: 옆·뒤 적이면 꼬리부터
      if (tailNow && this.cooldown <= 0) { this.atk = 'tail'; this.setState('windup'); this.hitSet = null; return; }
      if (!tailNow && Math.abs(dx) > 0.25 * H) this.facing = Math.sign(dx) || this.facing;
      const f = this.facing, fx = dx * f, ady = Math.abs(dy) * 1.6;
      const biteR = d.biteRange * H + t.radius;
      // 멀리 있는 적에게는 날아서 다가감
      if (this.flyCD <= 0 && Math.hypot(dx, dy * 1.2) > (this.recentHit > 0 ? 2.6 : d.flyDist) * H) {   // 방향 무관, 맞고 있을 땐 더 가까워도 날아서 반격
        this.setState('takeoff');
        this.flyCD = 0; this.computePose(dt); return; }
      const pick = this.cooldown <= 0 ? this.pickAttack(t, fx, ady, biteR) : null;
      if (pick) { if (pick === 'fire' && this.crowdSide) { this.facing = this.crowdSide > 0 ? 1 : -1; } this.crowdSide = 0; this.atk = pick; this.setState('windup'); this.hitSet = null; if (pick === 'fire') SFX.rhinoCharge(this.x + f * H); }
      else {
        // 접근: 불이 준비됐으면 사정거리 안쪽까지만, 아니면 물 수 있는 거리까지. 줄(y)도 맞춤
        const stopX = this.fireCD <= 0 ? d.fireMax * H * 0.8 : biteR * 0.9;
        const l = Math.hypot(dx, dy) || 1;
        const fireOK = this.fireCD <= 0 && fx > d.fireMin * H && fx < d.fireMax * H && ady / 1.6 < 0.6 * (fx + 1.1 * H);
        if (fx > stopX || fx < -0.3 * H || (ady > 1.2 * H + t.radius && !fireOK)) {
          const want = fx > stopX || fx < -0.3 * H;
          dvx = want ? (dx / l) * d.speed * vs : 0;
          dvy = (want ? dy / l : Math.sign(dy) * 0.8) * d.speed * vs;
          if (!want && ady < 0.9 * H) dvy = 0;
        }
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
    else if (s2 === 'recover' && ts >= T.recover) { this.cooldown = (a === 'bite' ? d.bite.cooldown : d.cooldown) * this.variance.cooldown; this.atk = null; if (this.escape) { this.escape = false; this.beginEscape(); } else if (this.air) { this.air = false; this.hdg = undefined; this.setState(((this.flyT || 0) > d.flyMax && !this.escMode) || !(this.target && this.target.alive) && !this.escMode ? 'land' : 'fly'); /* 최대 비행시간을 넘기면 불 끝나고 착륙 */ } else this.setState('idle'); }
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
        FX.dust(this.world.particles, this.x + this.facing * 0.4 * H, this.y + 0.02 * H, 2, 0.7);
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
    this.computePose(dt);
  }

  // 목표 고르기: 가까운 한두 명이 아니라 적이 몰려 있는 무리를 우선 (나를 때리는 큰 무리를 놔두고 외톨이를 쫓지 않음)
  pickTarget() {
    const H = this.H, cs = 3 * H, cells = new Map(); let foes = [];
    for (const o of this.world.units) {
      if (o === this || !o.alive || !isFoe(this, o)) continue;
      foes.push(o); const k = Math.floor(o.x / cs) * 4096 + Math.floor(o.y / cs); cells.set(k, (cells.get(k) || 0) + threat(o));
    }
    let best = null, bs = -1e9;
    for (const o of foes) {
      const cx = Math.floor(o.x / cs), cy = Math.floor(o.y / cs); let n = 0;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) n += cells.get((cx + a) * 4096 + cy + b) || 0;
      const dist = Math.hypot(o.x - this.x, (o.y - this.y) * 1.4) / H;
      const sc = n * 1.0 + threat(o) * 0.5 + (o.target === this ? 2 : 0) - dist * 0.35 + (o === this.target ? 1.5 : 0);
      if (sc > bs) { bs = sc; best = o; }
    }
    return best;
  }

  fireDur() { return this.def.fire.strike * (this.air ? 0.5 : 1); }   // 공중 사격은 짧게 (지나치며 멀리 벗어나지 않게)

  // 탈출: 적 무리 반대쪽 멀리 날아가 착지 (날면서도 사정거리 안의 적에게 불)
  beginEscape() {
    const H = this.H, b = this.world.bounds; let cx = 0, n = 0;
    this.world.grid.query(this.x, this.y, 4 * H, (o) => { if (o !== this && o.alive && isFoe(this, o)) { cx += o.x; n++; } });
    cx = n ? cx / n : this.x;
    let dir = Math.sign(this.x - cx) || (this.x < (b.x0 + b.x1) / 2 ? 1 : -1);
    if ((dir > 0 && this.x > b.x1 - 9 * H) || (dir < 0 && this.x < b.x0 + 9 * H)) dir = -dir;   // 벽에 가까우면 반대로
    this.escX = clamp(this.x + dir * 4.5 * H, b.x0 + 40, b.x1 - 40); this.escY = clamp(this.y + rnd(-0.6, 0.6) * H, b.y0 + 30, b.y1 - 30);
    this.escMode = true; this.fireCD = 0; this.setState('takeoff'); this.flyCD = 0; this.computePose(0.016);
  }

  // 비행: 이륙 → 순항(목표 쪽으로 빠르게) → 착지. 하늘에서는 공격하지 않음
  flightStep(dt, t) {
    const st = this.state;
    if (st !== 'takeoff' && st !== 'fly' && st !== 'land') return false;
    const d = this.def, H = this.H, vs = this.variance.speed, ts = this.stateTime;
    this.cooldown -= dt; this.fireCD -= dt; this.tailCD -= dt;
    let dvx = 0, dvy = 0;
    if (this.escMode) { const dx = this.escX - this.x; if (Math.abs(dx) > 0.25 * H) this.facing = Math.sign(dx); }   // 탈출 비행: 날아가는 쪽을 봄 (뒤로 날지 않게)
    else if (t) { const dx = t.x - this.x; if (Math.abs(dx) > 0.25 * H) this.facing = Math.sign(dx); }
    if (st === 'takeoff') {
      if (ts < 0.02) this.flyT = 0;
      if (this.escMode) dvx = Math.sign(this.escX - this.x) * d.flySpeed * 0.35 * vs;
      else if (t) { dvx = Math.sign(t.x - this.x) * d.flySpeed * 0.35 * vs; }
      if (ts >= d.takeoffTime) this.setState('fly');
    } else if (st === 'fly') {
      this.flyT = (this.flyT || 0) + dt;
      if (this.escMode && (Math.abs(this.escX - this.x) < 1.2 * H || this.flyT > 4)) this.setState('land');
      else if (!t && !this.escMode || this.flyT > d.flyMax) this.setState('land');
      else {
        const gx = this.escMode ? this.escX : t.x, gy = this.escMode ? this.escY : t.y;
        const dx = t ? t.x - this.x : 0, dy = t ? t.y - this.y : 0, dist = Math.hypot(dx, dy * 1.4);
        const mx = gx - this.x, my = gy - this.y, l = Math.hypot(mx, my) || 1;
        const fx2 = dx * this.facing;
        if (this.escMode && this.fireCD <= 0) {   // 도망 중: 뒤돌아보며 사정거리 안의 아무 적에게나 불
          let best = null, bd = 1e9;
          this.world.grid.query(this.x, this.y, d.fireMax * H + 40, (o) => {
            if (o === this || !o.alive || !isFoe(this, o)) return;
            const ax = Math.abs(o.x - this.x), ady2 = Math.abs(o.y - this.y) * 1.6;
            if (ax > d.fireMin * H * 0.8 && ax < d.fireMax * H && ady2 < 1.6 * H + o.radius && ax < bd) { bd = ax; best = o; }
          });
          if (best) { this.target = best; this.facing = Math.sign(best.x - this.x) || this.facing; this.atk = 'fire'; this.air = true; this.setState('windup'); SFX.rhinoCharge(this.x + this.facing * H); return true; }
        }
        if (t && this.fireCD <= 0 && fx2 > d.fireMin * H && fx2 < d.fireMax * H && Math.abs(dy) * 1.6 < 1.6 * H + t.radius) {   // 날면서 사정거리에 들어오면 불
          this.atk = 'fire'; this.air = true; this.setState('windup'); SFX.rhinoCharge(this.x + this.facing * H); return true;
        }
        let under = 0; if (!this.escMode) this.world.grid.query(this.x, this.y, 2.6 * H, (o) => { if (o !== this && o.alive && isFoe(this, o) && Math.hypot(o.x - this.x, (o.y - this.y) * 1.6) < 2.2 * H) under++; });
        if (!this.escMode && (dist < d.landDist * H || under >= 3)) this.setState('land');   // 목표 근처이거나 발밑에 무리가 있으면 착지 (착지 충격으로 쓸어버림)
        else { const sp = this.escMode ? 0.55 : 1; dvx = (mx / l) * d.flySpeed * vs * sp; dvy = (my / l) * d.flySpeed * vs * sp; }
      }
    } else {
      if (this.fireCD <= 0 && this.alt > 25 && !this.escMode) {   // 착륙하면서도 사정거리 안의 적에게 불
        let best = null, bd = 1e9;
        this.world.grid.query(this.x, this.y, d.fireMax * H + 40, (o) => {
          if (o === this || !o.alive || !isFoe(this, o)) return;
          const ax = Math.abs(o.x - this.x), ady2 = Math.abs(o.y - this.y) * 1.6;
          if (ax > d.fireMin * H * 0.6 && ax < d.fireMax * H && ady2 < 1.6 * H + o.radius && ax < bd) { bd = ax; best = o; }
        });
        if (best) { this.target = best; this.facing = Math.sign(best.x - this.x) || this.facing; this.atk = 'fire'; this.air = true; this.hdg = undefined; this.setState('windup'); SFX.rhinoCharge(this.x + this.facing * H); return true; }
      }
      if (t && !this.escMode) { dvx = (t.x - this.x) * 1.6; dvy = (t.y - this.y) * 1.0; const m = Math.hypot(dvx, dvy), cap = Math.min(220, 60 + Math.max(0, this.alt - 10) * 2.2); if (m > cap) { dvx *= cap / m; dvy *= cap / m; } }   // 높이 있을 때는 빠르게 목표 쪽으로 돌아오며 내려옴
    }
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey), step = d.flyAccel * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);
    const goal = st === 'land' ? 0 : d.flyAlt * H, rate = st === 'takeoff' ? 2.4 : st === 'land' ? 4 : 4;
    this.alt += (goal - this.alt) * (1 - Math.exp(-rate * dt));
    if (st === 'land') {
      this.alt = Math.max(0, this.alt - 45 * dt);
      if (this.alt < 1.5) {   // 착지: 쿵 + 먼지
        this.alt = 0; this.escMode = false; this.setState('idle'); this.cooldown = 0.3; this.flyCD = d.flyCooldown;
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
          o.takeHit(LD.damage * fall * rnd(0.9, 1.1), Math.sign(ox) || this.facing, (o.y - this.y) / (dd || 1) * 0.6, LD.knock * fall);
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

  // 공격 고르기: 뒤나 둘레에 적이 있으면 꼬리, 가까우면 물기, 멀면 불
  pickAttack(t, fx, ady, biteR) {
    const d = this.def, H = this.H, f = this.facing;
    if (this.fireCD <= 0) {   // 불: 앞뒤 어느 쪽이든 적이 더 많은 쪽을 보고 쏨 (한 명만 보고 쏘지 않음)
      let L = 0, R = 0; const fm = d.fireMax * H;
      this.world.grid.query(this.x, this.y, fm + 40, (o) => {
        if (o === this || !o.alive || !isFoe(this, o)) return;
        const dx = o.x - this.x, ax = Math.abs(dx); if (ax < 1.3 * H || ax > fm) return;
        if (Math.abs(o.y - this.y) > 0.6 * ax + 0.8 * H) return;   // 부채꼴(±약 30°) 안
        if (dx > 0) R++; else L++;
      });
      const big = Math.max(L, R), small = Math.min(L, R), cur = f > 0 ? R : L;
      if (big >= 2 && big > cur) { this.crowdSide = R > L ? 1 : -1; return 'fire'; }   // 지금 보는 쪽보다 반대쪽 무리가 더 많으면 돌아서 쏨
      if (big >= 3 && big > small) { this.crowdSide = R > L ? 1 : -1; return 'fire'; }
    }
    if (this.tailCD <= 0) {
      let n = 0, behind = false;
      const cx = this.x - f * 0.6 * H;
      this.world.grid.query(cx, this.y, d.tailR * H + 30, (o) => {
        if (o === this || !o.alive || !isFoe(this, o)) return;
        if (Math.abs(o.x - cx) < d.tailR * H * 0.8 + o.radius && Math.abs(o.y - this.y) * 1.6 < 1.3 * H + o.radius) {
          n++; if ((o.x - this.x) * f < 0.5 * H) behind = true;   // 뒤·옆(몸통 앞쪽 끝보다 안쪽)에 붙은 적
        }
      });
      if (behind) return 'tail';
    }
    if (this.fireCD <= 0 && fx > 0.9 * H && fx < d.fireMax * H && ady < 1.6 * H + t.radius && Math.random() < 0.05) return 'fire';   // 한 명뿐이어도 가까이서 물기만 하지 않고 불도 자주 씀 (프레임당 5% → 곧 발동)
    if (fx > -0.2 * H && fx < biteR && ady < 1.4 * H + t.radius) return 'bite';
    if (this.fireCD <= 0 && fx > d.fireMin * H && fx < d.fireMax * H && (ady < 1.6 * H + t.radius || ady / 1.6 < 0.6 * (fx + 1.1 * H))) return 'fire';   // 비스듬한 각도(±약 30°)도 쏨: 줄 맞추려 걷지 않음
    return null;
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
    if (this.atk === 'fire') { this.fireCD = this.def.fireCooldown * this.variance.cooldown; }
    else if (this.atk === 'tail') { this.tailCD = this.def.tail.cooldown; this.tailHit(); }
    else if (this.atk === 'bite') this.biteHit();
  }

  // 불 뿜기: 입에서 파티클 불. 겨냥한 땅 지점까지 날아가 닿도록 속도를 맞춤 (멀면 빠르게)
  fireTick(dt) {
    const H = this.H, f = this.facing, w = this.world, P = this.P;
    const m = P.mouth, ha = P.headAng * D;
    const k = clamp(this.stateTime / this.fireDur(), 0, 1);
    const fade = k > 0.85 ? Math.max(0, (1 - k) / 0.15) : 1;   // 끝에서 잦아듦
    this.fireAcc += (this.def.fire.rate * fade) * dt;
    const mx = this.x + f * m[0] * H, mz = -m[1] * H + this.alt;   // 날 때는 뜬 높이만큼 입이 위에 있음
    const sc = H / 100, ca = Math.cos(ha), sa = Math.sin(ha), slope = this.fireSlope || 0;   // 불은 드래곤 몸의 속도도 이어받음 (날면서 뿜어도 뒤로 처지지 않게)
    // 입에서 땅에 닿는 곳까지 거리 → 약 0.22초에 닿는 속도 (공기 저항 drag 1.4 고려)
    const reach = mz / Math.max(0.05, sa) * Math.sqrt(1 + slope * slope * ca * ca);
    const spM = clamp(reach * FL_DRAG / (1 - Math.exp(-FL_DRAG * FL_HIT)), 700 * sc, 2400 * sc);
    while (this.fireAcc >= 1) {
      this.fireAcc -= 1;
      const sp = spM * rnd(0.8, 1.2), side = rnd(-35, 35) * sc * (this.air ? 1.8 : 1);
      const p = { x: mx + rnd(-3, 3) * sc, y: this.y + 0.001 + rnd(-1, 1), z: mz + rnd(-3, 3) * sc,
        vx: f * ca * sp + this.vx, vy: side + ca * sp * slope + this.vy, vz: -sa * sp, gravity: -rnd(25, 45) * sc, maxLife: rnd(0.5, 0.95), size: rnd(7, 11) * sc };
      const q = w.particles.spawn({ kind: 'custom', drawFn: drawFlame, k: 0, ...p, drag: FL_DRAG, bounce: 0, layer: 'top' });
      p.life = 0; p.f = f; p.blk = null; p.vis = q; if (q) q.src = p; this.flames.push(p);
    }
    if (Math.random() < dt * 24) {
      const sp = spM * rnd(0.75, 1.1);
      w.particles.spawn({ kind: 'custom', drawFn: drawFlame, k: 1, x: mx, y: this.y + 0.001, z: mz, vx: f * ca * sp + rnd(-70, 70) * sc, vy: rnd(-40, 40) * sc + ca * sp * slope, vz: -sa * sp + rnd(-30, 90) * sc,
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
      if (p.z < 0) { p.z = 0; p.vz = 0; p.vx *= 0.6; p.vy *= 0.6; }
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
        const pr = p.size * 1.3;
        if (Math.abs(p.x - o.x) < hw + pr && Math.abs(p.y - o.y) < hd + pr && p.z < oh + pr) { f += p.f; if (++c >= 2) break; }
      }
      if (c < 2) return;
      f = f > 0 ? 1 : -1;
      o.fireDmg = true;   // (방패병: 방패 없을 때 한 방 사망 규칙을 불에는 적용 안 함)
      o.takeHit(d.fire.damage * (o.def.fireResist ?? 1) * rnd(0.9, 1.1), f, (o.y - this.y) * 0.01, d.fire.knock * (o.def.fireKnock ?? 1), true);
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
      o.takeHit(T.damage * rnd(0.9, 1.05), sd, (o.y - this.y) * 0.02, T.knock);
      if (o.alive && !o.blocked && o.type !== 'ape') o.stun?.(T.stun * (o.type === 'rhino' ? 0.35 : 1));   // 코뿔소는 기절 짧게 (곧바로 반격)
      o.freeze = 3; hit++;
    });
    const bx = this.x - f * 1.9 * H;
    FX.dust(w.particles, bx, this.y, hit ? 7 : 4, 1.1);
    SFX.rhinoRam(bx, hit > 0);
    if (hit) { FX.impact(w.particles, bx, this.y + 0.002, 0.5 * H, H / 32); this.freeze = 3; w.camera.shake(4); }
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
      o.takeHit(B.damage * rnd(0.9, 1.05), f, (o.y - this.y) * 0.02, B.knock);
      if (o.alive && !o.blocked && o.type !== 'ape') o.stun?.(B.stun * (o.type === 'rhino' ? 0.35 : 1));   // 코뿔소는 기절 짧게 (곧바로 반격)
      o.freeze = 3; hit++;
    });
    SFX.bite(mx, hit > 0);
    if (hit) { FX.impact(w.particles, mx, this.y + 0.002, 0.4 * H, H / 36); this.freeze = 3; w.camera.shake(2.5); }
  }

  // 비늘: 총알 같은 가벼운 공격은 많이 튕겨냄 (느리게 걸어 다가가는 동안 버티게)
  takeHit(dmg, dirx, diry, force, light = false) {
    this.recentHit = 2;
    if (this.alt > 14 && !(light && Math.random() < 0.55)) return;   // 공중에선 근접은 닿지 않고, 총알만 55%로 맞음
    dmg *= light ? this.def.lightArmor : this.def.armor;
    super.takeHit(dmg, dirx, diry, force, light);
  }
  onHit(dx, dy, k) {
    this.sBob.impulse(-k * 0.0015);
    this.sHead.impulse(-dx * this.facing * k * 0.03);
  }
  onLightHit() { this.sHead.impulse(-1); }
  stun(sec) { if (!this.attacking && this.alt < 2 && this.state !== 'takeoff' && this.state !== 'fly' && this.state !== 'land') super.stun(Math.min(sec, 0.25)); }
  onDie(dx) {
    this.air = false; this.escMode = false; this.escape = false;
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
    P.wing = mixWing(WING_FOLD, mixWing(WING_UP, WING_DOWN, flapS), clamp(open, 0, 1));

    // 몸: 척추 3점 (엉덩이·가운데·가슴)
    const speed = Math.hypot(this.vx, this.vy);
    const dk = this.deathK;
    const bob = this.sBob.update(dt, 0);
    const walkBob = Math.sin(this.phase * Math.PI * 4) * 0.012 * clamp(speed / 22, 0, 1);
    const breath = Math.sin(this.time * 1.9) * 0.008 * (1 - dk);
    const air = st === 'takeoff' || st === 'fly' || st === 'land';
    P.dy = clamp(bob, -0.06, 0.06) + walkBob + breath + (air ? Math.sin(this.flapPh - 1.2) * 0.035 : 0);
    P.alt = this.alt;
    const cdy = cur.cdy + (st === 'strike' && a === 'fire' ? Math.sin(this.time * 17) * 0.012 : 0);
    const hip = { x: -.7, y: -.88 + P.dy + cur.hdy, r: .4 }, mid = { x: -.28, y: -.92 + P.dy + (cur.hdy + cdy) / 2, r: .44 }, chest = { x: .2, y: -.92 + P.dy + cdy, r: .46 };
    P.hip = hip; P.mid = mid; P.chest = chest;

    // 목·머리 (스프링으로 끄덕임 + 걸을 때 흔들)
    const hy = this.sHead.update(dt, 0), wk = Math.sin(this.phase * Math.PI * 4) * 2 * clamp(speed / 22, 0, 1);
    const idleSway = (st === 'idle' || st === 'move') ? Math.sin(this.time * 0.9) * 2.5 : 0;
    const nk = [cur.neck[0] + wk + idleSway, cur.neck[1] + hy * 0.4, cur.neck[2] + hy * 0.4 + idleSway * 0.4, cur.neck[3] + hy * 0.2];
    let head = cur.head, jaw = cur.jaw;
    if (st === 'strike' && a === 'fire') {
      // 불: 목표 쪽 지면으로 살짝 내려 겨누고, 좌우 위아래로 훑음
      const sweep = Math.sin(clamp(ts / this.fireDur(), 0, 1) * Math.PI * 3) * (this.air ? 9 : 5);   // 고개를 위아래로 흔들며 훑음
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
    // 불 겨냥 각도: 입 높이와 겨냥점(땅)까지 거리로 정함. 불줄기는 거의 직선으로 날아가 그 지점에 떨어짐
    const t = this.target;
    if ((st === 'windup' || st === 'strike') && a === 'fire' && t) {   // 뿜는 동안에도 계속 겨냥점 쪽으로 고개를 겨눔 (지나가며 훑음)
      const f = this.facing, mz = -P.mouth[1] * H + this.alt;
      const drift = (1 - Math.exp(-FL_DRAG * FL_HIT)) / FL_DRAG;   // 이어받은 몸 속도로 불이 밀려가는 거리(초 단위 환산)
      const gx = ((this.aimX ?? t.x) - this.vx * drift - this.x) * f - P.mouth[0] * H, gy = (this.aimY ?? t.y) - this.vy * drift - this.y;
      const dist = Math.max(0.6 * H, Math.hypot(Math.max(0, gx), gy));
      const aim = clamp(Math.atan2(mz, dist) / D, 4, 72);
      this.fireAim = this.fireAim === undefined || st === 'windup' ? aim : this.fireAim + (aim - this.fireAim) * Math.min(1, dt * 6);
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
    ctx.ellipse(this.x + ox - this.facing * 0.5 * H, this.y + oy, 1.9 * H * (0.5 + 0.5 * hk), 0.14 * H * (0.5 + 0.5 * hk), 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  draw(ctx, a) {
    const { ox, oy } = this.interp(a);
    const H = this.H;
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy - this.alt);
    ctx.scale(this.facing * H, H);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    drawDragon(ctx, this.P, this.def.colors, this.flash > 0);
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
function plates(ctx, J, col, tone, W) {
  for (let i = J.length - 2; i >= 0; i--) {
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
// 발: 옆모습이라 앞발톱 하나가 크게, 뒤쪽 작은 발톱 하나가 살짝 가려져 보임
function foot(ctx, L, dx, far, C, W) {
  const a = L[L.length - 1], x = a.x + dx + a.r * .75, y = a.y;
  const claws = [[-.03, -8, .7, 'rgba(0,0,0,.18)'], [.015, 12, 1, null]];
  for (const [o, ang, k, sh] of claws) {
    const th = ang * D, len = (far ? .11 : .15) * k, w = .032 * k, by = y + o;
    ctx.beginPath(); ctx.moveTo(x - .025, by - w);
    ctx.quadraticCurveTo(x + len * .75 * Math.cos(th), by + len * .75 * Math.sin(th) - w * .5, x + len * Math.cos(th), by + len * Math.sin(th) + .02);
    ctx.quadraticCurveTo(x + len * .3, by + w * .8, x - .025, by + w); ctx.closePath();
    ctx.fillStyle = W ? '#fff' : C.horn; ctx.fill(); if (sh && !W) { ctx.fillStyle = sh; ctx.fill(); }
    ctx.lineWidth = 0.016; ctx.strokeStyle = OUT; ctx.stroke();
  }
}
// 박쥐 날개: 팔뼈(어깨→팔꿈치→손목) + 손가락뼈 4개 + 막(손가락 끝 사이는 안쪽으로 파임, 아랫끝은 엉덩이 쪽 몸통에 붙음) + 엄지 발톱
function drawWing(ctx, w, chest, far, hip, C, W) {
  const o = far ? .16 : 0, S = { x: chest.x - .12 + o, y: chest.y - .4, r: .075 }, A1 = w.a1 * D, A2 = w.a2 * D;
  const E = { x: S.x + Math.cos(A1) * .55, y: S.y + Math.sin(A1) * .55, r: .055 };
  const Wr = { x: E.x + Math.cos(A2) * .6, y: E.y + Math.sin(A2) * .6, r: .045 };
  const tips = w.fan.map(([a, l]) => ({ x: Wr.x + Math.cos(a * D) * l, y: Wr.y + Math.sin(a * D) * l, r: .012, a }));
  const mem = [[S.x, S.y], [E.x, E.y], [Wr.x, Wr.y]];
  tips.forEach((t, i) => { mem.push([t.x, t.y]); if (i < tips.length - 1) { const n = tips[i + 1]; mem.push([(t.x + n.x) / 2 * .55 + Wr.x * .45, (t.y + n.y) / 2 * .55 + Wr.y * .45]); } });
  const last = tips[tips.length - 1];
  const at1 = [hip.x + .02 + o * .5, hip.y - .12], at2 = [S.x - .28 + o * .3, S.y + .42];
  mem.push([(last.x + at1[0]) / 2 * .6 + Wr.x * .1, (last.y + at1[1]) / 2 * .75], at1, [(at1[0] + at2[0]) / 2, (at1[1] + at2[1]) / 2 - .12], at2);
  fillPoly(ctx, mem, W ? '#fff' : far ? C.wingFar : C.wing, .012, far ? .018 : .024);
  if (!far && !W) {   // 막 주름
    ctx.strokeStyle = 'rgba(0,0,0,.22)'; ctx.lineWidth = .012;
    for (const t of tips) { ctx.beginPath(); ctx.moveTo(Wr.x * .6 + t.x * .4, Wr.y * .6 + t.y * .4); ctx.lineTo(Wr.x * .25 + t.x * .75 + (hip.x - Wr.x) * .08, Wr.y * .25 + t.y * .75); ctx.stroke(); }
  }
  const bone = W ? '#fff' : far ? C.far : C.body;
  plates(ctx, [S, E, Wr], bone, .12, W);
  for (const t of tips) { const p = cap(Wr, t, 1); ctx.fillStyle = bone; ctx.fill(p); ctx.lineWidth = far ? .014 : .018; ctx.strokeStyle = OUT; ctx.stroke(p); }
  ctx.beginPath(); ctx.arc(Wr.x, Wr.y, .05, 0, 7); ctx.fillStyle = bone; ctx.fill(); ctx.lineWidth = .018; ctx.strokeStyle = OUT; ctx.stroke();
  const ta = (w.a2 - 35) * D;
  fillPoly(ctx, [[Wr.x + Math.cos(ta + 1.57) * .04, Wr.y + Math.sin(ta + 1.57) * .04], [Wr.x + Math.cos(ta) * .2, Wr.y + Math.sin(ta) * .2], [Wr.x - Math.cos(ta + 1.57) * .04, Wr.y - Math.sin(ta + 1.57) * .04]], W ? '#fff' : C.horn, .005, .015);
}

function drawDragon(ctx, P, C, W) {
  const col = (k) => (W ? '#fff' : C[k]);
  const { hip, mid, chest, neck, tail, head, jaw, legs } = P, hd = P.hd, ha = P.headAng;
  // 먼 쪽 날개
  drawWing(ctx, P.wing, chest, true, hip, C, W);
  // 먼 쪽 다리
  for (const id of ['FF', 'HF']) {
    const L = legs[id];
    ctx.save(); ctx.translate(FAR_DX, 0);
    mergedDraw(ctx, [chainPath(L)], col('far'), .03); plates(ctx, L, col('far'), .12, W);
    ctx.restore();
    foot(ctx, L, FAR_DX, true, C, W);
  }
  // 몸 전체: 하나의 실루엣 (꼬리·척추·목·머리·가까운 다리)
  const spine = [hip, mid, chest];
  mergedDraw(ctx, [chainPath(tail), chainPath(spine), chainPath(neck), chainPath(head), chainPath(legs.FN), chainPath(legs.HN)], col('body'));
  plates(ctx, tail, col('body'), .1, W); plates(ctx, spine, col('body'), .1, W); plates(ctx, neck, col('body'), .1, W);
  plates(ctx, legs.FN, col('body'), .1, W); plates(ctx, legs.HN, col('body'), .1, W);
  // 아래턱 (따로), 위턱을 다시 위에
  const jp = chainPath(jaw); ctx.lineWidth = .03; ctx.strokeStyle = OUT; ctx.stroke(jp); ctx.fillStyle = col('far'); ctx.fill(jp);
  mergedDraw(ctx, [chainPath(head)], col('body'), .03);
  foot(ctx, legs.FN, 0, false, C, W); foot(ctx, legs.HN, 0, false, C, W);
  // 등 가시 (척추·목·꼬리 관절마다)
  const sp = [...tail.slice(1).reverse().map((j) => [j, 't']), [hip, 'b'], [mid, 'b'], [chest, 'b'], ...neck.slice(0, -1).map((j) => [j, 'n'])];
  for (const [j, k] of sp) {
    const a = (k === 'n' ? (j.a || -60) - 90 : -90) * D, s = Math.max(.07, j.r * .4), bx = j.x + Math.cos(a) * j.r * .95, by = j.y + Math.sin(a) * j.r * .95;
    const tip = [bx + Math.cos(a) * s * 1.8, by + Math.sin(a) * s * 1.8], n = [Math.cos(a + Math.PI / 2), Math.sin(a + Math.PI / 2)];
    fillPoly(ctx, [[bx - n[0] * s * .7, by - n[1] * s * .7], tip, [bx + n[0] * s * .9, by + n[1] * s * .9]], col('spike'), .01, .015);
  }
  // 꼬리 끝 칼날
  const te = tail[tail.length - 1], ta = te.a * D;
  { const f = (l, w) => [te.x + Math.cos(ta) * l - Math.sin(ta) * w, te.y + Math.sin(ta) * l + Math.cos(ta) * w]; fillPoly(ctx, [f(-.04, -.06), f(.3, -.16), f(.2, 0), f(.34, .15), f(-.04, .06)], col('spike'), .01, .018); }
  // 가까운 쪽 날개
  drawWing(ctx, P.wing, chest, false, hip, C, W);
  // 뿔·눈·이빨
  const hx = hd.x, hy = hd.y, hA = ha * D, c = Math.cos(hA), s = Math.sin(hA);
  const Hh = (u, v) => [hx + c * u - s * v, hy + s * u + c * v];
  const curl = (u, v, k) => {
    const J = chain(...Hh(u, v), .075 * k, [[0, .15 * k, .065 * k], [-30, .14 * k, .055 * k], [-45, .13 * k, .045 * k], [-50, .12 * k, .033 * k], [-45, .1 * k, .02 * k]], ha + 225);
    mergedDraw(ctx, [chainPath(J)], col('horn'), .026);
    if (W) return;
    ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = .013;
    for (let i = 1; i < J.length - 1; i++) { const p = J[i], an = (J[i].a + 90) * D; ctx.beginPath(); ctx.moveTo(p.x + Math.cos(an) * p.r * .9, p.y + Math.sin(an) * p.r * .9); ctx.lineTo(p.x - Math.cos(an) * p.r * .9, p.y - Math.sin(an) * p.r * .9); ctx.stroke(); }
  };
  curl(.03, -.18, 1.0); curl(-.12, -.19, 1.3);
  ctx.fillStyle = col('eye'); ctx.beginPath(); ctx.ellipse(...Hh(.1, -.07), .055, .04, hA + .25, 0, 7); ctx.fill(); ctx.lineWidth = .016; ctx.strokeStyle = OUT; ctx.stroke();
  ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(...Hh(.11, -.07), .012, .032, hA + .25, 0, 7); ctx.fill();
  ctx.lineWidth = .03; ctx.beginPath(); ctx.moveTo(...Hh(0, -.14)); ctx.lineTo(...Hh(.22, -.08)); ctx.stroke();
  ctx.fillStyle = OUT; ctx.beginPath(); ctx.ellipse(...Hh(.5, -.02), .022, .012, hA, 0, 7); ctx.fill();
  for (const u of [.22, .34, .44]) {
    ctx.beginPath(); ctx.moveTo(...Hh(u - .03, .07)); ctx.lineTo(...Hh(u, .14)); ctx.lineTo(...Hh(u + .03, .07));
    ctx.fillStyle = W ? '#fff' : '#f2ecdc'; ctx.fill(); ctx.lineWidth = .01; ctx.stroke();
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
