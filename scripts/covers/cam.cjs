// node cam.cjs outdir w h jsonfile  : [{n,course,light,m,up,side,back,yaw,pitch,fov}]
const {open}=require('./lib.cjs'),fs=require('fs')
const [out,w,h,jf,idx]=process.argv.slice(2); let L=JSON.parse(fs.readFileSync(jf)); const [i0,k]=(idx||'0/1').split('/').map(Number); L=L.filter((_,i)=>i%k===i0)
;(async()=>{const {b,p}=await open({w:+w,h:+h}); await p.goto('http://localhost:5199/index.html#/privacy'); await p.waitForTimeout(400)
await p.evaluate(async()=>{const {World}=await import('/src/world/world.ts');const {makeRoad}=await import('/src/world/path.ts');const {buildCourse}=await import('/src/lib/course.ts');const {parseGpx}=await import('/src/lib/gpx.ts')
 const hills=buildCourse(parseGpx(await(await fetch('/courses/test-hills.gpx')).text()).points,{id:'test-hills',name:'t',source:'builtin'})
 const W={}
 window.shot=async(o,w,h)=>{const key=o.course; if(!W[key]){const c=document.createElement('canvas');const r=makeRoad(key==='hills'?hills:null);W[key]={c,r,w:new World(c,r)}}
  const {c,r,w:wo}=W[key]; wo.setLight(o.light); wo.resize(w,h,1); const s=r.fromRide(o.m); await wo.fill(s,()=>true)
  for(let i=0;i<3;i++)wo.frame(s,0,.03,o.time??40,0)
  const P=r.at(s),cam=wo.camera; const nx=-P.dz,nz=P.dx
  const x=P.x+nx*(o.side||0)-P.dx*(o.back||0), z=P.z+nz*(o.side||0)-P.dz*(o.back||0)
  let g=P.y; try{const v=wo.land.h?wo.land.h(x,z):P.y; if(isFinite(v))g=Math.max(P.y,v)}catch{}
  const a=(o.yaw||0)*Math.PI/180,pt=(o.pitch||0)*Math.PI/180; const dx=P.dx*Math.cos(a)+nx*Math.sin(a),dz=P.dz*Math.cos(a)+nz*Math.sin(a)
  cam.position.set(x,g+(o.up??2),z);cam.up.set(0,1,0);cam.lookAt(x+dx*100,g+(o.up??2)+Math.tan(pt)*100,z+dz*100);cam.fov=o.fov||50;cam.updateProjectionMatrix()
  wo.renderer.render(wo.scene,cam); return c.toDataURL('image/jpeg',.93)}
})
for(const o of L){try{const d=await p.evaluate(([o,w,h])=>window.shot(o,w,h),[o,+w,+h]);fs.writeFileSync(`${out}/${o.n}.jpg`,Buffer.from(d.split(',')[1],'base64'))}catch(e){console.log(o.n,e.message.slice(0,200))}}
await b.close()})()
