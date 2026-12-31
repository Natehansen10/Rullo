/**
 * The two lights of the riding world, as one switch.
 *   day:   low golden sun with real air in it: mist in the fields, bloom, shafts of light
 *   night: a dark relief map drawn in contour lines, lit by the rider's own power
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

const NIGHT: Mood = {
  el: 38,
  az: 130,
  sun: C(0.55, 0.7, 1),
  sunI: 0.5,
  sky: C(0.3, 0.4, 0.7),
  ground: C(0.1, 0.12, 0.2),
  hemi: 0.5,
  zenith: C(0.004, 0.007, 0.02),
  horizon: C(0.022, 0.046, 0.085),
  glow: C(0, 0, 0),
  cloud: C(1, 1, 1),
  shade: C(1, 1, 1),
  haze: 7000,
  exposure: 1.15,
  mist: C(0.02, 0.04, 0.07),
  mistD: 0.0012,
  mistH: 30,
  fog: C(0.012, 0.02, 0.036),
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
const NIGHT_STORM: Mood = { ...NIGHT, zenith: C(0.004, 0.006, 0.012), horizon: C(0.012, 0.022, 0.038), haze: 4200, mistD: 0.0022, cover: 0.92 }
const NIGHT_ABOVE: Mood = { ...NIGHT, sunI: 1.3, sky: C(0.36, 0.5, 0.85), horizon: C(0.03, 0.062, 0.115), haze: 12000, mist: C(0.03, 0.055, 0.1), mistD: 0.006, mistH: 14, fog: C(0.03, 0.05, 0.09) }

export interface Moods {
  clear: Mood
  storm: Mood
  above: Mood
}
export const MOODS: Record<Daylight, Moods> = {
  day: { clear: DAY, storm: DAY_STORM, above: DAY_ABOVE },
  night: { clear: NIGHT, storm: NIGHT_STORM, above: NIGHT_ABOVE },
}

/** Waves of light on the land at once. */
export const PULSES = 8

