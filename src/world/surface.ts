/**
 * What every lit thing in the riding world is made of: one of three.js's own materials with this world's air on it,
 * its haze, mist and clouds, and at night the lines that glow. Extra shader code goes in at fixed places.
 */
import * as THREE from 'three'
import type { Daylight } from '../lib/daylight'
import { GLSL_NOISE, GLSL_SKY } from './glsl'
import { inkOf, lookGlsl, lookUniforms, type Kind } from './looks'

/** What every shader in the world shares: one sun, one sky, one haze. */
export const makeUniforms = () => ({
  uSun: { value: new THREE.Vector3(0, 1, 0) },
  uZenith: { value: new THREE.Color(0, 0, 0) },
  uHorizon: { value: new THREE.Color(0, 0, 0) },
  uGlow: { value: new THREE.Color(0, 0, 0) },
  uCloud: { value: new THREE.Color(1, 1, 1) },
  uShade: { value: new THREE.Color(1, 1, 1) },
  uHaze: { value: 8000 },
  uTime: { value: 0 },
  /** 1: the clouds seen from above get their shape for every pixel. */
  uFine: { value: 1 },
  /** Where the rider is, meters along the road. */
  uS: { value: 0 },
  ...lookUniforms(),
})
export type Uniforms = ReturnType<typeof makeUniforms>

/** The world a material is for. */
export interface Air {
  style: Daylight
  U: Uniforms
}

/** Extra shader code for `airy`. */
export interface Edits {
  vPars?: string
  vert?: string
  fPars?: string
  color?: string
  /** By day, before the haze. It changes `outgoingLight`. */
  emit?: string
  /** At night: sets L (which edges glow) and S (the dark) in place of what its kind has. */
  ink?: string
  /** Its own uniforms. */
  own?: Record<string, THREE.IUniform>
}

/** Puts the world's air on a material. */
export function airy<M extends THREE.MeshLambertMaterial | THREE.MeshStandardMaterial>(m: M, { style, U }: Air, edits: Edits = {}, kind: Kind = 'thing'): M {
  const { vPars = '', vert = '', fPars = '', own = {} } = edits
  const night = style === 'night'
  const ink = night ? (edits.ink ?? inkOf(style, kind)) : ''
  const emit = night ? '' : (edits.emit ?? '')
  const color = night && kind === 'land' ? '' : (edits.color ?? '')
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, U, own)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRel; varying vec3 vW; varying float gTip; varying float gPick; uniform float uTime;\n${vPars}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\ngTip=position.y; gPick=0.;\n#ifdef USE_INSTANCING\n gPick=fract(sin(dot(instanceMatrix[3].xz,vec2(12.9898,78.233)))*43758.5453);\n#endif\n${vert}`)
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>\nvRel=(vec4(mvPosition.xyz,0.)*viewMatrix).xyz; vW=vRel+cameraPosition;`,
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nvarying vec3 vRel; varying vec3 vW; varying float gTip; varying float gPick; uniform float uTime;\n${GLSL_SKY}\n${GLSL_NOISE}\n${lookGlsl(style)}\n${fPars}`,
      )
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <opaque_fragment>', `${emit}
          { vec3 D=diffuseColor.rgb, L=vec3(0.), S=vec3(0.); float up=(vec4(normal,0.)*viewMatrix).y;
            ${ink}
            ${night ? '' : 'outgoingLight=haze(outgoingLight,vRel);'}
            outgoingLight=finish(outgoingLight,L,S,up,vRel,vW);
            ${night ? 'outgoingLight=haze(outgoingLight+totalEmissiveRadiance,vRel);' : ''}
            outgoingLight=fogged(outgoingLight,normalize(vRel),length(vRel)); }
          #include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => style + ink + vert + color + emit + vPars
  return m
}
