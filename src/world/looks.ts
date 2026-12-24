/**
 * Three art directions for the riding world, as one switch.
 *   gold:  the first world's style with real air in it: mist, a sea of clouds, a low sun with bloom
 *   print: a screen-printed poster: eight flat inks, stepped distance, a big sun
 *   night: a dark relief map that the rider's own power lights up
 * A mood is one place's light. Scenery colors live here, not in tokens.css: no component uses them.
 */
import * as THREE from 'three'

export type LookName = 'gold' | 'print' | 'night'
export type Spot = 'flat' | 'climb' | 'summit' | 'finish'

const C = (r: number, g: number, b: number) => new THREE.Color(r, g, b)
/** An ink, given the way a printer would: 0 to 255, sRGB. */
const ink = (r: number, g: number, b: number) => new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace)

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
}

const base: Mood = {
  el: 9,
  az: -24,
  sun: C(1, 0.66, 0.36),
  sunI: 7.5,
  sky: C(0.5, 0.64, 0.95),
  ground: C(0.42, 0.33, 0.2),
  hemi: 1.75,
  zenith: C(0.045, 0.17, 0.46),
  horizon: C(0.86, 0.56, 0.36),
  glow: C(2.1, 0.92, 0.3),
  cloud: C(1.9, 1.15, 0.72),
  shade: C(0.4, 0.4, 0.56),
  haze: 9500,
  exposure: 1,
  mist: C(1.0, 0.72, 0.5),
  mistD: 0.004,
  mistH: 14,
}

export const MOODS: Record<Spot, Mood> = {
  // First light: pink low sun, mist lying in the fields.
  flat: { ...base, el: 6, az: -17, sun: C(1, 0.62, 0.36), sunI: 9, zenith: C(0.06, 0.17, 0.42), horizon: C(0.82, 0.46, 0.36), glow: C(1.9, 0.72, 0.28), hemi: 1.5, exposure: 0.8, mist: C(0.92, 0.56, 0.42), mistD: 0.006, mistH: 5 },
  // Climbing into weather: cold air, a shower ahead, one hole in the cloud.
  climb: { ...base, el: 17, az: 44, sun: C(1, 0.8, 0.55), sunI: 7.5, sky: C(0.56, 0.7, 0.9), hemi: 1.7, zenith: C(0.035, 0.075, 0.15), horizon: C(0.34, 0.36, 0.38), glow: C(1.1, 0.62, 0.26), cloud: C(1.0, 0.78, 0.55), shade: C(0.05, 0.075, 0.12), haze: 5200, exposure: 0.8, mist: C(0.36, 0.44, 0.5), mistD: 0.0016, mistH: 22 },
  // Above it all.
  summit: { ...base, el: 7, az: 10, sunI: 10, glow: C(2.1, 0.8, 0.25), zenith: C(0.04, 0.14, 0.42), horizon: C(0.92, 0.46, 0.25), cloud: C(1.7, 0.85, 0.5), mist: C(0.98, 0.55, 0.4), mistD: 0.01, mistH: 14, haze: 16000, exposure: 0.8, hemi: 1.6 },
  // Last light.
  finish: { ...base, el: 3.2, az: 7, sun: C(1, 0.46, 0.22), sunI: 9, zenith: C(0.05, 0.08, 0.27), horizon: C(0.9, 0.34, 0.2), glow: C(2.2, 0.62, 0.18), cloud: C(1.5, 0.5, 0.32), shade: C(0.2, 0.16, 0.32), hemi: 1.9, mist: C(0.8, 0.36, 0.28), mistD: 0.003, mistH: 8, exposure: 0.92 },
}

/** 0 darkest, 1 dark, 2 mid land, 3 land, 4 lit land, 5 accent, 6 low sky, 7 high sky, 8 sun and paper. */
export type Inks = THREE.Color[]
export const INKS: Record<Spot, Inks> = {
  flat: [ink(22, 42, 48), ink(38, 78, 78), ink(92, 128, 98), ink(178, 178, 112), ink(233, 203, 128), ink(226, 104, 62), ink(247, 205, 156), ink(120, 172, 170), ink(255, 243, 216)],
  climb: [ink(26, 26, 56), ink(54, 48, 98), ink(110, 76, 122), ink(192, 106, 112), ink(240, 152, 112), ink(250, 196, 92), ink(252, 176, 132), ink(104, 96, 156), ink(255, 238, 206)],
  summit: [ink(44, 14, 30), ink(104, 22, 38), ink(168, 40, 36), ink(222, 78, 38), ink(248, 140, 48), ink(255, 206, 96), ink(255, 186, 84), ink(214, 58, 40), ink(255, 246, 214)],
  finish: [ink(14, 20, 46), ink(24, 44, 84), ink(40, 80, 116), ink(92, 124, 132), ink(238, 172, 92), ink(232, 80, 56), ink(246, 142, 92), ink(34, 56, 104), ink(255, 232, 186)],
}

