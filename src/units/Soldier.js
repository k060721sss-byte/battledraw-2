import { Unit } from './Unit.js';
import { charColors } from '../ai/Burn.js';
import { Spring } from '../anim/Spring.js';
import { solve2 } from '../anim/IK.js';
import { Gait } from '../anim/Gait.js';
import { clamp, lerp } from '../anim/Ease.js';
import { dodge } from '../ai/Dodge.js';
const dgo = { x: 0, y: 0, k: 1 };
import { findTarget, separation } from '../ai/Steering.js';
import * as FX from '../fx/effects.js';
import { initMorale, updateMorale, addFear, scareAllies, MORALE } from '../ai/Morale.js';
import * as SFX from '../audio/Sfx.js';

const OUT = '#1a1a1a';
const OW = 3.2;                 // 외곽선 굵기 (월드 단위)
const rnd = (a, b) => a + Math.random() * (b - a);
const sep = { x: 0, y: 0 };
const fdir = { x: 0, y: 0 };
const SH = { x: 0, y: 0, safe: false };
import { DEFS } from './defs.js';

// 소총 솔져: 도형(원·캡슐)으로 만든 사람. 사거리 안이면 멈춰서 조준 → 발사 → 장전
export class Soldier extends Unit {
  constructor(world, x, y) {
    super(world, 'soldier', x, y);
    const H = (this.H = this.def.height * this.variance.scale);
    this.L = { l1: 0.22 * H, l2: 0.22 * H, a1: 0.16 * H, a2: 0.16 * H };
    this.gait = new Gait([
      { id: 'legN', kind: 'leg', near: true, group: 0 },
      { id: 'legF', kind: 'leg', near: false, group: 1 },
    ]);
    this.gait.lastGroup = Math.random() < 0.5 ? 0 : 1;
    this.legs = { N: this.gait.limbs[0], F: this.gait.limbs[1] };
    const s = this.def.spring;
    this.sBob = new Spring(s.f * 1.3, s.z * 0.8);
    this.sLean = new Spring(s.f, s.z);
    this.sHead = new Spring(s.f * 1.5, 0.45);
    this.sAim = new Spring(s.f * 1.2, 0.85);
    this.sRecoil = new Spring(s.f * 2.4, 0.4);
    this.rangeVar = rnd(0.9, 1.1);
    this.cooldown = rnd(0, 0.8);
    this.engaged = false;
    initMorale(this);
    this.deathA = 0; this.deathV = 0; this.ghosted = false; this.landed = false; this.hasHelmet = true;
    this.P = {};
    this.gait.reset((l) => this.ideal(l));
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'windup' || this.state === 'strike' || this.state === 'recover'; }
  setStateKeep(s) { if (this.state !== s) this.setState(s); }

  ideal(l) {
    const H = this.H;
    // 속도만큼 앞쪽을 기준으로 → 발이 엉덩이 앞뒤로 고르게 딛음
    return { x: this.x + this.vx * 0.14 + this.facing * (l.near ? 0.02 : -0.02) * H, y: this.y + this.vy * 0.14 + (l.near ? 0.02 : -0.02) * H };
  }

  // 도망칠 때: 5H 안의 방패 든 아군 방패병 뒤(위협 반대편)로 숨음. 위협 쪽으로 크게 거슬러 가야 하면 안 감
  //  반환: { x, y: 숨을 자리로 가는 방향, safe: 이미 숨었음 } 또는 null
  shelter(fd) {
    if (this.team == null || !DEFS.tanker.shelter) return null;
    const H = this.H; let best = null, bd = 5 * H;
    for (const o of this.world.ofType('tanker')) {
      if (!o.alive || o.team !== this.team || !o.shieldOn) continue;
      const dx = o.x - this.x, dy = o.y - this.y, dd = Math.hypot(dx, dy);
      if (dd < bd && dx * fd.x + dy * fd.y > -1.2 * H) { bd = dd; best = o; }
    }
    if (!best) return null;
    const hx = best.x + fd.x * 1.1 * H - this.x, hy = best.y + fd.y * 1.1 * H - this.y, hl = Math.hypot(hx, hy);
    SH.safe = hl < 0.5 * H; SH.x = hx / (hl || 1); SH.y = hy / (hl || 1);
    return SH;
  }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y;
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H;
    const maxS = d.speed * this.variance.speed;

