// 잉크 모드: 팀마다 잉크 100으로 군대를 그려 넣는다 (배치 = 잉크 소모, 지우면 돌려받음)
// 가격은 한 번 배치(클릭) 기준. 들개(3마리)·닭(5마리)도 한 번에 한 값.
export const INK_MAX = 100;
export const INK_COST = { soldier: 2, chicken: 2, dog: 4, viking: 5, tanker: 3, ape: 10, rhino: 15, dragon: 25 };

const DROP = '<svg viewBox="0 0 12 16"><path d="M6 .8C4.6 3.4 1.2 7 1.2 10.2a4.8 4.8 0 0 0 9.6 0C10.8 7 7.4 3.4 6 .8z"/></svg>';
const SEG = 10;   // 게이지 칸 수 (한 칸 = 잉크 10)

let gid = 0;

export function createInk(world, { toggleEl, barEl, paletteEl, teams, onToggle }) {
  const ink = { on: false };
  const spent = [0, 0];
  // 팔레트 아이콘 위 가격 표시 (팔레트가 다시 그려져도 유지되게 CSS로)
  const css = document.createElement('style');
  css.textContent = Object.entries(INK_COST).map(([id, c]) => `#palette.ink .units button[data-id="${id}"]::before{content:"${c}"}`).join('\n');
  document.head.appendChild(css);

  // 게이지: 파랑은 왼쪽→, 빨강은 ←오른쪽 (가운데 타이머를 사이에 두고 마주 봄)
  barEl.innerHTML = teams.map((t, i) => `<div class="g g${i}" style="--c:${t.color}"><span class="d">${DROP}</span><span class="segs">${'<i></i>'.repeat(SEG)}</span><b>${INK_MAX}</b></div>`).join('');
  const gauges = [...barEl.children].map((g) => ({ el: g, segs: [...g.querySelectorAll('.segs i')], num: g.querySelector('b') }));

  function cost(type) { return INK_COST[type] ?? 0; }
  function teamOf(x) { return x < world.midX ? 0 : 1; }
  // 배치 중 쓴 잉크: 같은 배치 묶음(들개 3마리 등)은 한 마리라도 남아 있으면 값 전부
  function measure() {
    const seen = new Map();
    for (const u of world.units) if (!u.remove && u.inkGroup && u.team != null) seen.set(u.inkGroup, u);
    spent[0] = spent[1] = 0;
    for (const u of seen.values()) spent[u.team] += u.ink;
  }
  ink.left = (team) => INK_MAX - spent[team];
  // 전투가 시작되면 배치·지우기 잠금
  ink.locked = () => ink.on && world.phase !== 'prep';
  ink.canPlace = (type, x) => {
    if (!ink.on) return true;
    if (ink.locked()) return false;
    measure();
    const t = teamOf(x);
    if (cost(type) <= ink.left(t)) return true;
    flash(t);
    return false;
  };
  ink.tag = (units, type) => {
    if (!ink.on) return;
    const g = ++gid;
    for (const u of units) { u.inkGroup = g; u.ink = cost(type); }
  };
  function flash(t) {
    const el = gauges[t].el;
    el.classList.remove('no'); void el.offsetWidth; el.classList.add('no');
  }
  let sig = '';
  ink.update = () => {
    if (!ink.on) return;
    if (world.phase === 'prep') measure();
    const s = spent.join(',');
    if (s === sig) return;
    sig = s;
    gauges.forEach((g, i) => {
      const left = ink.left(i);
      g.num.textContent = left;
      g.segs.forEach((seg, k) => seg.style.setProperty('--f', Math.max(0, Math.min(1, (left - k * (INK_MAX / SEG)) / (INK_MAX / SEG)))));
    });
  };
  ink.setOn = (v) => {
    if (ink.on === v) return;
    ink.on = v;
    toggleEl.checked = v;
    document.body.classList.toggle('ink', v);
    paletteEl.classList.toggle('ink', v);
    sig = '';
    onToggle(v);
    ink.update();
  };
  toggleEl.onchange = () => ink.setOn(toggleEl.checked);
  return ink;
}
