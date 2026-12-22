import { DEFS } from '../units/defs.js';
import { drawSoul, soulSpark, spiritBurst } from '../fx/wraith.js';
import * as SFX from '../audio/Sfx.js';

// 영혼: 아군이 죽으면 영혼이 나와 영혼 주술사(units/Soulmage.js)에게 날아가고, 영혼 주술사가 악령으로 되살림.
//  - 팀전: 같은 팀의 영혼만 / 개인전: 편이 없으므로 죽은 유닛 모두의 영혼
//  - 악령: 원래 유닛에 wraith 표시를 단 것. 약해진 체력, 정해진 시간 뒤 사라짐, 겁이 없고 불에 안 탐, 다시 죽으면 끝
//  - 주인 영혼 주술사가 죽으면 그 악령도 모두 사라짐
//  defs의 soul: 악령 하나에 필요한 영혼 수 (기본 1, 닭 2, 0이면 영혼이 안 나옴)
const RISE = 0.45, V0 = 130, VMAX = 620, ACC = 900;
const FADE = 0.65;   // 악령이 흩어지는 시간(초)
export const soulNeed = (type) => DEFS[type].soul ?? 1;

export class Souls {
  constructor(world) { this.world = world; this.list = []; this.bolts = []; }
  clear() { this.list.length = 0; this.bolts.length = 0; }

  // 유닛이 죽은 순간 (World.update에서 한 번)
  onDeath(u) {
    if (u.wraith) { spiritBurst(this.world.particles, u.x, u.y, u.H, 5); return; }
    if (u.type === 'soulmage') { this.release(u); return; }
    if (!soulNeed(u.type)) return;
    const m = this.pick(u);
    if (!m) return;
    u.ghosted = true;   // 원래 나오던 흰 유령 대신 영혼이 나옴
    const H = u.H || u.def.height;
    this.list.push({ type: u.type, team: u.team, to: m, x: u.x, y: u.y, z: 0.35 * H + (u.alt || 0), px: u.x, py: u.y, pz: 0.35 * H + (u.alt || 0), vx: 0, vy: -40, v: V0, t: -0.3, ph: (u.id % 7), lost: 0, s: Math.max(4.5, Math.min(12, H * 0.15)) });
    m.incoming++;
  }
  // 받을 영혼 주술사: 밀린 영혼이 적은 쪽, 같으면 가까운 쪽
  pick(o) {
    let best = null, bs = Infinity;
    for (const m of this.world.ofType('soulmage')) {
      if (!m.alive || m.team !== o.team) continue;
      const s = (m.bank.length + m.incoming) * 400 + Math.hypot(m.x - o.x, m.y - o.y);
      if (s < bs) { bs = s; best = m; }
    }
    return best;
  }
  // 영혼 주술사가 죽음: 그 악령을 모두 흩어지게 함
  release(m) { for (const u of this.world.units) if (u.wraith && u.owner === m && u.alive) u.setState('dying'); }

