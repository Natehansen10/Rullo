/*
 * What moves under the skin and in the cloth, in the vertex shader: muscles that tighten, lungs, a jersey in the wind,
 * the build he has, his jaw and his smile. The bones do the rest.
 */
attribute vec4 tint;
varying vec3 vRest;
varying vec4 vTint;
uniform float uSockTop;
/* How hard each leg pushes: thigh and calf, right and then left. */
uniform vec4 uLegs;
/* How full the lungs are, and how fast the air goes by. */
uniform vec2 uAir;
/* Muscle, and weight round the middle. */
uniform vec2 uBuild;
/* A smile, and effort. */
uniform vec2 uFeel;
/* Jaw width, cheek width, length, how far the jaw has dropped. */
uniform vec4 uFace;
/* Beard, hair on the scalp, curls, bare hands. */
uniform vec4 uGrow;

/* Muscle on the arms, back and legs, weight round the middle. Every layer over the same spot moves the same. */
vec3 build(float q, vec3 position, vec3 a) {
  float B = uBuild.x, G = uBuild.y;
  vec3 dv = vec3(0.);
  float o1 = 0., o2 = 0., o3 = 0.;
  vec3 A = a - UPPER_A, E = a - FORE_A, t = a - THIGH_A, c = a - SHIN_A;
  float dA = min(length(A - UPPER_S*clamp(dot(A, UPPER_S), 0., .3)), length(E - FORE_S*clamp(dot(E, FORE_S), 0., .27))),
      dT = length(t - THIGH_S*clamp(dot(t, THIGH_S), 0., .445));
  if (q == 1. || (q == 0. && position.y > .9 && position.z < -.12 && position.y < 1.38 && dA < dT)) {
    float s = dot(A, UPPER_S), e = dot(E, FORE_S), arm = q == 0. ? 1.
        : smoothstep(.02, .07, s)*smoothstep(.08, .11, a.x)*(1. - smoothstep(.07, .1, length(A - UPPER_S*s)));
    o1 += arm*(B*(.0074*smoothstep(.0, .09, s)*smoothstep(.3, .235, s) + .0036*smoothstep(-.02, .06, e)*smoothstep(.2, .09, e))
        + G*.004*smoothstep(.0, .1, s)*smoothstep(.3, .235, s));
    { vec3 ra = s < .3 ? A - UPPER_S*s : E - FORE_S*e; dv += o1*normalize(ra + 1e-5); }
    if (q == 1.) {
      float u = dot(position - HIPS, SPINE), n = dot(position - HIPS, SPINE_N);
      vec3 np = position - NECK;
      float col = dot(np, NECK_UP);
      o2 += (1. - arm)*(.0036 + .0045*max(B, 0.))*smoothstep(.12, .05, u);
      o2 += (1. - arm)*(1. - smoothstep(-.05, .0, col))*(B*.0092*smoothstep(.17, .34, u)
          + G*(.0065 + .03*smoothstep(.06, -.09, n)*smoothstep(.0, .12, u)*smoothstep(.42, .2, u))*smoothstep(-.06, .03, u));
      dv += o2*normalize(vec3(a.x*.6, 0., 0.) + SPINE_N*n + 1e-5);
    }
  }
  else if (position.y < 1.3 && position.z > -.5) {
    float s = dot(t, THIGH_S), h = dot(c, SHIN_S), o = dot(t, THIGH_O), u = dot(position - HIPS, SPINE), n = dot(position - HIPS, SPINE_N);
    if (q == 2.) o1 += (.0008 + .0005*abs(B))*smoothstep(.2, .3, s);
    o1 += (B*.0066 + G*.0055)*smoothstep(.02, .14, s)*smoothstep(.435, B < 0. ? .39 : .345, s)*mix(.45, 1., smoothstep(-.03, .03, o));
    o3 += (B*.004 + G*.0025)*exp(-pow((h - .13)/.075, 2.))*step(0., h);
    dv += o1*normalize(t - THIGH_S*s + 1e-5) + o3*normalize(c - SHIN_S*h + 1e-5);
    if (q == 2.) dv += normalize(vec3(a.x*.6, 0., 0.) + SPINE_N*n + 1e-5)*G*(.0065
        + .03*smoothstep(.06, -.09, n)*smoothstep(.0, .12, u))*smoothstep(-.06, .03, u)*smoothstep(.16, .02, s);
  }
  return vec3(position.x < 0. ? -dv.x : dv.x, dv.yz);
}

