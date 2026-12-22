import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
const rec = fileURLToPath(new URL('./sfxrec.js', import.meta.url));
export default defineConfig({
  root: fileURLToPath(new URL('../../..', import.meta.url)),
  server: { port: 5199, strictPort: true },
  plugins: [{ name: 'sfx-recorder', enforce: 'pre', resolveId(src, imp) { if (imp && !imp.includes('tools/shorts') && /audio\/Sfx\.js$/.test(src)) return rec; } }],
});
