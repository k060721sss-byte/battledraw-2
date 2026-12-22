// "닭 몇 마리면 고릴라를 이길까?" v2 — 고릴라 1마리 vs 닭 1 → 10 → 100 → 200 → 140 (140마리 = 실제 100판 중 50판 승)
// BGM은 8.4초부터 잘라 씀 → 영상 2.14초 = 원곡 10.54 타격, 9.97 = 18.37 고조, 27.6 = 36.0 무음 시작(여기서 끊고 루프)
export const SEED = 3, SP = 1.3, Q = '&apes=1&nob=1&outline=1&hpbar=1';
const R = { r1: { seed: 2, q: '&n=1&cols=1' }, r10: { seed: 3, q: '&n=10&cols=1' }, r100: { seed: 6, q: '&n=100&cols=4' }, r200: { seed: 3, q: '&n=200&cols=8' }, r140: { seed: 3, q: '&n=140&cols=5' } };
export const CONFIG = {
  chip: 'both', bgm: '/mnt/project-files/shorts/bgm/battle-after-battle-48s.mp3', bgmOffset: 4.3, loop: true, thin: true,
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
export const SEGMENTS = [
  { id: 'a_hook', vo: [[0, 'hook']], ...R.r140, frames: ramp([[9.93, 10.57, 0.3]]),
    cam: { mode: 'ape', w: 0.1, z: [{ u: 0, z: 3.2 }, { u: 1, z: 3.6 }], stiff: 10 },
    caps: [[0, 9, L('닭 몇 마리면\n고릴라를 이길까?', 'How many chickens\nbeat one gorilla?', '@title'), 'title']], shake: [[2.1, 0.3]], nochip: true },
  { id: 'b_r1', vo: [[0.4, '1']], ...R.r1, frames: ramp([[1.7, 2.95, 1.0], [2.95, 3.2, 0.3], [3.2, 3.5, 1.0]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 0.5, w: 0.5 }, { u: 1, w: 0.2 }], z: [{ u: 0, z: 2.6 }, { u: 0.55, z: 3.6 }, { u: 1, z: 3.4 }], stiff: 9 },
    card: L('1마리', '1'), stamp: [1.95, L('고릴라 승', 'GORILLA WINS', '@icon'), 'win'], shake: [[1.5, 0.25]] },
  { id: 'c_r10', vo: [[0.3, '10'], [0.9, 'ape'], [3.0, 'chk']], ...R.r10, frames: ramp([[2.4, 3.5, 1.0], [3.5, 3.75, 0.3], [3.75, 5.15, 1.0], [5.15, 5.35, 0.35], [5.35, 9.1, 2.0]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 0.2, w: 0.2 }, { u: 1, w: 0.1 }], z: [{ u: 0, z: 2.4 }, { u: 0.2, z: 3.4 }, { u: 0.6, z: 3.8 }, { u: 1, z: 3.4 }], stiff: 9 },
    card: L('10마리', '10'),
    caps: [[1.15, 2.6, L('고릴라: 내려찍기 한 방에 여러 마리', 'Gorilla: one slam hits many', null), 'cap'], [2.6, 4.4, L('닭: 달라붙어서 조금씩 쪼기', 'Chickens: tiny pecks, all at once', null), 'cap']],
    stamp: [5.3, L('고릴라 승', 'GORILLA WINS', '@icon'), 'win'] },
  { id: 'd_r100', vo: [[0.3, '100'], [4.3, '100w']], ...R.r100, frames: ramp([[2.6, 3.3, 1.0], [3.3, 10.3, 2.0], [16.0, 18.4, 2.0]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 0.2, w: 0.15 }, { u: 1, w: 0 }], z: [{ u: 0, z: 1.6 }, { u: 0.2, z: 2.6 }, { u: 1, z: 3.0 }], stiff: 9 },
    card: L('100마리', '100'), stamp: [4.9, L('고릴라 승', 'GORILLA WINS', '@icon'), 'win'] },
  { id: 'e_r200', vo: [[0.3, '200'], [4.4, '200l']], ...R.r200, frames: ramp([[2.6, 3.6, 1.0], [3.6, 11.6, 2.0], [11.6, 13.1, 0.9]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 0.2, w: 0.15 }, { u: 1, w: 0.05 }], z: [{ u: 0, z: 1.4 }, { u: 0.2, z: 2.5 }, { u: 1, z: 3.1 }], stiff: 9 },
    card: L('200마리', '200'), caps: [[4.4, 6.4, L('200마리는 무리였어요', 'Way too many', null), 'cap']], stamp: [6.4, L('고릴라 패배', 'GORILLA LOSES', '@icon'), 'lose'] },
  { id: 'f_r140', vo: [[0.35, 'mid'], [5.6, '7'], [8.0, 'who']], ...R.r140, frames: ramp([[2.4, 3.6, 1.0], [3.6, 8.0, 2.0], [12.6, 18.2, 1.4], [18.2, 18.45, 0.25], { hold: 18.45, dur: 0.9 }]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 0.2, w: 0.15 }, { u: 1, w: 0.25 }], z: [{ u: 0, z: 1.5 }, { u: 0.2, z: 2.6 }, { u: 0.75, z: 3.2 }, { u: 0.92, z: 4.2 }, { u: 1, z: 4.4 }], stiff: 8 },
    card: L('140마리', '140'),
    caps: [[0.8, 4.9, L('100마리 승, 200마리 패\n140마리면?', '100 won. 200 lost.\n140?', '@hist'), 'cap'],
           [5.6, 8.0, L('체력 바닥, 닭 7마리', 'Almost dead. 7 chickens left', null), 'cap'],
           [8.0, 99, L('누가 이길까요?', 'Who wins?', '@who'), 'big']] },
];
