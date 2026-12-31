/*
 * The head's own shape: where hair grows, how a helmet curves, and the face he has. The corners of the triangles ask
 * here (move.glsl) and so does the paint, so an edge is always in the same place for both. Meters, in the head's own
 * axes from its middle: x to his right, y up, -z out of his face. The lines are the ones the shapes were cut along
 * (scripts/sculpt/head.mjs, hair.mjs).
 */
/* The smaller of two, and the larger, rounded off where they meet. */
float sm2(float a, float b, float k) { float h = max(k - abs(a - b), 0.)/k; return min(a, b) - h*h*k*.25; }
float smx(float a, float b, float k) { return -sm2(-a, -b, k); }
/* How far to a line between two points, with its own width at each end. */
float seg2(vec2 p, vec2 a, vec2 b, float ra, float rb) {
  vec2 v = b - a;
  float t = clamp(dot(p - a, v)/dot(v, v), 0., 1.);
  return length(p - a - v*t) - mix(ra, rb, t);
}
/* Into the head's own axes. */
vec3 toH(vec3 p) { float y = p.y - HEAD.y, z = p.z - HEAD.z; return vec3(p.x, y*TILT.x + z*TILT.y, -y*TILT.y + z*TILT.x); }
/* A direction into them, and back out. */
vec3 toHn(vec3 d) { return vec3(d.x, d.y*TILT.x + d.z*TILT.y, -d.y*TILT.y + d.z*TILT.x); }
vec3 offH(vec3 d) { return vec3(d.x, d.y*TILT.x - d.z*TILT.y, d.y*TILT.y + d.z*TILT.x); }

/* ---------- where hair grows: minus is outside it, plus inside ---------- */
/* Curls: how far forward they come, and how far down. */
float curlZ(float y) { return -.0385 - .0185*smoothstep(.062, .082, y) + .008*(1. - smoothstep(.030, .056, y)); }
float curlY(float z) { return .0437 - .305*clamp(z, -.036, .090) - .017*smoothstep(.045, .085, z); }
float hairUpC(vec3 l) { float ax = abs(l.x), y = l.y; return sm2(.0706 + .0036*exp(-pow((ax - .046)/.014, 2.)) - y, curlZ(y) - l.z, .010); }
/* The line round the whole head. */
float hairLn(vec3 l) {
  float ax = abs(l.x), y = l.y;
  float ov = .0706 + .0036*exp(-pow((ax - .046)/.014, 2.)) - y, tm = -.0250 - .0090*smoothstep(-.002, .022, y) - .0220*smoothstep(.018, .047, y)
      + .008*smoothstep(.060, .088, y) - l.z;
  float bh = smoothstep(-.010, .004, l.z), lo = mix(-.0092 + .75*abs(l.z + .0205), -.0395 + .7*max(0., .045 - l.z), bh);
  float ln = -sm2(-sm2(ov, tm, .017), y - lo, mix(.006, .02, bh));
  return ln;
}
/* The same, with room left round the ear. */
float hairAt(vec3 l) {
  float ax = abs(l.x), y = l.y, ln = hairLn(l);
  if (ax < .03) return ln;
  vec3 v = vec3(ax, y, l.z) - EAR_AT;
  float p = dot(v, EAR_P), q = dot(v, EAR_Q);
  return -sm2(-ln, -sm2(sm2(p + .0268 - .25*q, .0335 - q, .020), .0146*(1. + EAR_T*clamp(q/.031, -1., 1.)) - p, .012), .004);
}

/* ---------- helmets ---------- */
float ellD(vec3 q, vec3 r) { vec3 k = q/r; float l = length(k); return l*(l - 1.)/length(k/r); }
/* The outer surface of each helmet (aero: 0 or 1). What lies under it is inside a vent. */
float shellAt(vec3 l, float aero) {
  return aero < .5 ? sm2(ellD(l - vec3(0., .045, .009), vec3(.0945, .0995, .1305)), ellD(l - vec3(0., .055, .075), vec3(.0755, .0725, .0860)), .06)
      : sm2(ellD(l - vec3(0., .045, .011), vec3(.0925, .0955, .1320)), ellD(l - vec3(0., .047, .085), vec3(.0715, .0645, .0900)), .07);
}

