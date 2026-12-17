import { World } from '../core/World.js';

// 유닛 아이콘: 임시 월드에 유닛을 세워 그린 뒤 윤곽에 맞춰 잘라 작은 이미지로 만든다
export function unitIcon(type, size = 30) {
  try {
    const w = new World();
    w.teamMode = false;
    const u = w.spawn(type, 0, 0, 0);   // team 0 = 항상 오른쪽을 봄
    if (type === 'dog') u.colorIdx = 0;   // 아이콘은 갈색(황갈)
    if (u.popT !== undefined) u.popT = 9;   // 아이콘엔 등장 연출 없음
    for (let i = 0; i < 6; i++) w.update(1 / 60);
    const S = 240, big = document.createElement('canvas');
    big.width = big.height = S;
    const g = big.getContext('2d');
    const sc = 1.6 * (u.def.iconScale ?? 1);
    g.translate(S / 2, S * 0.7); g.scale(sc, sc);
    u.draw(g, 0);
    const d = g.getImageData(0, 0, S, S).data;
    let x0 = S, y0 = S, x1 = 0, y1 = 0;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (d[(y * S + x) * 4 + 3] > 20) {
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    if (x1 <= x0) return '';
    const bw = x1 - x0 + 1, bh = y1 - y0 + 1, px = size * 2;
    const k = Math.min(px / bw, px / bh), c = document.createElement('canvas');
    c.width = c.height = px;
    const cg = c.getContext('2d'); cg.imageSmoothingQuality = 'high';
    cg.drawImage(big, x0, y0, bw, bh, (px - bw * k) / 2, (px - bh * k) / 2, bw * k, bh * k);
    return c.toDataURL();
  } catch (e) { return ''; }
}
