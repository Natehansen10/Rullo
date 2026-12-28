// Shoots the rider on the Profile page, in every jersey and on every bike, by day and by night (public/riders).
//   npx vite --port 5199, then: node scripts/riders/shoot.cjs outdir [i/k] and python3 scripts/riders/pack.py outdir
// The rider wears what the app gives them (src/lib/riderLook.ts), so new colors only need tokens and a new run.
// One picture of the empty road, and the rider cut out of the rest by pack.py: only what a jersey changes is loaded again.
// cam and at: meters forward of the rider, to their left and up.
const { open } = require('../covers/lib.cjs')
const fs = require('fs')
const [out, part = '0/1', names] = process.argv.slice(2)
const [i0, k] = part.split('/').map(Number)
const VIEWS = {
  wide: { w: 3840, h: 2400, cam: [3.3, 1.55, 1.0], at: [0, 0.8, 0.84], fov: 44 },
  tall: { w: 1300, h: 2333, cam: [3.4, 1.6, 1.0], at: [0, 0.05, 0.55], fov: 58 },
  face: { w: 960, h: 960, cam: [2.3, 0.6, 1.44], at: [0.33, 0, 1.375], fov: 20 },
}
;(async () => {
  const { b, p } = await open({ w: 640, h: 400 })
  p.setDefaultTimeout(600000)
  await p.goto('http://localhost:5199/index.html#/privacy')
  await p.waitForTimeout(400)
  const { kits, bikes } = await p.evaluate(async () => {
    const { Rider } = await import('/src/world/rider.ts')
    const { World } = await import('/src/world/world.ts')
    const { makeRoad } = await import('/src/world/path.ts')
    const { buildCourse } = await import('/src/lib/course.ts')
    const { parseGpx } = await import('/src/lib/gpx.ts')
    const { dressOf, KITS, BIKES } = await import('/src/lib/riderLook.ts')
    const hills = buildCourse(parseGpx(await (await fetch('/courses/test-hills.gpx')).text()).points, { id: 'test-hills', name: 't', source: 'builtin' })
    const css = getComputedStyle(document.documentElement)
    const c = document.createElement('canvas'), r = makeRoad(hills)
    let wo = null, light = ''
    window.shot = async (o) => {
      if (light !== o.light) {
        wo?.dispose()
        wo = new World(light ? document.createElement('canvas') : c, r, (light = o.light))
        wo.setDetail({ pixels: 1e9, screen: 1e9, samples: 4, plants: 1, shadow: 4096 })
        // The same rider, from much finer shapes: a still is looked at closely.
        const old = wo.rider
        wo.scene.remove(old.group)
        wo.rider = new Rider(old.body.material, true, 0.4)
        wo.rider.group.add(old.group.children[old.group.children.length - 1])
        wo.scene.add(wo.rider.group)
      }
      const U = wo.U, me = r.fromRide(13300), P = { ...r.at(me) }, nx = -P.dz, nz = P.dx
      const px = ([f, sd]) => [P.x + P.dx * f + nx * sd, P.z + P.dz * f + nz * sd]
      const [cx, cz] = px(o.cam), [tx, tz] = px(o.at)
      wo.sunAz = Math.atan2(tz - cz, tx - cx) - Math.PI / 3
      wo.resize(o.w, o.h, 1)
      await wo.fill(me, () => true)
      const zone = wo.zone.clone().set(css.getPropertyValue('--ww-z4').trim())
      wo.trail.n = 0
      for (let m = Math.max(0, me - 320); m <= me; m += 3) wo.mark(m, 242, zone)
      wo.mark(me, 242, zone)
      for (let i = 0; i < 3; i++) wo.frame(me, 0, 0.03, 40, 0)
      wo.zone.copy(zone); U.uZone.value.copy(zone); U.uS.value = me
      wo.rider.group.visible = true
      if (o.kit) wo.dress(dressOf(o), null)
      // The empty road keeps the rider's shadow, which no jersey changes.
      const seen = (wo.seen ??= wo.rider.body.material), unseen = (wo.unseen_ ??= Object.assign(seen.clone(), { colorWrite: false, depthWrite: false }))
      wo.rider.group.traverse((m) => { if (m.material === seen || m.material === unseen) m.material = o.kit ? seen : unseen })
      wo.rider.pose(0.6, me, 1); wo.seat(me)
      const g = wo.rider.group.position, cam = wo.camera, gx = g.x - P.x, gz = g.z - P.z
      U.uRider.value.set(g.x, g.y + 0.7, g.z)
      ;[7, 26, 60, 115, 200, 330, 520, 800].forEach((v, i) => U.uPulse.value[i].set(v, 1))
      cam.position.set(cx + gx, g.y + o.cam[2], cz + gz)
      cam.up.set(0, 1, 0)
      cam.lookAt(tx + gx, g.y + o.at[2], tz + gz)
      cam.fov = o.fov; cam.near = 0.05
      cam.updateProjectionMatrix(); cam.updateMatrixWorld()
      const sp = U.uSun.value.clone().multiplyScalar(5000).add(cam.position).project(cam), shafts = wo.post.shafts
      wo.post.sun.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, sp.z)
      if (sp.z >= 1 || Math.abs(sp.x) > 1.5) wo.post.shafts = 0
      wo.post.render(wo.scene, cam, 40)
      wo.post.shafts = shafts
      return wo.renderer.domElement.toDataURL('image/jpeg', 0.95)
    }
    return { kits: KITS, bikes: BIKES }
  })
  const jobs = []
  for (const light of ['day', 'night']) {
    for (const v of ['wide', 'tall']) jobs.push({ n: `${light}-road${v === 'tall' ? '-tall' : ''}`, light, ...VIEWS[v] })
    for (const kit of kits) {
      if (light === 'day') jobs.push({ n: `face-${kit}`, kit, bike: 'crema', light, ...VIEWS.face })
      for (const bike of bikes) for (const v of ['wide', 'tall']) jobs.push({ n: `${light}-${kit}-${bike}${v === 'tall' ? '-tall' : ''}`, kit, bike, light, ...VIEWS[v] })
    }
  }
  const some = names ? jobs.filter((j) => names.split(',').includes(j.n)) : jobs
  const each = Math.ceil(some.length / k)
  for (const o of some.slice(i0 * each, (i0 + 1) * each)) {
    try {
      const d = await p.evaluate((o) => window.shot(o), o)
      fs.writeFileSync(`${out}/${o.n}.jpg`, Buffer.from(d.split(',')[1], 'base64'))
    } catch (e) {
      console.log(o.n, e.message.slice(0, 300))
    }
  }
  await b.close()
})()
