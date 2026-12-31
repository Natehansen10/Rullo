/*
 * What every paint below uses: the outfit, the point being painted, and small brushes.
 * vRest: where the point sits on the body at rest. vTint: its part (PART in rig.ts), how open it lies to the sky, and
 * two numbers that mean something else on every part.
 */
varying vec3 vRest;
varying vec4 vTint;
uniform vec3 uJersey, uTrim, uStripe, uShell, uBike, uAccent, uSkin, uHair, uIris, uLens, uSock, uShoe, uGlove;
/* The jersey's cut, tan tires, how blurred the wheels are, how far the chain has run, where the sock ends. */
uniform float uStyle, uTan, uSpin, uChain, uSockTop;
/* The name, and 256 by 256 random grays. */
uniform sampler2D uMark, uNoise;
/* Where the eyes point, and how far the lids are down. Which side of the eye catches the light. */
uniform vec3 uEyes;
uniform float uCatch;
/* See move.glsl. */
uniform vec4 uGrow, uFace;
uniform vec2 uFeel;
/* Where the hair grows away from. Something on the head, long hair, hair that falls over its own front line. */
uniform vec3 uPole;
uniform float uCap, uLong, uFall;
/*
 * CLOSE: this shader is for somebody who looks from close by (studio.ts). In a ride a pixel is as wide as a lip is high,
 * and all that is smaller would only keep the graphics card busy before the first picture. So a ride's shaders go without.
 */
#ifdef CLOSE
/* 1 while someone looks at his face: the light on him is then a portrait light. uSide: from the side less of him faces it, so there is a little more. */
uniform float uSoft, uSide;
#else
const float uSoft = 0., uSide = 0.;
#endif
/* The way to the light that shapes him: the sun or the moon, or the portrait light. */
uniform vec3 uKey;
const vec3 INK = vec3(.016, .017, .019);

/* ---------- the point ---------- */
/* Its part, and where it is: on the body at rest (p), the same with left and right folded together (a), in the head's own axes (hl). */
int q;
vec3 p, a, hl;
/* How far from the middle, and on which side: 1 his right, -1 his left. */
float ax, side;
/* How open it lies to the sky, and its two numbers. */
float ao, t1, t2;
/* One pixel, in meters on the body, and in t1. How squarely the surface faces you. Worked out once, before any branch: a derivative inside one makes the card run them all. */
float gPixel = .001, gAcross, gSquare;

/* ---------- what a paint sets ---------- */
/* Its color, how solid it is, how high it stands off the surface (meters), how rough, how much metal, clear coat, cloth and soft hair it has, and a mirror's color. */
vec3 c;
float gSolid = 1., gBump = 0., gRough = .6, gMetal = 0., gCoat = 0., gSheen = 0., gFuzz = 0., gAO = 1.;
vec3 gMirror = vec3(0.);
/* The light it gives itself. */
vec3 gGlow = vec3(0.);
/* Hair: how much it shines like hair, whether it is a beard, how far along a strand this is, how far this lock's shine has slid, which way it runs. */
float gHair = 0., gBeard = 0., gAlong = 0., gSlip = 0.;
vec3 gStrand = vec3(0.);
/* Skin: under a brow or other hair, a dark opening, the groove under the nose, the mouth shut, thin and warm. */
float gHid = 0., gBrow = 0., gDark = 0., gGroove = 0., gShut = 0., gWarm = 0.;
/* The face, for the light: 0 to 1 each. The eye's socket and its inner end, the deep corner by the nose, all below the brows, down the face, the forehead. */
float gSocket = 0., gInner = 0., gPit = 0., gBelow = 0., gLower = 0., gForehead = 0.;
/* The bridge of the nose, beside it, its wings, under it, from there to the lips. */
float gBridge = 0., gAside = 0., gWings = 0., gUnderNose = 0., gMuzzle = 0.;
/* The upper lip, under the lower one, the chin, the side of the jaw, its edge, the throat, the ear. */
float gUpperLip = 0., gUnderLip = 0., gChin = 0., gJawSide = 0., gJawEdge = 0., gThroat = 0., gEar = 0.;
/* What turns a little toward the light. A beard's opening round the mouth. How far above the collar. */
float gLift = 0., gOpen = 0., gCollar = 1.;

/* ---------- brushes ---------- */
/* Soft random spots, 0 to 1. Read from a small picture: worked out from numbers it was most of what a graphics card had to get ready before the first ride. */
float nz(vec2 p) { vec2 i = floor(p), f = p - i; f = f*f*(3. - 2.*f); return textureLod(uNoise, (i + f + .5)/256., 0.).r; }
/* Soft over one pixel, whatever the distance. */
float st(float e, float x) { float w = gPixel*.8 + 1e-5; return smoothstep(e - w, e + w, x); }
float band(float a, float b, float x) { return st(a, x)*(1. - st(b, x)); }
float lineAt(float at, float w, float x) { float p = gPixel*.8 + 1e-5; return (1. - smoothstep(w, w + p, abs(x - at)))*min(1., w/p*1.6); }
/* The name. wide: how wide it is, meters. */
float word(vec2 uv, float wide) {
  vec2 g = step(vec2(0.), uv)*step(uv, vec2(1.));
  return textureLod(uMark, uv, max(0., log2(1024.*gPixel/wide) - .35)).a*g.x*g.y;
}
/* 1 where something this size can be seen, 0 where it is smaller than a pixel. FINE: spots that only show from close by. */
#ifdef CLOSE
float near(float size) { return 1. - smoothstep(.25, .6, gPixel*1.3/size); }
#define FINE(p) nz(p)
#else
float near(float size) { return size < .005 ? 0. : 1. - smoothstep(.25, .6, gPixel*1.3/size); }
#define FINE(p) .5
#endif
float lum(vec3 c) { return dot(c, vec3(.3, .6, .1)); }
float dab(vec2 e, vec2 c, vec2 r) { vec2 q = (e - c)/r; return exp(-dot(q, q)); }
/* How deep the skin is: 0 fair, 1 the deepest. */
float deep() { return 1. - smoothstep(.03, .30, lum(uSkin)); }

