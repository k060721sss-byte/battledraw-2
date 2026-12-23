// 프레임 렌더: node tools/shorts/payday/shoot.mjs <출력폴더> [--draft]   (--draft: 0.5초마다 한 장, 영어판은 앞에 LANG_V=en)
// 브라우저 4개가 같은 전투를 똑같이 돌리면서 프레임을 번갈아 나눠 그림
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.argv[2], DRAFT = process.argv.includes('--draft'), SEED = process.env.SEED || 0, JOBS = 4, EVERY = DRAFT ? 30 : 1;
const FROM = +(process.env.FROM || 0), TO = +(process.env.TO || 1e9);   // 일부 프레임만 다시 그리기 (나머지는 그대로 둠)
fs.mkdirSync(OUT, { recursive: true });
if (!process.env.FROM) for (const f of fs.readdirSync(OUT)) if (/^\d{5}\.jpg$/.test(f)) fs.unlinkSync(`${OUT}/${f}`);
const srv = await createServer({ configFile: fileURLToPath(new URL('./vite.config.js', import.meta.url)), logLevel: 'error' }); await srv.listen();
async function job(k) {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  p.on('pageerror', (e) => console.log('ERR', e.stack));
  await p.goto(`http://localhost:5199/tools/shorts/payday/index.html?seed=${SEED}&lang=${process.env.LANG_V || 'ko'}`);
  await p.waitForFunction(() => window.R?.ready, null, { timeout: 60000 });
  let i = 0;
  for (;;) {
    // 내 차례 프레임까지 전투만 진행한 뒤 한 장 그림
    const r = await p.evaluate(([i, k, JOBS, EVERY, FROM, TO]) => {
      for (; i < 2700; i++) {
        if (i) window.R.tick();
        if (window.R.done()) return { i, end: 1 };
        if (i >= FROM && i <= TO && i % EVERY === 0 && (i / EVERY) % JOBS === k) { window.R.render(); return { i, u: window.R.shot(0.93) }; }
      }
      return { i, end: 1 };
    }, [i, k, JOBS, EVERY, FROM, TO]);
    i = r.i + 1;
    if (r.end) { i = r.i; break; }
    fs.writeFileSync(`${OUT}/${String(r.i / EVERY).padStart(5, '0')}.jpg`, Buffer.from(r.u.split(',')[1], 'base64'));
  }
  const meta = await p.evaluate(() => ({ marks: window.R.marks, sfx: window.R.sfx, info: window.R.info() }));
  await b.close();
  return { frames: i, ...meta };
}
const res = await Promise.all([0, 1, 2, 3].map(job));
if (new Set(res.map((r) => JSON.stringify(r))).size !== 1) throw new Error('브라우저마다 전투 결과가 달라요');
fs.writeFileSync(`${OUT}/meta.json`, JSON.stringify(res[0]));
console.log('frames', res[0].frames, (res[0].frames / 60).toFixed(2) + 's', JSON.stringify(res[0].marks));
await srv.close();
