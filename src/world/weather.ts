/**
 * Day and night are the light; this is the weather, and it comes from height.
 * Low down the air is clear. On the way up a climb cloud gathers and it rains,
 * then the road goes into the cloud, then out on top: the sea of clouds.
 *
 * All of it reads the road and the clock only.
 */
import * as THREE from 'three'
import type { Daylight } from '../lib/daylight'
import { GLSL_NOISE, GLSL_SKY } from './glsl'
import { lookGlsl, MOODS, type Mood } from './looks'
import { clamp, lerp, rng, ss } from './noise'
import type { Road } from './path'

/** Half the thickness of the cloud, and how thick the air is in the middle of it, per meter. */
const CLOUD_HALF = 9
const CLOUD_THICK = 0.045
/** A course has to climb this much, as drawn, to have clouds to climb out of. */
const MIN_RISE = 110

export interface Air {
  /** Height above the middle of the cloud. */
  over: number
  /** 0 clear, 1 the dark before the cloud. */
  gloom: number
  /** 1: out on top. */
  above: number
  fog: number
  /** Rain in the air, and water on the road. */
  rain: number
  wet: number
}

/** The height of the cloud: high on the course, where the road passes through it soonest. Null: too flat for one. */
export function cloudHeight(path: Road): number | null {
  let lo = 1e9
  let hi = -1e9
  // How far it goes up from a low place to a high one after it. A path that only runs down a valley has height too, but no climb.
  let climb = 0
  for (const e of path.e) {
    lo = Math.min(lo, e)
    hi = Math.max(hi, e)
    climb = Math.max(climb, e - lo)
  }
  if (climb < MIN_RISE) return null
  let best = lo + (hi - lo) * 0.68
  let least = 1e9
  for (let f = 0.6; f <= 0.76; f += 0.02) {
    const y = lo + (hi - lo) * f
    let n = 0
    for (const e of path.e) if (Math.abs(e - y) < CLOUD_HALF * 2) n++
    if (n < least) {
      least = n
      best = y
    }
  }
  return best
}

export class Weather {
  readonly air: Air = { over: -1e9, gloom: 0, above: 0, fog: 0, rain: 0, wet: 0 }
  /** What the light is now: a mix of the moods. Written in place. */
  readonly mood: Mood
  private climbing = 0
  private readonly low: number

  constructor(
    path: Road,
    private readonly style: Daylight,
    readonly cloud: number | null,
  ) {
    this.low = path.e.reduce((a, b) => Math.min(a, b), 1e9)
    this.mood = copy(MOODS[style].clear)
  }

  /** The height of the sea of clouds. It comes up a little with the rider, so it is always close under the road. */
  sea(): number {
    return (this.cloud ?? 0) + Math.max(0, this.air.over) * 0.62
  }

  /** It stays as it is, wherever they ride. */
  still = false
  /** One step. y: height of the road under the rider. grade: rise over run just ahead. dt 0: settle at once. */
  step(y: number, grade: number, dt: number, calm: boolean): void {
    if (this.still) return
    const a = this.air
    const ease = (from: number, to: number, seconds: number) => (dt === 0 ? to : from + (to - from) * (1 - Math.exp(-dt / seconds)))
    this.climbing = ease(this.climbing, grade > 0.012 ? 1 : 0, grade > 0.012 ? 14 : 22)
    if (this.cloud !== null) {
      a.over = y - this.cloud
      a.above = ss(-4, 9, a.over)
      const near = ss(0.22, 0.72, (y - this.low) / (this.cloud - this.low))
      a.gloom = near * (1 - a.above) * lerp(0.25, 1, this.climbing)
      a.fog = CLOUD_THICK * Math.exp(-((a.over / CLOUD_HALF) ** 2))
      const falling = ss(0.45, 0.85, a.gloom)
      a.rain = calm ? 0 : falling
      a.wet = ease(a.wet, falling, falling > a.wet ? 8 : 45)
    }
    const m = MOODS[this.style]
    mix(this.mood, m.clear, m.storm, a.gloom)
    mix(this.mood, this.mood, m.above, a.above)
  }
}

const copy = (m: Mood): Mood => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, v instanceof THREE.Color ? v.clone() : v])) as unknown as Mood

function mix(out: Mood, a: Mood, b: Mood, t: number): void {
  const o = out as unknown as Record<string, number | THREE.Color>
  for (const k of Object.keys(a) as (keyof Mood)[]) {
    const x = a[k]
    const y = b[k]
    if (x instanceof THREE.Color) (o[k] as THREE.Color).copy(x).lerp(y as THREE.Color, t)
    else o[k] = lerp(x, y as number, t)
  }
}

type U = Record<string, THREE.IUniform>