    // --- AI: 사거리 밖이면 다가가고, 안이면 멈춰서 쏨 ---
    this.retarget -= dt;
    if (this.retarget <= 0 || (this.target && !this.target.alive)) {
      this.retarget = 0.4;
      this.target = findTarget(this, this.world.units);
    }
    this.cooldown -= dt;
    let dvx = 0, dvy = 0;
    const t = this.target;
    if (!t) this.engaged = false;
    // 공포가 넘치면 사격 멈추고 도망 (맵 안에서만)
    const flee = this.state !== 'hit' && updateMorale(this, dt, fdir);
    // 도망 중이어도 적이 충분히 멀고 사거리 안이면 돌아서서 쏨 (가까워지면 다시 도망)
    let kite = false;
    if (flee && t) {
      const dist = Math.hypot(t.x - this.x, (t.y - this.y) * 1.2);
      const kr = MORALE.kiteR * H * (this.attacking ? 0.8 : 1);
      kite = dist > kr && dist < d.range * H * this.rangeVar * 1.15;
    }
    // 아주 느린 적(방패병)이 가까이 오면 뛰어서 거리를 벌린 뒤 사격 재개
    let back = false;
    if (!flee && t && this.state !== 'hit') {
      const dist = Math.hypot(t.x - this.x, (t.y - this.y) * 1.2);
      const slowT = t.def && t.def.speed <= d.backSlow;
      if (this.backT > 0) {
        this.backT -= dt;
        if (!slowT || dist >= d.backFar * H) this.backT = 0;
        else back = true;
        if (this.backT <= 0) this.backCool = d.backCool;
      } else {
        this.backCool = (this.backCool || 0) - dt;
        if (slowT && dist < d.backNear * H && this.backCool <= 0) { this.backT = d.backMax; back = true; }
      }
    } else this.backT = 0;
    if (back) {
      if (this.attacking) this.setState('move');
      this.engaged = false;
      let ax = this.x - t.x, ay = this.y - t.y; const al = Math.hypot(ax, ay) || 1; ax /= al; ay /= al;
      const b = this.world.bounds, m = 0.6 * H;
      if ((this.x < b.x0 + m && ax < 0) || (this.x > b.x1 - m && ax > 0)) { ax = 0; ay = ay || (Math.random() < 0.5 ? 1 : -1); }
      if ((this.y < b.y0 + m && ay < 0) || (this.y > b.y1 - m && ay > 0)) { ay = 0; ax = ax || (this.x < t.x ? -1 : 1); }
      const bl = Math.hypot(ax, ay) || 1;
      dvx = ax / bl * maxS * d.backSpeed; dvy = ay / bl * maxS * d.backSpeed;
    } else if (kite) {
      this.engaged = true;
      if (!this.attacking) {
        this.facing = Math.sign(t.x - this.x) || this.facing;
        if (this.cooldown <= 0 && this.aim > 0.6) this.startAim();
      }
    } else if (flee) {
      const sh = this.shelter(fdir);
      if (sh && sh.safe && t) {   // 방패병 뒤에 숨음: 돌아서서 쏨
        this.engaged = true;
        if (!this.attacking) { this.facing = Math.sign(t.x - this.x) || this.facing; if (this.cooldown <= 0 && this.aim > 0.6) this.startAim(); }
      } else {
        if (this.attacking) this.setState('move');
        this.engaged = false;
        const fx = sh ? sh.x : fdir.x, fy = sh ? sh.y : fdir.y;
        dvx = fx * maxS * MORALE.fleeSpeed; dvy = fy * maxS * MORALE.fleeSpeed;
      }
    } else if (t && this.state !== 'hit') {
      const dx = t.x - this.x, dy = t.y - this.y;
      const dist = Math.hypot(dx, dy * 1.2);
      const R = d.range * H * this.rangeVar;
      this.engaged = dist < (this.engaged ? R * 1.15 : R);
      if (!this.attacking) {
        if (!this.engaged) {
          const l = Math.hypot(dx, dy) || 1;
          dvx = (dx / l) * maxS; dvy = (dy / l) * maxS;
        } else {
          this.facing = Math.sign(dx) || this.facing;
          if (this.cooldown <= 0 && this.aim > 0.6) this.startAim();
        }
      }
    }
    separation(this, this.world.grid, sep);
    const sk = this.engaged ? 1.2 : 2;
    dvx += sep.x * maxS * sk; dvy += sep.y * maxS * sk;
    const speed0 = Math.hypot(this.vx, this.vy);
    if (!this.attacking && this.state !== 'hit') this.setStateKeep(speed0 > 6 ? 'move' : 'idle');