export const NIGHT: Mood = {
  ...base,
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
  haze: 7000,
  exposure: 1.15,
  mist: C(0.02, 0.04, 0.07),
  mistD: 0.0012,
  mistH: 30,
}

export const PULSES = 8

export const lookUniforms = () => ({
  uSunG: { value: 1 },
  uWet: { value: 0 },
  uInk: { value: INKS.flat.map((c) => c.clone()) },
  /** The next set of inks, and how far it has run out from the summit, meters. */
  uInkB: { value: INKS.summit.map((c) => c.clone()) },
  uFlip: { value: -1 },
  uFlipAt: { value: new THREE.Vector3() },
  uMist: { value: C(1, 1, 1) },
  /** Strength, thickness, height of its base. */
  uMistK: { value: new THREE.Vector3(0, 20, 0) },
  /** Pedal strokes: radius of the wave, strength. */
  uPulse: { value: Array.from({ length: PULSES }, () => new THREE.Vector2(0, 0)) },
  uZone: { value: C(1, 0.5, 0.1) },
  uRider: { value: new THREE.Vector3() },
  uAhead: { value: new THREE.Vector3(1, 0, 0) },
  uPix: { value: 1 },
})

const COMMON = `
uniform float uSunG,uWet,uFlip,uPix; uniform vec3 uInk[9],uInkB[9],uFlipAt,uMist,uMistK,uZone,uRider,uAhead; uniform vec2 uPulse[${PULSES}];
/* Mist thins out with height, so valleys fill and summits stand clear. */
float mistAt(vec3 rel){
  float d=length(rel), H=uMistK.y, y0=cameraPosition.y-uMistK.z, dy=rel.y;
  float a=exp(-clamp(y0/H,-3.,30.)), k=dy/H; float q=abs(k)<.001?1.:(1.-exp(-clamp(k,-30.,30.)))/k;
  return 1.-exp(-uMistK.x*a*min(q,400.)*d);
}`

const PRINT = `
float gFlip=0., gCut=.07;
vec3 INK(int i){ return mix(uInk[i],uInkB[i],gFlip); }
float speck(){ vec2 p=floor(gl_FragCoord.xy/uPix); return h21(p*1.37+3.1)-.5; }
float sunAz(vec3 v){ vec2 s=normalize(uSun.xz), f=v.xz/max(length(v.xz),1e-4); return atan(s.x*f.y-s.y*f.x,dot(s,f)); }
void flipAt(vec3 dir){ float a=acos(clamp(dot(normalize(dir),uSun),-1.,1.)); float an=sunAz(dir)*9.+dir.y*14.; float torn=(vn(vec2(an,uFlip*8.))-.5)*.022+(vn(vec2(an*5.,3.))-.5)*.008; gFlip=uFlip<0.?0.:1.-smoothstep(-.0012,.0012,a-uFlip+torn); }
vec3 skyInk(vec3 v){
  float a=acos(clamp(dot(v,uSun),-1.,1.)); float g=speck();
  float e=max(v.y,0.);
  float t=clamp(e*1.55+a*.23,0.,1.); t=t*5.+g*.55; float q=clamp((floor(t)+smoothstep(.42,.58,fract(t)))/5.,0.,1.);
  return mix(INK(6),INK(7),q);
}
vec3 finish(vec3 c, vec3 L, vec3 S, float lit, float up, vec3 rel, vec3 w){
  float g=speck();
  float k=smoothstep(gCut,gCut+.05,lit+g*.03);
  vec3 o=mix(S,L,k);
  float d=length(rel); vec3 v=rel/max(d,.001);
  float f=1.-exp(-pow(d/uHaze,.8)); float t=f*7.+g*.05; float q=clamp((floor(t)+smoothstep(.3,.7,fract(t)))/7.,0.,1.);
  vec3 far=mix(mix(INK(1),INK(2),.5),INK(6),smoothstep(.1,.95,q));
  o=mix(o,far,smoothstep(0.,.62,q)*.94);
  float m=mistAt(rel); float mq=clamp(floor(m*4.+g*.12+.2)/4.,0.,1.);
  return mix(o,mix(INK(6),INK(8),.35),mq*.9);
}`

const NIGHT_GLSL = `
vec3 finish(vec3 c, vec3 L, vec3 S, float lit, float up, vec3 rel, vec3 w){
  float d=distance(w,uRider), eye=length(rel);
  vec3 moon=vec3(.10,.19,.34);
  vec3 o=S*(.35+.9*max(up,0.))+c*.12;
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
  o+=uZone*(glow*(line*1.1+big*2.+face*.5)+wash*.55*(.35+.65*max(up,0.))*(L.z<.0?0.:1.));
  /* The lamp on the bars. */
  vec3 to=w-uRider; float ah=clamp(dot(to,uAhead),-1.,400.), side=length(to-uAhead*ah); float cone=smoothstep(.34,.05,side/max(ah,.1))*smoothstep(1.2,5.,ah)*exp(-ah/26.);
  o+=vec3(1.,.86,.66)*cone*(c*2.6+.012);
  return o;
}`

