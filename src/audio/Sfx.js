import { nativeRandom } from '../core/rng.js';   // 그림·소리 전용 난수 (온라인 대전 결과에 영향 X)
// 효과음: Web Audio로 코드에서 직접 합성 (외부 음원 파일 없음)
// 첫 클릭/키 입력 때 AudioContext 생성 (브라우저 자동재생 정책)

// 소리 진단(주소 끝 #snd): 화면 왼쪽 위에 소리 준비 과정을 시간과 함께 표시 — 아이폰 소리 지연 원인 찾기용
const SND_DBG = typeof location !== 'undefined' && /snd/.test(location.hash + location.search);
const DT0 = typeof performance !== 'undefined' ? performance.now() : 0;
let dbgEl = null;
export function dlog(msg) {
  if (!SND_DBG) return;
  if (!dbgEl) { dbgEl = document.createElement('pre'); dbgEl.style.cssText = 'position:fixed;left:6px;top:60px;z-index:99;margin:0;padding:6px 8px;max-width:70vw;max-height:60vh;overflow:auto;font:11px/1.35 monospace;background:rgba(0,0,0,.75);color:#fff;border-radius:6px;pointer-events:none;white-space:pre-wrap'; document.body.appendChild(dbgEl); }
  dbgEl.textContent += ((performance.now() - DT0) / 1000).toFixed(2) + 's ' + msg + '\n';
}
let ac = null, master = null, noiseBuf = null;
let muted = (() => { try { return localStorage.getItem('bd-mute') === '1'; } catch { return false; } })();
let panFn = () => 0;
const VOL = 0.07;   // 2026-12-15 사용자: 효과음 너무 큼 → 0.18에서 0.07로
const rnd = (a, b) => a + nativeRandom() * (b - a);

// 녹음 소리(선택): src/audio/samples/<이름>[_번호].mp3 를 넣으면 그 소리가 합성음 대신 재생됨
// 예: gun_1.mp3, gun_2.mp3 → gunshot()에서 무작위로 하나
const SAMPLE_URLS = {};
for (const [p, url] of Object.entries(import.meta.glob('./samples/*.{mp3,ogg,wav}', { eager: true, query: '?url', import: 'default' }))) {
  const name = p.split('/').pop().replace(/\.\w+$/, '').replace(/_\d+$/, '');
  (SAMPLE_URLS[name] || (SAMPLE_URLS[name] = [])).push(url);
}
const samples = {};
// 파일은 페이지 열자마자 미리 받아둠 (첫 터치 후에 받기 시작하면 몇 초간 소리가 안 났음). 해독만 첫 터치 때
const RAW = {};
for (const urls of Object.values(SAMPLE_URLS)) for (const u of urls) RAW[u] = fetch(u).then((r) => r.arrayBuffer()).catch(() => null);
function loadSamples() {
  for (const [name, urls] of Object.entries(SAMPLE_URLS)) {
    samples[name] = [];
    for (const u of urls) RAW[u].then((b) => b && ac.decodeAudioData(b)).then((buf) => { if (buf) samples[name].push(buf); if (++decN === decTot) dlog('소리 파일 해독 완료 ' + decN + '개'); }).catch((e) => dlog('해독 실패 ' + name + ' ' + e));
  }
}
let decN = 0; const decTot = Object.values(SAMPLE_URLS).reduce((a, u) => a + u.length, 0);
// 녹음이 있으면 재생하고 true
function sample(name, x, gain = 1) {
  const list = samples[name];
  if (!SAMPLE_URLS[name]) return false;   // 녹음이 아예 없는 소리만 합성음
  if (!list || !list.length) { dlog('재생 건너뜀(해독 중) ' + name); return true; }  // 아직 디코딩 중이면 조용히 건너뜀
  if (SND_DBG && name.startsWith('place')) dlog('재생 ' + name + ' 상태=' + ac.state);
  const s = ac.createBufferSource();
  s.buffer = list[(nativeRandom() * list.length) | 0];
  s.connect(out(x, gain)); s.start();
  return true;
}

