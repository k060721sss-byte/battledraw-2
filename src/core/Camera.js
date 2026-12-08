// 화면 흔들림
export class Camera {
  constructor() { this.amp = 0; this.ox = 0; this.oy = 0; }
  shake(a) { this.amp = Math.max(this.amp, a); }
  update(dt) {
    this.amp *= Math.exp(-10 * dt);
    if (this.amp < 0.2) this.amp = 0;
    this.ox = (Math.random() * 2 - 1) * this.amp;
    this.oy = (Math.random() * 2 - 1) * this.amp;
  }
}
