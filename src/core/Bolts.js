import { isFoe } from '../ai/Steering.js';
import * as FX from '../fx/effects.js';
import * as SFX from '../audio/Sfx.js';
import { matchup } from './Matchup.js';

const OUT = '#1a1a1a';
const rnd = (a, b) => a + Math.random() * (b - a);
const YK = 1.4;             // 위아래 간격 보정 (바닥이 비스듬히 보이는 만큼)
const HITS = [];

// 대형 석궁 화살: 유도 없이 곧게 날아가며 지나는 길의 적을 차례로 꿰뚫음.
//  힘(power 1 → 0)은 맞은 적의 무게만큼 줄고, 다 떨어지거나 방패 정면에 막히면 그 자리에 박힘
export class Bolts {
  constructor(world) { this.world = world; this.list = []; }
  clear() { this.list.length = 0; }

  // o: { src, cx,cy (석궁 중심: 코앞에 붙은 적도 맞게 여기부터 판정), x,y,z (화살촉), ux,uy (바닥 방향, 길이 1), tz (목표 높이), td (목표까지 거리), dist, dmg, knock, speed, len }
  fire(o) {
    this.list.push({ ...o, power: 1, gone: 0, hit: new Set(), z0: o.z, px: o.cx, py: o.cy, dead: false });
  }

  update(dt) {
    for (const b of this.list) {
      const step = b.speed * dt;
      b.x += b.ux * step; b.y += b.uy * step; b.gone += step;
      // 높이: 목표 높이까지 곧게. 땅 위 목표를 지나면 그 높이로 계속, 공중 목표는 그대로 솟음
      const k = b.gone / Math.max(b.td, 1);
      b.z = b.z0 + (b.tz - b.z0) * (b.air ? k : Math.min(1, k));
      this.sweep(b);
      b.px = b.x; b.py = b.y;
      if (!b.dead && b.gone >= b.dist) { b.dead = true; this.stickGround(b); }
    }
    if (this.list.some((b) => b.dead)) this.list = this.list.filter((b) => !b.dead);
  }

  // 이번 스텝에 지나간 선분에 걸린 적을 가까운 순서로 맞힘
  sweep(b) {
    const sx = b.x - b.px, sy = (b.y - b.py) * YK, L = Math.hypot(sx, sy) || 1, cx = sx / L, cy = sy / L;
    HITS.length = 0;
    for (const o of this.world.units) {
      if (!o.alive || b.hit.has(o) || !isFoe(b.src, o)) continue;
      const rx = o.x - b.px, ry = (o.y - b.py) * YK;
      const al = rx * cx + ry * cy, lat = Math.abs(-rx * cy + ry * cx);
      const wide = o.radius * (1 + ((o.def.stretchX || 1) - 1) * Math.abs(cy)) * 0.85 + 4;
      if (al < -o.radius * 0.5 || al > L + o.radius * 0.3 || lat > wide) continue;
      const alt = o.alt || 0, oh = o.H ?? 48;
      if (alt > 14 ? (b.z < alt - 0.2 * oh || b.z > alt + 1.5 * oh) : b.z > Math.max(1.4 * oh, 36)) continue;   // 머리 위로 지나감
      HITS.push({ o, al });
    }
    HITS.sort((p, q) => p.al - q.al || p.o.id - q.o.id);
    for (const h of HITS) { this.strike(b, h.o); if (b.dead) return; }
  }

  strike(b, o) {
    const w = this.world, P = w.particles, H = o.H ?? 48;
    b.hit.add(o);
    const dmg = b.dmg * Math.max(0.45, b.power) * matchup('ballista', o.type) * rnd(0.92, 1.08);
    const sh = o.shieldOn && o.shieldHits != null;
    if (sh) o.shieldHits += 1;                       // 방패로 막아도 금이 2번 간 셈 (takeHit 안에서 +1)
    o.takeHit(dmg, b.ux, b.uy, b.knock * Math.max(0.5, b.power));
    const blocked = sh && o.blocked;
    if (sh && !blocked && o.shieldOn) o.shieldHits -= 1;
    o.freeze = Math.max(o.freeze, 3);
    FX.impact(P, o.x - b.ux * o.radius * 0.6, o.y + 0.002, b.z, H / 40);
    w.camera.shake(1.6);
    SFX.boltHit(o.x);
    b.power -= (o.def.mass ?? 1) * 0.13;
    if (blocked) b.power = 0;
    if (b.power <= 0.02) { b.dead = true; this.stickIn(b, o, blocked); }
  }

