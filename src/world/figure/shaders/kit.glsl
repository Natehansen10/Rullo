/*
 * What he wears, drawn from where a point sits on the body at rest. So every edge stays sharp up close, and a new jersey
 * is a few numbers. Lengths are meters along the limb or the spine.
 */
/* Eyes from the road, for as long as the face is still on its way (see World.warm). */
void paintEye() { c = vec3(.07, .055, .05); gRough = .5; }
void paintJersey() {
  float u = dot(p - HIPS, SPINE), n = dot(p - HIPS, SPINE_N), s = dot(a - UPPER_A, UPPER_S);
  float off = length(a - UPPER_A - UPPER_S*s);
  float arm = st(.022 + max(0., .1 - ax)*3., s)*step(.1, ax)*(1. - st(.082, off)), rear = st(-.012, n);
  vec3 J = uJersey, D = uJersey*.62;
  c = J;
  // Three cuts: the band, a split at the chest, and thin hoops.
  float bandM = 0., pin = 0.;
  if (uStyle < .5) { bandM = band(.302, .374, u); pin = band(.286, .293, u) + band(.383, .390, u); }
  else if (uStyle < 1.5) { float cut = u + n*.12; bandM = st(.335, cut); pin = band(.312, .324, cut); }
  else { float h = fract(u*18.) - .5; bandM = (1. - st(.14/18., abs(h)/18.))*band(.1, .44, u); }
  float side_ = (1. - st(.036, abs(n + .012)))*st(.088, ax)*(1. - arm)*(1. - st(uStyle < .5 ? .286 : .27, u))*(uStyle < 1.5 ? 1. : 0.);
  float torso = 1. - arm;
  c = mix(c, uTrim, bandM*torso);
  pin *= 1. - (1. - rear)*smoothstep(.1, .118, ax)*step(.37, u);
  c = mix(c, uStripe, pin*torso);
  c = mix(c, mix(D, INK, .35), (uStyle < .5 ? side_*(1. - bandM) : 0.)*.85);
  // Sleeve: one wide cuff, with its own thin line.
  float cuff = st(SLEEVE - .052, s), cl = band(SLEEVE - .066, SLEEVE - .0595, s);
  vec3 sl = uStyle > .5 && uStyle < 1.5 ? uTrim : J;
  sl = mix(sl, uStyle > .5 && uStyle < 1.5 ? J : uTrim, cuff);
  sl = mix(sl, uStripe, cl);
  c = mix(c, sl, arm);
  // The name across the back, on the band. In the split cut it sits on the shoulders.
  float wu = uStyle < .5 ? .338 : .405;
  float wd = uStyle < .5 ? .158 : .17;
  if (uStyle < 1.5) { float w = word(vec2(p.x/wd + .5, (u - wu)/(wd*.323) + .5), wd)*rear*torso; c = mix(c, J, w); }
  // Seams, pockets, zip.
  float seam = lineAt(.022, .0009, s - max(0., .1 - ax)*3.)*step(.1, ax)*step(off, .082)*smoothstep(-.002, .022, n);
  float pk = rear*torso*step(ax, .13);
  seam += pk*(lineAt(.1905, .0011, u) + (lineAt(.0465, .0008, ax) + lineAt(.127, .0008, ax)*step(u, .19))*step(u, .19)*step(.04, u));
  seam += lineAt(.036, .0009, u)*torso;
  seam += lineAt(SLEEVE - .004, .0006, s)*arm;
  /* The zip. */
  float zip = (1. - rear)*(1. - st(.0032, ax))*torso;
  gBump += zip*near(.003)*(.0005*step(.5, fract(u*420.)));
  /* The collar. */
  vec3 na = normalize(HEAD - NECK), np = p - NECK - COLLAR_BACK*vec3(0., -na.z, na.y);
  float col = dot(np, na);
  vec3 no_ = np - na*col;
  float nr = length(vec3(no_.x/COLLAR_W, no_.yz))*COLLAR_K;
  float ca = col - mix(-.05, .012, smoothstep(.0630, .0690, nr)), cb = .0815 - nr, cm = max(.016 - abs(ca - cb), 0.)/.016;
  c = mix(c, uStyle < 1.5 ? uTrim : D, st(0., min(ca, cb) - cm*cm*.004)*(1. - st(.06, col)));
  c = mix(c, INK + .012, zip);
  c *= 1. - .45*clamp(seam, 0., 1.);
  gBump -= .0006*clamp(seam, 0., 1.)*near(.0042);
  // A small bright tab on the middle pocket.
  float tab = pk*(1. - st(.017, ax))*band(.052, .058, u);
  c = mix(c, vec3(.75, .78, .8), tab);
  /* The weave, and small holes at the sides. */
  float k = near(.0045);
  vec2 w = vec2(p.x, u)*1500.;
  gBump += k*(sin(w.x)*sin(w.y + sin(w.x*.5)))*.00004;
  float holes = side_*(1. - smoothstep(.25, .4, length(fract(vec2(u, n)*260.) - .5)));
  c *= 1. - .4*holes*near(.008);
  gRough = .74;
  gSheen = .34;
  gFuzz = .1;
}

