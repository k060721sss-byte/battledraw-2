import { Unit } from './Unit.js';
import { charColors } from '../ai/Burn.js';
import { View, PoseMix, wrap } from '../anim/View.js';
import { clamp, lerp } from '../anim/Ease.js';
import { isFoe } from '../ai/Steering.js';
import { matchup } from '../core/Matchup.js';
import { canLift, hold, carryTo, gripH } from '../core/Lift.js';
import { drawEagle, STAND, GLIDE } from './eagleArt.js';
import { braceDive, SKY } from '../ai/Sky.js';
import { drawShield } from './Tanker.js';
import { drawFlyingShield } from './Rhino.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';
const SWEEP = [];

// 독수리: 하늘을 돌다가 내리꽂아 가벼운 적을 낚아채고, 적진 위로 끌고 가 떨어뜨림. 무거운 적은 할퀴고 지나감.
//  날다 지치면 적에게서 먼 땅에 내려앉아 쉼 → 이때 근접 유닛이 잡을 수 있음. 나는 동안엔 총알·화살·혼불만 맞음
const rnd = (a, b) => a + Math.random() * (b - a);
const pose = (o) => ({ ...GLIDE, ...o });
const POSE = {
  stand: STAND,
  crouch: { ...STAND, pitch: 34, h: 0.38, open: 0.25, head: 4 },
  glide: GLIDE,
  climb: pose({ pitch: 24, fan: 0.8, head: -6, legX: -0.2, legH: -0.24 }),
  dive: pose({ pitch: -50, open: 0.34, sweep: 10, up1: 12, up2: 0, fan: 0.1, head: -30, legX: -0.1, legH: -0.2 }),
  reach: pose({ pitch: 58, up1: 32, up2: 46, sweep: -6, fan: 1, legX: 0.36, legH: -0.36, grip: 0.1, jaw: 24, head: -12 }),
  carry: pose({ pitch: 18, fan: 0.8, legX: 0.02, legH: -0.5, grip: 1, head: -14 }),
  brake: pose({ pitch: 46, up1: 22, up2: 34, fan: 1, legX: 0.16, legH: -0.44, grip: 0.1, head: -12 }),
  hit: { ...STAND, pitch: 30, h: 0.4, open: 0.4, up1: -10, up2: -20, head: -26, jaw: 20 },
  fall: pose({ pitch: -20, up1: 40, up2: 62, sweep: 16, fan: 0.4, head: -40, legX: -0.1, legH: -0.36, grip: 0.5, jaw: 20 }),
  dead: { ...STAND, pitch: -4, h: 0.2, open: 0.8, up1: -10, up2: -4, sweep: 10, head: -14, fan: 0.4, legX: -0.2, legH: -0.12, grip: 1 },
};
const CLAW = 0.1;    // 날 때 몸 높이(alt)에서 발톱까지 (×H, 아래로)
const HEAVY = { ape: 1, rhino: 1, tanker: 1, dragon: 1 };
const heavy = (o) => HEAVY[o.type] && !(o.type === 'tanker' && !o.shieldOn);   // 방패를 잃은 방패병은 들어 올릴 수 있음

export class Eagle extends Unit {
  constructor(world, x, y) {
    super(world, 'eagle', x, y);
    this.H = this.def.height * this.variance.scale;
    this.view = new View(this.facing);
    this.pose = new PoseMix(STAND);
    this.P = { ...STAND };
    this.alt = this.altPrev = 0; this.hdg = this.facing > 0 ? 0 : Math.PI; this.spd = 0; this.climbV = 0;
    this.flapPh = Math.random() * 6; this.flapK = 0; this.roll = 0;
    this.stamina = this.def.stamina * rnd(0.85, 1.1);
    this.diveCD = rnd(0.1, 0.7);
    this.side = Math.random() < 0.5 ? -1 : 1;
    this.waitT = rnd(0, 0.35);      // 여럿이 한꺼번에 똑같이 뜨지 않게
    this.holding = null; this.ghosted = false; this.landed = false;
    this.computePose(1 / 60);
  }
  get attacking() { return this.state === 'dive' || this.state === 'carry'; }
  get running() { return this.state === 'dive'; }    // 노려진 적이 겁먹음 (ai/Morale.js)
  get flying() { return this.alt > 14; }
  get low() { return !(this.state === 'hit' && this.alt > 14) && (this.alt <= this.def.lowAlt || (this.state === 'dive' && this.near) || (this.state === 'climb' && this.stateTime < 0.2)); }   // 휘두르는 무기가 닿는 높이 (덮치는 순간)
  get airborne() { return this.alt > 14; }           // 근접 유닛이 다른 적을 먼저 노리게 (ai/Steering.js findTarget)

