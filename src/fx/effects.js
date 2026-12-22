import { nativeRandom } from '../core/rng.js';   // 그림·소리 전용 난수 (온라인 대전 결과에 영향 X)
// 먼지, 충격 링, 별, 유령, 소품, 지푸라기 — 생성 + 그리기
const R = (a, b) => a + nativeRandom() * (b - a);

export function dust(P, x, y, n = 6, power = 1) {
  for (let i = 0; i < n; i++) {
    const a = nativeRandom() * Math.PI * 2;
    const s = R(30, 90) * power;
    P.spawn({ kind: 'dust', x: x + R(-6, 6), y: y + R(-3, 3), z: R(0, 4), vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.4,
      vz: R(10, 40) * power, drag: 4, size: R(4, 8) * power, sizeVel: R(6, 14), maxLife: R(0.35, 0.6), color: '#cdbfa8' });
  }
}
// 질주 착지: 바닥을 따라 뒤로 깔리는 먼지 + 튀는 흙조각 (dir: 진행 방향)
export function skid(P, x, y, dir, power = 1) {
  const n = 3 + Math.round(power * 3);
  for (let i = 0; i < n; i++) {
    P.spawn({ kind: 'dust', x: x + R(-4, 4), y: y + R(-2, 2), z: R(0, 3), vx: -dir * R(50, 130) * power, vy: R(-14, 14),
      vz: R(4, 18), drag: 3.5, size: R(4, 7) * (0.8 + power * 0.4), sizeVel: R(8, 16), maxLife: R(0.4, 0.7), color: '#cdbfa8' });
  }
  for (let i = 0; i < 2 + Math.round(power * 2); i++) {
    P.spawn({ kind: 'pebble', x, y: y + R(-3, 3), z: 2, vx: -dir * R(20, 90) * power + R(-20, 20), vy: R(-12, 12), vz: R(60, 130) * power,
      gravity: 520, bounce: 0.3, size: R(1.4, 2.6), maxLife: R(0.5, 0.8), color: '#9c8f78', rot: R(0, 6) });
  }
}
// 콧김
export function puff(P, x, y, dir, power = 1) {
  for (let i = 0; i < 2; i++) {
    P.spawn({ kind: 'dust', x, y, z: 0, vx: dir * R(25, 55) * power, vy: R(-4, 4), vz: R(4, 14), drag: 3, size: R(2.2, 3.6), sizeVel: R(7, 11),
      maxLife: R(0.3, 0.45), color: '#ffffff', layer: 'top' });
  }
}
// 속도선: 월드에 남아 뒤로 흘러가는 얇은 선 (dir: 진행 방향)
export function streak(P, x, y, dir, len) {
  P.spawn({ kind: 'streak', x, y, z: 0, dir, size: len, maxLife: 0.28, layer: 'ground' });
}
export function slamRing(P, x, y, r) {
  P.spawn({ kind: 'ring', x, y, size: r * 0.4, sizeVel: r * 4, maxLife: 0.28, layer: 'ground' });
}
export function stars(P, unit, height) {
  for (let i = 0; i < 3; i++) {
    P.spawn({ kind: 'star', x: unit.x, y: unit.y, z: height, rot: (i / 3) * Math.PI * 2, rotVel: 7, size: 6, maxLife: 0.75, follow: unit, orbit: 12 });
  }
}
export function ghost(P, x, y, z, color, scale = 1) {
  P.spawn({ kind: 'ghost', x, y, z, vz: 38, vx: R(-4, 4), size: 16 * scale, maxLife: 1.1, color, rot: nativeRandom() * 6 });
}
export function hatProp(P, x, y, z, vx, color) {
  return P.spawn({ kind: 'hat', x, y, z, vx, vy: R(-20, 20), vz: R(160, 220), gravity: 900, bounce: 0.35,
    rot: 0, rotVel: R(-12, 12), maxLife: 1e9, size: 1, color, layer: 'ground' });
}
export function straw(P, x, y, z, n = 6) {
  for (let i = 0; i < n; i++) {
    P.spawn({ kind: 'straw', x, y, z, vx: R(-90, 90), vy: R(-30, 30), vz: R(60, 200), gravity: 800, bounce: 0.2,
      rot: nativeRandom() * 6, rotVel: R(-15, 15), size: R(5, 9), maxLife: R(1.5, 2.5), color: '#d6b25a' });
  }
}

