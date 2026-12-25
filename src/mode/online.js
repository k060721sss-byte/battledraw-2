// 온라인 대전 (코스트 모드): 방 코드 / 아무나 매칭 → 서로 안 보이게 배치(제한 시간) → 배치 교환 → 같은 시드로 각자 시뮬레이션
// 전투 중엔 아무것도 주고받지 않음: 같은 배치 + 같은 시드 + 결정론 수학(core/rng.js)이면 두 화면이 똑같이 흘러감.
import { createMatcher } from '../net/match.js';
import { installDeterminism, uninstallDeterminism, seed as seedRng, simRun } from '../core/rng.js';
import { resetUnitIds } from '../units/Unit.js';
import { resetDodgeIds } from '../ai/Dodge.js';
import { COST_MAX, UNIT_COST } from './cost.js';
import { toast } from './share.js';
import { tr, trf } from '../lang.js';
import { DEFS } from '../units/defs.js';
import { TIME_LIMIT } from './result.js';
import * as SFX from '../audio/Sfx.js';

const PROTO = 3;          // 양쪽 버전이 다르면 결과가 갈리므로 매칭 거절
// 유닛 수치까지 지문으로: 배포가 바뀌는 사이 옛 버전(캐시)과 새 버전이 붙으면 전투가 갈림
const VERSION = (() => {
  const src = JSON.stringify([PROTO, DEFS, UNIT_COST, COST_MAX, TIME_LIMIT]);
  let h = 2166136261;
  for (let i = 0; i < src.length; i++) { h ^= src.charCodeAt(i); h = Math.imul(h, 16777619); }
  return PROTO + '-' + (h >>> 0).toString(36);
})();
const PREP_TIME = 60;     // 배치 제한 시간(초)
const HB = 2000, GONE_AFTER = 20000;
const HASH_EVERY = 120;   // 스텝마다 전투 상태 지문 비교 (어긋나면 기록만)
const KNOWN = new Set(Object.keys(UNIT_COST));

