// Shoots public/riders with the app's own studio (src/world/studio.ts): the empty road, the rider on it in every jersey and
// on every bike, by day and by night, their portrait in every jersey, and the small pictures of hair, beards and helmets.
//   npx vite --port 5199, then: node scripts/riders/shoot.cjs outdir [i/k] [names] and python3 scripts/riders/pack.py outdir
// The rider wears what the app gives them (src/lib/riderLook.ts), so new colors only need tokens and a new run.
// The rider is a picture of their own, laid over the road by profile.css: only what a jersey changes is loaded again.
const { open } = require('../covers/lib.cjs')
const fs = require('fs')
const [out, part = '0/1', names] = process.argv.slice(2)
const [i0, k] = part.split('/').map(Number)
// A head from close by. turn: where the camera stands, radians to the rider's left of straight ahead. x, y, z: what it looks at, meters to their right, up and back.
const PARTS = {
  hair: { turn: 0.66, x: -0.009, y: 1.538, z: -0.348, fov: 8.2 },
  beard: { turn: 0.6, x: -0.016, y: 1.448, z: -0.385, fov: 5.4 },
  head: { turn: 0.74, x: -0.009, y: 1.548, z: -0.342, fov: 8.4 },
  // Tied back, it shows from the side.
  tail: { turn: 1.38, x: 0, y: 1.53, z: -0.335, fov: 8.4 },
}
const FAR = 2.1
const partShot = ({ turn, x, y, z, fov }) =>
  ({ size: [384, 384], eye: [x - FAR * Math.sin(turn), y + 0.063, z - FAR * Math.cos(turn)], at: [x, y, z], fov, box: [0, 0, 384, 384], portrait: true })
;(async () => {
  const { b, p } = await open({ w: 640, h: 400 })
  p.setDefaultTimeout(600000)
  await p.goto('http://localhost:5199/index.html#/privacy')
  await p.waitForTimeout(400)
  const { kits, bikes, choices } = await p.evaluate(async () => {
    const { SHOTS, Studio } = await import('/src/world/studio.ts')
    const { BIKES, CHOICES, cleanOutfit, KITS } = await import('/src/lib/riderLook.ts')
    let st = null, light = ''
    window.shot = async (o) => {
      if (light !== o.light) {
        st?.dispose()
        st = await Studio.open((light = o.light))
        // Asked for no picture yet, it gets ready to take them: every detail there is.
        await st.pictures(cleanOutfit({}), [])
      }
      // The empty road keeps the rider's shadow, which no jersey changes.
      const rider = st.world.rider, unseen = new Map()
      if (o.empty) rider.group.traverse((m) => {
        if (m.isMesh && m !== rider.under && m.renderOrder !== 3) for (const x of [m.material].flat()) if (!unseen.has(x)) unseen.set(x, [x.colorWrite, x.depthWrite])
      })
      for (const x of unseen.keys()) x.colorWrite = x.depthWrite = false
      // The sun comes along, so the hills behind every head have the same light.
      const { sunAz } = st.world
      st.world.sunAz -= o.sun ?? 0
      const url = st.shoot(SHOTS[o.shot] ?? o.shot, cleanOutfit(o.wear), o.empty).toDataURL('image/png')
      st.world.sunAz = sunAz
      for (const [x, [colorWrite, depthWrite]] of unseen) Object.assign(x, { colorWrite, depthWrite })
      return url
    }
    return { kits: KITS, bikes: BIKES, choices: CHOICES }
  })
  const jobs = []
  for (const light of ['day', 'night'])
    for (const shot of ['wide', 'tall']) {
      const end = shot === 'tall' ? '-tall' : ''
      jobs.push({ n: `${light}-road${end}`, light, shot, empty: true })
      for (const kit of kits) for (const bike of bikes) jobs.push({ n: `${light}-${kit}-${bike}${end}`, light, shot, wear: { kit, bike } })
    }
  for (const kit of kits) jobs.push({ n: `face-${kit}`, light: 'day', shot: 'face', wear: { kit } })
  for (const choice of ['hair', 'beard', 'head'])
    for (const v of choices[choice]) {
      const from = PARTS[v === 'long' ? 'tail' : choice]
      jobs.push({ n: `part-${choice}-${v}`, light: 'day', shot: partShot(from), sun: from.turn - PARTS.hair.turn, wear: { head: 'none', hairColor: 'brown', [choice]: v } })
    }
  // Day first: another light is another studio.
  const some = (names ? jobs.filter((j) => names.split(',').some((n) => j.n.startsWith(n))) : jobs).sort((a, c) => a.light.localeCompare(c.light))
  const each = Math.ceil(some.length / k)
  for (const o of some.slice(i0 * each, (i0 + 1) * each)) {
    try {
      const d = await p.evaluate((o) => window.shot(o), o)
      fs.writeFileSync(`${out}/${o.n}.png`, Buffer.from(d.split(',')[1], 'base64'))
    } catch (e) {
      console.log(o.n, e.message.slice(0, 300))
    }
  }
  await b.close()
})()
