// 전투(sim) → 화면(rig): 유닛마다 뼈 행렬을 쓰고, 화면 밖은 건너뛰고, 멀면 거친 모양으로.
import * as THREE from '../lib/three.module.min.js';
import { Rig } from './rig.js';
import * as M from './models.js';
import { RIG, frames, animate, gunMatrix } from './pose.js';
const q = new THREE.Quaternion(), dq = new THREE.Quaternion(), m4 = new THREE.Matrix4(), v = new THREE.Vector3(), v2 = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
const sph = new THREE.Sphere(), fr = new THREE.Frustum();
const rnd = (a, b) => a + Math.random() * (b - a);

export class View {
  constructor(scene) {
    this.ape = new Rig(scene, { geo: [M.apeGeo(0.085, 0), M.apeGeo(0.16, 1), M.apeGeo(0.25, 2)], bones: 13 });
    this.man = new Rig(scene, { geo: [M.manGeo(0.045, 0), M.manGeo(0.085, 1), M.manGeo(0.13, 2)], bones: 13, cap: 256 });
    this.hat = new Rig(scene, { geo: [M.helmetGeo(0.045), M.helmetGeo(0.09), M.helmetGeo(0.14)], bones: 1, cap: 256 });
    this.gun = new Rig(scene, { geo: [M.rifleGeo(0.022), M.rifleGeo(0.045), M.rifleGeo(0.07)], bones: 1, cap: 256 });
    this.rigs = [this.ape, this.man, this.hat, this.gun]; this.loose = []; this.lodK = 1;
  }
  clear() { for (const r of this.rigs) r.clear(); this.loose.length = 0; }
  // 손·머리에 붙어 있던 물건을 떼어 날림. c = 물건 가운데(모델 좌표)
  drop(rig, row, c, vel, r) {
    const d = rig.data, o = row * rig.w * 4; m4.set(d[o], d[o + 1], d[o + 2], d[o + 3], d[o + 4], d[o + 5], d[o + 6], d[o + 7], d[o + 8], d[o + 9], d[o + 10], d[o + 11], 0, 0, 0, 1);
    const p = { rig, row, c: new THREE.Vector3(...c), q: new THREE.Quaternion(), s: 1, r, t: 0, x: new THREE.Vector3() }; m4.decompose(v, p.q, v2); p.s = v2.x; p.x.copy(p.c).applyMatrix4(m4);
    p.v = new THREE.Vector3(vel[0] * 0.6 + rnd(-1.5, 1.5), Math.max(vel[1], 1) * 0.8 + rnd(1.5, 4), vel[2] * 0.6 + rnd(-1.5, 1.5)); p.w = new THREE.Vector3(rnd(-9, 9), rnd(-9, 9), rnd(-9, 9)); this.loose.push(p);
  }
  looseStep(dt) {
    for (const p of this.loose) {
      if (p.rest) continue; p.v.y -= 17 * dt; p.x.addScaledVector(p.v, dt); p.t += dt;
      if (p.x.y < p.r) { p.x.y = p.r; if (p.v.y < -1.2) { p.v.y *= -0.38; p.w.multiplyScalar(0.6); } else p.v.y = 0; const f = Math.exp(-5 * dt); p.v.x *= f; p.v.z *= f; p.w.multiplyScalar(f); if (p.v.lengthSq() < 0.02 && p.w.lengthSq() < 0.1) p.rest = true; }
      dq.set(p.w.x * dt * 0.5, p.w.y * dt * 0.5, p.w.z * dt * 0.5, 0).multiply(p.q); p.q.set(p.q.x + dq.x, p.q.y + dq.y, p.q.z + dq.z, p.q.w + dq.w).normalize();
      if (p.x.y <= p.r + 0.01) { v.set(0, 1, 0).applyQuaternion(p.q); v2.set(0, p.rig === this.gun ? 0 : 1, 0); if (p.rig === this.gun) { v.set(0, 0, 1).applyQuaternion(p.q); v2.copy(v).setY(0).normalize(); } q.setFromUnitVectors(v, v2); dq.identity().slerp(q, Math.min(1, dt * 8)); p.q.premultiply(dq); }   // 바닥에 눕게
      v.copy(p.c).multiplyScalar(-p.s).applyQuaternion(p.q).add(p.x); m4.compose(v, p.q, v2.copy(one).multiplyScalar(p.s)); const e = m4.elements, d = p.rig.data, o = p.row * p.rig.w * 4;
      for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) d[o + i * 4 + j] = e[j * 4 + i];
    }
  }
  sync(sim, cam, dt, sink) {
    m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(m4);
    for (const r of this.rigs) r.begin(); this.looseStep(dt);
    const c = cam.position; let drawn = 0;
    for (const u of sim.units) {
      const ape = u.kind === 'ape', rig = ape ? this.ape : this.man, R = RIG[u.kind];
      if (u.row === undefined) { u.row = rig.alloc(); if (!ape) { u.hrow = this.hat.alloc(); u.grow = this.gun.alloc(); } }
      if (!u.alive && u.dead > sink) {   // 오래된 시체는 땅으로 가라앉음
        if (u.dead > sink + 1.5) { rig.release(u.row); u.gone = sim.dirty = true; continue; }
        if (u.asleep) for (let i = 1; i < 39; i += 3) u.J[i] -= dt * (ape ? 1 : 0.5); u.frozen = false;
      }
      sph.center.set(u.x, u.rag ? u.J[1] : 1, u.z); sph.radius = ape ? 3.4 : 2.2;
      const vis = fr.intersectsSphere(sph); if (!vis && !u.drop) { u.frozen = u.frozen && u.asleep; continue; }
      const dd = Math.hypot(u.x - c.x, c.y, u.z - c.z) * this.lodK, far = dd < (ape ? 20 : 13) ? 0 : dd < (ape ? 48 : 32) ? 1 : 2;
      const off = u.row * rig.w * 4;
      if (!u.frozen) {
        let ex = null; if (!u.rag) { if (u.getup > 0) ex = u.ex; else ex = animate(u, u.J); }
        frames(R, u.J, ex, u.scale, rig.data, off); u.frozen = !!u.asleep;
        if (!ape && (u.hat || u.drop)) {
          const h = u.hrow * 12; this.hat.data.set(rig.data.subarray(off + 24, off + 36), h);
          const g = u.grow * 12; if (ex && u.getup <= 0) gunMatrix(this.gun.data, g, u.scale); else this.handGun(u, g);
        }
      }
      if (u.drop) { u.drop[0] ||= 0; this.drop(this.hat, u.hrow, [0, 1.72, 0], u.drop, 0.12); this.drop(this.gun, u.grow, [0, 0, 0.25], u.drop, 0.06); u.drop = null; u.hat = false; }
      if (!vis || Math.hypot(u.x - c.x, c.y - 1, u.z - c.z) < (ape ? 2.6 : 1.5)) continue; drawn++;   // 카메라에 너무 붙은 유닛은 숨김
      rig.add(u.row, far, u.flash * 0.75, u.shade);
      if (!ape && u.hat) { this.hat.add(u.hrow, far, 0, u.shade); this.gun.add(u.grow, far, 0, 1); }
    }
    for (const p of this.loose) { sph.center.copy(p.x); sph.radius = 1; if (fr.intersectsSphere(sph)) { const d = Math.hypot(p.x.x - c.x, c.y, p.x.z - c.z) * this.lodK; p.rig.add(p.row, d < 13 ? 0 : d < 32 ? 1 : 2, 0, 1); }; }
    // 떨어진 물건이 너무 많으면 오래된 것부터 치움
    while (this.loose.length > 1200) { const p = this.loose.shift(); p.rig.release(p.row); }
    for (const r of this.rigs) r.end(); return drawn;
  }
  // 넘어진 동안엔 오른손(−x쪽) 아래팔에 총이 매달림
  handGun(u, g) {
    const J = u.J, x = J[24], y = J[25], z = J[26]; v.set(x - J[18], y - J[19], z - J[20]).normalize(); q.setFromUnitVectors(v2.set(0, 0, 1), v); m4.compose(v.set(x, y, z), q, v2.copy(one).multiplyScalar(u.scale));
    const e = m4.elements, d = this.gun.data; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) d[g + i * 4 + j] = e[j * 4 + i];
  }
  tris() { let t = 0; for (const r of this.rigs) for (const l of r.lod) t += l.n * l.tris * 2; return t; }
}