// 깃털: 느리게 흩날리며 떨어져 바닥에 잠시 남음
export function feathers(P, x, y, z, n = 6, color = '#f4f0e6', color2 = null) {
  for (let i = 0; i < n; i++) {
    P.spawn({ kind: 'custom', x, y, z: z + R(0, 6), vx: R(-70, 70), vy: R(-25, 25), vz: R(40, 120), gravity: 140, bounce: 0, drag: 2.2,
      rot: nativeRandom() * 6, rotVel: R(-9, 9), size: R(3.5, 5.5), maxLife: R(1.3, 2.2), color: i % 3 === 2 && color2 ? color2 : color, layer: 'ground', drawFn: drawFeather });
  }
}
function drawFeather(ctx, p, x, y, t) {
  ctx.globalAlpha = t > 0.6 ? (1 - t) / 0.4 : 1;
  ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot);
  ctx.scale(1, p.z > 0 ? 0.5 + 0.5 * Math.abs(Math.sin(p.life * 7 + p.rot)) : 0.4);
  ctx.beginPath(); ctx.ellipse(0, 0, p.size, p.size * 0.4, 0, 0, Math.PI * 2);
  ctx.fillStyle = p.color; ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#1a1a1a'; ctx.stroke();
  ctx.restore();
}

// --- 솔져(소총) 효과 ---
// (dir, diry): 총구가 향한 화면 방향
export function muzzleFlash(P, x, y, z, dir, scale = 1, diry = 0) {
  P.spawn({ kind: 'flash', x, y: y + 0.01, z, size: 7 * scale, maxLife: 0.07, rot: nativeRandom() * 6, dir });
  for (let i = 0; i < 2; i++) {
    P.spawn({ kind: 'dust', x, y, z, vx: dir * R(40, 90), vy: diry * R(40, 90) + R(-6, 6), vz: R(5, 25), drag: 5, size: R(2, 3.5) * scale, sizeVel: R(8, 14),
      maxLife: R(0.3, 0.5), color: '#ddd8cf' });
  }
}
export function impact(P, x, y, z, scale = 1) {
  P.spawn({ kind: 'flash', x, y, z, size: 5.5 * scale, maxLife: 0.06, rot: nativeRandom() * 6, dir: 1 });
}
// 탄피: 옆/뒤로 튀어 바닥에서 통통
export function shell(P, x, y, z, dir) {
  P.spawn({ kind: 'shell', x, y: y + 0.01, z, vx: dir * R(30, 70), vy: R(-10, 10), vz: R(90, 140), gravity: 700, bounce: 0.4,
    rot: nativeRandom() * 6, rotVel: R(-20, 20), size: 1, maxLife: R(1.2, 1.8), layer: 'ground' });
}
// 죽은 솔져의 헬멧 (바닥에 남음)
export function helmetProp(P, x, y, z, vx, color, scale = 1) {
  return P.spawn({ kind: 'helmet', x, y, z, vx, vy: R(-15, 15), vz: R(140, 200), gravity: 900, bounce: 0.35,
    rot: 0, rotVel: R(-10, 10), maxLife: 1e9, size: scale, color, layer: 'ground' });
}

