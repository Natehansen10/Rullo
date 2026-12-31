/*
 * His face and bare hands. The shape is in the triangles; what is drawn here is what light alone would not show at this
 * size: lashes, brows, a hairline, the lips, warm and cool skin. Amounts that hang on uSoft only show in the portrait
 * light, when someone looks at him from close by. What is in CLOSE is too small to see from the road.
 */
#ifdef NIGHT
/* In moonlight the painted shade under the cheekbone would read as a smudge, and lips would turn gray. LIP_FAR: seen from further off, in the light of the day or the night. */
const vec3 HOLLOW = vec3(.80, .60, 1.35), LIP_FAR = vec3(1.), LIP_PALE = vec3(1.00, 1.95, 2.10), LIP_DEEP = vec3(1.12, 1.72, 1.92);
const float BLOOD = .34;
#else
/* A low sun is warm, and lips in it would look painted. */
const vec3 HOLLOW = vec3(1., .64, 1.5), LIP_FAR = vec3(.88, 1.30, 1.40), LIP_PALE = vec3(1.22, 1.22, 1.42), LIP_DEEP = vec3(1.10, 1.74, 2.25);
const float BLOOD = .6;
#endif

/* How open the face lies to the sky, where that is finer than the points of the shape that hold it: the folds of the ear, the corners of the mouth, under the collar and the chin. */
void openness() {
  vec3 ev = vec3(ax, hl.yz) - EAR_AT;
  float e1 = dot(ev, EAR_P), e2 = dot(ev, EAR_Q), e3 = dot(ev, EAR_N);
  ao = mix(ao, max(ao, .46), smoothstep(.054, .062, ax)*smoothstep(-.02, -.008, hl.z)*smoothstep(-.05, -.04, hl.y)*smoothstep(-.0008, -.0034, e3));
#ifdef CLOSE
  if (ax > .052 && abs(hl.z - .0235) < .034 && abs(hl.y + .0035) < .040) {
    float ro = length(vec2(e1/(EAR_W*(1. + EAR_T*clamp(e2/.031, -1., 1.))), e2/.031));
    ao = mix(ao, 1. - .45*foldAt(vec2(e1, e2)), smoothstep(1.13, 1.0, ro)*smoothstep(-.0100, -.0062, e3)*smoothstep(-.0155, -.0100, e1));
  }
#endif
  if (hl.z < -.06) ao = max(ao, .86*smoothstep(.0180, .0225, ax)*smoothstep(.040, .034, ax)*smoothstep(.0065, .0035, abs(hl.y + .0600)));
  if (p.z > -.42) {
    gCollar = dot(p - NECK, NECK_UP) - COLLAR.x - COLLAR.y*smoothstep(-.05, .05, p.z - NECK.z);
    ao *= mix(.16, 1., smoothstep(-.022, .007, gCollar))*mix(.74, 1., smoothstep(-.002, .042, gCollar));
  }
  ao = max(ao, .55*smoothstep(-.020, -.040, hl.y)*smoothstep(-.065, -.035, hl.z));
}

/* Bare hands: the creases of the knuckles, and nails. */
void knuckles() {
  float w = t1 + (FINE(p.xy*900.) + FINE(p.zy*900.) - 1.)*.10, cr = smoothstep(.80, 1.0, w)*.42 + exp(-pow((w - .62)/.07, 2.))*.20;
  cr *= near(.0016)*smoothstep(.45, .6, t1);
  c *= mix(vec3(1.), vec3(.66, .50, .45), cr);
  float nl = smoothstep(.47, .53, t2), rimN = smoothstep(.30, .48, t2)*(1. - smoothstep(.50, .60, t2));
  c = mix(c, c*vec3(1.10, 1.02, 1.03) + vec3(.030, .022, .022), nl*.75);
  c *= 1. - .30*rimN;
  gRough = mix(gRough, .30, nl);
}

#ifdef CLOSE
/* The soft groove from the nose down to the lip, between two low ridges that open toward it. */
void groove() {
  vec3 l = hl;
  float dn = clamp((-.0405 - l.y)/.0120, 0., 1.), wide = mix(.0026, .0040, dn),
      fade = smoothstep(-.0415, -.0455, l.y)*smoothstep(-.0565, -.0515, l.y)*step(l.z, -.07);
  gGroove += fade*.62*(.00022*exp(-pow((ax - wide*1.45)/(wide*.62), 2.)) - .00034*exp(-pow(ax/wide, 2.)));
}
#endif

/* Eyelids: a dark line of lashes on the upper one, a fine one below, the fold. */
void lids() {
  vec3 l = hl;
  if (l.z < -.06 && abs(l.y - .0085) < .019 && abs(ax - .0315) < .0235) {
    float e = (ax - .0315)/LID.x, k = max(0., 1. - e*e), v = l.y - .0085 - .0012*e;
    float al = max(v - LID.y*pow(k, .62), -LID.z*pow(k, .8)*(1. + LID_DROP*clamp(e, -1., 1.)) - v);
    float up = smoothstep(-.001, .0015, v);
    ao = max(ao, .86*up*smoothstep(.0066, .0036, al)*smoothstep(1.06, .86, abs(e)));
    ao = max(ao, .62*(1. - up)*smoothstep(.0030, .0008, abs(al))*smoothstep(1.02, .80, abs(e)));
    c = mix(c, c*vec3(.62, .56, .50), (1. - smoothstep(.0008, .0058, al))*.45*up*smoothstep(1.35, .9, abs(e)));
    c = mix(c, c*vec3(1.02, .8, .74), (1. - smoothstep(.0, .003, al))*.5*(1. - up)*smoothstep(1.3, .9, abs(e)));
#ifdef CLOSE
    c = mix(c, vec3(.31, .155, .125), smoothstep(-.0004, -.0014, al)*.8);
    c = mix(c, c*vec3(1.14, .70, .58) + vec3(.028, .008, .004)*min(1., lum(uSkin)*2.8),
        (1. - smoothstep(.0001, .0013, al))*smoothstep(-.0016, -.0004, al)*(1. - up)*.60*smoothstep(1.02, .85, abs(e)));
#endif
    {
      float lw_ = up*(.0011 + .0005*smoothstep(-.15, -.72, e) - .0006*smoothstep(.10, .60, e));
      c = mix(c, vec3(.008, .006, .005) + uHair*.04, (1. - smoothstep(.0002 + lw_, .0006 + lw_ + gPixel, al))*smoothstep(-.0019, -.0007, al)*mix(.3, .97
          - .8*smoothstep(.16, .4, uEyes.z), up)*smoothstep(mix(1.02, 1.13, step(0., e)), mix(.91, 1.02, step(0., e)), abs(e)));
    }
#ifdef CLOSE
    /* The crease that folds over the lid. */
    c *= exp2(-uSoft*mix(.52, .42, deep())*exp(-pow((al - .0047)/.0012, 2.))*up*smoothstep(1.12, .80, abs(e)));
#endif
  }
}

