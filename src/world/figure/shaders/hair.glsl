/*
 * Hair and beards: a cap of hair close to the skin (paintHair, paintBeard), and locks lying on it (paintLock). First for
 * somebody close by. Further down the same from the road: as light and as dark, without the single hairs.
 */
#ifdef CLOSE
void paintHair() {
  vec3 h = hl - vec3(0., .03, .012), w = uPole;
  vec3 e1 = normalize(vec3(0., 1., .001) - w*(w.y + w.z*.001)), e2 = cross(w, e1);
  float g = atan(dot(h, e2), dot(h, e1)), al = acos(clamp(dot(h, w)/length(h), -1., 1.)), rs = sin(clamp(al, .12, 1.5708));
  vec2 k = vec2(g*rs, al);
  if (t2 > .5) k = vec2(atan(hl.x, hl.z - mix(.128, .17, smoothstep(0., -.1, hl.y)))*.35, hl.y*12.);
  float n1 = nz(vec2(k.x*42. + sin(k.y*5.)*.8, k.y*2.4)), n2 = nz(vec2(k.x*120. + n1*2., k.y*4.)), n3 = nz(vec2(k.x*330., k.y*8.));
  if (uGrow.z > .5) { n1 = nz(hl.xy*170. + hl.z*vec2(120., -90.)); n2 = nz(hl.yz*330. + hl.x*vec2(210., 160.)); n3 = nz((hl.xz + hl.y)*700.); }
  float n = n1*.4 + mix(.5, n2, near(.008))*.38 + mix(.5, n3, near(.004))*.22;
  // The edge is strands of uneven length, not a cut line.
  float fd = near(.0016), ew = (1. - fd)*.0032, ed = t2 > .5 ? -1. : (uGrow.z > .5 ? max(hairUpC(hl), curlY(hl.z) - .0050 - hl.y) : hairAt(hl))
      + .0036*mix(.5, nz(vec2(k.x*300., k.y*5.)), fd) + .0034*mix(.5, nz(vec2(k.x*760., k.y*9.)), fd) + .0012
      - .0052*uFall*smoothstep(.040, .052, hl.y);
  gSolid = max(1. - smoothstep(-.0050 - ew, .0016 + ew, ed),
      smoothstep(.07, .17, t1)*(1. - step(.5, uLong)*smoothstep(.012, -.006, hl.y)*smoothstep(.0, .02, hl.z)*smoothstep(-.0110, -.0020, hairAt(hl)
      + .005*(nz(vec2(k.x*230., k.y*5.)) - .5))));
  if (uGrow.z > .5) {
    if (t2 < .5) gSolid *= smoothstep(-.0080, -.0010, hl.y - curlY(hl.z));
    vec3 eh_ = vec3(abs(hl.x), hl.yz) - EAR_AT;
    float eq_ = dot(eh_, EAR_Q);
    gSolid *= 1. - step(.05, abs(hl.x))*(1. - smoothstep(1.14, 1.42,
        length(vec2(dot(eh_, EAR_P)/(EAR_W*(1. + EAR_T*clamp(eq_/.031, -1., 1.))), eq_/.031))));
  }
  if (t2 < .5) gSolid *= 1. - napeAt(hl)*max(smoothstep(-.0200, -.0085, hairAt(hl) + .007*(nz(vec2(k.x*230., k.y*5.)) - .5))*(1.
      - smoothstep(.05, .13, t1)), smoothstep(-.0115, -.0040, hairAt(hl) + .006*(nz(vec2(k.x*230., k.y*5.)) - .5)));
  float by = 0.;
  if (abs(hl.x) > .05 && t2 < .5) {
    vec3 ev = vec3(abs(hl.x), hl.yz) - EAR_AT;
    float eq = dot(ev, EAR_Q);
    by = 1. - smoothstep(1.12, 1.62, length(vec2(dot(ev, EAR_P)/(EAR_W*(1. + EAR_T*clamp(eq/.031, -1., 1.))), eq/.031)));
  }
  c = uHair*(.4 + 1.12*n);
  c = mix(c, c*.7 + uSkin*.12, smoothstep(-.006, .0005, ed)*.5*(1. - by));
  c *= mix(1., .50 + .42*n2, by);
  c *= mix(.62, 1.1, smoothstep(.0, .55, t1))*(1. - .5*uGrow.z);
  c += uHair*lum(uHair)*.7*smoothstep(.55, .8, n)*(1. - uGrow.z);
  if (uGrow.z > .5 && t2 < .5) {
    float co = coils(hl*170. + vec3(nz(hl.yz*260.), nz(hl.xz*260. + 7.), nz(hl.xy*260. + 13.))*1.5);
    c *= mix(.9, mix(.42, 1.75, co), near(.010));
    gBump += near(.010)*co*.0007;
  }
  gBump += near(.004)*n2*.0002;
  gRough = .62;
  gHair = 1. - .6*uGrow.z;
}

