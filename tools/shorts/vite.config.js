// 숏츠 렌더용 개발 서버: 게임 효과음 모듈을 '기록기'로 바꿔 끼움 (소리 대신 이벤트를 모아 나중에 믹스)
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
const rec = fileURLToPath(new URL('./sfxrec.js', import.meta.url));
export default defineConfig({
  root: fileURLToPath(new URL('../..', import.meta.url)),
  server: { port: 5199, strictPort: true },
  plugins: [{
    name: 'sfx-recorder',
    enforce: 'pre',
    resolveId(src, importer) {
      if (importer && !importer.includes('tools/shorts') && /audio\/Sfx\.js$/.test(src)) return rec;
    },
  }],
});
