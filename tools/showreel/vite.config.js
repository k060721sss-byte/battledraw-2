// 쇼릴 촬영용 개발 서버: 게임 효과음 모듈만 '기록기'로 바꿔 끼움 (전투·그림은 게임 코드 그대로)
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
const rec = fileURLToPath(new URL('./sfxrec.js', import.meta.url));
export default defineConfig({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  server: { port: 5198, strictPort: true, hmr: false },
  plugins: [{
    name: 'sfx-recorder',
    enforce: 'pre',
    resolveId(src, importer) { if (importer && !importer.includes('tools/showreel') && /audio\/Sfx\.js$/.test(src)) return rec; },
  }],
});
