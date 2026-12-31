/*
 * By day. o: the light so far. base: the surface's own color. direct, ambient: what the sun and the sky gave it.
 * sun: the sun's color.
 */
/* What each surface gives back of the sky, and the light at its edges. N: which way it faces. v: the way you look. nv: how squarely. */
void reflections(inout vec3 o, vec3 base, vec3 N, vec3 v, float nv) {
  float fr = pow(1. - nv, 5.);
  vec3 R = reflect(v, N);
  vec3 sky = skyBase(vec3(R.x, max(R.y, 0.), R.z));
  vec3 low = mix(vec3(.035, .033, .034), vec3(.2, .15, .09)*uGlow*.35, .5);
  vec3 env = mix(low, sky, smoothstep(-.12, .16, R.y));
  /* What each surface gives back of the sky: metal all of it, paint and lens a clear coat, cloth almost none. */
  vec3 F0 = mix(vec3(.04), base, gMetal);
  float gloss = (1. - gRough)*(1. - gRough);
  o += env*(F0 + (1. - F0)*fr)*gloss*gAO*(gMetal > .5 ? 1.1 : .7);
  o += env*(.05 + .95*fr)*gCoat*gAO*.75;
  o += env*gMirror*(1. - fr*.4) + gMirror*gShade*uGlow*pow(max(dot(R, uKey), 0.), 60.)*2.;
  /* Cloth catches light at its edges. */
  vec3 warm = uGlow*.34*smoothstep(-.1, .8, dot(v, uSun)) + skyBase(vec3(0., 1., 0.))*.35;
  float rim = pow(1. - nv, 2.6)*(.35 + .65*max(N.y + .3, 0.));
  float hs_ = uSoft*step(.01, gHair);
  o += mix(warm, vec3(lum(warm))*vec3(1.08, 1., .88), hs_)*(1. - .70*hs_)*rim*(.55 + gSheen)*gAO*(1. - gCoat*.5);
  o += base*warm*pow(1. - nv, 1.6)*gSheen*1.2*gAO;
  /* Light goes a little way into skin. */
  float ls = dot(N, uKey);
  o += gFuzz*base*vec3(1., .34, .2)*uGlow*mix(.42, .42*.18, uSoft)*smoothstep(-.45, .1, ls)*(1.
      - smoothstep(.05, .6, ls))*gAO*mix(1., gShade, smoothstep(0., .3, ls));
}
/* Hair: a bright band that slides as the head turns, and a second one in the hair's own color. */
void strands(inout vec3 o, vec3 N, vec3 v) {
  /* Which way the hair runs, kept in the surface so the light on a broad sheet does not break up along its triangles. */
  vec3 Tw = (vec4(gStrand, 0.)*viewMatrix).xyz;
  Tw = normalize(Tw - N*dot(Tw, N)*(1. - gBeard) + 1e-5);
  float dh_ = (1. - gBeard)*(1. - smoothstep(.012, .05, lum(uHair)));
  vec3 T = normalize(Tw + N*(gBump*900. - .12 + gSlip)), Hv = normalize(uKey - v);
  float a1 = dot(T, Hv), a2 = dot(normalize(T + N*.16), Hv),
      lit = smoothstep(-.25, .45, dot(N, uKey))*mix(1., gShade, .8*smoothstep(0., .3, dot(N, uKey)));
  vec3 shine = mix(vec3(lum(uGlow)), uGlow, (smoothstep(.0, .06, lum(uHair))*.8 + .2)*(1. - uSoft))*mix(1., .3, uSoft);
  o += shine*gHair*lit*gAO*(pow(max(0., 1. - a1*a1), mix(mix(70., 30., dh_), 9., gBeard))*mix(uHair, vec3(1.), .3 - .22*gBeard
      + .06*dh_)*mix(.2, .10, gBeard) + pow(max(0., 1. - a2*a2), 18.)*uHair*.55);
  o += mix(skyBase(vec3(0., 1., 0.)), vec3(lum(skyBase(vec3(0., 1., 0.)))), uSoft)*(1.
      - .6*uSoft)*gHair*gAO*uHair*.5*pow(max(0., 1. - dot(T, v)*dot(T, v)), 8.)*max(0., N.y + .2);
}
/* Skin in the sun and in its shade. */
void flesh(inout vec3 o, vec3 N, float nv, vec3 direct, vec3 ambient) {
  float sl = clamp(lum(direct)/max(lum(o), 1e-4), 0., 1.), hd = smoothstep(1.36, 1.42, vRest.y);
  o *= mix(vec3(1.), mix(vec3(.66, .58, .55), vec3(1.05), smoothstep(-.85, .45, N.y + .25*nv)), mix(.45, 1., hd)*(.4 + .6*sl));
  o += ambient*mix(vec3(.62, .47, .38), vec3(.52, .47, .43), uSoft)*(1. - .75*sl)*(1. - gHid)*mix(1., .5, uSoft);
  o = mix(vec3(lum(o)), o, mix(.98, .86, sl));
  {
    float sh = (1. - smoothstep(.0, .75, sl))*uSoft*(1. - .85*max(gWarm, gBrow))*(1. - .92*gHid);
    o = mix(o, mix(vec3(lum(o)), o, .54)*mix(vec3(1.), vec3(.84, 1.09, .98),
        mix(.30, 1.25, gLower)*(1. - .40*gThroat)), sh);
  }
  if (uSoft > .01 && gHid < .5) {
    vec2 cap = o.r*vec2(1.06, .8), kn = cap*.80, hi = max(o.gb - kn, 0.)/(cap - kn + 1e-5);
    o.gb = mix(o.gb, mix(min(o.gb, kn), kn + (cap - kn)*(1. - exp(-hi)), step(1e-5, hi)), uSoft*(1. - gHid));
  }
}
/* While someone looks at his face, a pale soft light comes from beside them. Deep skin always gets a little of it, or its shape is lost in shade. */
void fill(inout vec3 o, vec3 base, vec3 N, vec3 v) {
  float dp = vTint.x < .5 ? 1. - smoothstep(.015, .30, lum(uSkin)) : 0., so = uSoft*(1. + 1.2*dp) + .30*dp;
  o *= mix(vec3(1.), vec3(.92, 1.09, 1.13), min(1., dp*1.3)*uSoft*(1. - gDark)*smoothstep(.02, .40, dot(N, uKey))*gShade);
  if (so > .01) {
    /* It comes from between them and the sun, so it falls on the front of the face and leaves its side in shade. */
    vec3 fd = normalize(normalize(vec3(-v.x, .0001, -v.z)) + .95*normalize(vec3(uSun.x, .0001, uSun.z)) + vec3(0., .62, 0.));
    float fw = clamp((dot(N, fd) + .12)/1.12, 0., 1.);
    float d2 = 1. - smoothstep(.03, .13, lum(uSkin));
    o += (.198*dp*(1. - uSoft) + .9*d2*uSoft)*base*vec3(1., .965, .93)*fw*fw*gAO*(1. - gDark);
  }
}
/* A portrait light is warm on what faces up and leaves a cooler, greener gray on what faces down, and its half shade is short. */
void portrait(inout vec3 o, vec3 N, float nv, vec3 sun) {
  float d_ = dot(N, uKey), dk_ = deep(), l0 = lum(o);
  float gk_ = (1. - .75*gPit)*(1. - .30*gThroat), ny_ = max(N.y, -.20), off_ = 1. - smoothstep(-.10, .40, d_)*gShade;
  vec3 t_ = o*exp((vec3(0., .012, .04) - vec3(0., .33, .48)*(1. - .5*dk_)*ny_)*gk_ - vec3(0., vec2(.1, .1))*gBridge
      - vec3(0., .185, .36)*(1. + .60*dk_)*off_ - vec3(0., .12, .10)*dk_*(1. - off_)
      - uSide*3.1*(vec3(0., .09, .22)*(1. - off_) + vec3(0., .12, .20)*smoothstep(-.05, .22, d_)*(1. - smoothstep(.40, .75, d_))));
  float l1 = l0*exp(-.08 - .2*smoothstep(.05, .3, d_)*(1. - smoothstep(.5, .75, d_)) - .34*ny_ + .34*gBridge + uSide*mix(1.75, .45, off_) - .55*gJawEdge*dk_
      + .5*(1. + 1.2*dk_)*(1. - .8*gJawEdge*dk_)*(1. - smoothstep(-.80, -.12, N.y))*(1. - gBridge*(.74 - .18*gAside))*(1. - .55*gWings)*(1. - gPit)*(1. - gUpperLip)
      - .26*pow(1. - nv, 2.2)*(1. - smoothstep(.35, .85, d_)) + log(1. - .52*gChin));
  float q_ = l1/max(1e-5, lum(uSkin)*lum(sun*vec3(.42, .563, .521))*.424),
      s_ = (.7*(1. - smoothstep(.17, .36, q_)) + (.3 + .22*dk_)*(1. - smoothstep(.41, .60, q_)))*(1. - .8*gDark);
  t_ *= exp(.58*vec3(0., .25, .50)*vec3(1., 1. + .7*dk_, 1. + .3*dk_)*s_ - vec3(0., .06, .13)*smoothstep(.60, .95, q_));
  t_ *= l1/max(lum(t_), 1e-5);
  /* Shade takes the red out of skin. Too much of that and he looks ill under a pink sky, so it goes part of the way back to his own color. */
  {
    vec2 ow_ = log(max(uSkin.gb, 1e-4)/max(uSkin.r, 1e-4)), sh_ = max(log(max(t_.gb, 1e-6)/max(t_.r, 1e-6)) - ow_, 0.);
    t_.gb *= exp(-sh_*mix(.15, .42, smoothstep(.08, .60, lum(uSkin))));
    t_ *= l1/max(lum(t_), 1e-5);
  }
  o = mix(o, t_, uSoft*(1. - gHid));
}