// 모바일: 터치 '시작'이 아닌 '끝/클릭'에서만 소리 잠금이 풀리는 브라우저가 있어 여러 입력에서 시도하고, 빈 소리를 한 번 재생해 확실히 깨움
if (typeof window !== 'undefined') {
  for (const ev of ['touchend', 'click', 'keydown']) window.addEventListener(ev, (e) => unlock(e), { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ac && ac.state !== 'running') ac.resume().catch(() => {}); });
}
function kick() {
  try { const b = ac.createBuffer(1, 1, 22050), s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(0); } catch {}
}
// 터치 때: 멈춰 있는 오디오를 깨움 (오디오 준비·소리 파일 해독은 페이지 열 때 init()에서 미리 함 — 첫 배치부터 소리 나게)
let unlockN = 0;
export function unlock(ev) {
  if (SND_DBG && unlockN++ < 6) dlog('터치 ' + (ev && ev.type || '') + ' 상태=' + (ac && ac.state));
  iosMediaChannel();
  if (!ac) init();
  if (!ac) return;
  if (ac.state !== 'running' && ac.state !== 'closed') ac.resume().catch(() => {});   // iOS 잠금·전화 뒤 'interrupted'도 되살림
  if (ev && (!kicked || ac.state !== 'running')) { kicked = true; kick(); }   // 실제 터치 안에서만 (페이지 열 때 호출은 효과 없음)
}
let kicked = false;
function init() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try { ac = new AC(); } catch { ac = null; return; }
  // 컴프레서로 많은 소리가 겹쳐도 깨지지 않게
  const comp = ac.createDynamicsCompressor();
  comp.threshold.value = -14; comp.knee.value = 12; comp.ratio.value = 6; comp.attack.value = 0.003; comp.release.value = 0.15;
  master = ac.createGain(); master.gain.value = muted ? 0 : VOL;
  // 고음 부담 줄이기: 저역통과 + 하이쉘프 컷 + 살짝 저음 보강, 마지막에 리미터
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 6000; lp.Q.value = 0.5;
  const hs = ac.createBiquadFilter(); hs.type = 'highshelf'; hs.frequency.value = 3000; hs.gain.value = -6;
  const ls = ac.createBiquadFilter(); ls.type = 'lowshelf'; ls.frequency.value = 180; ls.gain.value = 3;
  const lim = ac.createDynamicsCompressor();
  lim.threshold.value = -3; lim.knee.value = 0; lim.ratio.value = 20; lim.attack.value = 0.001; lim.release.value = 0.08;
  master.connect(ls); ls.connect(hs); hs.connect(lp); lp.connect(comp); comp.connect(lim); lim.connect(ac.destination);
  noiseBuf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
  const ch = noiseBuf.getChannelData(0);
  for (let i = 0; i < ch.length; i++) ch[i] = nativeRandom() * 2 - 1;
  loadSamples();
  ac.onstatechange = () => dlog('오디오 상태 → ' + ac.state);
  dlog('오디오 준비 상태=' + ac.state + ' audioSession=' + (navigator.audioSession ? navigator.audioSession.type : '없음'));
}
if (typeof window !== 'undefined') init();   // 페이지 열 때 바로 준비 (브라우저가 소리는 첫 터치 전까지 멈춰둠)
export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  try { localStorage.setItem('bd-mute', m ? '1' : '0'); } catch {}
  if (master) master.gain.setTargetAtTime(m ? 0 : VOL, ac.currentTime, 0.02);
  iosMediaChannel();
}

