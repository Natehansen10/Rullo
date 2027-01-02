// Shoots public/fitness: the rider on a climb with see-through riders of their past behind them, by day and by night,
// for a computer and for a phone, and the rider alone in every jersey and on every bike, to lay over it.
//   npx vite --port 5199, then: node scripts/fitness/shoot.cjs outdir [i/k] [names] and python3 scripts/fitness/pack.py outdir
// It prints where each past rider's head is, in shares of the picture: TAGS in src/components/RiderAndGhosts.tsx.
const { open, withRider, withCamera } = require('../covers/lib.cjs')
const fs = require('fs')
const [out, part = '0/1', names] = process.argv.slice(2)
const [i0, k] = part.split('/').map(Number)
/** Where the camera stands and looks, meters right of the rider, up and back. box: the part with the rider in it, which a jersey changes. */
const SHOTS = {
  wide: { w: 2880, h: 1800, eye: [2.7, 1.75, -4.7], at: [1.55, 1.0, 0], fov: 44, box: [1872, 560, 576, 1000] },
  tall: { w: 900, h: 1948, eye: [2.5, 1.7, -5.4], at: [0.55, 0.55, 0], fov: 56, box: [440, 420, 360, 760] },
}
/** Meters back of the rider. The one ahead is on the other side of the road, or the camera would stand in their way. */
const PAST = { none: [], one: [7.2], two: [7.2, 17], ahead: [-0.5] }
const AHEAD_LANE_M = 2.6
;(async () => {
  const { b, p } = await open({ w: 640, h: 400 })
  p.setDefaultTimeout(900000)
  await p.goto('http://localhost:5199/index.html#/privacy')
  await p.waitForTimeout(400)
  await p.evaluate(() => (document.documentElement.dataset.theme = 'dark'))
  await withRider(p)
  await withCamera(p)
  const { kits, bikes } = await p.evaluate(async () => {
    const { makeRoad } = await import('/src/world/path.ts'), { buildCourse } = await import('/src/lib/course.ts'), { parseGpx } = await import('/src/lib/gpx.ts')
    const { BIKES, KITS, cleanOutfit, dressOf } = await import('/src/lib/riderLook.ts')
    const road = makeRoad(buildCourse(parseGpx(await (await fetch('/courses/test-hills.gpx')).text()).points, { id: 'test-hills', name: 't', source: 'builtin' }))
    const css = getComputedStyle(document.documentElement)
    const AT_M = 5950, TAKES = 8
    let on = null, key = ''
    window.shot = async (o) => {
      const night = o.light === 'night'
      const now = [o.light, o.size, !!o.part].join()
      if (key !== now) {
        on?.w.dispose()
        const w = await riding(document.createElement('canvas'), road, o.light)
        on = { w, snap: await camera(w, o.w, o.h, TAKES, 0.1, o.part ? o.box : null) }
        key = now
      }
      const { w, snap } = on, me = road.fromRide(AT_M), P = { ...road.at(me) }
      const put = ([x, y, z], g) => [g.x - P.dz * x - P.dx * z, g.y + y, g.z + P.dx * x - P.dz * z]
      w.dress(dressOf(cleanOutfit(o.wear ?? {})), null)
      w.sunAz = Math.atan2(-P.dz, -P.dx) - 20 * Math.PI / 180
      const zone = w.zone.clone().set(css.getPropertyValue('--ww-z4').trim())
      w.trail.n = 0
      // By night it is a wall of light, which would stand between the riders.
      if (!night) for (let m = me - 80; m <= me; m += 3) w.mark(m, 230, zone)
      w.zone.copy(zone)
      w.U.uZone.value.copy(zone)
      w.race(o.back.map(() => ({ name: '', fact: '', color: zone.clone().set(css.getPropertyValue('--ww-fg').trim()) })))
      const ghosts = w.ghosts.children()
      w.ghosts.ready = true
      for (const g of ghosts) g.tag.visible = false
      if (o.back[0] < 0) ghosts[0].lane = o.lane
      w.reach = { road: [900, 400], grass: [120, 40] }
      w.work = { rpm: 84, effort: 0.55 }
      w.eye = (cam, rider) => {
        const g = rider.position
        cam.position.set(...put(o.eye, g))
        cam.up.set(0, 1, 0)
        cam.lookAt(...put(o.at, g))
        cam.fov = o.fov
        cam.near = 0.05
        cam.updateProjectionMatrix()
        cam.updateMatrixWorld()
      }
      w.rider.figure.from(0)
      w.rider.figure.life.sitStill(null, false)
      let t = -0.1
      const step = (dt) => {
        t += dt
        while (w.updateChunks(1e4));
        while (w.slide(w.grass, 10, ...w.reach.grass, w.buildGrass, 99));
        w.pack(o.back.map((m) => me - m + 6 * t), o.back.map(() => 82), me + 6 * t, Math.max(dt, 0.001), 40 + t)
        for (const g of ghosts) {
          g.own.uShow.value = 1
          g.group.visible = true
        }
        w.frame(me + 6 * t, 6, dt, 40 + t, 0, 1.2 + 8.6 * t)
      }
      await w.fill(me, () => true)
      for (let i = 0; i < 10; i++) step(0.01)
      await w.compile([w.ghosts.group]).catch(() => {})
      const url = snap((q) => step(q / 30))
      const cam = w.camera
      cam.clearViewOffset()
      cam.updateMatrixWorld()
      return { url, tags: ghosts.map((g) => { const q = g.tag.position.clone().project(cam); return [+((q.x + 1) / 2).toFixed(4), +((1 - q.y) / 2).toFixed(4)] }) }
    }
    return { kits: KITS, bikes: BIKES }
  })
  const jobs = []
  for (const light of ['day', 'night'])
    for (const size of ['wide', 'tall']) {
      for (const past in PAST) jobs.push({ n: `${light}-${past}${size === 'tall' ? '-tall' : ''}`, light, size, back: PAST[past] })
      for (const kit of kits) for (const bike of bikes) jobs.push({ n: `${light}-rider-${kit}-${bike}${size === 'tall' ? '-tall' : ''}`, light, size, back: [], part: true, wear: { kit, bike } })
    }
  const some = names ? jobs.filter((j) => names.split(',').some((n) => j.n.startsWith(n))) : jobs
  const each = Math.ceil(some.length / k)
  for (const o of some.slice(i0 * each, (i0 + 1) * each)) {
    const t0 = Date.now()
    try {
      const d = await p.evaluate((o) => shot(o), { ...SHOTS[o.size], ...o, lane: AHEAD_LANE_M })
      fs.writeFileSync(`${out}/${o.n}.jpg`, Buffer.from(d.url.split(',')[1], 'base64'))
      console.log(o.n, Date.now() - t0, JSON.stringify(d.tags))
    } catch (e) {
      console.log(o.n, e.message.slice(0, 300))
    }
  }
  await b.close()
})()