/* Brows: one solid shape each, square by the nose, drawn out to a point that hangs, standing a little off the skin. */
void brows() {
  vec3 l = hl;
  float u = (ax - .0120)/.0399, uc = clamp(u, 0., 1.), yy = l.y + uFeel.y*.0016*(1. - uc) - uFeel.x*.0012, yl = .0194 + .0155*uc - .0092*uc*uc
      - .0032*smoothstep(.76, 1.02, uc), yt = .0301 + .0034*uc - .0110*pow(clamp((uc - .76)/.24, 0., 1.), 2.) - .0002*smoothstep(.15, .65, uc);
#ifdef CLOSE
  {
    float k_ = smoothstep(.014, .022, ax);
    gSocket = smoothstep(yl + .0004, yl - .0018, yy)*smoothstep(mix(-.0040, .0080, k_), mix(.0095, .0128, k_), l.y)*smoothstep(.0072, .0118, ax)*(1.
        - smoothstep(.046, .058, ax))*step(l.z, -.05);
  }
  c *= exp2(-uSoft*.55*exp(-pow((yy - yl + .0024)/.0021, 2.))*smoothstep(.014, .022, ax)*(1. - smoothstep(.044, .054, ax))*step(l.z, -.045));
  gGroove += .00025*smoothstep(.0004, -.0014, smx(smx(yy - yt, yl - yy, .0008), .0120 - ax, .0020))*step(u, 1.02)*step(l.z, -.045);
#endif
  float hairs = FINE(vec2(ax*1500. - l.y*1300., l.y*260. + ax*160.)), sd = smx(smx(yy - yt, yl - yy, .0008), .0120 - ax, .0020)
      + .0003*(hairs - .5)*near(.0015), w = max(.0003, gPixel*.65), b = smoothstep(w, -w, sd)*step(-.05, u)*step(u, 1.02)*step(l.z, -.045);
  c = mix(c, uHair*mix(vec3(.92, .70, .64), vec3(1.0, .68, .61), uSoft)*mix(.42, .74, smoothstep(yl, yt, yy))*(.94 + .12*hairs)*mix(1.,
      mix(1., .62, deep()), uSoft) + c*.02, b);
  gHid = b;
  gBrow = b;
  gRough = mix(gRough, .8, b);
}

/* Hair that is cut close still darkens the skin under it. grain: how much of it shows at this spot, for close-cropped hair. */
#ifndef CLOSE
void scalp(float grain) {
  vec3 l = hl;
  bool curls = uGrow.z > .5;
  float hr = curls ? hairUpC(l) : hairAt(l), cu = curls ? 1. : 0., lg = uLong*(1. - cu), bz = step(.95, uGrow.y)*(1. - cu);
  hr += cu*(.0070*(1. - smoothstep(.046, .062, l.y)) + .0070*(1. - smoothstep(.022, .048, l.y)))*smoothstep(.010, -.014, l.z);
  if (hr < .022) {
    vec3 ev = vec3(ax, l.yz) - EAR_AT;
    /* None on the ear. */
    hr += .05*step(.05, ax)*smoothstep(-.0075, -.0040, dot(ev, EAR_N))*(1. - smoothstep(.017, .021, abs(dot(ev, EAR_P))));
    float w = .0036*mix(.3, 1., smoothstep(.022, .05, l.y)), nape = smoothstep(-.004, -.026, l.y)*smoothstep(.004, .024, l.z)*(1. - cu),
        root = mix(smoothstep(.0030 + w, mix(-.0052, -.0075, max(bz, cu)) - w, hr), smoothstep(mix(.0055, .0042, lg), mix(-.0150, -.0068, lg), hr), nape),
        fade = 1.;
    if (curls) {
      /* Under curls the sides fade out toward the ear and the neck. */
      float fr = smoothstep(.014, -.010, l.z), down = l.y - curlY(l.z);
      fade = smoothstep(mix(-.058, -.080, fr), mix(-.022, -.040, fr), down);
      root *= mix(mix(.72, .46, fr)*fade, 1., smoothstep(-.010, .016, down));
    }
    vec3 tone = uHair*vec3(.66, .60, .56)*(1. - .24*cu)*mix(1., 1.68, lg);
    c = mix(c, mix(c*vec3(.66, .56, .50), tone, .3), smoothstep(.0085, -.004, hr)*fade*.36*uGrow.y);
    c = mix(c, tone + c*.09*bz, root*mix(min(1., uGrow.y*1.1), .83*(.66 + .34*smoothstep(.001, -.024, hr))*mix(1., .80, smoothstep(.058, .010, l.y)), bz));
    gRough += .2*root*uGrow.y;
    gHid = max(gHid, root*uGrow.y*(1. - bz));
  }
}
#else
void scalp(float grain) {
  vec3 l = hl;
  float fd = near(.0016);
  float cu_ = step(.5, uGrow.z), hr = cu_ > .5 ? hairUpC(l) : hairAt(l);
  hr += cu_*(.0070*(1. - smoothstep(.046, .062, l.y)) + .0070*(1. - smoothstep(.022, .048, l.y)))*smoothstep(.010, -.014, l.z);
  if (hr < .022) {
    vec2 k = combed(l);
    float s1 = nz(vec2(k.x*170., k.y*7.)), s2 = nz(vec2(k.x*560., k.y*22.)), s3 = nz(vec2(k.x*1250., k.y*40.)), fr = smoothstep(.03, -.03, l.z);
    /* Hair thins out over a centimeter or so: longer single strokes first, then all of it. */
    vec3 ev = vec3(ax, l.yz) - EAR_AT;
    float ep = dot(ev, EAR_P), eq = dot(ev, EAR_Q), en = dot(ev, EAR_N), ro_ = length(vec2(ep/(EAR_W*(1. + EAR_T*clamp(eq/.031, -1., 1.))), eq/.031)),
        dp_ = smoothstep(-.0008, -.0028, en)*smoothstep(.010, .020, eq),
        onEar = smoothstep(mix(1.17, 1.09, cu_) - .10*dp_, 1.0 - .06*dp_, ro_)*smoothstep(-.0075, -.0040, en)*step(.05, ax),
        byEar = step(.05, ax)*(1. - smoothstep(1.12, 1.62, ro_));
    hr += (.02 + .05*cu_)*onEar;
    float bz = step(.95, uGrow.y), e = hr + mix((.0022*(s1 - .5) + .0030*(s2 - .5) + .0026*(s3 - .5))*(.45 + 1.1*nz(vec2(k.x*61., k.y*3.))),
        .0030*(s2 - .5) + .0022*(nz(l.xy*900. + l.z*400.) - .5), bz)*mix(.8, 1., fr)*mix(.3, 1., smoothstep(.022, .05, l.y))*fd,
        sw = (1. - fd)*.0036*mix(.3, 1., smoothstep(.022, .05, l.y)),
        root = smoothstep(.0030 + sw, mix(-.0052, -.0075 - .0060*cu_*(1. - smoothstep(.052, .066, l.y)), bz) - sw, e)*mix(1., .72 + .45*s3,
        near(.002)*smoothstep(-.006, .0, hr)*(1. - bz))*mix(1., .10 + .90*smoothstep(.0044, -.0026, hr), fd*(1. - bz));
    /* Under curls the sides fade out toward the ear and the neck. */
    float fd_ = 1.;
    if (uGrow.z > .5) {
      float fr_ = smoothstep(.014, -.010, l.z);
      float dv_ = l.y - curlY(l.z), fl_ = mix(.72, .46, fr_);
      root *= mix((fl_ + (.86 - fl_)*smoothstep(mix(-.022, -.056, fr_), .0, dv_))*smoothstep(mix(-.058, -.080, fr_), mix(-.028, -.050, fr_), dv_), 1.,
          smoothstep(.006, .016, dv_));
      fd_ = smoothstep(mix(-.058, -.080, fr_), mix(-.022, -.040, fr_), dv_);
      /* In front of the ear: full under the curls, lighter on the way down, and its front edge slants back from the temple to the ear. */
      float ez_ = -.0090 - .026*smoothstep(.008, .046, l.y),
          D_ = mix(2.0, 4.2, smoothstep(.002, .046, l.y))*smoothstep(-.036, -.004, l.y)*smoothstep(ez_ - .0065, ez_ + .0200, l.z + .0036*(s2 - .5)*fd)
          - mix(1.6, 2.45, smoothstep(.004, .034, l.y))*smoothstep(-.040, -.006, l.y)*smoothstep(ez_ + .0025, ez_ + .0185, l.z)
          + .95*smoothstep(-.012, .002, l.z)*smoothstep(.008, .020, l.y) + 1.2*smoothstep(-.014, .004, l.z)*smoothstep(.033, .044, l.y),
          rn_ = (1. - exp2(-max(0., D_)))*(1. - onEar);
      root = mix(max(rn_, smoothstep(.0, .012, dv_)*smoothstep(.003, -.006, hr)), root, smoothstep(.020, .034, l.z));
    }
    float shade = smoothstep(.0085, -.004, hr)*fd_;
    vec3 tone = mix(uHair*vec3(.66, .60, .56), mix(vec3(lum(uHair)), uHair, .62)*vec3(.60, .62, .58), uSoft)*mix(1., .62 + .5*s2, byEar)*mix(1., .76,
        cu_);
    tone *= 1. + 2.6*cu_*uSoft*byEar*smoothstep(.004, .020, eq);
    float lg_ = step(.5, uLong)*(1. - cu_);
    tone = mix(tone, mix(tone, uHair*.62, .65)*(.62 + 1.05*mix(.5, s1, .55)*mix(.7, 1.3, s2) + .35*(s3 - .5)*near(.003))*1.55, lg_);
    c = mix(c, mix(c*vec3(.66, .56, .50), tone, .3), shade*.36*uGrow.y);
    tone *= mix(1., .55 + .95*s3, near(.002)*(1. - bz));
    {
      float np = smoothstep(-.004, -.026, l.y)*smoothstep(.004, .024, l.z);
      root = mix(root, smoothstep(.0055, -.0150, hr + .0040*fd*(s1 - .5))*mix(1.,
          mix(.62 + .60*nz(vec2(k.x*620., k.y*34.)), .90 + .20*nz(vec2(k.x*620., k.y*34.)), step(.5, uGrow.z)), near(.0026)*.85),
          np*(1. - step(.5, uLong))*(1. - cu_));
      root = mix(root, smoothstep(.0042, -.0068, hr + .0060*fd*(s1 - .5) + .0040*fd*(s2 - .5)), np*lg_);
    }
    /* Cropped to the skin: it is densest on top, thins toward the ears and the edge, and is never one flat color. */
    if (bz > .5) tone *= mix(1., .72 + .56*nz(l.xy*560. + l.z*vec2(330., -270.)), near(.005))*(.93 + .14*nz(l.xy*120. + l.z*90.));
    c = mix(c, tone + c*.09*bz*(1. - cu_), min(1., root)*mix(min(1., uGrow.y*1.1),
        mix(.92, grain, .6)*(.66 + .34*smoothstep(.001, -.024, hr))*mix(1., .80, smoothstep(.058, .010, l.y)), bz*(1. - cu_)));
    gRough += .2*root*uGrow.y;
    gHid = max(gHid, min(1., root)*uGrow.y*(1. - bz*(1. - .7*cu_)));
  }
}
#endif

