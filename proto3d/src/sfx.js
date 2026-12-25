// 2D판 효과음을 그대로 씀. 카메라에서 멀수록 작게, 같은 소리는 겹침 제한.
const N = ['ape_rage', 'ape_slam', 'ape_step', 'gun', 'fall', 'fall_heavy', 'bash'];
let ac, out, buf = {}, last = {}; export const S = { on: true, cam: null };
export function init() {
  if (ac) return ac.resume();
  try {
    ac = new (window.AudioContext || window.webkitAudioContext)(); const c = ac.createDynamicsCompressor(); out = ac.createGain(); out.gain.value = 0.7; out.connect(c); c.connect(ac.destination);
    for (const n of N) fetch(`./sfx/${n}.mp3`).then((r) => r.arrayBuffer()).then((b) => ac.decodeAudioData(b)).then((b) => (buf[n] = b)).catch(() => {});
  } catch { ac = null; }
}
export function play(n, x, z, vol = 1, gap = 0.04, rate = 1) {
  if (!ac || !S.on || !buf[n] || !S.cam) return; const t = ac.currentTime; if (t - (last[n] || 0) < gap) return;
  const c = S.cam.position, dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, c.y, dz), v = vol / (1 + (d / 16) ** 1.6); if (v < 0.02) return; last[n] = t;
  const e = S.cam.matrixWorld.elements, s = ac.createBufferSource(), g = ac.createGain(), p = ac.createStereoPanner();
  s.buffer = buf[n]; s.playbackRate.value = rate * (0.92 + Math.random() * 0.16); g.gain.value = v; p.pan.value = Math.max(-0.8, Math.min(0.8, (dx * e[0] + dz * e[2]) / (d + 4)));
  s.connect(g); g.connect(p); p.connect(out); s.start();
}
