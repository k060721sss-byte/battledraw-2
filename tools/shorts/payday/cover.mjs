// 썸네일 3안(1080x1920 PNG): node tools/shorts/payday/cover.mjs <출력폴더>   → a/b/c × ko/en
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2]; fs.mkdirSync(OUT, { recursive: true });
const srv = await createServer({ configFile: fileURLToPath(new URL('./vite.config.js', import.meta.url)), logLevel: 'error' }); await srv.listen();
const b = await chromium.launch();
const AT = { a: 1235, b: 1235, c: 1740 };   // 장면을 세울 프레임
await Promise.all(['ko', 'en'].flatMap((l) => Object.keys(AT).map(async (k) => {
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } }); p.on('pageerror', (e) => console.log('ERR', e.stack));
  await p.goto(`http://localhost:5199/tools/shorts/payday/index.html?lang=${l}`); await p.waitForFunction(() => window.R?.ready);
  const u = await p.evaluate(([n, k]) => { for (let i = 0; i < n; i++) window.R.tick(); window.R.cover(k); return document.getElementById('c').toDataURL('image/png'); }, [AT[k], k]);
  fs.writeFileSync(`${OUT}/thumb_${k}_${l}.png`, Buffer.from(u.split(',')[1], 'base64'));
})));
await b.close(); await srv.close();