/* ---------- hair ---------- */
/* Along it: x across the strands, y down them. */
vec2 combed(vec3 l) {
  vec3 h = l - vec3(0., .03, .012), w = uPole;
  vec3 e1 = normalize(vec3(0., 1., .001) - w*(w.y + w.z*.001)), e2 = cross(w, e1);
  float g = atan(dot(h, e2), dot(h, e1)), al = acos(clamp(dot(h, w)/length(h), -1., 1.));
  return vec2(g*sin(clamp(al, .12, 1.5708)), al);
}
/* The nape, where short hair fades out. */
float napeAt(vec3 h) {
  return smoothstep(-.004, -.026, h.y)*smoothstep(.004, .024, h.z)*(1. - smoothstep(-.002, .003, h.z - .098 - .63*max(0., -h.y - .01)))*(1.
      - step(.5, uLong));
}
/* Strokes of a beard: round the jaw, then down it. */
vec3 whisk(vec3 l) {
  float b = atan(abs(l.x), -(l.z + .012))*.078;
  b -= .42*l.y*smoothstep(.012, .045, b);
  float s = sign(l.x)*7.;
  return vec3(nz(vec2(b*1450. + s, l.y*165.)), nz(vec2(b*3300. + s, l.y*330.)), b);
}
/* Curls lying under the curls: small coils side by side. How near a coil's crest this is, 0 to 1. */
float coils(vec3 p) {
  vec3 g = p - .5, i = floor(g), f = g - i;
  float m = 9., t = 0.;
  for (int a = 0; a < 8; a++) {
    vec3 o = vec3(float(a & 1), float((a >> 1) & 1), float(a >> 2)), c = i + o;
    vec3 h = fract(sin(vec3(dot(c, vec3(127.1, 311.7, 74.7)), dot(c, vec3(269.5, 183.3, 246.1)), dot(c, vec3(113.5, 271.9, 124.6))))*43758.5453);
    float d = length(o + .25 + .5*h - .5 - f);
    if (d < m) { m = d; t = h.x; }
  }
  return (.5 + .5*cos(m*8.5 - 1.2 - t*1.6))*smoothstep(1., .4, m);
}
/* Where a beard grows: minus is inside. The same lines the pieces were cut along. The bare ring round the lips: */
float ringAt(vec3 l) {
  vec2 a = vec2(l.x, l.y + .0612), r = vec2(RING.x, RING.y);
  float k = max(.05, length(a/r));
  return k*(k - 1.)/length(a/(r*r));
}
/* The moustache and the strip beside each corner of the mouth, then the same with bare skin between them and the lips. */
float lipAt(vec3 l) { vec2 p = vec2(abs(l.x), l.y); return min(beardLip(p), beardCorners(p)); }
float mouthAt(vec3 l) { return min(lipAt(l), .0004 - ringAt(l)); }
/* A moustache or a goatee on its own. */
float patchAt(vec3 l) {
  vec2 p = vec2(abs(l.x), l.y);
  float d = beardLip(p);
  if (uGrow.x < .4) return max(d, p.x - .0245);
  return min(min(d, beardCorners(p)), max(beardChin(p), .0006 - ringAt(l)));
}
/* A whole beard on the skin, and the hair itself: a long one hangs further down than the skin it grows from. */
float beardAt(vec3 l, float more) {
  float ax = abs(l.x), t = clamp((-l.z - .004)/.072, 0., 1.);
  return max(max(l.y - mix(-.012, -.043, pow(t, .8)) - .017*smoothstep(.3, 0., t), -.119 + .052*smoothstep(-.045, .012, l.z)
      - more*(1. - smoothstep(-.052, -.028, l.z)) - l.y), l.z - .004);
}
float beardAt(vec3 l) { return beardAt(l, 0.); }
float beardOut(vec3 l) { return beardAt(l, uGrow.x > 1.55 ? .036 : 0.); }

/* ---------- the ear, in its own plane ---------- */
/* How deep a point lies in its folds, 0 to 1: under the rolled edge, in the fold across it, in the hollow and in the notch. */
float foldAt(vec2 e) {
  float gr = .80*exp(-pow(earGroove(e)/.00130, 2.))*smoothstep(-.0160, -.0100, e.y)*(1.
      - (1. - smoothstep(-.006, -.002, e.x))*(1. - smoothstep(.0085, .0135, e.y))),
      fo = .86*exp(-pow(earFold(e)/.00185, 2.))*smoothstep(-.0092, -.0055, e.x)*smoothstep(.0122, .0085, e.x);
  float ho = .94*exp(-pow(earHollow(e)/.00310, 2.4))*smoothstep(.0112, .0072, e.x), no = .84*exp(-pow(earNotch(e)/.00170, 2.));
  return max(max(gr, fo), max(ho, no));
}
/* Where it catches light inside: the ridge behind the hollow (x) and the strip under the fold (y). */
vec2 earLit(vec2 e) { return vec2(exp(-pow(earRidge(e)/.0024, 2.)), exp(-pow(seg2(e, vec2(-.0055, .0044), vec2(.0045, .0044), 0., 0.)/.0019, 2.))); }

/* ---------- in more than one shader ---------- */
void paintMetal() { c = vec3(.42, .43, .45); gRough = .4; gMetal = .6; }
void paintBlack() { c = INK*1.4; gRough = .62; gBump += near(.004)*sin(p.y*2300.)*sin(p.z*2300.)*.00005; }
