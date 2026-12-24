// node look.cjs look out [only]
const {open,seed}=require('./lib.cjs'); const [look,out='shots',only]=process.argv.slice(2)
;(async()=>{const {b,p}=await open({dpr:+(process.env.DPR||1),h:+(process.env.H||900),w:+(process.env.W||1440)}); await seed(p,{'ww.appearance':'dark'})
const O=`http://localhost:5199/?fake=1&look=${look}#`; const S=async n=>{await p.waitForTimeout(500);await p.screenshot({path:`${__dirname}/${out}/${look}-${n}.png`})}
await p.goto(O+'/workout'); await p.reload(); await p.waitForSelector('.nx-card'); await p.waitForTimeout(1200); await S('library')
await p.click('.nx-filters >> text=60 min'); await p.waitForTimeout(400)
await p.click('.nx-card:has-text("Sweet Spot 3x12")'); await p.waitForSelector('.nx-detail'); await p.click('.nx-roads >> text=Test Hills'); await p.waitForTimeout(1200); await S('detail')
await p.click('text=Ride this'); await p.waitForTimeout(300); await p.evaluate(()=>location.hash='#/'); await p.waitForSelector('.nx-ride',{timeout:30000}); await p.waitForTimeout(4500); await S('home')
await p.evaluate(()=>window.scrollTo(0,780)); await S('home2'); await p.evaluate(()=>window.scrollTo(0,1560)); await S('home3'); await p.evaluate(()=>window.scrollTo(0,0))
const h=await p.getAttribute('.nx-ride','href'); await p.evaluate(h=>location.hash=h,h.slice(h.indexOf('#'))); await p.waitForSelector('.nx-summary'); await p.waitForTimeout(1200); await S('summary')
await p.evaluate(()=>window.scrollTo(0,800)); await S('summary2');await p.evaluate(()=>window.scrollTo(0,0))
await p.evaluate(()=>location.hash='#/profile'); await p.waitForTimeout(1000); await S('profile')
await b.close()})().catch(e=>{console.log(e.message);process.exit(1)})
