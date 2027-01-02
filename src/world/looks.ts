/**
 * The two lights of the riding world, as one switch.
 *   day:   low golden sun with real air in it: mist in the fields, bloom, shafts of light
 *   night: a full moon, low: silver land, mist in the valleys, and a lamp on the bars. The rider's light lies on the road behind them
 * Scenery colors live here, not in tokens.css: no component uses them.
 */
import * as THREE from 'three'
import type { Daylight } from '../lib/daylight'

const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b)

export interface Mood {
  /** Sun height, and bearing from straight ahead (left is negative), degrees. */
  el: number
  az: number
  sun: THREE.Color
  sunI: number
  sky: THREE.Color
  ground: THREE.Color
  hemi: number
  zenith: THREE.Color
  horizon: THREE.Color
  glow: THREE.Color
  cloud: THREE.Color
  shade: THREE.Color
  haze: number
  exposure: number
  /** Mist that lies in low ground: color, strength at its base, and how thick it is, meters. */
  mist: THREE.Color
  mistD: number
  mistH: number
  /** The inside of a cloud. */
  fog: THREE.Color
  /** How much of the sky the clouds take, 0 to 1. */
  cover: number
  shafts: number
}

/** First light: a pink low sun, mist lying in the fields. */
const DAY: Mood = {
  el: 6,
  az: -17,
  sun: C(1, 0.62, 0.36),
  sunI: 9,
  sky: C(0.5, 0.64, 0.95),
  ground: C(0.42, 0.33, 0.2),
  hemi: 1.5,
  zenith: C(0.06, 0.17, 0.42),
  horizon: C(0.82, 0.46, 0.36),
  glow: C(1.9, 0.72, 0.28),
  cloud: C(1.9, 1.15, 0.72),
  shade: C(0.4, 0.4, 0.56),
  haze: 9500,
  exposure: 0.8,
  mist: C(0.92, 0.56, 0.42),
  mistD: 0.006,
  mistH: 5,
  fog: C(0.62, 0.5, 0.46),
  cover: 0,
  shafts: 0.45,
}

/** A full moon, low and ahead. Blue air, mist in the fields. */
const NIGHT: Mood = {
  el: 11,
  az: 13,
  sun: C(0.62, 0.76, 1),
  sunI: 2.1,
  sky: C(0.3, 0.44, 0.8),
  ground: C(0.07, 0.09, 0.16),
  hemi: 0.62,
  zenith: C(0.004, 0.009, 0.03),
  horizon: C(0.03, 0.065, 0.14),
  glow: C(0.42, 0.5, 0.66),
  cloud: C(0.26, 0.34, 0.5),
  shade: C(0.01, 0.018, 0.042),
  haze: 9000,
  exposure: 1.1,
  mist: C(0.085, 0.14, 0.26),
  mistD: 0.004,
  mistH: 6,
  fog: C(0.045, 0.07, 0.125),
  cover: 0,
  shafts: 0,
}

/** Climbing into weather: cold air, a dark lid of cloud, and one bright slot left along the horizon. The sun never moves. */
const DAY_STORM: Mood = {
  ...DAY,
  sun: C(1, 0.7, 0.44),
  sunI: 3.2,
  sky: C(0.56, 0.68, 0.88),
  hemi: 1.75,
  zenith: C(0.035, 0.075, 0.15),
  horizon: C(0.36, 0.3, 0.29),
  glow: C(1.5, 0.66, 0.26),
  cloud: C(0.36, 0.31, 0.31),
  shade: C(0.075, 0.082, 0.1),
  haze: 5200,
  mist: C(0.19, 0.21, 0.25),
  mistD: 0.0016,
  mistH: 22,
  fog: C(0.33, 0.335, 0.37),
  cover: 1,
  shafts: 0.8,
}
/** Out on top. */
const DAY_ABOVE: Mood = {
  ...DAY,
  sun: C(1, 0.66, 0.36),
  sunI: 10,
  hemi: 1.6,
  zenith: C(0.04, 0.14, 0.42),
  horizon: C(0.92, 0.46, 0.25),
  glow: C(2.1, 0.8, 0.25),
  cloud: C(1.7, 0.85, 0.5),
  haze: 16000,
  mist: C(0.98, 0.55, 0.4),
  mistD: 0.01,
  mistH: 14,
  fog: C(0.95, 0.66, 0.5),
}
/** Cloud over the moon. The lamp does the work. */
const NIGHT_STORM: Mood = {
  ...NIGHT,
  sunI: 0.7,
  sky: C(0.28, 0.36, 0.56),
  hemi: 0.6,
  zenith: C(0.006, 0.01, 0.022),
  horizon: C(0.024, 0.042, 0.078),
  glow: C(0.1, 0.13, 0.19),
  haze: 5200,
  mist: C(0.045, 0.07, 0.12),
  mistD: 0.0022,
  mistH: 20,
  fog: C(0.03, 0.046, 0.08),
  cover: 0.94,
}
/** Out on top: nothing between the moon and the clouds. */
const NIGHT_ABOVE: Mood = {
  ...NIGHT,
  sunI: 2.9,
  sky: C(0.34, 0.5, 0.88),
  horizon: C(0.04, 0.085, 0.18),
  haze: 15000,
  mist: C(0.1, 0.16, 0.29),
  mistD: 0.006,
  mistH: 14,
  fog: C(0.06, 0.09, 0.16),
}

