import { TEAMS } from '../core/World.js';

// 종류가 늘어도 깔끔하도록: 상단 한 줄 요약 바(세그먼트) + 클릭하면 펼쳐지는 목록
const KINDS = [
  { type: 'ape', label: '고릴라', color: '#7a5c3e' },
  { type: 'soldier', label: '솔져', color: '#4a6b8a' },
  { type: 'tanker', label: '방패병', color: '#6a7a4e' },
  { type: 'viking', label: '바이킹', color: '#a0523d' },
  { type: 'rhino', label: '코뿔소', color: '#8e8a86' },
  { type: 'dummy', label: '허수아비', color: '#9a9a9a' },
];

export function createHud(world, showStats) {
  const el = document.getElementById('hud');
  el.innerHTML = `<div class="bar"><span class="tot"></span><div class="seg"></div><span class="chev">▾</span></div><div class="list"></div>`;
  const tot = el.querySelector('.tot'), seg = el.querySelector('.seg'), list = el.querySelector('.list');
  el.querySelector('.bar').onclick = () => el.classList.toggle('open');
  let sig = '';
  return function update(fps) {
    const groups = world.teamMode
      ? TEAMS.map((t, i) => ({ name: t.name, color: t.color, n: world.teamCount(i), sub: KINDS.map((k) => [k.label, world.teamCount(i, k.type)]).filter(([, n]) => n).map(([l, n]) => `${l} ${n}`).join(' · ') }))
      : KINDS.map((k) => ({ name: k.label, color: k.color, n: world.count(k.type), sub: '' })).filter((g) => g.n);
    const total = groups.reduce((a, g) => a + g.n, 0);
    const s = groups.map((g) => g.name + g.n).join() + (showStats ? fps : '');
    if (s === sig) return;
    sig = s;
    tot.textContent = total ? `${total}` : '—';
    seg.innerHTML = total ? groups.filter((g) => g.n).map((g) => `<i style="flex:${g.n};background:${g.color}"></i>`).join('') : '<i style="flex:1;background:#ddd7c6"></i>';
    list.innerHTML = groups.map((g) => `<div class="row"><b style="background:${g.color}"></b><span>${g.name}</span><em>${g.n}</em>${g.sub ? `<small>${g.sub}</small>` : ''}</div>`).join('')
      + (showStats ? `<div class="fps">${fps} fps · 파티클 ${world.particles.count}</div>` : '');
  };
}