  // 먹잇감: 가까운 원거리·가벼운 적 먼저, 다른 독수리가 노리는 적은 나중, 무거운 적은 맨 나중
  pick() {
    const w = this.world, H = this.H;
    let best = null, bs = Infinity;
    for (const o of w.units) {
      if (o === this || !o.alive || !isFoe(this, o) || o.heldBy || o.lifted > 0) continue;
      let s = Math.hypot(o.x - this.x, (o.y - this.y) * 1.2);
      if (this.flying) {   // 발밑에 붙은 적보다 바로 내리꽂을 수 있는 거리·방향의 적
        const m = this.def.diveMin * H; if (s < m) s = 2.4 * m - s;
        s += Math.abs(wrap(Math.atan2(o.y - this.y, o.x - this.x) - this.hdg)) * 40;
      }
      if (!o.def.ranged) s += heavy(o) ? 320 : o.type === 'viking' ? 60 : o.type === 'eagle' ? 150 : 110;
      if (o.type === 'tanker' && o.shieldOn && o.toward(this.x - o.x, this.y - o.y) < -0.3) s -= 150;   // 등을 보인 방패병
      if (o === this.target) s -= 1.2 * H;
      for (const e of w.ofType('eagle')) if (e !== this && e.alive && e.target === o && !isFoe(this, e) && !heavy(o)) { s += 420; break; }
      if (s < bs) { bs = s; best = o; }
    }
    return best;
  }

  // 몸 앞 방향(hdg)을 want 쪽으로 초당 rate(rad)까지 돌림
  steer(dt, want, rate) {
    const d = wrap(want - this.hdg), st = clamp(d, -rate * dt, rate * dt);
    this.hdg = wrap(this.hdg + st);
    this.turnV = st / dt;
    return d;
  }
  // 전장 가장자리로 나가려 하면 안쪽으로
  edge(want) {
    const b = this.world.bounds, m = 1.1 * this.H, c = Math.cos(want), s = Math.sin(want);
    if ((this.x < b.x0 + m && c < 0) || (this.x > b.x1 - m && c > 0) || (this.y < b.y0 + m && s < 0) || (this.y > b.y1 - m && s > 0))
      return Math.atan2((b.y0 + b.y1) / 2 - this.y, (b.x0 + b.x1) / 2 - this.x);
    return want;
  }
  move(dt, spd, acc) {
    this.spd += clamp(spd - this.spd, -acc * dt, acc * dt);
    this.vx = Math.cos(this.hdg) * this.spd; this.vy = Math.sin(this.hdg) * this.spd;
  }
  toAlt(dt, goal, up, down = up) {
    const v = clamp((goal - this.alt) * 3.2, -down, up);
    this.climbV += (v - this.climbV) * (1 - Math.exp(-9 * dt));
    this.alt = Math.max(0, this.alt + this.climbV * dt);
  }

