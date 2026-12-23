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
  }, {
    // 정면 클로즈업(dolly)용: 옆모습 윤곽이 정면에서 가는 가시처럼 삐져나오는 것만 눌러 줌 (게임 파일은 그대로)
    name: 'front-closeup',
    enforce: 'pre',
    transform(code, id) {
      const sw = (a, b) => { if (!code.includes(a)) throw new Error('front-closeup: 바꿀 곳을 못 찾음 ' + a); code = code.replace(a, b); };
      if (id.endsWith('/units/Dog.js')) sw('TORSO.map(([x, y]) => B(x, y))', 'TORSO.map(([x, y]) => B(x, Math.min(y, -0.3 - 0.25 * Math.max(0, n) ** 6)))');
      else if (id.endsWith('/units/Chicken.js')) {
        sw('L.BODY.map(([x, y]) => B(x * (1 - 0.4 * lat), y))', 'L.BODY.map(([x, y]) => B(x * (1 - 0.4 * lat), Math.min(y, -0.22 - 0.2 * Math.max(0, n) ** 6)))');
        sw('L.NECK_HEAD.map(([x, y]) => D(x, y))', 'L.NECK_HEAD.map(([x, y]) => D(x, Math.max(y, -1.7 + 0.16 * Math.max(0, n) ** 6)))');
      } else return;
      return { code, map: null };
    },
  }],
});
