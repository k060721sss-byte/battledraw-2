// 많은 유닛을 한 번에 그리는 부분. 관절 행렬을 텍스처 한 장에 담아 GPU로 보내고, 종류마다 몸통·외곽선 두 번만 그림.
import * as THREE from '../lib/three.module.min.js';

const SKIN = `
uniform highp sampler2D boneTex; attribute vec4 aSkin; attribute float aRow;
void bones(out vec4 r0, out vec4 r1, out vec4 r2){
  int y=int(aRow+.5), a=int(aSkin.x+.5)*3, b=int(aSkin.y+.5)*3; float w=aSkin.z;
  r0=texelFetch(boneTex,ivec2(a,y),0); r1=texelFetch(boneTex,ivec2(a+1,y),0); r2=texelFetch(boneTex,ivec2(a+2,y),0);
  if(w<.995){ r0=mix(texelFetch(boneTex,ivec2(b,y),0),r0,w); r1=mix(texelFetch(boneTex,ivec2(b+1,y),0),r1,w); r2=mix(texelFetch(boneTex,ivec2(b+2,y),0),r2,w); }
}
`;
const POS = `vec4 sp=vec4(position,1.); vec3 transformed=vec3(dot(bR0,sp),dot(bR1,sp),dot(bR2,sp));`;
export const INK = { value: new THREE.Color('#1a1a1a') };
export const outlineK = { value: 0.0021 };   // 화면 거리 1m당 선 굵기(m)
let toonMap;
function gradient() {
  if (toonMap) return toonMap;
  toonMap = new THREE.DataTexture(new Uint8Array([150, 150, 205, 255, 255, 255]), 6, 1, THREE.RedFormat);
  toonMap.minFilter = toonMap.magFilter = THREE.NearestFilter; toonMap.needsUpdate = true;
  return toonMap;
}

export class Rig {
  constructor(scene, { geo, bones, cap = 64, cast = true, mix = '#5d5b66' }) {
    this.bones = bones; this.w = bones * 3; this.cap = 0; this.scene = scene;
    this.free = []; this.top = 0;
    this.tex = { value: null };
    const tex = this.tex, c2 = { value: new THREE.Color(mix) };
    const body = new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: gradient() });
    body.onBeforeCompile = (s) => {
      s.uniforms.boneTex = tex; s.uniforms.uC2 = c2;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + SKIN + 'attribute float aMix; attribute vec2 aFx; varying float vMix; varying vec2 vFx;')
        .replace('#include <beginnormal_vertex>', 'vec4 bR0,bR1,bR2; bones(bR0,bR1,bR2); vec3 objectNormal=normalize(vec3(dot(bR0.xyz,normal),dot(bR1.xyz,normal),dot(bR2.xyz,normal))); vMix=aMix; vFx=aFx;')
        .replace('#include <begin_vertex>', POS);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uC2; varying float vMix; varying vec2 vFx;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb=mix(diffuseColor.rgb,uC2,smoothstep(.47,.53,vMix))*vFx.y;')
        .replace('#include <opaque_fragment>', 'outgoingLight=mix(outgoingLight,vec3(1.),vFx.x);\n#include <opaque_fragment>');
    };
    const line = new THREE.ShaderMaterial({ side: THREE.BackSide, fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), boneTex: tex, ink: INK, k: outlineK },
      vertexShader: SKIN + `uniform float k;
        #include <fog_pars_vertex>
        void main(){ vec4 bR0,bR1,bR2; bones(bR0,bR1,bR2); ${POS}
          vec3 n=normalize(vec3(dot(bR0.xyz,normal),dot(bR1.xyz,normal),dot(bR2.xyz,normal)));
          float d=distance(cameraPosition,transformed);
          transformed+=n*aSkin.w*clamp(d*k,.008,.075);
          vec4 mvPosition=viewMatrix*vec4(transformed,1.); gl_Position=projectionMatrix*mvPosition;
          if(aSkin.w<.5) gl_Position=vec4(2.,2.,2.,1.);
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform vec3 ink;
        #include <common>
        #include <fog_pars_fragment>
        void main(){ gl_FragColor=vec4(ink,1.);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }` });
    line.uniforms.boneTex = tex; line.uniforms.ink = INK; line.uniforms.k = outlineK;
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    depth.onBeforeCompile = (s) => {
      s.uniforms.boneTex = tex;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>' + SKIN).replace('#include <begin_vertex>', 'vec4 bR0,bR1,bR2; bones(bR0,bR1,bR2);' + POS);
    };
    // 가까운 것은 고운 모양, 먼 것은 거친 모양
    this.lod = geo.map((g) => {
      const G = new THREE.InstancedBufferGeometry(); G.index = g.index; for (const k in g.attributes) G.setAttribute(k, g.attributes[k]);
      G.instanceCount = 0;
      const m = new THREE.Mesh(G, body), o = new THREE.Mesh(G, line);
      m.customDepthMaterial = depth; m.castShadow = cast; m.receiveShadow = true; m.frustumCulled = o.frustumCulled = false;
      m.matrixAutoUpdate = o.matrixAutoUpdate = false;
      scene.add(m, o);
      return { G, m, o, n: 0, tris: g.index.count / 3 };
    });
    this.grow(cap);
  }
  grow(cap) {
    const old = this.data; this.cap = cap;
    this.data = new Float32Array(cap * this.w * 4); if (old) this.data.set(old);
    this.tex.value?.dispose();
    const t = new THREE.DataTexture(this.data, this.w, cap, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; this.tex.value = t;
    for (const l of this.lod) {
      const at = (n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * n), n); a.setUsage(THREE.DynamicDrawUsage); return a; };
      l.G.dispose(); l.G.setAttribute('aRow', (l.row = at(1))); l.G.setAttribute('aFx', (l.fx = at(2)));
    }
  }
  alloc() { if (this.free.length) return this.free.pop(); if (this.top >= this.cap) this.grow(this.cap * 2); return this.top++; }
  release(r) { this.free.push(r); }
  clear() { this.free.length = 0; this.top = 0; }
  begin() { for (const l of this.lod) l.n = 0; }
  add(row, lv, flash, shade) { const l = this.lod[Math.min(lv, this.lod.length - 1)], i = l.n++; l.row.array[i] = row; l.fx.array[i * 2] = flash; l.fx.array[i * 2 + 1] = shade; }
  end() {
    this.tex.value.needsUpdate = true;
    for (const l of this.lod) {
      l.G.instanceCount = l.n; l.m.visible = l.o.visible = l.n > 0;
      if (!l.n) continue;
      l.row.clearUpdateRanges(); l.row.addUpdateRange(0, l.n); l.row.needsUpdate = true;
      l.fx.clearUpdateRanges(); l.fx.addUpdateRange(0, l.n * 2); l.fx.needsUpdate = true;
    }
  }
}
