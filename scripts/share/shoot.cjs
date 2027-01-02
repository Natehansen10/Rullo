// Shoots the pictures and the video a shared link shows, inside the riding world. See docs/link-card.md.
//   npx vite --port 5199, then: node scripts/share/shoot.cjs <stills|day|night> outdir [names]. Then scripts/share/pack.cjs makes the files.
// The word is an object in the world, so hills and trees cover it. Do not edit src while it runs.
const { open, withRider, withCamera, save } = require('../covers/lib.cjs')
const [what, out, names] = process.argv.slice(2)
const FPS = 30
const DAY = [2.2, 2.05, 1.8]
const NIGHT = [0.55, 0.52, 0.47]
// m: where the rider is at 0 seconds, meters along the road · cam, at: the camera and what it looks at, meters ahead of the rider, to their right and up · sun: its bearing from there, or the moon's, degrees · bright: how many times its own light
// word: d meters off, y its place in the picture (-1 to 1), up: it rises to there from this far below, w its share of the width · friend: what they wear, on top of what a rider has until they choose · acts: [second, 'rider' or 'friend', what]
const BEHIND = { cam: [-3.9, 1.75, 1], at: [3, -0.35, 1.78], fov: 46, sun: 12 }
// The moon stands clear of the word, to its right.
const MOON = 31
const RISES = { d: 400, y: 0.42, up: 0.74, w: 0.62 }
const BEN = { kit: 'celeste', bike: 'nero', skin: '5', beard: 'beard', hairColor: 'black', lens: 'amber', gloves: 'white', shoes: 'black' }
const JOBS = {
  stills: [
    { n: 'share-card', light: 'night', m: 5672, ...BEHIND, sun: MOON, word: { d: 400, y: 0.45, w: 0.53, color: NIGHT } },
    { n: 'share-invite', light: 'night', m: 13300, cam: [4.8, 0.72, 0.72], at: [0, 0.72, 1.42], fov: 44, sun: -27, bright: 2.8, friend: BEN, acts: [[-1.8, 'rider', 'wave']], word: { d: 60, y: 0.58, w: 0.53, color: NIGHT, text: 'Ride with me.' } },
  ],
  // The two overlap where pack.cjs turns day to night, so both start at 0 and do the same.
  day: [{ n: 'day', light: 'day', m: 5640, ...BEHIND, from: 0, to: 4.3, word: { ...RISES, color: DAY } }],
  night: [{ n: 'night', light: 'night', m: 5640, ...BEHIND, sun: MOON, from: 2.8, to: 7, word: { ...RISES, color: NIGHT } }],
}
const [W, H, TAKES, OPEN] = what === 'stills' ? [2400, 1260, 32, 0.12] : [1200, 630, 16, 0.5]

