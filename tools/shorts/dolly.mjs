// node tools/shorts/dolly.mjs <출력 폴더> [fps] [초,초,…(스틸만)]   (vite 5199 필요)
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , out, fps = 30, only] = process.argv; fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto('http://localhost:5199/tools/shorts/dolly.html'); await p.waitForFunction(() => window.R?.ready, null, { timeout: 30000 });
const end = await p.evaluate(() => R.END), ts = only ? only.split(',').map(Number) : Array.from({ length: Math.floor(end * fps) }, (_, i) => i / fps);
for (const [i, t] of ts.entries()) { const u = await p.evaluate((t) => R.render(t), t); fs.writeFileSync(`${out}/${String(i).padStart(5, '0')}.jpg`, Buffer.from(u.split(',')[1], 'base64')); }
console.log(ts.length, 'frames', end); await b.close();
