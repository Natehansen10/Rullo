// Shoots the pictures and the video a shared link shows, inside the riding world. See docs/link-card.md.
//   npx vite --port 5199, then: node scripts/share/shoot.cjs <stills|day|night> outdir [i/k]
// i/k takes every k-th picture from i, so several can run side by side. The word is an object in the world, so hills and trees cover it.
const { open } = require('../covers/lib.cjs'), fs = require('fs')
const [what, out, part = '0/1'] = process.argv.slice(2)
const [i0, k] = part.split('/').map(Number)
const [W, H] = what === 'stills' ? [2400, 1260] : [1200, 630]
const DAY = [2.2, 2.05, 1.8], NIGHT = [0.55, 0.52, 0.47]
// cam and at: meters forward of the rider, to their left and up. word: d meters off, x and y its place in the picture (-1 to 1), w its share of the width.
const BEHIND = { cam: [-5.2, 0.9, 1.5], at: [2, 0.2, 1.75], fov: 46, sun: 12 }
const FPS = 30, SECONDS = 7
const rise = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3
const frame = (i, light) => {
  const t = i / FPS
  return { n: `${light}${String(i).padStart(3, '0')}`, light, m: 5640 + 9 * t, phase: (0.6 + (t * 88 * 2 * Math.PI) / 60) % (2 * Math.PI), time: 40 + t, ...BEHIND,
    pulse: [7, 90, 180, 280, 380, 500, 620, 740].map((v) => ((v + 26 * t) % 820) + 4),
    word: { d: 400, y: -0.32 + 0.72 * rise((t - 0.1) / 2.4), w: 0.66, color: light === 'day' ? DAY : NIGHT } }
}
const span = (a, b, light) => Array.from({ length: Math.floor(b * FPS) - Math.floor(a * FPS) }, (_, i) => frame(Math.floor(a * FPS) + i, light))
// The two overlap where pack.py turns day to night.
const JOBS = {
  stills: [
    { n: 'share-card', light: 'night', m: 5672, ...BEHIND, word: { d: 400, y: 0.43, w: 0.53, color: NIGHT } },
    { n: 'share-invite', light: 'night', m: 13300, cam: [5.2, 0.7, 0.6], at: [0, 0.7, 1.4], fov: 44, friend: 'celeste', word: { d: 60, y: 0.56, w: 0.53, color: NIGHT, text: 'Ride with me.' } },
  ],
  day: span(0, 4.3, 'day'),
  night: span(2.8, SECONDS, 'night'),
}
const jobs = JOBS[what].filter((_, i) => i % k === i0)
;(async () => {
  const { b, p } = await open({ w: 640, h: 400 }); p.setDefaultTimeout(900000)
  await p.goto('http://localhost:5199/index.html#/privacy'); await p.waitForTimeout(800)
  await p.evaluate(async () => {
    const { Rider } = await import('/src/world/rider.ts'), { World } = await import('/src/world/world.ts'), { makeRoad } = await import('/src/world/path.ts'), { buildCourse } = await import('/src/lib/course.ts'), { parseGpx } = await import('/src/lib/gpx.ts'), { dressOf } = await import('/src/lib/riderLook.ts')
    const src = await (await fetch('/src/world/rider.ts')).text(); const THREE = await import(src.match(/from "(\/node_modules\/\.vite\/deps\/three\.js[^"]*)"/)?.[1] ?? src.match(/from "([^"]*three[^"]*)"/)[1])
    const hills = buildCourse(parseGpx(await (await fetch('/courses/test-hills.gpx')).text()).points, { id: 'test-hills', name: 't', source: 'builtin' })
    const css = getComputedStyle(document.documentElement), r = makeRoad(hills), rad = Math.PI / 180
    const svg = (await (await fetch('/brand/rullo-wordmark-solid.svg')).text()).replace('currentColor', '#fff').replace('<svg ', '<svg width="3166" height="1022" ')
    const im = new Image(); im.src = 'data:image/svg+xml,' + encodeURIComponent(svg); await im.decode()
    const tc = document.createElement('canvas'); tc.width = 3166; tc.height = 1022; tc.getContext('2d').drawImage(im, 0, 0, 3166, 1022)
    const tex = new THREE.CanvasTexture(tc); tex.anisotropy = 8; tex.generateMipmaps = true
    const W = {}
    const ff = new FontFace('DMSer', 'url(/node_modules/@fontsource/dm-serif-display/files/dm-serif-display-latin-400-italic.woff2)'); await ff.load(); document.fonts.add(ff)
    const words = {}
    const say = t => words[t] ??= (() => { const lines = t.split('|'), c = document.createElement('canvas'), x = c.getContext('2d'); x.font = '600px DMSer'; const wd = Math.max(...lines.map(l => x.measureText(l).width)) + 80; c.width = Math.ceil(wd); c.height = 600 * lines.length + 120; const y = c.getContext('2d'); y.font = '600px DMSer'; y.fillStyle = '#fff'; y.textAlign = 'center'; lines.forEach((l, i) => y.fillText(l, wd / 2, 520 + i * 560)); const q = new THREE.CanvasTexture(c); q.anisotropy = 8; q.asp = c.height / c.width; return q })()
    tex.asp = 511 / 1583
    window.shot = async (o, w, h) => {
      const key = o.light + !!o.friend
      const wo = (W[key] ??= (() => { const x = new World(document.createElement('canvas'), r, o.light, o.friend ? { at: 0, color: css.getPropertyValue('--ww-friend').trim(), mine: '' } : null); x.setDetail({ pixels: 1e9, screen: 1e9, samples: 4, plants: 1, shadow: 4096 })
        const fine = old => { x.scene.remove(old.group); const n = new Rider(old.body.material, true, 0.5); x.scene.add(n.group); return n }
        x.rider = fine(x.rider); if (x.friend) { const f = fine(x.friend.rider); f.group.add(x.friend.tag.mesh); x.friend.rider = f; x.friend.tag.mesh.visible = false } return x })())
      const U = wo.U, me = r.fromRide(o.m), P = { ...r.at(me) }, nx = -P.dz, nz = P.dx
      const px = ([f, sd]) => [P.x + P.dx * f + nx * sd, P.z + P.dz * f + nz * sd]
      const [cx, cz] = px(o.cam), [tx, tz] = px(o.at)
      wo.sunAz = Math.atan2(tz - cz, tx - cx) + (o.sun ?? -60) * rad
      wo.resize(w, h, 1); await wo.fill(me, () => true)
      const zone = wo.zone.clone().set(css.getPropertyValue(`--ww-z${o.zone ?? 5}`).trim())
      wo.trail.n = 0
      for (let m = Math.max(0, me - 400); m <= me; m += 3) wo.mark(m, o.watts ?? 300, zone)
      wo.mark(me, o.watts ?? 300, zone)
      for (let i = 0; i < 3; i++) wo.frame(me, 0, 0.03, o.time ?? 40, 0)
      wo.zone.copy(zone); U.uZone.value.copy(zone); U.uS.value = me
      wo.rider.group.visible = !o.empty
      wo.dress(dressOf({ kit: o.kit ?? 'oliva', bike: o.bike ?? 'crema' }), o.friend ? dressOf({ kit: o.friend, bike: 'crema' }) : null)
      wo.rider.pose(o.phase ?? 0.6, me, 1); wo.seat(me)
      const g = wo.rider.group.position, cam = wo.camera, gx = g.x - P.x, gz = g.z - P.z
      if (wo.friend) { const f = wo.friend.rider, s2 = me + (o.lead ?? .6); const q = { ...r.at(s2) }; f.group.visible = true; f.pose((o.phase ?? .6) + 1.9, s2, 1); const side = o.lane ?? 2.7; f.group.position.set(q.x - q.dz * side, q.y + .05, q.z + q.dx * side); f.group.rotation.copy(wo.rider.group.rotation) }
      U.uRider.value.set(g.x, g.y + 0.7, g.z)
      ;(o.pulse ?? [7, 26, 60, 115, 200, 330, 520, 800]).forEach((v, i) => U.uPulse.value[i].set(v, 1))
      const cy = o.ground ? Math.max(wo.land.height(cx + gx, cz + gz, 4), r.ele(me + o.cam[0])) + o.cam[2] : g.y + o.cam[2]
      cam.position.set(cx + gx, cy, cz + gz); cam.up.set(Math.sin((o.roll || 0) * rad) * nx, 1, Math.sin((o.roll || 0) * rad) * nz)
      cam.lookAt(tx + gx, g.y + o.at[2], tz + gz); cam.fov = o.fov; cam.near = 0.05; cam.updateProjectionMatrix(); cam.updateMatrixWorld()
      wo.word && wo.scene.remove(wo.word)
      if (o.word) { // d: meters from the camera, x, y: place in the picture (-1..1), w: share of its width
        const { d, x = 0, y = 0, w: ww, color = [1, .95, .86], text } = o.word, tx_ = text ? say(text) : tex, hh = Math.tan(cam.fov * rad / 2) * d, hw = hh * w / h
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tx_, transparent: true, color: new THREE.Color(...color), fog: false, depthWrite: false, toneMapped: false }))
        m.renderOrder = 5; m.scale.set(2 * hw * ww, 2 * hw * ww * tx_.asp, 1); m.quaternion.copy(cam.quaternion)
        m.position.set(x * hw, y * hh, -d).applyMatrix4(cam.matrixWorld); wo.scene.add(m); wo.word = m }
      const sp = U.uSun.value.clone().multiplyScalar(5000).add(cam.position).project(cam), shafts = wo.post.shafts
      wo.post.sun.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5, sp.z)
      if (sp.z >= 1 || Math.abs(sp.x) > 1.5) wo.post.shafts = 0
      wo.post.render(wo.scene, cam, o.time ?? 40); wo.post.shafts = shafts
      return wo.renderer.domElement.toDataURL('image/jpeg', 0.95)
    }
  })
  for (const o of jobs) { try { const t = Date.now(), d = await p.evaluate(([o, w, h]) => window.shot(o, w, h), [o, +W, +H]); fs.writeFileSync(`${out}/${o.n}.jpg`, Buffer.from(d.split(',')[1], 'base64')); console.log(o.n, Date.now() - t) } catch (e) { console.log(o.n, e.message.slice(0, 400)) } }
  await b.close()
})()
