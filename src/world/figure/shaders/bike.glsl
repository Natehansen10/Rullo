/* The bike. */
void paintFrame() {
  c = uBike;
  vec2 y = p.yz;
  vec2 A = vec2(.283, -.008), dv = normalize(vec2(.77, -.418) - A);
  float s = dot(y - A, dv), v = dot(y - A, vec2(-dv.y, dv.x));
  // Colored toes: the fork's feet and the tail, cut at an angle, each with a thin line before it.
  float fo = .6 - p.y + (p.z + .5)*.5, onF = step(p.z, -.465)*step(p.y, .7), re = p.z - .235 - (p.y - .4)*.12, onR = step(.12, p.z)*step(p.y, .68);
  float dip = max(st(.0, fo)*onF, st(.0, re)*onR), dl = max(band(-.012, -.006, fo)*onF, band(-.012, -.006, re)*onR);
  c = mix(c, uAccent, dip);
  c = mix(c, uStripe, dl);
  // The big name on the down tube.
  float wl = .262, off = s - .335, U = side > 0. ? off/wl + .5 : .5 - off/wl;
  float w = word(vec2(U, v/(wl*.323) + .5), wl)*step(.004, ax)*step(p.y, .74)*step(.05, s);
  vec3 inkOn = lum(uBike) > .28 ? INK*1.4 : vec3(.82, .79, .72);
  c = mix(c, inkOn, w);
  /* And small on the top tube. */
  float sw = .07, tz = p.z + .12, ty = p.y - .8165 - (-p.z - .12)*.103;
  float w3 = word(vec2((side > 0. ? -tz : tz)/sw + .5, ty/(sw*.323) + .5), sw)*step(.002, ax);
  c = mix(c, inkOn, w3*step(.76, p.y));
  /* Where the fork meets the head tube, and flakes in the paint. */
  float seam = lineAt(0., .0008, (p.y - .7295)*.943 - (p.z + .4425)*.334)*step(p.z, -.4);
  c *= 1. - .8*seam;
  float fl = nz(p.yz*2600.)*nz(p.xy*2600.);
  c += c*fl*.12*near(.002);
  gRough = .24;
  gCoat = 1.;
}

void paintCarbon() {
  vec2 w = vec2(p.x + p.y, p.z + p.y)*340.;
  float wv = step(.5, fract(w.x*.5 + floor(w.y)*.5));
  c = vec3(.02, .021, .024)*(1. + .35*wv*near(.006));
  gRough = .34;
  gCoat = .5;
}

void paintTire() {
  float r = length(p.yz), g = atan(p.z, p.y);
  c = vec3(.017, .017, .018);
  float wall = t1*(1. - st(.0, r - .335));
  c = mix(c, vec3(.36, .2, .09), wall*uTan);
  gBump += (1. - t1)*near(.006)*(1. - uSpin)*.0004*step(.5, fract(g*90. + abs(p.x)*160.));
  gRough = .86;
}

void paintRim() {
  float r = length(p.yz), g = atan(-p.z, p.y);
  c = vec3(.017, .018, .02);
  vec2 wv = vec2(g*48., r*300.);
  c *= 1. + .3*step(.5, fract(wv.x + floor(wv.y)*.5))*near(.008)*(1. - uSpin);
  float dir = side > 0. ? 1. : -1., mid = .291, hgt = .031, len = hgt*3.1;
  float k = mod(g*dir + 3.14159, 2.0944) - 1.0472, w = word(vec2(k*mid/len + .5, (r - mid)/hgt + .5), len);
  /* At speed the names melt into one faint ring. */
  w = mix(w, .018*(1. - smoothstep(.25, .5, abs(r - mid)/hgt)), smoothstep(.0, .5, uSpin));
  c = mix(c, vec3(.8, .77, .7), w*.95);
  gRough = .42;
  gCoat = .4;
}

/* Bar tape, wound round and round. */
void paintTape() {
  float wr = t1*22.;
  float gv = fract(wr + atan(p.x - .21*side, .03)*.1);
  c = INK*1.25*(.8 + .35*smoothstep(0., .35, gv));
  gBump += .0009*smoothstep(0., .3, gv)*(1. - smoothstep(.9, 1., gv));
  float dots = 1. - smoothstep(.2, .36, length(fract(vec2(t1*150., p.x*330. + p.y*330.)) - .5));
  c *= 1. - .5*dots*near(.005);
  gRough = .78;
}

/* A brake disc and its holes. */
void paintRotor() {
  float r = length(p.yz), g = atan(p.z, p.y);
  c = vec3(.34, .34, .35);
  float h = 0.;
  for (float i = 0.; i < 3.; i++) {
    float gg = g*11.46 + i*.33;
    h = max(h, 1. - smoothstep(.12, .2, length(vec2((fract(gg) - .5)*.0871*r/.0145*2., fract(r*210. + i*.33) - .5))));
  }
  c = mix(c, vec3(.02), h*near(.006)*(1. - uSpin));
  gRough = .44;
  gMetal = .55;
}

void paintBottle() {
  c = mix(uTrim, vec3(.85), .4);
  if (lum(uTrim) < .2) c = vec3(.75);
  float h = p.y;
  c = mix(c, uJersey, 1. - st(.462, h));
  c = mix(c, uStripe, band(.4655, .4695, h));
  gRough = .42;
  gCoat = .15;
}

/* The tail light. */
void paintLight() { c = vec3(.5, .02, .015); gRough = .25; gCoat = .5; gGlow = vec3(3.2, .1, .04); }
void paintSaddle() {
  c = INK*1.3;
  float k = 1. - smoothstep(.2, .38, length(fract(vec2(p.x, p.z)*140.) - .5));
  c *= 1. - .45*k*near(.008);
  gRough = .6;
}

void paintDark() { c = vec3(.024, .025, .028); gRough = .34; gMetal = .35; gCoat = .25; }
/* The chain is one band. t1 runs along it, t2 across: its links are drawn, and they move. */
void paintChain() {
  float k = t1*112. + uChain, h = fract(k) - .5, up = (t2 - .5)*2.;
  float outer = step(1., mod(k, 2.));
  float body = .62 - .3*cos(h*6.2832);
  float w = smoothstep(0., .18, body + .35 - abs(up));
  float pin = 1. - smoothstep(.1, .2, length(vec2(abs(h) - .5, up*.36)));
  c = mix(vec3(.02), vec3(.6, .61, .62)*(.72 + .28*outer), w);
  c = mix(c, vec3(.8), pin*near(.02));
  c = mix(vec3(.3), c, near(.02));
  gRough = .35;
  gMetal = .5;
}