// 수류탄 폭발 (r: 피해 반경): 번쩍 → 뭉게뭉게 불덩이가 연기로 → 바닥에 그을음
export function explosion(P, x, y, r) {
  P.spawn({ kind: 'custom', drawFn: drawScorch, x, y, size: r * 0.55, maxLife: 5, layer: 'ground' });
  P.spawn({ kind: 'ring', x, y, size: r * 0.4, sizeVel: r * 2.4, maxLife: 0.25, layer: 'ground' });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + R(-0.3, 0.3), s = r * R(0.9, 1.5);
    P.spawn({ kind: 'custom', drawFn: drawBlast, x, y: y + 0.01, z: r * 0.12, vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.4, vz: r * R(0.5, 1.5),
      drag: 4, size: r * R(0.2, 0.3), sizeVel: r * 0.18, maxLife: R(0.42, 0.62) });
  }
  P.spawn({ kind: 'flash', x, y: y + 0.02, z: r * 0.25, size: r * 0.62, maxLife: 0.09, rot: R(0, 6), dir: 1 });
  for (let i = 0; i < 7; i++) {
    P.spawn({ kind: 'pebble', x, y, z: 3, vx: R(-170, 170), vy: R(-60, 60), vz: R(110, 260), gravity: 700, bounce: 0.3,
      size: R(1.6, 3), maxLife: R(0.5, 0.9), color: '#7d715c' });
  }
}
// 불덩이 한 뭉치: 노랑 → 주황 → 회색 연기로 식으며 작아짐
function drawBlast(ctx, p, x, y, t) {
  const r = p.size * (t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45);
  if (r <= 0.3) return;
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = t < 0.16 ? '#fff0a8' : t < 0.32 ? '#ffb43a' : t < 0.46 ? '#e8692c' : '#6d655d';
  ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = OUT; ctx.stroke();
}
function drawScorch(ctx, p, x, y, t) {
  ctx.globalAlpha = 0.2 * (1 - t); ctx.fillStyle = '#2a211a';
  ctx.beginPath(); ctx.ellipse(x, y, p.size, p.size * 0.42, 0, 0, Math.PI * 2); ctx.fill();
}

const OUT = '#1a1a1a';
export function drawParticle(ctx, p) {
  const t = p.life / p.maxLife;
  let x = p.x, y = p.y - p.z;
  switch (p.kind) {
    case 'dust': {
      ctx.globalAlpha = (1 - t) * 0.75;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(x, y, p.size, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'pebble': {
      ctx.globalAlpha = (1 - t * t) * 0.9; ctx.fillStyle = p.color;
      ctx.fillRect(x - p.size, y - p.size, p.size * 2, p.size * 1.6);
      break;
    }
    case 'streak': {
      ctx.globalAlpha = Math.sin(Math.PI * Math.min(1, t * 1.3)) * 0.32;
      ctx.strokeStyle = '#8a7f6a'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      const l = p.size * (0.6 + t * 0.8);
      ctx.beginPath(); ctx.moveTo(x - p.dir * l * 0.2, y); ctx.lineTo(x - p.dir * l, y); ctx.stroke();
      break;
    }
    case 'ring': {
      ctx.globalAlpha = (1 - t) * 0.6;
      ctx.strokeStyle = '#b9ab92'; ctx.lineWidth = 4 * (1 - t) + 1;
      ctx.beginPath(); ctx.ellipse(x, y, p.size, p.size * 0.38, 0, 0, Math.PI * 2); ctx.stroke();
      break;
    }
    case 'star': {
      const u = p.follow;
      if (u) { x = u.drawX ?? u.x; y = (u.drawY ?? u.y) - p.z; }
      const a = p.rot;
      x += Math.cos(a) * p.orbit; y += Math.sin(a) * p.orbit * 0.35;
      ctx.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1;
      starPath(ctx, x, y, p.size, p.size * 0.45, a);
      ctx.fillStyle = '#ffd84a'; ctx.fill();
      ctx.lineWidth = 2; ctx.strokeStyle = OUT; ctx.stroke();
      break;
    }
    case 'ghost': {
      const s = p.size;
      ctx.globalAlpha = (1 - t) * 0.85;
      const wob = Math.sin(p.life * 9 + p.rot) * 2;
      ctx.beginPath();
      ctx.arc(x + wob, y, s * 0.6, Math.PI, 0);
      ctx.lineTo(x + wob + s * 0.6, y + s * 0.6);
      for (let i = 0; i < 3; i++) {
        const xx = x + wob + s * 0.6 - (i + 1) * (s * 1.2 / 3);
        ctx.quadraticCurveTo(xx + s * 0.2, y + s * 0.4, xx, y + s * 0.6);
      }
      ctx.closePath();
      ctx.fillStyle = '#fff'; ctx.fill();
      ctx.lineWidth = 2.5; ctx.strokeStyle = OUT; ctx.stroke();
      ctx.fillStyle = OUT;
      ctx.beginPath(); ctx.arc(x + wob - s * 0.2, y - s * 0.05, 2, 0, 7); ctx.arc(x + wob + s * 0.2, y - s * 0.05, 2, 0, 7); ctx.fill();
      if (p.color) { // 죽은 유닛의 모자 색
        ctx.beginPath(); ctx.ellipse(x + wob, y - s * 0.55, s * 0.5, s * 0.12, 0, 0, 7);
        ctx.fillStyle = p.color; ctx.fill(); ctx.stroke();
      }
      break;
    }
    case 'hat': {
      ctx.globalAlpha = 1;
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot);
      drawStrawHat(ctx, 0, 0, 1, p.color);
      ctx.restore();
      break;
    }
    case 'flash': {
      ctx.globalAlpha = 1 - t * 0.5;
      starPath(ctx, x, y, p.size * (1 - t * 0.3), p.size * 0.45, p.rot);
      ctx.fillStyle = t < 0.5 ? '#fff6c2' : '#ffd84a'; ctx.fill();
      ctx.lineWidth = 1.6; ctx.strokeStyle = OUT; ctx.stroke();
      break;
    }
    case 'shell': {
      ctx.globalAlpha = t > 0.75 ? (1 - t) / 0.25 : 1;
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot);
      ctx.fillStyle = '#d9a63a'; ctx.strokeStyle = OUT; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.rect(-2, -1, 4, 2); ctx.fill(); ctx.stroke();
      ctx.restore();
      break;
    }
    case 'custom': p.drawFn(ctx, p, x, y, t); break;   // 유닛이 직접 그리는 소품
    case 'helmet': {
      ctx.globalAlpha = 1;
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot);
      drawHelmet(ctx, 0, 0, p.size, p.color);
      ctx.restore();
      break;
    }
    case 'straw': {
      ctx.globalAlpha = t > 0.7 ? (1 - t) / 0.3 : 1;
      ctx.save(); ctx.translate(x, y); ctx.rotate(p.rot);
      ctx.strokeStyle = '#a5832f'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-p.size / 2, 0); ctx.lineTo(p.size / 2, 0); ctx.stroke();
      ctx.restore();
      break;
    }
  }
  ctx.globalAlpha = 1;
}

