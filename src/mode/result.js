// 잉크 모드 결과: 전멸하면 바로, 3분이 지나면 남은 유닛을 하나씩 세서 많은 쪽 승리
import { unitIcon } from '../ui/icons.js';
import * as SFX from '../audio/Sfx.js';

export const TIME_LIMIT = 180;
const KINDS = ['ape', 'rhino', 'viking', 'tanker', 'soldier', 'dog', 'chicken', 'dragon'];

export function createResult(world, { el, teams, isOn, onReplay, onEdit, onNew, onShare }) {
  const res = { frozen: false, snapshot: null };
  let state = 'idle';            // idle → fight → (wipe | count) → card
  let wait = 0, endKind = '';
  // 시간 종료 카운트
  let queues = [[], []], counted = [[], []], nums = [0, 0], stepT = 0, stepI = 0, interval = 0.1, minI = 0.05;
  let badge = new Map();         // 유닛 → { n, t(등장 시각) }
  let clock = 0;
  const icons = {};

  // Start 순간 편성 저장 (전투 영역 기준 비율 좌표 → 화면 크기가 달라도 같은 모양)
  res.capture = () => {
    const b = world.bounds, w = b.x1 - b.x0, h = b.y1 - b.y0;
    return world.units.filter((u) => u.alive && u.team != null).map((u) => ({
      type: u.type, team: u.team, nx: (u.x - b.x0) / w, ny: (u.y - b.y0) / h, g: u.costGroup, cost: u.cost,
    }));
  };
  res.onStart = () => { res.snapshot = res.capture(); state = 'fight'; };
  // 저장한 편성을 다시 배치 (배치 단계에서)
  res.restore = (snap = res.snapshot) => {
    if (!snap) return;
    const b = world.bounds, w = b.x1 - b.x0, h = b.y1 - b.y0;
    for (const s of snap) {
      const u = world.spawn(s.type, b.x0 + s.nx * w, b.y0 + s.ny * h, s.team);
      u.costGroup = s.g; u.cost = s.cost;
    }
  };

  function hideCard() { el.classList.remove('show'); el.innerHTML = ''; }
  function reset() { state = 'idle'; res.frozen = false; badge.clear(); hideCard(); countEl.classList.remove('show'); }

  // 카운트 숫자판 (화면 위쪽 가운데)
  const countEl = document.createElement('div'); countEl.id = 'count';
  const side = (t, i) => `<div class="side s${i}"><b class="dot" style="background:${t.color}"></b><span class="num"><i>0</i></span></div>`;
  countEl.innerHTML = side(teams[0], 0) + '<div class="mid">시간 종료<small>남은 유닛</small></div>' + side(teams[1], 1);
  document.body.appendChild(countEl);
  const countSides = [...countEl.querySelectorAll('.side')];
  const countNums = countSides.map((e) => e.querySelector('.num'));
  // 숫자가 아래에서 밀려 올라오며 바뀜
  const setNum = (e, n) => { e.innerHTML = `<i class="in">${n}</i>`; };

  function finishWipe() {
    const a = world.teamCount(0), b = world.teamCount(1);
    showCard(a && !b ? 0 : b && !a ? 1 : -1, '전멸');
  }
  function startCount() {
    state = 'count'; res.frozen = true; clock = 0;
    // 위에서 아래로 차례차례 (눈으로 따라가기 쉽게)
    queues = [0, 1].map((t) => world.units.filter((u) => u.alive && u.team === t).sort((p, q) => p.y - q.y));
    nums = [0, 0]; counted = [[], []]; stepI = 0; stepT = -0.8;
    const n = Math.max(queues[0].length, queues[1].length, 1);
    minI = Math.min(0.06, 1.6 / n);   // 처음엔 천천히 하나, 둘… 점점 빨라짐 (많아도 4초 남짓)
    interval = 0.26;
    countNums.forEach((e) => setNum(e, 0));
    countSides.forEach((e) => e.classList.remove('win', 'lose'));
    countEl.classList.add('show');
  }
  function tickCount(dt) {
    stepT += dt;
    while (stepT >= interval && state === 'count') {
      stepT -= interval;
      let any = false;
      for (const t of [0, 1]) {
        const u = queues[t][stepI];
        if (!u) continue;
        any = true; nums[t]++;
        badge.set(u, { n: nums[t], t: clock, team: t });
        setNum(countNums[t], nums[t]);
      }
      if (any) SFX.countTick?.(stepI);
      stepI++;
      interval = Math.max(minI, interval * 0.92);
      if (!any) {
        state = 'countDone'; wait = 0.9;
        const w = nums[0] > nums[1] ? 0 : nums[1] > nums[0] ? 1 : -1;
        if (w >= 0) { countSides[w].classList.add('win'); countSides[1 - w].classList.add('lose'); }
        endKind = w;
      }
    }
  }

  function showCard(winner, why) {
    state = 'card'; badge.clear();
    if (winner < 0) SFX.win(true);
    const t = teams[winner];
    const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const rows = [0, 1].map((ti) => {
      const chips = KINDS.map((k) => [k, world.teamCount(ti, k)]).filter(([, n]) => n)
        .map(([k, n]) => `<span><img src="${icons[k] ||= unitIcon(k, 24)}" alt="">${n}</span>`).join('');
      return `<div class="row"><b style="background:${teams[ti].color}"></b>${chips || '<em>전멸</em>'}</div>`;
    }).join('');
    el.innerHTML = `
      <div class="card">
        <div class="win">${t ? `<b style="background:${t.color}"></b>${t.name} 승리` : '무승부'}</div>
        <div class="sub">${why} · ${fmt(world.time)}</div>
        <div class="left">남은 유닛</div>${rows}
        <div class="btns"><button data-a="replay">다시 보기</button><button data-a="edit" class="ghost">편성 수정</button><button data-a="new" class="ghost">새로 그리기</button></div>
        <button data-a="share" class="share">이 대결 공유하기</button>
      </div>`;
    el.querySelector('[data-a=replay]').onclick = () => { const s = res.snapshot; reset(); onReplay(s); };
    el.querySelector('[data-a=edit]').onclick = () => { const s = res.snapshot; reset(); onEdit(s); };
    el.querySelector('[data-a=new]').onclick = () => { reset(); onNew(); };
    el.querySelector('[data-a=share]').onclick = () => onShare(res.snapshot);
    el.classList.add('show');
  }

  res.update = (dt) => {
    if (!isOn()) { if (state !== 'idle') reset(); return; }
    if (world.phase === 'prep') { if (state !== 'idle') reset(); return; }
    clock += dt;
    if (state === 'fight') {
      const a = world.teamCount(0), b = world.teamCount(1);
      if (!a || !b) { state = 'wipe'; wait = 1.6; }
      else if (world.time >= TIME_LIMIT) startCount();
    } else if (state === 'wipe') {
      if ((wait -= dt) <= 0) finishWipe();
    } else if (state === 'count') tickCount(dt);
    else if (state === 'countDone') {
      if ((wait -= dt) <= 0) { countEl.classList.remove('show'); showCard(endKind, `시간 종료 · ${nums[0]} 대 ${nums[1]}`); }
    }
  };
  // 남은 시간 (타이머 표시용). 잉크 모드가 아니면 null
  res.timeLeft = () => (isOn() ? Math.max(0, TIME_LIMIT - world.time) : null);

  // 셀 때 유닛 머리 위 번호 배지 (월드 좌표계에서 호출)
  res.draw = (ctx) => {
    if (!badge.size) return;
    ctx.save();
    ctx.translate(world.camera.ox, world.camera.oy);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const [u, bd] of badge) {
      // 톡 튀어나오며(0→1.25→1) 살짝 떠오름
      const age = clock - bd.t, k = Math.min(1, age / 0.28);
      const s = k < 0.6 ? (k / 0.6) * 1.25 : 1.25 - ((k - 0.6) / 0.4) * 0.25;
      const H = u.def.height * u.variance.scale;
      const x = u.x, y = u.y - H * (u.def.bigUnit?.y ?? 1.05) - 16 - (1 - k) * 10;
      ctx.globalAlpha = Math.min(1, k * 3);
      ctx.beginPath(); ctx.arc(x, y, 14 * s, 0, Math.PI * 2);
      ctx.fillStyle = '#fff'; ctx.fill();
      ctx.lineWidth = 3 * s; ctx.strokeStyle = teams[bd.team].color; ctx.stroke();
      ctx.fillStyle = '#1c1c1f'; ctx.font = `800 ${Math.max(1, Math.round(16 * s))}px Inter, system-ui, sans-serif`;
      ctx.fillText(bd.n, x, y + 1);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  };
  return res;
}
