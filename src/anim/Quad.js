import { K } from './View.js';
import { hull, even } from './Hull.js';

// 네발짐승(코뿔소·들개)을 보는 방향으로 돌려 그리는 좌표 도구.
//  tb/th: 옆모습 자세에서 몸통/머리 점(H 단위) → 옆 평면 좌표, neck = 머리 회전축, H = 크기, depth = 앞뒤 깊이를 얼마나 누를지(1 = 그대로)
//  body(x, y, s) / head(x, y, s): 몸 기준 점(s = 옆으로 벌어진 거리) → 화면. flat: 이미 옆 평면 좌표인 점(다리 관절)
//  ring(f, [[x, y, 옆 폭, 위아래 폭]…]): 몸 두께 덩어리. 옆모습 윤곽과 합쳐 그리면 등의 굴곡이 살고, 옆모습에선 윤곽 안에 숨음
const RING = [];
for (let i = 0; i < 12; i++) RING.push([Math.cos(i / 12 * Math.PI * 2), Math.sin(i / 12 * Math.PI * 2)]);

export function quadProj(v, H, tb, th, neck, { depth = 0.8, headDepth = 0.35, headBack = 0.8, squash = 0.18 } = {}) {
  const n = v.n, c = v.c, lat = Math.min(1, Math.abs(n) * 1.25);
  const flat = (X, Y, s) => [X * c - s * n, Y + (X * n * depth + s * c) * K];
  const body = (x, y, s = 0) => { const q = tb(x, y); return flat(q[0], q[1], s * H); };
  // 머리는 목에서부터 깊이를 더 줄임 → 앞에서 봐도 주둥이가 땅에 박힌 것처럼 길어지지 않게
  const hp = tb(neck[0], neck[1]), hb = flat(hp[0], hp[1], 0), hk = n > 0 ? headDepth : headBack, sq = 1 - squash * Math.max(0, n);
  const head = (x, y, s = 0) => { const q = th(x, y), dx = q[0] - hp[0]; return [hb[0] + dx * c - s * H * n, hb[1] + (q[1] - hp[1]) * sq + (dx * n * hk + s * H * c) * K]; };
  const ring = (f, list, m = 14) => { const pts = []; for (const [x, y, w, h] of list) for (const [a, b] of RING) pts.push(f(x, y + b * h, a * w * lat)); return even(hull(pts), m); };
  return { flat, body, head, ring, lat };
}
