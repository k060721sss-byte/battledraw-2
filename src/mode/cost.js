// 코스트 모드: 팀마다 코스트 100 안에서 배치 (지우면 돌려받음, 전투 시작 후엔 잠금)
// 가격은 한 번 배치(클릭) 기준. 들개(3마리)·닭(7마리)도 한 번에 한 값.
export const COST_MAX = 100;
export const UNIT_COST = { soldier: 2, grenadier: 5, ballista: 11, chicken: 2, dog: 4, viking: 4, tanker: 3, ape: 10, rhino: 15, dragon: 85, soulmage: 9, eagle: 7 };

let gid = 0;

export function createCost(world, { toggleEl, barEl, paletteEl, teams, onToggle }) {
  const mode = { on: false, hidden: null };   // hidden: 온라인 대전에서 남은 코스트를 가릴 팀(상대)
  const spent = [0, 0];
  // 팔레트 아이콘 위 가격 표시 (팔레트가 다시 그려져도 유지되게 CSS로)
  const css = document.createElement('style');
  css.textContent = Object.entries(UNIT_COST).map(([id, c]) => `#palette.cost .units button[data-id="${id}"]::before{content:"${c}"}`).join('\n');
  document.head.appendChild(css);

  // 남은 코스트 = 잉크: 동그란 병 안 검은 잉크가 남은 만큼 차 있고, 가운데 숫자
  barEl.innerHTML = teams.map((t, i) => `<div class="g g${i}"><em class="lag"></em><i class="ink"></i><span class="n">${COST_MAX}</span></div>`).join('');
  const gauges = [...barEl.children].map((g) => ({ el: g, fill: g.querySelector('.ink'), lag: g.querySelector('.lag'), num: g.querySelector('.n') }));
  // 흔들림 클래스는 애니메이션이 끝나면 떼어 냄 (안 떼면 숫자가 계속 빨갛게 남음)
  for (const g of gauges) g.el.addEventListener('animationend', (e) => { if (e.target === g.el) g.el.classList.remove('no', 'spend'); });

  const price = (type) => UNIT_COST[type] ?? 0;
  const teamOf = (x) => (x < world.midX ? 0 : 1);
  // 쓴 코스트: 같은 배치 묶음(들개 3마리 등)은 한 마리라도 남아 있으면 값 전부
  function measure() {
    const seen = new Map();
    for (const u of world.units) if (!u.remove && u.costGroup && u.team != null) seen.set(u.costGroup, u);
    spent[0] = spent[1] = 0;
    for (const u of seen.values()) spent[u.team] += u.cost;
  }
  mode.left = (team) => COST_MAX - spent[team];
  mode.locked = () => mode.on && world.phase !== 'prep';
  mode.canPlace = (type, x) => {
    if (!mode.on) return true;
    if (mode.locked()) return false;
    measure();
    const t = teamOf(x);
    if (price(type) <= mode.left(t)) return true;
    const el = gauges[t].el;
    el.classList.remove('no'); void el.offsetWidth; el.classList.add('no');
    return false;
  };
  mode.tag = (units, type) => {
    if (!mode.on) return;
    const g = ++gid;
    for (const u of units) { u.costGroup = g; u.cost = price(type); }
  };
  let sig = '';
  const last = [COST_MAX, COST_MAX];
  // 잉크가 줄면: 병이 살짝 커지며 떨리고, 줄어든 만큼 회색으로 잠깐 남았다가 따라 빠짐
  function spend(g) {
    const el = g.el;
    el.classList.remove('spend'); void el.offsetWidth; el.classList.add('spend');
  }
  mode.update = () => {
    if (!mode.on) return;
    if (world.phase === 'prep') measure();
    const s = spent.join(',') + ':' + mode.hidden;
    if (s === sig) return;
    sig = s;
    gauges.forEach((g, i) => {
      const left = mode.left(i), hide = mode.hidden === i;
      g.num.textContent = hide ? '?' : left;
      // 다 썼으면(0) 윗면 물결(::before)까지 병 밖으로 완전히 내려보냄
      const k = hide ? 'translateY(0)' : left <= 0 ? 'translateY(calc(100% + 12px))' : `translateY(${(1 - left / COST_MAX) * 100}%)`;
      g.fill.style.transform = k; g.lag.style.transform = k;
      if (!hide && left < last[i]) spend(g);
      last[i] = left;
      g.el.style.opacity = hide ? '.45' : '';
    });
  };
  mode.setOn = (v) => {
    if (mode.on === v) return;
    mode.on = v;
    toggleEl.checked = v;
    document.body.classList.toggle('cost', v);
    paletteEl.classList.toggle('cost', v);
    sig = '';
    onToggle(v);
    mode.update();
  };
  toggleEl.onchange = () => mode.setOn(toggleEl.checked);
  return mode;
}