/* Stubble, and the skin under a beard. */
void whiskers(float grain) {
  vec3 l = hl;
  float fd = near(.0016);
  float thick = smoothstep(1., 1.4, uGrow.x), rk = max(.05, length(vec2(ax/.0246, (l.y + .0612)/.0104))),
      ring = rk*(rk - 1.)/length(vec2(ax/.000605, (l.y + .0612)/.000108));
#ifdef CLOSE
  vec3 wk = whisk(l);
#else
  const vec3 wk = vec3(.5, .5, 0.);
#endif
  float bs = wk.x, bs2 = wk.y;
  float bw = (1. - fd)*.0034*thick, sb = smoothstep(mix(.005, .0052, thick) + bw, mix(-.019, -.0082, thick) - bw, beardAt(l)
      + (.3 + .7*thick)*fd*(.0042*(bs - .5) + .0052*(bs2 - .5)))*(1. - smoothstep(.1, .35, t1));
  sb *= 1. - smoothstep(.0705, .0730, ax)*smoothstep(-.012, -.005, l.z);
  float mo = (1. - smoothstep(.45, 1.15, length(vec2(ax/.033, (l.y + .0525)/.0135)) + .35*(bs - .5)))*step(l.z, -.06)*(1. - smoothstep(.25, .45, t1));
  sb = max(sb, mo*(1. - thick*.4));
  sb *= mix(1., mix(.34, 1., smoothstep(-.0045, .0015, ring + .004*(bs - .5))), thick*step(l.z, -.05));
  c = mix(c, c*vec3(.84, .82, .84), sb*.32);
  {
    float hn = .3*FINE(vec2(wk.z*520., l.y*70.)) + .4*mix(.5, bs, near(.005)) + .3*mix(.5, bs2, near(.0025));
    vec3 coat = uHair*(.30 + hn)*mix(1., .6 + .4*smoothstep(.0, .3, abs(bs2 - .5)*2.), near(.0025)*.8)*.80;
    c = mix(c, mix(min(uHair*.7 + c*.2, c*.5), coat, thick), sb*min(.96, uGrow.x*.64)*mix(grain, 1., thick));
    gRough += .12*sb*thick;
    gHid = max(gHid, sb*thick);
#ifdef CLOSE
    if (uGrow.x > .2 && uGrow.x < .9 && l.z < -.03) {
      float pw = (1. - fd)*.0026, pa = smoothstep(.0026 + pw, -.0044 - pw, patchAt(l) + fd*(.0022*(bs - .5) + .0040*(bs2 - .5)))*(1.
          - smoothstep(.25, .45, t1));
      c = mix(c, coat, pa*.95);
      gRough += .12*pa;
      gHid = max(gHid, pa);
    }
#endif
  }
}

