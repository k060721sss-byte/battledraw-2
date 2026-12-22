// 프레임 렌더: node tools/shorts/payday/shoot.mjs <출력폴더> [--draft]   (--draft: 0.5초마다 한 장)
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2], DRAFT = process.argv.includes('--draft'), SEED = process.env.SEED || 0;
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const srv = await createServer({ configFile: fileURLToPath(new URL('./vite.config.js', import.meta.url)), logLevel: 'error' }); await srv.listen();
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
p.on('pageerror', (e) => console.log('ERR', e.stack)); p.on('console', (m) => m.type() === 'error' && console.log(m.text()));
await p.goto(`http://localhost:5199/tools/shorts/payday/index.html?seed=${SEED}`);
await p.waitForFunction(() => window.R?.ready, null, { timeout: 60000 });
let i = 0, last = '';
for (; i < 60 * 45; i++) {
  const r = await p.evaluate(([shot]) => { if (window.R.frame) window.R.tick(); window.R.frame = 1; if (!shot) return { d: window.R.done(), i: window.R.info() }; window.R.render(); return { d: window.R.done(), i: window.R.info(), u: window.R.shot(0.93) }; }, [!DRAFT || i % 30 === 0]);
  if (r.d) break;
  if (r.i.phase !== last) { console.log(r.i.phase, r.i.vt.toFixed(2), JSON.stringify(r.i)); last = r.i.phase; }
  if (r.u) fs.writeFileSync(`${OUT}/${String(DRAFT ? i / 30 : i).padStart(5, '0')}.jpg`, Buffer.from(r.u.split(',')[1], 'base64'));
}
const meta = await p.evaluate(() => ({ marks: window.R.marks, sfx: window.R.sfx }));
fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify({ frames: i, ...meta }));
console.log('frames', i, (i / 60).toFixed(2) + 's'); await b.close(); await srv.close();
