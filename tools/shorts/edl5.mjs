// "코뿔소 돌진 한 번에 몇 명이 날아갈까?" — 코뿔소 1 vs 가만히 선 병사 대열(3줄), 1 → 9 → 24 → 45명
// 실제 게임 결과: 1명 → 1, 3줄×3 → 3, 3줄×8 → 8, 3줄×15 → 9 (돌진 거리 끝). 박기 전까지 정속, 박는 순간부터 슬로 (사용자 지정)
// BGM 2.62초부터: 1·9·24명 판 박는 순간이 원곡 6.32 / 10.54 / 14.35 타격에 맞음
export const SEED = 1, SP = 0.32, Q = '&big=rhino&small=soldier&still=1&outline=1&tossK=1.7&bx=600';
const R = { r1: { q: '&n=1&cols=1' }, r9: { q: '&n=9&cols=3' }, r24: { q: '&n=24&cols=8' }, r45: { q: '&n=45&cols=15' } };
export const CONFIG = {
  chip: 'toss', bgm: '/mnt/project-files/shorts/bgm/battle-after-battle-48s.mp3', bgmOffset: 2.62, loop: true, thin: true,
};
const FPS = 60;
function ramp(parts) {
  const out = [];
  for (const p of parts) {
    if (p.hold != null) { for (let i = 0; i < Math.round(p.dur * FPS); i++) out.push(p.hold); continue; }
    const [g0, g1, r] = p, n = Math.round(((g1 - g0) / r) * FPS);
    for (let i = 0; i < n; i++) out.push(g0 + (i / n) * (g1 - g0));
  }
  return out;
}
const L = (ko, en, intl) => (intl === undefined ? { ko, en } : { ko, en, intl });
const hitFx = (t) => ({ shake: [[t, 0.35]], punch: [t] });
export const SEGMENTS = [
  { id: 'a_hook', vo: [[0.05, 'rc_hook']], ...R.r45, frames: ramp([[0.6, 3.05, 1.0]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.42 }, { u: 1, w: 0.4 }], dy: -40, z: [{ u: 0, z: 1.45 }, { u: 1, z: 2.0 }], stiff: 8 },
    caps: [[0, 9, L('코뿔소 돌진 한 번에\n몇 명이 날아갈까?', 'How many people fly\nfrom ONE rhino charge?', '@title_rc'), 'title']], nochip: true },
  { id: 'b_r1', vo: [[0.15, 'rc_1']], ...R.r1, frames: ramp([[1.9, 3.15, 1.0], [3.15, 3.85, 0.25], [3.85, 4.3, 1.0]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 0.3, w: 0.5 }, { u: 1, w: 0.3 }], dy: -110, z: [{ u: 0, z: 2.3 }, { u: 0.28, z: 2.7 }, { u: 1, z: 2.5 }], stiff: 8 },
    card: L('1명', '1'), ...hitFx(1.25) },
  { id: 'c_r9', vo: [[0.15, 'rc_9']], ...R.r9, frames: ramp([[2.2, 3.12, 1.0], [3.12, 3.9, 0.3], [3.9, 4.3, 1.0]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 1, w: 0.35 }], dy: -110, z: [{ u: 0, z: 2.1 }, { u: 0.25, z: 2.5 }, { u: 1, z: 2.3 }], stiff: 8 },
    card: L('9명', '9'), ...hitFx(0.92) },
  { id: 'd_r24', vo: [[0.15, 'rc_24']], ...R.r24, frames: ramp([[2.2, 3.1, 1.0], [3.1, 4.6, 0.4], [4.6, 5.0, 1.0]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 1, w: 0.3 }], dy: -120, z: [{ u: 0, z: 1.8 }, { u: 0.2, z: 2.2 }, { u: 1, z: 2.0 }], stiff: 7 },
    card: L('24명', '24'), ...hitFx(0.9) },
  { id: 'e_r45', vo: [[0.15, 'rc_45'], [7.7, 'rc_end']], ...R.r45, frames: ramp([[1.4, 3.05, 1.0], [3.05, 4.5, 0.25], [4.5, 5.3, 1.0], { hold: 5.3, dur: 2.0 }]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 0.16, w: 0.4 }, { u: 1, w: 0.2 }], dy: -130, z: [{ u: 0, z: 1.6 }, { u: 0.16, z: 2.1 }, { u: 0.75, z: 1.9 }, { u: 1, z: 1.75 }], stiff: 6 },
    card: L('45명', '45'), ...hitFx(1.65),
    caps: [[7.6, 99, L('현실이면\n몇 명까지 뚫을까요?', 'In real life,\nhow many could it plow through?', '@who'), 'end']] },
];
