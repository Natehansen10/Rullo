const { chromium } = require('playwright')
const fs = require('fs')
const URL='http://localhost:5199/?fake=1'
async function open(opts={}){
  const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']})
  const c=await b.newContext({viewport:{width:opts.w||1440,height:opts.h||900},deviceScaleFactor:opts.dpr||1,reducedMotion:opts.rm?'reduce':'no-preference'})
  const p=await c.newPage()
  p.on('console',m=>{if(m.type()==='error')console.log('console:',m.text().slice(0,300))})
  p.on('pageerror',e=>console.log('pageerror',e.message))
  return {b,c,p}
}
/** Gives the page `riding(canvas, road, light, meet)`: a World with the rider in it, and the friend when there is one, as sharp as from close by. A graphics card needs up to a minute for that the first time. */
const withRider=p=>p.evaluate(async()=>{
  const {World}=await import('/src/world/world.ts'),{closeShapes,roadShapes}=await import('/src/world/figure/load.ts')
  window.riding=async(canvas,road,light,meet=null)=>{
    const [shapes,close]=await Promise.all([roadShapes(),closeShapes()])
    const w=new World(canvas,road,light,meet,null,shapes)
    for(const c of [w.rider,w.friend?.cyclist]) if(c){
      c.figure.refine(close); c.figure.from(0)
      if(!await c.figure.repaint(o=>w.compile([o]).then(()=>true))) throw new Error('This graphics card will not draw the rider.')
    }
    return w
  }
})
/**
 * Gives the page `camera(w, W, H, takes, open)`: a film camera in the World `w`. It returns `snap(step)`, which takes one
 * picture: the average of `takes` pictures while the shutter is open, each a hair aside, so what moves blurs as on film and
 * edges are smooth. `step(part)` moves the world on by a part of the time from one picture to the next. `open`: how much
 * of that time the shutter is open. `snap(step, false)` lets the time go by and takes none. `box` [x, y, w, h]: only that part.
 */