// 아이폰 무음 스위치를 켜도 소리 나게: Web Audio는 기본이 '벨소리' 취급이라 무음 스위치에 막힘.
// iOS 16.4+는 audioSession을 'playback'(음악·영상과 같은 취급)으로 두면 되고,
// 그보다 옛 iOS만 소리 없는 <audio>를 계속 틀어 같은 효과를 냄 (잠금 화면 재생 위젯이 떠서 꼭 필요할 때만).
// 게임 안에서 소리를 끄면 'ambient'로 내려 다른 앱 음악을 끊지 않음. 터치 안에서 불려야 하므로 모든 터치·소리 버튼 때 맞춤.
const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
let keepAlive = null;
function iosMediaChannel() {
  if (!IOS || document.hidden) return;
  if (navigator.audioSession) {
    try { navigator.audioSession.type = muted ? 'ambient' : 'playback'; } catch {}
    // 다른 사이트 안에 끼워 넣어(iframe) 열리면 audioSession이 안 먹는 경우가 있어 무음 audio도 같이 씀 (Claude 테스트 링크에서 확인)
    let framed = true; try { framed = window.top !== window; } catch {}
    if (!framed) return;
  }
  if (muted) { if (keepAlive) keepAlive.pause(); return; }
  if (!keepAlive) {
    keepAlive = new Audio(silentWav());
    keepAlive.loop = true;
    keepAlive.setAttribute('playsinline', '');
    keepAlive.setAttribute('x-webkit-airplay', 'deny');
  }
  if (keepAlive.paused) keepAlive.play().catch(() => {});
}
// 0.5초짜리 무음 WAV(8kHz·8bit)를 코드로 만듦 (파일 없음)
function silentWav() {
  const rate = 8000, n = rate / 2, b = new DataView(new ArrayBuffer(44 + n));
  const str = (o, t) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); b.setUint32(4, 36 + n, true); str(8, 'WAVEfmt ');
  b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, rate, true); b.setUint32(28, rate, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true);
  str(36, 'data'); b.setUint32(40, n, true);
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128);   // 8비트 무음 = 128
  return URL.createObjectURL(new Blob([b], { type: 'audio/wav' }));
}
['touchend', 'pointerdown', 'keydown'].forEach((t) => addEventListener(t, () => {
  iosMediaChannel();
  if (ac && ac.state !== 'running' && ac.state !== 'closed') ac.resume().catch(() => {});
}, { capture: true, passive: true }));
document.addEventListener('visibilitychange', () => {
  if (!keepAlive) return;
  if (document.hidden) keepAlive.pause(); else if (!muted) keepAlive.play().catch(() => {});
});
// 월드 x → 좌우 패닝(-1..1)
export function setPan(fn) { panFn = fn; }

// 같은 소리 동시 재생 제한: win초 안에 max개까지만
const gates = {};
function gate(name, max, win = 0.06) {
  if (!ac || muted) return false;
  const now = ac.currentTime, g = gates[name] || (gates[name] = []);
  while (g.length && now - g[0] > win) g.shift();
  if (g.length >= max) return false;
  g.push(now);
  return true;
}

function out(x, gain = 1) {
  const g = ac.createGain(); g.gain.value = gain;
  if (x != null && ac.createStereoPanner) {
    const p = ac.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, panFn(x)));
    g.connect(p); p.connect(master);
  } else g.connect(master);
  return g;
}
function env(param, t, a, peak, d) {
  param.setValueAtTime(0.0001, t);
  param.exponentialRampToValueAtTime(peak, t + a);
  param.exponentialRampToValueAtTime(0.0001, t + a + d);
}
// 음 하나: 주파수 f0→f1, 길이 dur
function tone(dst, { f0, f1 = f0, dur, type = 'sine', gain = 0.5, a = 0.004, t = 0 }) {
  const t0 = ac.currentTime + t;
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  env(g.gain, t0, a, gain, dur);
  o.connect(g); g.connect(dst);
  o.start(t0); o.stop(t0 + a + dur + 0.05);
}
// 잡음: 필터 주파수 f0→f1
function noise(dst, { f0, f1 = f0, q = 0.8, ftype = 'lowpass', dur, gain = 0.5, a = 0.002, t = 0 }) {
  const t0 = ac.currentTime + t;
  const s = ac.createBufferSource(); s.buffer = noiseBuf;
  s.playbackRate.value = rnd(0.9, 1.1);
  const f = ac.createBiquadFilter(); f.type = ftype; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t0);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
  const g = ac.createGain(); env(g.gain, t0, a, gain, dur);
  s.connect(f); f.connect(g); g.connect(dst);
  s.start(t0, nativeRandom() * 0.5); s.stop(t0 + a + dur + 0.05);
}
// 금속: 비정수배 배음 여러 개
function metal(dst, { base, dur, gain = 0.3, t = 0, ratios = [1, 2.41, 3.83, 5.29] }) {
  ratios.forEach((r, i) => tone(dst, { f0: base * r * rnd(0.99, 1.01), dur: dur / (1 + i * 0.4), type: i ? 'sine' : 'triangle', gain: gain / (1 + i * 0.7), a: 0.002, t }));
}