export function drawStrawHat(ctx, x, y, s, color) {
  ctx.lineWidth = 2.5; ctx.strokeStyle = OUT; ctx.fillStyle = color;
  ctx.beginPath(); ctx.ellipse(x, y, 15 * s, 4.5 * s, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x - 8 * s, y - 1 * s);
  ctx.quadraticCurveTo(x - 8 * s, y - 12 * s, x, y - 12 * s);
  ctx.quadraticCurveTo(x + 8 * s, y - 12 * s, x + 8 * s, y - 1 * s);
  ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#b5463a'; ctx.lineWidth = 3 * s;
  ctx.beginPath(); ctx.moveTo(x - 7.5 * s, y - 4 * s); ctx.lineTo(x + 7.5 * s, y - 4 * s); ctx.stroke();
}

// 헬멧: 반원 돔 + 챙 (s = 1이면 키 48 솔져 크기)
// v(보는 방향)를 주면 챙이 그쪽으로 나옴: 정면이면 가운데가 살짝 내려오고, 뒷면이면 올라감
export function drawHelmet(ctx, x, y, s, color, v = null) {
  const c = v ? v.c : 1, n = v ? v.n : 0, R = (7.8 + 0.4 * c) * s, L = (7.8 - 0.4 * c) * s, sag = (n > 0 ? 2.2 : 0.9) * n * s;
  ctx.lineWidth = 2.4; ctx.strokeStyle = OUT; ctx.fillStyle = color; ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x - 6.4 * s, y + 0.5 * s);
  ctx.arc(x, y + 0.5 * s, 6.4 * s, Math.PI, 0);
  ctx.lineTo(x + R, y + 1.2 * s);
  ctx.lineTo(x + R, y + 2.4 * s);
  ctx.quadraticCurveTo(x, y + 2.4 * s + sag * 1.6, x - L, y + 2.4 * s);
  ctx.closePath(); ctx.fill(); ctx.stroke();
}

function starPath(ctx, x, y, r1, r2, rot) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? r2 : r1;
    const a = rot + (i / 10) * Math.PI * 2 - Math.PI / 2;
    ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  ctx.closePath();
}