    // 코뿔소 돌진 회피
    if (this.state !== 'hit' && dodge(this, dt, dgo)) {
      if (this.attacking) this.setState('move');
      this.engaged = false;
      dvx = dgo.x * dgo.sp; dvy = dgo.y * dgo.sp;
    }

    // --- 물리 ---
    const dl = Math.hypot(dvx, dvy), cl = speed0;
    const acc = dl > cl ? d.accel : d.decel;
    const ex = dvx - this.vx, ey = dvy - this.vy, el = Math.hypot(ex, ey);
    const step = acc * dt;
    if (el <= step) { this.vx = dvx; this.vy = dvy; } else { this.vx += (ex / el) * step; this.vy += (ey / el) * step; }
    this.integrate(dt);
    if (!this.engaged && !this.attacking && Math.abs(this.vx) > 10) this.facing = Math.sign(this.vx);

    // --- 상태 ---
    const st = this.state, ts = this.stateTime;
    if (st === 'windup' && ts >= d.windup) { this.fire(); this.setState('strike'); }
    else if (st === 'strike' && ts >= d.strike) this.setState('recover');
    else if (st === 'recover' && ts >= d.recover) { this.cooldown = d.cooldown * this.variance.cooldown; this.setState('idle'); }
    else if (st === 'hit' && ts >= Math.max(0.3, this.stunDur || 0)) { if (this.stunDur > 0) addFear(this, MORALE.stunWake); this.stunDur = 0; this.setState('idle'); }
    if (this.state === 'hit' && this.stunDur > 0 && (this.starT = (this.starT || 0) - dt) <= 0) {
      this.starT = 0.7; FX.stars(this.world.particles, this, this.H * 1.15);
    }