const withCamera=p=>p.evaluate(()=>{
  window.camera=async(w,W,H,takes,open=.5,box=null)=>{
    const [X,Y,BW,BH]=box??[0,0,W,H]
    w.setDetail({pixels:1e9,screen:1e9,samples:4,plants:1,shadow:4096})
    w.resize(BW,BH,1)
    w.post.part.set(X/W,(H-Y-BH)/H,BW/W,BH/H)
    // A ride draws trees plainer the further off they are. A picture has time for all of them.
    const {aspen,spruce}=await import('/src/world/plants.ts'),T=w.trees
    T.aspenFar.geometry=T.aspenNear.geometry
    T.spruceFar.geometry=T.spruceNear.geometry
    T.aspenTiny.geometry=aspen(180,.058,8)
    T.spruceTiny.geometry=spruce(9,7,5)
    // The takes add up in `film`, and `show` puts the sum on the canvas.
    const {last,small}=w.post,film=small[0].clone()
    film.setSize(BW,BH)
    last.fragmentShader=last.fragmentShader.replace(')*.012;',')*0.;').replace('vec4(c,1.)',`vec4(c,1./${takes}.)`)
    last.blending=2
    last.needsUpdate=true
    const show=last.clone()
    Object.assign(show,{blending:1,uniforms:{t:{value:film.texture}}})
    show.fragmentShader='varying vec2 vUv; uniform sampler2D t; float h(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); } void main(){ gl_FragColor=vec4(texture2D(t,vUv).rgb+(h(gl_FragCoord.xy)-.5)*.004,1.); }'
    const pass=w.post.pass.bind(w.post),render=w.post.render.bind(w.post)
    let take=0,drawing=false
    w.post.pass=(m,to)=>{
      w.renderer.autoClear=m!==last||take===0
      pass(m,m===last?film:to)
      w.renderer.autoClear=true
    }
    w.post.render=(...a)=>{if(drawing)render(...a)}
    return(step,draw=true)=>{
      drawing=draw
      for(take=0;take<takes;take++){
        w.camera.setViewOffset(W,H,X+(take+.5)/takes-.5,Y+((take*3+1)%takes+.5)/takes-.5,BW,BH)
        step(open/takes)
      }
      drawing=false
      step(1-open)
      if(!draw)return null
      pass(show,null)
      return w.renderer.domElement.toDataURL('image/jpeg',.95)
    }
  }
})
/** Writes a picture from `snap`. */
const save=(file,url)=>fs.writeFileSync(file,Buffer.from(url.split(',')[1],'base64'))
async function seed(p,extra={}){
  await p.goto(URL); await p.waitForTimeout(1500)
  await p.evaluate(async(extra)=>{
    localStorage.setItem('ww.profile',JSON.stringify({riderLb:172,bikeLb:18,position:'hoods',ftpW:248}))
    const r=JSON.parse(localStorage.getItem('ww.riders')); r.riders[0].name='Nate'; localStorage.setItem('ww.riders',JSON.stringify(r))
    localStorage.setItem('ww.lastBackupAt',String(Date.now()))
    for(const k in extra) localStorage.setItem(k,extra[k])
    const list=(await(await fetch('/workouts/index.json')).json()); const ids=list.map(x=>x.id)
    const {loadWorkouts}=await import('/src/lib/workouts.ts').catch(()=>({}))
    const db=await new Promise((ok,no)=>{const q=indexedDB.open('weem-watts');q.onsuccess=()=>ok(q.result);q.onerror=no})
    let sd=7; const rnd=()=>((sd=(sd*1103515245+12345)%2147483648)/2147483648)
    const plan=[[1,48,0],[3,62,1],[4,32,1],[6,90,0],[8,45,1],[10,61,0],[11,30,1],[13,105,0],[15,45,0],[17,60,1],[18,31,1],[20,88,0],[23,45,1],[25,58,0],[27,96,0],[30,44,1],[32,60,0],[34,75,0],[37,30,1],[39,45,0],[41,60,0],[46,50,0],[50,40,1],[55,60,0]]
    let n=0
    for(const [ago,min,noCourse] of plan.reverse()){
      const d=new Date(); d.setDate(d.getDate()-ago); d.setHours(6+(n%3)*5,12+n,0,0); const t0=+d
      const wid=ids[(n*7+3)%ids.length]; n++
      const id=await new Promise(ok=>{const q=db.transaction('rides','readwrite').objectStore('rides').add({startedAt:t0,endedAt:t0+min*6e4,status:'ended',riderId:r.current,ftpW:248,...(noCourse?{}:{courseId:'test-hills',startOffsetM:0}),workoutId:wid});q.onsuccess=()=>ok(q.result)})
      const tx=db.transaction('samples','readwrite'),st=tx.objectStore('samples'); let dist=0,base=150+n*1.6,w=150,hr=95
      for(let i=0;i<min*60;i++){
        const f=i/(min*60), on=f>.12&&f<.9&&Math.floor((f-.12)/.065)%2===0
        const target=f<.12?110+f*500:f>.9?120:on?base+82:base-28
        w+=(target-w)*.12; const pw=Math.max(0,Math.round(w+(rnd()-.5)*22)); hr+=((100+pw*.27)-hr)*.012
        const v=4.2+pw/42; dist+=v
        st.put({rideId:id,t:t0+i*1000,powerW:pw,cadenceRpm:Math.round(86+(on?6:0)+(rnd()-.5)*5),speedMps:v,distanceM:dist,heartRateBpm:Math.round(hr),...(noCourse?{}:{courseM:dist%19312,altitudeM:1400+100*Math.abs(Math.sin(dist/3000))})})
      }
      await new Promise(ok=>tx.oncomplete=ok)
    }
  },extra)
}
module.exports={open,withRider,withCamera,save,seed,URL}