  update(dt) {
    this.prevX = this.x; this.prevY = this.y; this.altPrev = this.alt;
    if (this.freeze > 0) { this.freeze--; return; }
    if (this.flash > 0) this.flash--;
    this.time += dt; this.stateTime += dt;
    if (this.state === 'dying') { this.updateDying(dt); return; }
    const d = this.def, H = this.H, vs = this.variance.speed;
    this.diveCD -= dt; this.waitT -= dt; this.turnV = 0;
    if (this.state !== 'dive' && this.state !== 'carry') {
      this.retarget -= dt;
      if (this.retarget <= 0 || (this.target && (!this.target.alive || this.target.heldBy))) { this.retarget = 0.35; this.target = this.pick(); }
    }
    const t = this.target && this.target.alive && !this.target.remove ? this.target : null;
    const st = this.state, ts = this.stateTime;
    if (this.alt > 14) this.stamina -= dt;

    if (st === 'idle' || st === 'rest') this.ground(dt, t);
    else if (st === 'takeoff') {
      if (ts < 0.16) { this.vx = this.vy = 0; if (this.fleeA != null) this.steer(dt, this.edge(this.fleeA), 14); }
      else {
        if (!this.up) { this.up = true; this.climbV = 150; FX.dust(this.world.particles, this.x, this.y, 5, 0.8); SFX.wingFlap(this.x); }
        if (this.fleeA != null) this.steer(dt, this.edge(this.fleeA), 6);
        else if (t) this.steer(dt, this.edge(Math.atan2(t.y - this.y, t.x - this.x)), 3);
        this.move(dt, d.speed * 0.8 * vs, 380); this.toAlt(dt, d.cruise, 170);
        if (this.alt > d.cruise * 0.6) { this.fleeA = null; this.setState('fly'); }
      }
    } else if (st === 'fly') this.fly(dt, t, vs);
    else if (st === 'dive') this.dive(dt, t, vs);
    else if (st === 'carry') this.carry(dt, vs);
    else if (st === 'climb') {   // 할퀴거나 놓친 뒤: 그대로 지나가며 솟아오름
      this.steer(dt, this.edge(this.hdg), 2.6);
      this.move(dt, d.speed * vs, 420); this.toAlt(dt, d.cruise, 190);
      if (ts > 0.55) this.setState('fly');
    } else if (st === 'land') this.landing(dt, vs);
    else if (st === 'hit') {
      if (this.alt > 0) {   // 하늘에서 맞고 빙글 떨어짐
        this.fallV = (this.fallV || 0) + 620 * dt; this.alt = Math.max(0, this.alt - this.fallV * dt); this.hdg += (this.spin || 0) * dt; this.view.set(this.hdg);
        if (this.alt === 0) { this.stateTime = 0; this.fallV = 0; SFX.bodyFall(this.x); this.world.camera.shake(1.5); FX.dust(this.world.particles, this.x, this.y, 6, 0.8); }
      } else { this.vx *= Math.exp(-8 * dt); this.vy *= Math.exp(-8 * dt); }
      if (this.alt === 0 && this.stateTime >= Math.max(0.3, this.stunDur || 0)) { this.stunDur = 0; this.hurry = true; this.setState('rest'); }
      if (this.stunDur > 0 && (this.starT = (this.starT || 0) - dt) <= 0) { this.starT = 0.7; FX.stars(this.world.particles, this, H * 1.15); }
    }
    this.integrate(dt);
    if (this.alt > 14) {
      // 하늘에서 독수리끼리 겹치지 않게 서로 비켜 남 (먹이를 덮치는 순간은 예외)
      if (this.state !== 'dive') for (const e of this.world.ofType('eagle')) {
        if (e === this || !e.alive || !(e.alt > 14)) continue;
        const dx = this.x - e.x, dy = (this.y - this.alt * 0.5 - e.y + e.alt * 0.5) * 1.3, l = Math.hypot(dx, dy), r = 1.7 * H;
        if (l >= r) continue;
        const p = (1 - l / r) * 150 * dt, k = l > 1 ? 1 / l : 0;
        this.x += k ? dx * k * p : (this.id > e.id ? p : -p); this.y += dy * k * p * 0.8;
      }
      // 전장 끝에 닿으면 미끄러지지 않고 돌아섬
      const e = this.edge(this.hdg); if (e !== this.hdg && this.state !== 'dive') this.steer(dt, e, 3.4);
    }
    const o = this.holding;
    if (o) {
      const c = Math.cos(this.hdg), s = Math.sin(this.hdg);
      o.vx = this.vx; o.vy = this.vy;
      carryTo(o, this.x + c * 0.03 * H, this.y + s * 0.03 * H - 0.4, this.alt - CLAW * H);
    }
    if (Math.abs(this.vx) > 12) this.facing = Math.sign(this.vx);
    this.look(dt, t);
    this.computePose(dt);
  }

  look(dt, t) {
    const v = this.view;
    if (this.state === 'hit' && this.alt > 0) return;
    if (this.alt > 2 || this.spd > 20) v.look(dt, this.vx, this.vy, 9);
    else if (t && this.state !== 'hit') { v.look(dt, t.x - this.x, t.y - this.y, 6); if (Math.abs(t.x - this.x) > 6) this.facing = Math.sign(t.x - this.x); }
    else v.to(dt, v.t, 8);
  }

  // 땅: 적이 있으면 날아오름. 지쳐서 앉았으면 숨을 돌린 뒤에
  ground(dt, t) {
    const d = this.def, ts = this.stateTime;
    this.spd = 0; this.vx *= Math.exp(-10 * dt); this.vy *= Math.exp(-10 * dt); this.alt = 0; this.climbV = 0;
    this.fleeA = null;
    if (this.state === 'rest') {
      this.stamina = Math.min(d.stamina, this.stamina + d.stamina / d.rest * dt);
      if (ts < d.restMin && !this.hurry) return;   // 맞고 떨어졌을 땐 적이 옆에 있으면 허둥지둥 바로 날아오름
      if (this.stamina < d.stamina) {   // 다 쉬기 전엔 적이 코앞까지 왔을 때만 달아남
        let near = null, nd = d.alarm * this.H;
        this.world.grid.query(this.x, this.y, nd, (o) => {
          if (o === this || !o.alive || !isFoe(this, o) || (o.alt || 0) > 14) return;
          const l = Math.hypot(o.x - this.x, o.y - this.y); if (l < nd) { nd = l; near = o; }
        });
        if (!near) return;
        this.fleeA = Math.atan2(this.y - near.y, this.x - near.x);   // 덤벼드는 적의 반대쪽으로 날아오름
      }
    } else this.stamina = Math.min(d.stamina * 1.1, this.stamina + d.stamina * dt);
    if (t && this.waitT <= 0) { this.up = false; this.hurry = false; this.stamina = Math.max(this.stamina, d.stamina * 0.55);   /* 쫓겨서 떠도 한두 번은 덮칠 만큼 (떴다 앉았다만 되풀이하지 않게) */ this.hdg = this.view.a; this.setState('takeoff'); }
  }

