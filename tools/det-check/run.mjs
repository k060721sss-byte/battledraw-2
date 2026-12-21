// 온라인 대전 결정론 검사: 같은 전투를 V8(Node)과 QuickJS(다른 JS 엔진) 에서 돌려 결과가 똑같은지 비교
// 유닛·AI 코드를 고친 뒤 `npm run det-check` → "OK" 가 나와야 온라인에서 두 기기 결과가 갈리지 않음
// 실패하면: 시뮬레이션 코드에 엔진마다 다를 수 있는 것(Math.cbrt, 정수 아닌 ** 지수, Date.now 등)이 새로 들어갔는지 확인
import { build } from 'vite';
import { getQuickJS } from 'quickjs-emscripten';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';

const dir = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(dir, '.out');
const STEPS = +(process.argv[2] || 3600);
await build({ configFile: false, logLevel: 'warn', root: dir,
  build: { outDir: out, emptyOutDir: true, minify: false, lib: { entry: path.join(dir, 'harness.js'), formats: ['iife'], name: 'HX', fileName: () => 'h.js' } } });
const file = path.join(out, 'h.js');

createRequire(import.meta.url)(file);
const v8 = globalThis.__H.run(globalThis.__H.SCN, STEPS);

const QJ = await getQuickJS();
const rt = QJ.newRuntime(); rt.setMemoryLimit(1024 * 1024 * 1024); rt.setMaxStackSize(0);
const vm = rt.newContext();
const pre = 'globalThis.console = { log(){}, warn(){}, error(){} }; globalThis.setTimeout = () => 0; globalThis.setInterval = () => 0;';
const r = vm.evalCode(pre + fs.readFileSync(file, 'utf8') + `;\n__H.run(__H.SCN, ${STEPS}).join(' ')`);
if (r.error) { console.error('QuickJS 오류', vm.dump(r.error)); process.exit(2); }
const qjs = vm.dump(r.value).split(' '); r.value.dispose();
fs.rmSync(out, { recursive: true, force: true });

let bad = -1;
for (let i = 0; i < v8.length; i++) if (v8[i] !== qjs[i]) { bad = i; break; }
console.log('V8     ', v8.slice(-3).join('  '));
console.log('QuickJS', qjs.slice(-3).join('  '));
if (bad >= 0) { console.error(`FAIL: ${v8[bad].split(':')[0]} 스텝에서 결과가 갈림`); process.exit(1); }
console.log(`OK: ${STEPS} 스텝(${STEPS / 60}초) 두 엔진 결과 동일`);
