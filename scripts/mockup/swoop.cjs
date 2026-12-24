const {open}=require('./lib.cjs'),fs=require('fs');const [i0,k]=process.argv[2].split('/').map(Number);const W=1280,H=720,FPS=24,N=132
;(async()=>{const {b,p}=await open({w:W,h:H});await p.goto('http://localhost:5199/index.html#/privacy');await p.waitForTimeout(400)
await p.evaluate(async([W,H])=>{const {World}=await import('/src/world/world.ts');const {makeRoad}=await import('/src/world/path.ts');const {buildCourse}=await import('/src/lib/course.ts');const {parseGpx}=await import('/src/lib/gpx.ts')
 const hills=buildCourse(parseGpx(await(await fetch('/courses/test-hills.gpx')).text()).points,{id:'test-hills',name:'t',source:'builtin'})
 const c=document.createElement('canvas'),r=makeRoad(hills),w=new World(c,r);w.setLight('dusk');w.resize(W,H,1);await w.fill(r.fromRide(30),()=>true);for(let i=0;i<6;i++)w.frame(r.fromRide(30),0,.04,40,0)
 const cam=w.camera,V=cam.position.constructor
 const pose=(m)=>{const s=r.fromRide(m);const P={...r.at(s)};return P}
 window.fr=(e,m,v,t,sway)=>{const s=r.fromRide(m);w.frame(s,v,1/24,40+t,sway)
  if(e<1){ // blend from the drone to the saddle
   const ridePos=cam.position.clone(),q1=cam.quaternion.clone(),f1=cam.fov
   const P0=pose(30),nx=-P0.dz,nz=P0.dx,a=-14*Math.PI/180
   const x=P0.x+nx*20,z=P0.z+nz*20,y=P0.y+30,dx=P0.dx*Math.cos(a)+nx*Math.sin(a),dz=P0.dz*Math.cos(a)+nz*Math.sin(a)
   cam.position.set(x,y,z);cam.up.set(0,1,0);cam.lookAt(x+dx*100,y+Math.tan(-8*Math.PI/180)*100,z+dz*100);const q0=cam.quaternion.clone(),p0=cam.position.clone()
   const eh=1-Math.pow(1-e,1.6)
   cam.position.set(p0.x+(ridePos.x-p0.x)*e,p0.y+(ridePos.y-p0.y)*eh,p0.z+(ridePos.z-p0.z)*e);cam.quaternion.copy(q0).slerp(q1,e);cam.fov=48+(56-48)*e;cam.updateProjectionMatrix();w.renderer.render(w.scene,cam);cam.fov=56;cam.updateProjectionMatrix()}
  return c.toDataURL('image/jpeg',.95)}
},[W,H])
const ez=x=>x<=0?0:x>=1?1:x*x*x*(x*(6*x-15)+10)
for(let i=0;i<N;i++){const t=i/FPS; const e=ez((t-1.2)/2.3); const tr=Math.max(0,t-1.6); const v=Math.min(8.5,tr*5); const m=30+(tr<1.7?2.5*tr*tr:2.5*1.7*1.7+8.5*(tr-1.7))
 if(i%k!==i0){ if(m>30&&i%6===0) await p.evaluate(a=>{window.fr(...a)},[e,m,v,t,0]).catch(()=>{}); continue}
 const d=await p.evaluate(a=>window.fr(...a),[e,m,v,t,Math.sin(tr*9)*Math.min(1,v/4)]);fs.writeFileSync(`fr/${String(i).padStart(3,'0')}.jpg`,Buffer.from(d.split(',')[1],'base64'))}
await b.close()})()
