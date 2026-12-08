import { TEAMS } from '../core/World.js';

const KINDS = [
  { type: 'ape', label: '고릴라' },
  { type: 'soldier', label: '솔져' },
  { type: 'tanker', label: '탱커병' },
  { type: 'viking', label: '바이킹' },
  { type: 'dummy', label: '허수아비' },
];
const FONT = '"Inter", system-ui, -apple-system, sans-serif';

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// 왼쪽 아래 팀별 카운터 (밝은 카드, 얇은 선)
export function drawCounter(ctx, world, h, fps, showStats = true) {
  const rows = !world.teamMode
    ? KINDS.map((k) => ({ name: k.label, color: '#8a8a93', n: world.count(k.type), detail: '' })).filter((r) => r.n)
    : TEAMS.map((t, i) => ({
    ...t, n: world.teamCount(i),
    detail: KINDS.map((k) => [k.label, world.teamCount(i, k.type)]).filter(([, n]) => n).map(([l, n]) => `${l} ${n}`).join(' · '),
  }));
  ctx.save();
  ctx.font = `500 12px ${FONT}`;
  let w = 150;
  if (!rows.length) rows.push({ name: '유닛 없음', color: '#d0d0d6', n: 0, detail: '' });
  for (const r of rows) w = Math.max(w, 64 + ctx.measureText(r.detail).width + 16);
  const x = 14, rh = 40, hh = rows.length * rh + 26, y = h - 14 - hh;
  ctx.shadowColor = 'rgba(0,0,0,0.06)'; ctx.shadowBlur = 12; ctx.shadowOffsetY = 2;
  roundRect(ctx, x, y, w, hh, 10); ctx.fillStyle = '#fff'; ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.strokeStyle = '#e6e6e9'; ctx.lineWidth = 1; ctx.stroke();
  rows.forEach((r, i) => {
    const ry = y + 10 + i * rh;
    ctx.fillStyle = r.color; ctx.beginPath(); ctx.arc(x + 16, ry + 11, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#1c1c1f'; ctx.font = `600 13px ${FONT}`; ctx.textBaseline = 'middle';
    ctx.fillText(r.name, x + 28, ry + 11);
    ctx.textAlign = 'right'; ctx.fillText(String(r.n), x + w - 14, ry + 11); ctx.textAlign = 'left';
    ctx.fillStyle = '#8a8a93'; ctx.font = `500 11.5px ${FONT}`;
    ctx.fillText(r.detail || '—', x + 28, ry + 28);
  });
  ctx.fillStyle = '#b0b0b8'; ctx.font = `500 10.5px ${FONT}`;
  if (showStats) ctx.fillText(`${fps} fps · 파티클 ${world.particles.count}`, x + 14, y + hh - 10);
  ctx.restore();
}
