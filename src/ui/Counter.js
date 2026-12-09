import { TEAMS } from '../core/World.js';
import { unitIcon } from './icons.js';

// 왼쪽 아래 초간단 카운터: 유닛 아이콘 + 마릿수 (있는 종류만). 팀전이면 파랑·빨강 수를 나란히
const KINDS = [
  { type: 'ape', label: '고릴라' },
  { type: 'soldier', label: '솔져' },
  { type: 'tanker', label: '방패병' },
  { type: 'viking', label: '바이킹' },
  { type: 'rhino', label: '코뿔소' },
  { type: 'dummy', label: '허수아비' },
];

export function createHud(world, showStats) {
  const el = document.getElementById('hud');
  const icons = {};
  for (const k of KINDS) icons[k.type] = unitIcon(k.type, 20);
  let sig = '';
  return function update(fps) {
    const rows = KINDS.map((k) => ({
      k,
      n: world.teamMode ? [world.teamCount(0, k.type), world.teamCount(1, k.type)] : [world.count(k.type)],
    })).filter((r) => r.n.some((v) => v));
    const s = rows.map((r) => r.k.type + r.n.join(',')).join('|') + (showStats ? fps : '');
    if (s === sig) return;
    sig = s;
    el.innerHTML = rows.map((r) => `<div class="row" title="${r.k.label}"><img src="${icons[r.k.type]}" alt="">`
      + (world.teamMode
        ? `<em style="color:${TEAMS[0].color}">${r.n[0]}</em><span>:</span><em style="color:${TEAMS[1].color}">${r.n[1]}</em>`
        : `<em>${r.n[0]}</em>`) + '</div>').join('')
      + (showStats ? `<div class="fps">${fps} fps · 파티클 ${world.particles.count}</div>` : '');
  };
}
