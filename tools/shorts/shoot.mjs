// 장면표(edl.mjs)대로 세그먼트별 프레임 렌더 → /tmp/shorts/<seg>/NNNNN.jpg + meta.json
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
const { SEGMENTS, SEED, SP, Q = '', CONFIG = {} } = await import(process.env.EDL || './edl.mjs');
const PAGE = CONFIG.page || 'render.html', BOSS = CONFIG.boss || 'ape';   // boss: 닭과 싸우는 큰 유닛
const { chromium } = createRequire(import.meta.url)('playwright');
const OUT = process.env.OUT || '/tmp/shorts';
const only = process.argv[2] ? process.argv[2].split(',') : null;
const srv = spawn('npx', ['vite', '--config', 'tools/shorts/vite.config.js'], { cwd: new URL('../..', import.meta.url).pathname, stdio: 'ignore' });
await new Promise((r) => setTimeout(r, 2500));
const b = await chromium.launch();
const ease = (u) => u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
const lerp = (a, b, t) => a + (b - a) * t;
// 키프레임 [{u,z}] 보간
const keyAt = (ks, u, k) => { if (typeof ks === 'number') return ks; let i = 0; while (i < ks.length - 2 && u > ks[i + 1].u) i++; const a = ks[i], c = ks[i + 1] || a; const t = c.u === a.u ? 1 : Math.min(1, Math.max(0, (u - a.u) / (c.u - a.u))); return lerp(a[k], c[k], ease(t)); };

// 아이콘
{
  const p = await b.newPage();
  await p.goto(`http://localhost:5199/tools/shorts/${PAGE}?seed=1`);
  await p.waitForFunction(() => window.R?.ready);
  const icons = {};
  for (const [k, t] of [['chicken', 'chicken'], ['ape', BOSS]]) icons[k] = await p.evaluate((t) => window.R.icon(t, 160), t);   // icon_ape = 큰 유닛 자리
  fs.mkdirSync(OUT, { recursive: true });
  for (const [k, v] of Object.entries(icons)) fs.writeFileSync(`${OUT}/icon_${k}.png`, Buffer.from(v.split(',')[1], 'base64'));
  await p.close();
}

async function shoot(seg) {
  const dir = `${OUT}/${seg.id}`;
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const p = await b.newPage({ viewport: { width: 1080, height: 1920 } });
  await p.goto(`http://localhost:5199/tools/shorts/${PAGE}?seed=${seg.seed || SEED}&sp=${seg.sp || SP}${Q}${seg.q || ''}${seg.stage ? '&stage=1' : ''}`);
  await p.waitForFunction(() => window.R?.ready);
  const gs = seg.frames;   // 게임 시간 배열 (오름차순)
  const meta = [];
  let cam = null, follow = null;
  if (seg.cam.mode === 'chick') follow = await p.evaluate(() => window.R.frontChicken());
  for (let i = 0; i < gs.length; i++) {
    const g = gs[i], s = Math.floor(g * 60 + 1e-6), a = g * 60 - s;
    const u = gs.length > 1 ? i / (gs.length - 1) : 0;
    const info = await p.evaluate(([s, follow, st, g]) => { if (st) window.R.stageTo(g); else window.R.stepTo(s); return { m: window.R.meta(), f: follow ? window.R.unitPos(follow) : null }; }, [s, follow, !!seg.stage, g]);
    const m = info.m, c = seg.cam;
    let tx, ty;
    const w = keyAt(c.w ?? 0, u, 'w');
    if (c.mode === 'fixed') { tx = keyAt(c.x, u, 'x'); ty = keyAt(c.y, u, 'y'); }
    else if (c.mode === 'chick' && info.f) { tx = info.f.x; ty = info.f.y; }
    else {
      const bx = c.mode === 'b' ? m.bx : c.mode === 'pair' ? (m.ax + m.bx) / 2 : m.ax, by = c.mode === 'b' ? m.by : c.mode === 'pair' ? (m.ay + m.by) / 2 : m.ay;
      tx = lerp(bx, m.cx, w); ty = lerp(by, m.cy, w);
    }
    if (c.mode === 'chick' && c.w) { tx = lerp(info.f.x, m.cx, w); ty = lerp(info.f.y, m.cy, w); }
    tx += keyAt(c.dx ?? 0, u, 'dx'); ty += keyAt(c.dy ?? 0, u, 'dy');
    const z = keyAt(c.z, u, 'z');
    if (!cam) cam = { x: tx, y: ty };
    const k = seg.hold ? 1 : 1 - Math.exp(-(c.stiff ?? 6) / 60);
    cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
    const url = await p.evaluate(([cam, a]) => window.R.render(cam, a, 0.92), [{ x: cam.x, y: cam.y, z }, seg.stage ? 0 : a]);
    fs.writeFileSync(`${dir}/${String(i).padStart(5, '0')}.jpg`, Buffer.from(url.split(',')[1], 'base64'));
    meta.push({ g, n: m.n, na: m.na, hp: m.hp });
  }
  const sfx = (await p.evaluate(() => window.R.sfx())).filter((e) => e.t >= gs[0] - 1e-6 && e.t <= gs[gs.length - 1] + 1e-6);
  fs.writeFileSync(`${dir}/meta.json`, JSON.stringify({ meta, sfx }));
  await p.close();
  console.log(seg.id, gs.length, 'frames');
}
const todo = SEGMENTS.filter((s) => s.frames && (!only || only.includes(s.id)));
const JOBS = [...todo];
await Promise.all([0, 1, 2].map(async () => { while (JOBS.length) await shoot(JOBS.shift()); }));
await b.close(); srv.kill();