  fly(dt, t, vs) {
    const d = this.def, H = this.H;
    if (!t || this.stamina <= 0) { this.startLanding(); this.landing(dt, vs); return; }
    const high = this.isHigh(t), dx = t.x - this.x, dy = t.y - this.y, l = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
    // 너무 가깝거나 아직 준비가 안 됐으면 비스듬히 스쳐 지나가 거리를 벌린 뒤 되돌아옴 → 하늘에서 크게 도는 모양
    //  뒤쫓아 오는 적 때문에 거리가 안 벌어져도 0.8초 뒤엔 돌아섬 (전장 끝까지 달아나지 않게)
    this.awayT = (this.awayT || 0) - dt;
    if (this.away) { if (l > d.diveMin * 1.5 * H || this.awayT < 0) { this.away = false; this.awayT = 1.4; } }
    else if (l < d.diveMin * 0.8 * H && this.awayT < 0) { this.away = true; this.awayT = 0.8; }
    const want = this.away ? this.hdg : this.diveCD > 0 && l < d.diveMax * H ? a + this.side * 1.15 : a;
    const df = Math.abs(wrap(a - this.hdg));
    this.steer(dt, this.edge(want), d.turn);
    this.move(dt, d.speed * vs, 260);
    this.toAlt(dt, high ? clamp(t.alt + 20, d.cruise, d.cruise + 45) : d.cruise, 120)   /* 하늘의 적보다 살짝 위로, 끝없이 올라가지는 않게 */;
    if (this.diveCD <= 0 && this.alt > d.cruise * 0.75 && l > d.diveMin * 0.55 * H && l < d.diveMax * H && df < 0.45) {
      this.warned = false;
      this.diveA = this.alt; this.diveL = l; this.setState('dive'); SFX.eagleDive(this.x);
    }
  }
  isHigh(o) { return (o.alt || 0) > 14; }
  clawAlt(o) { return (o.alt || 0) + (this.isHigh(o) ? (o.type === 'dragon' ? 0.7 : 0.45) : heavy(o) ? 0.95 : 0.8) * (o.H || o.def.height) + CLAW * this.H; }

  dive(dt, t, vs) {
    const d = this.def, H = this.H, ts = this.stateTime;
    if (!t || t.heldBy || t.lifted > 0) { this.setState('climb'); this.diveCD = 0.2; return; }
    const dx0 = t.x - this.x, dy0 = t.y - this.y, l0 = Math.hypot(dx0, dy0), lead = Math.min(0.6, l0 / Math.max(this.spd, 200));
    const dx = dx0 + (t.vx + t.kx) * lead * 0.8, dy = dy0 + (t.vy + t.ky) * lead * 0.8, l = Math.hypot(dx, dy);
    const df = Math.abs(this.steer(dt, Math.atan2(dy, dx), l0 < 1.2 * H ? 1.2 : d.diveTurn));
    const near = l0 < 1.9 * H;
    this.move(dt, (near ? 0.8 : 1) * d.diveSpeed * vs, near ? 700 : 620);
    // 남은 거리만큼 낮아짐: 높이를 지키다가 마지막에 내리꽂듯
    const goal = this.canGrab(t) ? gripH(t) + CLAW * H : t.type === 'eagle' ? Math.min(this.clawAlt(t), this.def.cruise + 38) : this.clawAlt(t);   /* 독수리끼리는 서로 위를 잡으려다 화면 밖까지 올라가지 않게 */
    const k = clamp((l0 - 0.5 * H) / Math.max(1, this.diveL - 0.5 * H), 0, 1), want = goal + (this.diveA - goal) * k * (1.7 - 0.7 * k), a0 = this.alt;
    this.alt += clamp(want - this.alt, -460 * dt, 260 * dt); this.climbV = (this.alt - a0) / dt;
    this.near = near;
    braceDive(this, t, Math.max(0, l0 - t.radius - 0.42 * H) / Math.max(this.spd, 200));
    if (this.state !== 'dive') return;
    if (l0 < t.radius + 0.42 * H && Math.abs(this.alt - goal) < 0.6 * H) this.strike(t);
    else if (ts > 0.25 && l0 < 2 * H && df > 1.5 || ts > 2.2) { this.setState('climb'); this.diveCD = rnd(0.4, 0.8); }   // 놓침
  }
  canGrab(o) { return canLift(o) && !this.holding; }