;(async () => {
  const { b, p } = await open({ w: 640, h: 400 })
  p.setDefaultTimeout(900000)
  await p.goto('http://localhost:5199/index.html#/privacy')
  await p.waitForTimeout(800)
  await withRider(p)
  await withCamera(p)
  for (const c of JOBS[what].filter((c) => !names || names.split(',').includes(c.n))) {
    await p.evaluate(async ([c, W, H, TAKES, OPEN]) => {
      const THREE = await import((await (await fetch('/src/world/world.ts')).text()).match(/from "([^"]*three[^"]*)"/)[1])
      const { makeRoad } = await import('/src/world/path.ts')
      const { buildCourse } = await import('/src/lib/course.ts')
      const { parseGpx } = await import('/src/lib/gpx.ts')
      const { cleanOutfit, dressOf } = await import('/src/lib/riderLook.ts')
      const r = makeRoad(buildCourse(parseGpx(await (await fetch('/courses/test-hills.gpx')).text()).points, { id: 'test-hills', name: 't', source: 'builtin' }))
      const css = getComputedStyle(document.documentElement)
      const color = (k) => css.getPropertyValue(k).trim()
      window.old?.dispose()
      const w = (window.old = await riding(document.createElement('canvas'), r, c.light, c.friend ? { at: 0, color: color('--ww-friend'), mine: '' } : null))
      const wears = (o) => dressOf(cleanOutfit(o))
      w.dress(wears(c.wear ?? {}), c.friend ? wears(c.friend) : null)
      const snap = await camera(w, W, H, TAKES, OPEN)

      // The words, white on nothing: the wordmark, or a line in its letters.
      const cv = document.createElement('canvas')
      const x = cv.getContext('2d')
      if (c.word.text) {
        const face = new FontFace('Word', 'url(/node_modules/@fontsource/dm-serif-display/files/dm-serif-display-latin-400-italic.woff2)')
        document.fonts.add(await face.load())
        x.font = '600px Word'
        Object.assign(cv, { width: Math.ceil(x.measureText(c.word.text).width) + 80, height: 720 })
        Object.assign(x, { font: '600px Word', fillStyle: '#fff', textAlign: 'center' })
        x.fillText(c.word.text, cv.width / 2, 520)
      } else {
        const im = new Image()
        im.src = 'data:image/svg+xml,' + encodeURIComponent((await (await fetch('/brand/rullo-wordmark-solid.svg')).text()).replace('currentColor', '#fff').replace('<svg ', '<svg width="3166" height="1022" '))
        await im.decode()
        Object.assign(cv, { width: 3166, height: 1022 })
        x.drawImage(im, 0, 0, 3166, 1022)
      }
      const map = new THREE.CanvasTexture(cv)
      map.anisotropy = 8
      const word = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, transparent: true, color: new THREE.Color(...c.word.color), fog: false, depthWrite: false, toneMapped: false }))
      word.renderOrder = 5
      w.scene.add(word)

      const v = c.v ?? 9
      const rpm = c.rpm ?? 88
      let t = -8
      const s = () => r.fromRide(c.m) + v * t
      w.eye = (cam, rider) => {
        const P = r.at(s())
        const g = rider.position
        const put = ([f, right, up]) => new THREE.Vector3(g.x + P.dx * f - P.dz * right, g.y + up, g.z + P.dz * f + P.dx * right)
        const to = put(c.at)
        cam.position.copy(put(c.cam))
        w.sunAz = Math.atan2(to.z - cam.position.z, to.x - cam.position.x) + ((c.sun ?? -60) * Math.PI) / 180
        cam.up.set(0, 1, 0)
        cam.lookAt(to)
        Object.assign(cam, { fov: c.fov, near: 0.05 })
        cam.updateProjectionMatrix()
        cam.updateMatrixWorld()
        const { d, y, up = 0, w: share } = c.word
        const high = Math.tan((c.fov * Math.PI) / 360) * d
        const wide = 2 * ((high * W) / H) * share
        const rise = up * (1 - Math.min(1, Math.max(0, (t - 0.1) / 2.4))) ** 3
        word.scale.set(wide, (wide * cv.height) / cv.width, 1)
        word.quaternion.copy(cam.quaternion)
        word.position.set(0, (y - rise) * high, -d).applyMatrix4(cam.matrixWorld)
      }
      // The same chances by day and by night: a glance, a breath.
      let seed = 1
      Math.random = () => {
        seed = (seed + 0x6d2b79f5) | 0
        let a = Math.imul(seed ^ (seed >>> 15), 1 | seed)
        a = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a
        return ((a ^ (a >>> 14)) >>> 0) / 4294967296
      }
      if (c.bright) {
        const light = w.light.bind(w)
        w.light = () => {
          light()
          w.sun.intensity *= c.bright
          w.hemi.intensity *= c.bright
        }
      }
      const zone = w.zone.clone().set(color('--ww-z5'))
      const acts = [...(c.acts ?? [])]
      const step = (dt) => {
        t += dt
        while (w.updateChunks(1e4));
        while (w.slide(w.grass, 10, ...w.reach.grass, w.buildGrass, 99));
        w.mark(s(), 300, zone)
        while (acts.length && t >= acts[0][0]) {
          const [, who, what] = acts.shift()
          ;(who === 'friend' ? w.friend.cyclist : w.rider).do(what)
        }
        if (c.friend) {
          w.together({ here: true, beside: true, place: s(), rpm, name: 'Ben', fact: '' }, false, '', s(), v, dt, 40 + t)
          w.me.mesh.visible = w.friend.tag.mesh.visible = false
        }
        for (const o of [w.rider, w.friend?.cyclist]) if (o) Object.assign(o.habits.life.glance, { at: 'road', left: 4 })
        w.work = { rpm, effort: c.effort ?? 0.8 }
        const crank = (c.phase ?? 0.6) + (t * rpm * 2 * Math.PI) / 60
        w.frame(s(), v, dt, 40 + t, Math.sin(crank), crank)
      }
      await w.fill(s(), () => true)
      w.lay(s(), 300, zone)
      // The last moments before the first picture go by as the pictures do.
      for (let i = 0; i < 80; i++) step(0.1)
      window.go = (dt, draw) => snap((part) => step(dt * part), draw)
    }, [c, W, H, TAKES, OPEN])
    const t0 = Date.now()
    if (c.to === undefined) save(`${out}/${c.n}.jpg`, await p.evaluate(() => go(1 / 30)))
    else
      for (let i = 0; i < Math.floor(c.to * FPS); i++) {
        const draw = i >= Math.floor(c.from * FPS)
        const d = await p.evaluate(([dt, draw]) => go(dt, draw), [1 / FPS, draw])
        if (draw) save(`${out}/${c.n}${String(i).padStart(3, '0')}.jpg`, d)
      }
    console.log(c.n, Date.now() - t0, 'ms')
  }
  await b.close()
})().catch((e) => {
  console.log('FAIL', e.message.slice(0, 600))
  process.exit(1)
})
