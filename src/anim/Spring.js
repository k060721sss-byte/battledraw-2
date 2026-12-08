// 2차 동역학 (second-order dynamics). f: 진동수, z: 감쇠, r: 반응성
export class Spring {
  constructor(f, z, r = 0, x0 = 0) {
    this.set(f, z, r);
    this.reset(x0);
  }
  set(f, z, r = this.r ?? 0) {
    this.f = f; this.z = z; this.r = r;
    const w = 2 * Math.PI * f;
    this.k1 = z / (Math.PI * f);
    this.k2 = 1 / (w * w);
    this.k3 = (r * z) / w;
  }
  reset(x) { this.xp = x; this.y = x; this.yd = 0; }
  impulse(v) { this.yd += v; }
  update(dt, x, xd) {
    if (xd === undefined) { xd = (x - this.xp) / dt; }
    this.xp = x;
    // 큰 dt에서도 안정되도록 k2 보정
    const k2 = Math.max(this.k2, (dt * dt) / 2 + (dt * this.k1) / 2, dt * this.k1);
    this.y += dt * this.yd;
    this.yd += (dt * (x + this.k3 * xd - this.y - this.k1 * this.yd)) / k2;
    return this.y;
  }
}