export interface Moods {
  clear: Mood
  storm: Mood
  above: Mood
}
export const MOODS: Record<Daylight, Moods> = {
  day: { clear: DAY, storm: DAY_STORM, above: DAY_ABOVE },
  night: { clear: NIGHT, storm: NIGHT_STORM, above: NIGHT_ABOVE },
}

export const lookUniforms = () => ({
  uMist: { value: C(1, 1, 1) },
  /** Strength, thickness, height of its base. */
  uMistK: { value: new THREE.Vector3(0, 20, 0) },
  uZone: { value: C(1, 0.5, 0.1) },
  uRider: { value: new THREE.Vector3() },
  uAhead: { value: new THREE.Vector3(1, 0, 0) },
  /** Inside a cloud: how thick the air is, per meter, and its color. */
  uFog: { value: 0 },
  uFogC: { value: C(1, 1, 1) },
  uCover: { value: 0 },
  uRain: { value: 0 },
  uWet: { value: 0 },
})

const COMMON = `
uniform vec3 uMist,uMistK,uZone,uRider,uAhead; uniform float uFog,uCover,uWet; uniform vec3 uFogC;
/* Mist thins out with height, so valleys fill and summits stand clear. */
float mistAt(vec3 rel){
  float d=length(rel), H=uMistK.y, y0=cameraPosition.y-uMistK.z, dy=rel.y;
  float a=exp(-clamp(y0/H,-3.,30.)), k=dy/H; float q=abs(k)<.001?1.:(1.-exp(-clamp(k,-30.,30.)))/k;
  return 1.-exp(-uMistK.x*a*min(q,400.)*d);
}
/* Inside a cloud. v: which way, d: how far. The sun and the lamp make it glow. */
vec3 fogged(vec3 c, vec3 v, float d){
  float f=1.-exp(-uFog*min(d,700.)); /* the cloud ends somewhere: far ranges only pale once the rider is in it */ return mix(c,uFogC*(.8+.35*max(v.y,0.))+uGlow*pow(max(dot(v,uSun),0.),5.)*.3,f);
}
/* The sky from inside one: thinner overhead. */
vec3 foggedSky(vec3 c, vec3 v){ return fogged(c,v,320.*(1.-.75*max(v.y,0.))); }`

/** What lies in low ground, in the light that comes through it. */
const MISTY = `
vec3 misty(vec3 c, vec3 rel){
  float m=mistAt(rel); vec3 v=normalize(rel);
  vec3 mc=uMist*(.62+.2*max(v.y,0.))+uGlow*pow(max(dot(v,uSun),0.),7.)*.55;
  return mix(c,mc,m*.94);
}`