/* Strokes run down. */
void paintBeard() {
  vec3 wk = whisk(hl);
  float n1 = nz(vec2(wk.z*520., hl.y*70.)), n2 = wk.x, n3 = wk.y;
  float n = n1*.3 + mix(.5, n2, near(.005))*.4 + mix(.5, n3, near(.0025))*.3;
  float fd = near(.0016), ew = (1. - fd)*.0040;
  float en_ = fd*(.0022*(n2 - .5) + .0032*(n3 - .5));
  if (uGrow.x < .9) gSolid = 1. - smoothstep(-.0026 - ew, .0016 + ew, patchAt(hl) + en_ + .0030);
  else {
    float e_ = beardOut(hl) + .0074;
    if (hl.z < -.045 && ax < .046) {
      float ma = mouthAt(hl);
      e_ = min(e_, lipAt(hl) + .0014);
      gOpen = smoothstep(-.0130, -.0010, ma);
      gSolid = 1. - smoothstep(-.0012 - ew, .0012 + ew, ma + en_ - .0012);
    }
    gSolid *= 1. - smoothstep(-.0036 - ew, .0020 + ew, e_ + fd*(.0040*(n2 - .5) + .0048*(n3 - .5)));
  }
  c = uHair*(.30 + 1.0*n);
  c *= mix(1., .6 + .4*smoothstep(.0, .3, abs(n3 - .5)*2.), near(.0025)*.8);
  gBump += near(.005)*n2*.00016 + near(.003)*n3*.00003;
  gRough = .66;
  gHair = .4;
  gBeard = 1.;
}

