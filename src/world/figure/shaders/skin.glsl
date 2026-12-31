/* Skin, on the body and under a short sock. The face has its own file, which only the skin's shader carries. */
void paintSkin() {
  c = uSkin*vec3(.77, .75, .735);
  float m = nz(p.yz*90.)*.5 + nz(p.xy*210.)*.5;
  c *= p.y > 1.4 ? .972 + .056*m : .94 + .12*m;
  bool hand = p.y < 1.05 && p.z < -.55;
  float red = hand ? min(t1, 1.)*.42 : t1;
  c = mix(c, c*vec3(1.05, .78, .7), red*.7);
  gRough = .52 + .1*m;
#ifdef FACE
  if (hand) knuckles();
  if (uGrow.w < .5 && p.y > .96 && p.y < 1.2 && p.z < -.45) {
    /* Bare hands: the sleeve still shades the arm. */
    float cuff = dot(a - ELBOW, FORE_S);
    if (cuff < .245) ao *= mix(.42, 1., smoothstep(.0005, .0095, .2268 - cuff));
  }
  if (p.y > 1.4 && p.z < -.12 && abs(p.x) < .1) face();
#endif
  gBump = (nz(p.yz*700.) + nz(p.xy*700.))*(p.y > 1.4 ? .000018 : .00004) + gGroove;
  gFuzz = .22*(1. - gHid);
}
