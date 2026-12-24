/** Shader code every part of the world shares: noise, the sky's color, distance haze. */
export const GLSL_NOISE = `
float h21(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }`
export const GLSL_SKY = `
uniform vec3 uSun,uZenith,uHorizon,uGlow; uniform float uHaze;
vec3 skyBase(vec3 d){
  float h=max(d.y,0.); vec3 c=mix(uHorizon,uZenith,1.-exp(-h*3.6));
  float m=max(dot(d,uSun),0.);
  return c+uGlow*(pow(m,5.)*.26+pow(m,40.)*.5)*exp(-h*2.2);
}
vec3 haze(vec3 c, vec3 rel){
  float d=length(rel); vec3 v=rel/max(d,.001);
  float f=1.-exp(-pow(d/uHaze,1.15)*mix(1.,.45,smoothstep(0.,.16,v.y)));
  return mix(c, skyBase(normalize(vec3(v.x,max(v.y,0.)*.6+.015,v.z))), f);
}`