export function createOnline({ world, cost, result, teams, nativeArena, setArena, onEnter, onExit, onFight }) {
  const S = {
    active: false, state: 'off',   // off | menu | searching | prep | ready | fight | result
    m: null, role: null, myTeam: 0, round: 0, seed: 0, arena: null,
    prepEnd: 0, myList: null, oppList: null, peerGot: 0, lastPeer: 0, hbT: 0,
    wantAgain: false, peerAgain: false, peerGone: false, step: 0, hashes: new Map(),
    // 레디 취소: n = 내 레디 번호(누를 때마다 +1), undo = 취소 답을 기다리는 번호(0이면 없음), readyAt = 레디 누른 시각
    // oppN / oppUndone = 받아 둔 상대 레디 번호 / 상대가 취소한 마지막 번호
    n: 0, undo: 0, readyAt: 0, oppN: 0, oppUndone: 0,
  };

  // ---------- UI ----------
  const panel = document.createElement('div'); panel.id = 'onl-panel';
  document.body.appendChild(panel);
  const bar = document.createElement('div'); bar.id = 'onl-bar';
  bar.innerHTML = '<b class="dot"></b><span class="who"></span><button type="button" class="x" aria-label="Leave">Leave</button>';
  document.body.appendChild(bar);
  bar.querySelector('.x').onclick = () => { if (S.state === 'fight' && !S.peerGone && !confirm(tr('대전을 나갈까요?'))) return; leave(); };
  const status = document.createElement('div'); status.id = 'onl-status';
  document.body.appendChild(status);
  function syncBar() { bar.classList.toggle('off', S.links === 0); }
  const setStatus = (t) => { status.textContent = t ? tr(t) : ''; status.classList.toggle('show', !!t); };

  function show(html) { panel.innerHTML = `<div class="card">${html}</div>`; panel.classList.add('show'); }
  function hide() { panel.classList.remove('show'); panel.innerHTML = ''; }

  function menu(err) {
    S.state = 'menu';
    show(`
      <div class="ttl">Online <em>Cost Battle</em></div>
      <p class="desc">${trf('코스트 {n} · 서로 안 보이게 {s}초 배치 후 전투', { n: COST_MAX, s: PREP_TIME })}</p>
      <button data-a="random" class="pri">${tr('아무나 매칭')}</button>
      <button data-a="host">${tr('방 만들기')}</button>
      <form class="join"><input inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="${tr('방 코드 4자리')}" aria-label="${tr('방 코드')}"><button>${tr('입장')}</button></form>
      <p class="err">${err ? tr(err) : ''}</p>
      <button data-a="close" class="ghost">${tr('닫기')}</button>`);
    const q = (a) => panel.querySelector(`[data-a=${a}]`);
    q('random').onclick = () => start('random');
    q('host').onclick = () => start('host');
    q('close').onclick = () => close();
    const f = panel.querySelector('form'), inp = f.querySelector('input');
    inp.oninput = () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 4); };
    f.onsubmit = (e) => { e.preventDefault(); if (inp.value.length === 4) start('join', inp.value); else inp.focus(); };
  }
  function waiting(title, sub, extra = '') {
    show(`<div class="spin"></div><div class="ttl sm">${tr(title)}</div>${sub ? `<p class="desc">${tr(sub)}</p>` : ''}${extra}<button data-a="cancel" class="ghost">${tr('취소')}</button>`);
    panel.querySelector('[data-a=cancel]').onclick = () => { closeMatcher(); menu(); };
  }

  async function ensureMatcher() {
    if (S.m) return S.m;
    const m = await createMatcher({ onCount: (n) => { S.links = n; syncBar(); } });
    const nat = nativeArena();
    m.info = { v: VERSION, w: Math.round(nat.w), h: Math.round(nat.h) };
    S.m = m;
    m.on('msg', onMsg);
    m.on('gone', peerGone);
    return m;
  }
  function closeMatcher() { if (S.m) { S.m.close(); S.m = null; } }

  async function start(kind, code) {
    S.state = 'searching';
    waiting('연결 중…');
    let m;
    try { m = await ensureMatcher(); } catch { if (S.state === 'searching') menu('서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요'); return; }
    if (S.state !== 'searching') return;
    m.on('match', onMatch);
    m.on('fail', (msg) => { closeMatcher(); menu(msg); });
    if (kind === 'random') {
      waiting('상대 찾는 중…', '다른 사람이 들어오면 바로 시작해요');
      m.random();
      window.gtag?.('event', 'online_search');
    } else if (kind === 'host') {
      const c = await m.host();
      if (!c || S.state !== 'searching') return;
      const link = `${location.origin}${location.pathname}#room=${c}`;
      waiting('친구를 기다리는 중', '이 코드를 알려주세요', `<div class="code">${c}</div><button data-a="copy">${tr('초대 링크 복사')}</button>`);
      panel.querySelector('[data-a=copy]').onclick = async () => {
        if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: 'What If Wars', text: trf('방 코드 {c} · 같이 붙자!', { c }), url: link }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
        try { await navigator.clipboard.writeText(link); toast('링크를 복사했어요'); } catch { prompt(tr('링크를 복사하세요'), link); }
      };
      window.gtag?.('event', 'online_host');
    } else {
      waiting(trf('방 {c} 들어가는 중…', { c: code }));
      m.join(code);
      window.gtag?.('event', 'online_join');
    }
  }

  // ---------- 매칭 성공 ----------
  function onMatch({ role, info }) {
    S.role = role; S.myTeam = role === 'host' ? 0 : 1;
    S.round = 0; S.myList = null; S.peerGone = false; S.goneKind = null; S.lastPeer = performance.now();
    if (role === 'host') {
      if (!info || info.v !== VERSION) { S.m.send({ t: 'old' }); closeMatcher(); menu('상대 게임 버전이 달라요. 새로고침 후 다시 시도해 주세요'); return; }
      const nat = nativeArena();
      S.arena = { w: Math.max(400, Math.min(Math.round(nat.w), info.w)), h: Math.max(300, Math.min(Math.round(nat.h), info.h)) };
      enter();
      newRound();
    } else {
      enter();
      waiting('상대와 연결됨', '곧 시작해요');
    }
    window.gtag?.('event', 'online_match');
  }
  function enter() {
    S.active = true;
    installDeterminism();
    onEnter();
    bar.querySelector('.who').innerHTML = `<span class="l">ONLINE · </span>${tr(S.myTeam === 0 ? '나 = 파랑' : '나 = 빨강')}`;
    bar.querySelector('.dot').style.background = teams[S.myTeam].color;
    bar.classList.add('show');
    cost.hidden = 1 - S.myTeam;
  }

  function newRound() {
    S.round++; S.seed = (Math.random() * 4294967296) >>> 0;
    S.wantAgain = S.peerAgain = false;
    S.m.send({ t: 'round', r: S.round, seed: S.seed, arena: S.arena, prep: PREP_TIME, v: VERSION });
    startRound();
  }
  function startRound() {
    hide(); result.hide();
    setArena(S.arena);
    world.clear(); world.phase = 'prep';
    S.oppList = null; S.peerGot = 0; S.step = 0; S.hashes.clear();
    S.n = S.undo = S.oppN = S.oppUndone = 0;
    S.wantAgain = S.peerAgain = false;
    // 지난 판 내 배치를 다시 놓아둠
    if (S.myList) for (const u of S.myList) { const n = world.spawn(u.type, u.x, u.y, S.myTeam); n.costGroup = u.g; n.cost = UNIT_COST[u.type]; }
    S.state = 'prep';
    S.prepEnd = performance.now() + PREP_TIME * 1000;
    setStatus('');
    toast(S.myTeam === 0 ? '왼쪽(파랑)에 몰래 배치하세요' : '오른쪽(빨강)에 몰래 배치하세요');
  }

  // 내 배치 확정 → 보냄
  function ready() {
    if (S.state !== 'prep') return;
    S.myList = capture();
    S.state = 'ready'; S.n++; S.peerGot = 0; S.readyAt = performance.now();
    sendReady();
    setStatus(S.oppList ? '' : '상대 기다리는 중…');
    maybeFight();
  }
  const sendReady = () => S.m && S.m.send({ t: 'ready', r: S.round, n: S.n, units: S.myList });
  // 레디 취소: 상대가 '아직 전투 전'이라고 답해야 풀림. 혼자 풀면 그 사이 상대가 레디해서 한쪽만 전투를 시작할 수 있음
  const canUnready = () => S.state === 'ready' && !S.undo && !S.oppList && !S.peerGone && performance.now() < S.prepEnd;
  function unready() {
    if (!canUnready()) return;
    S.undo = S.n;
    sendUndo();
  }
  const sendUndo = () => S.m && S.m.send({ t: 'undo', r: S.round, n: S.undo });
  function onUndo(m) {   // 상대의 취소 요청
    if (m.r !== S.round) return;
    const late = m.n > S.oppUndone && (S.state === 'fight' || S.state === 'result');   // 이미 그 배치로 전투 시작함
    if (!late && m.n > S.oppUndone) {
      S.oppUndone = m.n;
      if (S.oppN <= m.n) S.oppList = null;
      setStatus(S.state === 'ready' ? '상대 기다리는 중…' : '');
      toast('상대가 배치를 수정하고 있어요');
    }
    S.m.send({ t: 'undone', r: S.round, n: m.n, ok: !late });
  }
  function onUndone(m) {   // 내 취소 요청의 답
    if (m.r !== S.round || !S.undo || m.n !== S.undo) return;
    S.undo = 0;
    if (!m.ok) { maybeFight(); return; }
    S.state = 'prep';
    setStatus(S.oppList ? '상대 준비 완료!' : '');
  }
  function capture() {
    const out = [];
    for (const u of world.units) if (u.alive && !u.remove && u.team === S.myTeam && KNOWN.has(u.type)) out.push({ type: u.type, x: u.x, y: u.y, g: u.costGroup || 0 });
    return out;
  }
  // 받은 배치 정리: 양쪽이 똑같은 규칙으로 (위치를 자기 진영·전투 영역 안으로, 코스트 초과분 버림)
  function sanitize(list, team) {
    const a = S.arena, mid = a.w / 2, out = [], seen = new Map();
    let spent = 0;
    for (const u of Array.isArray(list) ? list.slice(0, 400) : []) {
      if (!u || !KNOWN.has(u.type) || !Number.isFinite(u.x) || !Number.isFinite(u.y)) continue;
      const g = Number.isFinite(u.g) ? u.g : 0;
      if (!seen.has(g)) {
        if (spent + UNIT_COST[u.type] > COST_MAX) { seen.set(g, false); continue; }
        spent += UNIT_COST[u.type]; seen.set(g, true);
      } else if (!seen.get(g)) continue;
      let x = Math.max(0, Math.min(a.w, u.x)), y = Math.max(0, Math.min(a.h, u.y));
      x = team === 0 ? Math.min(x, mid - 2) : Math.max(x, mid + 2);
      out.push({ type: u.type, x, y, g });
    }
    return out;
  }
  function maybeFight() {
    if (S.state !== 'ready' || S.undo || !S.oppList) return;
    const lists = [null, null];
    lists[S.myTeam] = sanitize(S.myList, S.myTeam);
    lists[1 - S.myTeam] = sanitize(S.oppList, 1 - S.myTeam);
    setStatus('');
    // 양쪽이 완전히 같은 출발점에서: 유닛 번호·난수·시계·소품까지 초기화 후 같은 순서로 생성
    world.clear(); world.byType = {}; world.clock = 0; world.camera.amp = 0;
    resetUnitIds(); resetDodgeIds(); seedRng(S.seed);
    simRun(() => {
      for (const t of [0, 1]) for (const u of lists[t]) {
        const n = world.spawn(u.type, u.x, u.y, t);
        n.costGroup = (t + 1) * 100000 + u.g; n.cost = UNIT_COST[u.type];
      }
    });
    world.start(); result.onStart(); onFight();
    S.state = 'fight'; S.step = 0;
    window.gtag?.('event', 'online_fight');
  }

  // ---------- 메시지 ----------
  function onMsg(m) {
    S.lastPeer = performance.now();
    if (S.peerGone && S.goneKind === 'lost' && S.active) {   // 끊긴 줄 알았던 상대가 돌아옴 (앱 전환·망 전환)
      S.peerGone = false; S.goneKind = null; toast('상대가 다시 연결됐어요'); result.refresh();
    }
    if (m.t === 'round' && S.role === 'guest') {
      if (!(m.r > S.round)) return;
      if (m.v && m.v !== VERSION) { S.m.send({ t: 'old' }); closeMatcher(); exit(); menu('상대 게임 버전이 달라요. 새로고침 후 다시 시도해 주세요'); return; }
      S.round = m.r; S.seed = m.seed >>> 0; S.arena = m.arena;
      startRound();
      if (typeof m.prep === 'number') S.prepEnd = performance.now() + m.prep * 1000;
    } else if (m.t === 'ready') {
      if (m.r !== S.round || S.oppList || m.n <= S.oppUndone) return;
      S.oppList = m.units; S.oppN = m.n;
      if (S.state === 'ready') maybeFight(); else if (S.state === 'prep') setStatus('상대 준비 완료!');
    } else if (m.t === 'undo') {
      onUndo(m);
    } else if (m.t === 'undone') {
      onUndone(m);
    } else if (m.t === 'hb') {
      S.peerGot = m.got || 0;
      // 상대가 내 배치를 아직 못 받았으면 다시 보냄
      if (m.r === S.round && S.myList && !S.undo && (S.state === 'ready' || S.state === 'fight' || S.state === 'result') && S.peerGot < S.round) sendReady();
      if (S.role === 'host' && m.r < S.round) S.m.send({ t: 'round', r: S.round, seed: S.seed, arena: S.arena, prep: Math.max(5, (S.prepEnd - performance.now()) / 1000), v: VERSION });
      if (m.again && S.state === 'result') onAgain();
    } else if (m.t === 'again') {
      onAgain();
    } else if (m.t === 'h') {
      const mine = S.hashes.get(m.s);
      if (m.r === S.round && mine != null && mine !== m.h) desync(m.s);
      else if (m.r === S.round) S.hashes.set('p' + m.s, m.h);
    } else if (m.t === 'old') {
      closeMatcher(); exit(); menu('상대 게임 버전이 달라요. 새로고침 후 다시 시도해 주세요');
    }
  }
  function onAgain() {
    if (S.peerAgain) return;
    S.peerAgain = true;
    if (S.role === 'host' && S.wantAgain) newRound();
  }
  let desynced = false;
  function desync(step) {
    if (desynced) return;
    desynced = true;
    console.warn('[online] 전투 상태가 상대와 달라졌어요 (step ' + step + ')');
    window.gtag?.('event', 'online_desync', { step });
  }
  // kind: 'bye'(나가기 누름) | 'lost'(하트비트 끊김) | 'suspect'(브로커 하나에서 유언 → 확인만)
  function peerGone(kind) {
    if (!S.active || S.peerGone) return;
    if (kind === 'suspect') { S.lastPeer = Math.min(S.lastPeer, performance.now() - GONE_AFTER + 6000); return; }
    const lost = kind === 'lost';
    S.peerGone = true; S.goneKind = kind;
    if (S.state === 'fight' || S.state === 'result') {
      toast(lost ? '상대와 연결이 끊겼어요 (전투는 계속돼요)' : '상대가 나갔어요');
      result.refresh();   // 카드의 Next Round 버튼 숨김
      return;
    }
    closeMatcher();   // 배치 중에 끊기면 판을 접고 처음으로 (새 매칭은 새 연결로)
    exit();
    menu(lost ? '상대와 연결이 끊겼어요' : '상대가 나갔어요');
  }

  // ---------- 매 프레임 ----------
  function update() {
    if (!S.active) return;
    const now = performance.now();
    SFX.tension(S.state === 'prep' || S.state === 'ready', () => Math.max(0, (S.prepEnd - now) / (PREP_TIME * 1000)));   // 배치 중 긴장감 BGM
    if (S.state === 'prep' && now >= S.prepEnd) ready();   // 시간 끝: 놓은 그대로 확정
    if (S.state === 'fight' && result.state === 'card') S.state = 'result';
    if (S.m && S.goneKind !== 'bye' && now - S.hbT > HB) {   // 끊긴 것 같아도 계속 보냄 (상대가 돌아오면 서로 다시 이어짐)
      S.hbT = now;
      S.m.send({ t: 'hb', r: S.round, got: S.oppList ? S.round : 0, again: S.wantAgain });
      if (S.undo) sendUndo();   // 답이 유실됐으면 다시 물어봄
    }
    if (!S.peerGone && now - S.lastPeer > GONE_AFTER && !document.hidden) peerGone('lost');
  }
  document.addEventListener('visibilitychange', () => { if (!document.hidden) S.lastPeer = Math.max(S.lastPeer, performance.now() - GONE_AFTER / 2); });

  // 전투 한 스텝 뒤 (main 루프에서): 지문 비교
  function onStep() {
    if (S.state !== 'fight' && S.state !== 'result') return;
    S.step++;
    if (S.step % HASH_EVERY) return;
    let h = 0, i = 1;
    for (const u of world.units) { h = (h * 31 + Math.round(u.x * 16) * 7 + Math.round(u.y * 16) * 13 + Math.round((u.hp || 0) * 16) + i++) % 2147483647; }
    S.hashes.set(S.step, h);
    const p = S.hashes.get('p' + S.step);
    if (p != null && p !== h) desync(S.step);
    if (S.m && S.goneKind !== 'bye') S.m.send({ t: 'h', r: S.round, s: S.step, h });
  }

  function next() {
    if (S.peerGone) return;
    S.wantAgain = true;
    S.m.send({ t: 'again', r: S.round });
    if (S.role === 'host' && S.peerAgain) newRound();
  }
  function leave() {
    closeMatcher();
    exit();
    hide();
  }
  function exit() {
    if (!S.active) return;
    S.active = false; S.state = 'off';
    bar.classList.remove('show'); setStatus('');
    cost.hidden = null;
    SFX.tension(false);
    result.hide();
    uninstallDeterminism();
    setArena(null);
    world.clear();
    onExit();
  }
  function open() { if (S.active) return; menu(); }
  function close() { closeMatcher(); hide(); S.state = 'off'; }

  // 상대 진영 가림막 (배치 중), 월드 좌표계
  function drawOverlay(ctx) {
    if (!S.active) return;
    const b = world.bounds, opp = 1 - S.myTeam, mid = world.midX;
    // 전투 영역 바깥은 살짝 어둡게 + 경계선 (두 기기 중 작은 화면 크기로 맞춘 영역)
    {
      const pad = 26;
      ctx.save();
      ctx.fillStyle = 'rgba(60,50,30,.06)';
      ctx.beginPath(); ctx.rect(-1e4, -1e4, 2e4, 2e4); ctx.rect(b.x0 - pad, b.y0 - pad * 2.2, b.x1 - b.x0 + pad * 2, b.y1 - b.y0 + pad * 3.2);
      ctx.fill('evenodd');
      ctx.restore();
    }
    if (S.state !== 'prep' && S.state !== 'ready') return;
    const x0 = opp === 1 ? mid : mid - 1e4, x1 = opp === 1 ? mid + 1e4 : mid;
    ctx.save();
    ctx.translate(world.camera.ox, world.camera.oy);
    // 빗금 대신: 아주 옅은 안개 + 중앙선 점선만 (화면이 답답하지 않게)
    ctx.fillStyle = 'rgba(232,226,212,.28)';
    ctx.fillRect(x0, -1e4, x1 - x0, 2e4);
    ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = 2; ctx.setLineDash([10, 10]);
    ctx.beginPath(); ctx.moveTo(mid, b.y0 - 40); ctx.lineTo(mid, b.y1 + 40); ctx.stroke();
    ctx.setLineDash([]);
    const cx = opp === 1 ? (mid + b.x1) / 2 : (b.x0 + mid) / 2, cy = (b.y0 + b.y1) / 2;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '800 64px Inter, system-ui, sans-serif';
    ctx.fillStyle = teams[opp].color;
    ctx.fillText(S.oppList ? 'READY' : '?', cx, cy - 34);
    ctx.font = '700 28px Inter, system-ui, sans-serif'; ctx.fillStyle = '#4a4a52';
    ctx.fillText(tr(S.oppList ? '상대 준비 완료' : '상대 배치 중…'), cx, cy + 30);
    ctx.restore();
  }

  return {
    get active() { return S.active; },
    get state() { return S.state; },
    get myTeam() { return S.myTeam; },
    get peerGone() { return S.peerGone; },
    open, update, onStep, drawOverlay, next, leave,
    ready, unready,
    // 배치·지우기 가능? (배치 중 + 내 진영)
    canEdit: (x) => S.state === 'prep' && x >= world.bounds.x0 - 20 && x <= world.bounds.x1 + 20 && (x < world.midX ? 0 : 1) === S.myTeam,
    showReady: () => S.state === 'prep' && world.teamCount(S.myTeam) > 0,
    // 레디 직후 잠깐은 숨김 (더블탭으로 바로 풀리지 않게)
    showUnready: () => canUnready() && performance.now() - S.readyAt > 600,
    prepLeft: () => (S.state === 'prep' || S.state === 'ready') ? Math.max(0, (S.prepEnd - performance.now()) / 1000) : null,
    joinCode(code) { open(); start('join', code); },
    get debug() { return { step: S.step, hashes: S.hashes, desynced, round: S.round, seed: S.seed }; },
  };
}
