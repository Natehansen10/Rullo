/**
 * What a rider has on and looks like, and how the shaders are told. The choices and their names are src/lib/riderLook.ts;
 * here a color is a CSS color and a shape is a word.
 */
import * as THREE from 'three'
import { CUT, POLE } from './measures'

export type Cut = 'band' | 'split' | 'hoops'
export type Headgear = 'road' | 'aero' | 'cap' | 'none'
export type SockHeight = 'low' | 'mid' | 'tall'
export type Wheels = 'deep' | 'shallow'
export type Build = 'slim' | 'medium' | 'strong' | 'big'
export type FaceShape = 'oval' | 'square' | 'long'
export type NoseShape = 'narrow' | 'medium' | 'wide'
export type Haircut = 'crop' | 'side' | 'back' | 'curls' | 'long' | 'buzz' | 'none'
export type Beard = 'none' | 'stubble' | 'moustache' | 'goatee' | 'beard' | 'full'

export interface Dress {
  jersey: string
  /** The bands on the jersey. */
  trim: string
  /** The thin lines on it, and down the middle of the helmet. */
  stripe: string
  helmet: string
  bike: string
  cut: Cut
  head: Headgear
  /** Null: no glasses. */
  lens: string | null
  socks: string
  sockHeight: SockHeight
  shoes: string
  /** Null: bare hands. */
  gloves: string | null
  wheels: Wheels
  tanTires: boolean
  build: Build
  skin: string
  face: FaceShape
  nose: NoseShape
  hair: Haircut
  hairColor: string
  eyes: string
  beard: Beard
}

/** What a rider has on until told otherwise. */
export const PLAIN: Dress = {
  jersey: 'rgb(124, 137, 60)',
  trim: 'rgb(238, 231, 212)',
  stripe: 'rgb(206, 89, 60)',
  helmet: 'rgb(238, 231, 212)',
  bike: 'rgb(238, 231, 212)',
  cut: 'band',
  head: 'road',
  lens: 'rgb(28, 79, 107)',
  socks: 'rgb(236, 232, 222)',
  sockHeight: 'tall',
  shoes: 'rgb(236, 232, 222)',
  gloves: 'rgb(22, 22, 24)',
  wheels: 'deep',
  tanTires: true,
  build: 'medium',
  skin: 'rgb(207, 161, 132)',
  face: 'oval',
  nose: 'narrow',
  hair: 'crop',
  hairColor: 'rgb(44, 28, 18)',
  eyes: 'rgb(74, 47, 26)',
  beard: 'none',
}

/** Jaw width, cheek width and length, each as a share of the sculpted face. */
const FACES: Record<FaceShape, [number, number, number]> = { oval: [-0.055, 0, 0], square: [0.075, 0.03, -0.05], long: [-0.085, -0.035, 0.115] }
/** How slim the nose is: 0 as sculpted, 1 a narrow straight bridge. */
const NOSES: Record<NoseShape, number> = { narrow: 1, medium: 0.5, wide: 0 }
/** Muscle, and weight round the middle. */
const BUILDS: Record<Build, [number, number]> = { slim: [-0.95, -0.25], medium: [0, 0], strong: [1.35, 0.1], big: [0.8, 1.35] }
/** Along the shin to the top of the sock, meters. The shape is cut for the tall one. */
const SOCKS: Record<SockHeight, number> = { low: CUT.sock + 0.09, mid: CUT.sock + 0.046, tall: CUT.sock }
/** Under 1 it is drawn on the skin, from 1.5 it is hair too. */
const BEARDS: Record<Beard, number> = { none: 0.1, moustache: 0.35, goatee: 0.45, stubble: 1, beard: 1.5, full: 1.6 }
const CUTS: Record<Cut, number> = { band: 0, split: 1, hoops: 2 }

