// Shoots the pictures in public/covers inside the riding world, by day and by night.
//   npx vite --port 5199, then: node scripts/covers/cam.cjs outdir w h [i/k] [day|night] [names]
// i/k takes part i of k, counting from 0 (0/4 to 3/4), so several can run side by side. covers.json says where the camera stands.
//   course, m: the road and the meters along it · up, side, back: the camera, meters · yaw, pitch, fov: degrees
//   sun: the sun's bearing from the middle of the picture, degrees (day) · zone: the color of the rider's light (night)
//   ahead: how far up the road the rider is, meters · day: true shows the rider by day too
const { open, withRider, withCamera, save } = require('./lib.cjs')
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
  p.setDefaultTimeout(900000)
  await p.waitForTimeout(400)
  await withRider(p)
  await withCamera(p)
  await p.evaluate(async ([w, h]) => {
    const { makeRoad } = await import('/src/world/path.ts')
    const { buildCourse } = await import('/src/lib/course.ts')
    const { parseGpx } = await import('/src/lib/gpx.ts')
    const { cleanOutfit, dressOf } = await import('/src/lib/riderLook.ts')
    const hills = buildCourse(parseGpx(await (await fetch('/courses/test-hills.gpx')).text()).points, { id: 'test-hills', name: 't', source: 'builtin' })
    const css = getComputedStyle(document.documentElement)
    let key = '', at = null
    window.shot = async (o) => {
      if (key !== o.course + o.light) {
        at?.w.dispose()
        const r = makeRoad(o.course === 'hills' ? hills : null), wo = await riding(document.createElement('canvas'), r, o.light)
        wo.dress(dressOf(cleanOutfit({})), null)
        at = { r, w: wo, snap: await camera(wo, w, h, 16, 0.1) }
        key = o.course + o.light
      }
      const { r, w: wo, snap } = at, rad = Math.PI / 180
      const s = r.fromRide(o.m), P = { ...r.at(s) }, nx = -P.dz, nz = P.dx
      const a = (o.yaw || 0) * rad, dx = P.dx * Math.cos(a) + nx * Math.sin(a), dz = P.dz * Math.cos(a) + nz * Math.sin(a)
      wo.sunAz = Math.atan2(dz, dx) + (o.sun ?? 14) * rad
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
      wo.zone.copy(zone); wo.U.uZone.value.copy(zone)
      ;[7, 26, 60, 115, 200, 330, 520, 800].forEach((v, i) => Object.assign(wo.beats[i], { r: v, a: 1 }))
      wo.rider.group.visible = o.light === 'night' || !!o.day
      const x = P.x + nx * (o.side || 0) - P.dx * (o.back || 0), z = P.z + nz * (o.side || 0) - P.dz * (o.back || 0)
      const y = Math.max(P.y, wo.land.height(x, z, 4)) + (o.up ?? 2)
      wo.eye = (cam) => {
        cam.position.set(x, y, z)
        cam.up.set(0, 1, 0)
        cam.lookAt(x + dx * 100, y + Math.tan((o.pitch || 0) * rad) * 100, z + dz * 100)
        cam.fov = o.fov || 50
        cam.updateProjectionMatrix()
        cam.updateMatrixWorld()
      }
      // The world is built around the rider, and the camera is behind them.
      wo.reach = { road: [120 + ahead, 1000], grass: [20 + ahead, 150] }
      wo.work = { rpm: 90, effort: 0.7 }
      let t = -0.1
      const step = (dt) => {
        t += dt
        while (wo.updateChunks(1e4));
        while (wo.slide(wo.grass, 10, ...wo.reach.grass, wo.buildGrass, 99));
        for (const b of wo.beats) b.r -= dt * (13 + b.r * 0.45)
        wo.frame(me + 9 * t, 9, dt, 40 + t, 0, 1.2 + 9.4 * t)
      }
      await wo.fill(me, () => true)
      for (let i = 0; i < 10; i++) step(0.01)
      return snap((part) => step(part / 30))
    }
  }, [+w, +h])
  for (const o of mine) {
    try {
      save(`${out}/${o.n}-${o.light}.jpg`, await p.evaluate((o) => shot(o), o))
    } catch (e) {
      console.log(o.n, o.light, e.message.slice(0, 300))
    }
  }
  await b.close()
})()
