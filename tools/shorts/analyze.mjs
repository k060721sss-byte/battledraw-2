// 여러 시드를 끝까지 돌려 결과 요약
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { spawn } from 'node:child_process';
const seeds = process.argv.slice(2).map(Number);
const srv = spawn('npx', ['vite', '--config', 'tools/shorts/vite.config.js'], { cwd: process.cwd(), stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const b = await chromium.launch();
const out = [];
await Promise.all([0, 1, 2].map(async (k) => {
  const p = await b.newPage();
  for (let i = k; i < seeds.length; i += 3) {
    await p.goto(`http://localhost:5199/tools/shorts/render.html?seed=${seeds[i]}&sp=${process.env.SP||1}&n=${process.env.N||100}&apes=${process.env.APES||1}&cols=${process.env.COLS||4}${process.env.Q||''}`);
    await p.waitForFunction(() => window.R?.ready, null, { timeout: 60000 });
    const r = await p.evaluate(() => window.R.analyze());
    out.push(r);
    const e = r.end;
    console.log(seeds[i], e ? `${e.winner} t=${(e.step / 60).toFixed(1)} chick=${e.n} apes=${e.na} hp=${(e.hp * 100).toFixed(0)}%` : 'no end', 'slams', r.events.length, 'deaths', JSON.stringify(r.deaths.map((d) => [d.t.toFixed(1), d.n])));
  }
}));
(await import('node:fs')).writeFileSync('/tmp/analysis.json', JSON.stringify(out));
await b.close(); srv.kill();
