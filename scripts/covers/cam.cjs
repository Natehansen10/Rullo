// Shoots the pictures in public/covers inside the riding world, by day and by night.
//   npx vite --port 5199, then: node scripts/covers/cam.cjs outdir w h [i/k] [day|night] [names]
// i/k takes part i of k, counting from 0 (0/4 to 3/4), so several can run side by side. covers.json says where the camera stands.
//   course, m: the road and the meters along it · up, side, back: the camera, meters · yaw, pitch, fov: degrees
//   sun: the sun's bearing from the middle of the picture, degrees (day) · zone: the color of the rider's light (night)
//   ahead: how far up the road the rider is, meters · day: true shows the rider by day too
const { open } = require('./lib.cjs')
const fs = require('fs')
const [out, w, h, part = '0/1', only, names] = process.argv.slice(2)
const [i0, k] = part.split('/').map(Number)
const jobs = []
for (const c of JSON.parse(fs.readFileSync(process.env.COVERS || __dirname + '/covers.json')))
  for (const light of ['day', 'night']) if ((!only || only === light) && (!names || names.split(',').includes(c.n))) jobs.push({ ...c, light })
jobs.sort((a, b) => (a.light + a.course).localeCompare(b.light + b.course))
const each = Math.ceil(jobs.length / k)
const mine = jobs.slice(i0 * each, (i0 + 1) * each)

;(async () => {
  const { b, p } = await open({ w: 640, h: 400 })
  await p.goto('http://localhost:5199/index.html#/privacy')
  await p.waitForTimeout(400)
  await p.evaluate(async () => {
    const { World } = await import('/src/world/world.ts')
    const { makeRoad } = await import('/src/world/path.ts')
    const { buildCourse } = await import('/src/lib/course.ts')
    const { parseGpx } = await import('/src/lib/gpx.ts')
    const hills = buildCourse(parseGpx(await (await fetch('/courses/test-hills.gpx')).text()).points, { id: 'test-hills', name: 't', source: 'builtin' })
    const css = getComputedStyle(document.documentElement)
    let key = '', at = null
    window.shot = async (o, w, h) => {
      if (key !== o.course + o.light) {
        at?.w.dispose?.()
        const c = document.createElement('canvas'), r = makeRoad(o.course === 'hills' ? hills : null)
        at = { c, r, w: new World(c, r, o.light) }
        key = o.course + o.light
      }
      const { c, r, w: wo } = at, U = wo.U, rad = Math.PI / 180
      const s = r.fromRide(o.m), P = { ...r.at(s) }, nx = -P.dz, nz = P.dx
      const a = (o.yaw || 0) * rad, dx = P.dx * Math.cos(a) + nx * Math.sin(a), dz = P.dz * Math.cos(a) + nz * Math.sin(a)
      wo.sunAz = Math.atan2(dz, dx) + (o.sun ?? 14) * rad
      // A ride draws at most 2560 x 1440. A larger picture is drawn at its own size.
      if (w * h > 2560 * 1600) wo.setDetail({ pixels: 1e9, screen: 1e9, samples: 4, plants: 1, shadow: 4096 })
      wo.resize(w, h, 1)
      await wo.fill(s, () => true)
      // The rider, up the road, and at night the light they leave: tall where they push, low where they rest.
      const ahead = o.ahead ?? 90, me = s + ahead
      const zone = wo.zone.clone().set(css.getPropertyValue(`--ww-z${o.zone ?? 5}`).trim())
      // Zone 2 is nearly grey as light on the land: pushed to blue.
      if (o.zone === 2) zone.multiply(zone.clone().setRGB(0.42, 0.8, 1.5))
      wo.trail.n = 0
      for (let m = Math.max(0, s - 60); m <= me; m += 3) {
        const push = (o.zone ?? 5) < 3 || Math.sin((m - me) / 26 + 1) > -0.55
        wo.mark(m, push ? 90 + (o.zone ?? 5) * 38 : 95, zone)
      }
      for (let i = 0; i < 3; i++) wo.frame(s, 0, 0.03, 40, 0)
      wo.zone.copy(zone); U.uZone.value.copy(zone); U.uS.value = me
      wo.rider.group.visible = o.light === 'night' || !!o.day
      wo.rider.pose(1.2, me, 1); wo.seat(me)
      const g = wo.rider.group.position
      U.uRider.value.set(g.x, g.y + 0.7, g.z)
      ;[7, 26, 60, 115, 200, 330, 520, 800].forEach((v, i) => U.uPulse.value[i].set(v, 1))
      const x = P.x + nx * (o.side || 0) - P.dx * (o.back || 0), z = P.z + nz * (o.side || 0) - P.dz * (o.back || 0)
      const y = Math.max(P.y, wo.land.height(x, z, 4)) + (o.up ?? 2), cam = wo.camera
      cam.position.set(x, y, z)
      cam.up.set(0, 1, 0)
      cam.lookAt(x + dx * 100, y + Math.tan((o.pitch || 0) * rad) * 100, z + dz * 100)
      cam.fov = o.fov || 50
      cam.updateProjectionMatrix()
      cam.updateMatrixWorld()
      const sp = U.uSun.value.clone().multiplyScalar(5000).add(cam.position).project(cam)
      wo.post.sun.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, sp.z)
      const shafts = wo.post.shafts
      if (sp.z >= 1 || Math.abs(sp.x) > 1.5) wo.post.shafts = 0
      wo.post.render(wo.scene, cam, 40)
      wo.post.shafts = shafts
      return c.toDataURL('image/jpeg', 0.95)
    }
  })
  for (const o of mine) {
    try {
      const d = await p.evaluate(([o, w, h]) => window.shot(o, w, h), [o, +w, +h])
      fs.writeFileSync(`${out}/${o.n}-${o.light}.jpg`, Buffer.from(d.split(',')[1], 'base64'))
    } catch (e) {
      console.log(o.n, o.light, e.message.slice(0, 300))
    }
  }
  await b.close()
})()
