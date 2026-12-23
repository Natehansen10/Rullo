// The riding world. Give it a path and it draws land, road, plants, water and sky around any point on it.
// Everything is generated in the browser from the course file: there are no models, textures or map tiles to download.
import * as THREE from 'three';
import { clamp, lerp, ss, noise, fbm, ridged, rng } from './noise.js';
import { makeLand } from './land.js';
import { spruce, aspen, tuft, flowers, rock } from './plants.js';

const C = (r, g, b) => new THREE.Color(r, g, b);
export const LIGHTS = {
  golden: { el: 15, az: 318, sun: C(1, 0.72, 0.42), sunI: 6.4, sky: C(0.55, 0.68, 0.95), ground: C(0.5, 0.38, 0.2), hemi: 2.3, zenith: C(0.05, 0.2, 0.56), horizon: C(0.8, 0.56, 0.38), glow: C(1.9, 0.86, 0.26), cloud: C(1.7, 1.12, 0.74), shade: C(0.4, 0.42, 0.58), haze: 11500, exposure: 1.12 },
  midday: { el: 52, az: 160, sun: C(1, 0.95, 0.86), sunI: 5, sky: C(0.6, 0.76, 1), ground: C(0.4, 0.37, 0.22), hemi: 2.2, zenith: C(0.085, 0.27, 0.72), horizon: C(0.68, 0.86, 1.02), glow: C(0.5, 0.45, 0.35), cloud: C(1.9, 1.9, 1.9), shade: C(0.85, 0.94, 1.08), haze: 14000, exposure: 0.92 },
  dusk: { el: 4.5, az: 330, sun: C(1, 0.42, 0.24), sunI: 3, sky: C(0.42, 0.45, 0.8), ground: C(0.26, 0.2, 0.24), hemi: 2.1, zenith: C(0.05, 0.075, 0.2), horizon: C(0.62, 0.33, 0.32), glow: C(1.3, 0.42, 0.18), cloud: C(0.85, 0.42, 0.38), shade: C(0.17, 0.15, 0.26), haze: 9500, exposure: 1.08 },
};

const GLSL_NOISE = `
float h21(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`;
const GLSL_SKY = `
uniform vec3 uSun,uZenith,uHorizon,uGlow; uniform float uHaze;
vec3 skyBase(vec3 d){
  float h=max(d.y,0.); vec3 c=mix(uHorizon,uZenith,1.-exp(-h*3.6));
  float m=max(dot(d,uSun),0.);
  return c+uGlow*(pow(m,5.)*.26+pow(m,40.)*.5)*exp(-h*2.2);
}
vec3 haze(vec3 c, vec3 rel){
  float d=length(rel); vec3 v=rel/max(d,.001);
  float f=1.-exp(-pow(d/uHaze,1.15)*mix(1.,.45,smoothstep(0.,.16,v.y)));
  return mix(c, skyBase(normalize(vec3(v.x,max(v.y,0.)*.6+.015,v.z))), f);
}`;

const CHUNK = 128, RANGE = 1000, SEG = 40, GRASS_SEG = 10;