// ---------- 소리 목록 ----------
const PLACE_PITCH = { chicken: 900, ape: 330, soldier: 620, tanker: 440, viking: 400, dummy: 520, dragon: 230, ballista: 360, grenadier: 560, soulmage: 300, eagle: 480 };
export function place(type, x) {
  if (!gate('place', 2, 0.04)) return;
  if (sample('place_' + type, x) || (type === 'viking' && sample('place_tanker', x)) || sample('place', x)) return;
  const d = out(x, 0.7), p = (PLACE_PITCH[type] || 500) * rnd(0.97, 1.03);
  tone(d, { f0: p, f1: p * 1.6, dur: 0.07, gain: 0.35 });
  noise(d, { f0: 3000, ftype: 'bandpass', q: 1.5, dur: 0.02, gain: 0.15 });
}

// 바이킹 도끼: 휘두르는 바람 소리 / 내려찍기
export function axeSwing(x) {
  if (!gate('axeSwing', 3, 0.05)) return;
  if (sample('axe_swing', x)) return;
  const d = out(x, 0.5);
  noise(d, { f0: 500, f1: 2400, ftype: 'bandpass', q: 1.4, dur: 0.16, gain: 0.45, a: 0.04 });
}
export function axeChop(x, hit) {
  if (!gate('axeChop', 3, 0.06)) return;
  if (sample('axe_chop', x)) return;
  if (hit && sample('hit', x, 1.1)) { sample('ape_step', x, 0.6); return; }
  if (sample('ape_step', x, 0.8)) return;
  const d = out(x, 0.8);
  tone(d, { f0: 140, f1: 50, dur: 0.18, gain: 0.7, a: 0.002 });
  noise(d, { f0: 1600, f1: 300, dur: 0.12, gain: 0.5 });
}

// 고릴라 내려찍기
export function apeSlam(x, hit) {
  if (!gate('slam', 3, 0.08)) return;
  if (sample('ape_slam', x)) return;
  const d = out(x, 1);
  tone(d, { f0: 120, f1: 38, dur: 0.38, gain: 0.9, a: 0.003 });
  noise(d, { f0: 900, f1: 120, dur: 0.32, gain: 0.6 });
  if (hit) noise(d, { f0: 1400, ftype: 'bandpass', q: 1.2, dur: 0.09, gain: 0.6 });
}
// 고릴라 질주 발구름
export function apeStep(x) {
  if (!gate('apeStep', 3, 0.08)) return;
  if (sample('ape_step', x)) return;
  const d = out(x, 0.5);
  tone(d, { f0: 95, f1: 45, dur: 0.12, gain: 0.5 });
  noise(d, { f0: 500, f1: 150, dur: 0.08, gain: 0.25 });
}
// 고릴라 처치 후 분노 (으르렁)
export function apeRage(x) {
  if (!gate('rage', 1, 0.5)) return;
  if (sample('ape_rage', x)) return;
  const d = out(x, 0.6), f = ac.createBiquadFilter();
  f.type = 'lowpass'; f.frequency.value = 700; f.Q.value = 4; f.connect(d);
  tone(f, { f0: 140, f1: 85, dur: 0.45, type: 'sawtooth', gain: 0.45, a: 0.04 });
  tone(f, { f0: 147, f1: 90, dur: 0.45, type: 'sawtooth', gain: 0.35, a: 0.05 });
}

// 코뿔소: 돌진 시작 콧김 / 질주 발소리 / 들이받기
export function rhinoCharge(x) {
  if (!gate('rcharge', 1, 0.4)) return;
  if (sample('rhino_charge', x)) return;
  apeRage(x);
}
export function rhinoStep(x) {
  if (!gate('rstep', 3, 0.08)) return;
  if (sample('rhino_step', x)) return;
  apeStep(x);
}
export function rhinoRam(x, hit) {
  if (!gate('ram', 3, 0.08)) return;
  if (sample('rhino_ram', x)) return;
  apeSlam(x, hit);
}

