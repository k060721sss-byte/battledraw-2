// 잉크 모드 결과: 전멸하면 바로, 3분이 지나면 남은 유닛을 하나씩 세서 많은 쪽 승리
import { unitIcon } from '../ui/icons.js';
import { tr } from '../lang.js';
import * as SFX from '../audio/Sfx.js';

export const TIME_LIMIT = 180;
const KINDS = ['ape', 'rhino', 'viking', 'tanker', 'soldier', 'grenadier', 'ballista', 'dog', 'chicken', 'eagle', 'dragon', 'soulmage'];

export function createResult(world, { el, teams, isOn, onReplay, onEdit, onNew, onShare, online = () => null, onNext, onLeave }) {
  const res = { frozen: false, snapshot: null };
  let state = 'idle';            // idle → fight → (wipe | count) → card
  let wait = 0, endKind = '', wipeWinner = -1;
  // 시간 종료 카운트
  let queues = [[], []], counted = [[], []], nums = [0, 0], stepT = 0, stepI = 0, interval = 0.1, minI = 0.05;
  let badge = new Map();         // 유닛 → { n, t(등장 시각) }
  let clock = 0;
  const icons = {};

  // Start 순간 편성 저장 (전투 영역 기준 비율 좌표 → 화면 크기가 달라도 같은 모양)
  res.capture = () => {
    const b = world.bounds, w = b.x1 - b.x0, h = b.y1 - b.y0;
    return world.units.filter((u) => u.alive && u.team != null && !u.wraith).map((u) => ({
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
  countEl.innerHTML = side(teams[0], 0) + `<div class="mid">${tr('시간 종료')}<small>${tr('남은 유닛')}</small></div>` + side(teams[1], 1);
  document.body.appendChild(countEl);
  const countSides = [...countEl.querySelectorAll('.side')];
  const countNums = countSides.map((e) => e.querySelector('.num'));
  // 숫자가 아래에서 밀려 올라오며 바뀜
  const setNum = (e, n) => { e.innerHTML = `<i class="in">${n}</i>`; };

  function finishWipe() { showCard(wipeWinner, 'Wipeout'); }
  function startCount() {
    state = 'count'; res.frozen = true; clock = 0;
    // 위에서 아래로 차례차례 (눈으로 따라가기 쉽게)
    queues = [0, 1].map((t) => world.units.filter((u) => u.alive && u.team === t && !u.wraith).sort((p, q) => p.y - q.y));
    nums = [0, 0]; counted = [[], []]; stepI = 0; stepT = -0.45;
    const n = Math.max(queues[0].length, queues[1].length, 1);
    minI = Math.min(0.035, 1.1 / n);   // 좌라락: 살짝 천천히 시작해서 금방 빨라짐 (많아도 2초 안쪽)
    interval = 0.11;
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
      interval = Math.max(minI, interval * 0.85);
      if (!any) {
        state = 'countDone'; wait = 1.1;
        const w = nums[0] > nums[1] ? 0 : nums[1] > nums[0] ? 1 : -1;
        if (w >= 0) { countSides[w].classList.add('win'); countSides[1 - w].classList.add('lose'); }
        endKind = w;
      }
    }
  }

  const SHARE_ICON = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M5 12.5v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
  const WORD = ['BLUE', 'RED'];
  // 결과: 카드 없이 화면 위에 큰 글씨로 (로고처럼 살짝 기울어져 튀어나옴)
  let lastWinner = -1, lastWhy = '';
  function showCard(winner, why) {
    const again = state === 'card';   // 버튼만 다시 그리는 경우 (상대가 나감)
    lastWinner = winner; lastWhy = why;
    state = 'card'; badge.clear();
    if (winner < 0 && !again) SFX.win(true);
    const t = teams[winner], on = online();
    const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const side = (ti) => {
      const chips = KINDS.map((k) => [k, world.teamCount(ti, k)]).filter(([, n]) => n)
        .map(([k, n]) => `<span><img src="${icons[k] ||= unitIcon(k, 24)}" alt="">${n}</span>`).join('');
      return `<div class="team${ti === winner ? ' w' : ''}"><b style="background:${teams[ti].color}"></b>${chips || '<em>wiped out</em>'}</div>`;
    };
    el.innerHTML = `
      <div class="res">
        <div class="head">${on ? (winner < 0 ? 'DRAW' : winner === on.myTeam ? `<span style="color:${t.color}">YOU</span> WIN` : `YOU <span style="color:${t.color}">LOSE</span>`)
          : t ? `<span style="color:${t.color}">${WORD[winner]}</span> WINS` : 'DRAW'}</div>
        <div class="sub">${why} · ${fmt(world.time)}</div>
        <div class="teams">${side(0)}<i></i>${side(1)}</div>
        <div class="btns">${on
          ? `${on.peerGone ? '' : '<button data-a="next">Next Round</button>'}<button data-a="leave" class="ghost">Leave</button>`
          : `<button data-a="replay">Rematch</button><button data-a="new" class="ghost">New Match</button><button data-a="share" class="ico" aria-label="Share" title="Share">${SHARE_ICON}</button>`}</div>
      </div>`;
    const q = (a) => el.querySelector(`[data-a=${a}]`);
    if (on) {
      if (q('next')) q('next').onclick = (e) => { e.currentTarget.disabled = true; e.currentTarget.textContent = 'Waiting…'; onNext(); };
      q('leave').onclick = () => { reset(); onLeave(); };
    } else {
      q('replay').onclick = () => { const s = res.snapshot; reset(); onReplay(s); };
      q('new').onclick = () => { reset(); onNew(); };
      q('share').onclick = () => onShare(res.snapshot);
    }
    el.classList.add('show');
  }

  // 시뮬레이션 한 스텝마다 호출: 전멸·시간 종료 판정 (프레임이 아니라 스텝 기준이라 온라인 양쪽 결과가 같음)
  res.tick = () => {
    if (state !== 'fight' || !isOn() || world.phase === 'prep') return;
    const a = world.teamCount(0), b = world.teamCount(1);
    if (!a || !b) { state = 'wipe'; wait = 1.6; wipeWinner = a ? 0 : b ? 1 : -1; }
    else if (world.time >= TIME_LIMIT) startCount();
  };
  res.hide = reset;
  Object.defineProperty(res, 'state', { get: () => state });
  // 상대가 나갔을 때 카드 버튼 갱신
  res.refresh = () => { if (state === 'card') showCard(lastWinner, lastWhy); };
  res.update = (dt) => {
    if (!isOn()) { if (state !== 'idle') reset(); return; }
    if (world.phase === 'prep') { if (state !== 'idle') reset(); return; }
    clock += dt;
    if (state === 'wipe') {
      if ((wait -= dt) <= 0) finishWipe();
    } else if (state === 'count') tickCount(dt);
    else if (state === 'countDone') {
      if ((wait -= dt) <= 0) { countEl.classList.remove('show'); showCard(endKind, `Time up · ${nums[0]} : ${nums[1]}`); }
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
      const age = clock - bd.t, k = Math.min(1, age / 0.18);
      const s = k < 0.6 ? (k / 0.6) * 1.25 : 1.25 - ((k - 0.6) / 0.4) * 0.25;
      const H = u.def.height * u.variance.scale;
      const x = u.x, y = u.y - H * (u.def.bigUnit?.y ?? 1.05) - 16 - (1 - k) * 10;
      ctx.globalAlpha = Math.min(1, k * 3);
      ctx.font = `900 ${Math.max(1, Math.round(22 * s))}px Inter, system-ui, sans-serif`;
      ctx.lineJoin = 'round'; ctx.lineWidth = 5; ctx.strokeStyle = '#fff';
      ctx.strokeText(bd.n, x, y);
      ctx.fillStyle = '#1c1c1f'; ctx.fillText(bd.n, x, y);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
  };
  return res;
}
