import { nativeRandom } from '../core/rng.js';   // 그림·소리 전용 난수 (온라인 대전 결과에 영향 X)
// 공통 파티클 풀 (배열 재사용)
const MAX = 2000;
const LOD0 = 700;   // 이 수를 넘으면 잔효과 솎기 시작
const LIGHT = { dust: 1, pebble: 1, streak: 1 };
export class Particles {
  constructor() {
    this.pool = [];
    for (let i = 0; i < MAX; i++) this.pool.push({ on: false });
    this.cursor = 0;
    this.count = 0;
    this.free = [];   // 빈 칸 번호 (update 때 다시 모음) — 매번 2000칸을 훑지 않게
    for (let i = MAX - 1; i >= 0; i--) this.free.push(i);
  }
  spawn(p) {
    // 파티클이 아주 많을 땐(유닛 수백 마리) 먼지·자갈·속도선 같은 잔효과를 솎아냄 — 눈에 거의 안 띄고 그리기 부담이 큼
    if (this.count > LOD0 && LIGHT[p.kind] && nativeRandom() < (this.count - LOD0) / (MAX - LOD0)) return undefined;
    let q = null;
    while (this.free.length) { const c = this.pool[this.free.pop()]; if (!c.on) { q = c; break; } }
    if (!q) {   // 빈 칸 없으면 오래된 것부터 덮어씀
      // 주인이 있는 소품(버린 방패: 유닛 AI가 참조)은 덮어쓰지 않음 → 온라인 대전에서 양쪽 결과가 갈리지 않게
      for (let n = 0; n < MAX; n++) {
        q = this.pool[this.cursor];
        this.cursor = (this.cursor + 1) % MAX;
        if (!q.on || !q.owner) break;
      }
    }
    Object.assign(q, DEFAULTS, p, { on: true, life: 0 });
    this.count++;
    return q;
  }
  clear() { for (const p of this.pool) p.on = false; this.free.length = 0; for (let i = MAX - 1; i >= 0; i--) this.free.push(i); this.count = 0; }
  update(dt) {
    let c = 0;
    const pool = this.pool, free = this.free;
    free.length = 0;
    for (let i = MAX - 1; i >= 0; i--) {
      const p = pool[i];
      if (!p.on) { free.push(i); continue; }
      p.life += dt;
      if (p.life >= p.maxLife) { p.on = false; free.push(i); continue; }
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
          p.vx *= p.landK; p.vy *= p.landK;   // 땅에 닿을 때 남는 수평 속도 (불은 땅을 타고 더 번짐)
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
  color: '#ccc', alpha: 1, rot: 0, rotVel: 0, kind: 'dust', gravity: 0, bounce: 0.35, drag: 0, layer: 'top', landK: 0.6,
  owner: null, src: null,
};
