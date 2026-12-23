// "닭 몇 마리면 고릴라를 이길까?" — 고릴라 1마리 vs 닭 100 → 200 → 150 → 140 (140마리 = 실제 100판 중 50판 승)
// BGM은 8.4초부터 잘라 씀 → 영상 2.14초 = 원곡 10.54 타격, 9.97 = 18.37 고조, 27.6 = 36.0 무음 시작(여기서 끊고 루프)
export const SEED = 3, SP = 1.3, Q = '&apes=1&nob=1&outline=1&hpbar=1';
const R = { r100: { seed: 6, q: '&n=100&cols=4' }, r200: { seed: 3, q: '&n=200&cols=8' }, r150: { seed: 3, q: '&n=150&cols=6' }, r140: { seed: 3, q: '&n=140&cols=5' } };
export const CONFIG = {
  chip: 'both', bgm: '/mnt/project-files/shorts/bgm/battle-after-battle-48s.mp3', bgmOffset: 8.4, loop: true, thin: true,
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
const L = (ko, en) => ({ ko, en });
export const SEGMENTS = [
  { id: 'a_hook', ...R.r140, frames: ramp([[9.93, 10.57, 0.3]]),
    cam: { mode: 'ape', w: 0.1, z: [{ u: 0, z: 3.2 }, { u: 1, z: 3.6 }], stiff: 10 },
    caps: [[0, 9, L('닭 몇 마리면\n고릴라를 이길까?', 'How many chickens\nbeat one gorilla?'), 'title']], shake: [[2.1, 0.3]], nochip: true },
  { id: 'b_r100', ...R.r100, frames: ramp([[2.0, 3.2, 1.0], [3.2, 18.1, 5.5], [18.1, 18.4, 0.8]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 0.3, w: 0.15 }, { u: 1, w: 0 }], z: [{ u: 0, z: 1.5 }, { u: 0.3, z: 2.6 }, { u: 1, z: 3.0 }], stiff: 9 },
    card: L('100마리', '100'), stamp: [3.85, L('고릴라 승', 'GORILLA WINS'), 'win'] },
  { id: 'c_r200', ...R.r200, frames: ramp([[2.4, 3.6, 1.0], [3.6, 12.6, 5.0], [12.6, 13.1, 0.6]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 0.35, w: 0.15 }, { u: 1, w: 0.1 }], z: [{ u: 0, z: 1.4 }, { u: 0.35, z: 2.5 }, { u: 1, z: 3.0 }], stiff: 9 },
    card: L('200마리', '200'), stamp: [3.45, L('고릴라 패배', 'GORILLA LOSES'), 'lose'] },
  { id: 'd_r150', ...R.r150, frames: ramp([[2.4, 3.6, 1.0], [3.6, 16.6, 4.0], [16.6, 18.3, 1.2]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 0.25, w: 0.15 }, { u: 1, w: 0.05 }], z: [{ u: 0, z: 1.5 }, { u: 0.25, z: 2.6 }, { u: 1, z: 3.2 }], stiff: 9 },
    card: L('150마리', '150'), caps: [[4.4, 5.5, L('…아깝게 졌어요', '…so close'), 'cap']], stamp: [5.55, L('고릴라 패배', 'GORILLA LOSES'), 'lose'] },
  { id: 'e_r140', ...R.r140, frames: ramp([[2.4, 3.6, 1.0], [3.6, 14.0, 2.0], [14.0, 18.2, 1.25], [18.2, 18.45, 0.25], { hold: 18.45, dur: 0.72 }]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 0.2, w: 0.15 }, { u: 1, w: 0.25 }], z: [{ u: 0, z: 1.5 }, { u: 0.2, z: 2.6 }, { u: 0.75, z: 3.2 }, { u: 0.92, z: 4.2 }, { u: 1, z: 4.4 }], stiff: 8 },
    card: L('140마리', '140'),
    caps: [[0.8, 4.0, L('100판 돌리면 딱 50 대 50', 'We ran it 100 times: 50/50'), 'cap'],
           [8.0, 10.7, L('체력 바닥, 닭 7마리', 'Almost dead. 7 chickens left'), 'cap'],
           [10.74, 99, L('누가 이길까요?', 'Who wins?'), 'big']] },
];