// 드래곤 불 뿜기: 낮은 바람 소리 (부드럽게, 높은 소리 없이)
export function dragonFire(x) {
  if (!gate('dfire', 1, 0.5)) return;
  if (sample('dragon_fire', x)) return;
  const d = out(x, 0.55);
  noise(d, { f0: 300, f1: 900, ftype: 'lowpass', q: 0.7, dur: 1.0, gain: 0.5, a: 0.15 });
  noise(d, { f0: 150, f1: 400, ftype: 'lowpass', q: 0.7, dur: 0.9, gain: 0.4, a: 0.1 });
}

// 솔져 소총
export function gunshot(x) {
  if (!gate('gun', 4, 0.05)) return;
  if (sample('gun', x)) return;
  const d = out(x, 0.75);
  noise(d, { f0: 4000, f1: 900, ftype: 'bandpass', q: 0.7, dur: 0.11, gain: 0.7, a: 0.001 });
  noise(d, { f0: 8000, ftype: 'highpass', dur: 0.03, gain: 0.35, a: 0.001 });
  tone(d, { f0: 180, f1: 60, dur: 0.07, gain: 0.5, a: 0.001 });
}

// 대형 석궁: 시위 퉁 + 나무 몸통 쿵 (낮고 둔탁하게) / 시위 감기 딸깍 / 화살 박힘
export function bowShot(x) {
  if (!gate('bow', 3, 0.06)) return;
  if (sample('bow_shot', x)) return;
  const d = out(x, 0.5);
  tone(d, { f0: 150, f1: 62, dur: 0.22, type: 'triangle', gain: 0.8, a: 0.002 });
  tone(d, { f0: 320, f1: 190, dur: 0.1, type: 'triangle', gain: 0.25, a: 0.002 });
  noise(d, { f0: 1100, f1: 260, dur: 0.16, gain: 0.5 });
}
export function crankClick(x) {
  if (!gate('crank', 2, 0.09)) return;
  if (sample('bow_crank', x)) return;
  const d = out(x, 0.22);
  tone(d, { f0: 300, f1: 210, dur: 0.035, type: 'triangle', gain: 0.4, a: 0.002 });
  noise(d, { f0: 900, ftype: 'bandpass', q: 1.5, dur: 0.02, gain: 0.3 });
}
export function boltHit(x) {
  if (!gate('bolthit', 3, 0.05)) return;
  if (sample('bolt_hit', x)) return;
  const d = out(x, 0.3);
  tone(d, { f0: 130, f1: 60, dur: 0.1, gain: 0.6, a: 0.002 });
  noise(d, { f0: 800, f1: 220, dur: 0.07, gain: 0.45 });
}
// 수류탄: 던지는 바람 소리(작게) / 터지는 소리(낮고 둔탁하게)
export function grenadeThrow(x) {
  if (!gate('gthrow', 2, 0.08)) return;
  if (sample('grenade_throw', x)) return;
  noise(out(x, 0.3), { f0: 400, f1: 1300, ftype: 'bandpass', q: 1.2, dur: 0.14, gain: 0.35, a: 0.03 });
}
export function grenadeBoom(x) {
  if (!gate('gboom', 3, 0.07)) return;
  if (sample('grenade_boom', x)) return;
  const d = out(x, 0.95);
  tone(d, { f0: 125, f1: 34, dur: 0.42, gain: 0.9, a: 0.002 });
  noise(d, { f0: 1500, f1: 140, dur: 0.38, gain: 0.75 });
}

