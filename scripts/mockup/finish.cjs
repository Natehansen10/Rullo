// a ride that has just ended (fake trainer), with an hour of sample data in place of its few seconds
const {open,seed}=require('./lib.cjs'); const [look]=process.argv.slice(2)
;(async()=>{const {b,p}=await open({dpr:+(process.env.DPR||1)}); await seed(p,{'ww.appearance':'dark','ww.rideView':'numbers'})
await p.goto(`http://localhost:5199/?fake=1&look=${look}#/workout`); await p.reload(); await p.waitForSelector('.nx-card'); await p.waitForTimeout(600)
await p.click('.nx-card:has-text("Sweet Spot 3x12")'); await p.click('.nx-roads >> text=Test Hills'); await p.click('text=Ride this')
await p.click('button:has-text("Connect")'); await p.waitForTimeout(2500); await p.click('button:has-text("Start")'); await p.waitForTimeout(5000)
await p.click('button:has-text("End Ride")'); await p.waitForTimeout(100); await p.click('button:has-text("Confirm")'); await p.waitForSelector('.nx-summary',{timeout:20000})
const h=await p.evaluate(()=>location.hash); const id=+h.split('/').pop()
await p.evaluate(async id=>{const db=await new Promise(ok=>{const q=indexedDB.open('weem-watts');q.onsuccess=()=>ok(q.result)})
 const {loadHistory}=await import('/src/lib/history.ts'); void loadHistory
 const get=(s,k)=>new Promise(ok=>{const q=db.transaction(s).objectStore(s).get(k);q.onsuccess=()=>ok(q.result)})
 const r=await get('rides',id); const t0=r.startedAt; const tx=db.transaction(['samples','rides'],'readwrite'),st=tx.objectStore('samples')
 st.delete(IDBKeyRange.bound([id,0],[id,Infinity])); let sd=11;const rnd=()=>((sd=(sd*1103515245+12345)%2147483648)/2147483648); let w=120,hr=98,dist=0
 const seg=[[600,120,186],[720,224,224],[300,136,136],[720,226,226],[300,136,136],[720,231,238],[300,136,136],[480,150,110]];let i=0,lap=0
 for(const [d,a,z] of seg){for(let k=0;k<d;k++){w+=((a+(z-a)*k/d)-w)*.14;const pw=Math.round(w+(rnd()-.5)*20);hr+=((98+pw*.29)-hr)*.012;const v=4.1+pw/45;dist+=v;st.put({rideId:id,t:t0+i*1000,powerW:pw,cadenceRpm:Math.round(88+(rnd()-.5)*6),speedMps:v,distanceM:dist,heartRateBpm:Math.round(hr),courseM:dist%19312,altitudeM:1400+95*Math.max(0,Math.sin(dist/4200)),lap,workoutS:i});i++}lap++}
 tx.objectStore('rides').put({...r,endedAt:t0+i*1000}); await new Promise(ok=>tx.oncomplete=ok)},id)
await p.evaluate(()=>location.hash='#/'); await p.waitForTimeout(900); await p.evaluate(h=>location.hash=h,h); await p.waitForSelector('.nx-summary'); await p.waitForTimeout(1500)
await p.screenshot({path:`${__dirname}/shots/${look}-finish.png`}); await p.evaluate(()=>window.scrollTo(0,820)); await p.waitForTimeout(500); await p.screenshot({path:`${__dirname}/shots/${look}-finish2.png`})
if(look==='road'){await p.evaluate(()=>{window.scrollTo(0,0);document.documentElement.dataset.poster='1';document.querySelector('.nx-hero-copy .nx-eyebrow').textContent='December 23, 2026';const m=document.createElement('span');m.className='ww-wordmark';m.style.cssText='position:absolute;left:36px;top:40px;height:46px;z-index:3';document.querySelector('.nx-summary').append(m)});await p.setViewportSize({width:540,height:960});await p.waitForTimeout(700);await p.screenshot({path:`${__dirname}/shots/poster.png`})}
await b.close()})().catch(e=>{console.log(e.message.slice(0,600));process.exit(1)})
