import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';
import { isFoe } from '../ai/Steering.js';
import { matchup } from './Matchup.js';
import { drawGrenade } from '../units/Grenadier.js';

const G = 900;   // 수류탄에 걸리는 중력 (px/s²)
export const AIR = 14;   // 이보다 높이 뜬 유닛(드래곤)에겐 폭발이 안 닿음

// 날아가는 시간: 멀수록 길게 (포물선이 높아짐)
export const flightTime = (dist) => 0.5 + dist / 1100;

// 수류탄: 포물선으로 날아가 땅에 닿고, 살짝 튄 뒤 터져서 둘레의 적을 모두 다치게 함
export class Grenades {
  constructor(world) { this.world = world; this.list = []; this.hits = []; }
  clear() { this.list.length = 0; }

  // from: 던진 유닛, (x,y,z): 손 위치, (tx,ty): 떨어질 곳
  throw(from, x, y, z, tx, ty) {
    const T = flightTime(Math.hypot(tx - x, ty - y));
    this.list.push({
      from, team: from.team, type: from.type, def: from.def, H: from.H,
      x, y, z, tx, ty, vx: (tx - x) / T, vy: (ty - y) / T, vz: G * T / 2 - z / T,
      rot: 0, spin: (tx < x ? -1 : 1) * 13, fuse: from.def.fuse, landed: false,
    });
  }

  // 이미 (x,y) 근처로 날아가고 있는 같은 편 수류탄 수 (한곳에 몰아 던지지 않게)
  incoming(u, x, y, r) {
    let n = 0;
    for (const g of this.list) if (!isFoe(u, g) && Math.hypot(g.tx - x, (g.ty - y) * 1.4) < r) n++;
    return n;
  }

  update(dt) {
    let dead = false;
    for (const g of this.list) {
      g.x += g.vx * dt; g.y += g.vy * dt; g.rot += g.spin * dt;
      g.vz -= G * dt; g.z += g.vz * dt;
      if (g.z <= 0) {
        g.z = 0;
        if (!g.landed) {
          g.landed = true; g.vx *= 0.15; g.vy *= 0.15; g.vz = 75; g.spin *= 0.5;
          FX.dust(this.world.particles, g.x, g.y, 2, 0.4);
        } else { g.vx = g.vy = g.vz = 0; g.spin = 0; }
      }
      if (g.landed && (g.fuse -= dt) <= 0) { this.explode(g); g.dead = dead = true; }
    }
    if (dead) this.list = this.list.filter((g) => !g.dead);
  }

  explode(g) {
    const w = this.world, d = g.def, R = d.blast * g.H;
    for (const o of w.near(g.x, g.y, R + 90, this.hits)) {
      if (!o.alive || !isFoe(g, o) || (o.alt || 0) > AIR) continue;
      const dx = o.x - g.x, dy = o.y - g.y;
      const gap = Math.max(0, Math.hypot(dx / (o.def.stretchX || 1), dy * 1.4) - o.radius);   // 몸 가장자리까지 거리
      if (gap >= R) continue;
      const k = 1 - (1 - d.edge) * (gap / R);
      // 덩치 큰 유닛은 폭발에 휘청이지 않음 (여럿이 던져도 꼼짝 못 하게 묶이지 않도록)
      o.takeHit(d.damage * k * matchup(g.type, o.type), Math.abs(dx) + Math.abs(dy) > 1 ? dx : g.vx || 1, dy, d.knock * k, !!o.def.bigUnit);
      o.freeze = Math.max(o.freeze, 2);
    }
    FX.explosion(w.particles, g.x, g.y, R);
    SFX.grenadeBoom(g.x);
    w.camera.shake(2.5);
  }

  draw(ctx) {
    for (const g of this.list) {
      ctx.globalAlpha = 0.18; ctx.fillStyle = '#000';
      ctx.beginPath(); ctx.ellipse(g.x, g.y, 5, 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
      ctx.save(); ctx.translate(g.x, g.y - g.z - 3); ctx.rotate(g.rot); ctx.translate(0, 0.08 * g.H);
      drawGrenade(ctx, g.H, g.def.colors);
      ctx.restore();
    }
  }
}
