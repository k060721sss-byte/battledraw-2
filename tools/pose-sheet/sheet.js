// 자세 시트: 실제 전투 로직을 돌려 정해진 순간(상태·방향)을 찍어 한 장으로 모음
//  npm run dev 후 /tools/pose-sheet/?u=soldier  (배율 &s=2.2)
import { World } from '../../src/core/World.js';
import { installDeterminism, seed, simRun } from '../../src/core/rng.js';
import { SHEETS } from './scenes.js';

const q = new URLSearchParams(location.search), type = q.get('u') || 'soldier', S = +(q.get('s') || 2.2);
const sheet = SHEETS[type], only = q.get('only');
const cells = only ? sheet.cells.filter((c) => c.n.includes(only)) : sheet.cells;
const CW = +(q.get('w') || sheet.w || 150), CH = +(q.get('h') || sheet.h || 130), COLS = +(q.get('cols') || sheet.cols || 5);
const cv = document.getElementById('c'), g = cv.getContext('2d'), rows = Math.ceil(cells.length / COLS);
cv.width = CW * S * COLS; cv.height = (CH * S + 26) * rows;
g.fillStyle = '#f4f0e6'; g.fillRect(0, 0, cv.width, cv.height);
installDeterminism();
const miss = [];
cells.forEach((c, i) => {
  seed(c.seed || 7);
  const w = new World(); w.bounds = { x0: -3000, y0: -3000, x1: 3000, y1: 3000 };
  let u, t;
  simRun(() => {
    u = w.spawn(type, 0, 0, 0); u.variance.scale = 1;
    if (c.at) { t = w.spawn(c.foe || 'dummy', c.at[0], c.at[1], 1); t.hp = t.maxHp = c.foeHp || 1e9; if (c.hold !== false) { const x = c.at[0], y = c.at[1]; t.update = function () { this.prevX = this.x = x; this.prevY = this.y = y; this.kx = this.ky = 0; }; } }
    if (u.popT !== undefined) u.popT = 9;
    c.init?.(u, t, w);
  });
  let ok = false;
  for (let k = 0; k < (c.max || 900) && !ok; k++) { simRun(() => { c.tick?.(u, t, w, k); w.update(1 / 60); }); ok = c.when(u, t, w, k); }
  if (!ok) miss.push(c.n);
  const x = (i % COLS) * CW * S, y = Math.floor(i / COLS) * (CH * S + 26);
  g.save(); g.beginPath(); g.rect(x, y, CW * S, CH * S + 26); g.clip();
  g.translate(x + CW * S * (c.cx ?? sheet.cx ?? 0.5), y + CH * S * (c.cy ?? sheet.cy ?? 0.85)); g.scale(S, S); g.translate(-u.x, -u.y);
  w.units = c.show ? w.units : w.units.filter((o) => o === u);
  w.teamMode = false; for (const o of w.units) o.team = null;
  if (!c.fx) w.particles.clear();
  w.render(g, 1, false); g.restore();
  g.fillStyle = '#555'; g.font = '15px sans-serif'; g.textAlign = 'center';
  g.fillText(c.n + (ok ? '' : ' (못 찍음)'), x + CW * S / 2, y + CH * S + 16);
});
window.__done = { miss };