const GOLD = `
vec3 finish(vec3 c, vec3 L, vec3 S, float lit, float up, vec3 rel, vec3 w){
  float m=mistAt(rel); vec3 v=normalize(rel);
  vec3 mc=uMist*(.62+.2*max(v.y,0.))+uGlow*pow(max(dot(v,uSun),0.),7.)*.55;
  return mix(c,mc,m*.94);
}`

export const lookGlsl = (l: LookName): string => COMMON + (l === 'print' ? PRINT : l === 'night' ? NIGHT_GLSL : GOLD)

/** What a kind of thing is printed in (print), or which of its edges can glow (night: L.x thin lines, L.y heavy lines, L.z faces). */
export type Kind = 'land' | 'road' | 'grass' | 'flower' | 'spruce' | 'aspen' | 'range' | 'thing' | 'wood' | 'people' | 'rider' | 'board'

const CONTOURS = `float step_=4.; float fy=max(fwidth(vW.y),1e-4); step_*=pow(2.,ceil(max(0.,log2(fy*5./4.)))); float e=vW.y/step_, fw=fwidth(e); float ln=1.-smoothstep(fw*.6,fw*1.7,abs(fract(e+.5)-.5)); float e5=e/5., f5=fwidth(e5); float l5=1.-smoothstep(f5*1.1,f5*2.4,abs(fract(e5+.5)-.5)); float flat_=smoothstep(.9999,.996,up); L=vec3(ln*flat_,l5*flat_,.0);`

const PRINT_INK: Record<Kind, string> = {
  land: `float lum=dot(D,vec3(.3,.6,.1)); float pt=vn(vW.xz*.021)+.45*vn(vW.xz*.067)+speck()*.05; L=mix(INK(3),INK(4),smoothstep(.70,.72,pt)); S=INK(2);
    if(lum<.125){ L=INK(2); S=INK(1);} if(D.r>.24&&D.r<.262&&D.b>.12){ L=INK(3); S=INK(1);} `,
  range: `float sn=step(.36+speck()*.05,D.r); float hz=length(vRel.xz); float lay=smoothstep(6500.,15000.,hz); lay=floor(lay*4.+.5)/4.; float low=1.-smoothstep(-100.,900.,vW.y-uRider.y+speck()*160.); low=floor(low*3.+.3)/3.;
    L=mix(mix(INK(3),INK(6),.25),INK(8),sn); S=mix(mix(INK(1),INK(7),.45),mix(INK(7),INK(2),.4),sn); vec3 air=INK(6); L=mix(L,air,max(lay*.8,low*.85)); S=mix(S,air,max(lay*.72,low*.85)); vRelK=.02; gCut=.3;`,
  grass: `float pt=vn(vW.xz*.021)+.45*vn(vW.xz*.067); float tip=smoothstep(.9,.95,gTip); L=mix(mix(INK(3),INK(4),smoothstep(.70,.72,pt)),mix(INK(2),INK(4),step(.86,gPick)),tip*step(.74,gPick)); S=mix(INK(2),INK(1),step(.93,gPick));`,
  flower: `L=gPick>.5?INK(8):INK(5); S=mix(L,INK(3),.3); if(D.g>D.r||gPick<.35) {L=INK(3);S=INK(2);}`,
  spruce: `L=INK(1); S=INK(0);`,
  aspen: `L=INK(5); S=mix(INK(5),INK(1),.55); if(D.b>.3){L=INK(8);S=INK(6);}`,
  wood: `L=INK(1); S=INK(0);`,
  road: `float ln=smoothstep(.2,.36,D.r-D.b*.35)*step(abs(vR.x),3.6); float gv=smoothstep(3.72,3.78,abs(vR.x)+speck()*.05); L=mix(INK(1),INK(2),.18); S=mix(INK(0),INK(1),.4); L=mix(L,INK(3),gv); S=mix(S,INK(2),gv); L=mix(L,INK(8),ln); S=mix(S,mix(INK(6),INK(1),.25),ln);`,
  thing: `L=D*1.25; S=mix(D*.6,INK(1),.42);`,
  rider: `float rim=smoothstep(.5,.62,1.-abs(normal.z))*step(.25,up+.35); L=mix(D*1.5,INK(8)*.4,.1); S=mix(D*.72,INK(1),.22); S=mix(S,mix(INK(5),INK(8),.45),rim*.85); L=mix(L,INK(8),rim*.4);`,
  board: `L=D*1.12; S=D*.92;`,
  people: `L=D.r>.5?INK(8):D.r>.3?INK(5):INK(1); S=D.r>.5?mix(INK(6),INK(1),.45):D.r>.3?mix(INK(5),INK(1),.5):INK(0);`,
}
const NIGHT_INK: Record<Kind, string> = {
  land: CONTOURS + `S=vec3(.0035,.0065,.015);`,
  range: CONTOURS + `L*=.8; S=vec3(.0045,.009,.02);`,
  grass: `L=vec3(0.,0.,smoothstep(.9,1.4,gTip)*.45); S=vec3(.0035,.0065,.015);`,
  flower: `L=vec3(0.,0.,D.r>.4?1.4:.1); S=vec3(.003,.006,.014);`,
  spruce: `L=vec3(0.,0.,.09+.35*gTip); S=vec3(.002,.004,.010);`,
  aspen: `L=vec3(0.,0.,.5); S=vec3(.004,.007,.016);`,
  wood: `L=vec3(0.,0.,.7); S=vec3(.004,.006,.012);`,
  road: `L=vec3(0.,0.,.12); S=D*.10*vec3(.5,.75,1.3);`,
  thing: `float rim=pow(1.-abs(normal.z),2.2); L=vec3(0.,0.,.25+rim*1.6); S=D*vec3(.10,.12,.19)+uZone*rim*.22;`,
  people: `float rim=pow(1.-abs(normal.z),2.6); L=vec3(0.,0.,.75*rim); S=vec3(.003,.005,.011)+D*.004;`,
  rider: `float rim=pow(1.-abs(normal.z),1.8); float keep=.18+dot(D,vec3(.6)); L=vec3(0.,0.,rim*.25*keep); S=D*vec3(.42,.43,.48)+(uZone*.5+vec3(.06,.1,.16))*rim*keep;`,
  board: `L=vec3(0.); S=D*.3;`,
}
export const inkOf = (l: LookName, k: Kind): string => (l === 'print' ? PRINT_INK[k] : l === 'night' ? NIGHT_INK[k] : '')