export const lookUniforms = () => ({
  uMist: { value: C(1, 1, 1) },
  /** Strength, thickness, height of its base. */
  uMistK: { value: new THREE.Vector3(0, 20, 0) },
  /** Pedal strokes: radius of the wave, strength. */
  uPulse: { value: Array.from({ length: PULSES }, () => new THREE.Vector2(0, 0)) },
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
uniform vec3 uMist,uMistK,uZone,uRider,uAhead; uniform vec2 uPulse[${PULSES}]; uniform float uFog,uCover,uWet; uniform vec3 uFogC;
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

const NIGHT_GLSL = `
vec3 finish(vec3 c, vec3 L, vec3 S, float up, vec3 rel, vec3 w){
  float d=distance(w,uRider), eye=length(rel);
  vec3 moon=vec3(.10,.19,.34);
#ifdef OWN_LIGHT /* the rider: S is lit already (figure/shaders/night.glsl) */
  vec3 o=S+c*.1;
#else
  vec3 o=S*(.35+.9*max(up,0.))+c*.12;
#endif
  float line=L.x, big=L.y, face=L.z;
  float fade=exp(-eye/5200.);
  o+=moon*(line*.32+big*.75)*fade;
  float glow=0., wash=0.;
  for(int i=0;i<${PULSES};i++){
    float r=uPulse[i].x, a=uPulse[i].y; if(a<=0.) continue;
    float x=d-r, wd=.35+r*.028; float ring=exp(-x*x/(wd*wd)); float wake=x<0.?exp(x/(7.+r*.45)):0.;
    float fall=a/(1.+r*.006);
    glow+=fall*(ring*2.4+wake*.7); wash+=fall*(ring*.95+wake*.03);
  }
#ifdef OWN_LIGHT /* a wave of light brings out the rider's own colors, and never lays a veil over them */
  o+=uZone*(S*1.1+.0015)*min(1.,wash*.8+glow*.12)*(.6+.4*max(up,0.));
#else
  o+=uZone*(glow*(line*1.1+big*2.+face*.5)+wash*.55*(.35+.65*max(up,0.))*(L.z<.0?0.:1.));
#endif
  /* The lamp on the bars. */
  vec3 to=w-uRider; float ah=clamp(dot(to,uAhead),-1.,400.), side=length(to-uAhead*ah); float cone=(1.-smoothstep(.05,.34,side/max(ah,.1)))*smoothstep(1.2,5.,ah)*exp(-ah/26.);
  o+=vec3(1.,.86,.66)*cone*(c*2.6+.012);
  return o;
}`

const DAY_GLSL = `
vec3 finish(vec3 c, vec3 L, vec3 S, float up, vec3 rel, vec3 w){
  float m=mistAt(rel); vec3 v=normalize(rel);
  vec3 mc=uMist*(.62+.2*max(v.y,0.))+uGlow*pow(max(dot(v,uSun),0.),7.)*.55;
  return mix(c,mc,m*.94);
}`

export const lookGlsl = (l: Daylight): string => COMMON + (l === 'night' ? NIGHT_GLSL : DAY_GLSL)

/** Kinds of thing. At night it decides which edges can glow: L.x thin lines, L.y heavy lines, L.z faces. S is the dark. */
export type Kind = 'land' | 'road' | 'grass' | 'flower' | 'spruce' | 'aspen' | 'range' | 'thing' | 'wood' | 'people' | 'rider' | 'board'

const CONTOURS = `float step_=4.; float fy=max(fwidth(vW.y),1e-4); step_*=pow(2.,ceil(max(0.,log2(fy*5./4.)))); float e=vW.y/step_, fw=fwidth(e); float ln=1.-smoothstep(fw*.6,fw*1.7,abs(fract(e+.5)-.5)); float e5=e/5., f5=fwidth(e5); float l5=1.-smoothstep(f5*1.1,f5*2.4,abs(fract(e5+.5)-.5)); float flat_=(1.-smoothstep(.996,.9999,up)); L=vec3(ln*flat_,l5*flat_,.0);`

const NIGHT_INK: Record<Kind, string> = {
  land: CONTOURS + `S=vec3(.0035,.0065,.015);`,
  range: CONTOURS + `L*=.8; S=vec3(.0045,.009,.02);`,
  grass: `L=vec3(0.,0.,smoothstep(.9,1.4,gTip)*.45); S=vec3(.0035,.0065,.015);`,
  flower: `L=vec3(0.,0.,D.r>.4?1.4:.1); S=vec3(.003,.006,.014);`,
  spruce: `L=vec3(0.,0.,.09+.35*gTip); S=vec3(.002,.004,.010);`,
  aspen: `L=vec3(0.,0.,.5); S=vec3(.004,.007,.016);`,
  wood: `L=vec3(0.,0.,.7); S=vec3(.004,.006,.012);`,
  road: `L=vec3(0.,0.,.12+uWet*.14*vn(vW.xz*vec2(.35,.35))); S=D*.10*vec3(.5,.75,1.3);`,
  thing: `float rim=pow(1.-abs(normal.z),2.2); L=vec3(0.,0.,.25+rim*1.6); S=D*vec3(.10,.12,.19)+uZone*rim*.22;`,
  people: `float rim=pow(1.-abs(normal.z),2.6); L=vec3(0.,0.,.75*rim); S=vec3(.003,.005,.011)+D*.004;`,
  rider: `float rim=pow(1.-abs(normal.z),1.8); float keep=.18+dot(D,vec3(.6)); L=vec3(0.,0.,rim*.25*keep); S=D*vec3(.42,.43,.48)+(uZone*.5+vec3(.06,.1,.16))*rim*keep;`,
  board: `L=vec3(0.); S=D*.3;`,
}
export const inkOf = (l: Daylight, k: Kind): string => (l === 'night' ? NIGHT_INK[k] : '')

/** The night sky. `d` is where the pixel looks. Sets `c`. */
export const NIGHT_SKY = `
    float h=max(d.y,0.); c=mix(uHorizon,uZenith,1.-exp(-h*4.2));
    vec3 ax=normalize(vec3(.55,.42,-.72)); float mw=exp(-pow(dot(d,ax)*3.6,2.)); 
    vec2 m1=vec2(atan(d.z,d.x)*3.,d.y*5.), m2=vec2(atan(-d.z,-d.x)*3.+20.,d.y*5.); // each has a seam where the other has none
    float dust=mix(vn(m2*1.7)*.5+vn(m2*4.1)*.3+vn(m2*9.)*.2, vn(m1*1.7)*.5+vn(m1*4.1)*.3+vn(m1*9.)*.2, smoothstep(-.25,.25,d.x)); c+=vec3(.05,.06,.095)*mw*smoothstep(.25,.85,dust);
    for(int i=0;i<3;i++){ float s=90.+float(i)*85.; vec3 q=d*s, id=floor(q); float r=h21(id.xy+id.z*17.3+float(i)*7.); vec3 f=fract(q)-.5; 
      float on=step(.965-.03*mw,r); float b=on*(1.-smoothstep(0.,.34,length(f)))*(.4+2.4*pow(fract(r*91.7),4.)); c+=b*mix(vec3(.7,.82,1.),vec3(1.,.85,.66),fract(r*37.))*(.55+.45*sin(uTime*1.5+r*400.))*smoothstep(.0,.09,d.y)*1.5; }`
