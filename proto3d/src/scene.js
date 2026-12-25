// 무대: 햇빛 드는 풀밭, 나무·바위 테두리, 하늘
import * as THREE from '../lib/three.module.min.js';
import { Rig } from './rig.js';
import { treeGeo, pineGeo, rockGeo } from './models.js';
let seed = 7; const R = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646, rnd = (a, b) => a + R() * (b - a);

export function makeStage(scene, B) {
  const horizon = '#dff0ea'; scene.fog = new THREE.Fog(horizon, 95, 330); scene.background = new THREE.Color(horizon);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(600, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { a: { value: new THREE.Color(horizon) }, b: { value: new THREE.Color('#7fc3e6') } },
    vertexShader: 'varying float h; void main(){ h=normalize(position).y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying float h; uniform vec3 a,b; void main(){ gl_FragColor=vec4(mix(a,b,smoothstep(.02,.5,h)),1.);\n#include <colorspace_fragment>\n}' })); sky.renderOrder = -1; scene.add(sky);
  scene.add(new THREE.HemisphereLight('#f4fbff', '#cfc79a', 1.55));
  const sun = new THREE.DirectionalLight('#fff3d8', 2.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05; scene.add(sun, sun.target);

  // 바닥: 경계가 또렷한 풀·흙 얼룩
  const S = 2048, size = 420, cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d'), px = S / size;
  c.fillStyle = '#a5c66d'; c.fillRect(0, 0, S, S);
  const blob = (x, y, r, col, n = 14) => { c.fillStyle = col; c.beginPath(); const p = []; for (let i = 0; i < n; i++) { const a = (i / n) * 6.283, k = r * rnd(0.72, 1.2); p.push([x + Math.cos(a) * k * 1.25, y + Math.sin(a) * k]); } for (let i = 0; i < n; i++) { const a = p[i], b = p[(i + 1) % n]; const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2; i ? c.quadraticCurveTo(a[0], a[1], mx, my) : c.moveTo(mx, my); } c.quadraticCurveTo(p[0][0], p[0][1], (p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2); c.fill(); };
  for (let i = 0; i < 330; i++) blob(rnd(0, S), rnd(0, S), rnd(3, 13) * px, i % 2 ? '#b2d079' : '#9abd62');
  for (let i = 0; i < 46; i++) { const a = rnd(0, 6.28), d = Math.sqrt(R()) * 62; const x = S / 2 + Math.cos(a) * d * px, y = S / 2 + Math.sin(a) * d * px, r = rnd(2, 8) * px; blob(x, y, r + 5, '#c0c47c'); blob(x, y, r, '#d3c390'); }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
  const g = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshLambertMaterial({ map: tex })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; scene.add(g);
  const far = new THREE.Mesh(new THREE.CircleGeometry(900, 40), new THREE.MeshLambertMaterial({ color: '#a5c66d' })); far.rotation.x = -Math.PI / 2; far.position.y = -0.3; scene.add(far);
  // 먼 언덕
  const hm = ['#93b765', '#86ad66', '#a3c274'].map((k) => new THREE.MeshLambertMaterial({ color: k })), hg = new THREE.SphereGeometry(1, 28, 14);
  for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283 + rnd(-0.1, 0.1), d = rnd(190, 280), h = new THREE.Mesh(hg, hm[i % 3]); h.position.set(Math.cos(a) * d, -4, Math.sin(a) * d); h.scale.set(rnd(40, 70), rnd(14, 34), rnd(40, 70)); scene.add(h); }
  // 풀 포기: 바람에 살랑
  const blades = [], up = []; for (let i = 0; i < 6; i++) { const a = rnd(0, 6.28), r = rnd(0, 0.12), h = rnd(0.1, 0.24), w = 0.028, x = Math.cos(a) * r, z = Math.sin(a) * r, b = rnd(0, 3.14), lx = Math.cos(a) * 0.12, lz = Math.sin(a) * 0.12; blades.push(x - Math.cos(b) * w, 0, z - Math.sin(b) * w, x + Math.cos(b) * w, 0, z + Math.sin(b) * w, x + lx, h, z + lz); up.push(0, 1, 0, 0, 1, 0, 0, 1, 0); }
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(blades, 3)); gg.setAttribute('normal', new THREE.Float32BufferAttribute(up, 3));
  const gm = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), time = { value: 0 };
  gm.onBeforeCompile = (s) => { s.uniforms.uT = time; s.vertexShader = 'uniform float uT;\n' + s.vertexShader.replace('#include <begin_vertex>', 'vec3 transformed=position; transformed.x+=position.y*.5*sin(uT*1.8+instanceMatrix[3].x*.35+instanceMatrix[3].z*.2);'); };
  const N = 13000, tufts = new THREE.InstancedMesh(gg, gm, N), o = new THREE.Object3D(), col = new THREE.Color();
  for (let i = 0; i < N; i++) { const a = rnd(0, 6.283), d = Math.sqrt(R()) * 105; o.position.set(Math.cos(a) * d, 0, Math.sin(a) * d); o.rotation.y = rnd(0, 6.28); o.scale.setScalar(rnd(0.7, 1.5)); o.updateMatrix(); tufts.setMatrixAt(i, o.matrix); tufts.setColorAt(i, col.set(['#93bb5b', '#8ab256', '#bcd983'][i % 3])); }
  tufts.frustumCulled = false; scene.add(tufts);
  const fl = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.07, 0), new THREE.MeshLambertMaterial(), 700);
  for (let i = 0; i < 700; i++) { const a = rnd(0, 6.283), d = Math.sqrt(R()) * 100; o.position.set(Math.cos(a) * d, 0.17, Math.sin(a) * d); o.scale.set(1, 0.6, 1); o.updateMatrix(); fl.setMatrixAt(i, o.matrix); fl.setColorAt(i, col.set(['#ffffff', '#ffe27a', '#f7a8b8'][i % 3])); } fl.frustumCulled = false; scene.add(fl);
  // 나무·바위 (유닛과 같은 외곽선)
  const still = (geo, cell, lo, list) => { const r = new Rig(scene, { geo: [geo(cell), geo(lo)], bones: 1, cap: list.length }); r.begin(); for (const [x, z, s, y] of list) { const k = r.alloc(), c = Math.cos(y) * s, n = Math.sin(y) * s; r.data.set([c, 0, n, x, 0, s, 0, 0, -n, 0, c, z], k * 12); r.add(k, Math.hypot(x, z) > 100 ? 1 : 0, 0, rnd(0.93, 1.06)); } r.end(); };
  const ringy = (n, a, b, s0, s1) => Array.from({ length: n }, () => { const t = rnd(0, 6.283), d = rnd(a, b), k = 1 / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t))) * 0.93; return [Math.cos(t) * d * k, Math.sin(t) * d * k, rnd(s0, s1), rnd(0, 6.28)]; });
  still(treeGeo, 0.2, 0.45, ringy(90, B + 9, B + 52, 1.1, 2.1)); still(pineGeo, 0.16, 0.4, ringy(90, B + 12, B + 60, 1.2, 2.4)); still(rockGeo, 0.12, 0.25, ringy(46, B + 4, B + 26, 0.7, 2));
  return { sun, tick: (dt) => (time.value += dt) };
}
