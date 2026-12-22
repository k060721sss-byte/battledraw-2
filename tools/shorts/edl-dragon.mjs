// "닭 몇 마리면 드래곤을 이길까?" — 드래곤 1 vs 닭 1 → 100 → 1,000 → …
// 대사(TTS, 커스텀 보이스 Midnight Storyteller 1)는 자막과 같음. 파일 이름 = <언어>_<id>.wav
export const SEED = 1000, SP = 1, Q = '';
export const CONFIG = { page: 'dragon.html', boss: 'dragon', chip: 'both', loop: true, thin: true };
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
const WIN = L('드래곤 승', 'DRAGON WINS');
const R10K = '&n=10000';   // 시드 1000: 36.4초에 닭 승(79마리 남음) → 36.2초에서 끊음. 결과는 영상에서 말하지 않음
export const SEGMENTS = [
  { id: 'a_hook', vo: [[0.05, 'hook']], q: R10K, nochip: true, frames: ramp([[9.9, 10.5, 0.25]]),
    cam: { mode: 'ape', w: 0, z: [{ u: 0, z: 1.5 }, { u: 1, z: 1.8 }], stiff: 10 }, fx_at: [[0, 'place_dragon', 1]],
    caps: [[0, 9, L('닭 몇 마리면\n드래곤을 이길까?', 'How many chickens\nbeat one dragon?'), 'title']] },
  { id: 'b_r1', vo: [[0.1, '1'], [1.9, '1b']], q: '&n=1', frames: ramp([[1.9, 2.7, 1.0], [2.7, 6.2, 1.3]]),
    cam: { mode: 'ape', w: 0.35, z: [{ u: 0, z: 1.7 }, { u: 1, z: 1.9 }], stiff: 9 },
    card: L('1마리', '1'), fx_at: [[0, 'place_chicken', 1], [1.8, 'fx_wah', 0.8]],
    caps: [[1.9, 2.9, L('네, 치킨 됐고요', 'And... dinner is ready'), 'cap']], stamp: [2.9, WIN, 'win'] },
  { id: 'c_r100', vo: [[0.1, '100'], [2.5, 'tail']], q: '&n=100', frames: ramp([[4.4, 6.25, 1.0], [6.25, 6.65, 0.35], [6.65, 11.2, 2.0], [12.9, 14.4, 1.5]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 0.3, w: 0.25 }, { u: 1, w: 0.2 }], z: [{ u: 0, z: 1.9 }, { u: 0.35, z: 2.7 }, { u: 1, z: 2.3 }], stiff: 9 },
    card: L('100마리', '100'), fx_at: [[0, 'place_chicken', 1]],
    caps: [[0.8, 2.3, L('이번엔 다르겠죠?', 'Better odds, right?'), 'cap'], [2.5, 4.8, L('꼬리 한 방에\n42마리 퇴근', 'One tail swipe\n42 chickens gone'), 'cap']],
    shake: [[2.3, 0.3]], stamp: [5.6, WIN, 'win'] },
  { id: 'd_r1000', vo: [[0.1, '1000'], [4.4, 'fly']], q: '&n=1000', frames: ramp([[4.6, 6.1, 1.5], [6.1, 6.6, 0.5], [6.6, 9.9, 2.0], [9.9, 10.8, 0.6], [10.8, 12.0, 2.0], [20.0, 21.4, 2.0], [25.9, 27.4, 1.5]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.4 }, { u: 0.25, w: 0.1 }, { u: 1, w: 0.1 }], z: [{ u: 0, z: 1.3 }, { u: 0.3, z: 2.1 }, { u: 0.6, z: 1.9 }, { u: 1, z: 2.2 }], stiff: 9 },
    card: L('1,000마리', '1,000'), fx_at: [[0, 'place_chicken', 1.3], [4.25, 'fx_boing', 1]],
    caps: [[1.0, 2.8, L('이건 이기겠는데?', 'Surely now?'), 'cap'], [4.4, 6.3, L('아니, 거길 왜 깔고 앉아', 'Dude, he just sat on them'), 'cap']],
    shake: [[4.2, 0.35]], stamp: [6.8, WIN, 'win'] },
  { id: 'e_r10k', vo: [[0.1, '10k'], [3.5, 'end'], [6.9, 'low'], [9.5, 'who']], q: R10K,
    frames: ramp([[3.6, 6.6, 1.5], [9.4, 16.2, 2.0], [24.3, 27.3, 2.0], [33.4, 35.4, 1.2], [35.4, 36.2, 0.35], { hold: 36.2, dur: 0.9 }]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.35 }, { u: 0.15, w: 0.1 }, { u: 1, w: 0.05 }], z: [{ u: 0, z: 1.0 }, { u: 0.2, z: 1.7 }, { u: 0.55, z: 1.6 }, { u: 0.75, z: 2.3 }, { u: 1, z: 2.8 }], stiff: 9 },
    card: L('10,000마리', '10,000'), fx_at: [[0, 'place_chicken', 1.5], [0.05, 'fx_thud', 1]],
    caps: [[0.9, 3.2, L('1,000마리까진 전패\n10,000마리면?', '1,000 lost.\n10,000?'), 'cap'], [3.5, 5.6, L('닭이... 끝이 없어요', 'They just keep coming'), 'cap'],
           [6.9, 9.3, L('어? 드래곤 체력 바닥', 'Wait. The dragon is almost dead'), 'cap'], [9.5, 99, L('누가 이길까요?', 'Who wins?'), 'big']] },
];
