/*
 * The landscape at night is dark unless it faces the sky. A rider lit that way loses his face, so he gets his own light:
 * a cool one from the moon's side, a soft one from where you stand, and the sky from above. Colors stay true.
 * D: the surface's own color.
 */
vec3 moonlight(vec3 D, vec3 normal) {
  vec3 S;
  vec3 Nw = (vec4(normal, 0.)*viewMatrix).xyz, vw = normalize(vRel);
  int part = int(vTint.x + .5);
  float flesh = part == 0 || part == 24 ? 1. - gHid : 0., hairy = max(gHair > .01 ? 1. : 0., gHid);
  vec3 key = uKey;
  float ndl = dot(Nw, key), wrap = clamp((ndl + .4)/1.4, 0., 1.);
  wrap *= wrap*(1.6 - .6*wrap);
  wrap *= mix(1., .4 + .6*gShade, smoothstep(0., .3, ndl));
  float eye_ = max(dot(Nw, -vw), 0.);
  float k = .055 + .055*(Nw.y*.5 + .5) + .25*wrap + .075*eye_;
  k *= mix(.25 + .75*gAO, mix(.34, 1., gAO), flesh);
  float only = part == 0 ? 1. - gHid : 0., dark = only*(1. - smoothstep(.015, .30, lum(uSkin)));
  k *= 1. + (.22 + .34*dark)*uSoft + .26*flesh + .45*hairy + (1.75*dark + 1.7*only*(1. - smoothstep(.030, .075, lum(uSkin))))*(1. - gDark);
  if (part == 24) k *= 1.45;
  S = D*k*mix(mix(vec3(.90, .97, 1.10), vec3(1.01, .955, .99), hairy), vec3(.99, .985, 1.01), flesh);
  /* Light goes a little way into skin, so its shadows stay warm. */
  S += flesh*D*vec3(.05, .012, .004)*(1. - wrap)*gAO;
  vec3 Hv = normalize(key - vw);
  float gl = (1. - gRough);
  S += vec3(.55, .66, .86)*pow(max(dot(Nw, Hv), 0.), mix(14., 90., gl))*gl*gl*.34*gAO*gAO*(flesh > .5 ? .55 + .5*dark : 1.
      - .75*hairy*uGrow.z)*(part == 28 ? 0. : 1.);
  S += vec3(.55, .66, .86)*gCoat*pow(max(dot(reflect(vw, Nw), key), 0.), 60.)*.5*gAO;
  float rim = pow(1. - eye_, 3.2)*gAO*gAO;
  S += (vec3(.07, .105, .16) + uZone*.16)*rim*(.16 + .5*dot(D, vec3(.6)))*(1. - .45*flesh)*max(.35, Nw.y + .55);
  /* Moonlight runs along the strands and catches the outline, so dark hair and beards keep their shape. */
  if (hairy > .5) {
    float hue = smoothstep(.004, .05, lum(uHair));
    vec3 mo = mix(mix(vec3(.44, .49, .58), vec3(.56, .59, .66), gBeard), vec3(.34) + uHair*3.2/max(.05, lum(uHair)*3.2 + .05)*lum(uHair)*2.6,
        hue*.62);
    float up_ = clamp(Nw.y*.6 + .55, 0., 1.), side_ = mix(1., gShade, .6)*smoothstep(-.45, .55, ndl);
    S += mo*pow(1. - eye_, 2.1)*(.018 + .052*side_)*up_*mix(.35, 1., gAO)*(1. - .35*gBeard);
    if (dot(gStrand, gStrand) > .5) {
      vec3 T = normalize((vec4(gStrand, 0.)*viewMatrix).xyz + Nw*(gBump*900. - .12));
      float a1 = dot(T, Hv), a2 = dot(T, vw);
      S += mix(mo, mo*.4 + uHair*1.6, mix(.35, .75, hue))*gHair*gAO*(side_*pow(max(0., 1. - a1*a1), mix(34., 9., gBeard))*mix(.074, .044, gBeard)
          + up_*pow(max(0., 1. - a2*a2), 7.)*mix(.020, .013, gBeard));
    }
  }
  /* Moonlight is cool and takes some of the color out of skin, more so out of dark skin. */
  if (only > 0.) S = mix(S, mix(vec3(dot(S, vec3(.3, .6, .1))), S, mix(.92, .78, dark))*vec3(.965, 1., 1.055), only);
  /* The night view lets bright things glow. Skin and cloth stay just under that. */
  { float m = max(S.r, max(S.g, S.b)); if (m > .15) S *= (.15 + .105*(1. - exp(-(m - .15)/.105)))/m; }
  return S;
}
