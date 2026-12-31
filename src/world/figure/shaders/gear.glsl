/* Helmets, the cotton cap and glasses. */
void paintShell() {
  vec3 l = hl;
  c = uShell;
  float ridge = band(.0125, .0185, ax)*st(.06, l.y);
  c = mix(c, uStripe, ridge);
  float rimY = l.y - (.033 - .05*smoothstep(0., .13, l.z));
  c = mix(c, INK*1.3, (1. - st(.0105, rimY)));
  float wd = .066, U = (side > 0. ? -(l.z - .079) : (l.z - .079))/wd + .5;
  float w = word(vec2(U, (l.y - .042)/(wd*.323) + .5), wd)*st(.045, ax)*st(.02, l.z);
  c = mix(c, lum(uShell) > .3 ? INK : uStripe, w);
  /* Inside a vent it is dark foam, not painted shell. */
  float dp = -shellAt(l, t2), foam = smoothstep(.0029 - gPixel*.7, .0033 + gPixel*.7, dp);
  c = mix(c, INK*1.7*(.85 + .3*nz(p.xy*900. + p.z*700.)), foam);
  gRough = mix(.36, .9, foam);
  gCoat = .55*(1. - foam);
}

void paintLiner() { c = INK*.8; gRough = .95; }
void paintStrap() { c = INK*1.6; gRough = .8; }
void paintCloth() {
  vec3 l = hl;
  c = uJersey;
  float mid = 1. - st(.0205, ax);
  c = mix(c, uTrim, mid);
  c = mix(c, uStripe, (1. - st(.0072, ax)));
  if (t1 < .5) {
    float rim = l.y - (.0462 - .0385*smoothstep(-.06, .1, l.z));
    c *= 1. - .4*lineAt(.0145, .0006, rim);
    float sm = lineAt(.0245, .0004, ax);
    c *= 1. - .35*sm*step(.3, fract((l.z + l.y)*260.));
    gBump -= near(.005)*(.0006*exp(-pow((ax - .0225)/.0011, 2.)) + .0006*exp(-pow((rim - .0145)/.0012, 2.)));
    float wd = .05, U = (side > 0. ? -(l.z - .012) : (l.z - .012))/wd + .5;
    float w = word(vec2(U, (l.y - .062)/(wd*.323) + .5), wd)*st(.05, ax);
    c = mix(c, uTrim, w);
  }
  else {
    float e = length(vec2(ax/.0665, (l.z + .078)/.0605));
    c *= 1. - .35*(lineAt(.9, .012, e) + lineAt(.78, .012, e))*step(.3, fract(atan(l.x, -(l.z + .074))*28.));
  }
  vec2 w2 = vec2(p.x + p.y, p.z - p.y)*1500.;
  gBump += near(.004)*sin(w2.x)*sin(w2.y)*.00005;
  gRough = .86;
  gSheen = .22;
}

void paintLens() {
  c = uLens*.1;
  gRough = .06;
  gCoat = 1.;
  float ly = p.y - HEAD.y;
  gMirror = mix(uLens, vec3(1., .93, .86), .35 + .3*smoothstep(-.02, .03, ly))*.75;
}
