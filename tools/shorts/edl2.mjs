// 고릴라 2 vs 닭 300 숏츠 장면표 (시드 고정 실제 전투: 한 마리 14.8초에 쓰러짐, 남은 한 마리가 닭 110마리를 혼자 이김)
// BGM(Battle After Battle 48s) 타격 지점: 2.14 / 6.32 / 10.54 / 18.37 / 36~39.7 무음 / 39.68 마지막 타격
export const SEED = 10, SP = 1.3, Q = '&apes=2&n=300&cols=10';
export const CONFIG = {
  chip: 'both',
  win: ['고릴라 승리', '혼자 남아 닭 300마리 전멸'],
  cta: ['현실이면 진짜\n고릴라가 이길까요?', '이 싸움, 직접 붙여보세요'],
  bgm: '/mnt/project-files/shorts/bgm/battle-after-battle-48s.mp3',
  title: ['고릴라 2마리\nvs 닭 300마리', '누가 이길까요?'],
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
const rev = (g0, g1, dur) => { const n = Math.round(dur * FPS), o = []; for (let i = 0; i < n; i++) o.push(g0 + (i / (n - 1)) * (g1 - g0)); return o; };
export const SEGMENTS = [
  { id: 'a_hook', frames: ramp([[6.72, 7.37, 0.3], [7.37, 7.6, 0.35]]),
    cam: { mode: 'pair', w: 0.15, z: [{ u: 0, z: 2.6 }, { u: 0.75, z: 3.0 }, { u: 1, z: 2.8 }], stiff: 10 },
    caps: [[0, 9, 'T0', 'title'], [0.4, 9, 'T1', 'cap']], shake: [[2.17, 0.3]], nochip: true },
  { id: 'b_rewind', frames: rev(0, 7.6, 0.5), reverse: true, cam: { mode: 'pair', w: 0.4, z: 1.0, stiff: 30 }, fx: 'rewind', nochip: true },
  { id: 'c_stage', stage: true, frames: ramp([[0, 3.0, 1]]),
    cam: { mode: 'fixed', stiff: 60,
      x: [{ u: 0, x: 220 }, { u: 0.36, x: 220 }, { u: 0.47, x: 1180 }, { u: 0.8, x: 1560 }, { u: 1, x: 1150 }],
      y: [{ u: 0, y: 650 }, { u: 1, y: 650 }],
      z: [{ u: 0, z: 3.0 }, { u: 0.36, z: 2.6 }, { u: 0.47, z: 1.15 }, { u: 0.8, z: 1.0 }, { u: 1, z: 0.52 }] },
    punch: [0.38, 0.9], caps: [[1.7, 9, '닭은… 300마리', 'big']] },
  { id: 'd_charge', frames: ramp([[0.9, 2.5, 0.7]]),
    cam: { mode: 'pair', z: [{ u: 0, z: 2.0 }, { u: 1, z: 2.2 }], dx: 90, stiff: 8 },
    caps: [[0.2, 9, '고릴라 둘이 돌진!', 'cap']] },
  { id: 'e_flock', frames: ramp([[1.5, 3.1, 1.0]]),
    cam: { mode: 'ape', w: 1, z: [{ u: 0, z: 1.25 }, { u: 1, z: 1.45 }], dx: -140, stiff: 6 },
    caps: [[0.1, 9, '닭 떼도 몰려와요', 'cap']] },
  { id: 'f_clash', frames: ramp([[3.3, 3.65, 1.03], [3.65, 3.95, 0.3], [3.95, 6.0, 1.0]]),
    cam: { mode: 'pair', w: 0.3, z: [{ u: 0, z: 1.7 }, { u: 0.25, z: 2.5 }, { u: 1, z: 2.2 }], stiff: 8 },
    caps: [[0.34, 1.6, '쾅!', 'big'], [1.6, 9, '주변 닭까지 튕겨나가요', 'cap']], shake: [[0.34, 0.35]] },
  { id: 'g_siege', frames: ramp([[6.0, 10.8, 1.0]]),
    cam: { mode: 'pair', w: 0.2, z: [{ u: 0, z: 2.2 }, { u: 1, z: 2.6 }], stiff: 6 },
    caps: [[0, 2.4, '사방에서 달라붙어요', 'cap'], [2.4, 9, '한 방에 수십 마리씩 날아가는데…', 'cap']] },
  { id: 'h_down', frames: ramp([[12.8, 14.8, 1.0], { hold: 14.8, dur: 0.35 }, [14.8, 15.1, 0.6]]),
    cam: { mode: 'b', w: 0.1, z: [{ u: 0, z: 2.6 }, { u: 0.8, z: 3.3 }, { u: 1, z: 3.2 }], stiff: 8 },
    caps: [[1.95, 9, '고릴라 한 마리가 쓰러졌어요', 'cap']], punch: [2.0] },
  { id: 'i_alone', frames: ramp([[15.1, 29.6, 0.982]]),
    cam: { mode: 'ape', w: 0.15, z: [{ u: 0, z: 2.3 }, { u: 0.7, z: 2.5 }, { u: 1, z: 3.0 }], stiff: 5 },
    caps: [[0.2, 3.6, '이제 혼자서 닭 110마리', 'cap'], [6.0, 9.0, '그래도 물러서지 않아요', 'cap'], [11.0, 14.8, '닭도 얼마 안 남았어요', 'cap']] },
  { id: 'j_last', frames: ramp([[29.6, 31.3, 0.462], { hold: 31.3, dur: 0.3 }, [31.3, 31.8, 0.4]]),
    cam: { mode: 'ape', w: 0.5, z: [{ u: 0, z: 3.4 }, { u: 0.7, z: 4.3 }, { u: 1, z: 4.0 }], stiff: 6 },
    caps: [[0.3, 3.68, '마지막 1마리', 'cap']], shake: [[3.68, 0.35]] },
  { id: 'k_win', frames: ramp([[31.8, 32.8, 0.6]]), hold: true,
    cam: { mode: 'ape', z: [{ u: 0, z: 4.0 }, { u: 1, z: 4.3 }] }, win: 0.15 },
  { id: 'l_logo', dur: 2.7 },
];
