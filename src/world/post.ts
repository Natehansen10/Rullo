/** The last step of a picture: bloom, sun shafts, tone and grain. Small on purpose: a quarter-size blur and one final pass. */
import * as THREE from 'three'
import type { Daylight } from '../lib/daylight'

const VERT = 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }'

export class Post {
  exposure = 1
  readonly sun = new THREE.Vector3(0.5, 0.5, 0)
  shafts = 0
  bloom = 0.5
  /** Which part of the picture this is: where it begins, and its size, as shares of the whole. A picture is a little darker toward its corners. */
  readonly part = new THREE.Vector4(0, 0, 1, 1)
  private readonly full: THREE.WebGLRenderTarget
  private readonly small: THREE.WebGLRenderTarget[]
  private readonly quad: THREE.Mesh
  private readonly scene = new THREE.Scene()
  private readonly cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private readonly pick: THREE.ShaderMaterial
  private readonly blur: THREE.ShaderMaterial
  private readonly beam: THREE.ShaderMaterial
  private readonly last: THREE.ShaderMaterial
  private readonly rays: THREE.WebGLRenderTarget

  constructor(private readonly r: THREE.WebGLRenderer, look: Daylight) {
    const rt = (o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false, ...o })
    // Half the memory of half floats, which is what slows a graphics chip that shares the computer's memory.
    this.full = rt({ type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, samples: 4, depthBuffer: true, resolveDepthBuffer: false })
    this.small = [rt(), rt(), rt(), rt()]
    this.rays = rt()
    const mat = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false })
    this.pick = mat(
      `varying vec2 vUv; uniform sampler2D t; uniform float cut; void main(){ vec3 c=min(texture2D(t,vUv).rgb,vec3(12.)); float l=max(c.r,max(c.g,c.b)); gl_FragColor=vec4(c*smoothstep(cut,cut*2.4,l),1.); }`,
      { t: { value: null }, cut: { value: look === 'night' ? 0.28 : 1.25 } },
    )
    this.blur = mat(
      `varying vec2 vUv; uniform sampler2D t; uniform vec2 d; void main(){ vec3 c=vec3(0.); float w=0.; for(int i=-6;i<=6;i++){ float k=exp(-float(i*i)/14.); c+=texture2D(t,vUv+d*float(i)).rgb*k; w+=k; } gl_FragColor=vec4(c/w,1.); }`,
      { t: { value: null }, d: { value: new THREE.Vector2() } },
    )
    // The sun's light dragged outward, at a quarter of the size: soft anyway, and 40 looks per pixel is a lot at full size.
    this.beam = mat(
      `varying vec2 vUv; uniform sampler2D t; uniform vec3 sun; float h(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
      void main(){ vec2 d=(sun.xy-vUv)/40.; vec2 p=vUv+d*h(gl_FragCoord.xy); vec3 s=vec3(0.); float w=1.; for(int i=0;i<40;i++){ s+=texture2D(t,p).rgb*w; w*=.965; p+=d; } gl_FragColor=vec4(s/40.,1.); }`,
      { t: { value: null }, sun: { value: this.sun } },
    )
    this.last = mat(
      `varying vec2 vUv; uniform sampler2D t,b1,b2,rays; uniform float ex,bloom,shafts,time,sharp,steps; uniform vec2 px; uniform vec4 part;
      float h(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
      vec3 aces(vec3 v){ mat3 a=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777), b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602); v=a*v; v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081); return clamp(b*v,0.,1.); }
      vec3 srgb(vec3 c){ return mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c)); }
      vec3 tm(vec3 c){ return c/(1.+max(c.r,max(c.g,c.b))); }
      /* Drawn smaller than the screen: sharpen on the way up, never past what the neighbors hold, so edges get no halo. */
      vec3 crisp(){ vec3 e=tm(texture2D(t,vUv).rgb); if(sharp<=0.) return texture2D(t,vUv).rgb;
        vec3 a=tm(texture2D(t,vUv+vec2(px.x,0.)).rgb), b=tm(texture2D(t,vUv-vec2(px.x,0.)).rgb), c=tm(texture2D(t,vUv+vec2(0.,px.y)).rgb), d=tm(texture2D(t,vUv-vec2(0.,px.y)).rgb);
        vec3 lo=min(e,min(min(a,b),min(c,d))), hi=max(e,max(max(a,b),max(c,d)));
        vec3 o=clamp(e+(e*4.-a-b-c-d)*sharp,lo,hi); return o/max(1.-max(o.r,max(o.g,o.b)),1e-3); }
      float lum(vec3 c){ return dot(c,vec3(.299,.587,.114)); }
      vec3 look(vec2 o){ return tm(texture2D(t,vUv+o*px).rgb); }
      /* Drawn with one sample a pixel, an edge comes in steps. Where the brightness jumps this mixes along the edge, never across it. The way is that of FXAA (for consoles), by Timothy Lottes, written anew. Sharpened in the same go. */
      vec3 even(){ vec3 e=look(vec2(0.)), a=look(vec2(-.5,-.5)), b=look(vec2(.5,-.5)), c=look(vec2(-.5,.5)), d=look(vec2(.5,.5)), o=e;
        float la=lum(a), lb=lum(b), lc=lum(c), ld=lum(d), le=lum(e), lo=min(le,min(min(la,lb),min(lc,ld))), hi=max(le,max(max(la,lb),max(lc,ld)));
        if(hi-lo>max(.015,hi*.1)){ vec2 w=vec2(la+lb-lc-ld,lb+ld-la-lc); w/=max(length(w),1e-5);
          vec3 n=(look(w*.5)+look(-w*.5))*.5; vec2 f=clamp(w/max(min(abs(w.x),abs(w.y))*8.,1e-3),-2.,2.)*2.;
          vec3 m=n*.5+(look(f)+look(-f))*.25; float l=lum(m); o=l<lo||l>hi?n:m; }
        o=clamp(o+(o-(a+b+c+d)*.25)*sharp*2.,min(e,min(min(a,b),min(c,d))),max(e,max(max(a,b),max(c,d))));
        return o/max(1.-max(o.r,max(o.g,o.b)),1e-3); }
      void main(){ vec3 c=steps>0.?even():crisp();
        c+=(texture2D(b1,vUv).rgb*.6+texture2D(b2,vUv).rgb*.7)*bloom;
        if(shafts>0.) c+=texture2D(rays,vUv).rgb*shafts;
        vec2 q=part.xy+vUv*part.zw-.5; c*=1.-dot(q,q)*.55; c=srgb(aces(c*ex/.6)); c+=(h(gl_FragCoord.xy+fract(time)*91.)-.5)*.012;
        gl_FragColor=vec4(c,1.); }`,
      {
        t: { value: null },
        b1: { value: null },
        b2: { value: null },
        ex: { value: 1 },
        bloom: { value: 0 },
        shafts: { value: 0 },
        time: { value: 0 },
        sharp: { value: 0 },
        steps: { value: 0 },
        px: { value: new THREE.Vector2() },
        part: { value: this.part },
        rays: { value: null },
      },
    )
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.last)
    this.quad.frustumCulled = false
    this.scene.add(this.quad)
  }

  /** w, h: what is drawn. up: how many times larger the screen is. */
  resize(w: number, h: number, samples: number, up: number): void {
    if (this.full.samples !== samples) {
      this.full.samples = samples
      this.full.dispose()
    }
    this.full.setSize(w, h)
    this.last.uniforms.px.value.set(1 / w, 1 / h)
    this.last.uniforms.steps.value = samples > 0 ? 0 : 1
    this.last.uniforms.sharp.value = up > 1.05 ? Math.min(0.3, (up - 1) * 0.5) : 0
    this.rays.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2))
    this.small.forEach((t, i) => t.setSize(Math.max(2, w >> (i < 2 ? 2 : 4)), Math.max(2, h >> (i < 2 ? 2 : 4))))
  }

  /** Points the renderer at the picture's own target, so shaders are made ready for it. */
  aim(): void {
    this.r.setRenderTarget(this.full)
  }

  /** Draws into a few pixels that are never shown, so what is drawn is ready when it is first seen. */
  tiny(scene: THREE.Scene, camera: THREE.Camera): void {
    const t = this.full.clone()
    t.setSize(4, 4)
    this.r.setRenderTarget(t)
    this.r.render(scene, camera)
    this.r.setRenderTarget(null)
    t.dispose()
  }

  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null): void {
    this.quad.material = m
    this.r.setRenderTarget(to)
    this.r.render(this.scene, this.cam)
  }

  render(scene: THREE.Scene, camera: THREE.Camera, time: number): void {
    const { r, full, small, pick, blur, beam, rays, last } = this
    r.setRenderTarget(full)
    r.render(scene, camera)
    const soft = (from: THREE.WebGLRenderTarget, a: THREE.WebGLRenderTarget, spare: THREE.WebGLRenderTarget) => {
      blur.uniforms.t.value = from.texture
      blur.uniforms.d.value.set(1 / a.width, 0)
      this.pass(blur, spare)
      blur.uniforms.t.value = spare.texture
      blur.uniforms.d.value.set(0, 1 / a.height)
      this.pass(blur, a)
    }
    pick.uniforms.t.value = full.texture
    this.pass(pick, small[0])
    soft(small[0], small[0], small[1])
    soft(small[0], small[2], small[3])
    if (this.shafts > 0) {
      beam.uniforms.t.value = small[0].texture
      this.pass(beam, rays)
    }
    const u = last.uniforms
    u.t.value = full.texture
    u.b1.value = small[0].texture
    u.b2.value = small[2].texture
    u.rays.value = rays.texture
    u.ex.value = this.exposure
    u.bloom.value = this.bloom
    u.shafts.value = this.shafts
    u.time.value = time
    this.pass(last, null)
  }

  dispose(): void {
    this.full.dispose()
    this.rays.dispose()
    this.small.forEach((t) => t.dispose())
    ;[this.pick, this.blur, this.beam, this.last].forEach((m) => m.dispose())
    this.quad.geometry.dispose()
  }
}