const NIGHT_GLSL = `
/* By moonlight an eye sees shapes and hardly any color. */
vec3 moonlit(vec3 c){ return mix(c,dot(c,vec3(.25,.6,.15))*vec3(.64,.9,1.55),.64); }
vec3 finish(vec3 c, vec3 rel, vec3 w){
  /* The lamp on the bars. It holds still. */
  vec3 to=w-uRider; float ah=clamp(dot(to,uAhead),-1.,400.), side=length(to-uAhead*ah); float cone=(1.-smoothstep(.05,.34,side/max(ah,.1)))*smoothstep(1.2,5.,ah)*exp(-ah/26.);
  return misty(c+vec3(1.,.86,.66)*cone*(c*8.+.035),rel);
}`

const DAY_GLSL = `
vec3 finish(vec3 c, vec3 rel, vec3 w){ return misty(c,rel); }`

export const lookGlsl = (l: Daylight): string => COMMON + MISTY + (l === 'night' ? NIGHT_GLSL : DAY_GLSL)

/** Kinds of thing. At night some are lit in a way of their own. */
export type Kind = 'land' | 'road' | 'grass' | 'flower' | 'spruce' | 'aspen' | 'range' | 'thing' | 'wood' | 'people' | 'rider' | 'board'

/** Shader code that sets `outgoingLight` at night, from D, the thing's own color. */
const MOONLIT = 'outgoingLight=moonlit(outgoingLight-totalEmissiveRadiance)+totalEmissiveRadiance;'
const NIGHT_INK: Partial<Record<Kind, string>> = {
  // The plain rider. From behind and by moonlight alone there would be nobody to see.
  rider: 'float rim=pow(1.-abs(normal.z),1.8), keep=.18+dot(D,vec3(.6)); outgoingLight=D*vec3(.3,.31,.35)*(.35+.9*max(up,0.))+outgoingLight*.1+(uZone*.5+vec3(.06,.1,.16))*rim*keep;',
}
export const inkOf = (l: Daylight, k: Kind): string => (l === 'night' ? (NIGHT_INK[k] ?? MOONLIT) : '')

/** The night sky. `d` is where the pixel looks. Sets `c`. */
export const NIGHT_SKY = `
    float h=max(d.y,0.); c=mix(uHorizon,uZenith,1.-exp(-h*4.2));
    vec3 ax=normalize(vec3(.55,.42,-.72)); float mw=exp(-pow(dot(d,ax)*3.6,2.)); 
    vec2 m1=vec2(atan(d.z,d.x)*3.,d.y*5.), m2=vec2(atan(-d.z,-d.x)*3.+20.,d.y*5.); // each has a seam where the other has none
    float dust=mix(vn(m2*1.7)*.5+vn(m2*4.1)*.3+vn(m2*9.)*.2, vn(m1*1.7)*.5+vn(m1*4.1)*.3+vn(m1*9.)*.2, smoothstep(-.25,.25,d.x)); c+=vec3(.05,.06,.095)*mw*smoothstep(.25,.85,dust);
    for(int i=0;i<3;i++){ float s=90.+float(i)*85.; vec3 q=d*s, id=floor(q); float r=h21(id.xy+id.z*17.3+float(i)*7.); vec3 f=fract(q)-.5; 
      float on=step(.965-.03*mw,r); float b=on*(1.-smoothstep(0.,.34,length(f)))*(.4+2.4*pow(fract(r*91.7),4.)); c+=b*mix(vec3(.7,.82,1.),vec3(1.,.85,.66),fract(r*37.))*(.55+.45*sin(uTime*1.5+r*400.))*smoothstep(.0,.09,d.y)*.85; }
    // The moon: how far from its middle, in its own widths. Twice the size it is, as it seems when it stands low.
    float a=dot(d,uSun); vec3 X=normalize(cross(uSun,vec3(0.,1.,0.))); vec2 q=vec2(dot(d,X),dot(d,cross(X,uSun)))/.05; float r=length(q);
    c+=uGlow*(pow(max(a,0.),500.)*.34+pow(max(a,0.),60.)*.16);
    if(a>0. && r<1.){ float seas=smoothstep(.38,.72,vn(q*1.7+3.2)*.6+vn(q*3.9+8.)*.3+vn(q*9.)*.1);
      c=mix(c,vec3(1.,.9,.74)*(1.12-.62*seas+vn(q*16.)*.12)*sqrt(1.-r*r*.45)*.72,1.-smoothstep(.96,1.,r)); }`
