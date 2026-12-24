/**
 * What goes off when a rider crosses the line or ends a workout: paper cannons
 * by the road, and at night fireworks over it. Drawn by the graphics card from
 * one clock, so it costs nothing while nothing is going off.
 */
import * as THREE from 'three'
import type { Daylight } from '../lib/daylight'
import { GLSL_SKY } from './glsl'
import { rng } from './noise'
import { newPoint, type Road } from './path'

type U = Record<string, THREE.IUniform>
/** Cannon pairs: meters past the line. Each goes off as the rider gets there. */
const CANNONS = [-1, 9, 20, 32, 45, 59, 74]
const PAPER = 340
const PAPER_S = 15
const SHELLS = 14
const SPARKS = 420
const SHELL_S = 4.2
/** Seconds from one shell to the next. Slow on purpose: flashes close together are hard on some people. */
const SHELL_GAP = 0.85
const NEVER = -1e6

export class Party {
  readonly group = new THREE.Group()
  private readonly fire = CANNONS.map(() => NEVER)
  private readonly shells = Array.from({ length: SHELLS }, () => new THREE.Vector4(0, 0, 0, NEVER))
  private readonly paper: THREE.Mesh
  private readonly sparks: THREE.Points | null
  private at = -1
  private until = 0

  constructor(
    uniforms: U,
    private readonly path: Road,
    style: Daylight,
  ) {
    this.paper = this.makePaper(uniforms, style === 'night')
    this.sparks = style === 'night' ? this.makeSparks(uniforms) : null
    this.group.add(this.paper)
    if (this.sparks) this.group.add(this.sparks)
    this.group.visible = false
  }

  /** Start at s, meters along the road. */
  start(s: number, time: number): void {
    const q = newPoint()
    const base = this.paper.geometry.getAttribute('base') as THREE.InstancedBufferAttribute
    const way = this.paper.geometry.getAttribute('way') as THREE.InstancedBufferAttribute
    const o = this.path.at(s)
    CANNONS.forEach((d, i) => {
      this.fire[i] = NEVER
      this.path.at(s + d, q)
      for (let k = 0; k < PAPER; k++) {
        const side = k % 2 ? 1 : -1
        base.setXYZ(i * PAPER + k, q.x - q.dz * 4.9 * side - o.x, q.y + 0.9 - o.y, q.z + q.dx * 4.9 * side - o.z)
        // Toward the road and along it.
        way.setXYZW(i * PAPER + k, q.dz * side, -q.dx * side, q.dx, q.dz)
      }
    })
    base.needsUpdate = way.needsUpdate = true
    this.group.position.set(o.x, o.y, o.z)
    const R = rng(Math.floor(s) + 3)
    this.shells.forEach((v, i) => {
      // The first ones over the line, where the camera looks back; the rest over the road ahead.
      const along = i < 10 ? -130 + R() * 110 : 230 + R() * 130
      const side = (i % 2 ? 1 : -1) * (8 + R() * 52)
      this.path.at(s + along, q)
      v.set(q.x - q.dz * side - o.x, q.y - o.y + 26 + R() * 26, q.z + q.dx * side - o.z, time + 0.9 + i * SHELL_GAP + R() * 0.3)
    })
    this.at = s
    this.until = time + 0.9 + SHELLS * SHELL_GAP + SHELL_S + 4
    this.group.visible = true
  }

  step(s: number, time: number): void {
    if (this.at < 0) return
    CANNONS.forEach((d, i) => {
      if (this.fire[i] === NEVER && s >= this.at + d) this.fire[i] = time
    })
    if (time > this.until) {
      this.at = -1
      this.group.visible = false
    }
  }