/* A lock of hair, a strand of a beard or a brow: t1 runs across it, t2 from its root to its tip. */
void paintLock() {
  float u = t1, v = t2, e = abs(u - .5)*2., sd = float(q)*.731;
  bool br = q == 72, be = q >= 56, fine = q >= 48;
  /* Toward the tip it comes apart into strands, each with its own length. */
  float sh_ = be || br || fine ? 0. : (1. - uFall)*(1. - uGrow.z);
  float S = br ? 2. : mix(5., 4., sh_), x = u*S + sd*3.7, i = floor(x), fr = abs(fract(x) - .5), h1 = fract(sin(i*12.9898 + sd*78.233)*43758.5453),
      len = mix(br ? .86 : mix(.62, .80, sh_), 1.02, h1);
  float hw = clamp((len - v)/mix(.30, .17, sh_), 0., 1.2)*.5, px = gAcross*S;
  gSolid = mix(clamp((hw - fr)/max(px, .12) + .5, 0., 1.)*step(.001, hw), min(1., hw*2.), smoothstep(.5, 1.4, px));
  gSolid *= smoothstep(-.02, .03, v);
  if (sh_ > .5) gSolid *= mix(clamp((clamp((v - .08*h1)/.09, 0., 1.2)*.5 - fr)/max(px, .12) + .5, 0., 1.), smoothstep(.0, .10, v),
      smoothstep(.5, 1.4, px));
  float rim = br ? 0. : be ? (uGrow.x < .9 ? smoothstep(-.0046, -.0006, patchAt(hl))
      : max(smoothstep(-.0100, -.0018, beardOut(hl)), hl.z < -.045 && ax < .046 ? smoothstep(-.0040, -.0006, gOpen = mouthAt(hl)) : 0.))
      : smoothstep(-.0080, -.0012, hairAt(hl));
  if (be || br) gSolid *= mix(1., smoothstep(-.03, .40, v), rim)*(br ? 1. : smoothstep(.24, .58, gSquare));
  /* A hair seen edge-on would show as a wire. */
  else if (rim*(1. - uFall*smoothstep(.040, .052, hl.y)) > .001) {
    rim *= 1. - uFall*smoothstep(.040, .052, hl.y);
    /* At the front line every strand starts at its own place, thin, so the edge is hairs and not teeth. */
    float h2 = fract(h1*57.31 + .37), rs = clamp((v - mix(.30, .07, sh_)*h2)/mix(.20, .06, sh_), 0., 1.2)*.5;
    gSolid *= mix(1., mix(clamp((rs - fr)/max(px, .14) + .5, 0., 1.)*step(.001, rs), min(1., rs*2.), smoothstep(.5, 1.4, px))*smoothstep(-.02,
        mix(.24, .07, sh_), v), rim);
  }
  if (!be) gSolid *= 1. - napeAt(hl)*smoothstep(-.0200, -.0078, hairAt(hl) + .011*(h1 - .5));
  /* No loose tips on the bare skin in front of the ear. */
  if (!be && !br && ax > .052) gSolid *= 1. - smoothstep(-.0012, .0008, hairAt(hl))*smoothstep(-.0125, -.0085, hl.z)*smoothstep(.0160, .0100,
      hl.y)*smoothstep(.020, .012, hl.z);
  float n1 = nz(vec2(u*2.2 + sd*9., v*1.3 + sd)), n2 = nz(vec2(u*(be ? 7.5 : 7.0) + sd*31. + n1, v*2. + sd*5.)),
      n3 = nz(vec2(u*(be ? 25. : 32.) + sd*17. + n1*2., v*3.5));
  float hd_ = be || br ? 0. : 1., n = n1*mix(.25, .34, hd_) + mix(.5, n2, near(.006))*mix(.4, .50, hd_) + mix(.5, n3, near(.003))*mix(.35, .16, hd_);
  c = uHair*(br ? .80 : be ? .78 : .76)*(br ? .86 + .28*n : .34 + 1.26*n)*(br ? 1. : .78 + .44*fract(sd*5.17));
  c *= mix(1., .66 + .34*smoothstep(.0, .3, abs(n3 - .5)*2.), near(.003)*(br ? .12 : be ? .9 : .42));
  c *= mix(mix(br ? 1. : be ? .93 : fine ? .82 : .62, .94, rim), 1., smoothstep(0., .40, v))*(be || br ? 1. + (br ? 0. : .10)*v*v
      : (1. + .24*exp(-pow((v - .52)/.22, 2.)))*mix(1., .80, smoothstep(.70, 1., v)))*mix(1., br ? .96 : be ? .84 : fine ? .76 : .58,
      smoothstep(.5, 1., e)*(1. - .5*v));
  if (br) c *= mix(1., mix(1., .62, deep()), uSoft);
  if (sh_ > .5) {
    /* A broad combed sheet: long fine streaks, a sheen across its middle, a thin dark edge. */
    float uu = u + .016*sin(v*6. + sd*5.);
    n1 = nz(vec2(uu*2.3 + sd*9., v*2.1 + sd));
    float w1 = uu*5.6 + (nz(vec2(uu*2.2 + sd*7., v*2.0 + sd*3.)) - .5)*2.4, r1 = fract(sin((floor(w1) + sd*13.7)*78.233)*43758.5453),
        f1 = abs(fract(w1) - .5)*2.;
    n2 = nz(vec2(uu*11. + sd*31., v*3.1 + sd*5.));
    n3 = nz(vec2(uu*31. + sd*17., v*5. + sd));
    n = n1*.44 + mix(.5, n2, near(.004))*.36 + mix(.5, n3, near(.0018))*.20;
    n = mix(n, .5, .42*smoothstep(.10, .42, lum(uHair))*uSoft);
    r1 = mix(r1, .5, .5*smoothstep(.10, .42, lum(uHair))*uSoft);
    c = uHair*.86*(.36 + 1.12*n)*(.86 + .28*r1)*(.92 + .16*fract(sd*5.17));
    c *= mix(1., mix(.60, 1., smoothstep(1., .42, f1)), near(.003)*(.25 + .75*r1));
    float tp_ = smoothstep(.055, .090, hl.y);
    c *= mix(mix(mix(.64, .42, tp_), .86, rim), 1., smoothstep(.03, mix(.26, .36, tp_), v))*(1.
        + mix(.30, .62, tp_)*exp(-pow((v - .47)/.19, 2.)))*mix(1., mix(.80, .60, tp_), smoothstep(.66, 1., v))*mix(1., mix(.88, .80, tp_),
        smoothstep(.45, .92, e))*mix(1., .46, smoothstep(.90, .99, e)*near(.003));
    c *= mix(1., .45 + .55*smoothstep(.01, .17, hw - fr), step(hw, .49)*near(.004));
  }
  c += uHair*(.52 + 3.*lum(uHair))*smoothstep(.55, .80, n)*(br ? .06 : 1.);
  gSlip = (fract(sd*3.17) - .5)*mix(.24, .62, hd_) + (n2 - .5)*.45*hd_;
  gBump += near(.004)*(n2*.00013 + n3*.00003);
  gRough = br ? .8 : .58;
  gHair = br ? .12 : be ? .45 : 1.;
  gBeard = be || br ? 1. : 0.;
  gOpen = be && gOpen != 0. ? smoothstep(-.0130, -.0010, gOpen) : 0.;
}

