// 훑어보기: node tools/showreel/sheet.mjs <scene> <간격(초)> [fx,z]  → /tmp/sheet_<scene>.png
import { createRequire } from 'node:module';
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const srv = spawn('npx', ['vite', '--config', 'tools/showreel/vite.config.js'], { stdio: 'ignore', detached: true });
await new Promise((r) => setTimeout(r, 2500));
const b = await chromium.launch();
await Promise.all(process.argv[2].split(',').map(async (id) => {
  const every = Math.round(+(process.argv[3] || 0.5) * 60), dir = `/tmp/sheet_${id}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  p.on('pageerror', (e) => console.log(id, 'ERR', e.message));
  await p.goto(`http://localhost:5198/tools/showreel/render.html?scene=${id}${process.env.Q || ''}`); await p.waitForFunction(() => window.R?.ready, null, { timeout: 90000 });
  const n = await p.evaluate(() => R.frames); let k = 0;
  for (let i = 0; i < n; i += every) {
    const [url, c] = await p.evaluate((e) => { R.advance(); const u = R.render(0.8); const c = JSON.stringify(R.counts()); for (let j = 1; j < e; j++) R.advance(); return [u, c]; }, every);
    fs.writeFileSync(`${dir}/${String(k++).padStart(3, '0')}.jpg`, Buffer.from(url.split(',')[1], 'base64')); console.log(id, (i / 60).toFixed(2), c);
  }
  const s = await p.evaluate(() => R.sfx().map((e) => `${e.name}@${e.t.toFixed(2)}`)); console.log(id, s.filter((e) => /ram|slam|boom|fire|raise|bow_shot|axe_chop/.test(e)).slice(0, 60).join(' '));
  const cols = Math.min(8, k); execFileSync('ffmpeg', ['-v', 'error', '-y', '-framerate', '1', '-i', `${dir}/%03d.jpg`, '-vf', `scale=270:-1,tile=${cols}x${Math.ceil(k / cols)}`, '-frames:v', '1', `/tmp/sheet_${id}.png`]);
}));
await b.close(); process.kill(-srv.pid);