void daylight(inout vec3 o, vec3 base, vec3 normal, vec3 direct, vec3 ambient, vec3 sun) {
  vec3 v = normalize(vRel), N = normalize((vec4(normal, 0.)*viewMatrix).xyz);
  float nv = clamp(dot(N, -v), 0., 1.);
  reflections(o, base, N, v, nv);
  if (gHair > .01 && dot(gStrand, gStrand) > .5) strands(o, N, v);
  if (gUnderLip > .001) o *= mix(vec3(1.), mix(vec3(.34, .31, .30), vec3(.100, .130, .155), uSoft), gUnderLip);
  if (gPit > .001) o *= mix(vec3(1.), mix(vec3(.20, .165, .15), vec3(.192, .174, .138), uSoft),
      gPit*mix(1., .20, smoothstep(.25, .75, dot(N, uKey))*gShade*uSoft));
  if (vTint.x < .5) flesh(o, N, nv, direct, ambient);
  fill(o, base, N, v);
  if (vTint.x < .5 && uSoft > .01 && gHid < .95) portrait(o, N, nv, sun);
  if (gHair > .01) {
    o = mix(vec3(lum(o)), o, mix(.5, .88, smoothstep(.0, .035, lum(uHair))));
    o += uSoft*.3*base*mix(vec3(.66, 1.18, 1.46), vec3(1.02, 1., .98), smoothstep(.05, .13, lum(uHair)))*(.30 + .70*gAO)
        + uSoft*gHair*vec3(-.0003, .0013, .0012);
  }
  o += gGlow;
  /* One broken dot would spread through the glow and black out everything. Asked by its bits: isnan() makes Windows compile all of this by strict rules, and a fifth larger. */
  if (any(equal(floatBitsToUint(o) & 0x7f800000u, uvec3(0x7f800000u)))) o = vec3(0.);
  o = clamp(o, 0., 40.);
}