/** Everything the rider's shaders read, one set for each rider. */
export const makeLook = () => ({
  uJersey: { value: new THREE.Color() },
  uTrim: { value: new THREE.Color() },
  uStripe: { value: new THREE.Color() },
  uShell: { value: new THREE.Color() },
  uBike: { value: new THREE.Color() },
  /** The bike's second color. */
  uAccent: { value: new THREE.Color() },
  uSkin: { value: new THREE.Color() },
  uHair: { value: new THREE.Color() },
  uIris: { value: new THREE.Color() },
  uLens: { value: new THREE.Color() },
  uSock: { value: new THREE.Color() },
  uShoe: { value: new THREE.Color() },
  uGlove: { value: new THREE.Color() },
  uStyle: { value: 0 },
  uTan: { value: 1 },
  uSockTop: { value: SOCKS.tall },
  /** Jaw width, cheek width, length, how far the jaw has dropped. */
  uFace: { value: new THREE.Vector4() },
  uNose: { value: 1 },
  /** Muscle, and weight round the middle. */
  uBuild: { value: new THREE.Vector2() },
  /** Beard, hair on the scalp, curls, bare hands. */
  uGrow: { value: new THREE.Vector4(0, 0.9, 0, 0) },
  /** Where the hair grows away from. */
  uPole: { value: new THREE.Vector3(0, 0.78, 0.62).normalize() },
  /** 1: something is on the head, long hair, hair that falls forward over its own front line. */
  uCap: { value: 0 },
  uLong: { value: 0 },
  uFall: { value: 0 },

  /** What moves. How blurred the wheels are, and how far the chain has run, in links. */
  uSpin: { value: 0 },
  uChain: { value: 0 },
  /** How hard each leg pushes: thigh and calf, right and then left. */
  uLegs: { value: new THREE.Vector4() },
  /** How full the lungs are, and how fast the air goes by. */
  uAir: { value: new THREE.Vector2() },
  /** Where the eyes point (meters on the eyeball), and how far the lids are down (0 to 1). */
  uEyes: { value: new THREE.Vector3() },
  /** Which side of the eye catches the light: the side it comes from. */
  uCatch: { value: -1 },
  /** A smile, and effort. */
  uFeel: { value: new THREE.Vector2() },

  /** Someone looks at the face (0 to 1): the light is then a portrait light. From the side a little more of it is needed. */
  uSoft: { value: 0 },
  uSide: { value: 0 },
  /** The way to the light that shapes the rider: the sun or the moon, or the portrait light. */
  uKey: { value: new THREE.Vector3(0, 1, 0) },
  /** The rider's own shadow: the map, how to find a point in it, and the camera seen from its middle. */
  uOwn: { value: null as THREE.Texture | null },
  uOwnM: { value: new THREE.Matrix4() },
  uOwnO: { value: new THREE.Vector3() },
  /** The name on the jersey and the bike, and the grays behind `nz` in tools.glsl. */
  uMark: { value: null as THREE.Texture | null },
  uNoise: { value: null as THREE.Texture | null },
})
export type Look = ReturnType<typeof makeLook>

/** Tells the shaders what to draw. The shapes it needs are chosen in figure.ts. */
export function dressLook(L: Look, d: Dress): void {
  L.uJersey.value.set(d.jersey)
  L.uTrim.value.set(d.trim)
  L.uStripe.value.set(d.stripe)
  L.uShell.value.set(d.helmet)
  L.uBike.value.set(d.bike)
  // The jersey's color, or the trim when the bike already is the jersey's.
  L.uAccent.value.set(d.bike === d.jersey ? d.trim : d.jersey)
  L.uSkin.value.set(d.skin)
  L.uHair.value.set(d.hairColor)
  L.uIris.value.set(d.eyes)
  if (d.lens) L.uLens.value.set(d.lens)
  L.uSock.value.set(d.socks)
  L.uShoe.value.set(d.shoes)
  if (d.gloves) L.uGlove.value.set(d.gloves)
  L.uStyle.value = CUTS[d.cut]
  L.uTan.value = d.tanTires ? 1 : 0
  L.uSockTop.value = SOCKS[d.sockHeight]

  const [jaw, cheek, long] = FACES[d.face]
  L.uFace.value.set(jaw, cheek, long, L.uFace.value.w)
  L.uNose.value = NOSES[d.nose]
  L.uBuild.value.set(...BUILDS[d.build])

  const under = d.head !== 'none'
  const { hair } = d
  const free = !under && hair !== 'none' && hair !== 'buzz'
  const pole = POLE[free ? hair : 'under']
  L.uPole.value.set(pole[0], pole[1], pole[2]).normalize()
  const curls = !under && hair === 'curls'
  L.uGrow.value.set(BEARDS[d.beard], hair === 'none' ? 0.06 : hair === 'buzz' || curls ? 1 : 0.9, curls ? 1 : 0, d.gloves ? 0 : 1)
  L.uCap.value = under ? 1 : 0
  L.uLong.value = !under && hair === 'long' ? 1 : 0
  L.uFall.value = !under && hair === 'crop' ? 1 : 0
}

/** 256 by 256 random grays that repeat. */
export function grays(): THREE.DataTexture {
  const n = 256
  const d = new Uint8Array(n * n)
  const part = (v: number) => v - Math.floor(v)
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let a = part(x * 0.1031)
      let b = part(y * 0.103)
      const k = a * (b + 33.33) + b * (a + 33.33)
      a += k
      b += k
      d[y * n + x] = Math.round(255 * part((a + b) * a))
    }
  const t = new THREE.DataTexture(d, n, n, THREE.RedFormat, THREE.UnsignedByteType)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = t.minFilter = THREE.LinearFilter
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}