// 영혼 주술사: 영혼이 빨려 듦(짧은 한숨) / 악령 되살리기(낮게 차오르는 울림) / 혼불 쏘기·맞음
export function soulAbsorb(x) {
  if (!gate('soulin', 2, 0.09)) return;
  if (sample('soul_absorb', x)) return;
  const d = out(x, 0.32);
  noise(d, { f0: 420, f1: 1300, ftype: 'bandpass', q: 3, dur: 0.24, gain: 0.5, a: 0.09 });
  tone(d, { f0: 330, f1: 520, dur: 0.26, gain: 0.2, a: 0.06 });
}
export function soulRaise(x) {
  if (!gate('soulup', 2, 0.25)) return;
  if (sample('soul_raise', x)) return;
  const d = out(x, 0.6);
  tone(d, { f0: 58, f1: 104, dur: 0.8, type: 'triangle', gain: 0.6, a: 0.3 });
  tone(d, { f0: 174, f1: 233, dur: 0.75, gain: 0.16, a: 0.3 });
  tone(d, { f0: 185, f1: 247, dur: 0.75, gain: 0.12, a: 0.34 });
  noise(d, { f0: 200, f1: 700, ftype: 'bandpass', q: 1.5, dur: 0.75, gain: 0.35, a: 0.35 });
}
export function soulBolt(x) {
  if (!gate('soulbolt', 2, 0.1)) return;
  if (sample('soul_bolt', x)) return;
  const d = out(x, 0.25);
  tone(d, { f0: 420, f1: 230, dur: 0.18, gain: 0.35, a: 0.015 });
  noise(d, { f0: 1200, f1: 500, ftype: 'bandpass', q: 2, dur: 0.14, gain: 0.3, a: 0.02 });
}
export function soulHit(x) {
  if (!gate('soulhit', 2, 0.08)) return;
  if (sample('soul_hit', x)) return;
  tone(out(x, 0.22), { f0: 260, f1: 130, dur: 0.12, gain: 0.4, a: 0.004 });
}

// 독수리: 날갯짓 / 내리꽂는 바람 소리 / 발톱으로 채는 소리 (높은 울음소리는 넣지 않음)
export function wingFlap(x) {
  if (!gate('wingflap', 2, 0.12)) return;
  if (sample('wing_flap', x)) return;
  noise(out(x, 0.4), { f0: 260, f1: 620, ftype: 'lowpass', dur: 0.2, gain: 0.5, a: 0.05 });
}
export function eagleDive(x) {
  if (!gate('edive', 2, 0.15)) return;
  if (sample('eagle_dive', x)) return;
  noise(out(x, 0.4), { f0: 350, f1: 1100, ftype: 'bandpass', q: 1.1, dur: 0.42, gain: 0.45, a: 0.2 });
}
export function eagleGrab(x, held) {
  if (!gate('egrab', 2, 0.08)) return;
  if (sample('eagle_grab', x)) return;
  const d = out(x, 0.5);
  tone(d, { f0: held ? 150 : 190, f1: 70, dur: 0.12, gain: 0.55, a: 0.002 });
  noise(d, { f0: 1200, f1: 300, dur: 0.12, gain: 0.5 });
}

// 몸에 맞는 소리는 넣지 않음(유닛별 공격 소리로 대신, 탱커 방패는 shieldClang/shieldPing)
export function hit(x) {}
export function bulletHit(x) {}
// 들개 물기: 짧고 날카로운 딱 소리
export function bite(x, hit) {
  if (!gate('bite', 3, 0.05)) return;
  if (sample('bite', x)) return;
  const d = out(x, 0.55);
  noise(d, { f0: 2600, f1: 900, ftype: 'bandpass', q: 2, dur: 0.04, gain: 0.45 });
  if (hit) tone(d, { f0: 220, f1: 110, dur: 0.06, gain: 0.3 });
}
// 닭 쪼기: 작고 가벼운 톡 소리
export function peck(x, hit) {
  if (!gate('peck', 1, 0.14)) return;   // 닭 떼가 쪼아도 소리는 약 7번/초까지만
  if (sample('chicken_peck', x, 0.45)) return;
  const d = out(x, 0.25);
  noise(d, { f0: 3200, f1: 1800, ftype: 'bandpass', q: 3, dur: 0.025, gain: 0.35 });
  if (hit) tone(d, { f0: 520, f1: 380, dur: 0.04, gain: 0.12 });
}
// 쓰러져 땅에 닿음
export function bodyFall(x, heavy = false) {
  if (!gate('fall', 3, 0.08)) return;
  if (sample(heavy ? 'fall_heavy' : 'fall', x) || (heavy && sample('fall', x, 1.2))) return;
  const d = out(x, heavy ? 0.9 : 0.6);
  noise(d, { f0: heavy ? 500 : 700, f1: 120, dur: heavy ? 0.3 : 0.2, gain: 0.6 });
  tone(d, { f0: heavy ? 80 : 110, f1: 40, dur: heavy ? 0.28 : 0.18, gain: 0.55 });
}