  // 덩치 큰 적·방패에 박힘: 몸에 붙어 다니다 사라짐
  stickIn(b, o, shield) {
    const alt = o.alt || 0, H = o.H ?? 48;
    this.world.particles.spawn({ kind: 'custom', drawFn: drawStuck, x: o.x, y: o.y + 0.003, z: 0, maxLife: 2.6, layer: 'top', follow: o, vis: { shield,
      dx: (-b.ux * o.radius * 0.45 + rnd(-0.12, 0.12) * o.radius) * o.facing, dy: -b.uy * o.radius * 0.45, z: b.z - alt + rnd(-0.12, 0.12) * H, ux: b.ux * o.facing, uy: b.uy, len: b.len * 0.7 } });
  }
  // 힘이 남은 채 끝까지 날아가면 땅에 비스듬히 꽂힘
  stickGround(b) {
    if (b.air) return;
    const bd = this.world.bounds;
    if (b.x < bd.x0 - 60 || b.x > bd.x1 + 60 || b.y < bd.y0 - 60 || b.y > bd.y1 + 60) return;
    FX.dust(this.world.particles, b.x, b.y, 4, 0.6);
    this.world.particles.spawn({ kind: 'custom', drawFn: drawPlanted, x: b.x, y: b.y, z: 0, maxLife: 4, layer: 'ground', vis: { ux: b.ux, uy: b.uy * 0.6 + 0.5, len: b.len * 0.7 } });
  }

  draw(ctx) {
    for (const b of this.list) {
      const x = b.x, y = b.y - b.z;
      const sl = b.air || b.gone < b.td ? (b.tz - b.z0) / Math.max(b.td, 1) : 0;
      let ux = b.ux, uy = b.uy - sl; const l = Math.hypot(ux, uy) || 1; ux /= l; uy /= l;
      // 바람 자국
      const t = Math.min(b.gone, 150);
      if (t > b.len) {
        ctx.lineCap = 'round'; ctx.strokeStyle = 'rgba(120,108,86,.28)'; ctx.lineWidth = 4;
        ctx.beginPath(); ctx.moveTo(x - ux * b.len, y - uy * b.len); ctx.lineTo(x - ux * (b.len + t * 0.7), y - uy * (b.len + t * 0.7)); ctx.stroke();
      }
      drawBolt(ctx, x, y, ux, uy, b.len);
    }
  }
}

// 굵은 화살: (x,y) = 화살촉 끝, (ux,uy) = 화면 방향, len = 화면 길이
export function drawBolt(ctx, x, y, ux, uy, len, cut = 0) {
  const a = Math.atan2(uy, ux);
  ctx.save(); ctx.translate(x, y); ctx.rotate(a);
  ctx.lineJoin = 'round'; ctx.lineCap = 'butt'; ctx.strokeStyle = OUT;
  // 깃 → 대 → 촉
  ctx.beginPath(); ctx.moveTo(-len, -5); ctx.lineTo(-len + 11, -5); ctx.lineTo(-len + 15, 0); ctx.lineTo(-len + 11, 5); ctx.lineTo(-len, 5); ctx.lineTo(-len + 3, 0); ctx.closePath();
  ctx.fillStyle = '#efe6cf'; ctx.fill(); ctx.lineWidth = 1.8; ctx.stroke();
  const e = cut ? 0 : -9;
  ctx.lineWidth = 6; ctx.beginPath(); ctx.moveTo(-len + 2, 0); ctx.lineTo(e, 0); ctx.stroke();
  ctx.strokeStyle = '#a9743f'; ctx.lineWidth = 3; ctx.stroke();
  if (!cut) {
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-12, -5); ctx.lineTo(-9.5, 0); ctx.lineTo(-12, 5); ctx.closePath();
    ctx.fillStyle = '#c3c8cd'; ctx.fill(); ctx.strokeStyle = OUT; ctx.lineWidth = 1.8; ctx.stroke();
  }
  ctx.restore();
}
function drawStuck(ctx, p, x, y, t) {
  const o = p.follow, v = p.vis;
  if (!o || !o.alive || (v.shield && !o.shieldOn)) return;
  const f = o.facing;
  ctx.globalAlpha = t > 0.8 ? (1 - t) / 0.2 : 1;
  drawBolt(ctx, (o.drawX ?? o.x) + v.dx * f, (o.drawY ?? o.y) + v.dy - v.z - (o.alt || 0), v.ux * f, v.uy, v.len, 1);
}
function drawPlanted(ctx, p, x, y, t) {
  ctx.globalAlpha = t > 0.8 ? (1 - t) / 0.2 : 1;
  drawBolt(ctx, x, y, p.vis.ux, p.vis.uy, p.vis.len, 1);
}
