// Shoots the landing page's films inside the riding world, frame by frame: node scripts/landing/shoot.cjs scripts/landing/films.json <name|all> 2560 1440 30 clip
// Needs `npx vite --port 5199` and Playwright. Frames land in out/<name>/ where you run it, about a second each. `still` in place of `clip` takes one, into s/.
// Do not edit src while it runs: the dev server reloads the page and the run stops. Then scripts/landing/pack.sh makes the films.
const { chromium } = require('playwright'), fs=require('fs')
const [file,names,W,H,fps,mode,part='0/1']=process.argv.slice(2)
const jobs=JSON.parse(fs.readFileSync(file)).filter(j=>names==='all'||names.split(',').includes(j.n))
;(async()=>{
 const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
 const p=await(await b.newContext({viewport:{width:640,height:400}})).newPage()
 p.on('pageerror',e=>console.log('ERR',e.message)); p.setDefaultTimeout(600000)
 await p.goto('http://localhost:5199/index.html#/privacy'); await p.waitForTimeout(800)
 for(const c of jobs){ const T0=Date.now()
 const info=await p.evaluate(async([c,W,H])=>{
  const {World}=await import('/src/world/world.ts'),{makeRoad}=await import('/src/world/path.ts'),{buildCourse}=await import('/src/lib/course.ts'),{parseGpx}=await import('/src/lib/gpx.ts')
  const hills=buildCourse(parseGpx(await(await fetch('/courses/'+(c.course||'test-hills')+'.gpx')).text()).points,{id:'test-hills',name:'t',source:'builtin'})
  const r=makeRoad(hills),cv=document.createElement('canvas'),css=getComputedStyle(document.documentElement),col=k=>css.getPropertyValue(k).trim()
  const kit=k=>Object.fromEntries([['jersey',''],['trim','-trim'],['stripe','-stripe'],['helmet','-helmet']].map(([a,x])=>[a,col(`--ww-kit-${k}${x}`)]).concat([['bike',col('--ww-bike-crema')]]))
  window.old?.renderer.dispose()
  const w=window.old=new World(cv,r,'day',c.friend?{at:0,color:col('--ww-friend'),mine:''}:null)
  w.friend?.dress(kit(c.friend||'celeste'))
  if(c.kit)w.rider.dress?.(kit(c.kit))
  let s=c.end!==undefined?r.finish+c.end:c.top!==undefined?w.tops.reduce((a,t)=>r.ele(t)>r.ele(a)?t:a,w.tops[0])+c.top:r.fromRide(c.m)
  const P=r.at(s), hd=Math.atan2(P.dz,P.dx)
  if(c.sun!==undefined)w.sunAz=hd+c.sun*Math.PI/180
  w.setDetail({pixels:1e9,screen:1e9,samples:4,plants:1,shadow:4096}); w.resize(W,H,1)
  await document.fonts.load("700 46px 'Archivo Variable'")
  if(c.ghosts){w.race([['Dec 24','1:02:14',1],['Dec 19','1:03:20',2],['Dec 12','1:04:05',3]].map(([name,fact,i])=>({name,fact,color:w.zone.clone().set(col('--ww-ghost-'+i))})));w.ghosts.ready=true}
  const V=o=>{const dx=o.ahead+o.back,dz=o.aside-o.side;let yaw=Math.atan2(dz,dx);if(yaw<-2)yaw+=2*Math.PI;return{turn:Math.atan2(o.side,o.back),r:Math.hypot(o.back,o.side),up:o.up,yaw,pitch:(o.over-o.up)/Math.hypot(dx,dz),fov:o.fov}}
  let t=0,ph=0; const real=w.post.render.bind(w.post)
  const A=V(c.shot),B=c.to&&V(c.to); const at=()=>{ if(!B)return A; const u=Math.min(1,Math.max(0,t/c.sec)),k=u*u*(3-2*u); return Object.fromEntries(Object.keys(A).map(q=>[q,A[q]+(B[q]-A[q])*k])) }; w.director.step=()=>Object.assign(w.director.view,at())
  await w.fill(s,()=>true)
  // The tall banners are read from behind here, so they are turned to face the camera.
  w.scene.traverse(o=>{const g=o.geometry?.parameters;if(g&&g.width===1&&g.height===3.8)o.rotation.y=Math.PI})
  const v=c.v??9, rpm=c.rpm??90
  const step=(dt,draw)=>{ s+=v*dt;t+=dt;ph+=dt*rpm/60*2*Math.PI
   if(c.ghosts)w.pack([s+7-t*.25,s+15-t*.1,s-9+t*.2],[84,90,80],s,dt)
   if(c.friend){w.together({here:true,beside:true,place:s,rpm:86,name:'Ben',fact:'214 W'},s,false,'',dt); if(c.notag&&w.friend.tag)w.friend.tag.mesh.visible=false; if(w.me)w.me.mesh.visible=false}
   w.post.render=draw?real:()=>{}; w.frame(s,v,dt,40+t,Math.sin(ph),ph) }
  const warm=c.warm??8; s-=v*warm; t=-warm; ph=0; for(let i=0;i<warm*10;i++)step(.1,false); t=0
  window.go=dt=>{step(dt,true);return cv.toDataURL('image/jpeg',.95)}
  return {s,len:r.len,finish:r.finish,tops:w.tops.map(x=>+x.toFixed(0)),ele:+r.ele(s).toFixed(0),g:+(w.gradeAt(s)*100).toFixed(1)}
 },[c,+W,+H])
 const n=mode==='still'?1:Math.round(c.sec*fps); fs.mkdirSync('out/'+c.n,{recursive:true})
 const T1=Date.now()
 for(let i=0;i<n;i++){const d=await p.evaluate(dt=>go(dt),1/fps);fs.writeFileSync(mode==='still'?`s/${c.n}.jpg`:`out/${c.n}/${String(i).padStart(4,'0')}.jpg`,Buffer.from(d.split(',')[1],'base64'));if(i===9)console.log(c.n,(Date.now()-T1)/10,'ms/frame')}
 console.log(c.n,'done',JSON.stringify({...info,tops:info.tops.length}),T1-T0,Date.now()-T1) }
 await b.close()
})().catch(e=>{console.log('FAIL',e.message.slice(0,600));process.exit(1)})
