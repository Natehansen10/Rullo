// Shoots one stretch of the landing page ride, frame by frame, from the real world. See docs/landing-page.md.
// node scripts/landing/shoot.cjs <drop|steep|climb|night|finish>  -> frames in ./f
const { chromium } = require('playwright'), fs=require('fs')
const [name,every='1',W='3840',H='2160',stop]=process.argv.slice(2)
const C={ // s: ride meters at start; sec: simulated length; n: frames
  steep:{light:'day',m:4100,sec:26,n:44,v:6.5,w:271,z:4},
  drop:{light:'day',m:500,sec:6,n:40,v:9,w:185,z:3,drop:1},
  climb:{light:'day',top:-330,sec:40,n:50,v:9.5,w:287,z:5},
  night:{light:'night',m:9000,sec:26,n:48,v:9,w:262,z:4,ghosts:1},
  finish:{light:'night',end:-55,sec:16,n:48,v:9,w:310,z:5,friend:1},
}[name]
;(async()=>{
 const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
 const p=await(await b.newContext({viewport:{width:640,height:400}})).newPage()
 p.on('pageerror',e=>console.log('ERR',e.message)); p.on('console',m=>m.type()==='error'&&console.log(m.text().slice(0,400)))
 p.setDefaultTimeout(600000)
 await p.goto('http://localhost:5199/index.html#/privacy'); await p.waitForTimeout(800)
 const info=await p.evaluate(async([c,W,H])=>{
  const {World}=await import('/src/world/world.ts'),{makeRoad}=await import('/src/world/path.ts'),{buildCourse}=await import('/src/lib/course.ts'),{parseGpx}=await import('/src/lib/gpx.ts')
  const THREE=await import('/node_modules/.vite/deps/three.js').catch(()=>null)
  const hills=buildCourse(parseGpx(await(await fetch('/courses/test-hills.gpx')).text()).points,{id:'test-hills',name:'t',source:'builtin'})
  const r=makeRoad(hills),cv=document.createElement('canvas')
  const css=getComputedStyle(document.documentElement),col=k=>css.getPropertyValue(k).trim()
  const s0=c.top!==undefined?null:c.end!==undefined?r.finish+c.end:r.fromRide(c.m)
  const meet=c.friend?{at:0,color:col('--ww-friend'),mine:'200 W'}:null
  const w=new World(cv,r,c.light,meet)
  w.friend?.dress(Object.fromEntries([['jersey',''],['trim','-trim'],['stripe',''],['helmet','-helmet']].map(([k,x])=>[k,col('--ww-kit-celeste'+x)]).concat([['bike',col('--ww-bike-crema')]])))
  const tops=w.tops; let s=s0; if(s===null){const hi=tops.reduce((a,t)=>r.ele(t)>r.ele(a)?t:a,tops[0]); s=hi+c.top}
  // A ride draws at most 2560 x 1440. These pictures are for 4K screens.
  w.setDetail({pixels:1e9,screen:1e9,samples:4,plants:1,shadow:4096})
  w.resize(W,H,1)
  await document.fonts.load("700 46px 'Archivo Variable'")
  const zone=w.zone.clone().set(col(`--ww-z${c.z}`))
  if(c.ghosts){w.race([['Dec 24','1:02:14',1],['Dec 19','1:03:20',2],['Dec 12','1:04:05',3]].map(([name,fact,i])=>({name,fact,color:zone.clone().set(col('--ww-ghost-'+i))}))); w.ghosts.ready=true}
  await w.fill(s,()=>true)
  if(c.light==='night')for(let m=s-700;m<=s;m+=3){const on=Math.sin(m/60)>-.3;w.mark(m,on?c.w:120,zone.clone().set(col(on?`--ww-z${c.z}`:'--ww-z2')))}
  const real=w.post.render.bind(w.post)
  let t=0,ph=0
  const step=(dt,draw)=>{ s+=c.v*dt;t+=dt;ph+=dt*88/60*2*Math.PI
   if(c.light==='night')w.mark(s,c.w,zone)
   if(c.ghosts)w.pack([s+9-t*.5,s+26,s-14+t*.55],[84,90,80],s,dt)
   if(c.friend)w.friend.tag.mesh.visible=s<r.finish+4;if(c.friend)w.together({here:true,beside:true,place:s,rpm:86,name:'Ben',fact:'214 W'},s,false,'',dt)
   w.post.render=draw?real:()=>{}; w.frame(s,c.v,dt,40+t,Math.sin(ph),ph) }
  if(c.drop){w.director.drop();}
  else for(let i=0;i<100;i++){s-=c.v*.1} 
  if(!c.drop)for(let i=0;i<100;i++)step(.1,false)
  t=0
  window.go=(dt)=>{const k=Math.max(1,Math.ceil(dt/.1));for(let i=0;i<k;i++)step(dt/k,i===k-1);return [cv.toDataURL('image/jpeg',.95),+s.toFixed(1),+(r.ele(s)*1).toFixed(1),+(w.gradeAt(s)*100).toFixed(1),w.director.shot]}
  return {tops,finish:r.finish,len:r.len,s,ele:Array.from({length:240},(_,i)=>+r.ele(i/239*r.finish).toFixed(1))}
 },[C,+W,+H])
 fs.writeFileSync(`f/${name}-road.json`,JSON.stringify(info)); console.log(name,JSON.stringify({...info,ele:0}))
 const log=[]; const E=+every
 for(let i=0;i<Math.min(C.n,+stop||C.n);i+=E){const T=Date.now();const [d,...m]=await p.evaluate(dt=>go(dt),i?C.sec/C.n*E:.03);fs.writeFileSync(`f/${name}-${String(i).padStart(3,'0')}.jpg`,Buffer.from(d.split(',')[1],'base64'));log.push([i,...m]);if(i<E*2)console.log(name,i,Date.now()-T,'ms',m.join())}
 fs.writeFileSync(`f/${name}-log.json`,JSON.stringify(log)); console.log(name,'done'); await b.close()
})()
