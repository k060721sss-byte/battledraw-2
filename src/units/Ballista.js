import { Unit } from './Unit.js';
import { DEFS } from './defs.js';
import { charColors } from '../ai/Burn.js';
import { Spring } from '../anim/Spring.js';
import { solve2 } from '../anim/IK.js';
import { Gait } from '../anim/Gait.js';
import { clamp, lerp } from '../anim/Ease.js';
import { dodge } from '../ai/Dodge.js';
import { findTarget, separation, isFoe, touchR } from '../ai/Steering.js';
import { initMorale, updateMorale, addFear, scareAllies, MORALE } from '../ai/Morale.js';
import { shelter } from '../ai/Guard.js';
import { drawBolt } from '../core/Bolts.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';

const OUT = '#1a1a1a';
const EYE = '#1a1a1b';   // 눈 색 (units/parts.js의 EYE와 같음: 악령이면 빛남)
const OW = 3.2;
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 }, fdir = { x: 0, y: 0 }, dgo = { x: 0, y: 0, k: 1 };
const PI2 = Math.PI * 2;
const wrap = (a) => { while (a > Math.PI) a -= PI2; while (a < -Math.PI) a += PI2; return a; };

// --- 석궁 모양 (단위 H, 앞 f · 옆 s · 위 z). 바닥이 비스듬히 보이는 만큼 앞뒤 깊이를 K배로 눌러 그림 → 어느 방향으로 돌려도 같은 모양 ---
const K = 0.55;
const CS = 1.2;                       // 석궁 크기 배율
const G = {
  wr: 0.25 * CS, ws: 0.25 * CS,       // 바퀴 반지름, 좌우 간격
  z: 0.52 * CS, back: -0.44 * CS, front: 0.6 * CS,   // 몸대 높이·뒤끝·앞끝
  bowF: 0.48 * CS, nock1: -0.16 * CS, // 활 붙는 곳, 다 당긴 시위 위치
  boltL: 0.56 * CS, magF: 0.04 * CS,  // 화살 길이, 탄창 자리
};
const MAN = -0.74;                    // 병사가 서는 자리 (석궁 중심에서 뒤로)
const FOOT = Object.assign(Object.create(DEFS.ballista), DEFS.ballista.foot);

// 대형 석궁병: 바퀴 달린 석궁을 느리게 밀고, 돌려서 겨눈 뒤 탄창 한 통을 연발로 쏟아부음. 다 쏘면 탄창을 갈아 끼움.
//  무섭거나 불붙거나 코뿔소가 달려들면 석궁을 두고 도망쳤다가, 안전해지면 돌아와 다시 잡음
export class Ballista extends Unit {
  constructor(world, x, y) {
    super(world, 'ballista', x, y);
    const H = (this.H = this.def.height * this.variance.scale);
    this.L = { l1: 0.22 * H, l2: 0.22 * H, a1: 0.18 * H, a2: 0.18 * H };
    this.heading = this.facing > 0 ? 0 : Math.PI;   // 석궁이 향한 바닥 방향 (World.faceTeam도 이 값을 맞춤)
    this.pitch = 0;
    this.manned = true;
    // 석궁: 잡고 있는 동안은 유닛 위치를 따라다니고, 두고 내리면 제자리에 남음
    this.cart = { x, y, px: x, py: y, kx: 0, ky: 0, heading: this.heading, roll: rnd(0, 6), wind: 1, ammo: this.def.mag, mag: 1, hop: new Spring(3.2, 0.35), kick: new Spring(4, 0.45), alpha: 1, wreck: 0,
      draw: (ctx, a) => this.drawCart(ctx, lerp(this.cart.px, this.cart.x, a), lerp(this.cart.py, this.cart.y, a)) };
    this.looseCart = null;                          // 두고 내린 석궁 (World.render가 따로 y 정렬해서 그림)
    this.mo = { x: 0, y: 0 };                       // 병사 위치 - 유닛 위치
    this.manGoal(this.mo);
    this.mv = { x: 0, y: 0 };                       // 병사가 실제로 움직인 속도 (걸음용)
    this.mf = this.facing;                          // 병사가 보는 쪽
    this.gait = new Gait([
      { id: 'legN', kind: 'leg', near: true, group: 0 },
      { id: 'legF', kind: 'leg', near: false, group: 1 },
    ]);
    this.legs = { N: this.gait.limbs[0], F: this.gait.limbs[1] };
    const s = this.def.spring;
    this.sBob = new Spring(s.f * 1.3, s.z * 0.8);
    this.sLean = new Spring(s.f, 0.7);
    this.sHead = new Spring(s.f * 1.5, 0.45);
    this.sPush = new Spring(s.f, 0.9);
    this.cover = false; this.coverT = 0;
    this.cooldown = rnd(0.2, 0.9);
    this.punchT = 0; this.punchCD = 0;
    initMorale(this);
    this.deathA = 0; this.deathV = 0; this.ghosted = false; this.landed = false; this.hasHat = true;
    this.P = {};
    this.gait.reset((l) => this.ideal(l));
    this.computePose(1 / 60);
  }
  setStateKeep(s) { if (this.state !== s) this.setState(s); }
  // 석궁 뒤 병사 자리 (유닛 위치 기준)
  manGoal(out) { const H = this.H; out.x = Math.cos(this.heading) * MAN * H; out.y = Math.sin(this.heading) * K * MAN * H; return out; }

  ideal(l) {
    const H = this.H, n = l.near ? 1 : -1;
    return { x: this.x + this.mo.x + this.mv.x * 0.14 + this.mf * n * 0.03 * H, y: this.y + this.mo.y + this.mv.y * 0.14 + n * 0.02 * H };
  }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    const C = this.cart; C.px = C.x; C.py = C.y;
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const mx0 = this.x + this.mo.x, my0 = this.y + this.mo.y;

    const d0 = this.def;
    // 유닛 반경은 내리고 탈 때 서서히 바뀜 (다시 잡는 순간 옆 유닛이 확 밀리지 않게)
    const rT = this.def.radius * this.def.height * this.variance.scale;
    this._r = this.radius + clamp(rT - this.radius, -90 * dt, 40 * dt);

    this.retarget -= dt; this.cooldown -= dt; this.punchCD -= dt;
    if (this.punchT > 0) this.punchT -= dt;
    if ((this.coverT -= dt) <= 0) { this.coverT = 0.3; this.cover = this.covered(); }
    const scared = this.state !== 'hit' && updateMorale(this, dt, fdir);
    const duck = this.state !== 'hit' && dodge(this, dt, dgo);
    // 겁이 나도 적이 코앞(braveR, 방패병이 엄호하면 더 가까이)까지 오기 전엔 석궁을 안 버림. 불·코뿔소 돌진은 바로
    const close = scared && this.state !== 'windup' && this.mScan.near2 < ((this.cover ? d0.coverBrave : d0.braveR) * this.H) ** 2;
    if (this.manned && (close || duck || this.burnT > 0)) this.leave();
    else if (this.manned) this.fleeing = false;
    if (this.manned) this.updateManned(dt); else this.updateFoot(dt, scared, duck);