/** Rain around the camera, however far it rides. Its strength is uRain. */
export function rain(uniforms: U, night: boolean): THREE.LineSegments {
  const n = 5200
  const R = rng(3)
  const P = new Float32Array(n * 6)
  const E = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    const p = [R() * 40, R() * 20, R() * 40]
    P.set([...p, ...p], i * 6)
    E.set([0, 1], i * 2)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(P, 3))
  g.setAttribute('e', new THREE.BufferAttribute(E, 1))
  const m = new THREE.LineSegments(
    g,
    new THREE.ShaderMaterial({
      uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute float e; uniform vec3 uSun; uniform float uTime,uRain; varying float vA; void main(){
        vec3 fall=vec3(-2.2,-15.,1.), b=vec3(40.,20.,40.), c=cameraPosition; vec3 p=mod(position+fall*uTime-c,b)-b*.5+c+fall*e*.022; float d=length(p-c);
        float on=step(fract(position.x*7.31),uRain);
        vA=on*(1.-e*.7)*(1.-.85*smoothstep(.8,.97,dot(normalize(p-c),uSun)))*(1.-smoothstep(6.,20.,d))*smoothstep(1.,3.,d); gl_Position=projectionMatrix*viewMatrix*vec4(p,1.); }`,
      fragmentShader: `varying float vA; uniform vec3 uGlow,uZone; void main(){ gl_FragColor=vec4(${night ? 'vec3(.16,.26,.42)+uZone*.25' : 'vec3(.75,.82,.9)+uGlow*.4'},vA*${night ? '.3' : '.42'}); }`,
    }),
  )
  m.frustumCulled = false
  m.renderOrder = 13
  return m
}

/** The top of the clouds, seen from above. It travels with the rider; its shapes stay where they are in the world. `room`: meters from it to the highest road. */
export function deck(uniforms: U, style: Daylight, room: number): THREE.Mesh {
  const A = 200
  const R = 130
  const P: number[] = []
  const I: number[] = []
  for (let j = 0; j <= R; j++)
    for (let i = 0; i <= A; i++) {
      const a = (i / A) * Math.PI * 2
      const r = 26 + Math.pow(j / R, 2.6) * 9000
      P.push(Math.cos(a) * r, 0, Math.sin(a) * r)
    }
  for (let j = 0; j < R; j++)
    for (let i = 0; i < A; i++) {
      const a = j * (A + 1) + i
      I.push(a, a + 1, a + A + 1, a + 1, a + A + 2, a + A + 1)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3))
  g.setIndex(I)
  const size = clamp(room / 75, 0.4, 1.25).toFixed(3)
  const HF = `float puff(vec2 p){ p+=uTime*vec2(1.6,.7); float a=1.-pow(1.-abs(vn(p*.0030)*2.-1.),2.), b=1.-pow(1.-abs(vn(p*.0082+3.)*2.-1.),2.), c=vn(p*.022+8.), e=vn(p*.06); return (vn(p*.0011)*36.+a*30.+b*13.+c*7.+e*2.)*${size}; }`
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms,
      vertexShader: `uniform float uTime; varying vec3 vRel,vW,vN; varying float vH; ${GLSL_NOISE} ${HF} void main(){ vec4 w=modelMatrix*vec4(position,1.); vec2 q=w.xz; float e=6.+length(position)*.02; vH=puff(q); vN=vec3(vH-puff(q+vec2(e,0.)),e,vH-puff(q+vec2(0.,e))); w.y+=vH-46.*${size}; vW=w.xyz; vRel=w.xyz-cameraPosition; gl_Position=projectionMatrix*viewMatrix*w; }`,
      fragmentShader: `varying vec3 vRel,vW,vN; varying float vH; uniform float uTime,uFine; uniform vec3 uCloud,uShade; ${GLSL_SKY} ${GLSL_NOISE} ${HF} ${lookGlsl(style)}
        void main(){ /* Fine: the shape is worked out for every pixel. Otherwise at the corners only, which costs a fraction. */
          float h=vH; vec3 n=vN; if(uFine>.5){ float e=2.+length(vRel)*.004; h=puff(vW.xz); n=vec3(h-puff(vW.xz+vec2(e,0.)),e,h-puff(vW.xz+vec2(0.,e))); } n=normalize(n); vec3 v=normalize(vRel);
          float l=max(dot(n,uSun)*.8+.2,0.), high=smoothstep(5.,60.,h/${size}); vec3 c;
          ${
            style === 'night'
              ? `c=mix(vec3(.004,.009,.022),vec3(.05,.09,.17),pow(l,1.3))*(.45+.75*high); c=finish(c,vec3(0.,0.,.42+.4*high),c*.8,1.,vRel,vW);`
              : `c=mix(uShade*.62,vec3(1.,.62,.4)*1.25,pow(l,.8))*(.7+.3*high); c+=uGlow*pow(max(dot(v,uSun),0.),6.)*.42*(.4+l);`
          }
          c=haze(c,vec3(vRel.x*2.4,vRel.y,vRel.z*2.4)); gl_FragColor=vec4(fogged(c,v,length(vRel)),1.); }`,
    }),
  )
  m.frustumCulled = false
  return m
}
