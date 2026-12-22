import * as FX from '../fx/effects.js';

const rnd = (a, b) => a + Math.random() * (b - a);
const OUT = '#1a1a1a';

// 총알: 지면 좌표(x,y) + 높이(z). 명중탄은 목표 가슴을 따라가고, 빗나간 탄은 옆으로 지나감
export class Bullets {
  constructor(world) { this.world = world; this.list = []; }
  clear() { this.list.length = 0; }

  fire(o) {
    const t = o.target, H = t.H ?? 48;
    let tx = t.x, ty = t.y, tz = H * 0.55 + (t.alt || 0);
    if (!o.hit) { tx += rnd(-0.3, 0.3) * H; ty += (Math.random() < 0.5 ? -1 : 1) * rnd(0.35, 0.6) * H; tz += rnd(-0.3, 0.5) * H; }
    const dx = tx - o.x, dy = ty - o.y, dz = tz - o.z;
    const L = Math.hypot(dx, dy, dz) || 1, sp = o.speed;
    this.list.push({
      x: o.x, y: o.y, z: o.z, vx: (dx / L) * sp, vy: (dy / L) * sp, vz: (dz / L) * sp,
      t: 0, life: L / sp + (o.hit ? 0.5 : 0.35), target: t, hit: o.hit, dmg: o.dmg, knock: o.knock, sp, scale: o.scale ?? 1,
    });
  }

  update(dt) {
    const P = this.world.particles;
    for (const b of this.list) {
      b.t += dt;
      const t = b.target;
      if (b.hit && t.alive) {
        // 명중탄: 목표 가슴으로 방향 보정
        const tz = (t.H ?? 48) * 0.55 + (t.alt || 0);   // 공중에 뜬 목표는 뜬 높이만큼 위를 겨눔
        const dx = t.x - b.x, dy = t.y - b.y, dz = tz - b.z;
        const L = Math.hypot(dx, dy, dz);
        if (L <= b.sp * dt) {
          t.takeHit(b.dmg, b.vx, b.vy * 0.3, b.knock, true, b.vx, b.vy);
          t.freeze = Math.max(t.freeze, 1);
          FX.impact(P, t.x - Math.sign(b.vx) * 0.12 * (t.H ?? 48), t.y + 0.001, tz, b.scale);
          b.dead = true; continue;
        }
        b.vx = (dx / L) * b.sp; b.vy = (dy / L) * b.sp; b.vz = (dz / L) * b.sp;
      }
      b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
      if (b.z <= 0) { FX.dust(P, b.x, b.y, 2, 0.35); b.dead = true; continue; }
      if (b.t >= b.life) b.dead = true;
    }
    if (this.list.some((b) => b.dead)) this.list = this.list.filter((b) => !b.dead);
  }

  // 예광탄 줄: 진행 방향으로 짧은 선
  draw(ctx) {
    ctx.lineCap = 'round';
    for (const b of this.list) {
      const k = 0.022 * Math.min(1, b.t / 0.02 + 0.2);
      const x0 = b.x - b.vx * k, y0 = b.y - b.z - (b.vy - b.vz) * k;
      const x1 = b.x, y1 = b.y - b.z;
      ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
      ctx.strokeStyle = OUT; ctx.lineWidth = 4.2 * b.scale; ctx.stroke();
      ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 2 * b.scale; ctx.stroke();
    }
  }
}
