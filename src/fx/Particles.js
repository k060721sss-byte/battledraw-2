// 공통 파티클 풀 (배열 재사용)
const MAX = 2000;
export class Particles {
  constructor() {
    this.pool = [];
    for (let i = 0; i < MAX; i++) this.pool.push({ on: false });
    this.cursor = 0;
    this.count = 0;
  }
  spawn(p) {
    // 빈 칸 찾기 (없으면 가장 오래된 것을 덮어씀)
    for (let n = 0; n < MAX; n++) {
      const q = this.pool[this.cursor];
      this.cursor = (this.cursor + 1) % MAX;
      if (!q.on || n === MAX - 1) {
        Object.assign(q, DEFAULTS, p, { on: true, life: 0 });
        return q;
      }
    }
  }
  clear() { for (const p of this.pool) p.on = false; }
  update(dt) {
    let c = 0;
    for (const p of this.pool) {
      if (!p.on) continue;
      p.life += dt;
      if (p.life >= p.maxLife) { p.on = false; continue; }
      c++;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.size += p.sizeVel * dt;
      p.rot += p.rotVel * dt;
      if (p.gravity) {
        p.vz -= p.gravity * dt;
        if (p.z < 0) {
          p.z = 0;
          if (Math.abs(p.vz) > 40) { p.vz = -p.vz * p.bounce; p.rotVel *= 0.6; }
          else p.vz = 0;
          p.vx *= 0.6; p.vy *= 0.6;
        }
        if (p.z === 0 && p.vz === 0) { p.vx *= Math.exp(-6 * dt); p.vy *= Math.exp(-6 * dt); p.rotVel *= Math.exp(-6 * dt); }
      }
      if (p.drag) { const f = Math.exp(-p.drag * dt); p.vx *= f; p.vy *= f; p.vz *= f; }
    }
    this.count = c;
  }
}
const DEFAULTS = {
  x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, maxLife: 1, size: 4, sizeVel: 0,
  color: '#ccc', alpha: 1, rot: 0, rotVel: 0, kind: 'dust', gravity: 0, bounce: 0.35, drag: 0, layer: 'top',
};
