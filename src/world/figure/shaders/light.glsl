/*
 * Light on him: bumps and strands turn the surface, his own shadow falls on him, and each surface gives the light back
 * its own way. What comes on top is in day.glsl or night.glsl.
 */
/* The rider's own shadow falls on him from a map that holds nothing else, about 2 mm to a dot. */
uniform highp sampler2DShadow uOwn;
uniform mat4 uOwnM;
uniform vec3 uOwnO;
/* How much sun arrives here, the same as a color (a shadow's edge on skin is warm), how softly it turns away, how wide the shadow's edge is. */
float gShade = 1., gSoft = 0., gWide = 1.;
vec3 gTone = vec3(1.);
float shadeAt(vec3 rel, vec3 n, float up) {
  vec3 c = (uOwnM*vec4(rel + uOwnO + n*up, 1.)).xyz*.5 + .5;
  if (any(lessThan(c.xy, vec2(.01))) || any(greaterThan(c.xy, vec2(.99)))) return 1.;
  float s = 0.;
  float w = 1.3/800.*gWide;
  if (gWide > 1.01) {
    float j1 = fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))),
        j2 = fract(52.9829189*fract(dot(gl_FragCoord.yx, vec2(.06711056, .00583715)) + .37));
    c.xy += (vec2(j1, j2) - .5)*w;
  }
  s += 1.0*textureLod(uOwn, vec3(c.xy + vec2(-1.0, -1.0)*w, c.z), 0.);
  s += 1.0*textureLod(uOwn, vec3(c.xy + vec2(1.0, -1.0)*w, c.z), 0.);
  s += 1.0*textureLod(uOwn, vec3(c.xy + vec2(-1.0, 1.0)*w, c.z), 0.);
  s += 1.0*textureLod(uOwn, vec3(c.xy + vec2(1.0, 1.0)*w, c.z), 0.);
  if (uSoft < .01) { if (s < .01) return 0.; if (s > 3.99) return 1.; }
  s += 2.0*textureLod(uOwn, vec3(c.xy + vec2(-1.0, 0.0)*w, c.z), 0.);
  s += 2.0*textureLod(uOwn, vec3(c.xy + vec2(1.0, 0.0)*w, c.z), 0.);
  s += 2.0*textureLod(uOwn, vec3(c.xy + vec2(0.0, -1.0)*w, c.z), 0.);
  s += 2.0*textureLod(uOwn, vec3(c.xy + vec2(0.0, 1.0)*w, c.z), 0.);
  s += 4.0*textureLod(uOwn, vec3(c.xy + vec2(0.0, 0.0)*w, c.z), 0.);
  return s/16.;
}
/* Sunlight on skin rolls off slowly before it turns away, so no line runs down the face where it ends. */
float roll(float x) {
  /* On a face the light fades in; it does not switch on along a line. */
  x = mix(clamp(x, 0., 1.), min(1., .5*(x + sqrt(x*x + .026))), uSoft*(gHair > .01 ? 0. : 1.));
  return mix(x, x*x*(1.72 - .72*x), gSoft);
}

/* The sun lights the land. Him it lights too, until someone looks at his face: then the light comes from where a portrait needs it. */
void aim(inout IncidentLight light, vec3 sun) {
  light.direction = normalize((viewMatrix*vec4(uKey, 0.)).xyz);
  light.color = mix(light.color, sun*vec3(.42, .563, .521), uSoft)*gTone;
}

/* Turns the surface by its bumps, which are too low to see from the road, and finds its shade. */
void turn(inout vec3 normal, float faceDirection) {
#if defined(CLOSE) || defined(HAIR)
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx);
  float det = dot(sx, r1)*faceDirection;
#endif
#ifdef HAIR
  if (gHair > .01) { vec3 tt = dFdx(gAlong)*r1 + dFdy(gAlong)*r2; gStrand = tt*sign(det)/max(length(tt), 1e-9); }
#endif
#ifdef CLOSE
  normal = normalize(abs(det)*normal - sign(det)*(dFdx(gBump)*r1 + dFdy(gBump)*r2));
#endif
  if (gLift*uSoft > .001) normal = normalize(normal + gLift*uSoft*(viewMatrix*vec4(uKey, 0.)).xyz);
  vec3 Nw = (vec4(normal, 0.)*viewMatrix).xyz;
  float fl = clamp(gFuzz*4.5, 0., 1.);
  gSoft = max(fl, gHair > .01 ? .6 : .4*(1. - max(gMetal, min(1., gCoat*2.))))*(1. - .85*uSoft*step(gHair, .01)*gBelow);
  if (dot(Nw, uKey) > 0.) {
    float cl_ = step(fl, .7)*step(gHair, .01)*step(.5, vTint.x)*uSoft;
    gWide = 1. + 4.5*cl_;
    gShade = mix(shadeAt(vRel, Nw, gHair > .01 ? .012 : gCollar < .03 ? mix(.020, .004, smoothstep(.002, .026, gCollar)) : .004), 1., .72*gOpen);
    if (gHair < .01) gShade = mix(1., gShade, smoothstep(.03, .24, dot(Nw, uKey))*(1. - .36*cl_));
  }
  if (gCollar < .03) gShade *= smoothstep(-.020, .012, gCollar);
  gShade *= 1. - .8*gSocket*uSoft*mix(1., .45, gInner*smoothstep(.2, .8, dot(Nw, uKey)));
  gShade *= 1. - .42*gJawSide*uSoft;
  gShade = mix(gShade, 1., uSoft*max(max(.8*gMuzzle, max(.84*gForehead, .85*gEar)), min(1., gLift*1.3)));
  gTone = mix(vec3(gShade), vec3(pow(gShade, mix(.84, .93, uSoft)), gShade, gShade), fl);
}

/* What lies deep gets less of the sky, and nothing shines so hard that the glow spreads over the picture. */
void settle(inout ReflectedLight r) {
  r.indirectDiffuse *= mix(vec3(1.), vec3(.84, 1.05, 1.09), uSoft*step(gHair, .01))*gAO*mix(1., 1.3, uSoft);
  r.directDiffuse *= mix(1., gAO, mix(.55, .1, uSoft));
  r.directSpecular *= gAO*(gHair > .01 ? .32 : 1.)*(1. - gDark);
  r.directSpecular /= 1. + dot(r.directSpecular, vec3(.33))*(1.2 + 3.*gMetal);
}
