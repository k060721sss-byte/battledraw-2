import { createRequire } from 'node:module';
const { chromium } = createRequire('/home/user/battledraw-2/')('playwright');
import { spawn, execSync } from 'node:child_process'; import fs from 'node:fs';
const [url, out, Z] = process.argv.slice(2);
const srv = spawn('npx', ['vite', '--config', 'tools/shorts/vite.config.js'], { cwd: '/home/user/battledraw-2', stdio: 'ignore' });
await new Promise(r => setTimeout(r, 2500));
const b = await chromium.launch(); const p = await b.newPage();
p.on('pageerror', e => console.log('ERR', e.message));
await p.goto(url); await p.waitForFunction(() => window.R?.ready);
const t0 = await p.evaluate(() => { const r = R.apes[0]; R.__s = R.world.units.filter(u => u !== r).map(u => ({ x: u.x, y: u.y })); while (R.step() < 60*30) { R.stepTo(R.step()+1); if (r.hitSet.size) return R.step(); } });
const dir = '/tmp/clipf'; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir);
await p.goto(url); await p.waitForFunction(() => window.R?.ready);
await p.evaluate(() => { const r = R.apes[0]; R.__s = R.world.units.filter(u => u !== r).map(u => ({ x: u.x, y: u.y })); });
const start = Math.max(0, t0 - 110), slowA = t0 - 12, slowB = t0 + 45, end = t0 + 150;
let fi = 0;
for (let s = start; s < end; s++) {
  const sub = s >= slowA && s < slowB ? 4 : 1;
  for (let k = 0; k < sub; k++) {
    const u = await p.evaluate(([s, a, z]) => { R.stepTo(s); const r = R.apes[0]; const sx = R.__s.reduce((q, o) => q + o.x, 0) / R.__s.length; return R.render({ x: sx - 60, y: r.y - 150, z }, a, 0.85); }, [s, (k + 1) / sub, +Z]);
    fs.writeFileSync(`${dir}/${String(fi++).padStart(5, '0')}.jpg`, Buffer.from(u.split(',')[1], 'base64'));
  }
}
await b.close(); srv.kill();
execSync(`ffmpeg -loglevel error -y -framerate 60 -i ${dir}/%05d.jpg -c:v libx264 -pix_fmt yuv420p -crf 20 ${out}`);
console.log('t0', t0, 'frames', fi);