/* His face: its shape, the jaw, a smile. Skin, beard, straps and brows all follow. */
vec3 features(float q, vec3 position) {
  gHangs = q == 29. || (q >= 56. && q < 72.) ? 1. : 0.;
  vec3 l = toH(position), d = bold(l);
  if (q == 28.) d.z += .0180*(1. - clamp((uFace.w - .0055)*60., 0., 1.));
  if (q != 24. && q != 28.) {
    if (q == 72.) { float bu = clamp((abs(l.x) - .0118)/.0405, 0., 1.); d.y += uFeel.x*.0012 - uFeel.y*.0016*(1. - bu); }
    float ax = abs(l.x), sx = sign(l.x), below = smoothstep(.03, -.06, l.y), col = smoothstep(-.158, -.112, l.y), fr = smoothstep(.045, -.02, l.z);
    d.x += sx*ax*(uFace.x*below*col*fr + uFace.y*exp(-pow((l.y + .012)/.028, 2.))*fr);
    d.y += uFace.z*min(0., l.y - .022)*below*col*fr;
    float Q = l.y + .0607 - bow(ax), in_ = (1. - smoothstep(.0105, .0236, ax))*smoothstep(-.058, -.07, l.z),
        w = mix(smoothstep(-.022, -.075, l.y), smoothstep(.0003, -.0003, Q), in_)*smoothstep(.02, -.02, l.z)*smoothstep(-.145, -.114, l.y);
    d += uFace.w*w*vec3(0., l.z - .006, -(l.y + .012));
    d.y -= Q*smoothstep(-.058, -.07, l.z)*(1. - smoothstep(.0222, .0252, ax))*(1. - smoothstep(.0012, .0046, abs(Q)))*.95*(1.
        - clamp((uFace.w - .004)*45., 0., 1.));
    float c1 = exp(-(pow((ax - .0265)/.011, 2.) + pow((l.y + .061)/.011, 2.)))*smoothstep(-.055, -.068, l.z),
        c2 = exp(-(pow((ax - .036)/.014, 2.) + pow((l.y + .026)/.013, 2.)))*smoothstep(-.03, -.05, l.z);
    d += uFeel.x*(c1*vec3(sx*.0032, .0042, .0012) + c2*vec3(sx*.0012, .0022, -.0014));
    d += uFeel.y*c1*vec3(sx*.0016, .0004, .0);
  }
  return offH(d);
}

/* Moves one corner of a triangle. */
void move(inout vec3 transformed, vec3 position, vec3 normal) {
  float q = floor(tint.x*255. + .5);
  vRest = position;
  vTint = vec4(q, tint.yzw);
  vec3 a = vec3(abs(position.x), position.yz);
  float on = 0.;
  if (q == 0. || q == 2. || q == 3.) {
    vec2 k = position.x > 0. ? uLegs.xy : uLegs.zw;
    vec3 t = a - THIGH_A, c = a - SHIN_A;
    float s = dot(t, THIGH_S), h = dot(c, SHIN_S);
    if (position.y < 1.05 && position.z > -.5) {
      on += k.x*.0042*exp(-pow((s - .25)/.085, 2.))*smoothstep(-.02, .045, dot(t, THIGH_F));
      on += k.y*.0048*exp(-pow((h - .115)/.055, 2.))*smoothstep(.0, -.035, dot(c, SHIN_F));
    }
  }
  else if (q == 1.) {
    float u = dot(position - HIPS, SPINE), n = dot(position - HIPS, SPINE_N), arm = dot(a - UPPER_A, UPPER_S), body = 1.
        - smoothstep(.02, .07, arm)*step(.1, a.x);
    on += uAir.x*body*(.0065*smoothstep(.02, -.08, n)*smoothstep(.02, .12, u)*smoothstep(.42, .24, u)
        + .0035*smoothstep(.12, .25, u)*smoothstep(.45, .3, u));
    float loose = body*smoothstep(.03, .08, n)*smoothstep(.02, .08, u)*smoothstep(.34, .2, u)*.8 + (1. - body)*smoothstep(.1, .2, arm);
    on += uAir.y*loose*.0013*(sin(u*105. + position.x*30. + uTime*31.) + .7*sin(u*61. - position.x*52. + uTime*23. + arm*40.));
  }
  if (q < 4.) transformed += build(q, position, a);
  // A short sock tucks its upper part away under the skin color.
  if (q == 3.) { float h = dot(a - SHIN_A, SHIN_S); on -= .0018*(1. - smoothstep(uSockTop - .002, uSockTop + .001, h)); }
  // The part of the neck that the collar hides is a little thinner, so it stays inside when he ducks.
  if (q == 0. && position.y > 1.34 && abs(position.x) < .09) {
    float cl = dot(position - NECK, NECK_UP);
    float bk = .016*smoothstep(.0, -.045, dot(position - NECK, vec3(0., NECK_UP.z, -NECK_UP.y)));
    on -= .0060*smoothstep(.036 + bk, .008 + bk, cl);
  }
  if (q == 0. && position.y > 1.4 && uGrow.y > .5 && uGrow.y < .95) on -= .0042*smoothstep(-.012, -.021, hairAt(toH(position)));
  transformed += normal*on;
  if ((q == 0. && position.y > 1.4 && position.z < -.12) || q == 23. || q == 29. || (q >= 56. && q < 73.) || q == 24. || q == 28.) transformed += features(q, position);
}

/* A slimmer nose also faces another way. */
void turnNose(inout vec3 objectNormal, vec3 position) {
  if (uNose > 0. && position.y > 1.4 && position.z < -.12) {
    vec3 l = toH(position);
    float k = slimZ(l.z);
    if (k > 0.) {
      float ax = abs(l.x), side = l.x < 0. ? -1. : 1., s0 = slimX(ax, l.y), tx = k*(slimX(ax + .0004, l.y) - s0)/.0004, ty = k*(slimX(ax, l.y + .0004) - s0)/.0004,
          wide = 1./max(.35, 1. - tx);
      vec3 n = toHn(objectNormal);
      n.y += side*ty*wide*n.x;
      n.x *= wide;
      objectNormal = normalize(offH(n));
    }
  }
}