/* ---------- his face ---------- */
/* How far the line between the lips bows down on the way out from the middle. */
float bow(float ax) { float t = ax/.0235; return .0016*(t < 1. ? pow(t, 2.5) : 1. + 2.5*(t - 1.)); }
/* A slimmer nose: 0 as sculpted, 1 a narrow bridge that keeps one width down to the tip, and wings that stay close. */
uniform float uNose;
float slimX(float ax, float y) {
  float a0 = mix(.0079, .0104, smoothstep(.004, -.022, y)), t = ax/a0, ww = smoothstep(-.0085, -.0215, y)*smoothstep(-.0450, -.0360, y),
      T0 = .0015*smoothstep(.0150, .0060, y) + .0013*exp(-pow((y + .0160)/.0090, 2.)), s = t/pow(1. + t*t*t*t, .25);
  return T0*s*mix(1. - smoothstep(a0, a0 + .0095, ax), 1. - smoothstep(.0232, .0330, ax), ww)*smoothstep(-.0480, -.0400, y)
      + ww*(.0036 - T0)*smoothstep(.0095, .0230, ax)*(1. - smoothstep(.0232, .0330, ax));
}
float slimZ(float z) { return uNose*smoothstep(-.064, -.076, z); }
/* 1 for what hangs from the jaw: a beard moves with all of the chin. */
float gHangs = 0.;
/* The step from the sculpted head to his: bigger eyes, fuller cheeks, a broad mouth, a shorter chin. */
vec3 bold(vec3 l) {
  float ax = abs(l.x), sx = l.x < 0. ? -1. : 1.;
  vec3 d = vec3(0.);
  vec3 e = vec3(ax - .0315, l.y - .0085, l.z + .0702);
  float we = 1. - smoothstep(.0155, .034, length(e*vec3(1., 1.12, .8)));
  d += we*e*vec3(.060, .20, .06);
  d.x -= we*.0007*smoothstep(.002, .016, e.x);
  d.y -= we*(.0010 + .0017*smoothstep(-.003, -.015, e.x));
  float wm = 1. - smoothstep(.35, 1., length(vec2(ax/.047, (l.y + .0607)/.0245)));
  wm *= smoothstep(-.045, -.062, l.z);
  d += wm*vec3(ax*.118, (l.y + .0607)*.08 + .0027, 0.);
  d.z -= .0012*exp(-pow((l.y + .0560)/.0085, 2.))*(1. - smoothstep(.006, .022, ax));
  d.z -= wm*.0004*exp(-pow((l.y + .066)/.006, 2.))*exp(-pow(ax/.02, 2.));
  d.z -= .0007*exp(-pow((ax - .0400)/.0135, 2.) - pow((l.y + .0100)/.0145, 2.))*smoothstep(-.02, -.05, l.z);
  float fr = smoothstep(.03, -.03, l.z), jw = exp(-pow((l.y + .084)/.024, 2.));
  d.x += .0002*jw*fr*smoothstep(.008, .036, ax);
  d.z -= .0006*exp(-pow((l.y + .101)/.010, 2.))*smoothstep(-.05, -.075, l.z);
  /* Wide at the cheekbone, then full on its way down: no hollow under the eye. */
  float cb = exp(-pow((l.y + .004)/.020, 2.))*smoothstep(.034, .054, ax)*fr;
  d.x += .0026*cb;
  { float cf = exp(-pow((l.y + .031)/.024, 2.))*smoothstep(.022, .050, ax)*smoothstep(.012, -.034, l.z); d.x += .0044*cf; d.z -= .0018*cf; }
  /* Brows that sit close over the eyes. */
  { float bm = smoothstep(.0095, .0265, l.y)*(1. - smoothstep(.036, .058, l.y))*smoothstep(-.02, -.055, l.z); d.y += bm*(.16*(l.y - .0295) - .0016); }
  d.z += .0002*exp(-pow((l.y - .0272)/.006, 2.))*smoothstep(-.06, -.08, l.z)*smoothstep(.046, .03, ax)*smoothstep(.002, .016, ax);
  { float jo = exp(-pow((l.y + .058)/.0165, 2.))*exp(-pow((ax - .0415)/.0125, 2.))*smoothstep(-.02, -.045, l.z); d.x -= .0026*jo; d.z += .0022*jo; }
  /* Across the mouth the front of the face is a broad plane, so the lips sit in it and do not wrap around it. */
  {
    float fp = exp(-pow((l.y + .060)/.0235, 2.))*smoothstep(.009, .030, ax)*(1. - smoothstep(.040, .060, ax))*smoothstep(-.030, -.052, l.z);
    d.z -= .0006*fp;
    d.x += .0010*fp;
    d.x += .0030*exp(-pow((l.y + .052)/.0200, 2.))*smoothstep(.030, .046, ax)*smoothstep(.000, -.030, l.z);
  }
  d.x -= ax*.22*smoothstep(-.074, -.102, l.y)*smoothstep(-.018, -.052, l.z)*max(gHangs, smoothstep(-.158, -.121, l.y));
  /* Nose to chin about as long as brow to nose. */
  {
    float up_ = smoothstep(-.0665, -.112, l.y)*max(gHangs, smoothstep(-.158, -.121, l.y))*smoothstep(.030, -.030, l.z);
    d.y += .0068*up_;
    d.x -= .0016*up_*smoothstep(.01, .03, ax);
  }
  if (uNose > 0.) d.x -= slimZ(l.z)*slimX(ax, l.y);
  return vec3(d.x*sx, d.yz);
}