// 탱커병: 방패에 총알 "팅"
export function shieldPing(x) {
  if (!gate('ping', 3, 0.05)) return;
  if (sample('shield_ping', x)) return;
  const d = out(x, 0.35);
  metal(d, { base: rnd(1700, 2100), dur: 0.18, gain: 0.3, ratios: [1, 1.48, 2.13] });
  noise(d, { f0: 5000, ftype: 'highpass', dur: 0.02, gain: 0.25 });
}
// 방패로 근접 공격 막음 "깡"
export function shieldClang(x) {
  if (!gate('clang', 2, 0.08)) return;
  if (sample('shield_clang', x)) return;
  const d = out(x, 0.75);
  metal(d, { base: rnd(420, 480), dur: 0.6, gain: 0.4 });
  noise(d, { f0: 3000, ftype: 'bandpass', q: 1, dur: 0.06, gain: 0.5 });
  tone(d, { f0: 130, f1: 60, dur: 0.12, gain: 0.4 });
}
// 방패 밀치기 "퍽"
export function bash(x) {
  if (!gate('bash', 3, 0.06)) return;
  if (sample('bash', x)) return;
  const d = out(x, 0.8);
  tone(d, { f0: 170, f1: 55, dur: 0.13, gain: 0.7 });
  noise(d, { f0: 1600, f1: 300, dur: 0.1, gain: 0.5 });
  metal(d, { base: 300, dur: 0.15, gain: 0.12 });
}
// 방패 깨짐
export function shieldBreak(x) {
  if (!gate('break', 2, 0.1)) return;
  if (sample('shield_break', x)) return;
  const d = out(x, 0.9);
  metal(d, { base: 380, dur: 0.5, gain: 0.35 });
  noise(d, { f0: 6000, f1: 1500, ftype: 'highpass', dur: 0.45, gain: 0.45 });
  noise(d, { f0: 800, f1: 150, dur: 0.2, gain: 0.5 });
  for (let i = 0; i < 4; i++) metal(d, { base: rnd(1500, 3200), dur: 0.12, gain: 0.12, ratios: [1, 1.6], t: 0.08 + i * rnd(0.05, 0.1) });
}
// 방패 버려서 바닥에 떨어짐
export function shieldDrop(x) {
  if (!gate('drop', 2, 0.1)) return;
  if (sample('shield_drop', x)) return;
  const d = out(x, 0.6);
  metal(d, { base: 260, dur: 0.35, gain: 0.25, t: 0.12 });
  noise(d, { f0: 600, f1: 150, dur: 0.15, gain: 0.4, t: 0.12 });
}
// 방패 다시 주움
export function shieldPick(x) {
  if (!gate('pick', 2, 0.1)) return;
  if (sample('shield_pick', x)) return;
  const d = out(x, 0.4);
  metal(d, { base: 700, dur: 0.15, gain: 0.2, ratios: [1, 2.4] });
}

// 승리 팡파르 / 무승부
export function win(draw) {
  if (!draw) return; // 승리 소리는 넣지 않음
  if (!gate('win', 1, 1)) return;
  if (sample(draw ? 'draw' : 'win', null)) return;
  const d = out(null, 0.5);
  if (draw) {
    tone(d, { f0: 392, dur: 0.25, type: 'triangle', gain: 0.4 });
    tone(d, { f0: 311, dur: 0.5, type: 'triangle', gain: 0.4, t: 0.25 });
    return;
  }
  const notes = [523.25, 659.25, 783.99, 1046.5];
  notes.forEach((f, i) => {
    const last = i === notes.length - 1;
    tone(d, { f0: f, dur: last ? 0.6 : 0.13, type: 'triangle', gain: 0.4, t: i * 0.11 });
    tone(d, { f0: f * 2, dur: last ? 0.4 : 0.08, type: 'sine', gain: 0.08, t: i * 0.11 });
  });
}

