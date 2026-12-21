import { nativeRandom } from './rng.js';   // 그림·소리 전용 난수 (온라인 대전 결과에 영향 X)
// 화면 흔들림
export class Camera {
  constructor() { this.amp = 0; this.ox = 0; this.oy = 0; }
  shake(a) { this.amp = Math.max(this.amp, a); }
  update(dt) {
    this.amp *= Math.exp(-10 * dt);
    if (this.amp < 0.2) this.amp = 0;
    this.ox = (nativeRandom() * 2 - 1) * this.amp;
    this.oy = (nativeRandom() * 2 - 1) * this.amp;
  }
}
