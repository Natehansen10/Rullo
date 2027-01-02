/**
 * The paint of the rider and the bike. Each piece knows what it is made of, and the shader draws the seams, bands, words,
 * weave and face from where the point sits on the body at rest. So every edge stays sharp from close by, and another
 * jersey is a few numbers. The drawing is in shaders/; this puts the files together, one shader for each kind of
 * surface: one that can paint everything keeps a graphics card busy for many seconds before the first picture, while
 * small ones get ready side by side.
 */
import * as THREE from 'three'
import { airy, type Air } from '../surface'
import type { Look } from './look'
import { BEARD, CUT, EAR, EARWAY, LID, LIDS, LIMBS, TRUNK } from './measures'
import * as R from './rig'
import type { P3 } from './rig'
import bike from './shaders/bike.glsl?raw'
import day from './shaders/day.glsl?raw'
import face from './shaders/face.glsl?raw'
import gear from './shaders/gear.glsl?raw'
import hair from './shaders/hair.glsl?raw'
import head from './shaders/head.glsl?raw'
import kit from './shaders/kit.glsl?raw'
import light from './shaders/light.glsl?raw'
import move from './shaders/move.glsl?raw'
import night from './shaders/night.glsl?raw'
import paint from './shaders/paint.glsl?raw'
import skin from './shaders/skin.glsl?raw'
import tools from './shaders/tools.glsl?raw'

export type Coat = 'skin' | 'cloth' | 'hair' | 'gear' | 'bike'

const P = R.PART
/** For each shader: its files, a switch for them, and who paints which part (`paintSkin` and so on). */
const COATS: Record<Coat, { files: string[]; on?: string; paints: Record<string, number> }> = {
  skin: { files: [face, skin], on: 'FACE', paints: { Skin: P.skin, Eye: P.eye, Teeth: P.teeth } },
  cloth: { files: [skin, kit], paints: { Skin: P.skin, Eye: P.eye, Jersey: P.jersey, Shorts: P.shorts, Sock: P.sock, Shoe: P.shoe, Sole: P.sole, Glove: P.glove, Metal: P.metal } },
  // Every number from LOCK up is a lock of hair.
  hair: { files: [hair], on: 'HAIR', paints: { Hair: P.hair, Beard: P.beard, Black: P.black, Lock: R.LOCK } },
  gear: { files: [gear], paints: { Shell: P.shell, Liner: P.liner, Strap: P.strap, Cloth: P.cloth, Lens: P.lens, Black: P.rimless } },
  bike: {
    files: [bike],
    paints: { Frame: P.paint, Metal: P.metal, Carbon: P.carbon, Tire: P.tire, Rim: P.rim, Tape: P.tape, Rotor: P.rotor, Bottle: P.bottle, Light: P.light, Saddle: P.saddle, Dark: P.dark, Black: P.black, Chain: P.chain },
  },
}
const listOf = (paints: Record<string, number>) =>
  Object.entries(paints)
    .map(([name, part]) => `if (q ${part === R.LOCK ? '>=' : '=='} ${part}) paint${name}();`)
    .join(' else ')

const num = (v: number) => (v < 0 ? `(${v.toFixed(5)})` : v.toFixed(5))
const v2 = (x: number, y: number) => `vec2(${num(x)}, ${num(y)})`
const v3 = (p: P3) => `vec3(${p.map(num).join(', ')})`
/** The places and sizes the shaders know by name. The shapes were cut along the same ones. */
const consts = (type: string, all: Record<string, string>) => `const ${type} ${Object.entries(all).map(([k, v]) => `${k} = ${v}`).join(', ')};\n`
const limb = (name: string, { a, s, f, o }: (typeof LIMBS)['thigh']) => ({ [`${name}_A`]: v3(a), [`${name}_S`]: v3(s), [`${name}_F`]: v3(f), [`${name}_O`]: v3(o) })
const PLACES =
  consts('vec3', {
    HEAD: v3(R.HEAD),
    NECK: v3(R.NECK),
    NECK_UP: v3(R.norm(R.sub(R.HEAD, R.NECK))),
    HIPS: v3(TRUNK.H),
    SPINE: v3(TRUNK.back),
    SPINE_N: v3(TRUNK.nrm),
    ANKLE: v3(R.ANKLE),
    ELBOW: v3(R.ELBOW),
    WRIST: v3(R.WRIST),
    ...limb('THIGH', LIMBS.thigh),
    ...limb('SHIN', LIMBS.shin),
    ...limb('UPPER', LIMBS.upper),
    ...limb('FORE', LIMBS.fore),
    EAR_AT: v3(EAR.at),
    EAR_P: v3(EAR.p),
    EAR_Q: v3(EAR.q),
    EAR_N: v3(EAR.n),
    LID: v3(LID),
  }) +
  consts('vec2', {
    TILT: v2(Math.cos(R.HEAD_TILT), Math.sin(R.HEAD_TILT)),
    TOE: v2(Math.cos(R.REST_TIP), Math.sin(R.REST_TIP)),
    COLLAR: v2(R.COLLAR[0], R.COLLAR[1]),
    RING: v2(BEARD.ring[0], BEARD.ring[1]),
  }) +
  consts('float', {
    COLLAR_BACK: num(R.COLLAR_BACK),
    COLLAR_W: num(R.COLLAR_W),
    COLLAR_K: num(0.0692 / R.COLLAR_R[1]),
    SLEEVE: num(CUT.sleeve),
    HEM: num(CUT.shorts),
    EAR_W: num(EAR.w),
    EAR_T: num(EAR.t),
    LID_DROP: num(LIDS),
  })