/* The lips: how far each reaches, their color, and the shade under them. */
void lips() {
  vec3 l = hl;
  float u = min(1., ax/.0235), top = -.0591 + .0037*pow(max(0., 1. - pow(u, 2.6)), .75) - .0004*exp(-pow(ax/.0028, 2.))
      + .0001*exp(-pow((ax - .0058)/.003, 2.)), bot = -.0591 - .0098*pow(max(0., 1. - pow(u, 2.6)), .70);
  top += uSoft*(.0004*smoothstep(.45, .85, u)*(1. - smoothstep(.96, 1., u)) - .0001*exp(-pow(ax/.0040, 2.)));
  float ew = max(.00035, gPixel*.6), lp = min(smoothstep(-.0006 - gPixel*.4, .0006 + gPixel*.4, top - l.y),
      smoothstep(-ew, ew, l.y - bot))*step(l.z, -.06)*step(ax, .0235);
  float ul_ = clamp((l.y + .0607 - bow(ax))/max(.0012, top + .0607 - bow(ax)), 0., 1.);
  float fine = .98 + .04*FINE(vec2(ax*1900., l.y*160.)), lo_ = smoothstep(.0006, -.0006, l.y + .0607 - bow(ax));
  gUpperLip = lp*(1. - lo_);
  float vl = clamp((-.0607 + bow(ax) - l.y)/max(.0012, -.0607 + bow(ax) - bot), 0., 1.);
  float dl_ = deep(), rl_ = smoothstep(.55, .95, vl)*.24;
  vec3 roll_ = exp2(uSoft*(vec3(mix(.80, .15, dl_)*exp(-pow((vl - .42)/.17, 2.)) - mix(1.3, 1.9, dl_)*(1. - smoothstep(.06, mix(.24, .34, dl_), vl))
      - mix(1.75*smoothstep(.66, 1., vl), 1.25*smoothstep(.54, 1., vl), dl_)*(1. - .62*smoothstep(.007, .017, ax))) + vec3(-rl_, rl_, rl_)));
  c = mix(c, mix(c*vec3(.60, .44, .42)*mix(vec3(1.), vec3(1.12, 2.0, 2.6), uSoft)*.85*mix(1.,
      mix(.60, mix(1.08, 1.18, deep()), smoothstep(.15, 1., ul_)), uSoft)
      + c*vec3(.52, .16, .10)*uSoft*uSide*3.1*smoothstep(.20, .70, ul_),
      (c*vec3(1.08, .43, .34) + vec3(.050, .016, .010))*mix(LIP_FAR,
      mix(LIP_PALE, LIP_DEEP, deep()), uSoft)*roll_*(.86 + .12*smoothstep(.0, .35, vl)
      + mix(vec3(.75), vec3(.36, .42, .46), uSoft)*smoothstep(.55, .98, vl)), lo_*(1. - smoothstep(.0212, .0226, ax)))*fine, lp*.97);
  float yb2 = mix(mix(-.0750, -.0768, uSoft), bot - .0008, mix(pow(min(1., ax/.0215), 2.2), smoothstep(.0110, .0262, ax), uSoft));
  float under = uSoft*.92*smoothstep(bot + .0006, bot - .0008,
      l.y)*exp(-pow(max(0., -.0719 + .0006*smoothstep(.008, .024, ax) - l.y)/.0040, 2.))*(.72*(1. - smoothstep(.0080, .0225, ax))
      + .28*(1. - smoothstep(.0190, .0370, ax)))*step(l.z, -.05);
  gUnderLip = (1. - uSoft)*mix(.62, 1., smoothstep(bot - .0002, bot - .0026, l.y))*smoothstep(bot + .0006, bot - .0012, l.y)*smoothstep(yb2 - .0022, yb2
      + .0020, l.y)*(1. - smoothstep(mix(.0060, .0095, uSoft), mix(.0230, .0262, uSoft), ax))*step(l.z, -.06) + under;
}

/* Shade that shapes a face: under the cheekbone, by the eyes, at the corners of the mouth, under the jaw. And the places the light will ask for. */
void hollows() {
  vec3 l = hl;
  vec3 A = vec3(.0685, -.020, -.006), B = vec3(.040, -.056, -.068), q1 = vec3(ax, l.y, l.z) - A, bd = B - A;
  float cd = length(q1 - bd*clamp(dot(q1, bd)/dot(bd, bd), 0., 1.));
  float dk = mix(.04, .13, smoothstep(.064, .048, ax))*exp(-pow(cd/.0215, 2.))
      + .10*exp(-pow((ax - .068)/.018, 2.) - pow((l.y - .030)/.026, 2.))*smoothstep(.012, -.012, l.z);
#ifdef CLOSE
  dk += mix(.20, .06, uSoft)*exp(-pow((length(vec2((ax - .0157)/.0082, (l.y + .0277)/.0081)) - 1.)/.12, 2.))*smoothstep(.0160, .0202,
      ax)*smoothstep(-.0370, -.0310, l.y)*smoothstep(-.0190, -.0240, l.y)*step(l.z, -.072);
#endif
  dk += .50*exp(-pow((ax - .0265)/.0170, 2.) - pow((l.y - .0182)/.0044, 2.))*step(l.z, -.055)
      + mix(.50, .36, uSoft)*exp(-pow((ax - .0142)/.0060, 2.) - pow((l.y - .0130)/.0088, 2.))*step(l.z, -.06);
  dk += uSide*.30*exp(-pow(ax/.0165, 2.) - pow((l.y + .0722)/.0032, 2.))*step(l.z, -.06)
      + mix(.58, .64, uSoft)*exp(-pow((ax - mix(.0236, .0227, uSoft))/mix(.0036, .0042, uSoft), 2.)
      - pow((l.y + .0586 + .20*(ax - .0230))/mix(.0014, .0017, uSoft), 2.))*step(l.z, -.045);
  dk += .60*smoothstep(-.081, -.101, l.y)*smoothstep(-.02, -.05, l.z);
  {
    float kj = l.z + .004, uj = l.y + .071 - max(.5*kj, 1.7*kj);
    dk += .40*smoothstep(.032, .004, uj)*smoothstep(mix(-.004, -.014, uSoft), mix(.006, -.002, uSoft), uj)*smoothstep(.016, .040,
        ax)*smoothstep(-.004, -.020, l.z);
  }
  float lt = .03*exp(-pow((ax - .046)/.014, 2.) - pow((l.y + .0085)/.0065, 2.))*step(l.z, -.03)
      + .08*exp(-pow((ax - .022)/.018, 2.) - pow((l.y - .040)/.008, 2.))*step(l.z, -.05)
      + .09*exp(-pow(ax/.011, 2.) - pow((l.y + .094)/.008, 2.))*step(l.z, -.06);
  dk *= 1. - gBrow;
  c *= 1. + lt;
  c *= mix(vec3(1.), mix(vec3(.57, .46, .41), vec3(.5, .47, .44), uSoft), min(dk*HOLLOW.x, HOLLOW.y)*HOLLOW.z);
  float dp = .3*exp(-pow((ax - .0178)/.0060, 2.) - pow((l.y - .0128)/.0070, 2.))*step(l.z, -.06)
      + mix(.12, .26, uSoft)*exp(-pow((ax - .0330)/.0175, 2.) - pow((l.y - .0186 - .0010*(ax - .032)/.017)/.0044, 2.))*step(l.z, -.050)
      + .2*(1. + 1.2*uSoft*deep())*exp(-pow(ax/.0105, 2.) - pow((l.y - .0105)/.0085, 2.))*step(l.z, -.07);
  gPit = min(dp, .92)*(1. - gBrow);
#ifdef CLOSE
  gBelow = smoothstep(.036, .018, l.y);
  gInner = 1. - smoothstep(.019, .026, ax);
  gLower = smoothstep(.040, -.060, l.y);
  gJawSide = smoothstep(-.026, -.056, l.y)*smoothstep(.026, .046, ax)*smoothstep(.02, -.01, l.z);
  gThroat = smoothstep(-.088, -.112, l.y);
  gChin = smoothstep(-.086, -.118, l.y)*(1. - smoothstep(.012, .050, ax));
  gBridge = (1. - smoothstep(.0070 + .0070*smoothstep(-.010, -.026, l.y), .0125 + .0110*smoothstep(-.010, -.026, l.y), ax))*smoothstep(-.0385, -.0345,
      l.y)*smoothstep(.012, -.001, l.y)*step(l.z, -.084);
  gAside = smoothstep(.0115, .0165, ax);
  gForehead = smoothstep(.028, .042, l.y)*smoothstep(-.02, -.05, l.z);
  gMuzzle = max(smoothstep(-.0322, -.0350, l.y)*smoothstep(-.074, -.066, l.y)*(1. - smoothstep(.022, .034, ax)),
      min(1., 1.3*dab(vec2(ax, l.y), vec2(.0265, -.0298), vec2(.0042, .0056)))*smoothstep(.0225, .0245, ax))*step(l.z, -.06);
  gLift = (.30*exp(-pow((ax - .0205)/.0050, 2.) - pow((l.y + .0300)/.0070, 2.))*step(l.z, -.075)
      + .24*exp(-pow((ax - .0385)/.0135, 2.) - pow((l.y + .0190)/.0125, 2.)) + .22*exp(-pow((ax - .0520)/.0085, 2.) - pow((l.y - .0030)/.0110, 2.))
      + mix(.16, .12, uSoft)*exp(-pow((ax - .0300)/.0150, 2.) - pow((l.y + mix(.0062, .0035, uSoft))/mix(.0052, .0078, uSoft), 2.)))*step(l.z, -.03);
#endif
}

