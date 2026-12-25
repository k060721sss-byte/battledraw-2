// 전투 규칙. 수치는 2D판 defs.js를 미터 단위로 옮긴 것 (솔져 60px = 1.8m). 속도는 3D에서 시원해 보이게 조금 올림.
import * as P from './pose.js';
import { start, stepRag } from './ragdoll.js';
const { NJ, clamp, lerp, APE_T, WA } = P;
const rnd = (a, b) => a + Math.random() * (b - a), hyp = Math.hypot;

export const D = {
  ape: { hp: 230, walk: 3.2, run: 7.6, acc: 9, r: 0.95, mass: 3, runDist: 6 },
  man: { hp: 60, walk: 1.9, run: 4.1, acc: 11, r: 0.36, mass: 1, range: 17, dmg: 7, acc_: 0.8, windup: 0.35, recover: 0.53, cool: 0.7, bullet: 48 },
};
const CELL = 2.5;
let nid = 1;

export class Sim {
  constructor(fx) { this.fx = fx; this.B = 74; this.clear(); }
  clear() { this.units = []; this.bullets = []; this.t = 0; this.on = false; this.winner = null; this.kills = 0; this.grid = []; this.used = []; this.n = { ape: 0, man: 0 }; }
  add(kind, x, z, yaw) {
    const d = D[kind], u = {
      id: nid++, kind, d, x, z, yaw, vx: 0, vz: 0, sx: 0, sz: 0, kx: 0, kz: 0, hp: d.hp, max: d.hp, alive: true, scale: rnd(0.93, 1.08) * (kind === 'ape' ? 1.06 : 1),
      J: new Float32Array(NJ * 3), ph: Math.random(), mv: 0, gal: 0, time: rnd(0, 9), lean: 0, leanV: 0, bob: 0, bobV: 0, look: 0, flash: 0, shade: rnd(0.93, 1.07),
      act: null, actT: 0, hand: 1, cool: rnd(0, 0.8), scan: rnd(0, 0.3), target: null, rag: false, getup: 0, aim: 0, pan: 0, recoil: 0, pump: 0, fear: 0, limit: Math.random() < 0.1 ? 1e9 : rnd(45, 85), flee: false,
      running: false, sp: rnd(0.92, 1.1), intro: kind === 'ape' && Math.random() < 0.35 ? rnd(0, 0.4) : -1, hpT: 0, hat: true, dead: 0, load: 0, rangeK: rnd(0.88, 1.08), trT: 0,
    };
    this.units.push(u); this.n[kind]++;
    P.animate(u, u.J); return u;
  }
  near(x, z, r, f) {
    const a = Math.floor((x - r) / CELL), b = Math.floor((x + r) / CELL), c = Math.floor((z - r) / CELL), d = Math.floor((z + r) / CELL);
    for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const l = this.grid[(i & 127) * 128 + (j & 127)]; if (l) for (let k = 0; k < l.length; k++) f(l[k]); }
  }
  rebuild() {   // 칸마다 유닛 목록 (128×128칸, 칸 하나 2.5m)
    for (const l of this.used) l.length = 0; this.used.length = 0;
    for (const u of this.units) if (u.alive && !u.rag) { const k = (Math.floor(u.x / CELL) & 127) * 128 + (Math.floor(u.z / CELL) & 127), l = (this.grid[k] ||= []); if (!l.length) this.used.push(l); l.push(u); }
  }
  // 가장 가까운 적. 고릴라는 이미 다른 고릴라가 노리는 상대를 덜 고름
  find(u) {
    let best = null, bd = 1e9;
    for (const o of this.units) if (o.alive && o.kind !== u.kind && !o.held) {
      let d = hyp(o.x - u.x, o.z - u.z); if (u.kind === 'ape') d += o.load * 2.5 + (o.rag ? 5 : 0);
      if (d < bd) { bd = d; best = o; }
    }
    if (u.target) u.target.load--; if (best) best.load++;
    u.target = best;
  }

  step(dt) {
    this.t += dt; this.tick = (this.tick | 0) + 1; this.rebuild();
    for (const u of this.units) this.unit(u, dt);
    this.shots(dt);
    if (this.on && !this.winner) {
      if (!this.n.ape || !this.n.man) { this.winner = this.n.ape ? 'ape' : this.n.man ? 'man' : 'none'; for (const u of this.units) if (u.kind === 'ape' && u.alive && !u.rag) this.act(u, 'roar'); }
    }
    if (this.dirty) { this.units = this.units.filter((u) => !u.gone); this.dirty = false; }
  }
  unit(u, dt) {
    if (u.asleep) { u.dead += dt; return; }
    u.time += dt; u.flash = Math.max(0, u.flash - dt * 9); u.hpT -= dt; u.trT -= dt;
    if (u.rag) return this.rag(u, dt);
    // 몸 스프링 (맞거나 디딜 때 출렁)
    u.leanV += (-u.lean * 160 - u.leanV * 14) * dt; u.lean += u.leanV * dt; u.bobV += (-u.bob * 260 - u.bobV * 18) * dt; u.bob += u.bobV * dt;
    if (u.getup > 0) u.getup -= dt * 1.7;
    u.wx = 0; u.wz = 0; u.wy = null;
    if (this.on) {
      u.cool -= dt; u.scan -= dt;
      if (u.scan <= 0 || (u.target && !u.target.alive)) { u.scan = u.kind === 'ape' ? 0.3 : 0.5; this.find(u); }
      if (u.getup <= 0.3) u.kind === 'ape' ? this.ape(u, dt) : this.man(u, dt);
    }
    // 서로 겹치지 않게
    let sx = u.sx, sz = u.sz;
    if (((this.tick + u.id) & 1) === 0 || !this.on) { sx = sz = 0; this.near(u.x, u.z, u.d.r + 0.95, (o) => {
      if (o === u) return; const dx = u.x - o.x, dz = u.z - o.z, r = u.d.r + o.d.r, d2 = dx * dx + dz * dz;
      if (d2 < r * r) { const d = Math.sqrt(d2) || 0.01, k = ((r - d) / r) * (o.d.mass / u.d.mass); sx += (dx / d) * k; sz += (dz / d) * k; }
    }); u.sx = sx; u.sz = sz; }   // 비용이 커서 한 칸씩 번갈아 계산
    u.wx += sx * 6; u.wz += sz * 6;
    const ex = u.wx - u.vx, ez = u.wz - u.vz, l = hyp(ex, ez), a = u.d.acc * (u.act ? 1.4 : 1) * dt;
    if (l <= a) { u.vx = u.wx; u.vz = u.wz; } else { u.vx += (ex / l) * a; u.vz += (ez / l) * a; }
    const f = Math.exp(-6 * dt); u.kx *= f; u.kz *= f;
    u.x = clamp(u.x + (u.vx + u.kx) * dt, -this.B, this.B); u.z = clamp(u.z + (u.vz + u.kz) * dt, -this.B, this.B);
    const sp = hyp(u.vx, u.vz);
    // 도는 방향
    let want = u.wy ?? (sp > 0.4 ? Math.atan2(u.vx, u.vz) : u.yaw), dy = want - u.yaw; dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2;
    u.yaw += clamp(dy, -1, 1) * Math.min(1, dt * (u.kind === 'ape' ? 7 : 10));
    // 걸음: 간 거리만큼만 진행 → 발이 안 미끄러짐
    const ape = u.kind === 'ape', gal = ape ? (u.running && sp > 3.6 && !u.act ? 1 : 0) : clamp((sp - 2.2) / 1.2, 0, 1);
    u.gal += clamp(gal - u.gal, -dt * 5, dt * 5); u.mv += (clamp(sp / (u.d.walk * 0.6), 0, 1) - u.mv) * Math.min(1, dt * 10);
    const p0 = u.ph; u.ph += (sp * dt) / ((ape ? lerp(1.9, 4, u.gal) : lerp(1.35, 2.5, u.gal)) * u.scale);
    if (ape && u.gal > 0.7 && Math.floor(u.ph) !== Math.floor(p0)) { u.bobV -= 0.9; this.fx.step(u); }
    u.act && this.acting(u, dt);
    if (u.getup > 0) {   // 래그돌 → 일어나는 자세로 섞기
      (this.tmp ||= new Float32Array(NJ * 3)).set(u.JP); u.ex = P.animate(u, u.J); const k = P.smooth(1 - u.getup);
      for (let i = 0; i < NJ * 3; i++) u.J[i] = lerp(this.tmp[i], u.J[i], k);
    }
  }

  // --- 고릴라 ---
  act(u, k) { u.act = k; u.actT = 0; u.did = false; u.hand = Math.random() < 0.5 ? 1 : -1; }
  ape(u, dt) {
    const t = u.target; if (!t) { u.running = false; return; }
    if (u.intro >= 0) { u.intro -= dt; if (u.intro < 0) { this.act(u, 'roar'); this.fx.roar(u); } return; }
    let dx = t.x - u.x, dz = t.z - u.z; const d = hyp(dx, dz) || 0.01; dx /= d; dz /= d;
    if (u.act) {
      if (u.act !== 'roar') { u.wy = Math.atan2(dx, dz); const a = APE_T[u.act]; if (u.actT < a[0] && d > 1.7) { const s = Math.min(u.d.run, 3 + hyp(t.vx, t.vz) * 1.3); u.wx = dx * s; u.wz = dz * s; } }
      return;
    }
    if (d > u.d.runDist || t.flee) u.running = true;
    const v = hyp(u.vx, u.vz), reach = 2.1 * u.scale + v * 0.16;
    if (d < reach && u.cool <= 0 && !t.rag) {
      let c = 0; this.near(u.x + dx * 1.7, u.z + dz * 1.7, 1.8, (o) => { if (o.kind === 'man' && hyp(o.x - u.x - dx * 1.7, o.z - u.z - dz * 1.7) < 1.8) c++; });
      const q = Math.random();
      this.act(u, c > 2 ? (q < 0.5 ? 'slam' : 'swipe') : q < 0.34 ? 'grab' : q < 0.7 ? 'swipe' : 'slam'); u.wy = Math.atan2(dx, dz); u.running = false; return;
    }
    const s = (u.running ? u.d.run : u.d.walk) * u.sp;
    if (d > 1.4) { u.wx = dx * s; u.wz = dz * s; } else u.wy = Math.atan2(dx, dz);
    // 질주 중 부딪힌 솔져는 볼링핀처럼
    if (u.gal > 0.6 && v > 5) this.near(u.x + dx * 0.7, u.z + dz * 0.7, 1.3, (o) => {
      if (o.kind === 'man' && !o.rag && o.trT <= 0 && hyp(o.x - u.x - dx * 0.7, o.z - u.z - dz * 0.7) < 1.15) {
        o.trT = 1; const sd = Math.sign((o.x - u.x) * dz - (o.z - u.z) * dx) || 1;
        this.hurt(o, 26, u.vx * 0.9 + dz * sd * 3.5, rnd(4, 6.5), u.vz * 0.9 - dx * sd * 3.5, u, true); this.fx.bash(o, 0.6); u.vx *= 0.93; u.vz *= 0.93;
      }
    });
  }
  acting(u, dt) {
    const [a, b, c] = APE_T[u.act]; u.actT += dt; const q = u.actT, fx = Math.sin(u.yaw), fz = Math.cos(u.yaw), rage = u.rage > this.t ? 1.3 : 1;
    if (u.act === 'slam' && !u.did && q >= a + b) {
      u.did = true; const x = u.x + fx * 1.6 * u.scale, z = u.z + fz * 1.6 * u.scale; u.bobV -= 2; this.fx.slam(x, z, u);
      this.near(x, z, 3.6, (o) => {
        if (o.kind !== 'man') return; const dx = o.x - x, dz = o.z - z, d = hyp(dx, dz) || 0.1; if (d > 3.4) return;
        if (d < 1.8) { const k = 1 - d / 2.4, p = lerp(3, 7.5, k); this.hurt(o, lerp(38, 85, k) * rage, (dx / d) * p + fx * 2, rnd(7, 10.5) * lerp(0.7, 1, k), (dz / d) * p + fz * 2, u, true); }
        else { o.kx += (dx / d) * 5; o.kz += (dz / d) * 5; o.leanV -= 3; this.scare(o, 22); }
      });
    } else if (u.act === 'swipe' && !u.did && q >= a + b * 0.5) {
      u.did = true; let n = 0; const s = -u.hand;   // 휘두르는 쪽으로 날아감
      this.near(u.x + fx, u.z + fz, 2.6, (o) => {
        if (o.kind !== 'man') return; const dx = o.x - u.x, dz = o.z - u.z, d = hyp(dx, dz); if (d > 2.7 * u.scale || dx * fx + dz * fz < -0.3) return;
        const p = rnd(9, 14); this.hurt(o, 46 * rage, fz * s * p + fx * 5, rnd(4, 7.5), -fx * s * p + fz * 5, u, true, 0.9); if (!n++) this.fx.bash(o, 1);
      });
      if (!n) this.fx.whoosh(u);
    } else if (u.act === 'grab') {
      if (!u.did && q >= a) {
        u.did = true; const t = u.target;
        if (t && t.alive && !t.rag && hyp(t.x - u.x, t.z - u.z) < 2.6 * u.scale) { u.prey = t; t.held = u; this.down(t); start(t, 0, 1, 0, 0); this.fx.bash(t, 0.5); } else u.act = 'swipe', u.actT = 0, u.did = false;
      }
      if (u.prey && q >= a + b * 0.8) {   // 던지기: 다른 적이 있는 쪽으로
        const o = u.prey, x = u.x + fx * 9, z = u.z + fz * 9; let ax = fx, az = fz, bd = 1e9;
        for (let i = 0; i < 24; i++) { const e = this.units[(Math.random() * this.units.length) | 0]; if (!e.alive || e.kind !== 'man' || e.rag) continue; const d = hyp(e.x - x, e.z - z), dd = hyp(e.x - u.x, e.z - u.z); if (d < bd && dd > 4 && (e.x - u.x) * fx + (e.z - u.z) * fz > 0.6 * dd) { bd = d; ax = (e.x - u.x) / dd; az = (e.z - u.z) / dd; } }
        o.held = null; u.prey = null; o.missile = true; start(o, ax * 17, 5, az * 17, 0.3); o.thrown = u; this.fx.whoosh(u);
      }
    } else if (u.act === 'roar') { this.fx.pound(u, q); }
    if (q >= a + b + c) { u.act = null; u.cool = rnd(0.25, 0.5); }
  }

  // --- 솔져 ---
  scare(u, v) { if (u.kind === 'man' && u.alive) u.fear = Math.min(100, u.fear + v); }
  man(u, dt) {
    const t = u.target, d = u.d; u.recoil *= Math.exp(-14 * dt); u.pump = Math.max(0, u.pump - dt * 3.5);
    const want = (k, v, s) => { u[k] += clamp(v - u[k], -dt * s, dt * s); };
    if (!t) { want('aim', 0, 3); want('pan', 0, 4); u.flee = false; return; }
    let dx = t.x - u.x, dz = t.z - u.z; const l = hyp(dx, dz) || 0.01; dx /= l; dz /= l;
    if (t.running && l < 11) u.fear += 26 * dt; if (l < 4.5) u.fear += 30 * dt; u.fear = Math.max(0, u.fear - (l > 12 ? 14 : 5) * dt);
    if (!u.flee && u.fear > u.limit && l < 14) u.flee = true; else if (u.flee && u.fear < 30 && l > 10) u.flee = false;
    if (u.flee) {
      let fx = -dx, fz = -dz; const B = this.B - 5;   // 맵 밖으로는 안 나가고 벽을 따라 꺾음
      if (Math.abs(u.x) > B && fx * u.x > 0) { fx = 0; fz = fz || 1; } if (Math.abs(u.z) > B && fz * u.z > 0) { fz = 0; fx = fx || 1; }
      const w = Math.sin(u.time * 1.3 + u.id) * 0.5, m = hyp(fx, fz) || 1; fx /= m; fz /= m;
      u.wx = (fx - fz * w) * d.run * u.sp; u.wz = (fz + fx * w) * d.run * u.sp; u.shot = 0; want('aim', 0, 6); want('pan', 1, 5); return;
    }
    want('pan', 0, 5);
    if (l > d.range * u.rangeK) { u.wx = dx * d.walk * u.sp; u.wz = dz * d.walk * u.sp; want('aim', 0, 4); u.shot = 0; return; }
    u.wy = Math.atan2(dx, dz); want('aim', 1, 4);
    if (u.aim > 0.95 && u.cool <= 0) { u.shot = (u.shot || 0) + dt; if (u.shot > d.windup) { u.shot = 0; u.cool = d.recover + d.cool * rnd(0.85, 1.2); this.fire(u, t, dx, dz); } }
  }
  fire(u, t, dx, dz) {
    u.recoil = 1; u.pump = 1; u.leanV += 1.4;
    const x = u.x + dx * 1.15 * u.scale - dz * -0.05, z = u.z + dz * 1.15 * u.scale, y = 1.33 * u.scale;
    this.fx.gun(x, y, z, dx, dz); this.bullets.push({ x, y, z, t, hit: Math.random() < u.d.acc_, ox: rnd(-1.3, 1.3), oy: rnd(-0.6, 1.1), oz: rnd(-1.3, 1.3), life: 1.6, dx, dy: 0, dz });
  }
  shots(dt) {
    const A = this.bullets; let n = 0;
    for (const b of A) {
      const s = D.man.bullet * dt; b.life -= dt;
      if (b.t.alive && !b.past) {
        const tx = b.t.x + (b.hit ? 0 : b.ox * 1.6), ty = 1.3 + (b.hit ? 0 : b.oy), tz = b.t.z + (b.hit ? 0 : b.oz * 1.6); let x = tx - b.x, y = ty - b.y, z = tz - b.z; const l = hyp(x, y, z) || 1e-3;
        b.dx = x / l; b.dy = y / l; b.dz = z / l;
        if (l < s + 0.6) { if (b.hit) { this.fx.spark(b.x + b.dx * (l - 0.7), b.y, b.z + b.dz * (l - 0.7)); this.hurt(b.t, D.man.dmg * rnd(0.85, 1.15), b.dx * 1.2, 0, b.dz * 1.2, null, false); continue; } b.past = true; b.life = 0.5; b.dy = -0.12; }
      } else b.past = true;
      b.x += b.dx * s; b.y += b.dy * s; b.z += b.dz * s;
      if (b.y < 0.02) { this.fx.puff(b.x, 0.05, b.z, 0.12, 2); continue; }
      if (b.life > 0) A[n++] = b;
    }
    A.length = n;
  }

  // --- 피해 ---
  down(u) { u.act = null; u.flee = false; u.shot = 0; if (u.prey) { u.prey.held = null; u.prey = null; } }
  hurt(o, dmg, vx, vy, vz, by, fling, spin = 0.5) {
    if (!o.alive) return; o.hp -= dmg; o.flash = Math.max(o.flash, o.kind === 'ape' ? 0.2 : 1); o.hpT = 1.6;
    if (o.kind === 'ape') { o.leanV += 0.25; o.kx += vx * 0.3; o.kz += vz * 0.3; }
    if (o.hp <= 0) return this.kill(o, vx, vy, vz, by, spin);
    if (fling) { this.down(o); start(o, vx, vy, vz, spin); }
  }
  kill(o, vx, vy, vz, by, spin) {
    o.alive = false; o.hp = 0; this.n[o.kind]--; if (o.kind === 'man') this.kills++; this.down(o); if (o.target) { o.target.load--; o.target = null; }
    if (by) { by.hp = Math.min(by.max, by.hp + by.max * 0.04); by.rage = this.t + 3; }
    if (o.kind === 'man') this.near(o.x, o.z, 5, (a) => this.scare(a, 9));
    if (!o.rag) start(o, vx + o.vx, o.kind === 'ape' ? 2.2 : Math.max(vy, 2), vz + o.vz, spin); this.fx.die(o, vx, vy, vz);
  }
  rag(u, dt) {
    const J = u.J, by = u.held;
    if (by && (!by.alive || by.rag)) u.held = null;
    let pin = null; if (u.held) { const h = (WA + (by.hand > 0 ? 0 : 1)) * 3; pin = [by.J[h], by.J[h + 1], by.J[h + 2]]; }
    const hit = stepRag(u, dt, pin);
    u.x = (J[0] + J[3] + J[6] + J[9]) / 4; u.z = (J[2] + J[5] + J[8] + J[11]) / 4;
    if (pin) { u.ragT = 0; return; }
    const y = (J[1] + J[4] + J[7] + J[10]) / 4, sp = hyp(u.x - (u.lx ?? u.x), y - (u.ly ?? y), u.z - (u.lz ?? u.z)) / dt; u.lx = u.x; u.ly = y; u.lz = u.z;
    if (hit > 4 && u.ragT - u.landed > 0.35) { u.landed = u.ragT || 0.01; this.fx.land(u, hit); if (u.missile && u.alive) { u.missile = false; this.hurt(u, 60, 0, 0, 0, u.thrown, false); } }
    // 날아가는 몸에 맞으면 같이 넘어짐
    if (sp > 6 && sp < 60 && u.kind === 'man' && y < 2.2) this.near(u.x, u.z, 0.9, (o) => {
      if (o === u || o.kind !== 'man' || o.trT > 0 || hyp(o.x - u.x, o.z - u.z) > 0.85) return; o.trT = 0.8;
      const vx = J[0] - u.JP[0], vz = J[2] - u.JP[2]; this.hurt(o, u.missile ? 40 : 12, (vx / dt) * 0.55, rnd(2.5, 4.5), (vz / dt) * 0.55, u.missile ? u.thrown : null, true); this.fx.bash(o, 0.4);
    });
    if (u.alive) {
      if (u.ragT > 1.1 && (u.still > 0.15 || u.ragT > 3) && y < 0.9) {   // 일어나기
        u.rag = false; u.getup = 1; u.JP.set(J); u.missile = false; u.vx = u.vz = u.kx = u.kz = 0; u.lx = undefined; u.gal = 0; u.fear += 25; u.aim = 0;
        u.yaw = Math.atan2(J[0] + J[3] - J[6] - J[9], J[2] + J[5] - J[8] - J[11]);
      }
    } else { u.dead += dt; if (u.still > 0.4 || u.ragT > 6) u.asleep = true; }
  }
}
