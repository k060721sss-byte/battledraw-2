// 먼지·불꽃·충격파·유령·체력바·떨어지는 헬멧과 총
import * as THREE from '../lib/three.module.min.js';
import { build, ell, cone } from './mesh.js';
import { play } from './sfx.js';
const rnd = (a, b) => a + Math.random() * (b - a), dummy = new THREE.Object3D(), V = new THREE.Vector3();
const COL = { dust: '#e9dcbc', dirt: '#b79a68', fire: '#ffd84d', hot: '#fff6c8', star: '#ffe27a', fur: '#55545e', white: '#ffffff' };
const lin = {}; for (const k in COL) { const c = new THREE.Color(COL[k]); lin[k] = [c.r, c.g, c.b]; }

export class Fx {
  constructor(scene) {
    this.shake = 0; this.scene = scene;
    const im = (g, m, n) => { const o = new THREE.InstancedMesh(g, m, n); o.frustumCulled = false; o.count = 0; scene.add(o); return o; };
    this.max = 2600; this.p = []; this.cool = [];
    this.puffs = im(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshLambertMaterial({ emissive: '#4f4838' }), this.max);
    this.puffs.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3), 3);
    const tg = new THREE.CylinderGeometry(0.028, 0.028, 1, 5); tg.rotateX(Math.PI / 2);
    this.tracers = im(tg, new THREE.MeshBasicMaterial({ color: '#ffe27a' }), 3000);
    const gg = build([
      { c: '#ffffff', k: 0.15, p: [ell([0, 0.62, 0], [0.32, 0.36, 0.3]), cone([0, 0.5, 0], [0, 0.05, -0.12], 0.29, 0.05), ell([0.33, 0.5, 0.05], [0.12, 0.07, 0.07]), ell([-0.33, 0.5, 0.05], [0.12, 0.07, 0.07])] },
      { c: '#1a1a1a', max: 0.03, mirror: 1, p: [ell([0.1, 0.7, 0.28], [0.035, 0.055, 0.03])] }], 0.07);
    this.ghosts = im(gg, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.72, depthWrite: false }), 160); this.gl = [];
    const ring = new THREE.RingGeometry(0.82, 1, 48); ring.rotateX(-Math.PI / 2);
    this.rings = Array.from({ length: 14 }, () => { const m = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: '#fffaf0', transparent: true, depthWrite: false })); m.visible = false; m.position.y = 0.06; scene.add(m); return m; }); this.ri = 0;
    // 바닥 균열 자국
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; const x = cv.getContext('2d'); x.translate(128, 128); x.fillStyle = 'rgba(70,52,30,.32)'; x.beginPath();
    for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283, r = i % 2 ? rnd(34, 50) : rnd(56, 70); x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.fill();
    x.strokeStyle = 'rgba(45,33,20,.8)'; x.lineJoin = 'round';
    for (let i = 0; i < 9; i++) { let a = (i / 9) * 6.283 + rnd(-0.2, 0.2), r = 12; x.beginPath(); x.lineWidth = rnd(3, 6); x.moveTo(Math.cos(a) * r, Math.sin(a) * r); while (r < rnd(75, 118)) { r += rnd(14, 24); a += rnd(-0.2, 0.2); x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.stroke(); }
    const ct = new THREE.CanvasTexture(cv); ct.colorSpace = THREE.SRGBColorSpace; const cg = new THREE.PlaneGeometry(5, 5); cg.rotateX(-Math.PI / 2);
    this.cracks = im(cg, new THREE.MeshBasicMaterial({ map: ct, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }), 90); this.ci = 0;
    const bar = new THREE.PlaneGeometry(1, 1); this.barB = im(bar, new THREE.MeshBasicMaterial({ color: '#1a1a1a' }), 400); this.barF = im(bar, new THREE.MeshBasicMaterial({ color: '#58c26a' }), 400);
    this.props = [];
  }
  clear() { this.p.length = 0; this.gl.length = 0; this.cracks.count = this.ci = 0; this.props.length = 0; for (const r of this.rings) r.visible = false; }
  // 입자: 위치 속도 크기 수명 색 중력 커지는 정도
  add(x, y, z, vx, vy, vz, s, life, c, g = 0, grow = 0) { if (this.p.length < this.max) this.p.push({ x, y, z, vx, vy, vz, s, t: 0, life, c: lin[c], g, grow }); }
  puff(x, y, z, s, n, sp = 1.2, c = 'dust') { for (let i = 0; i < n; i++) { const a = rnd(0, 6.283), v = rnd(0.3, 1) * sp; this.add(x + Math.cos(a) * s * 0.6, y + s * 0.5, z + Math.sin(a) * s * 0.6, Math.cos(a) * v, rnd(0.2, 1) * sp * 0.6, Math.sin(a) * v, s * rnd(0.6, 1.2), rnd(0.35, 0.75), c, 0, 0.7); } }
  jolt(x, z, k) { const c = this.cam; if (c) this.shake = Math.max(this.shake, k / (1 + Math.hypot(x - c.position.x, c.position.y, z - c.position.z) / 14)); }
  step(u) { const f = Math.sin(u.yaw), g = Math.cos(u.yaw); this.puff(u.x + f, 0, u.z + g, 0.24, 4, 1.6); play('ape_step', u.x, u.z, 0.8, 0.05); this.jolt(u.x, u.z, 0.06); }
  roar(u) { play('ape_rage', u.x, u.z, 1, 0.5); }
  pound(u, q) { if (Math.random() < 0.05) this.puff(u.x, 0, u.z, 0.15, 1); }
  whoosh() {}
  slam(x, z, u) {
    this.puff(x, 0, z, 0.42, 14, 5.5); this.puff(x, 0, z, 0.3, 8, 2.5, 'dirt');
    for (let i = 0; i < 12; i++) { const a = rnd(0, 6.28), v = rnd(1.5, 5); this.add(x, 0.1, z, Math.cos(a) * v, rnd(4, 9), Math.sin(a) * v, rnd(0.05, 0.13), rnd(0.6, 1.1), 'dirt', -20); }
    const r = this.rings[this.ri++ % this.rings.length]; r.visible = true; r.t = 0; r.position.set(x, 0.07, z);
    dummy.position.set(x, 0.02, z); dummy.rotation.set(0, rnd(0, 6.28), 0); dummy.scale.setScalar(rnd(0.8, 1.05)); dummy.updateMatrix(); this.cracks.setMatrixAt(this.ci++ % 90, dummy.matrix); this.cracks.count = Math.min(90, this.ci); this.cracks.instanceMatrix.needsUpdate = true;
    play('ape_slam', x, z, 1.1); this.jolt(x, z, 0.55);
  }
  bash(o, k) {
    const y = 1.2; for (let i = 0; i < 6 * k + 2; i++) { const a = rnd(0, 6.28), v = rnd(3, 7); this.add(o.x, y, o.z, Math.cos(a) * v, rnd(-1, 4), Math.sin(a) * v, rnd(0.05, 0.11), rnd(0.15, 0.3), 'star'); }
    this.add(o.x, y, o.z, 0, 0, 0, 0.4 * k + 0.2, 0.09, 'hot', 0, 1); play('bash', o.x, o.z, 0.5 + k * 0.5); this.jolt(o.x, o.z, 0.14 * k);
  }
  gun(x, y, z, dx, dz) { this.add(x + dx * 0.12, y, z + dz * 0.12, dx * 2, 0, dz * 2, 0.17, 0.06, 'hot', 0, 0.6); this.add(x + dx * 0.3, y, z + dz * 0.3, dx * 3, 0, dz * 3, 0.1, 0.06, 'fire', 0, 0.6); this.add(x + dx * 0.3, y, z + dz * 0.3, dx * 1.2, 0.6, dz * 1.2, 0.1, 0.5, 'dust', 0, 1); play('gun', x, z, 0.6, 0.045); }
  spark(x, y, z) { for (let i = 0; i < 3; i++) this.add(x, y + rnd(-0.3, 0.3), z, rnd(-3, 3), rnd(0, 3), rnd(-3, 3), rnd(0.03, 0.07), rnd(0.12, 0.3), i ? 'star' : 'fur', -8); }
  land(u, h) { const b = u.kind === 'ape'; this.puff(u.x, 0, u.z, b ? 0.5 : 0.2, b ? 14 : 4, b ? 4 : 1.8); play(b ? 'fall_heavy' : 'fall', u.x, u.z, b ? 1 : 0.35, 0.06); if (b) this.jolt(u.x, u.z, 0.35); }
  die(u, vx, vy, vz) {
    this.gl.length < 160 && this.gl.push({ u, t: -1.1, w: rnd(0, 6), s: u.kind === 'ape' ? 1.35 : 0.8 });
    if (u.kind === 'man') u.drop = [vx, vy, vz];
  }
  update(dt, sim, cam) {
    this.cam = cam; this.shake *= Math.exp(-7 * dt);
    const P = this.p, M = this.puffs.instanceMatrix.array, C = this.puffs.instanceColor.array; let n = 0;
    for (let i = 0; i < P.length; i++) {
      const p = P[i]; p.t += dt; if (p.t >= p.life) continue; p.vy += p.g * dt; const d = p.g ? 1 : Math.exp(-4 * dt); p.vx *= d; p.vz *= d; if (!p.g) p.vy *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0) { p.y = 0; p.vy *= -0.3; }
      const k = p.t / p.life, s = p.s * (1 + p.grow * k) * (1 - k * k * k), o = n * 16;
      M.fill(0, o, o + 16); M[o] = M[o + 5] = M[o + 10] = s; M[o + 12] = p.x; M[o + 13] = p.y; M[o + 14] = p.z; M[o + 15] = 1; C.set(p.c, n * 3); P[n++] = p;
    }
    P.length = n; this.puffs.count = n; this.puffs.instanceMatrix.needsUpdate = this.puffs.instanceColor.needsUpdate = true;
    n = 0; for (const b of sim.bullets) { if (n >= 3000) break; dummy.position.set(b.x, b.y, b.z); V.set(b.x + b.dx, b.y + b.dy, b.z + b.dz); dummy.scale.set(1, 1, 1.5); dummy.lookAt(V); dummy.updateMatrix(); this.tracers.setMatrixAt(n++, dummy.matrix); }
    this.tracers.count = n; this.tracers.instanceMatrix.needsUpdate = true;
    n = 0; this.gl = this.gl.filter((g) => (g.t += dt) < 3);
    for (const g of this.gl) { if (g.t < 0) { g.x = g.u.x; g.z = g.u.z; continue; } const k = g.t / 3; dummy.position.set(g.x + Math.sin(g.t * 3 + g.w) * 0.25, 0.5 + g.t * 1.7, g.z); dummy.rotation.set(0, Math.atan2(cam.position.x - g.x, cam.position.z - g.z), Math.sin(g.t * 3 + g.w) * 0.15); dummy.scale.setScalar(g.s * Math.min(1, g.t * 4) * (1 - k * k * k)); dummy.updateMatrix(); this.ghosts.setMatrixAt(n++, dummy.matrix); }
    this.ghosts.count = n; this.ghosts.instanceMatrix.needsUpdate = true;
    for (const r of this.rings) if (r.visible) { r.t += dt; const k = r.t / 0.45; if (k >= 1) r.visible = false; else { r.scale.setScalar(0.6 + 4.2 * (1 - (1 - k) ** 3)); r.material.opacity = 0.85 * (1 - k); } }
    n = 0; for (const u of sim.units) if (u.kind === 'ape' && u.alive && u.hpT > 0 && n < 400) {
      const cd = Math.hypot(u.x - cam.position.x, u.z - cam.position.z), bs = Math.min(1, cd / 13); if (cd < 5) continue;   // 카메라 코앞에선 화면을 가리지 않게
      const y = 2.75 * u.scale; dummy.quaternion.copy(cam.quaternion); dummy.position.set(u.x, y, u.z); dummy.scale.set(1.5 * bs, 0.17 * bs, 1); dummy.updateMatrix(); this.barB.setMatrixAt(n, dummy.matrix);
      const k = Math.max(0, u.hp / u.max); V.set((k - 1) * 0.71 * bs, 0, 0.03).applyQuaternion(cam.quaternion); dummy.position.add(V); dummy.scale.set(1.42 * k * bs, 0.09 * bs, 1); dummy.updateMatrix(); this.barF.setMatrixAt(n++, dummy.matrix); }
    this.barB.count = this.barF.count = n; this.barB.instanceMatrix.needsUpdate = this.barF.instanceMatrix.needsUpdate = true;
  }
}
