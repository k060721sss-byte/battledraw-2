import { TEAMS } from '../core/World.js';
import { unitIcon } from './icons.js';
import { tr } from '../lang.js';

// 왼쪽 아래 초간단 카운터: 유닛 아이콘 + 마릿수 (있는 종류만). 팀전이면 팀별 한 줄
const KINDS = [
  { type: 'ape', label: tr('고릴라') },
  { type: 'soldier', label: tr('솔져') },
  { type: 'ballista', label: tr('대형 석궁병') },
  { type: 'grenadier', label: tr('수류탄병') },
  { type: 'tanker', label: tr('방패병') },
  { type: 'viking', label: tr('바이킹') },
  { type: 'rhino', label: tr('코뿔소') },
  { type: 'dog', label: tr('들개') },
  { type: 'chicken', label: tr('닭') },
  { type: 'eagle', label: tr('독수리') },
  { type: 'dragon', label: tr('드래곤') },
  { type: 'soulmage', label: tr('영혼 주술사') },
  { type: 'dummy', label: tr('허수아비') },
];

export function createHud(world, showStats) {
  const el = document.getElementById('hud');
  const icons = {};
  for (const k of KINDS) icons[k.type] = unitIcon(k.type, 20);
  let sig = '';
  return function update(fps) {
    // 팀전: 팀마다 한 줄 (그 팀에 있는 종류만) / 개인전: 종류별 한 줄
    const chips = (team) => KINDS.map((k) => ({ k, n: team == null ? world.count(k.type) : world.teamCount(team, k.type) })).filter((c) => c.n);
    const lines = world.teamMode
      ? TEAMS.map((t, i) => ({ color: t.color, chips: chips(i) }))
      : [{ color: null, chips: chips(null) }];
    const s = lines.map((l) => (l.color || '') + l.chips.map((c) => c.k.type + c.n).join(',')).join('|') + (showStats ? fps : '');
    if (s === sig) return;
    sig = s;
    el.innerHTML = lines.map((l) => `<div class="row">${l.color ? `<b style="background:${l.color}"></b>` : ''}`
      + l.chips.map((c) => `<span class="chip" title="${c.k.label}"><img src="${icons[c.k.type]}" alt=""><em>${c.n}</em></span>`).join('')
      + '</div>').join('')
      + (showStats ? `<div class="fps">${fps} fps · ${tr('파티클')} ${world.particles.count}</div>` : '');
  };
}