  strike(t) {
    const d = this.def, H = this.H, w = this.world, c = Math.cos(this.hdg), s = Math.sin(this.hdg), high = this.isHigh(t);
    const grab = this.canGrab(t);
    const guard = t.type === 'tanker' && t.shieldOn;
    const back = !grab && t.view && Math.abs(wrap(t.view.a - this.hdg)) < 1.1 ? 1.5 : 1;   // 등 뒤에서 덮치면 더 깊게 할큄
    const dmg = back * (grab ? d.grab : d.damage) * matchup('eagle', t.type) * rnd(0.9, 1.1);
    t.takeHit(dmg, c, s, grab ? 0 : d.knock, high, c, s);
    FX.impact(w.particles, t.x, t.y + 0.002, (t.alt || 0) + 0.7 * (t.H || t.def.height), H / 48);
    SFX.eagleGrab(this.x, grab);
    if (t.type === 'chicken') {   // 닭 떼: 하나를 움켜쥐면서 옆에 있던 놈들도 날개와 발톱으로 쓸어 버림
      let n = 0;
      for (const o of w.near(t.x, t.y, 46, SWEEP)) {
        if (o === t || !o.alive || o.airborne || o.type !== 'chicken' || !isFoe(this, o) || n >= 3) continue;
        const dx = o.x - t.x, dy = o.y - t.y, l = Math.hypot(dx, dy) || 1; n++;
        o.takeHit(d.damage * 0.7, (dx / l + c) / 2, (dy / l + s) / 2, 160, false, c, s);
      }
    }
    if (guard && t.alive && t.blocked && t.shieldOn && Math.random() < SKY.snatch) {   // 막은 방패를 그대로 낚아채 감
      this.loot = t.giveShield(); this.freeze = 3; this.climbV = 90; this.spd *= 0.6; this.setState('carry');
    } else if (guard && t.alive && t.blocked && t.shieldOn && Math.random() < SKY.tankerShove) {   // 방패로 쳐 냄
      t.shove(); this.tossUp = true; this.takeHit(t.def.damage, -c, -s, t.def.knock, false, -c, -s);
    } else if (grab && t.alive && canLift(t)) {
      hold(this, t); this.holding = t; this.freeze = 2;
      this.x = lerp(this.x, t.x, 0.7); this.y = lerp(this.y, t.y, 0.7);
      this.dropAt = this.pickDrop(t); this.climbV = 60; this.spd *= 0.45;
      FX.dust(w.particles, t.x, t.y, 5, 0.8);
      this.setState('carry');
    } else {
      this.freeze = 2; if (t.freeze !== undefined) t.freeze = Math.max(t.freeze, 2);
      this.diveCD = d.cooldown * this.variance.cooldown; this.side = -this.side;
      this.setState('climb');
    }
  }
  // 떨어뜨릴 곳: 앞쪽의 다른 적 가운데 뭉쳐 있는 곳
  pickDrop(v) {
    const w = this.world, H = this.H; let best = null, bs = -Infinity;
    for (const o of w.units) {
      if (o === this || o === v || !o.alive || o.heldBy || !isFoe(this, o) || (o.alt || 0) > 14) continue;
      const dx = o.x - this.x, dy = o.y - this.y, l = Math.hypot(dx, dy);
      if (l > 9 * H) continue;
      let n = 0; w.grid.query(o.x, o.y, 1.1 * H, (q) => { if (q !== o && q !== v && q.alive && isFoe(this, q)) n++; });
      const s = Math.min(n, 4) * 45 - Math.abs(l - 3.6 * H) * 0.5 - Math.abs(wrap(Math.atan2(dy, dx) - this.hdg)) * 50;
      if (s > bs) { bs = s; best = o; }
    }
    return best;
  }
  carry(dt, vs) {
    const d = this.def, ts = this.stateTime, o = this.holding;
    if (this.loot) {   // 낚아챈 방패: 조금 들고 올라가 던져 버림
      this.steer(dt, this.edge(this.hdg), 2); this.move(dt, d.speed * vs, 420); this.toAlt(dt, d.cruise + 20, 150);
      if (ts > 0.7) { this.dropLoot(); this.drop(); }
      return;
    }
    if (!o || !o.alive || o.remove || o.heldBy !== this) { this.holding = null; this.diveCD = 0.5; this.setState('climb'); return; }
    const g = this.dropAt && this.dropAt.alive ? this.dropAt : null;
    let l = 0, miss = 0;
    if (g) {   // 지금 놓으면 떨어질 자리가 노린 적에 맞도록 (떨어지는 동안 앞으로 밀려가는 만큼 미리)
      const tf = Math.sqrt(2 * Math.max(20, o.lifted) / 950), dx = g.x + g.vx * tf - this.x, dy = g.y + g.vy * tf - this.y;
      l = Math.hypot(dx, dy); miss = Math.hypot(dx - this.vx * 0.55 * tf, dy - this.vy * 0.55 * tf);
      if (l > 0.35 * this.H) this.steer(dt, Math.atan2(dy, dx), 4);
    } else this.steer(dt, this.edge(this.hdg), 2.4);
    const heavy = (o.def.mass ?? 1) > 1.2 ? 0.8 : 1;
    this.move(dt, d.carrySpeed * heavy * vs * (g ? clamp(l / 90, 0.2, 1) : 1), 420);
    this.toAlt(dt, d.dropAlt + 20, d.lift * heavy);
    this.topT = this.alt > d.dropAlt - 6 ? (this.topT || 0) + dt : 0;
    if (this.topT > 0 && (!g || miss < 22 || this.topT > 0.45) || ts > d.carryMax) this.drop();
  }
  dropLoot() {
    const L = this.loot; if (!L) return; this.loot = null;
    this.world.particles.spawn({ kind: 'custom', drawFn: drawFlyingShield, x: this.x, y: this.y + 0.01, z: Math.max(0, this.alt - 0.5 * L.H), vx: this.vx * 0.5, vy: this.vy * 0.5, vz: 20, gravity: 900, bounce: 0.3,
      rot: 0, rotVel: rnd(5, 9) * (this.vx < 0 ? -1 : 1), maxLife: 1e9, H: L.H, colors: L.colors, layer: 'ground' });
  }
  drop() {
    this.holding = null;   // core/Lift.js가 놓인 걸 보고 떨어뜨림
    this.diveCD = this.def.cooldown * this.variance.cooldown; this.side = -this.side; this.target = null; this.retarget = 0;
    this.climbV = 70; SFX.wingFlap(this.x);
    this.setState('climb');
  }