    // --- 걸음 ---
    const speed = Math.hypot(this.vx + this.kx, this.vy + this.ky);
    this.gait.update(dt, (l) => this.ideal(l), {
      enabled: true,
      stride: 0.3 * H * (1 + Math.min(1, speed / maxS) * 0.3),
      vx: this.vx + this.kx, vy: this.vy + this.ky, speed,
      liftH: 0.3 * H,
      onLand: (l) => {
        this.sBob.impulse(0.35 * H * Math.min(1, speed / maxS));
        if (speed > maxS * 0.7 && Math.random() < 0.25) FX.dust(this.world.particles, l.x, l.y, 1, 0.4);
      },
    });
    this.computePose(dt);
  }

  startAim() {
    if (this.target) this.facing = Math.sign(this.target.x - this.x) || this.facing;
    this.setState('windup');
  }

  fire() {
    const P = this.P, f = this.facing, H = this.H, w = this.world, d = this.def;
    const mx = this.x + f * P.muzzle.x, mz = -P.muzzle.y;
    FX.muzzleFlash(w.particles, mx, this.y, mz, f, this.variance.scale);
    SFX.gunshot(mx);
    FX.shell(w.particles, this.x + f * P.R.x, this.y, -P.R.y, -f);
    this.sRecoil.impulse(9);
    this.sLean.impulse(-0.8);
    const t = this.target;
    if (t && t.alive) {
      w.bullets.fire({ x: mx, y: this.y + 0.001, z: mz, target: t, hit: Math.random() < d.accuracy,
        dmg: d.damage * rnd(0.85, 1.15), knock: d.knock, speed: d.bulletSpeed, scale: H / 48 });
    }
  }

  // 근접 공격에 맞음: 비틀거리고 공격 취소
  onHit(dx, dy, k) {
    this.sLean.impulse(-dx * this.facing * k * 0.03);
    this.sBob.impulse(-k * 0.15);
    if (this.state !== 'dying') {
      this.setState('hit');
      if (k > 120 && this.hp > 0) FX.stars(this.world.particles, this, this.H * 1.15);
    }
  }
  // 총알 같은 가벼운 피격: 움찔만
  onLightHit(dx, dy, k) {
    this.sLean.impulse(-dx * this.facing * 2.5);
  }
  onDie(dx, k) {
    scareAllies(this);
    this.facing = -(Math.sign(dx) || this.facing);   // 맞은 방향 반대로 뒤로 넘어짐
    this.deathV = 1.0 + k / 220;
    this.flash = 3;
    this.target = null;
    if (this.hasHelmet) {
      this.hasHelmet = false;
      const H = this.H;
      FX.helmetProp(this.world.particles, this.x, this.y, 1.0 * H, Math.sign(dx) * (40 + k * 0.3), this.def.colors.helmet, H / 48);
    }
  }

  updateDying(dt) {
    const t = this.stateTime, H = this.H;
    this.vx *= Math.exp(-6 * dt); this.vy *= Math.exp(-6 * dt);
    const x0 = this.x, y0 = this.y;
    this.integrate(dt);
    // 넉백으로 밀려도 발은 몸과 같이 미끄러짐 (다리가 뒤에 남아 늘어지지 않게)
    for (const l of this.gait.limbs) { l.px += this.x - x0; l.x += this.x - x0; l.py += this.y - y0; l.y += this.y - y0; }
    // 간이 래그돌: 무릎이 꺾이고 → 중력처럼 가속하며 뒤로 넘어짐 → 바닥에서 한 번 튐
    if (t > 0.08) {
      this.deathV += (4 + 16 * Math.sin(this.deathA)) * dt;
      this.deathA += this.deathV * dt;
      if (this.deathA >= 1.5) {
        this.deathA = 1.5;
        if (this.deathV > 0.8) {
          if (!this.landed) { this.landed = true; SFX.bodyFall(this.x); FX.dust(this.world.particles, this.x - this.facing * 0.6 * H, this.y, 6, 0.8); }
          this.deathV = -this.deathV * 0.25;
        } else this.deathV = 0;
      }
    }
    if (!this.ghosted && t > 0.5) {
      this.ghosted = true;
      FX.ghost(this.world.particles, this.x - this.facing * 0.55 * H, this.y, 0.25 * H, this.def.colors.helmet, this.variance.scale * 0.85);
    }
    if (t > 2.6) this.alpha = Math.max(0, 1 - (t - 2.6) / 0.8);
    if (t > 3.4) this.remove = true;
    this.gait.update(dt, (l) => this.ideal(l), { enabled: false, liftH: 0 });
    this.computePose(dt);
  }

  // 로컬 좌표(앞 = +x, 위 = -y, 원점 = 발밑)로 자세 계산
  computePose(dt) {
    const H = this.H, f = this.facing, P = this.P, L = this.L;
    const dying = this.state === 'dying';
    const maxS = this.def.speed * this.variance.speed;
    const speed = Math.hypot(this.vx, this.vy);
    const moveK = dying ? 0 : clamp(speed / maxS, 0, 1);
    const aimT = !dying && (this.engaged || this.attacking) ? 1 : 0;
    const aim = (this.aim = clamp(this.sAim.update(dt, aimT), -0.2, 1.2));
    const rec = this.sRecoil.update(dt, 0);
    const lean = this.sLean.update(dt, moveK * 0.16 * (1 - aim * 0.6) + aim * 0.05 + (this.fleeing ? 0.14 : 0)) - Math.max(0, rec) * 0.012;
    const bob = this.sBob.update(dt, 0);
    let lift = 0;
    for (const l of this.gait.limbs) lift = Math.max(lift, l.lift);
    // 엉덩이 높이: 걸을 때 살짝 낮게, 발을 들면 살짝 올라감, 죽을 때 무릎 꺾임
    let hipY = -0.42 * H + 0.015 * H * moveK + bob * 0.03 - lift * 0.12;
    if (dying) hipY += Math.min(1, this.stateTime / 0.15) * 0.07 * H;
    P.hip = { x: 0.01 * H, y: hipY };
    const sl = Math.sin(lean), cl = Math.cos(lean);
    const tl = 0.27 * H;
    P.neck = { x: P.hip.x + sl * tl, y: P.hip.y - cl * tl };
    P.S = { x: P.hip.x + sl * tl * 0.86, y: P.hip.y - cl * tl * 0.86 };
    const hy = this.sHead.update(dt, lean);       // 머리는 몸통 기울기를 살짝 늦게 따라감
    const hd = lean + (hy - lean) * 0.8 + (dying ? 0.4 : 0);
    P.headA = hd;
    P.head = { x: P.neck.x + Math.sin(hd) * 0.12 * H, y: P.neck.y - Math.cos(hd) * 0.12 * H };

    // 소총: 들고 걷기(비스듬히 위) ↔ 조준(수평, 개머리판이 어깨에)
    const S = P.S;
    const k = clamp(aim, 0, 1);
    const r = Math.max(-0.5, rec);
    let ang = lerp(-1.0, -0.03, k) - r * 0.05 + (dying ? 0.6 : 0);
    const R = {
      x: lerp(S.x + 0.06 * H, S.x + 0.13 * H, k) - r * 0.006 * H,
      y: lerp(S.y + 0.15 * H, S.y + 0.005 * H, k) - r * 0.002 * H,
    };
    const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
    P.R = R; P.ru = { x: ux, y: uy };
    P.muzzle = { x: R.x + ux * 0.45 * H, y: R.y + uy * 0.45 * H };
    const hN = { x: R.x + nx * 0.035 * H, y: R.y + ny * 0.035 * H };
    const hF = { x: R.x + ux * 0.19 * H + nx * 0.02 * H, y: R.y + uy * 0.19 * H + ny * 0.02 * H };
    const armN = solve2(S.x, S.y, hN.x, hN.y, L.a1, L.a2, 1, {});
    const SF = { x: S.x - 0.025 * H, y: S.y };
    const armF = solve2(SF.x, SF.y, hF.x, hF.y, L.a1, L.a2, 1, {});
    P.armN = { s: S, e: { x: armN.jx, y: armN.jy }, h: { x: armN.ex, y: armN.ey } };
    P.armF = { s: SF, e: { x: armF.jx, y: armF.jy }, h: { x: armF.ex, y: armF.ey } };

    // 다리: 월드에 고정된 발 → 로컬 → IK (무릎은 앞으로)
    for (const key of ['N', 'F']) {
      const l = this.legs[key];
      const fx = (l.x - this.x) * f, fy = l.y - this.y - l.lift;
      const hip = { x: P.hip.x + (key === 'N' ? 0.005 : -0.005) * H, y: P.hip.y };
      const o = solve2(hip.x, hip.y, fx, fy, L.l1, L.l2, -1, {});
      P['leg' + key] = { h: hip, k: { x: o.jx, y: o.jy }, f: { x: o.ex, y: o.ey } };
    }
  }

  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a);
    this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }

  drawShadow(ctx, a) {
    const { ox, oy } = this.interp(a);
    const H = this.H, lie = this.deathA / 1.5;
    ctx.globalAlpha = 0.16 * this.alpha;
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.ellipse(this.x + ox - this.facing * lie * 0.45 * H, this.y + oy, (0.2 + lie * 0.3) * H, 0.07 * H, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  draw(ctx, a) {
    const { ox, oy } = this.interp(a);
    const P = this.P, H = this.H, c = charColors(this, this.def.colors);
    const W = this.flash > 0;
    const col = (k) => (W ? '#fff' : c[k]);
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy);
    ctx.scale(this.facing, 1);
    if (this.deathA) ctx.rotate(-this.deathA);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';

    const legW = 0.1 * H, armW = 0.075 * H;
    // 먼 쪽 다리·팔 (어둡게)
    limb(ctx, P.legF, legW, col('pantsFar'));
    boot(ctx, P.legF, H, col('boot'));
    limb(ctx, { h: P.armF.s, k: P.armF.e, f: P.armF.h }, armW, col('uniformFar'));
    hand(ctx, P.armF.h, H, col('skinFar'));

    // 가까운 다리 + 몸통 + 머리: 외곽선 먼저, 채우기 나중 (한 실루엣)
    const torsoW = 0.2 * H, headR = 0.105 * H;
    for (const pass of [0, 1]) {
      const ow = pass ? 0 : OW;
      ctx.strokeStyle = pass ? col('pants') : OUT;
      seg(ctx, P.legN.h, P.legN.k, legW + ow); seg(ctx, P.legN.k, P.legN.f, legW + ow);
      ctx.strokeStyle = pass ? col('uniform') : OUT;
      seg(ctx, P.hip, P.neck, torsoW + ow);
      ctx.beginPath(); ctx.arc(P.head.x, P.head.y, headR + ow / 2, 0, Math.PI * 2);
      ctx.fillStyle = pass ? col('skin') : OUT; ctx.fill();
    }
    boot(ctx, P.legN, H, col('boot'));
    // 벨트
    const sl = Math.sin(P.headA), clA = Math.cos(P.headA);
    ctx.strokeStyle = W ? '#fff' : c.belt; ctx.lineWidth = 0.05 * H; ctx.lineCap = 'butt';
    ctx.beginPath();
    const bx = P.hip.x + (P.neck.x - P.hip.x) * 0.12, by = P.hip.y + (P.neck.y - P.hip.y) * 0.12;
    ctx.moveTo(bx - 0.1 * H, by); ctx.lineTo(bx + 0.1 * H, by); ctx.stroke();
    ctx.lineCap = 'round';
    // 눈 (점 하나)
    const ex = P.head.x + clA * 0.05 * H, ey = P.head.y + sl * 0.05 * H + 0.005 * H;
    ctx.fillStyle = OUT;
    if (this.state === 'dying') {
      const r = 0.022 * H;
      ctx.strokeStyle = OUT; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(ex - r, ey - r); ctx.lineTo(ex + r, ey + r); ctx.moveTo(ex + r, ey - r); ctx.lineTo(ex - r, ey + r); ctx.stroke();
    } else { ctx.beginPath(); ctx.arc(ex, ey, 0.022 * H, 0, Math.PI * 2); ctx.fill(); }
    // 헬멧
    if (this.hasHelmet) {
      ctx.save(); ctx.translate(P.head.x, P.head.y); ctx.rotate(P.headA);
      FX.drawHelmet(ctx, 0.005 * H, -0.02 * H, H / 48, col('helmet'));
      ctx.restore();
    }
    // 소총
    drawRifle(ctx, P.R, P.ru, H, W ? '#fff' : c.wood, W ? '#fff' : c.metal);
    // 가까운 팔
    limb(ctx, { h: P.armN.s, k: P.armN.e, f: P.armN.h }, armW, col('uniform'));
    hand(ctx, P.armN.h, H, col('skin'));
    ctx.restore();
  }

  drawDebug(ctx) {
    const H = this.H;
    ctx.fillStyle = '#333'; ctx.font = '10px system-ui';
    ctx.fillText(`${Math.ceil(this.hp)}`, this.x - 8, this.y + 14);
    ctx.strokeStyle = 'rgba(60,120,255,.25)'; ctx.lineWidth = 1;
    const R = this.def.range * H * this.rangeVar;
    ctx.beginPath(); ctx.ellipse(this.x, this.y, R, R / 1.2, 0, 0, Math.PI * 2); ctx.stroke();
    for (const l of this.gait.limbs) { ctx.fillStyle = l.stepping ? '#f44' : '#38f'; ctx.fillRect(l.x - 2, l.y - 2, 4, 4); }
  }
}