  update(dt) {
    const w = this.world;
    for (const s of this.list) {
      s.t += dt; s.px = s.x; s.py = s.y; s.pz = s.z;
      if (s.t < 0) continue;
      if (!s.lost && !(s.to.alive && !s.to.remove)) { s.to = this.pick(s); if (s.to) s.to.incoming++; else s.lost = 0.001; }
      if (s.lost) { s.lost += dt; s.z += 30 * dt; if (s.lost > 0.6) s.dead = true; continue; }
      if (s.t < RISE) { s.z += 70 * (1 - s.t / RISE) * dt; continue; }
      const m = s.to, o = m.orb, dx = m.x + o.x - s.x, dy = m.y + o.y - s.y, dz = o.z - s.z, l = Math.hypot(dx, dy, dz) || 1;
      s.v = Math.min(VMAX, s.v + ACC * dt);
      const st = s.v * dt;
      if (l <= st + 4) { s.dead = true; m.incoming--; m.takeSoul(s.type); soulSpark(w.particles, m.x + o.x, m.y + o.y, o.z, s.s * 1.6); continue; }
      s.x += dx / l * st; s.y += dy / l * st; s.z += dz / l * st;
      if (l < 260) m.absorbT = 0.35;   // 다가오면 지팡이를 내밀어 맞이함
    }
    for (const b of this.bolts) {
      b.t += dt; b.px = b.x; b.py = b.y; b.pz = b.z;
      const t = b.target;
      if (t && t.alive && !t.remove) {
        const dx = t.x - b.x, dy = t.y - b.y, dz = (t.H ?? 48) * 0.55 + (t.alt || 0) - b.z, l = Math.hypot(dx, dy, dz) || 1, st = b.sp * dt;
        if (l <= st) {
          t.takeHit(b.dmg, dx, dy * 0.3, b.knock, true, dx, dy);
          soulSpark(w.particles, t.x, t.y, b.z, 14); SFX.soulHit(t.x);
          b.dead = true; continue;
        }
        b.vx = dx / l * b.sp; b.vy = dy / l * b.sp; b.vz = dz / l * b.sp;
      } else { b.target = null; if ((b.fade = (b.fade || 0) + dt) > 0.3) b.dead = true; }
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.t > 4) b.dead = true;
    }
    if (this.list.some((s) => s.dead)) this.list = this.list.filter((s) => !s.dead);
    if (this.bolts.some((b) => b.dead)) this.bolts = this.bolts.filter((b) => !b.dead);
  }

  // 악령 만들기
  raise(m, type, x, y) {
    const w = this.world, d = m.def, b = w.bounds;
    const u = w.spawn(type, Math.max(b.x0, Math.min(b.x1, x)), Math.max(b.y0, Math.min(b.y1, y)), m.team);
    u.wraith = true; u.owner = m;
    u.hp = u.maxHp = u.def.hp * d.wraithHp;
    u.wraithT = d.wraithTime * (0.92 + 0.16 * Math.random());
    u.riseT = u.riseDur = d.wraithRise;
    u.neverFlee = true; u.fearImmune = true; u.brave = true;
    if (u.stubborn !== undefined) u.stubborn = true;
    if (u.popT !== undefined) u.popT = 9;
    if (m.team == null) { u.facing = m.facing; }
    spiritBurst(w.particles, u.x, u.y, u.H, 4, 0.8);
    return u;
  }
  // 악령 한 프레임. true를 돌려주면 유닛 자신의 update를 건너뜀 (솟아오르는 중·흩어지는 중)
  tick(u, dt) {
    if (!u.alive) {
      u.stateTime += dt; u.prevX = u.x; u.prevY = u.y;
      u.alpha = Math.max(0, 1 - u.stateTime / FADE);
      if (u.stateTime >= FADE) u.remove = true;
      return true;
    }
    if (u.riseT > 0) { u.riseT -= dt; u.prevX = u.x; u.prevY = u.y; if (u.flash > 0) u.flash--; return true; }
    if ((u.wraithT -= dt) <= 0) { u.setState('dying'); return true; }
    return false;
  }

  draw(ctx, a) {
    const t = this.world.clock;
    for (const s of this.list) {
      if (s.t < 0) continue;
      const x = s.px + (s.x - s.px) * a, y = s.py + (s.y - s.py) * a - (s.pz + (s.z - s.pz) * a);
      drawSoul(ctx, x, y, s.s, (s.x - s.px) * 60, (s.y - s.py - s.z + s.pz) * 60, t * 9 + s.ph, Math.min(1, s.t / 0.2) * (s.lost ? Math.max(0, 1 - s.lost / 0.6) : 1));
    }
    for (const b of this.bolts) drawSoul(ctx, b.px + (b.x - b.px) * a, b.py + (b.y - b.py) * a - (b.pz + (b.z - b.pz) * a), 5.5, b.vx, b.vy - b.vz, t * 14, b.fade ? Math.max(0, 1 - b.fade / 0.3) : 1);
  }
}