  // 내려앉을 곳: 적에게서 멀고 너무 돌아가지 않는 자리
  startLanding() {
    const w = this.world, b = w.bounds, H = this.H, m = 0.8 * H;
    let best = null, bs = -Infinity;
    for (let i = 0; i < 12; i++) {
      const a = this.hdg + (i / 12) * Math.PI * 2, r = (i % 3 + 2) * 2.2 * H;
      const x = clamp(this.x + Math.cos(a) * r, b.x0 + m, b.x1 - m), y = clamp(this.y + Math.sin(a) * r, b.y0 + m, b.y1 - m);
      let nd = 600;
      for (const o of w.units) if (o !== this && o.alive && isFoe(this, o) && (!((o.alt || 0) > 14) || o.type === 'dragon')) nd = Math.min(nd, Math.hypot(o.x - x, o.y - y));
      const s = nd - Math.hypot(x - this.x, y - this.y) * 0.25 - Math.abs(wrap(Math.atan2(y - this.y, x - this.x) - this.hdg)) * 12;
      if (s > bs) { bs = s; best = { x, y }; }
    }
    this.spot = best; this.setState('land');
  }
  landing(dt, vs) {
    const d = this.def, H = this.H, p = this.spot, dx = p.x - this.x, dy = p.y - this.y, l = Math.hypot(dx, dy);
    const down = l < 0.35 * H || this.stateTime > 4;   // 자리에 못 닿아도 4초 뒤엔 그 자리에 내려앉음
    if (!down) {
      this.steer(dt, Math.atan2(dy, dx), l < 2 * H ? 7 : 3.4);
      this.move(dt, d.speed * vs * clamp(l / (2.2 * H), 0.3, 1), 620);
    } else this.move(dt, 0, 600);
    this.toAlt(dt, down ? -20 : clamp((l - 0.5 * H) * 0.7, 14, d.cruise), 60, down || l < 0.6 * H ? 90 : 130);
    if (this.alt < 1.5 && this.stateTime > 0.2) {
      this.alt = 0; this.climbV = 0; this.spd = 0; this.vx = this.vy = 0;
      FX.dust(this.world.particles, this.x, this.y, 4, 0.6);
      this.setState(this.stamina > 0.8 * d.stamina ? 'idle' : 'rest');
    }
  }

