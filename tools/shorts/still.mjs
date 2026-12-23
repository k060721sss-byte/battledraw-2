// 라인업 스틸컷: node tools/shorts/still.mjs <출력 폴더>  (vite --config tools/shorts/vite.config.js 가 떠 있어야 함)
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2]; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:5199/tools/shorts/lineup.html'); await p.waitForFunction(() => window.R?.ready, null, { timeout: 20000 });
const SH = [
  ['1_wide', 2.85, { x: 0, y: -235, z: 1.82 }, { lines: ['동물 100마리를 이길', '부대원 모집합니다'], y: 300, size: 104 }],
  ['2_chicken', 3.2, { x: -60, y: -20, z: 6 }, { lines: ['닭 60마리'], chip: 1 }],
  ['3_dog', 3.5, { x: -40, y: -125, z: 4.6 }, { lines: ['들개 30마리'], chip: 1 }],
  ['4_rhino', 4.05, { x: -60, y: -270, z: 3.3 }, { lines: ['코뿔소 7마리'], chip: 1 }],
  ['5_ape', 5.55, { x: 0, y: -425, z: 6.2 }, { lines: ['고릴라 3마리'], chip: 1 }],
  ['6_me', 5.9, { x: 0, y: -165, z: 1.82, me: 1 }, { lines: ['현재 부대원: 1명'], y: 300, chip: 1 }],
  ['7_zoom', 5.9, { x: 0, y: 150, z: 9, me: 1 }, null],
];
for (const [id, t, cam, cap] of SH) { const u = await p.evaluate(([t, c, k]) => { R.to(t); return R.render(c, k); }, [t, cam, cap]); fs.writeFileSync(`${out}/${id}.jpg`, Buffer.from(u.split(',')[1], 'base64')); }
console.log(await p.evaluate(() => R.count)); await b.close();