#else
void paintHair() {
  bool tail = t2 > .5, curls = uGrow.z > .5;
  float line_ = hairAt(hl), by = 0.;
  float ed = tail ? -1. : (curls ? max(hairUpC(hl), curlY(hl.z) - .0050 - hl.y) : line_) + .0047 - .0052*uFall*smoothstep(.040, .052, hl.y);
  gSolid = max(1. - smoothstep(-.0082, .0048, ed), smoothstep(.07, .17, t1)*(1. - step(.5, uLong)*smoothstep(.012, -.006, hl.y)*smoothstep(.0, .02,
      hl.z)*smoothstep(-.0110, -.0020, line_)));
  if (!tail) {
    gSolid *= 1. - napeAt(hl)*smoothstep(-.0150, -.0060, line_);
    if (curls) gSolid *= smoothstep(-.0080, -.0010, hl.y - curlY(hl.z));
    if (ax > .05) {
      vec3 ev = vec3(ax, hl.yz) - EAR_AT;
      float e2 = dot(ev, EAR_Q)/.031, ro = length(vec2(dot(ev, EAR_P)/(EAR_W*(1. + EAR_T*clamp(e2, -1., 1.))), e2));
      by = 1. - smoothstep(1.12, 1.62, ro);
      if (curls) gSolid *= smoothstep(1.14, 1.42, ro);
    }
  }
  c = uHair*mix(mix(.96, .74, smoothstep(-.006, .0005, ed)*.5), .68, by)*mix(.62, 1.1, smoothstep(.0, .55, t1))*(1. - .5*uGrow.z);
  gRough = .62;
  gHair = 1. - .6*uGrow.z;
}

void paintBeard() {
  if (uGrow.x > .9) {
    float edge = beardOut(hl) + .0074;
    if (hl.z < -.045 && ax < .046) {
      float lip = lipAt(hl), open_ = min(lip, .0004 - ringAt(hl));
      edge = min(edge, lip + .0014);
      gOpen = smoothstep(-.0130, -.0010, open_);
      gSolid = 1. - smoothstep(-.0052, .0052, open_ - .0012);
    }
    gSolid *= 1. - smoothstep(-.0076, .0060, edge);
  }
  c = uHair*.80;
  gRough = .66;
  gHair = .4;
  gBeard = 1.;
}

void paintLock() {
  float u = t1, v = t2, e = abs(u - .5)*2., sd = float(q)*.731, rim = 0.;
  bool br = q == 72, be = q >= 56, fine = q >= 48;
  /* A broad combed sheet, not one of many small locks. */
  float sh_ = be || br || fine ? 0. : (1. - uFall)*(1. - uGrow.z);
  gSolid = clamp((mix(br ? .94 : .82, .91, sh_) - v)/mix(.30, .17, sh_), 0., 1.)*smoothstep(-.02, .03, v);
  if (be || br) gSolid *= br ? 1. : smoothstep(.24, .58, gSquare);
  else {
    float line_ = hairAt(hl);
    rim = smoothstep(-.0080, -.0012, line_)*(1. - uFall*smoothstep(.040, .052, hl.y));
    gSolid *= mix(1., smoothstep(-.02, mix(.34, .10, sh_), v), rim)*(1. - napeAt(hl)*smoothstep(-.0200, -.0078, line_));
    if (ax > .052) gSolid *= 1. - smoothstep(-.0012, .0008, line_)*smoothstep(-.0125, -.0085, hl.z)*smoothstep(.0160, .0100,
        hl.y)*smoothstep(.020, .012, hl.z);
  }
  float n = .5 + (nz(vec2(u*2.2 + sd*9., v*1.3 + sd)) - .5)*.4;
  c = uHair*(be ? .78 : .76)*(.34 + 1.26*n)*(.78 + .44*fract(sd*5.17));
  if (be) c *= mix(.93, 1., smoothstep(0., .40, v))*mix(1., .84, smoothstep(.5, 1., e)*(1. - .5*v))*(1. + .10*v*v);
  else {
    float tp_ = smoothstep(.055, .090, hl.y);
    c *= sh_ > .5 ? mix(mix(mix(.64, .42, tp_), .86, rim), 1., smoothstep(.03, mix(.26, .36, tp_), v))*(1. + mix(.30, .62, tp_)*exp(-pow((v - .47)/.19,
        2.)))*mix(1., mix(.80, .60, tp_), smoothstep(.66, 1., v))*mix(1., mix(.88, .80, tp_), smoothstep(.45, .92, e))
        : mix(mix(fine ? .82 : .62, .94, rim), 1., smoothstep(0., .40, v))*(1. + .24*exp(-pow((v - .52)/.22, 2.)))*mix(1., .80, smoothstep(.70, 1.,
        v))*mix(1., fine ? .76 : .58, smoothstep(.5, 1., e)*(1. - .5*v));
  }
  gSlip = (fract(sd*3.17) - .5)*(be ? .24 : .62);
  gRough = .58;
  gHair = br ? .12 : be ? .45 : 1.;
  gBeard = be ? 1. : 0.;
}
#endif