  // 나는 동안: 높이 있을 땐 총알·화살·혼불만, 그마저 일부는 비켜 감. 낮게 덮칠 때는 휘두르는 무기에도 맞음
  takeHit(dmg, dirx, diry, force, light = false) {
    if (!this.alive) return;
    if (this.alt > 14) {
      if (light ? Math.random() < this.def.evade : !this.low && !this.reached) return;
      force *= light ? 0.25 : 0.6;
    }
    FX.feathers(this.world.particles, this.x, this.y, this.alt + 0.5 * this.H, light ? 2 : 5, this.def.colors.quill, this.def.colors.wing);
    super.takeHit(dmg, dirx, diry, force, light);
  }
  onHit(dx, dy, k) {
    if (this.state === 'dying') return;
    if (this.alt > 14) {
      if (k > 90) {   // 제대로 맞으면 땅으로 떨어져 잠깐 정신을 못 차림
        this.dropLoot(); this.holding = null; this.diveCD = 0.8; this.stunDur = 0.7; this.fallV = this.tossUp ? -150 : 130; this.tossUp = false;   /* 뿔·방패는 위로 튕기고, 도끼·주먹은 아래로 내리꽂힘 */ this.spin = (Math.sign(dx) || 1) * 5; this.vx *= 0.2; this.vy *= 0.2; this.spd = 0; this.climbV = 0;
        this.setState('hit');
      } else if (this.state !== 'climb') { this.dropLoot(); this.holding = null; this.diveCD = 0.6; this.setState('climb'); }   // 덮치다 살짝 맞으면 놓치고 솟구침
    }
    else this.setState('hit');
  }
  stun(sec) { if (this.alt < 14) super.stun(sec); }
  onDie(dx) {
    this.dropLoot(); this.holding = null; this.target = null; this.flash = 3; this.fallV = -Math.max(0, this.climbV * 0.4); this.spin = (Math.sign(dx) || 1) * rnd(3, 5);
    if (this.alt < 14) this.landed = true;
    FX.feathers(this.world.particles, this.x, this.y, this.alt + 0.5 * this.H, 10, this.def.colors.quill, this.def.colors.head);
  }
  updateDying(dt) {
    const t = this.stateTime, H = this.H;
    if (this.alt > 0) {
      this.fallV += 700 * dt; this.alt = Math.max(0, this.alt - this.fallV * dt); this.hdg += this.spin * dt;
      this.view.set(this.hdg);
      if (this.alt === 0) { this.landed = true; this.landT = t; SFX.bodyFall(this.x); this.world.camera.shake(1.5); FX.dust(this.world.particles, this.x, this.y, 7, 0.9); FX.feathers(this.world.particles, this.x, this.y, 0.3 * H, 6, this.def.colors.quill, this.def.colors.wing); }
    } else {
      if (this.landT === undefined) { this.landT = t; SFX.bodyFall(this.x); }
      this.vx *= Math.exp(-7 * dt); this.vy *= Math.exp(-7 * dt);
    }
    this.integrate(dt);
    const g = this.landT === undefined ? 0 : t - this.landT;
    if (!this.ghosted && g > 0.4) { this.ghosted = true; FX.ghost(this.world.particles, this.x, this.y, 0.4 * H, this.def.colors.head, this.variance.scale * 0.8); }
    if (g > 2.2) this.alpha = Math.max(0, 1 - (g - 2.2) / 0.8);
    if (g > 3) this.remove = true;
    this.computePose(dt);
  }
  // 배치 중: 앉아서 두리번거림
  idleTick(dt) { this.time += dt; this.view.side(dt, this.facing, 9); this.computePose(dt); }