  private makePaper(uniforms: U, night: boolean): THREE.Mesh {
    const n = PAPER * CANNONS.length
    const R = rng(9)
    const quad = new THREE.PlaneGeometry(0.15, 0.21)
    const g = new THREE.InstancedBufferGeometry()
    g.setIndex(quad.index)
    g.setAttribute('position', quad.getAttribute('position'))
    const seed = new Float32Array(n * 4)
    const more = new Float32Array(n * 2)
    const tint = new Float32Array(n * 3)
    const colors = [
      [1, 0.92, 0.74],
      [0.85, 0.09, 0.03],
      [0.95, 0.5, 0.04],
      [0.05, 0.42, 0.42],
      [0.42, 0.52, 0.06],
    ]
    for (let i = 0; i < n; i++) {
      seed.set([R(), R(), R(), R()], i * 4)
      more.set([R(), Math.floor(i / PAPER)], i * 2)
      tint.set(colors[i % colors.length], i * 3)
    }
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4))
    g.setAttribute('more', new THREE.InstancedBufferAttribute(more, 2))
    g.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3))
    g.setAttribute('base', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3))
    g.setAttribute('way', new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4))
    const m = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms: { ...uniforms, uFire: { value: this.fire } },
        vertexShader: `attribute vec4 seed,way; attribute vec2 more; attribute vec3 tint,base; uniform float uTime,uFire[${CANNONS.length}]; varying vec3 vC,vN;
          mat3 turn(vec3 a){ vec3 s=sin(a), c=cos(a); return mat3(c.z,s.z,0.,-s.z,c.z,0.,0.,0.,1.)*mat3(c.y,0.,-s.y,0.,1.,0.,s.y,0.,c.y)*mat3(1.,0.,0.,0.,c.x,s.x,0.,-s.x,c.x); }
          void main(){ float t=uTime-uFire[int(more.y+.5)]; if(t<0.||t>${PAPER_S}.){ gl_Position=vec4(2.,2.,2.,1.); return; }
            float reach=1.-exp(-t*1.9); float in_=(1.+seed.y*8.)*reach, along=(seed.z-.42)*17.*reach, up=(5.+seed.x*8.5)*reach-max(0.,t-.5)*(.65+seed.w*.8);
            float y=max(-.82,up); float down=step(up,-.82); float w=t*(1.-down);
            vec3 p=base+vec3(way.x*in_+way.z*along+sin(w*2.+more.x*9.)*.35,y,way.y*in_+way.w*along+cos(w*1.6+more.x*7.)*.3);
            mat3 r=turn(down>.5?vec3(1.5708,0.,more.x*6.):vec3(w*5.*seed.x+seed.y*9.,w*6.*seed.z,more.x*6.));
            vN=r*vec3(0.,0.,1.); vC=tint; gl_Position=projectionMatrix*viewMatrix*(modelMatrix*vec4(p,1.)+vec4(r*position,0.)); }`,
        fragmentShader: `varying vec3 vC,vN; uniform vec3 uZone; ${GLSL_SKY} void main(){ vec3 n=normalize(vN); float l=abs(dot(n,uSun)); ${
          night ? 'gl_FragColor=vec4(vC*(.10+.55*l*l)+uZone*.10,1.);' : 'gl_FragColor=vec4(vC*(uHorizon*.75+vec3(.25)+vec3(1.9,1.25,.7)*l*l),1.);'
        } }`,
      }),
    )
    m.frustumCulled = false
    return m
  }

  private makeSparks(uniforms: U): THREE.Points {
    const n = SHELLS * SPARKS
    const R = rng(21)
    const dir = new Float32Array(n * 3)
    const more = new Float32Array(n * 2)
    for (let i = 0; i < n; i++) {
      const y = R() * 2 - 1
      const a = R() * 6.2832
      const r = Math.sqrt(1 - y * y)
      const v = 0.55 + Math.sqrt(R()) * 0.45
      dir.set([Math.cos(a) * r * v, y * v, Math.sin(a) * r * v], i * 3)
      more.set([Math.floor(i / SPARKS), R()], i * 2)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(dir, 3))
    g.setAttribute('more', new THREE.BufferAttribute(more, 2))
    const p = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { ...uniforms, uShell: { value: this.shells } },
        // Before it opens a shell is one spark on its way up.
        vertexShader: `attribute vec2 more; uniform vec4 uShell[${SHELLS}]; uniform vec3 uZone; uniform float uTime; varying vec3 vC;
          void main(){ int i=int(more.x+.5); vec4 k=uShell[i]; float t=uTime-k.w; float kind=mod(more.x,3.); vec3 hue=kind<.5?uZone*1.5:kind<1.5?vec3(1.,.74,.38):vec3(.55,.75,1.1);
            if(t<-1.||t>${SHELL_S}){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=0.; return; }
            vec3 q=k.xyz; float a;
            if(t<0.){ q.y-=pow(-t,1.7)*k.y*1.05+more.y*2.5; a=.35*step(more.y,.12); hue=vec3(1.,.7,.4); }
            else { float r=(1.-exp(-t*2.1))*(17.+9.*fract(more.x*.37)); q+=position*r; q.y-=t*t*1.15; a=exp(-t*.75)*(1.-smoothstep(${SHELL_S}-1.2,${SHELL_S},t+more.y*.8)); a*=t>1.3?.55+.45*sin(uTime*9.+more.y*80.):1.; hue=mix(vec3(1.),hue,smoothstep(.0,.35,t)); }
            vC=hue*a*3.2; vec4 v=viewMatrix*modelMatrix*vec4(q,1.); gl_Position=projectionMatrix*v; gl_PointSize=clamp(projectionMatrix[1][1]*460./max(1.,-v.z),1.8,12.); }`,
        fragmentShader: `varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; gl_FragColor=vec4(vC*exp(-d*d*3.),1.); }`,
      }),
    )
    p.frustumCulled = false
    p.renderOrder = 12
    return p
  }
}