    if (this.state === 'hit') {
      if (this.stateTime >= Math.max(0.3, this.stunDur || 0)) { if (this.stunDur > 0) addFear(this, MORALE.stunWake); this.stunDur = 0; this.setState('idle'); }
      else if (this.stunDur > 0 && (this.starT = (this.starT || 0) - dt) <= 0) { this.starT = 0.7; FX.stars(this.world.particles, this.manAt(), this.H * 1.15); }
    }

    // 병사 자리: 석궁을 돌리면 뒤를 따라 돌아 걸음
    const g = this.manned ? this.manGoal(sep) : (sep.x = 0, sep.y = 0, sep);
    const ex = g.x - this.mo.x, ey = g.y - this.mo.y, el = Math.hypot(ex, ey) || 1, mk = Math.min(el * (1 - Math.exp(-12 * dt)), 130 * dt);   // 걸을 수 있는 속도까지만
    this.mo.x += ex / el * mk; this.mo.y += ey / el * mk;
    this.mv.x = (this.x + this.mo.x - mx0) / dt; this.mv.y = (this.y + this.mo.y - my0) / dt;
    this.updateCart(dt);
    if (this.manned) { const c = Math.cos(this.heading); if (Math.abs(c) > 0.12) this.mf = Math.sign(c); this.facing = this.mf; }
    else this.mf = this.facing;
    this.walk(dt);
    this.computePose(dt);
  }
  manAt() { return { x: this.x + this.mo.x, y: this.y + this.mo.y }; }

  // --- 석궁을 잡고 있을 때: 겨누기 → 연발 → 탄창 교체, 사거리 밖이면 조금씩 밀고 감 ---
  updateManned(dt) {
    const d = this.def, H = this.H, C = this.cart;
    const firing = this.state === 'strike', free = this.state !== 'hit' && !firing;
    if (this.retarget <= 0 || (this.target && !this.target.alive)) { this.retarget = firing ? 0.3 : 0.5; this.target = this.pickTarget(); }
    const t = this.target && this.target.alive ? this.target : null;
    if (!t && C.ammo > 0 && C.ammo < d.mag * 0.5) C.ammo = 0;   // 싸움이 끝나면 반 넘게 쓴 탄창은 미리 갈아 둠
    const ready = C.ammo > 0;
    let dvx = 0, dvy = 0, far = false;
    if (t && this.state !== 'hit') {
      const a = this.aimAt(t);
      const R = d.range * H, dist = Math.hypot(t.x - this.x, (t.y - this.y) * 1.2);
      far = dist > (this.pushing ? R * 0.95 : R);
      // 연발 중에도 석궁을 돌리며 훑음 (장전 중엔 다음 목표 쪽으로 미리 돌려 둠)
      const da = wrap(a.h - this.heading);
      this.heading = wrap(this.heading + clamp(da, -d.turnRate * dt, d.turnRate * dt));
      this.pitch += clamp(a.p - this.pitch, -dt, dt);
      this.off = Math.abs(da);
      if (free && ready && far && this.off < 0.4) {
        const l = Math.hypot(t.x - this.x, t.y - this.y) || 1, s = d.speed * this.variance.speed;
        dvx = (t.x - this.x) / l * s; dvy = (t.y - this.y) / l * s;
      }
      if (this.state === 'windup' && this.off > 0.35) this.setState('idle');     // 너무 빨리 지나가 버린 적은 다시 돌려 겨눔
      else if (free && this.state !== 'windup' && ready && !far && this.cooldown <= 0 && this.off < 0.08) this.setState('windup');
    }
    this.pushing = far && ready && free;
    if (this.state === 'windup' && (!t || far)) this.setState('idle');
    if (this.state === 'windup' && this.stateTime >= d.windup) { this.setState('strike'); this.shotT = 0; }
    if (this.state === 'strike') {
      this.shotT -= dt;
      C.wind = Math.min(1, C.wind + dt / (d.interval * 0.8));
      if (!t || far || !ready) this.setState('idle');
      else if (this.off > 0.3) { if ((this.waitT = (this.waitT || 0) + dt) > 0.6) this.setState('idle'); }   // 다음 적 쪽으로 돌리는 동안은 쉼
      else { this.waitT = 0; if (this.shotT <= 0) { this.shotT += d.interval; this.shotT = Math.max(0, this.shotT); this.fire(); } }
    }
    // 빈 탄창 갈기: 빈 통을 떼고(앞 45%) 새 통을 얹어 끼움
    if (this.state !== 'hit' && this.state !== 'strike' && C.ammo <= 0) {
      if (this.state !== 'crank') { this.setState('crank'); if (C.mag >= 1) { C.mag = 0; this.dropMag(); } }
      const m0 = C.mag;
      C.mag = Math.min(1, C.mag + dt / (d.reload * this.variance.cooldown * (this.cover ? d.coverReload : 1)));
      C.wind = Math.min(1, C.wind + dt * 1.2);
      if (m0 < 0.9 && C.mag >= 0.9) { SFX.crankClick(this.x); C.hop.impulse(0.8); }
      if (C.mag >= 1) { C.ammo = d.mag; this.setState('idle'); this.cooldown = 0.1; }
    } else if (free && this.state !== 'windup' && this.state !== 'strike') this.setStateKeep(this.pushing ? 'move' : 'idle');

    separation(this, this.world.grid, sep);
    dvx += sep.x * d.speed; dvy += sep.y * d.speed;
    this.drive(dt, dvx, dvy);
    this.running = false;
  }

  // --- 석궁에서 내렸을 때: 도망 → 안전하면 돌아와 다시 잡음. 코앞의 적은 주먹질 ---
  updateFoot(dt, scared, duck) {
    const d = this.def, H = this.H, C = this.cart, s = d.speed * this.variance.speed;
    if (this.retarget <= 0 || (this.target && !this.target.alive)) { this.retarget = 0.4; this.target = findTarget(this, this.world.units); }
    const t = this.target;
    let dvx = 0, dvy = 0, look = 0;
    if (this.state !== 'hit') {
      const near = t && Math.hypot(t.x - this.x, (t.y - this.y) * 1.4) < touchR(this, t) + d.punchR * H && !((t.alt || 0) > 14);
      if (duck) { dvx = dgo.x * dgo.sp; dvy = dgo.y * dgo.sp; }
      else if (scared && !(!(this.burnT > 0) && t && t.def.speed <= 36 && Math.hypot(t.x - C.x, t.y - C.y) > 3 * H && Math.hypot(t.x - this.x, t.y - this.y) > 1.5 * H)) {   // 느린 적(방패병)을 따돌렸으면 겁나도 석궁으로 돌아가 다시 쏨
        const sh = shelter(this, fdir);
        if (sh && sh.safe && !(this.burnT > 0)) look = t ? Math.sign(t.x - this.x) : 0;   // 방패병 뒤에 숨어 기다림
        else { dvx = (sh ? sh.x : fdir.x) * s * MORALE.fleeSpeed; dvy = (sh ? sh.y : fdir.y) * s * MORALE.fleeSpeed; }
      } else if (near && !(this.burnT > 0) && (this.cornerCD > 0 || Math.hypot(t.x - C.x, (t.y - C.y) * 1.4) < touchR(this, t) + 0.9 * H)) {   // 구석에 몰렸거나 석궁 곁을 막고 선 적만 때림 (아니면 석궁으로 돌아감)
        look = Math.sign(t.x - this.x);
        if (this.punchCD <= 0) this.punch(t);
      } else {
        // 석궁 뒤 자리로 (불은 끄고 나서)
        const gx = clamp(C.x + Math.cos(C.heading) * MAN * H, this.world.bounds.x0, this.world.bounds.x1), gy = clamp(C.y + Math.sin(C.heading) * K * MAN * H, this.world.bounds.y0, this.world.bounds.y1);
        const dx = gx - this.x, dy = gy - this.y, l = Math.hypot(dx, dy);
        // 자리에 다른 유닛이 서 있어 딱 못 들어가면 조금 떨어져서도 잡음 (기다린 만큼 허용 거리 늘어남)
        this.nearT = l < 1.4 * H ? (this.nearT || 0) + dt : 0;
        if (l < Math.min(1.3, 0.2 + Math.max(0, this.nearT - 1) * 0.6) * H && !(this.burnT > 0)) { this.mount(); return; }
        const v = s * 1.25 * Math.min(1, l / (0.3 * H) + 0.3);
        // 다른 유닛에 막혀 제자리걸음이면 옆으로 돌아감
        if (Math.hypot(this.mv.x, this.mv.y) < v * 0.3) this.blockT = (this.blockT || 0) + dt; else if (!(this.sideT > 0)) this.blockT = 0;
        if (this.blockT > 0.5) { this.blockT = 0; this.sideN = (this.sideN || 0) + 1; this.sideT = 0.6 + 0.6 * this.sideN; this.side = this.side ? -this.side : (this.id % 2 ? 1 : -1); }
        const c = (this.sideT = (this.sideT || 0) - dt) > 0 ? this.side : 0;
        const ux = dx / (l || 1), uy = dy / (l || 1);
        dvx = (c ? ux * 0.3 - uy * c : ux) * v; dvy = (c ? uy * 0.3 + ux * c : uy) * v;
      }
      this.setStateKeep(Math.hypot(this.vx, this.vy) > 6 ? 'move' : 'idle');
      separation(this, this.world.grid, sep);
      dvx += sep.x * s * 1.3; dvy += sep.y * s * 1.3;
    }
    this.drive(dt, dvx, dvy);
    if (look) this.facing = look; else if (Math.abs(this.vx) > 10) this.facing = Math.sign(this.vx);
  }

  drive(dt, dvx, dvy) {
    const d = this.def;
    const acc = Math.hypot(dvx, dvy) > Math.hypot(this.vx, this.vy) ? d.accel : d.decel;
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey), step = acc * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += ex / el * step; this.vy += ey / el * step; }
    this.integrate(dt);
  }

  // 석궁을 두고 내림. 병사는 서 있던 자리 그대로, 석궁은 제자리에 남음
  leave() {
    if (this.wraith) return;   // 악령은 석궁과 한 몸
    const C = this.cart, b = this.world.bounds;
    const wx = this.x + this.mo.x, wy = this.y + this.mo.y, sx = this.x - this.prevX, sy = this.y - this.prevY;
    C.x = this.x; C.y = this.y; C.px = this.prevX; C.py = this.prevY; C.heading = this.heading; C.kx = this.kx * 0.3; C.ky = this.ky * 0.3;
    this.manned = false; this.looseCart = C;
    this.def = FOOT; this.pushing = false;
    this.x = clamp(wx, b.x0, b.x1); this.y = clamp(wy, b.y0, b.y1);
    this.prevX = this.x - sx; this.prevY = this.y - sy;
    this.mo.x = wx - this.x; this.mo.y = wy - this.y;
    this._r = FOOT.radius * this.def.height * this.variance.scale;
    if (this.state !== 'hit' && this.state !== 'dying') this.setState('move');
    this.sBob.impulse(0.6 * this.H);
  }
  mount() {
    const C = this.cart, wx = this.x + this.mo.x, wy = this.y + this.mo.y;
    this.manned = true; this.looseCart = null; this.def = DEFS.ballista;
    this.x = C.x; this.y = C.y; this.prevX = C.px; this.prevY = C.py; this.heading = C.heading;
    this.mo.x = wx - this.x; this.mo.y = wy - this.y;
    this.nearT = 0; this.sideN = 0; this.sideT = 0; this.blockT = 0;
    this.vx = 0; this.vy = 0; this.kx = 0; this.ky = 0; C.kx = 0; C.ky = 0;
    this.target = null; this.retarget = 0; this.cooldown = 0.3; this.fleeing = false;
    this.setState('idle');
  }

  // 팀전: 방패 든 아군 방패병이 곁에 있나
  covered() {
    if (this.team == null) return false;
    const r = DEFS.ballista.coverR * this.H;
    for (const o of this.world.ofType('tanker')) if (o.alive && o.team === this.team && o.shieldOn && Math.hypot(o.x - this.x, o.y - this.y) < r) return true;
    return false;
  }

  // 목표 고르기: 가까운 적 먼저. 방패에 막히는 적은 나중, 아군 방패병이 막아선 적은 먼저(집중 사격), 많이 돌려야 하는 적은 나중
  pickTarget() {
    const d = DEFS.ballista, H = this.H, R = d.range * H, F = this._foes || (this._foes = []);
    F.length = 0;
    for (const o of this.world.units) {
      if (!o.alive || !isFoe(this, o)) continue;
      const dx = o.x - this.x, dy = (o.y - this.y) * 1.4, l = Math.hypot(dx, dy) || 1;
      F.push({ o, dx, dy, l });
    }
    if (!F.length) return null;
    F.sort((p, q) => p.l - q.l || p.o.id - q.o.id);
    if (F[0].l > R) return F[0].o;
    const wall = (e) => e.o.shieldOn && e.o.facing * e.dx < 0;
    const mates = this.team == null ? null : this.world.ofType('tanker');
    let best = F[0].o, bs = -1e9;
    const n = Math.min(F.length, 16);
    for (let j = 0; j < n; j++) {
      const c = F[j];
      if (c.l > R) break;
      const ux = c.dx / c.l, uy = c.dy / c.l, air = (c.o.alt || 0) > 14;
      let block = wall(c) ? 90 : 0;
      if (!air && !block) for (let i = 0; i < j; i++) {   // 앞에서 방패병이 가로막고 있나
        const e = F[i], al = e.dx * ux + e.dy * uy;
        if (al > 0 && al < c.l && wall(e) && Math.abs(-e.dx * uy + e.dy * ux) < e.o.radius * 0.85 + 4) { block = 80; break; }
      }
      let held = 0;
      if (mates) for (const m of mates) if (m.alive && m.team === this.team && m.shieldOn && Math.hypot(m.x - c.o.x, m.y - c.o.y) < touchR(m, c.o) + 0.8 * H) { held = 45; break; }
      const turn = Math.abs(wrap(Math.atan2(c.o.y - this.y, (c.o.x - this.x) * K) - this.heading));
      const sc = held - block - turn * 30 - c.l / H * 5 + (c.l < 4 * H ? 80 * (1 - c.l / (4 * H)) : 0) + (c.o === this.target ? 18 : 0);
      if (sc > bs) { bs = sc; best = c.o; }
    }
    return best;
  }

  // 목표가 갈 자리를 내다보고 방향(바닥)·위아래 각도를 구함
  aimAt(t) {
    const d = this.def, H = this.H, a = this._aim || (this._aim = { h: 0, p: 0, x: 0, y: 0, z: 0 });
    const lead = Math.hypot(t.x - this.x, t.y - this.y) / d.boltSpeed + 0.03;
    const b = this.world.bounds;
    a.x = clamp(t.x + (t.vx || 0) * lead, b.x0, b.x1); a.y = clamp(t.y + (t.vy || 0) * lead, b.y0, b.y1);
    a.z = (t.alt || 0) + (t.H ?? 48) * 0.5;
    const dx = a.x - this.x, dy = a.y - this.y;
    a.h = Math.hypot(dx, dy) < 4 ? this.heading : Math.atan2(dy / K, dx);
    a.p = clamp(Math.atan2(a.z - G.z * H, Math.hypot(dx, dy / K) || 1), -0.12, 0.6);
    return a;
  }

  fire() {
    const d = this.def, H = this.H, w = this.world, C = this.cart, t = this.target;
    const hd = this.heading + rnd(-1, 1) * d.spread;
    const c = Math.cos(hd), s = Math.sin(hd) * K, l = Math.hypot(c, s) || 1, ux = c / l, uy = s / l;
    const air = !!t && (t.alt || 0) > 14;
    const gx = Math.cos(this.pitch) * (G.nock1 + G.boltL) * H * l;     // 화살촉까지 바닥 거리
    const z0 = G.z * H + Math.sin(this.pitch) * (G.nock1 + G.boltL) * H;
    const td = t ? Math.max(20, Math.hypot(this._aim.x - this.x, this._aim.y - this.y) - gx) : 400;
    const tz = t ? (air ? z0 + Math.tan(this.pitch) * td / l : Math.min(this._aim.z, z0)) : z0;
    w.bolts.fire({ src: this, cx: this.x, cy: this.y, x: this.x + ux * gx, y: this.y + uy * gx, z: z0, ux, uy, tz, td, air,
      dist: d.range * H * 1.1, dmg: d.damage, knock: d.knock, speed: d.boltSpeed, len: G.boltL * H * Math.max(0.6, l) });
    C.wind = 0; C.ammo--;
    C.kick.impulse(-2.6); C.hop.impulse(0.45); this.sLean.impulse(-0.35);
    this.kx -= ux * 5; this.ky -= uy * 5;                              // 반동으로 조금씩 뒤로 밀림
    if (C.ammo % 4 === 0) FX.dust(w.particles, this.x - ux * 0.1 * H, this.y + 4, 1, 0.5);
    SFX.bowShot(this.x);
  }
  // 빈 탄창이 옆으로 떨어짐
  dropMag() {
    const H = this.H, s = Math.cos(this.heading) >= 0 ? 1 : -1;
    this.world.particles.spawn({ kind: 'custom', drawFn: drawMagProp, x: this.x, y: this.y + 0.2 * H, z: 0.75 * H, vx: -s * rnd(20, 50), vy: rnd(12, 26), vz: rnd(60, 100), gravity: 700, bounce: 0.3,
      rot: 0, rotVel: -s * rnd(4, 8), maxLife: 2.2, size: H, layer: 'ground', colors: this.def.colors });
  }

  punch(t) {
    const d = this.def, l = Math.hypot(t.x - this.x, t.y - this.y) || 1;
    this.punchCD = d.punchCD; this.punchT = 0.22;
    t.takeHit(d.punch * rnd(0.85, 1.15), (t.x - this.x) / l, (t.y - this.y) / l, 60, true);
    SFX.bash(this.x);
  }

  // 바퀴 구름·흔들림. 두고 내린 석궁은 덩치 큰 유닛이 지나가면 밀려남
  updateCart(dt) {
    const C = this.cart, H = this.H;
    let vx, vy;
    if (this.manned) {
      vx = (this.x - C.x) / dt; vy = (this.y - C.y) / dt;
      C.x = this.x; C.y = this.y; C.heading = this.heading;
    } else {
      const b = this.world.bounds;
      this.world.grid.query(C.x, C.y, 0.9 * H, (o) => {
        if (o === this || !o.alive || (o.def.mass ?? 1) < 2.5 || (o.alt || 0) > 14) return;
        const dx = C.x - o.x, dy = (C.y - o.y) * 1.6, l = Math.hypot(dx, dy) || 1, rr = o.radius + 0.4 * H;
        if (l >= rr) return;
        const v = Math.hypot(o.vx, o.vy), p = (rr - l) / rr;
        C.kx += (dx / l * (60 + v * 1.5) * p) * dt * 14; C.ky += (dy / l * (60 + v * 1.5) * p) * dt * 9;
        if (v > 120 && !(C.bumpT > 0)) { C.bumpT = 0.4; C.hop.impulse(3); SFX.bash(C.x); FX.dust(this.world.particles, C.x, C.y, 4, 0.8); }
      });
      if (C.bumpT > 0) C.bumpT -= dt;
      const kl = Math.hypot(C.kx, C.ky); if (kl > 320) { C.kx *= 320 / kl; C.ky *= 320 / kl; }
      C.x = clamp(C.x + C.kx * dt, b.x0, b.x1); C.y = clamp(C.y + C.ky * dt, b.y0, b.y1);
      const f = Math.exp(-4 * dt); C.kx *= f; C.ky *= f;
      vx = C.kx; vy = C.ky;
    }
    C.roll += (vx * Math.cos(C.heading) + vy / K * Math.sin(C.heading)) * dt / (G.wr * H);
    const sp = Math.hypot(vx, vy);
    if (sp > 8 && Math.floor(C.roll / 1.6) !== Math.floor((C.lastRoll ?? C.roll) / 1.6)) C.hop.impulse(0.22);   // 덜컹
    C.lastRoll = C.roll;
    C.hop.update(dt, 0); C.kick.update(dt, 0);
  }

  onHit(dx, dy, k) {
    this.sLean.impulse(-dx * this.mf * k * 0.02);
    this.cart.hop.impulse(0.8);
    if (this.state === 'dying') return;
    if (this.manned && k > this.def.throwK && this.hp > 0) this.leave();   // 세게 맞으면 석궁에서 튕겨 나감
    this.setState('hit');
    if (k > 120 && this.hp > 0) FX.stars(this.world.particles, this.manAt(), this.H * 1.15);
  }
  onLightHit(dx) { this.sLean.impulse(-dx * this.mf * 2.2); }

  onDie(dx, k) {
    scareAllies(this);
    const P = this.world.particles, H = this.H, C = this.cart, col = this.def.colors;
    this.mf = this.facing = -(Math.sign(dx) || this.mf);
    this.deathV = 1.0 + k / 220; this.flash = 3; this.target = null;
    const m = this.manAt();
    if (this.hasHat) {
      this.hasHat = false;
      P.spawn({ kind: 'custom', drawFn: drawHatProp, x: m.x, y: m.y, z: 1.0 * H, vx: Math.sign(dx) * (40 + Math.min(k, 500) * 0.3), vy: rnd(-15, 15), vz: rnd(140, 200),
        gravity: 900, bounce: 0.35, rot: 0, rotVel: rnd(-10, 10), maxLife: 1e9, size: H, color: col.hat, layer: 'ground' });
    }
    if (this.manned) {   // 석궁도 무너짐: 바퀴 하나가 빠져 굴러가고 몸대가 주저앉음
      C.wreck = 0.001; C.x = this.x; C.y = this.y;
      const f = Math.sign(dx) || this.mf;
      P.spawn({ kind: 'custom', drawFn: drawWheelProp, x: this.x, y: this.y + G.ws * K * H, z: 2, vx: f * rnd(70, 110), vy: rnd(8, 22), vz: rnd(60, 110), gravity: 800, bounce: 0.35,
        rot: C.roll, rotVel: f * 7, drag: 0.5, maxLife: 3.4, size: G.wr * H, layer: 'ground', colors: col });
      FX.dust(P, this.x, this.y, 8, 1.1);
    }
  }

  updateDying(dt) {
    const t = this.stateTime, H = this.H, C = this.cart;
    this.vx *= Math.exp(-6 * dt); this.vy *= Math.exp(-6 * dt);
    const x0 = this.x, y0 = this.y;
    this.integrate(dt);
    const ex = this.x - x0, ey = this.y - y0;
    for (const l of this.gait.limbs) { l.px += ex; l.x += ex; l.py += ey; l.y += ey; }
    if (this.manned) {   // 석궁은 무거워서 넉백의 일부만 밀림
      C.x += ex * 0.35; C.y += ey * 0.35;
      C.wreck = Math.min(1, C.wreck + dt * 3.2);
    }
    C.hop.update(dt, 0); C.kick.update(dt, 0);
    if (t > 0.08) {
      this.deathV += (4 + 16 * Math.sin(this.deathA)) * dt;
      this.deathA += this.deathV * dt;
      if (this.deathA >= 1.5) {
        this.deathA = 1.5;
        if (this.deathV > 0.8) {
          if (!this.landed) { this.landed = true; SFX.bodyFall(this.x); FX.dust(this.world.particles, this.x + this.mo.x - this.mf * 0.6 * H, this.y + this.mo.y, 6, 0.8); }
          this.deathV = -this.deathV * 0.25;
        } else this.deathV = 0;
      }
    }
    if (!this.ghosted && t > 0.5) {
      this.ghosted = true;
      FX.ghost(this.world.particles, this.x + this.mo.x - this.mf * 0.55 * H, this.y + this.mo.y, 0.25 * H, this.def.colors.hat, this.variance.scale * 0.85);
    }
    if (t > 2.6) this.alpha = Math.max(0, 1 - (t - 2.6) / 0.8);
    C.alpha = this.alpha;
    if (t > 3.4) this.remove = true;
    this.gait.update(dt, (l) => this.ideal(l), { enabled: false, liftH: 0 });
    this.computePose(dt);
  }

  walk(dt) {
    const H = this.H, sp = Math.hypot(this.mv.x, this.mv.y);
    this.gait.update(dt, (l) => this.ideal(l), {
      enabled: true, stride: (this.manned ? 0.22 : 0.36) * H, vx: this.mv.x, vy: this.mv.y, speed: sp, liftH: 0.28 * H,
      onLand: () => this.sBob.impulse(0.3 * H * Math.min(1, sp / 52)),
    });
  }

  // 석궁 좌표(앞 f·옆 s·위 z, ×H) → 유닛(또는 석궁) 위치 기준 화면 좌표. top이면 몸대와 함께 위아래로 기울고 반동을 받음
  pt(f, s, z, out = {}, top = false) {
    const C = this.cart, H = this.H, h = this.manned ? this.heading : C.heading;
    if (top) {
      const w = C.wreck, p = this.pitch - w * 0.42, k = clamp(C.kick.y, -0.3, 0.3) * 0.35;
      const ff = (f + k) * Math.cos(p) - z * Math.sin(p);
      z = (f + k) * Math.sin(p) + z * Math.cos(p) + G.z * (1 - w * 0.55); f = ff;
    }
    z += Math.max(0, C.hop.y) * 0.12;
    const c = Math.cos(h), n = Math.sin(h);
    out.x = (f * c - s * n) * H; out.y = ((f * n + s * c) * K - z) * H;
    return out;
  }

  // 병사 자세 (병사 발밑 원점, 앞 = +x, 위 = -y)
  computePose(dt) {
    const H = this.H, P = this.P, L = this.L, f = this.mf, dying = this.state === 'dying';
    const sp = Math.hypot(this.mv.x, this.mv.y), move = dying ? 0 : clamp(sp / 60, 0, 1);
    const on = this.manned && !dying, crank = on && this.state === 'crank', fire = on && this.state === 'strike', aim = fire || (on && this.state === 'windup');
    const push = this.sPush.update(dt, on && (this.pushing || sp > 14) && !crank ? 1 : 0);
    const mg = this.cart.mag, pump = fire ? Math.sin(Math.PI * this.cart.wind) : 0;   // 한 발마다 손잡이를 앞뒤로 당김
    const leanT = on ? 0.1 + push * 0.24 + (aim ? 0.2 : 0) + (crank ? 0.08 + 0.1 * Math.sin(Math.PI * mg) : 0) - pump * 0.05 : move * 0.16 + (this.fleeing ? 0.14 : 0) + (this.punchT > 0 ? 0.2 : 0);
    const lean = this.sLean.update(dt, leanT), bob = this.sBob.update(dt, 0);
    let lift = 0; for (const l of this.gait.limbs) lift = Math.max(lift, l.lift);
    let hipY = -0.42 * H + 0.015 * H * move + bob * 0.03 - lift * 0.12 + (aim ? 0.02 * H : 0);
    if (dying) hipY += Math.min(1, this.stateTime / 0.15) * 0.07 * H;
    P.hip = { x: 0.01 * H, y: hipY };
    const sl = Math.sin(lean), cl = Math.cos(lean), tl = 0.27 * H;
    P.neck = { x: P.hip.x + sl * tl, y: P.hip.y - cl * tl };
    const S = { x: P.hip.x + sl * tl * 0.86, y: P.hip.y - cl * tl * 0.86 };
    const hy = this.sHead.update(dt, lean);
    P.headA = lean * 0.5 + (hy - lean) * 0.8 + (dying ? 0.4 : 0);
    P.head = { x: P.neck.x + Math.sin(P.headA) * 0.12 * H, y: P.neck.y - Math.cos(P.headA) * 0.12 * H };

    // 손: 석궁 손잡이·크랭크·화살 / 내리면 뛰며 흔들기·주먹
    let hN, hF;
    if (on) {
      const at = (ff, s, z) => { const q = this.pt(ff, s, z, {}, true); return { x: (q.x - this.mo.x) * f, y: q.y - this.mo.y }; };
      const nearS = Math.cos(this.heading) >= 0 ? 1 : -1;
      if (crank) {   // 새 탄창을 옆에서 들어 올려 몸대 위에 끼움
        const k = clamp((mg - 0.35) / 0.55, 0, 1), up = 0.22 + 0.22 * Math.sin(Math.PI * k);
        const fx = lerp(G.back - 0.1, G.magF - 0.14, k), z = mg < 0.35 ? lerp(0.2, -0.1, mg / 0.35) : lerp(-0.05, up, Math.min(1, k * 3));
        hN = at(fx, 0.08 * nearS, z); hF = at(fx + 0.04, -0.08 * nearS, z);
      } else if (fire) {
        hN = at(G.back - pump * 0.1, 0.14 * nearS, 0.05 + pump * 0.04); hF = at(G.back, -0.12 * nearS, 0.0);
      } else { hN = at(G.back, 0.12 * nearS, 0.0); hF = at(G.back, -0.12 * nearS, 0.0); }
    } else if (dying) {
      hN = { x: S.x + 0.2 * H, y: S.y + 0.2 * H }; hF = { x: S.x - 0.1 * H, y: S.y + 0.28 * H };
    } else {
      const sw = Math.sin(this.time * 13) * move, pk = this.punchT > 0 ? Math.sin(Math.PI * (1 - this.punchT / 0.22)) : 0;
      hN = { x: S.x + (0.12 + 0.13 * sw) * H + pk * 0.24 * H, y: S.y + (0.19 - 0.05 * Math.abs(sw)) * H - pk * 0.16 * H };
      hF = { x: S.x + (0.12 - 0.13 * sw) * H, y: S.y + (0.19 - 0.05 * Math.abs(sw)) * H };
      if (this.fleeing) { hN.y -= 0.26 * H * move; hF.y -= 0.26 * H * move; }   // 두 팔 들고 도망
    }
    const arm = (s, h) => { const o = solve2(s.x, s.y, h.x, h.y, L.a1, L.a2, h.y < s.y - 0.1 * H ? -1 : 1, {}); return { h: s, k: { x: o.jx, y: o.jy }, f: { x: o.ex, y: o.ey } }; };
    P.armN = arm(S, hN); P.armF = arm({ x: S.x - 0.025 * H, y: S.y }, hF);
    for (const key of ['N', 'F']) {
      const l = this.legs[key];
      const fx = (l.x - this.x - this.mo.x) * f, fy = l.y - this.y - this.mo.y - l.lift;
      const hip = { x: P.hip.x + (key === 'N' ? 0.005 : -0.005) * H, y: P.hip.y };
      const o = solve2(hip.x, hip.y, fx, fy, L.l1, L.l2, -1, {});
      P['leg' + key] = { h: hip, k: { x: o.jx, y: o.jy }, f: { x: o.ex, y: o.ey } };
    }
  }

  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a); this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }

  drawShadow(ctx, a) {
    const { ox, oy } = this.interp(a), H = this.H, C = this.cart, lie = this.deathA / 1.5;
    ctx.fillStyle = '#000'; ctx.globalAlpha = 0.16 * this.alpha;
    ctx.beginPath(); ctx.ellipse(this.x + this.mo.x + ox - this.mf * lie * 0.45 * H, this.y + this.mo.y + oy, (0.2 + lie * 0.3) * H, 0.07 * H, 0, 0, PI2); ctx.fill();
    const c = Math.cos(C.heading), n = Math.sin(C.heading);
    const cx = this.manned && !C.wreck ? this.drawX : lerp(C.px, C.x, a), cy = this.manned && !C.wreck ? this.drawY : lerp(C.py, C.y, a);
    ctx.beginPath(); ctx.ellipse(cx, cy, (0.34 + 0.24 * Math.abs(c)) * H, (0.16 + 0.12 * Math.abs(n)) * H, 0, 0, PI2); ctx.fill();
    ctx.globalAlpha = 1;
  }

  draw(ctx, a) {
    const { ox, oy } = this.interp(a), C = this.cart;
   
    const cartIn = this.manned;
    const manFirst = Math.sin(this.heading) > 0.3;     // 아래쪽(보는 사람 쪽)을 겨누면 병사가 석궁 뒤에
    const cx = C.wreck ? lerp(C.px, C.x, a) : this.drawX, cy = C.wreck ? lerp(C.py, C.y, a) : this.drawY;
    if (cartIn && !manFirst) this.drawCart(ctx, cx, cy);
    this.drawMan(ctx, this.x + this.mo.x + ox, this.y + this.mo.y + oy);
    if (cartIn && manFirst) this.drawCart(ctx, cx, cy);
  }

  drawCart(ctx, x, y) {
    const C = this.cart, H = this.H, W = this.flash > 0 && this.manned, c = this.manned ? charColors(this, this.def.colors) : this.def.colors;
    const col = (k) => (W ? '#fff' : c[k]);
    const h = this.manned ? this.heading : C.heading, cs = Math.cos(h) >= 0 ? 1 : -1;   // cs: 보는 사람 쪽 옆면
    const p = (f, s, z) => this.pt(f, s, z), q = (f, s, z) => this.pt(f, s, z, {}, true);
    ctx.save(); ctx.globalAlpha = C.alpha; ctx.translate(x, y); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const w = C.wreck;
    // 바퀴(먼 쪽) → 받침 → 바퀴(가까운 쪽)
    this.drawWheel(ctx, -cs * G.ws, col, true);
    const bz = 0.26 * CS * (1 - w * 0.5);
    bar(ctx, p(0, -G.ws, bz), p(0, G.ws, bz), 0.07 * H, col('woodFar'));
    bar(ctx, p(-0.36 * CS, 0, bz * 0.95), p(0.3 * CS, 0, bz), 0.1 * H, col('woodFar'));
    bar(ctx, p(0.02, 0, bz), q(0.02, 0, -0.03), 0.13 * H, col('woodFar'));
    if (!w) this.drawWheel(ctx, cs * G.ws, col, false);
    // 활: 당길수록 뒤로 휨
    const dk = C.wind, vib = C.kick.y * 0.12, tipF = G.bowF - lerp(0.1, 0.3, dk) * CS + vib, tipS = lerp(0.56, 0.46, dk) * CS;
    const nk = w ? tipF : lerp(tipF, G.nock1, dk);
    const sides = Math.cos(h) >= 0 ? [-1, 1] : [1, -1];
    const back = Math.sin(h) > 0;   // 앞쪽이 보는 사람 쪽이면 활을 나중에
    const bow = (s) => {
      const r = q(G.bowF, 0, 0.01), m = q(G.bowF + 0.01 * CS, s * tipS * 0.6, 0.02), e = q(tipF, s * tipS, 0.02);
      horn(ctx, r, m, e, 0.13 * H, 0.055 * H, s === sides[1] ? col('bow') : col('bowFar'));
    };
    const string = (s) => {
      if (w && s === sides[1]) return;   // 무너지면 시위 끊어짐
      const e = q(tipF, s * tipS, 0.03), n = q(nk, 0, 0.05);
      ctx.beginPath(); ctx.moveTo(e.x, e.y); ctx.lineTo(n.x, n.y);
      ctx.strokeStyle = OUT; ctx.lineWidth = 3.4; ctx.stroke(); ctx.strokeStyle = col('string'); ctx.lineWidth = 1.6; ctx.stroke();
    };
    if (!back) { bow(sides[0]); bow(sides[1]); }
    // 몸대 + 손잡이
    const e0 = q(G.back, 0, 0), e1 = q(G.front, 0, 0);
    bar(ctx, q(G.back, -0.15, 0), q(G.back, 0.15, 0), 0.05 * H, col('iron'));
    bar(ctx, e0, e1, 0.12 * H, col('wood'));
    if (back) { bow(sides[0]); bow(sides[1]); }
    bar(ctx, q(G.bowF - 0.05, 0, 0.015), q(G.bowF + 0.05, 0, 0.015), 0.15 * H, col('iron'), 'butt');
    string(sides[0]); string(sides[1]);
    if (!w) {
      // 걸린 화살 (시위가 당겨져 있을 때)
      if (C.ammo > 0 && dk > 0.6) {
        const t0 = q(nk, 0, 0.055), t1 = q(nk + G.boltL, 0, 0.055), dx = t1.x - t0.x, dy = t1.y - t0.y, L = Math.hypot(dx, dy) || 1;
        drawBolt(ctx, t1.x, t1.y, dx / L, dy / L, L, 0, 0.72);
      }
      // 탄창 통: 몸대 위에 꽂힘. 갈 때는 뒤에서 들려 올라와 내려앉음
      const mk = C.ammo > 0 ? 1 : clamp((C.mag - 0.35) / 0.55, 0, 1);
      if (C.ammo > 0 || C.mag > 0.35) {
        const mf = lerp(G.back - 0.06, G.magF, mk), mz = 0.09 + (1 - mk) * 0.02 + 0.2 * Math.sin(Math.PI * mk) * (C.ammo > 0 ? 0 : 1);
        magBox(ctx, (f, s, z) => q(mf + f, s, mz + z), Math.sin(h), cs, col);
      }
      // 연발 손잡이
      const pu = this.state === 'strike' ? Math.sin(Math.PI * dk) : 0;
      bar(ctx, q(G.back + 0.12, cs * 0.12, 0.02), q(G.back - pu * 0.1, cs * 0.14, 0.05 + pu * 0.04), 0.035 * H, col('iron'));
    }
    ctx.restore();
  }

  drawWheel(ctx, s, col, far) {
    const H = this.H, C = this.cart;
    const c = this.pt(0, s, G.wr), hd = this.manned ? this.heading : C.heading;
    wheel(ctx, c.x, c.y, G.wr * H, Math.cos(hd), Math.sin(hd) * K, C.roll, col(far ? 'woodFar' : 'wood'), col(far ? 'bowFar' : 'bow'), col('iron'),
      -Math.sin(hd) * 0.05 * H * Math.sign(s), Math.cos(hd) * K * 0.05 * H * Math.sign(s));
  }

  drawMan(ctx, x, y) {
    const P = this.P, H = this.H, c = charColors(this, this.def.colors), W = this.flash > 0;
    const col = (k) => (W ? '#fff' : c[k]);
    ctx.save(); ctx.globalAlpha = this.alpha; ctx.translate(x, y); ctx.scale(this.mf, 1);
    if (this.deathA) ctx.rotate(-this.deathA);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const legW = 0.1 * H, armW = 0.08 * H;
    limb(ctx, P.legF, legW, col('pantsFar')); boot(ctx, P.legF, H, col('boot'));
    limb(ctx, P.armF, armW, col('coatFar')); hand(ctx, P.armF.f, H, col('skinFar'));
    for (const pass of [0, 1]) {
      const ow = pass ? 0 : OW;
      ctx.strokeStyle = pass ? col('pants') : OUT;
      seg(ctx, P.legN.h, P.legN.k, legW + ow); seg(ctx, P.legN.k, P.legN.f, legW + ow);
      ctx.strokeStyle = pass ? col('coat') : OUT;
      seg(ctx, P.hip, P.neck, 0.22 * H + ow);
      ctx.beginPath(); ctx.arc(P.head.x, P.head.y, 0.105 * H + ow / 2, 0, PI2); ctx.fillStyle = pass ? col('skin') : OUT; ctx.fill();
    }
    boot(ctx, P.legN, H, col('boot'));
    const bx = lerp(P.hip.x, P.neck.x, 0.12), by = lerp(P.hip.y, P.neck.y, 0.12);
    ctx.strokeStyle = col('belt'); ctx.lineWidth = 0.05 * H; ctx.lineCap = 'butt';
    ctx.beginPath(); ctx.moveTo(bx - 0.11 * H, by); ctx.lineTo(bx + 0.11 * H, by); ctx.stroke(); ctx.lineCap = 'round';
    const ca = Math.cos(P.headA), sa = Math.sin(P.headA), ex = P.head.x + ca * 0.05 * H, ey = P.head.y + sa * 0.05 * H + 0.022 * H;
    if (this.state === 'dying') {
      const r = 0.022 * H; ctx.strokeStyle = OUT; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(ex - r, ey - r); ctx.lineTo(ex + r, ey + r); ctx.moveTo(ex + r, ey - r); ctx.lineTo(ex - r, ey + r); ctx.stroke();
    } else { ctx.fillStyle = EYE; ctx.beginPath(); ctx.arc(ex, ey, 0.022 * H, 0, PI2); ctx.fill(); }
    if (this.hasHat) { ctx.save(); ctx.translate(P.head.x, P.head.y); ctx.rotate(P.headA); drawHat(ctx, -0.01 * H, -0.05 * H, H, col('hat')); ctx.restore(); }
    limb(ctx, P.armN, armW, col('coat')); hand(ctx, P.armN.f, H, col('skin'));
    ctx.restore();
  }

  drawDebug(ctx) {
    const H = this.H;
    ctx.fillStyle = '#333'; ctx.font = '10px system-ui';
    ctx.fillText(`${Math.ceil(this.hp)} ${this.state} ${this.manned ? '' : '도보'} 공포${this.fear | 0}`, this.x - 20, this.y + 14);
    if (this.target) { ctx.strokeStyle = 'rgba(60,120,255,.35)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(this.x, this.y); ctx.lineTo(this.target.x, this.target.y); ctx.stroke(); }
  }
}

