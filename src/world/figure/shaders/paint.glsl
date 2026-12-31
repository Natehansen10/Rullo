/*
 * One point of the rider or the bike: where it is, who paints it, and what every paint shares. PAINTS is the list of
 * paints in this shader (paint.ts).
 */
void paint(inout vec4 diffuseColor) {
  gPixel = sqrt(length(dFdx(vRest))*length(dFdy(vRest))) + 1e-6;
  gAcross = fwidth(vTint.z);
  vec3 flat_ = cross(dFdx(vViewPosition), dFdy(vViewPosition));
  gSquare = abs(dot(flat_, normalize(vViewPosition)))/max(length(flat_), 1e-12);
  q = int(vTint.x + .5);
  p = vRest;
  hl = toH(p);
  ax = abs(p.x);
  side = sign(p.x);
  a = vec3(ax, p.yz);
  ao = vTint.y;
  t1 = vTint.z;
  t2 = vTint.w;
  c = vec3(.5);
  /* Above a short sock there is skin. */
  if (q == 3 && dot(a - SHIN_A, SHIN_S) < uSockTop) q = 0;
#ifdef FACE
  if (q == 0 && p.y > 1.35) openness();
#endif
  /* Something on the head shades what is under it. */
  if (uCap > .5 && p.y > 1.35 && (q == 0 || q == 9 || (q >= 40 && q < 56))) ao *= mix(1., .45, smoothstep(.022, .050, hl.y));
  PAINTS
  gAO = mix(1., ao + gOpen*max(0., .88 - ao), q == 0 ? .84 : .95);
  if (q == 0) gAO *= 1. - .7*gDark;
#ifdef HAIR
  gAlong = q >= 40 ? t2*6. : q == 29 ? hl.y*8. : t2 > .5 ? -hl.y*8. : acos(clamp(dot(normalize(hl - vec3(0., .03, .012)), uPole), -1., 1.));
  if (gSolid < .06) discard;
#endif
  diffuseColor = vec4(c, gSolid);
}
