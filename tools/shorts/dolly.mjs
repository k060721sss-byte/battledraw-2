// node tools/shorts/dolly.mjs <출력 폴더> [fps] [초,초,…(스틸만)]   (vite 5199 필요)
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const [, , out, fps = 30, only] = process.argv; fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch(), open = async () => {
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } }); p.on('pageerror', (e) => console.log('ERR', e.message));
  await p.goto('http://localhost:5199/tools/shorts/dolly.html' + (process.env.LANG_OUT === 'en' ? '?lang=en' : '')); await p.waitForFunction(() => window.R?.ready, null, { timeout: 30000 }); return p;
};
const p0 = await open(), end = await p0.evaluate(() => R.END), ts = only ? only.split(',').map(Number) : Array.from({ length: Math.floor(end * fps) }, (_, i) => i / fps);
// 시드 고정이라 페이지마다 결과가 같음 → 구간을 나눠 동시에 렌더
const J = only ? 1 : 3, pages = [p0, ...await Promise.all(Array.from({ length: J - 1 }, open))], sz = Math.ceil(ts.length / J);
await Promise.all(pages.map(async (p, w) => { for (let i = w * sz; i < Math.min(ts.length, (w + 1) * sz); i++) { const u = await p.evaluate((t) => R.render(t), ts[i]); fs.writeFileSync(`${out}/${String(i).padStart(5, '0')}.jpg`, Buffer.from(u.split(',')[1], 'base64')); } }));
fs.writeFileSync(`${out}/cue.json`, JSON.stringify(await p0.evaluate(() => R.cue))); console.log(ts.length, 'frames', end); await b.close();
