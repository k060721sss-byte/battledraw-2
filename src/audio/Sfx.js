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
const rnd = (a, b) => a + Math.random() * (b - a);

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
  s.buffer = list[(Math.random() * list.length) | 0];
  s.connect(out(x, gain)); s.start();
  return true;
}

// 로고 음성 "What If Wars": 로고 등장 때 재생. 자동재생이 막혀 있으면 첫 터치/클릭에서(로고 뜬 지 6초 안이면) 재생
import logoVoiceUrl from './logo_voice.mp3?url';
const T0 = performance.now();
let logoBuf = null, logoDone = false;
function playLogo() {
  if (logoDone || muted || !logoBuf || !ac || ac.state !== 'running') return;
  logoDone = true;
  if (performance.now() - T0 > 6000) { dlog('로고 음성 생략(6초 지남)'); return; }
  dlog('로고 음성 재생');
  const s = ac.createBufferSource(); s.buffer = logoBuf;
  s.connect(out(null, 5)); s.start();
}

// 모바일: iOS는 무음 스위치가 켜져 있으면 Web Audio를 끔 → 'playback'으로 지정하면 무음 모드에서도 남 (iOS 17+)
// 또 터치 '시작'이 아닌 '끝/클릭'에서만 소리 잠금이 풀리는 브라우저가 있어 여러 입력에서 시도하고, 빈 소리를 한 번 재생해 확실히 깨움
try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch {}
if (typeof window !== 'undefined') {
  for (const ev of ['touchend', 'click', 'keydown']) window.addEventListener(ev, (e) => unlock(e), { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ac && ac.state !== 'running') ac.resume().catch(() => {}); });
}
// 아이폰 무음 스위치 우회: 무음 <audio>를 반복 재생해 두면 오디오 세션이 '재생' 모드가 되어 Web Audio 소리도 남 (iOS 16 이하·앱 내 브라우저 포함)
let silentEl = null;
function iosUnmute() {
  try {
    if (!silentEl) {
      silentEl = document.createElement('audio');
      silentEl.setAttribute('playsinline', ''); silentEl.setAttribute('x-webkit-airplay', 'deny');
      silentEl.loop = true; silentEl.preload = 'auto';
      silentEl.addEventListener('playing', () => dlog('무음 audio 재생 시작'));
      silentEl.src = 'data:audio/wav;base64,UklGRsQPAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YaAPAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICA';
    }
    if (silentEl.paused) silentEl.play().catch((e) => dlog('무음 audio 실패 ' + e.name));
  } catch {}
}
function kick() {
  iosUnmute();
  try { const b = ac.createBuffer(1, 1, 22050), s = ac.createBufferSource(); s.buffer = b; s.connect(ac.destination); s.start(0); } catch {}
}
// 터치 때: 멈춰 있는 오디오를 깨움 (오디오 준비·소리 파일 해독은 페이지 열 때 init()에서 미리 함 — 첫 배치부터 소리 나게)
let unlockN = 0;
export function unlock(ev) {
  if (SND_DBG && unlockN++ < 6) dlog('터치 ' + (ev && ev.type || '') + ' 상태=' + (ac && ac.state));
  iosUnmute();
  if (!ac) init();
  if (!ac) return;
  if (ac.state !== 'running') ac.resume().then(playLogo).catch(() => {}); else playLogo();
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
  for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  loadSamples();
  fetch(logoVoiceUrl).then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)).then((buf) => { logoBuf = buf; dlog('로고 음성 해독 완료'); playLogo(); }).catch(() => {});
  ac.onstatechange = () => { dlog('오디오 상태 → ' + ac.state); if (ac.state === 'running') playLogo(); };
  dlog('오디오 준비 상태=' + ac.state + ' audioSession=' + (navigator.audioSession ? navigator.audioSession.type : '없음'));
}
if (typeof window !== 'undefined') init();   // 페이지 열 때 바로 준비 (브라우저가 소리는 첫 터치 전까지 멈춰둠)
export const isMuted = () => muted;
export function setMuted(m) {
  muted = m;
  try { localStorage.setItem('bd-mute', m ? '1' : '0'); } catch {}
  if (master) master.gain.setTargetAtTime(m ? 0 : VOL, ac.currentTime, 0.02);
}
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
  s.start(t0, Math.random() * 0.5); s.stop(t0 + a + dur + 0.05);
}
// 금속: 비정수배 배음 여러 개
function metal(dst, { base, dur, gain = 0.3, t = 0, ratios = [1, 2.41, 3.83, 5.29] }) {
  ratios.forEach((r, i) => tone(dst, { f0: base * r * rnd(0.99, 1.01), dur: dur / (1 + i * 0.4), type: i ? 'sine' : 'triangle', gain: gain / (1 + i * 0.7), a: 0.002, t }));
}

// ---------- 소리 목록 ----------
const PLACE_PITCH = { chicken: 900, ape: 330, soldier: 620, tanker: 440, viking: 400, dummy: 520 };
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

// 솔져 소총
export function gunshot(x) {
  if (!gate('gun', 4, 0.05)) return;
  if (sample('gun', x)) return;
  const d = out(x, 0.75);
  noise(d, { f0: 4000, f1: 900, ftype: 'bandpass', q: 0.7, dur: 0.11, gain: 0.7, a: 0.001 });
  noise(d, { f0: 8000, ftype: 'highpass', dur: 0.03, gain: 0.35, a: 0.001 });
  tone(d, { f0: 180, f1: 60, dur: 0.07, gain: 0.5, a: 0.001 });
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
