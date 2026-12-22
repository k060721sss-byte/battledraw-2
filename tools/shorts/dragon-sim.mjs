// 드래곤 vs 닭 승패 훑기 (브라우저 없이). 사용: node tools/shorts/dragon-sim.mjs <닭 수> <시드,시드,...> [기록 간격 초]
// 렌더(dragon.html)와 같은 배치·시드라 결과가 그대로 영상에 나옴. 수천 마리는 한 판에 십수 분 걸림
import { build } from 'vite';
import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
const [, , n, seeds = '1000', every = '0'] = process.argv;
const here = path.dirname(new URL(import.meta.url).pathname), out = fs.mkdtempSync(path.join(os.tmpdir(), 'dsim-'));
const stub = path.join(out, 'e.js');
fs.writeFileSync(stub, `import '${here}/../det-check/stubs.js';\nimport { setup, STEP } from '${here}/dragon-setup.js';\nimport { simRun } from '${here}/../../src/core/rng.js';\nglobalThis.__D = { setup, STEP, simRun };`);
await build({ configFile: false, logLevel: 'error', root: out, build: { outDir: out + '/o', minify: false, lib: { entry: stub, formats: ['iife'], name: 'D', fileName: () => 'h.js' } } });
createRequire(import.meta.url)(out + '/o/h.js');
fs.rmSync(out, { recursive: true, force: true });
const { setup, STEP, simRun } = globalThis.__D;
for (const s of seeds.split(',')) {
  const { world, dragon } = setup(+n, +s); let i = 0; const g = Math.round(+every * 60);
  const row = () => `${(i / 60).toFixed(1)}s 닭${world.teamCount(1)} 체력${Math.round(Math.max(0, dragon.hp / dragon.maxHp) * 100)}%`;
  while (i < 60 * 180 && dragon.alive && world.teamCount(1) > 0) { simRun(() => world.update(STEP)); i++; if (g && i % g === 0) console.log(' ', row(), dragon.state, dragon.atk || '', Math.round(dragon.alt || 0)); }
  console.log(`n=${n} seed=${s} ${dragon.alive ? '드래곤 승' : '닭 승'} ${row()}`);
}
