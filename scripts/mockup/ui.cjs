const {open,seed}=require('./lib.cjs');(async()=>{const {b,p}=await open({w:1280,h:720}); await seed(p,{'ww.appearance':'dark','ww.worldLight':'dusk'})
await p.goto('http://localhost:5199/?fake=1&look=road#/workout');await p.reload();await p.waitForSelector('.nx-card');await p.waitForTimeout(500)
await p.click('.nx-card:has-text("Sweet Spot 3x12")');await p.click('.nx-roads >> text=Test Hills');await p.waitForTimeout(1200);await p.evaluate(async()=>(await import('/src/hooks/useRide.ts')).ride.setStartMi(0));await p.click('text=Ride this')
// connect and start on the ride tab
await p.click('button:has-text("Connect")');await p.waitForTimeout(2500)
const clear=`html,body,#root,.ww-world{background:transparent!important}.ww-world-canvas,.ww-world-loading{display:none!important}.nx-hero,.nx-page{background:transparent!important}.nx-hero-pic{display:none!important}`
await p.addStyleTag({content:clear})
await p.click('button:has-text("Start")');await p.waitForTimeout(7000)
for(let i=0;i<4;i++){await p.screenshot({path:`hud${i}.png`,omitBackground:true});await p.waitForTimeout(600)}
await p.evaluate(()=>{location.hash='#/'});await p.waitForSelector('.nx-ride',{timeout:30000});await p.waitForTimeout(3000)
await p.evaluate(()=>{document.querySelectorAll('.nx-top > div:last-child').forEach(e=>e.style.visibility='hidden')})
await p.screenshot({path:'homeui.png',omitBackground:true});await b.close()})().catch(e=>{console.log(e.message);process.exit(1)})
