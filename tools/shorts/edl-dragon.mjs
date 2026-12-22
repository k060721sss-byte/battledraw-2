// "닭 몇 마리면 드래곤을 이길까?" — 드래곤 1 vs 닭 1 → 100 → 1,000 → …
// 대사(TTS): 1 한 마리. / 100 백 마리. / tail 불을 뿜고, 꼬리로 쓸어버려요. / 1000 천 마리! / fly 날아올랐다가, 그대로 착지해요. / hook 닭 몇 마리면 드래곤을 이길까요? / who 누가 이길까요?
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
export const SEGMENTS = [
  { id: 'b_r1', vo: [[0.1, '1']], q: '&n=1', frames: ramp([[1.9, 2.7, 1.0], [2.7, 6.2, 1.3]]),
    cam: { mode: 'ape', w: 0.35, z: [{ u: 0, z: 1.7 }, { u: 1, z: 1.9 }], stiff: 9 },
    card: L('1마리', '1'), stamp: [2.9, WIN, 'win'] },
  { id: 'c_r100', vo: [[0.1, '100'], [0.9, 'tail']], q: '&n=100', frames: ramp([[4.4, 6.25, 1.0], [6.25, 6.65, 0.35], [6.65, 11.2, 2.0], [12.9, 14.4, 1.5]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.5 }, { u: 0.3, w: 0.25 }, { u: 1, w: 0.2 }], z: [{ u: 0, z: 1.9 }, { u: 0.35, z: 2.7 }, { u: 1, z: 2.3 }], stiff: 9 },
    card: L('100마리', '100'),
    caps: [[0.9, 3.0, L('불 뿜고, 꼬리로 쓸고', 'Fire first. Then the tail'), 'cap']],
    shake: [[2.3, 0.3]], stamp: [5.6, WIN, 'win'] },
  { id: 'd_r1000', vo: [[0.1, '1000'], [2.2, 'fly']], q: '&n=1000', frames: ramp([[4.6, 6.1, 1.5], [6.1, 6.6, 0.5], [6.6, 9.9, 2.0], [9.9, 10.8, 0.6], [10.8, 12.0, 2.0], [20.0, 21.4, 2.0], [25.9, 27.4, 1.5]]),
    cam: { mode: 'ape', w: [{ u: 0, w: 0.4 }, { u: 0.25, w: 0.1 }, { u: 1, w: 0.1 }], z: [{ u: 0, z: 1.3 }, { u: 0.3, z: 2.1 }, { u: 0.6, z: 1.9 }, { u: 1, z: 2.2 }], stiff: 9 },
    card: L('1,000마리', '1,000'),
    caps: [[2.2, 3.8, L('날아올랐다가', 'It takes off...'), 'cap'], [3.8, 5.4, L('닭 위로 착지', '...and lands on them'), 'cap']],
    shake: [[4.6, 0.35]], stamp: [6.8, WIN, 'win'] },
];