/** The sky, by look. `d` is where the pixel looks. Sets `c`. */
export const SKY: Record<LookName, string> = {
  gold: '',
  print: `
    flipAt(d);
    float a=acos(clamp(dot(d,uSun),-1.,1.)), az=sunAz(d), g=speck();
    c=skyInk(d);
    float R=.15; 
    c=mix(c,mix(c,INK(6),.5),smoothstep(.002,-.002,a-R*1.72+g*.012));
    c=mix(c,mix(INK(6),INK(5),.35),smoothstep(.002,-.002,a-R*1.3+g*.008));
    c=mix(c,INK(8),smoothstep(.0012,-.0012,a-R));
    float t=uTime*.0025;
    for(int i=0;i<3;i++){ float fi=float(i); vec2 p=vec2(az*(1.5+fi*.5)+fi*9.+t*(1.+fi),d.y*(24.-fi*4.));
      float n=vn(p)*.62+vn(p*vec2(2.6,1.7)+4.)*.27+vn(p*vec2(6.,2.)+9.)*.11;
      float band=smoothstep(.03,.09,d.y)*smoothstep(.62,.3,d.y); float th=.69-fi*.01;
      float m=smoothstep(th,th+.006,n*band+g*.008); vec3 cl=i==0?mix(INK(7),INK(6),.55):i==1?mix(INK(6),INK(8),.6):mix(INK(7),INK(6),.35);
      c=mix(c,cl,m); }`,
  night: `
    float h=max(d.y,0.); c=mix(uHorizon,uZenith,1.-exp(-h*4.2));
    vec3 ax=normalize(vec3(.55,.42,-.72)); float mw=exp(-pow(dot(d,ax)*3.6,2.)); 
    vec2 mp=vec2(atan(d.z,d.x)*3.,d.y*5.); float dust=vn(mp*1.7)*.5+vn(mp*4.1)*.3+vn(mp*9.)*.2; c+=vec3(.05,.06,.095)*mw*smoothstep(.25,.85,dust);
    for(int i=0;i<3;i++){ float s=90.+float(i)*85.; vec3 q=d*s, id=floor(q); float r=h21(id.xy+id.z*17.3+float(i)*7.); vec3 f=fract(q)-.5; 
      float on=step(.965-.03*mw,r); float b=on*smoothstep(.34,.0,length(f))*(.4+2.4*pow(fract(r*91.7),4.)); c+=b*mix(vec3(.7,.82,1.),vec3(1.,.85,.66),fract(r*37.))*(.55+.45*sin(uTime*1.5+r*400.))*smoothstep(.0,.09,d.y)*1.5; }`,
}