export class World {
  constructor(canvas, path, { quality = 1 } = {}) {
    this.path = path; this.land = makeLand(path); this.quality = quality;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.4, 19000);
    this.U = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uZenith: { value: C(0, 0, 0) }, uHorizon: { value: C(0, 0, 0) }, uGlow: { value: C(0, 0, 0) }, uCloud: { value: C(1, 1, 1) }, uShade: { value: C(1, 1, 1) }, uHaze: { value: 8000 }, uTime: { value: 0 } };
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true;
    const sh = this.sun.shadow; sh.mapSize.set(2048, 2048); sh.bias = -0.0006; sh.normalBias = 0.25; sh.radius = 2.5;
    Object.assign(sh.camera, { left: -85, right: 85, top: 85, bottom: -85, near: 1, far: 900 });
    this.hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
    this.scene.add(this.sun, this.sun.target, this.hemi);
    this.materials(); this.sky(); this.mountains(); this.water(); this.plants();
    this.chunks = new Map(); this.segs = new Map(); this.grass = new Map(); this.queue = [];
    this.cam = { x: 0, y: 0, z: 0 }; this.p = {}; this.a = {}; this.look = new THREE.Vector3(); this.lean = 0;
    this.farMesh(); this.setLight('golden');
  }

  setLight(name) {
    const L = LIGHTS[name], el = (L.el * Math.PI) / 180, az = (L.az * Math.PI) / 180, U = this.U;
    this.light = name;
    U.uSun.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
    U.uZenith.value.copy(L.zenith); U.uHorizon.value.copy(L.horizon); U.uGlow.value.copy(L.glow); U.uCloud.value.copy(L.cloud); U.uShade.value.copy(L.shade); U.uHaze.value = L.haze;
    this.sun.color.copy(L.sun); this.sun.intensity = L.sunI; this.hemi.color.copy(L.sky); this.hemi.groundColor.copy(L.ground); this.hemi.intensity = L.hemi;
    this.renderer.toneMappingExposure = L.exposure;
  }

  /** Lambert material with this world's haze, plus optional shader edits. */
  mat(opts, { vPars = '', vert = '', fPars = '', color = '', emit = '' } = {}) {
    const m = new THREE.MeshLambertMaterial(opts), U = this.U;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vRel; varying vec3 vW; uniform float uTime;\n${vPars}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${vert}`)
        .replace('#include <project_vertex>', `#include <project_vertex>\nvRel=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz; vW=vRel+cameraPosition;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vRel; varying vec3 vW; uniform float uTime;\n${GLSL_SKY}\n${GLSL_NOISE}\n${fPars}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
        .replace('#include <opaque_fragment>', `${emit}\noutgoingLight=haze(outgoingLight,vRel);\n#include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => vert + color + emit + vPars;
    return m;
  }

  materials() {
    const wind = (k) => `{ vec4 w0=modelMatrix*instanceMatrix*vec4(0.,0.,0.,1.); float g=sin(uTime*1.7+w0.x*.11+w0.z*.07)+.5*sin(uTime*3.9+w0.x*.5+w0.z*.3); transformed.xz+=vec2(.8,.6)*g*${k}*position.y*position.y; }`;
    // Light passing through leaves when looking toward the sun.
    const back = (k) => `{ vec3 v=normalize(vRel); outgoingLight+=diffuseColor.rgb*uGlow*pow(max(dot(v,uSun),0.),3.)*${k}; }`;
    this.mLand = this.mat({ vertexColors: true }, { color: `{ float d=length(vRel); float a=vn(vW.xz*.9), b=vn(vW.xz*.17), c=vn(vW.xz*vec2(5.,5.)); float k=1.-smoothstep(60.,420.,d); diffuseColor.rgb*=1.+((a-.5)*.42+(c-.5)*.4)*k+(b-.5)*.36; }` });
    this.mRoad = this.mat({}, {
      vPars: 'attribute vec2 road; varying vec2 vR;', vert: 'vR=road;', fPars: 'varying vec2 vR;',
      color: `{
        float x=vR.x, ax=abs(x), y=vR.y, fw=fwidth(x)*.75+.004, dist=length(vRel), near=1.-smoothstep(15.,90.,dist);
        float g=vn(vec2(x*22.,y*22.)), g2=vn(vec2(x*70.,y*70.)), big=vn(vec2(x*.7,y*.045)), patchy=vn(vec2(x*.25+9.,y*.02));
        vec3 c=vec3(.082,.08,.079)*(.9+.24*big)*(1.+((g-.5)*.32+(g2-.5)*.5)*near);
        c*=1.+.17*(exp(-pow((ax-1.75)*1.9,2.)));                       // lanes polished by tires
        c*=mix(1.,.8,smoothstep(.62,.7,patchy)*.6);
        float wear=.72+.28*vn(vec2(x*9.,y*2.3));
        float edge=smoothstep(fw,0.,abs(ax-3.28)-.055)*wear;
        float dash=smoothstep(.0,.08,fract(y/12.)-.0)*step(fract(y/12.),.3);
        float mid=smoothstep(fw,0.,abs(x)-.06)*dash*wear;
        c=mix(c,vec3(.62,.61,.57),edge*.9); c=mix(c,vec3(.62,.4,.05),mid*.95);
        float rag=3.72+.16*vn(vec2(y*1.7,sign(x)*4.))+.05*g;
        vec3 gravel=vec3(.27,.235,.18)*(.72+.6*g*near+.28*(1.-near));
        c=mix(c,gravel,smoothstep(rag-.04,rag+.05,ax));
        diffuseColor.rgb=c; }`,
      emit: `{ vec3 v=normalize(vRel); float f=pow(1.-max(-v.y,0.),7.)*step(abs(vR.x),3.7); outgoingLight+=skyBase(normalize(vec3(v.x,abs(v.y)+.05,v.z)))*f*.2; }`,
    });
    this.mGrass = this.mat({ vertexColors: true, side: THREE.DoubleSide }, { vert: wind('.16'), emit: back('.75') });
    this.mFlower = this.mat({ vertexColors: true, side: THREE.DoubleSide }, { vert: wind('.12'), emit: back('.3') });
    this.mSpruce = this.mat({ vertexColors: true, side: THREE.DoubleSide }, { vert: wind('.004'), emit: back('.45') });
    this.mAspen = this.mat({ vertexColors: true, side: THREE.DoubleSide }, { vert: wind('.007'), emit: back('.8') });
    this.mPlain = this.mat({ vertexColors: true });
    this.mWood = this.mat({ color: 0x6f6252 });
    this.mWire = new THREE.LineBasicMaterial({ color: 0x2c2a28, transparent: true, opacity: 0.55 });
  }

  sky() {
    const m = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, uniforms: this.U,
      vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.); gl_Position=p.xyww; }',
      fragmentShader: `varying vec3 vD; uniform vec3 uCloud,uShade; uniform float uTime; ${GLSL_SKY} ${GLSL_NOISE}
        float fb(vec2 p){ float a=.5,s=0.; for(int i=0;i<5;i++){ s+=a*vn(p); p=mat2(1.6,1.2,-1.2,1.6)*p+7.1; a*=.5; } return s; }
        void main(){ vec3 d=normalize(vD); vec3 c=skyBase(d); float m=max(dot(d,uSun),0.);
          c+=uGlow*(smoothstep(.9997,.9999,m)*22.+pow(m,1400.)*7.+pow(m,220.)*1.1);
          if(d.y>.012){
            vec2 p=d.xz/(d.y+.09); float t=uTime*.004;
            float n=fb(p*.85+vec2(t,t*.4)), k=smoothstep(.54,.76,n), lit=smoothstep(.0,.2,n-fb(p*.85+vec2(t,t*.4)+uSun.xz*.16)+.07);
            vec3 cl=mix(uShade,uCloud,lit)+uGlow*pow(m,8.)*.5;
            float wisp=smoothstep(.45,.9,fb(vec2(p.x*.35+4.,p.y*1.5+t)))*.28;
            c=mix(c,cl,max(k*.86,wisp)*smoothstep(.012,.17,d.y));
          }
          gl_FragColor=vec4(c,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const s = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 24), m); s.frustumCulled = false; s.renderOrder = 10; this.scene.add(s);
  }

  /** A ring of far ranges that travels with the rider, so it never gets closer. */
  mountains() {
    const A = 720, R = 60, P = [], Cc = [], I = [], hs = [];
    for (let j = 0; j <= R; j++) for (let i = 0; i <= A; i++) {
      const a = ((i % A) / A) * Math.PI * 2, r = 5600 + (j / R) ** 1.25 * 10500, x = Math.cos(a) * r, z = Math.sin(a) * r;
      const tall = 0.42 + 0.75 * ss(-0.35, 0.4, fbm(Math.cos(a) * 1.7 + 3, Math.sin(a) * 1.7, 3));
      const h = -160 + ss(0, 0.62, j / R) * (320 + 3300 * tall * ridged(x / 4600 + 9, z / 4600, 7)) * (1 - 0.6 * ss(0.8, 1, j / R));
      P.push(x, h, z); hs.push(h);
    }
    const W = A + 1;
    for (let j = 0; j < R; j++) for (let i = 0; i < A; i++) { const a = j * W + i; I.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals();
    const n = g.attributes.normal;
    for (let k = 0; k < hs.length; k++) {
      const up = n.getY(k), x = P[k * 3], z = P[k * 3 + 2], line = 1250 + 380 * noise(x / 900, z / 900), snow = ss(line, line + 500, hs[k]) * ss(0.5, 0.78, up + 0.12 * noise(x / 210, z / 210)), wood = 1 - ss(420, 1050, hs[k] + 160 * noise(x / 500, z / 500));
      const c = [0.2, 0.18, 0.165]; for (let q = 0; q < 3; q++) { c[q] = lerp(c[q], [0.055, 0.082, 0.045][q], wood); c[q] = lerp(c[q], [0.86, 0.88, 0.93][q], snow); }
      Cc.push(...c);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
    this.range = new THREE.Mesh(g, this.mat({ vertexColors: true }, { color: 'diffuseColor.rgb*=.86+.28*vn(vRel.xz*.006);' }));
    this.range.frustumCulled = false; this.scene.add(this.range);
  }

  water() {
    const m = new THREE.ShaderMaterial({
      uniforms: this.U, vertexShader: 'varying vec3 vRel; varying vec2 vP; void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xz; vRel=w.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: `varying vec3 vRel; varying vec2 vP; uniform float uTime; uniform vec3 uCloud; ${GLSL_SKY} ${GLSL_NOISE}
        float H(vec2 p){ return vn(p*.55+uTime*vec2(.35,.2))*.6+vn(p*1.7-uTime*vec2(.3,.5))*.26+vn(p*4.6+uTime*.9)*.1; }
        void main(){ vec3 v=normalize(vRel); float d=length(vRel), k=1./(1.+d*.018);
          float h=H(vP); vec2 g=vec2(H(vP+vec2(.25,0.))-h,H(vP+vec2(0.,.25))-h);
          vec3 n=normalize(vec3(-g.x*k*1.5,1.,-g.y*k*1.5)); vec3 r=reflect(v,n); r.y=abs(r.y)+.02; r=normalize(r);
          float f=.03+.97*pow(1.-max(dot(-v,n),0.),5.);
          vec3 c=mix(vec3(.018,.05,.06)+uZenith*.12,skyBase(r)*vec3(.55,.64,.74),clamp(f*.85+.08,0.,1.));
          c+=uGlow*pow(max(dot(r,uSun),0.),260.)*6.;
          gl_FragColor=vec4(haze(c,vRel),1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    for (const L of this.land.lakes) {
      const w = new THREE.Mesh(new THREE.CircleGeometry(L.r * 1.5, 40).rotateX(-Math.PI / 2), m); w.position.set(L.x, L.level, L.z); this.scene.add(w);
    }
  }

  plants() {
    const inst = (g, m, n, cast = true) => { const o = new THREE.InstancedMesh(g, m, n); o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); o.count = 0; o.frustumCulled = false; o.castShadow = cast; o.receiveShadow = true; this.scene.add(o); return o; };
    this.trees = {
      spruceNear: inst(spruce(19, 11, 3), this.mSpruce, 2600), spruceFar: inst(spruce(6, 5, 5), this.mSpruce, 16000, false),
      aspenNear: inst(aspen(620, 0.033, 7), this.mAspen, 700), aspenFar: inst(aspen(70, 0.1, 8), this.mAspen, 4000, false),
      rock: inst(rock(4), this.mPlain, 1600),
    };
    this.gTuft = tuft(9, 11); this.gFlower = flowers(5);
    this.M = new THREE.Matrix4(); this.Q = new THREE.Quaternion(); this.V = new THREE.Vector3(); this.S = new THREE.Vector3(); this.UP = new THREE.Vector3(0, 1, 0);
  }

  /** A square of land at one of three levels of detail, with the trees that stand on it. */
  buildChunk(i, j, res) {
    const n = CHUNK / res, W = n + 3, x0 = i * CHUNK, z0 = j * CHUNK, land = this.land, H = new Float32Array(W * W);
    for (let b = 0; b < W; b++) for (let a = 0; a < W; a++) H[b * W + a] = land.height(x0 + (a - 1) * res, z0 + (b - 1) * res, res);
    const w = n + 1, P = [], N = [], K = [], I = [], c = [0, 0, 0], by = H[W + 1];
    for (let b = 0; b < w; b++) for (let a = 0; a < w; a++) {
      const q = (b + 1) * W + a + 1, h = H[q], gx = (H[q + 1] - H[q - 1]) / (2 * res), gz = (H[q + W] - H[q - W]) / (2 * res), l = Math.hypot(gx, 1, gz);
      P.push(a * res, h - by, b * res); N.push(-gx / l, 1 / l, -gz / l); land.color(x0 + a * res, z0 + b * res, h, 1 - 1 / l, c); K.push(c[0], c[1], c[2]);
    }
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const q = b * w + a; I.push(q, q + w, q + 1, q + 1, q + w, q + w + 1); }
    // Skirts hide the seams between levels of detail.
    const rim = []; for (let a = 0; a < w; a++) rim.push(a); for (let b = 1; b < w; b++) rim.push(b * w + n); for (let a = n - 1; a >= 0; a--) rim.push(n * w + a); for (let b = n - 1; b >= 0; b--) rim.push(b * w);
    const base = P.length / 3;
    for (const q of rim) { P.push(P[q * 3], P[q * 3 + 1] - res * 0.9, P[q * 3 + 2]); N.push(N[q * 3], N[q * 3 + 1], N[q * 3 + 2]); K.push(K[q * 3], K[q * 3 + 1], K[q * 3 + 2]); }
    for (let k = 0; k < rim.length - 1; k++) I.push(rim[k], rim[k + 1], base + k, rim[k + 1], base + k + 1, base + k);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I);
    const mesh = new THREE.Mesh(g, this.mLand); mesh.position.set(x0, by, z0); mesh.receiveShadow = true;
    return mesh;
  }

  chunkTrees(i, j) {
    const land = this.land, R = rng(i * 7919 + j * 104729), T = [], x0 = i * CHUNK, z0 = j * CHUNK, step = 7.1;
    for (let b = 0; b < 18; b++) for (let a = 0; a < 18; a++) {
      const x = x0 + (a + R()) * step, z = z0 + (b + R()) * step, pick = R(), size = R(), turn = R() * 6.28, tint = R();
      const f = land.forest(x, z), lone = pick < 0.012;
      if (pick > f * 0.62 * ss(14, 60, land.near(x, z).d === 1e9 ? 99 : land.near(x, z).d) && !lone && pick < 0.985) continue;
      const near = land.near(x, z).d; if (near < (lone ? 11 : 17)) continue;
      const h = land.height(x, z, 4); if (land.wet(x, z, h)) continue;
      if (pick >= 0.985) { T.push({ k: 'rock', x, y: h - 0.1, z, s: 0.25 + size * size * 1.5, t: turn, c: [0.27 + tint * 0.08, 0.25 + tint * 0.07, 0.22 + tint * 0.05] }); continue; }
      if (land.view(x, z) && pick > f * 0.05) continue;
      const leafy = noise(x / 120 + 7, z / 120) > 0.18 || near < 34 && tint > 0.7;
      if (leafy) { const g = clamp(noise(x / 60, z / 60 + 30) + tint * 0.8 - 0.1, 0, 1); T.push({ k: 'aspen', x, y: h - 0.15, z, s: 6.5 + size * 6, t: turn, c: [lerp(0.13, 0.62, g), lerp(0.2, 0.36, g), 0.04] }); }
      else { const v = 0.75 + tint * 0.55; T.push({ k: 'spruce', x, y: h - 0.2, z, s: 7 + size * 11, t: turn, c: [0.075 * v, 0.125 * v, 0.062 * v] }); }
    }
    return T;
  }

  updateChunks(budget) {
    const { x, z } = this.cam, ci = Math.floor(x / CHUNK), cj = Math.floor(z / CHUNK), R = Math.ceil(RANGE / CHUNK), t0 = performance.now();
    if (this.at !== `${ci},${cj}`) {
      this.at = `${ci},${cj}`; this.queue.length = 0;
      for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) {
        const d = Math.hypot((i + 0.5) * CHUNK - x, (j + 0.5) * CHUNK - z); if (d > RANGE) continue;
        const res = d < 230 ? 4 : d < 520 ? 8 : 16, k = `${i},${j}`, h = this.chunks.get(k);
        if (!h || h.res !== res) this.queue.push({ i, j, res, d, k });
      }
      this.queue.sort((a, b) => b.d - a.d);
      for (const [k, c] of this.chunks) if (Math.hypot((c.i + 0.5) * CHUNK - x, (c.j + 0.5) * CHUNK - z) > RANGE + 200) { this.scene.remove(c.mesh); c.mesh.geometry.dispose(); this.chunks.delete(k); }
    }
    let did = false;
    while (this.queue.length && performance.now() - t0 < budget) {
      const q = this.queue.pop(), old = this.chunks.get(q.k), mesh = this.buildChunk(q.i, q.j, q.res);
      if (old) { this.scene.remove(old.mesh); old.mesh.geometry.dispose(); }
      this.scene.add(mesh); this.chunks.set(q.k, { ...q, mesh, trees: old?.trees ?? this.chunkTrees(q.i, q.j) }); did = true;
    }
    if (did) this.treesDirty = true;
    return this.queue.length;
  }

  placeTrees() {
    const { x, z } = this.cam;
    if (!this.treesDirty && Math.hypot(x - (this.tx ?? 1e9), z - this.tz) < 24) return;
    this.treesDirty = false; this.tx = x; this.tz = z;
    const T = this.trees, n = { spruceNear: 0, spruceFar: 0, aspenNear: 0, aspenFar: 0, rock: 0 }, nearD = 115 * this.quality;
    for (const c of this.chunks.values()) for (const t of c.trees) {
      const d = Math.hypot(t.x - x, t.z - z), ahead = (t.x - x) * this.p.dx + (t.z - z) * this.p.dz; if (t.k === 'rock' && d > 260 || d > 90 && ahead < d * 0.25) continue;
      const k = t.k === 'rock' ? 'rock' : t.k + (d < nearD ? 'Near' : 'Far'), o = T[k]; if (n[k] >= o.instanceMatrix.count) continue;
      const wide = t.k === 'spruce' ? 0.95 + (t.t % 1) * 0.35 : 1.05;
      this.M.compose(this.V.set(t.x, t.y, t.z), this.Q.setFromAxisAngle(this.UP, t.t), this.S.set(t.s * wide, t.s, t.s * wide)).toArray(o.instanceMatrix.array, n[k] * 16);
      o.instanceColor.array.set(t.c, n[k] * 3); n[k]++;
    }
    for (const k in n) { T[k].count = n[k]; T[k].instanceMatrix.needsUpdate = T[k].instanceColor.needsUpdate = true; }
  }

  /** 40 m of road, its fence and its power line. */
  buildSeg(k) {
    const g = new THREE.Group(), path = this.path, s0 = k * SEG, o = path.at(s0), P = [], N = [], UV = [], I = [], cols = [-5.6, -4.5, -3.7, -1.8, 0, 1.8, 3.7, 4.5, 5.6], drop = [-0.75, -0.13, -0.03, 0.03, 0.06, 0.03, -0.03, -0.13, -0.75], rows = 10, q = {};
    for (let r = 0; r <= rows; r++) {
      const s = Math.min(s0 + (r * SEG) / rows, path.loop ? 1e12 : path.len - 0.01); path.at(s, q);
      cols.forEach((c, i) => { P.push(q.x - q.dz * c - o.x, q.y + drop[i] - o.y, q.z + q.dx * c - o.z); N.push(0, 1, 0); UV.push(c, (s0 % 1200) + (r * SEG) / rows); });
    }
    const w = cols.length;
    for (let r = 0; r < rows; r++) for (let i = 0; i < w - 1; i++) { const a = r * w + i; I.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); geo.setAttribute('road', new THREE.Float32BufferAttribute(UV, 2)); geo.setIndex(I);
    const road = new THREE.Mesh(geo, this.mRoad); road.receiveShadow = true; g.add(road);

    const spot = (s, off) => { path.at(s, q); const x = q.x - q.dz * off, z = q.z + q.dx * off; return new THREE.Vector3(x - o.x, this.land.height(x, z, 4) - o.y, z - o.z); };
    const fence = (off, on) => {
      if (!on) return;
      const pts = []; for (let i = 0; i <= 10; i++) pts.push(spot(s0 + i * 4, off));
      const posts = new THREE.InstancedMesh(this.gPost ??= new THREE.CylinderGeometry(0.055, 0.07, 1.5, 5), this.mWood, 10);
      const turn = new THREE.Quaternion(); posts.castShadow = true;
      for (let i = 0; i < 10; i++) posts.setMatrixAt(i, this.M.compose(this.V.copy(pts[i]).setY(pts[i].y + 0.55), turn.setFromEuler(new THREE.Euler(noise(s0 + i, 1) * 0.07, 0, noise(s0 + i, 5) * 0.07)), this.S.set(1, 1, 1)));
      g.add(posts);
      const L = []; for (const h of [0.45, 0.8, 1.15]) for (let i = 0; i < 10; i++) L.push(pts[i].x, pts[i].y + h, pts[i].z, pts[i + 1].x, pts[i + 1].y + h, pts[i + 1].z);
      g.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(L, 3)), this.mWire));
    };
    fence(9.2, noise(s0 / 420, 2) > -0.1); fence(-9.2, noise(s0 / 420, 60) > 0.15);
    if (noise(s0 / 900, 33) > -0.25) {
      const a = spot(s0, -13), b = spot(s0 + SEG, -13), H = 8.6, pole = new THREE.Mesh(this.gPole ??= new THREE.CylinderGeometry(0.1, 0.15, 9.4, 6), this.mWood), arm = new THREE.Mesh(this.gArm ??= new THREE.BoxGeometry(2.1, 0.11, 0.11), this.mWood);
      path.at(s0, q); pole.position.set(a.x, a.y + 4.4, a.z); arm.position.set(a.x, a.y + H - 0.2, a.z); arm.rotation.y = -Math.atan2(q.dx, -q.dz); pole.castShadow = arm.castShadow = true; g.add(pole, arm);
      const L = [], e = {}; path.at(s0 + SEG, e);
      for (const w of [-0.95, 0, 0.95]) for (let i = 0; i < 8; i++) for (const t of [i / 8, (i + 1) / 8]) L.push(lerp(a.x - q.dz * w, b.x - e.dz * w, t), lerp(a.y, b.y, t) + H - 0.1 - 3 * t * (1 - t), lerp(a.z + q.dx * w, b.z + e.dx * w, t));
      g.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(L, 3)), this.mWire));
    }
    const mile = Math.ceil(s0 / 1609.344); if (mile > 0 && mile * 1609.344 < s0 + SEG && mile * 1609.344 < path.len) g.add(this.sign(mile, spot(mile * 1609.344, 5.6), path.at(mile * 1609.344, {})));
    g.position.set(o.x, o.y, o.z);
    return g;
  }

  sign(mile, at, q) {
    const c = document.createElement('canvas'); c.width = 128; c.height = 160; const x = c.getContext('2d');
    x.fillStyle = '#245c3c'; x.fillRect(0, 0, 128, 160); x.strokeStyle = '#eef0ea'; x.lineWidth = 5; x.strokeRect(7, 7, 114, 146);
    x.fillStyle = '#f2f4ee'; x.textAlign = 'center'; x.font = '600 30px Archivo, sans-serif'; x.fillText('MILE', 64, 48); x.font = '700 76px Archivo, sans-serif'; x.fillText(mile, 64, 126);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const g = new THREE.Group(), post = new THREE.Mesh(this.gPost2 ??= new THREE.BoxGeometry(0.07, 2.2, 0.07), this.mWood), b = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.9), this.mat({ map: t, side: THREE.DoubleSide }));
    post.position.y = 0.9; b.position.set(0, 1.85, 0); g.add(post, b); b.position.z = 0.05; g.position.copy(at); g.rotation.y = Math.atan2(-q.dx, -q.dz); post.castShadow = b.castShadow = true;
    return g;
  }

  /** Grass and flowers on both sides of 10 m of road. */
  buildGrass(k) {
    const R = rng(k * 31337 + 5), path = this.path, land = this.land, s0 = k * GRASS_SEG, n = 2300, q = {}, c = [0, 0, 0], g = new THREE.Group();
    const m = new THREE.InstancedMesh(this.gTuft, this.mGrass, n), f = new THREE.InstancedMesh(this.gFlower, this.mFlower, 45), o = path.at(s0, {});
    m.receiveShadow = f.receiveShadow = true; m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3); f.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(135), 3);
    let a = 0, b = 0;
    const petals = [[0.28, 0.14, 0.62], [0.85, 0.6, 0.06], [0.8, 0.78, 0.7], [0.75, 0.16, 0.1]];
    for (let i = 0; i < n; i++) {
      const side = R() < 0.5 ? -1 : 1, off = 4.25 + 30 * Math.pow(R(), 2), s = s0 + R() * GRASS_SEG, r1 = R(), r2 = R(), r3 = R();
      path.at(s, q); const x = q.x - q.dz * off * side, z = q.z + q.dx * off * side;
      if (off > 12 && land.near(x, z).d < 4.3) continue;
      const h = land.height(x, z, 4); if (land.wet(x, z, h)) continue;
      const thick = 0.55 + 0.75 * ss(-0.35, 0.3, noise(x / 5, z / 5)), edge = ss(4.2, 6.4, off), tall = (0.16 + 0.42 * edge * thick) * (0.7 + r1 * 0.65);
      land.color(x, z, h, 0, c); const v = 0.82 + r2 * 0.5;
      this.M.compose(this.V.set(x - o.x, h - o.y, z - o.z), this.Q.setFromAxisAngle(this.UP, r3 * 6.28), this.S.set(0.5 + tall * 0.95, tall, 0.5 + tall * 0.95));
      this.M.toArray(m.instanceMatrix.array, a * 16); m.instanceColor.array.set([c[0] * v * 1.12, c[1] * v * 1.12, c[2] * v], a * 3); a++;
      const patch = noise(x / 16 + 50, z / 16);
      if (b < 45 && patch > 0.22 && r2 > 0.72 && off > 5.2 && off < 22) {
        this.S.set(0.7, tall * 1.35 + 0.1, 0.7); this.M.compose(this.V, this.Q, this.S).toArray(f.instanceMatrix.array, b * 16);
        f.instanceColor.array.set(petals[Math.floor(clamp(noise(x / 45, z / 45 + 9) * 2 + 2, 0, 3.99))], b * 3); b++;
      }
    }
    m.count = m.userData.n = a; f.count = b; g.add(m, f); g.position.set(o.x, o.y, o.z);
    m.computeBoundingSphere(); f.computeBoundingSphere();
    return g;
  }

  /** Keeps a sliding window of road and grass around the rider. */
  slide(map, size, back, ahead, build, limit) {
    const k0 = Math.floor((this.s - back) / size), k1 = Math.floor((this.s + ahead) / size), max = Math.floor(this.path.len / size);
    let left = 0, made = 0; const want = new Set(), now = Math.floor(this.s / size);
    for (let k = k0; k <= k1; k++) if (this.path.loop || (k >= 0 && k <= max)) want.add(k);
    for (const [k, o] of map) if (!want.has(k)) { this.scene.remove(o); o.traverse((m) => { if (m.isInstancedMesh) m.dispose(); else if (m.geometry && ![this.gPole, this.gArm, this.gPost2].includes(m.geometry)) m.geometry.dispose(); }); map.delete(k); }
    for (const k of [...want].sort((a, b) => Math.abs(a - now) - Math.abs(b - now))) if (!map.has(k)) { if (made < limit) { const o = build.call(this, k); this.scene.add(o); map.set(k, o); made++; } else left++; }
    return left;
  }

  /** Land out to 6 km on a coarse grid, rebuilt a few rows a frame as the rider moves. */
  farMesh() {
    const n = (this.fn = 92), st = (this.fs = 132), W = n + 1, g = new THREE.BufferGeometry(), I = [];
    for (let b = 0; b < n; b++) for (let a = 0; a < n; a++) { const q = b * W + a; I.push(q, q + W, q + 1, q + 1, q + W, q + W + 1); }
    g.setIndex(I); for (const [k, s] of [['position', 3], ['normal', 3], ['color', 3]]) g.setAttribute(k, new THREE.BufferAttribute(new Float32Array(W * W * s), s));
    this.far = new THREE.Mesh(g, this.mLand); this.far.frustumCulled = false; this.scene.add(this.far); this.fh = new Float32Array(W * W); this.frow = -1; this.far.userData = { x: 1e9, z: 1e9 };
  }
  updateFar(budget) {
    const n = this.fn, st = this.fs, W = n + 1, u = this.far.userData, t0 = performance.now();
    if (this.frow < 0) {
      const gx = Math.round(this.cam.x / st) * st, gz = Math.round(this.cam.z / st) * st;
      if (Math.hypot(gx - u.x, gz - u.z) < 300) return 0;
      this.fgo = { x: gx, z: gz }; this.frow = 0;
    }
    const ox = this.fgo.x - (n / 2) * st, oz = this.fgo.z - (n / 2) * st;
    while (this.frow < W && performance.now() - t0 < budget) { const b = this.frow++; for (let a = 0; a < W; a++) this.fh[b * W + a] = this.land.height(ox + a * st, oz + b * st, 16); }
    if (this.frow < W) return 1;
    // Normals and colors go into spare arrays, so the old land stays whole until the new one is ready.
    const A = this.far.geometry.attributes, c = [0, 0, 0], H = this.fh; this.spare ??= Object.fromEntries(Object.keys(A).map((k) => [k, A[k].clone()]));
    const S = this.spare;
    while (this.frow < 2 * W && performance.now() - t0 < budget) { const b = this.frow++ - W; for (let a = 0; a < W; a++) {
      const q = b * W + a, x = ox + a * st, z = oz + b * st, h = H[q], d = Math.hypot(x - this.fgo.x, z - this.fgo.z);
      const gx = (H[a < n ? q + 1 : q] - H[a ? q - 1 : q]) / (2 * st), gz = (H[b < n ? q + W : q] - H[b ? q - W : q]) / (2 * st), l = Math.hypot(gx, 1, gz);
      S.position.setXYZ(q, x - this.fgo.x, h - (d < 1080 ? 34 : 0), z - this.fgo.z); S.normal.setXYZ(q, -gx / l, 1 / l, -gz / l); this.land.color(x, z, h, 1 - 1 / l, c, true); S.color.setXYZ(q, c[0], c[1], c[2]);
    } }
    if (this.frow < 2 * W) return 1;
    for (const k in A) { A[k].array.set(S[k].array); A[k].needsUpdate = true; }
    this.far.position.set(this.fgo.x, 0, this.fgo.z); u.x = this.fgo.x; u.z = this.fgo.z; this.frow = -1;
    return 0;
  }

  /** Everything near the rider, all at once. Used on load and after a jump. Yields so the page can draw progress. */
  async fill(s, onProgress) {
    this.moveTo(s, 0, 0, true); let total = 0;
    for (;;) {
      const a = this.updateChunks(24), b = this.slide(this.segs, SEG, 120, 1000, this.buildSeg, 3), c = this.slide(this.grass, GRASS_SEG, 20, 150, this.buildGrass, 1), d = this.updateFar(14) * 30, left = a + b + c * 3 + d;
      total = Math.max(total, left); onProgress?.(1 - left / Math.max(1, total)); if (!left) break;
      await new Promise((r) => setTimeout(r));
    }
    this.placeTrees();
  }

  moveTo(s, v, dt, snap = false, sway = 0) {
    this.s = s; const P = this.path.at(s, this.p), side = 1.75;
    const a = this.path.at(s + 16, this.a), b = this.path.at(s + 34, (this.b ??= {})), up = 1.72;
    const x = P.x - P.dz * side, z = P.z + P.dx * side, k = snap ? 1 : 1 - Math.exp(-dt * 6);
    this.cam.x = x; this.cam.z = z; this.cam.y = P.y;
    const t = this.look, lx = (a.x - a.dz * side * 0.9 + b.x) / 2, lz = (a.z + a.dx * side * 0.9 + b.z) / 2, ly = (a.y + b.y) / 2 + 1.5;
    if (snap) t.set(lx - x, ly - P.y, lz - z); else { t.x = lerp(t.x, lx - x, k); t.y = lerp(t.y, ly - P.y, k); t.z = lerp(t.z, lz - z, k); }
    const turn = P.dx * a.dz - P.dz * a.dx; this.lean = snap ? 0 : lerp(this.lean, clamp(turn * v * 0.03, -0.05, 0.05), 1 - Math.exp(-dt * 2));
    this.camera.position.set(x - P.dz * sway * 0.018, P.y + up + Math.abs(sway) * 0.008, z + P.dx * sway * 0.018);
    this.camera.up.set(-P.dz * this.lean, 1, P.dx * this.lean); this.camera.lookAt(x + t.x, P.y + t.y, z + t.z);
  }

  frame(s, v, dt, time, sway) {
    this.moveTo(s, v, dt, false, sway); this.U.uTime.value = time;
    this.slide(this.segs, SEG, 120, 1000, this.buildSeg, 1); this.slide(this.grass, GRASS_SEG, 20, 150, this.buildGrass, 1);
    this.updateChunks(3); this.updateFar(1.5); this.placeTrees();
    for (const [k, g] of this.grass) { const m = g.children[0], d = Math.abs((k + 0.5) * GRASS_SEG - s); m.count = Math.floor(m.userData.n * this.quality * clamp(1.15 - d / 75, 0.1, 1)); }
    const c = this.camera.position, e = this.p, dir = this.U.uSun.value, tx = c.x + e.dx * 60, tz = c.z + e.dz * 60, q = 170 / 2048 * 8;
    this.sun.target.position.set(Math.round(tx / q) * q, this.cam.y, Math.round(tz / q) * q); this.sun.position.copy(this.sun.target.position).addScaledVector(dir, 420);
    this.range.position.set(c.x, lerp(this.range.position.y || this.cam.y, this.cam.y, 0.002), c.z);
    this.renderer.render(this.scene, this.camera);
  }

  resize(w, h, ratio) { this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h, false); this.camera.aspect = w / h; this.camera.fov = w / h > 1.2 ? 56 : 70; this.camera.updateProjectionMatrix(); }
  dispose() { this.renderer.dispose(); this.scene.traverse((o) => o.geometry?.dispose()); }
}