/** How far to a line of points, each with its own width. */
const line = (name: string, points: P3[]) => {
  const at = (p: P3) => v2(p[0], p[1])
  const parts = points.slice(1).map((b, i) => `seg2(p, ${at(points[i])}, ${at(b)}, ${num(points[i][2] ?? 0)}, ${num(b[2] ?? 0)})`)
  return `float ${name}(vec2 p) { return ${parts.reduce((a, b) => `min(${a}, ${b})`)}; }\n`
}
const LINES = [
  line('beardLip', BEARD.lip),
  line('beardCorners', BEARD.corners),
  line('beardChin', BEARD.chin),
  line('earGroove', EARWAY.groove),
  line('earFold', EARWAY.fold),
  line('earHollow', EARWAY.hollow),
  line('earNotch', EARWAY.notch),
  line('earRidge', EARWAY.ridge),
].join('')

/** The bike has no muscles and no breath. */
const STILL = `
attribute vec4 tint;
varying vec3 vRest;
varying vec4 vTint;
void move(inout vec3 transformed, vec3 position, vec3 normal) { vRest = position; vTint = vec4(floor(tint.x*255. + .5), tint.yzw); }
void turnNose(inout vec3 objectNormal, vec3 position) {}`

/** Changes three.js's own light. When a new version has moved the place this fails, and the plain rider rides (see body.ts). */
function swap(chunk: string, from: string, to: string): string {
  const at = chunk.lastIndexOf(from)
  if (at < 0) throw new Error(`The rider's light does not fit this three.js: ${from}`)
  return chunk.slice(0, at) + to + chunk.slice(at + from.length)
}
// Light fades in from a little behind the edge, but nothing shines there: dividing by a slant of zero would white out a dot, and the glow would carry it over the whole picture.
const rules = () =>
  swap(
    swap(THREE.ShaderChunk.lights_physical_pars_fragment, 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', 'float dotNL = roll( dot( geometryNormal, directLight.direction ) );'),
    'reflectedLight.directSpecular += irradiance',
    'reflectedLight.directSpecular += smoothstep( 0., .06, dot( geometryNormal, directLight.direction ) ) * irradiance',
  )
const lights = () => {
  const all = THREE.ShaderChunk.lights_fragment_begin
  const from = all.indexOf('#if ( NUM_DIR_LIGHTS > 0 )')
  const to = all.indexOf('#pragma unroll_loop_end', from)
  return all.slice(0, from) + swap(all.slice(from, to), 'RE_Direct( directLight,', 'aim( directLight, directionalLight.color ); RE_Direct( directLight,') + all.slice(to)
}

/** What the names of these shaders begin with, for whoever wants to know how they are doing (World.fits). */
export const coatName = (close: boolean): string => `rider ${close ? 'close' : 'far'}`

/**
 * One of the five materials of a rider. `look` is what that rider wears; the program is shared with every other rider.
 * close: with all there is to see from close by, which takes a graphics card many seconds to get ready the first time.
 */
export function coat(which: Coat, air: Air, look: Look, close = false): THREE.MeshStandardMaterial {
  const { files, on, paints } = COATS[which]
  const dark = air.style === 'night'
  const [pars, begin] = [rules(), lights()]
  // Hair ends in single strands: how solid a pixel is becomes how many of its samples are drawn.
  const m = new THREE.MeshStandardMaterial({ alphaToCoverage: which === 'hair' })
  m.defines = { ...m.defines, PAINTS: listOf(paints), ...(on && { [on]: '' }), ...(close && { CLOSE: '' }), ...(dark && { NIGHT: '' }) }
  airy(
    m,
    air,
    {
      vPars: PLACES + (which === 'bike' ? STILL : head + move),
      vert: 'move(transformed, position, normal);',
      fPars: [PLACES, head, LINES, tools, ...files, light, dark ? night : day, paint].join('\n'),
      color: 'paint(diffuseColor);',
      emit: dark ? '' : `{
        vec3 sun = vec3(1.);
        #if NUM_DIR_LIGHTS > 0
        sun = directionalLights[0].color;
        #endif
        daylight(outgoingLight, diffuseColor.rgb, normal, reflectedLight.directDiffuse, reflectedLight.indirectDiffuse, sun);
      }`,
      ink: 'outgoingLight = moonlight(D, normal) + outgoingLight*.1 + gGlow*.5;',
      own: look,
    },
    'rider',
  )
  const first = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    first.call(m, s, r)
    s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nturnNose(objectNormal, position);')
    s.fragmentShader = s.fragmentShader
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nturn(normal, faceDirection);')
      .replace('#include <lights_physical_pars_fragment>', () => pars)
      .replace('#include <lights_fragment_begin>', () => begin)
      .replace('#include <aomap_fragment>', 'settle(reflectedLight);')
  }
  m.customProgramCacheKey = () => `${coatName(close)} ${which} ${air.style}`
  return m
}