// --- 도형 그리기 ---
function seg(ctx, a, b, w) {
  ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
}
// 2관절 팔다리: 외곽선 → 채우기
function limb(ctx, L, w, color) {
  ctx.strokeStyle = OUT;
  ctx.beginPath(); ctx.moveTo(L.h.x, L.h.y); ctx.lineTo(L.k.x, L.k.y); ctx.lineTo(L.f.x, L.f.y);
  ctx.lineWidth = w + OW; ctx.stroke();
  ctx.strokeStyle = color; ctx.lineWidth = w; ctx.stroke();
}
function hand(ctx, p, H, color) {
  ctx.beginPath(); ctx.arc(p.x, p.y, 0.045 * H, 0, Math.PI * 2);
  ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = OW * 0.7; ctx.strokeStyle = OUT; ctx.stroke();
}
// 군화: 발끝이 앞으로 나온 둥근 사각형
function boot(ctx, L, H, color) {
  const x = L.f.x, y = L.f.y;
  ctx.beginPath();
  ctx.roundRect(x - 0.05 * H, y - 0.055 * H, 0.14 * H, 0.07 * H, 0.03 * H);
  ctx.fillStyle = color; ctx.fill(); ctx.lineWidth = OW * 0.8; ctx.strokeStyle = OUT; ctx.stroke();
}
// 소총: 나무 개머리판+몸통 (사다리꼴) + 쇠 총열 (직선). R = 방아쇠 위치, u = 총구 방향
function drawRifle(ctx, R, u, H, wood, metal) {
  ctx.save();
  ctx.translate(R.x, R.y); ctx.rotate(Math.atan2(u.y, u.x));
  const s = H, ow = OW * 0.55;
  ctx.lineJoin = 'round'; ctx.strokeStyle = OUT;
  // 총열 (쇠, 얇은 직선)
  ctx.lineCap = 'butt';
  ctx.lineWidth = 0.03 * s + ow; ctx.beginPath(); ctx.moveTo(0.2 * s, -0.015 * s); ctx.lineTo(0.48 * s, -0.015 * s); ctx.stroke();
  ctx.strokeStyle = metal; ctx.lineWidth = 0.03 * s; ctx.stroke();
  // 나무 개머리판 + 총몸 (한 도형)
  ctx.beginPath();
  ctx.moveTo(-0.15 * s, -0.045 * s);
  ctx.lineTo(0.34 * s, -0.04 * s);
  ctx.lineTo(0.34 * s, 0.02 * s);
  ctx.lineTo(0.05 * s, 0.025 * s);
  ctx.lineTo(-0.15 * s, 0.075 * s);
  ctx.closePath();
  ctx.fillStyle = wood; ctx.fill(); ctx.lineWidth = ow; ctx.strokeStyle = OUT; ctx.stroke();
  ctx.restore();
}