/* Under the tip of the nose, and its wings. */
void underNose() {
  vec3 l = hl;
  if (l.z < -.080 && ax < .0256 && l.y < -.0215 && l.y > -.0465) {
    float yc2 = -.0415 + .290*(sqrt(ax*ax + 4e-6) - .002), tr_ = min(ax, .0180) - .0036, rs_ = .195*(tr_ + sqrt(tr_*tr_ + 2.56e-6)), tb_ = l.z
        + .1030, wg_ = smoothstep(.0080, .0145, ax)*uSoft;
    float dy_ = l.y + .0346 + .0003*uSoft*(1. - smoothstep(.002, .012, ax)) - rs_ + .30*(l.z + .1115) - .15*(tb_ + sqrt(tb_*tb_ + 2.25e-6)),
        vl_ = mix(l.y + .0420 - .0108*smoothstep(.0, .0190, ax), l.y - yc2, uSoft);
    gWings = wg_*smoothstep(-.0840, -.0880, l.z);
    gUnderNose = mix(.86, .96, uSoft)*(1. - smoothstep(.0002, .0013, dy_))*smoothstep(-.0007, .0008 + .0010*(1. - uSoft),
        vl_)*smoothstep(mix(-.0860, -.0815, uSoft), mix(-.0915, -.0860, uSoft), l.z)*smoothstep(mix(.0240, .0234, uSoft), mix(.0205, .0208, uSoft),
        ax)*mix(step(l.z, -.0915)*step(l.y, -.027), 1., uSoft);
    c *= mix(vec3(1.), mix(vec3(.34, .26, .23), vec3(.34, .32, .31), uSoft), gUnderNose);
  }
}

