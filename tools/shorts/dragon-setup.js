// 드래곤 vs 닭 배치 (렌더와 승패 시뮬레이션이 같이 씀): 드래곤 왼쪽, 닭 7마리 묶음이 오른쪽 덩어리
import { World } from '../../src/core/World.js';
import { installDeterminism, seed, simRun } from '../../src/core/rng.js';
import { resetUnitIds } from '../../src/units/Unit.js';
import { resetDodgeIds } from '../../src/ai/Dodge.js';
export const STEP = 1 / 60;
export function setup(n, sd) {
  installDeterminism();
  const world = new World(), rows = Math.max(5, Math.round(Math.sqrt(n / 7 * 1.2))), sp = 68, H = Math.max(1300, rows * sp + 300);
  world.bounds = { x0: 0, y0: 0, x1: 1900, y1: H }; world.midX = 750; world.teamMode = true;
  resetUnitIds(); resetDodgeIds(); seed(sd);
  let dragon;
  simRun(() => {
    dragon = world.spawn('dragon', 350, H / 2, 0);
    if (n < 7) for (let i = 0; i < n; i++) world.spawn('chicken', 1000 + i * 40, H / 2 + i * 20, 1);
    else {
      let left = n;
      for (let i = 0; left > 0; i++) {
        const r = i % rows, c = (i / rows) | 0, us = world.place('chicken', 1000 + c * 85 + (r % 2) * 30, H / 2 + (r - (rows - 1) / 2) * sp);
        for (const u of us) { u.team = 1; if (left-- <= 0) world.units.splice(world.units.indexOf(u), 1); }
      }
    }
  });
  world.start();
  return { world, dragon };
}