// --- 도형 ---
function seg(ctx, a, b, w) { ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
function bar(ctx, a, b, w, color, cap = 'round') {
  ctx.lineCap = cap;
  let ax = a.x, ay = a.y, bx = b.x, by = b.y;
  if (cap === 'butt') { const l = Math.hypot(bx - ax, by - ay) || 1, e = OW / 2; ctx.strokeStyle = OUT; ctx.lineWidth = w + OW; ctx.beginPath(); ctx.moveTo(ax - (bx - ax) / l * e, ay - (by - ay) / l * e); ctx.lineTo(bx + (bx - ax) / l * e, by + (by - ay) / l * e); ctx.stroke(); } else { ctx.strokeStyle = OUT; seg(ctx, a, b, w + OW); }
  ctx.strokeStyle = color; seg(ctx, a, b, w); ctx.lineCap = 'round';
}
// 활 한쪽: 뿌리는 굵고 끝은 가는 휜 팔
function horn(ctx, r, m, e, w0, w1, color) {
  const n = 7, A = [], B = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    const x = u * u * r.x + 2 * u * t * m.x + t * t * e.x, y = u * u * r.y + 2 * u * t * m.y + t * t * e.y;
    const dx = 2 * u * (m.x - r.x) + 2 * t * (e.x - m.x), dy = 2 * u * (m.y - r.y) + 2 * t * (e.y - m.y), l = Math.hypot(dx, dy) || 1, w = lerp(w0, w1, t) / 2;
    A.push([x - dy / l * w, y + dx / l * w]); B.push([x + dy / l * w, y - dx / l * w]);
  }
  ctx.beginPath(); for (const p of A) ctx.lineTo(p[0], p[1]); for (const p of B.reverse()) ctx.lineTo(p[0], p[1]); ctx.closePath();
  ctx.strokeStyle = OUT; ctx.lineWidth = OW; ctx.stroke(); ctx.fillStyle = color; ctx.fill();
}
// 탄창 통: 위로 솟은 나무 상자 (옆면 + 뒷면·앞면 중 보이는 쪽 + 윗면)
const MG = { f: 0.17, s: 0.085, z: 0.3 };
function magBox(ctx, q, sn, cs, col) {
  const face = (pts, color) => { ctx.beginPath(); for (const p of pts) ctx.lineTo(p.x, p.y); ctx.closePath(); ctx.fillStyle = color; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 2.6; ctx.stroke(); };
  const { f, s, z } = MG, e = sn > 0 ? f : -f, S = cs * s;
  ctx.lineJoin = 'round';
  face([q(e, -s, 0), q(e, s, 0), q(e, s, z), q(e, -s, z)], col('woodFar'));
  face([q(-f, S, 0), q(f, S, 0), q(f, S, z), q(-f, S, z)], col('box'));
  face([q(-f, -s, z), q(f, -s, z), q(f, s, z), q(-f, s, z)], col('wood'));
  const a = q(-f, S, z * 0.45), b = q(f, S, z * 0.45);
  ctx.strokeStyle = col('iron'); ctx.lineWidth = 3.4; ctx.lineCap = 'butt'; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.lineCap = 'round';
}
function drawMagProp(ctx, p, x, y, t) {
  const H = p.size, c = p.colors;
  ctx.globalAlpha = t > 0.75 ? (1 - t) / 0.25 : 1;
  ctx.save(); ctx.translate(x, y - 0.1 * H); ctx.rotate(p.rot); ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.rect(-0.17 * H, -0.13 * H, 0.34 * H, 0.26 * H); ctx.fillStyle = c.box; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.fillStyle = c.iron; ctx.fillRect(-0.16 * H, -0.03 * H, 0.32 * H, 0.055 * H);
  ctx.restore();
}
// 바퀴: (cx,cy) 중심, 앞 방향이 화면에서 (fx,fy)로 보임, (tx,ty) = 두께
function wheel(ctx, cx, cy, r, fx, fy, roll, rim, inner, hub, tx = 0, ty = 0) {
  const at = (a, k = 1) => [cx + Math.cos(a) * r * k * fx, cy + Math.cos(a) * r * k * fy - Math.sin(a) * r * k];
  const ring = (k, ox, oy) => { ctx.beginPath(); for (let i = 0; i < 26; i++) { const p = at(i / 26 * PI2, k); ctx.lineTo(p[0] + ox, p[1] + oy); } ctx.closePath(); };
  ctx.lineJoin = 'round'; ctx.strokeStyle = OUT;
  for (const pass of [0, 1]) {   // 두께: 외곽선 먼저, 채우기 나중 (정면에서 봐도 속이 찬 바퀴로)
    ctx.strokeStyle = pass ? inner : OUT; ctx.fillStyle = inner; ctx.lineWidth = pass ? 1.4 : OW + 1.4;
    for (let i = -2; i <= 2; i++) { ring(1, tx * i / 2, ty * i / 2); ctx.stroke(); if (pass) ctx.fill(); }
  }
  ring(1, tx, ty); ctx.strokeStyle = OUT; ctx.lineWidth = 1.6; ctx.stroke(); ctx.fillStyle = rim; ctx.fill();
  ring(0.68, tx, ty); ctx.fillStyle = inner; ctx.fill(); ctx.lineWidth = 1.8; ctx.stroke();
  ctx.lineCap = 'butt';
  for (let i = 0; i < 3; i++) {
    const a = -roll + i * Math.PI / 3, p = at(a, 0.7), o = at(a + Math.PI, 0.7);
    ctx.strokeStyle = rim; ctx.lineWidth = r * 0.17; ctx.beginPath(); ctx.moveTo(p[0] + tx, p[1] + ty); ctx.lineTo(o[0] + tx, o[1] + ty); ctx.stroke();
  }
  ctx.lineCap = 'round';
  ring(0.2, tx, ty); ctx.fillStyle = hub; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.8; ctx.stroke();
}
function limb(ctx, L, w, color) {
  ctx.strokeStyle = OUT; ctx.beginPath(); ctx.moveTo(L.h.x, L.h.y); ctx.lineTo(L.k.x, L.k.y); ctx.lineTo(L.f.x, L.f.y);
  ctx.lineWidth = w + OW; ctx.stroke(); ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
}
function hand(ctx, p, H, color) {
  ctx.beginPath(); ctx.arc(p.x, p.y, 0.045 * H, 0, PI2); ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = OW * 0.7; ctx.strokeStyle = OUT; ctx.stroke();
}
function boot(ctx, L, H, color) {
  ctx.beginPath(); ctx.roundRect(L.f.x - 0.05 * H, L.f.y - 0.055 * H, 0.14 * H, 0.07 * H, 0.03 * H);
  ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = OW * 0.8; ctx.strokeStyle = OUT; ctx.stroke();
}
// 챙 넓은 쇠모자
function drawHat(ctx, x, y, H, color) {
  ctx.lineJoin = 'round'; ctx.strokeStyle = OUT; ctx.lineWidth = 2.4; ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(x - 0.115 * H, y); ctx.quadraticCurveTo(x - 0.11 * H, y - 0.15 * H, x, y - 0.155 * H); ctx.quadraticCurveTo(x + 0.11 * H, y - 0.15 * H, x + 0.115 * H, y); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 0.12 * H, y - 0.025 * H); ctx.lineTo(x + 0.12 * H, y - 0.025 * H); ctx.lineTo(x + 0.215 * H, y + 0.035 * H); ctx.lineTo(x - 0.215 * H, y + 0.035 * H); ctx.closePath(); ctx.fill(); ctx.stroke();
}
function drawHatProp(ctx, p, x, y) { ctx.globalAlpha = 1; ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot); drawHat(ctx, 0, 0, p.size, p.color); ctx.restore(); }
function drawWheelProp(ctx, p, x, y, t) {
  ctx.globalAlpha = t > 0.78 ? (1 - t) / 0.22 : 1;
  const c = p.colors, k = clamp((p.life - 1.0) / 0.35, 0, 1);   // 굴러가다 옆으로 쓰러짐
  ctx.save(); ctx.translate(x, y - p.size * (1 - 0.8 * k)); ctx.scale(1, 1 - 0.62 * k);
  wheel(ctx, 0, 0, p.size, 1, 0, p.rot, c.wood, c.bow, c.iron, 0, 2);
  ctx.restore();
}