/* The ear: dark folds, and thin skin between them that light comes through. From the road there is one hollow in it. */
void ear() {
  vec3 l = hl;
#ifndef CLOSE
  vec3 at = vec3(ax, l.yz) - EAR_AT;
  if (ax > .054 && dot(at, EAR_N) > -.0051 && abs(l.z - .0235) < .03 && abs(l.y + .003) < .039)
    c *= mix(vec3(.90, .82, .76), vec3(.26, .19, .165), .8*dab(vec2(dot(at, EAR_P), dot(at, EAR_Q)), vec2(.0005, -.0035), vec2(.0065, .0080)));
#else
  if (ax > .054 && abs(l.z - .0235) < .03 && l.y > -.042 && l.y < .036) {
    vec3 ev = vec3(ax, l.y, l.z) - EAR_AT;
    float e1 = dot(ev, EAR_P), e2 = dot(ev, EAR_Q), e3 = dot(ev, EAR_N), ro = length(vec2(e1/(EAR_W*(1. + EAR_T*clamp(e2/.031, -1., 1.))), e2/.031)),
        fo = foldAt(vec2(e1, e2))*smoothstep(-.0060, -.0042, e3),
        fr_ = mix(1., mix(1., smoothstep(1.08, .64, ro), smoothstep(-.0030, -.0115, e1)), uSoft);
    gEar = smoothstep(1.16, .98, ro)*smoothstep(-.0064, -.0042, e3);
    float ri_ = length(vec2((e1 - .0036*smoothstep(.0040, -.0080, e1))/(EAR_W*(1. + EAR_T*clamp(e2/.031, -1., 1.))), e2/.031)),
        in_ = smoothstep(.90, .74, ri_)*smoothstep(-.0150, -.0065, e2)*smoothstep(-.0060, -.0042, e3);
    vec2 li_ = earLit(vec2(e1, e2)), fl_ = (vec2(e1, e2) - vec2(.0010, -.0092))/vec2(.0066, .0040);
    /* The folds go dark toward their middle; between them light comes through thin skin. */
    c *= mix(vec3(1.), mix(vec3(.86, .84, .82), vec3(1.12, 1.06, .96), uSoft), smoothstep(1.30, .95, ro)*smoothstep(-.0060, -.0042, e3)*fr_);
    c *= mix(vec3(1.), mix(vec3(1.06, .97, .92), vec3(1.03, 1., .98), uSoft), smoothstep(1.02, .80, ro)*(1. - fo)*smoothstep(-.0060, -.0042, e3)*fr_);
    c *= mix(vec3(1.), mix(vec3(.26, .19, .165), vec3(.25, .232, .212), uSoft), fo);
    c *= mix(vec3(1.), vec3(.98, 1.17, 1.09), uSoft*(1. - fo)*in_*(1. - .75*li_.x));
    c *= exp2(-1.15*uSoft*smoothstep(.0140, .0235, e2)*smoothstep(.97, .86, ri_)*(1. - fo)*smoothstep(-.0060, -.0042, e3));
    c *= mix(vec3(1.), vec3(.62, .50, .45), uSoft*li_.y*(1. - fo)*smoothstep(-.0060, -.0042, e3));
    c *= mix(vec3(1.), vec3(1.30, 1.0, .84), uSoft*exp(-dot(fl_, fl_))*(1. - fo)*smoothstep(-.0060, -.0042, e3));
    c *= exp2(uSoft*(-.15 + .65*smoothstep(.002, .015, e2))*exp(-pow((ro - .76)/.16, 2.))*smoothstep(-.003, -.009, e1)*smoothstep(-.020, -.010,
        e2)*(1. - fo)*(1. - in_)*smoothstep(-.0060, -.0042, e3));
    /* Where it meets the head in front, and under the lobe. */
    c *= exp2(uSoft*.75*smoothstep(.78, .90, ro)*smoothstep(1.10, 1.02, ro)*smoothstep(-.002, .007, e1
        + .35*max(0., e2 - .012))*smoothstep(-.030, -.012, e2)*(1. - fo)*smoothstep(-.0060, -.0042, e3));
    c *= exp2(-uSoft*(-.24*exp(-pow((ro - 1.12)/.12, 2.))*smoothstep(-.004, -.012, e1)*smoothstep(-.018, -.008, e2)
        + .60*exp(-pow((ro - 1.09)/.08, 2.))*smoothstep(-.010, -.019, e2)));
    {
      vec2 e_ = vec2(e1, e2);
      float d1_ = min(seg2(e_, vec2(-.0170, .0085), vec2(-.0156, .0160), 0., 0.), seg2(e_, vec2(-.0156, .0160), vec2(-.0120, .0222), 0., 0.)),
          d2_ = seg2(e_, vec2(-.0084, .0165), vec2(-.0082, -.0015), 0., 0.);
      vec2 a_ = (e_ - vec2(.0030, -.0180))/vec2(.0050, .0062), b_ = (e_ - vec2(.0114, -.0155))/vec2(.0024, .0056),
          h_ = (e_ - vec2(.0106, .0050))/vec2(.0026, .0050), s_ = (e_ - vec2(.0000, .0050))/vec2(.0050, .0026);
      c *= exp2(uSoft*smoothstep(-.0060, -.0042, e3)*(vec3(.98, .76, .58)*exp(-pow(d1_/.0026, 2.))*smoothstep(1.10, .98, ro)
          - 1.15*exp(-pow(d2_/.0036, 2.))*(1. - .55*fo) - .85*exp(-dot(s_, s_))*(1. - .7*fo) + .62*exp(-dot(a_, a_)) - .55*exp(-dot(b_, b_))
          - .60*exp(-dot(h_, h_))));
      c *= exp2(uSoft*smoothstep(-.0060, -.0042, e3)*(.70*dab(e_, vec2(-.0015, .0085), vec2(.0060, .0018))
          - .70*dab(e_, vec2(.0045, .0125), vec2(.0060, .0024)) + 1.15*dab(e_, vec2(.0060, .0012), vec2(.0020, .0024))
          + 1.25*dab(e_, vec2(-.0060, -.0060), vec2(.0018, .0020)) + .70*dab(e_, vec2(-.0015, -.0032), vec2(.0042, .0018))
          - .70*dab(e_, vec2(-.0125, .0195), vec2(.0022, .0026))
          - 1.35*exp(-pow((ro - 1.005)/.055, 2.))*smoothstep(-.0175, -.0265, e2)*smoothstep(-.0120, -.0050, e1)
          + .22*dab(e_, vec2(-.0128, -.0245), vec2(.0034, .0040)))
          - uSoft*.26*exp(-pow(seg2(e_, vec2(-.0225, -.0090), vec2(-.0165, -.0240), 0., 0.)/.0050, 2.)));
    }
    gLift = max(gLift, .46*smoothstep(1.00, .88, ro)*smoothstep(-.0060, -.0042, e3)*fr_*(1. - .30*uSoft*in_));
  }
#endif
}

/* The jaw keeps the light off the neck: deepest right under it, gone by the collar. */
void jaw() {
  vec3 l = hl;
  float k = l.z + .004, ub = l.y + .071 - max(.5*k, 1.7*k);
  float m = smoothstep(.003, -.013, ub)*(1. - .50*smoothstep(-.012, -.062, ub))*smoothstep(.034, .004, l.z);
  c *= mix(vec3(1.), vec3(.60, .48, .45), m*.72);
#ifdef CLOSE
  gJawEdge = exp(-pow((ub - .001)/.0085, 2.))*smoothstep(-.085, -.055, l.z);
  gEar = max(gEar, smoothstep(.004, -.008, ub)*smoothstep(.034, .014, l.z)*(1. - gThroat));
  c *= mix(vec3(1.), vec3(.56, .58, .58), uSoft*uSide*3.1*smoothstep(.0, -.016, ub)*smoothstep(.030, -.020, l.z));
  c *= exp2(-uSoft*vec3(.95, .80, .80)*smoothstep(-.003, -.020, ub)*smoothstep(.002, -.026, l.z));
#endif
}

void nostrils() {
  vec3 l = hl;
  if (l.z < -.08) {
    float ns = length((vec3(ax, l.y, l.z) - vec3(.0112, -.0349, -.0982))/vec3(.0027, .0021, .0042));
    c *= mix(vec3(1.), mix(vec3(.62, .40, .32), vec3(1.), smoothstep(1.00, 1.70, ns)), 1. - uSoft);
    c = mix(c, uSkin*vec3(.17, .088, .070), uSoft*(1. - smoothstep(.80, 1.15, ns)));
    gDark = mix(.86, .25, uSoft)*(1. - smoothstep(1.00, 1.35, ns));
  }
}

#ifdef CLOSE
/* Beside the mouth the cheek turns away in one sweep, with no band over the corner. */
void besideMouth() {
  vec3 l = hl;
  if (uSoft > 0. && l.z < -.045 && l.y < -.026 && l.y > -.063 && ax > .008) {
    vec2 m_ = vec2(ax, l.y);
    c *= exp2(uSoft*(.40*dab(m_, vec2(.0245, -.0484), vec2(.0095, .0032)) - .34*dab(m_, vec2(.0300, -.0388), vec2(.0095, .0044))
        - .22*dab(m_, vec2(.0212, -.0561), vec2(.0035, .0024))));
  }
}
#endif

/* Blood shows where skin is thin: nose, cheeks, ears. The forehead is paler, the eye hollows darker. */
void blood() {
  vec3 l = hl;
  float warm = exp(-pow(ax/.0185, 2.) - pow((l.y + .026)/.014, 2.))*step(l.z, -.082)*.9
      + exp(-pow((ax - .044)/.019, 2.) - pow((l.y + .02)/.016, 2.))*.06 + smoothstep(.069, .078, ax)*mix(.20, .06, uSoft);
#ifdef CLOSE
  warm += uSoft*.75*exp(-pow(ax/.0115, 2.) - pow((l.y + .0020)/.0115, 2.))*step(l.z, -.080);
  warm += uSoft*(.62*exp(-pow((ax - .0198)/.0060, 2.) - pow((l.y + .0060)/.0110, 2.))*step(l.z, -.060));
  warm += uSoft*1.05*exp(-pow((ax - .0180)/.0062, 2.) - pow((l.y + .0275)/.0068, 2.))*step(l.z, -.074);
#endif
  c *= mix(vec3(1.), mix(vec3(1.04, .84, .79), vec3(1.05, .62, .48), uSoft), (1. - gHid)*min(1., warm)*(BLOOD + .4*uFeel.y)*(1. - uSoft*gUnderNose));
#ifdef CLOSE
  /* Lighter: over the lip, beside the mouth, under the eye. */
  c *= exp(uSoft*step(l.z, -.045)*(.42*exp(-pow((ax - .0125)/.0095, 2.) - pow((l.y + .0494)/.0046, 2.))
      + .10*exp(-pow(ax/.0060, 2.) - pow((l.y + .0485)/.0050, 2.)) + .20*exp(-pow(ax/.0130, 2.) - pow((l.y + .0795)/.0050, 2.))
      - .12*exp(-pow((ax - .0190)/.0055, 2.) - pow((l.y + .0262)/.0075, 2.)) + .15*exp(-pow((ax - .0300)/.0145, 2.) - pow((l.y + .0032)/.0080, 2.))));
#endif
}

