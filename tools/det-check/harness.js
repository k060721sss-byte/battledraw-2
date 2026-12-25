// 결정론 검사용: 같은 배치·시드로 전투를 돌려 지문을 냄 (브라우저 없이)
import './stubs.js';
import { World } from '../../src/core/World.js';
import { installDeterminism, seed, simRun } from '../../src/core/rng.js';
import { resetUnitIds } from '../../src/units/Unit.js';
import { resetDodgeIds } from '../../src/ai/Dodge.js';
export function run(scn, steps, log) {
  installDeterminism();
  const w = new World();
  w.bounds = { x0: 0, y0: 0, x1: 620, y1: 850 }; w.midX = 310; w.teamMode = true;
  resetUnitIds(); resetDodgeIds(); seed(12345);
  simRun(() => { for (const [t, type, x, y] of scn) w.spawn(type, x, y, t); });
  w.start();
  const out = [];
  for (let i = 1; i <= steps; i++) {
    simRun(() => w.update(1 / 60));
    if (i % 300 === 0) {
      let h = 0, k = 1;
      for (const u of w.units) h = (h * 31 + Math.round(u.x * 1e6) % 1e9 * 7 + Math.round(u.y * 1e6) % 1e9 * 13 + Math.round((u.hp || 0) * 1e6) % 1e9 + k++) % 2147483647;
      out.push(i + ':' + h + ':' + w.teamCount(0) + 'v' + w.teamCount(1));
      log && log(out[out.length - 1]);
    }
  }
  return out;
}
export const SCN = (() => {
  const s = [];
  // 결정적 배치 (난수 없이)
  const A = [['dragon', 1], ['soldier', 6], ['ballista', 3], ['grenadier', 4], ['tanker', 3], ['dog', 3], ['chicken', 5], ['soulmage', 2], ['eagle', 3]], B = [['ape', 3], ['rhino', 2], ['viking', 4], ['ballista', 2], ['grenadier', 3], ['soldier', 5], ['chicken', 5], ['soulmage', 2], ['eagle', 3]];
  let i = 0;
  for (const [t, n] of A) for (let k = 0; k < n; k++, i++) s.push([0, t, 40 + (i * 53) % 230, 60 + (i * 97) % 730]);
  i = 0;
  for (const [t, n] of B) for (let k = 0; k < n; k++, i++) s.push([1, t, 350 + (i * 53) % 230, 60 + (i * 97) % 730]);
  return s;
})();
globalThis.__H = { run, SCN };