  computePose(dt) {
    const st = this.state, ts = this.stateTime, H = this.H;
    let q = POSE.glide, rate = 8, amp = 0, hz = 2.2;
    if (st === 'dying') { q = this.alt > 0 ? POSE.fall : POSE.dead; rate = 14; }
    else if (st === 'hit') { q = this.alt > 0 ? POSE.fall : POSE.hit; rate = 16; }
    else if (st === 'idle' || st === 'rest') { q = POSE.stand; rate = 9; }
    else if (st === 'takeoff') { if (ts < 0.16) { q = POSE.crouch; rate = 20; } else { q = POSE.climb; amp = 1; hz = 4; rate = 14; } }
    else if (st === 'dive') { q = this.near ? POSE.reach : POSE.dive; rate = this.near ? 22 : 11; }
    else if (st === 'carry') { q = POSE.carry; amp = 1.05; hz = 3.7; rate = 14; }
    else if (st === 'climb') { q = POSE.climb; amp = 0.95; hz = 3.2; rate = 9; }
    else if (st === 'land') { const lo = this.alt < 1.6 * H; q = lo ? POSE.brake : POSE.glide; amp = lo ? 0.75 : 0.2; hz = lo ? 3.6 : 2; }
    else if (st === 'fly') amp = this.climbV > 25 ? 0.9 : Math.sin(this.time * 1.7) > -0.1 ? 0.75 : 0.08;   // 몇 번 치고 미끄러지듯 활공
    const v = this.pose.to(dt, q, rate);
    this.flapK += (amp - this.flapK) * (1 - Math.exp(-7 * dt));
    this.flapPh += hz * Math.PI * 2 * dt;
    const s = Math.sin(this.flapPh), s2 = Math.sin(this.flapPh - 0.85), k = this.flapK, P = this.P;
    for (const i in v) P[i] = v[i];
    P.up1 = v.up1 + k * (6 + 36 * s); P.up2 = v.up2 + k * (4 + 52 * s2);
    P.sweep = v.sweep + k * 9 * Math.max(0, Math.cos(this.flapPh));      // 들어 올릴 땐 날개 끝을 살짝 접음
    P.h = v.h - k * 0.05 * s;
    this.roll += (clamp(-(this.turnV || 0) * 13, -34, 34) - this.roll) * (1 - Math.exp(-6 * dt));
    P.roll = v.open > 0.5 ? this.roll : 0;
    // 보는 사람 쪽으로 날 때 날개가 옆날만 보여 막대처럼 가늘어지는 기울기(약 29도)를 피함
    const nv = this.view.n; if (nv > 0 && v.open > 0.6 && v.pitch > 2) P.pitch = lerp(v.pitch, v.pitch > 38 ? Math.max(v.pitch, 64) : 2, Math.min(1, nv * 1.2));
    if ((st === 'dying' || st === 'hit') && this.alt > 0) P.roll = Math.sin(this.time * 9) * 40;
    if (st === 'idle' || st === 'rest') {   // 쉴 때: 숨쉬기 + 가끔 고개 까딱
      P.h += Math.sin(this.time * (st === 'rest' ? 7 : 2.4)) * (st === 'rest' ? 0.012 : 0.005);
      P.head += Math.sin(this.time * 0.9) > 0.55 ? 14 : Math.sin(this.time * 1.3) < -0.7 ? -10 : 0;
      if (st === 'rest') P.jaw = 12 + 6 * Math.sin(this.time * 7);        // 헐떡임
    }
  }

  interp(a) {
    this.drawX = lerp(this.prevX, this.x, a); this.drawY = lerp(this.prevY, this.y, a);
    return { ox: this.drawX - this.x, oy: this.drawY - this.y };
  }
  drawAlt(a) { return lerp(this.altPrev, this.alt, a); }
  drawShadow(ctx, a) {
    const { ox, oy } = this.interp(a), H = this.H, k = 1 / (1 + this.alt / (4 * H)), open = this.pose.v.open;
    ctx.globalAlpha = 0.17 * k * this.alpha; ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.ellipse(this.x + ox, this.y + oy, (0.46 + 0.38 * open) * H * (0.6 + 0.4 * k), (0.1 + 0.08 * open) * H, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;
  }
  draw(ctx, a) {
    const { ox, oy } = this.interp(a);
    ctx.save();
    ctx.globalAlpha = this.alpha;
    ctx.translate(this.x + ox, this.y + oy - (ctx.ghost ? 0 : this.drawAlt(a)));   // 악령은 fx/wraith.js가 높이를 옮겨 줌
    if (this.loot) { const k = this.loot.H, f = this.view.c < 0 ? -1 : 1; ctx.save(); ctx.translate(0.05 * this.H * f, 0.02 * this.H + 0.36 * k); drawShield(ctx, 0, 0, clamp(-this.vx * 0.0016, -0.4, 0.4) + Math.sin(this.time * 9) * 0.06, k, false, this.loot.colors); ctx.restore(); }
    drawEagle(ctx, this.P, this.view, this.H, charColors(this, this.def.colors), this.flash > 0, this.state === 'dying' ? 'dead' : this.state === 'hit' && this.stunDur > 0 ? 'dizzy' : '', this.time);
    ctx.restore();
  }
  drawDebug(ctx) {
    ctx.fillStyle = '#333'; ctx.font = '10px system-ui';
    ctx.fillText(`${Math.ceil(this.hp)} ${this.state} 체력${this.stamina.toFixed(1)} 높이${this.alt | 0}`, this.x - 20, this.y + 14);
  }
}