// 시간 종료 카운트: 하나 셀 때마다 톡 (점점 높아짐)
export function countTick(i) {
  if (!gate('count', 1, 0.03)) return;
  const d = out(null, 0.35);
  tone(d, { f0: Math.min(1600, 520 * Math.pow(1.03, i)), dur: 0.06, type: 'triangle', gain: 0.35 });
}

// ---------- 온라인 배치 중 긴장감 BGM (합성) ----------
// 낮은 드론 + 심장박동 같은 쿵쿵 + 불안한 반음 음. 남은 시간이 줄수록 박자가 빨라지고 소리가 밝아짐.
let tn = null;
export function tension(on, left01 = () => 1) {   // left01(): 남은 시간 비율 1→0
  if (!on) {
    if (!tn) return;
    const t = tn; tn = null;
    clearInterval(t.timer);
    if (ac) { const now = ac.currentTime; t.g.gain.cancelScheduledValues(now); t.g.gain.setTargetAtTime(0, now, 0.25); }
    setTimeout(() => t.nodes.forEach((n) => { try { n.stop(); } catch {} }), 1200);
    return;
  }
  if (tn || !ac) return;
  const g = ac.createGain(); g.gain.value = 0; g.connect(master);
  g.gain.setTargetAtTime(0.9, ac.currentTime, 0.8);
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220; lp.Q.value = 2; lp.connect(g);
  const nodes = [];
  // 드론: 살짝 어긋난 톱니파 둘 + 반음 위 음 하나 (불협)
  for (const [f, v] of [[55, 0.5], [55.4, 0.5], [58.27, 0.22]]) {
    const o = ac.createOscillator(), og = ac.createGain();
    o.type = 'sawtooth'; o.frequency.value = f; og.gain.value = v;
    o.connect(og); og.connect(lp); o.start(); nodes.push(o);
  }
  // 천천히 일렁이는 필터
  const lfo = ac.createOscillator(), lg = ac.createGain();
  lfo.frequency.value = 0.18; lg.gain.value = 60; lfo.connect(lg); lg.connect(lp.frequency); lfo.start(); nodes.push(lfo);
  const t = { g, lp, nodes, timer: 0 };
  let next = ac.currentTime + 0.3, beat = 0;
  t.timer = setInterval(() => {
    if (!ac || tn !== t) return;
    const k = Math.max(0, Math.min(1, left01()));
    const gap = 0.45 + 0.55 * k;                 // 박자 간격: 1초 → 0.45초
    lp.frequency.setTargetAtTime(220 + (1 - k) * 700, ac.currentTime, 0.5);
    while (next < ac.currentTime + 0.25) {
      const dt = next - ac.currentTime;
      const d = out(null, 1);
      // 쿵(낮은 북)
      tone(d, { f0: 95, f1: 42, dur: 0.22, type: 'sine', gain: 0.9, a: 0.003, t: dt });
      noise(d, { f0: 400, dur: 0.05, gain: 0.12, t: dt });
      // 두 번째 약한 박동 (심장 '쿵-쿵')
      tone(d, { f0: 80, f1: 40, dur: 0.18, type: 'sine', gain: 0.5, a: 0.003, t: dt + gap * 0.28 });
      // 4박마다 높고 불안한 음 (A–Bb 반음)
      if (beat % 4 === 2) tone(d, { f0: beat % 8 === 2 ? 440 : 466.16, dur: gap * 1.6, type: 'triangle', gain: 0.07 + (1 - k) * 0.08, a: 0.25, t: dt });
      // 시간 임박: 째깍 소리
      if (k < 0.25) tone(d, { f0: 1500, dur: 0.03, type: 'square', gain: 0.05, t: dt + gap * 0.5 });
      next += gap; beat++;
    }
  }, 100);
  tn = t;
}