#ifdef CLOSE
/* Small shifts in light and color, in stops, laid where a studio light would lay them. */
void studio() {
  vec3 l = hl;
  if (uSoft > .01 && l.z < .030) {
    float dn_ = deep();
    vec3 k_ = vec3(0.);
    k_ += .40*smoothstep(.030, .046, l.y)*smoothstep(-.030, -.060, l.z)*(1. - gHid)*(1. - .85*smoothstep(.018, .044, ax)*smoothstep(.046, .060, l.y));
    k_ += .40*exp(-pow((ax - .0500)/.0090, 2.) - pow((l.y - .0050)/.0080, 2.));
    k_ -= .36*exp(-pow((ax - .0480)/.0090, 2.) - pow((l.y + .0250)/.0125, 2.));
    k_ -= .32*exp(-pow((ax - .0590)/.0055, 2.) - pow((l.y + .0030)/.0085, 2.))*smoothstep(-.030, -.046, l.z);
    k_ -= .24*exp(-pow((ax - .0130)/.0115, 2.) - pow((l.y + .0915)/.0042, 2.))*step(l.z, -.05);
    k_ -= .30*exp(-pow(ax/.0130, 2.) - pow((l.y + .0752)/.0036, 2.))*step(l.z, -.05);
    k_ += 0.589*(1. - dn_)*exp(-pow(ax/.0190, 4.))*smoothstep(-.0575, -.0553, l.y)*smoothstep(-.0485, -.0535, l.y)*step(l.z, -.06);
    k_ -= 0.624*exp(-pow((ax - .0122)/.0030, 2.) - pow((l.y + .0378)/.0013, 2.))*step(l.z, -.085);
    k_ -= .72*exp(-pow((ax - .0266)/.0050, 2.) - pow((l.y + .0305)/.0072, 2.))*step(l.z, -.050);
    k_ -= vec3(.46, .56, .58)*(1. - .35*dn_)*smoothstep(.0085, .0112, ax)*(1.
        - smoothstep(mix(.0158, .0135, dn_), mix(.0212, .0180, dn_), ax))*smoothstep(.0110, .0020, l.y)*smoothstep(-.0222, -.0160,
        l.y)*step(l.z, -.066);
    k_ += .20*exp(-pow(ax/.0058, 2.))*smoothstep(.010, .004, l.y)*smoothstep(-.0300, -.0240, l.y)*step(l.z, -.085)*(1.
        - deep());
    k_ -= .26*exp(-pow((ax - .0200)/.0100, 2.) - pow((l.y + .0715)/.0040, 2.))*step(l.z, -.050);
    k_ += .26*exp(-pow((ax - .0430)/.0120, 2.) - pow((l.y - .0345)/.0050, 2.))*step(l.z, -.030)*(1. - gHid);
    k_ += (.10 + .18*dn_)*exp(-pow((ax - .0188)/.0045, 2.) - pow((l.y + .0258)/.0055, 2.))*step(l.z, -.082);
    k_ += .36*dn_*exp(-pow((ax - .0086)/.0026, 2.))*smoothstep(.006, -.004, l.y)*smoothstep(-.0340, -.0290, l.y)*step(l.z, -.085);
    k_ -= (.22 - .16*dn_)*exp(-pow((ax - .0068)/.0027, 2.))*smoothstep(.014, .006, l.y)*smoothstep(-.0310, -.0250, l.y)*step(l.z, -.078);
    k_ -= (.25 + .95*dn_)*exp(-pow(ax/.0085, 2.) - pow((l.y - .0110)/.0068, 2.))*step(l.z, -.070);
    k_ -= .50*dn_*exp(-pow(ax/.0090, 2.) - pow((l.y - .0030)/.0058, 2.))*step(l.z, -.070);
    k_ -= vec3(0., .13, .10)*dn_*exp(-pow(ax/.0080, 2.))*smoothstep(.006, -.006, l.y)*smoothstep(-.036, -.030, l.y)*step(l.z, -.080);
    k_ -= .60*(1. - smoothstep(.0150, .0250, ax))*exp(-pow((l.y + .0390)/.0030, 2.))*step(l.z, -.060);
    k_ -= vec3(0., .14, .16)*exp(-pow(ax/.0075, 2.))*smoothstep(.006, -.006, l.y)*smoothstep(-.036, -.030, l.y)*step(l.z, -.080);
    k_ -= vec3(0., .15, .13)*exp(-pow(ax/.0135, 2.) - pow((l.y + .0490)/.0060, 2.))*step(l.z, -.06);
    k_ -= vec3(0., .10, .08)*exp(-pow(ax/.0180, 2.) - pow((l.y + .0850)/.0070, 2.))*step(l.z, -.05);
    k_ += .34*smoothstep(-.0820, -.0920, l.y)*exp(-pow((ax - .0190)/.0110, 2.))*step(l.z, -.03);
    k_ -= .55*smoothstep(-.054, -.068, l.y)*smoothstep(-.100, -.084, l.y)*smoothstep(.044, .058, ax)*smoothstep(.012, -.004, l.z);
    k_ += vec3(0., .32, .54)*exp(-pow((ax - .0285)/.0145, 2.) - pow((l.y + .0655)/.0165, 2.));
    k_ += vec3(0., .18, .30)*exp(-pow((ax - .0235)/.0085, 2.) - pow((l.y + .0250)/.0150, 2.));
    k_ -= vec3(0., .11, .22)*exp(-pow((ax - .0670)/.0070, 2.) - pow(l.y/.0280, 2.))*smoothstep(.010, -.012, l.z);
#ifdef NIGHT
    k_ = .8*vec3(k_.x);
#endif
    c *= exp2(uSoft*k_);
  }
}
#endif