/* Bib shorts, with a side panel and a band at the hem. */
void paintShorts() {
  float s = dot(a - THIGH_A, THIGH_S), fr = dot(a - THIGH_A, THIGH_F), o = dot(a - THIGH_A, THIGH_O);
  c = INK*1.05;
  float panel = st(.02, o)*(1. - st(.034, abs(fr - .008)))*st(.0, s);
  c = mix(c, INK*1.9, panel);
  float g = st(HEM - .043, s);
  c = mix(c, uJersey, g);
  c = mix(c, uTrim, band(HEM - .051, HEM - .0445, s));
  float wl = .135, U = side > 0. ? (s - .115)/wl : 1. - (s - .115)/wl;
  float w = word(vec2(U, (fr - .012)/(wl*.323) + .5), wl)*st(.03, o);
  c = mix(c, uTrim, w);
  float seam = lineAt(.03, .0009, fr*sign(o))*st(.03, abs(o)) + lineAt(-.036, .0009, fr)*st(.0, s) + lineAt(HEM - .003, .0006, s);
  float rearS = step(.17, p.z)*step(p.y, 1.13);
  seam += rearS*lineAt(0., .0012, p.x) + rearS*lineAt(.06 + .25*max(0., 1.06 - p.y), .0008, ax);
  c *= 1. - .35*clamp(seam, 0., 1.);
  gBump -= .0005*clamp(seam, 0., 1.)*near(.0042);
  vec2 w2 = vec2(s, o + fr)*1700.;
  gBump += near(.004)*sin(w2.x)*sin(w2.y)*.00005;
  gRough = .78;
  gSheen = .1;
}

void paintSock() {
  float s = dot(a - SHIN_A, SHIN_S), g = atan(dot(a - SHIN_A, SHIN_F), dot(a - SHIN_A, SHIN_O));
  c = uSock;
  float from_ = s - uSockTop;
  vec3 b1 = abs(lum(uSock) - lum(uJersey)) < .02 ? uTrim : uJersey;
  c = mix(c, b1, band(.034, .046, from_));
  c = mix(c, uStripe, band(.051, .056, from_));
  c *= 1. - .25*lineAt(.0245, .0007, from_);
  float rib = sin(g*46.);
  gBump += near(.006)*rib*.00022;
  c *= 1. - .06*rib*near(.006);
  gRough = .85;
  gSheen = .3;
}

void paintShoe() {
  vec3 l = a - ANKLE;
  float ty = l.y*TOE.x - l.z*TOE.y, tz = l.y*TOE.y + l.z*TOE.x;
  c = uShoe;
  float dark = 1. - step(.12, lum(uShoe));
  c = mix(c, uJersey, st(.034, tz + ty*.35));
  c = mix(c, uStripe, band(.027, .031, tz + ty*.35));
  float toe = band(-.15, -.055, tz)*st(-.076, ty)*(1. - st(-.052, ty));
  c *= 1. - .55*toe*near(.007)*(1. - smoothstep(.2, .36, length(fract(vec2(tz, ty)*160.) - .5)));
  float wd = .062, U = side > 0. ? (-.052 - tz)/wd + .5 : (tz + .052)/wd + .5;
  float w = word(vec2(U, (ty + .071 + (tz + .05)*.05)/(wd*.323) + .5), wd)*step(.012, l.x);
  c = mix(c, mix(INK + .02, vec3(.8), dark), w);
  gRough = .32;
  gCoat = .25;
}

void paintSole() { c = INK*1.2; gRough = .3; gCoat = .3; }
void paintGlove() {
  c = uGlove;
  float s = dot(a - WRIST, normalize(WRIST - ELBOW));
  c = mix(c, uJersey, band(-.034, -.012, s));
  c = mix(c, uTrim, band(-.0095, -.006, s));
  gBump += near(.004)*sin(p.x*2100.)*sin(p.z*2100.)*.00006;
  gRough = .72;
  gSheen = .25;
  /* Every finger ends in a folded hem, with its stitches. */
  float hem = smoothstep(.44, .47, t1), st_ = exp(-pow((t1 - .44)/.022, 2.))*near(.0014);
  c = mix(c, c*.86, hem);
  c *= 1. - .42*st_*(.55 + .45*sin((p.x - p.z)*3200.));
  gBump -= st_*.00016;
}
