// 고릴라 vs 닭 100 숏츠 장면표 (시드 고정 실제 전투, 결과: 고릴라 승 · 체력 8%)
export const SEED = 4, SP = 1.3;
const FPS = 60;
// parts: [g0, g1, rate] 구간을 rate배속으로, 또는 { hold: g, dur } 정지
function ramp(parts) {
  const out = [];
  for (const p of parts) {
    if (p.hold != null) { for (let i = 0; i < Math.round(p.dur * FPS); i++) out.push(p.hold); continue; }
    const [g0, g1, r] = p, n = Math.round(((g1 - g0) / r) * FPS);
    for (let i = 0; i < n; i++) out.push(g0 + (i / n) * (g1 - g0));
  }
  return out;
}
const rev = (g0, g1, dur) => { const n = Math.round(dur * FPS), o = []; for (let i = 0; i < n; i++) o.push(g0 + (i / (n - 1)) * (g1 - g0)); return o; };
// cap: [시작초, 끝초, 텍스트, 스타일]  (세그먼트 안 시간)
export const SEGMENTS = [
  { id: '01_hook', frames: ramp([[7.05, 7.8, 0.4], { hold: 7.8, dur: 0.15 }, [7.8, 8.05, 0.4]]),
    cam: { mode: 'ape', z: [{ u: 0, z: 3.23 }, { u: 0.7, z: 3.91 }, { u: 1, z: 3.57 }], dy: 10 },
    caps: [[0, 9, '고릴라 1마리\nvs 닭 100마리', 'title'], [0.4, 9, '누가 이길까요?', 'cap']], shake: [[1.9, 0.25]] },
  { id: '02_rewind', frames: rev(0, 8.05, 0.8), reverse: true,
    cam: { mode: 'ape', w: 0.45, z: 1.19, stiff: 30 }, fx: 'rewind' },
  { id: '03_ape', frames: ramp([[0.6, 2.4, 0.8]]),
    cam: { mode: 'ape', z: [{ u: 0, z: 3.78 }, { u: 1, z: 3.24 }], dx: 70, dy: 5, stiff: 10 },
    caps: [[0.15, 9, '체력만 닭의 23배,\n고릴라', 'cap']], tag: 'ape' },
  { id: '04_chick', frames: ramp([[0.35, 0.95, 0.5], [0.95, 3.0, 1.0]]),
    cam: { mode: 'chick', z: [{ u: 0, z: 8 }, { u: 0.36, z: 7.4 }, { u: 0.62, z: 1.05 }, { u: 1, z: 1.0 }], w: [{ u: 0, w: 0 }, { u: 0.36, w: 0 }, { u: 0.62, w: 1 }, { u: 1, w: 1 }], dy: -10, stiff: 14 },
    caps: [[0.1, 1.3, '한 대 맞으면 끝나는 닭', 'cap'], [1.3, 9, '대신, 100마리예요', 'cap']], punch: [1.3] },
  { id: '05_clash', frames: ramp([[2.9, 4.05, 1.0], [4.05, 4.4, 0.3], [4.4, 5.6, 1.0]]),
    cam: { mode: 'ape', w: 0.35, z: [{ u: 0, z: 2.08 }, { u: 0.45, z: 3.2 }, { u: 1, z: 2.72 }], stiff: 8 },
    caps: [[1.4, 9, '첫 내려찍기!\n…그런데 겨우 2마리', 'cap']] },
  { id: '06_swarm', frames: ramp([[5.6, 7.55, 1.0], [7.55, 7.86, 0.3], { hold: 7.86, dur: 0.3 }, [7.86, 8.4, 0.5], [8.4, 9.9, 1.0]]),
    cam: { mode: 'ape', w: 0.15, z: [{ u: 0, z: 2.4 }, { u: 0.5, z: 3.36 }, { u: 0.62, z: 4.0 }, { u: 1, z: 2.88 }], stiff: 8 },
    caps: [[0, 1.6, '닭들이 도망가지 않아요', 'cap'], [1.6, 3.3, '순식간에 사방이\n닭으로 둘러싸였어요', 'cap'], [3.3, 9, '한 방에 20마리!', 'big']], shake: [[3.0, 0.3]] },
  { id: '07_grind', frames: ramp([[9.9, 16.8, 1.6]]),
    cam: { mode: 'ape', w: 0.1, z: [{ u: 0, z: 2.88 }, { u: 1, z: 3.52 }], stiff: 6 },
    caps: [[0, 2.2, '그래도 계속 달려들어요', 'cap'], [2.2, 9, '고릴라 체력이 바닥나요', 'cap']] },
  { id: '08_final', frames: ramp([[16.8, 20.35, 1.1], [20.35, 20.65, 0.2], [20.65, 21.0, 0.6]]),
    cam: { mode: 'ape', w: 0.2, z: [{ u: 0, z: 3.3 }, { u: 0.55, z: 3.75 }, { u: 0.8, z: 4.35 }, { u: 1, z: 4.05 }], stiff: 8 },
    caps: [[1.9, 3.3, '남은 닭은 이제 3마리', 'cap'], [3.3, 9, '고릴라 체력 5%', 'cap']] },
  { id: '09_win', frames: ramp([[21.0, 22.5, 0.6]]), hold: true,
    cam: { mode: 'ape', z: [{ u: 0, z: 4.05 }, { u: 1, z: 4.35 }] }, win: 0.5 },
  { id: '10_logo', dur: 2.6 },
];