/* The dark line between the lips: how far the mouth is open. */
void parting() {
  vec3 l = hl;
#ifdef CLOSE
  gWarm = max(max((1. - smoothstep(.018, .030, ax))*smoothstep(-.048, -.040, l.y)*smoothstep(.010, -.008, l.y)*step(l.z, -.078),
      smoothstep(.066, .072, ax)*step(-.02, l.z)*mix(.8, .5, uSoft)), exp(-pow(ax/.0275, 4.) - pow((l.y + .0615)/.0110, 4.))*step(l.z, -.06));
#endif
  float shut_ = 1. - clamp((uFace.w - .004)*45., 0., 1.);
  gShut = shut_;
  float lw = mix(.00072, .0011*(1. - .60*pow(min(1., ax/.0245), 2.)), shut_)*mix(1., .25, smoothstep(.0165, .0240, ax));
  gDark = max(gDark, (1. - smoothstep(lw, lw + max(.0005, gPixel*.7),
      (l.y + .0607 - bow(ax))*(l.y + .0607 - bow(ax) > 0. ? 1. : -mix(1., 2.6, shut_))))*step(l.z, -.058)*step(l.y, -.05)*step(-.075, l.y)*(1.
      - smoothstep(.0170, .0236, ax)));
}

void face() {
  vec3 l = hl;
  float grain = .62 + .38*FINE(p.xy*1700. + p.z*900.)*near(.002) + .19*(1. - near(.002));
  lids();
  brows();
  scalp(grain);
  whiskers(grain);
  lips();
  hollows();
  underNose();
  ear();
  jaw();
  c *= mix(.3, 1., smoothstep(.10, .42, ao));
  nostrils();
  blood();
#ifdef CLOSE
  groove();
  besideMouth();
  studio();
#endif
  c *= mix(vec3(1.), mix(vec3(1.02, 1.03, 1.), vec3(1.035, 1.01, 1.01), uSoft), smoothstep(.04, .06, l.y));
  c *= 1. + .16*smoothstep(.030, .050, l.y)*smoothstep(-.02, -.05, l.z);
  c *= 1. - (1. - .75*uSoft)*vec3(.05, .08, .065)*exp(-pow((ax - .0285)/.015, 2.) - pow((l.y + .0015)/.0055, 2.))*step(l.z, -.06);
  parting();
  c = mix(c, min(mix(vec3(.105, .034, .027), vec3(.055, .016, .013), max(gShut, min(1., uFeel.y*2.))), c*vec3(.34, .24, .22)), gDark*.94);
  /* Sweat shows when it gets hard. */
  gRough -= .13*uFeel.y*smoothstep(-.02, .03, l.y + .6*t1);
  gRough = mix(mix(gRough, .62, smoothstep(.3, .6, t1)*step(l.y, -.05)), 1., gDark);
}

/* Eyes: they look down the road. From there: white, dark, and a light in it. */
void paintEye() {
  vec3 l = hl;
  vec2 at = vec2(l.x - side*.0309 - uEyes.x, l.y - .0091 - uEyes.y)*vec2(.95, 1.06);
  gRough = .55;
  gCoat = .04;
#ifndef CLOSE
  float e = (ax - .0315)/LID.x, r = length(at), lid = l.y - .0085 - mix(LID.y, -LID.z, uEyes.z)*(1. - .35*e*e*(1. - uEyes.z));
  c = mix(vec3(.480, .462, .466), vec3(.110, .168, .212), smoothstep(.0062, .0160, length(vec2(l.x - side*.0315, (l.y - .0105)*1.15))));
  c = mix(c, uIris*1.1, 1. - smoothstep(.0056, .0067 + gPixel, r));
  c = mix(c, vec3(.003), 1. - smoothstep(.0040, .0046 + gPixel, r));
  c += .95*(1. - smoothstep(.0003, .0018 + gPixel, length(at - vec2(.0035*uCatch, .0018))));
  c = mix(c*(.42 + .58*smoothstep(.0, -.0050, lid)), uSkin*vec3(.60, .49, .455), step(.01, uEyes.z)*step(0., lid));
#else
  {
    // From the side the clear front of the eye bends the iris toward whoever is looking.
    vec3 a1 = dFdx(hl), a2 = dFdy(hl), a3 = cross(a1, a2), b1 = dFdx(-vViewPosition), b2 = dFdy(-vViewPosition), b3 = cross(b1, b2),
        ev = normalize(vViewPosition);
    vec3 k1 = cross(b2, b3);
    float dt = dot(b1, k1);
    float ex = clamp((dot(ev, k1)*a1.x + dot(ev, cross(b3, b1))*a2.x + dot(ev, b3)*a3.x)/(abs(dt) > 1e-24 ? dt : 1e-24), -1., 1.);
    at.x -= ex*abs(ex)*.0046*near(.004)*(1. - 1.2*smoothstep(.62, .95, abs(ex)));
  }
  float r = length(at), g = atan(at.y, at.x);
  float fib = nz(vec2(g*11., r*420.))*.6 + nz(vec2(g*24., r*900.))*.4;
  vec3 ic = mix(vec3(lum(uIris)), uIris, .74), iris = ic*(1.45 + .55*(fib - .5))*mix(1.20, .82, smoothstep(.0044, .0064, r))*mix(1., 1.70,
      smoothstep(.0015, -.0060, at.y));
  c = mix(mix(vec3(.480, .462, .466), vec3(.415, .428, .452), uSoft), vec3(.110, .168, .212),
      smoothstep(.0062, .0160, length(vec2(l.x - side*.0315, (l.y - .0105)*1.15))));
  c = mix(c, ic*.30 + .004, 1. - smoothstep(.0061, .0069 + gPixel, r));
  c = mix(c, iris, 1. - smoothstep(.0054, .0063 + gPixel, r));
  c = mix(c, vec3(.003), 1. - smoothstep(.0040, .0046 + gPixel, r));
  c += vec3(.95)*(1. - smoothstep(.0003, .0018 + gPixel, length(at - vec2(.0035*uCatch, .0018))));
  gSocket = .62;
  float e = (ax - .0315)/LID.x, lid = mix(LID.y + .0006, -(LID.z + .0003), uEyes.z)*(1. - .35*e*e*(1. - uEyes.z)), v = l.y - .0085 - .001*e - lid;
  c *= .42 + .58*smoothstep(.0, -.0050, v);
  {
    float k = max(0., 1. - e*e), vv = l.y - .0085 - .0012*e, ed_ = vv - LID.y*pow(k, .62);
    c = mix(c, vec3(.006), smoothstep(-.0004 - .0014*smoothstep(-.30, -.88, e) - gPixel, -.0002 - .0014*smoothstep(-.30, -.88, e) + gPixel*.5, ed_)*step(0.,
        vv + .0012));
    float bl_ = 1. - smoothstep(.010, .030, c.r);
    gRough = mix(gRough, 1., bl_*step(0., vv - .001));
    gCoat *= 1. - bl_*step(0., vv - .001);
  }
  if (uEyes.z > .01) {
    float on = st(0., v);
    c = mix(c, uSkin*vec3(.60, .49, .455), on);
    c = mix(c, vec3(.012, .008, .006), (1. - smoothstep(.0006, .0014 + gPixel, abs(v)))*.95);
    gCoat *= 1. - on;
    gRough = mix(gRough, .5, on);
    gFuzz = .22*on;
  }
#endif
}

void paintTeeth() {
  c = vec3(.50, .46, .40)*smoothstep(.019, .008, ax);
  c *= 1. - .5*near(.002)*(1. - smoothstep(.0, .0007, abs(fract(ax*125. + .5) - .5)/125.));
  gRough = .75;
}
