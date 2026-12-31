// Shoots the landing page's films inside the riding world, frame by frame. See docs/landing-page.md.
//   npx vite --port 5199, then: node scripts/landing/shoot.cjs scripts/landing/films.json <name|all> 2560 1440 30 clip
// Frames land in out/<name>/ where you run it. `still` in place of `clip` takes one, into s/; a number after it says how many seconds in. Needs Playwright.
// Do not edit src while it runs: the dev server reloads the page and the run stops. Then scripts/landing/pack.cjs makes the films.
//
// films.json. m, top or end: where it starts, meters along the road, from the highest climb's top or from the finish line · v: meters a second · sec: with the last second, which dissolves into the first
//   shot: the camera, meters behind the rider, to their right and up, what it looks at, and its lens · tall: the same for a phone held upright, shot as <name>-tall · sun: its bearing, degrees
//   sway: how far the camera drifts around the rider (degrees), to and fro (a share) and up and down (meters). It is back where it started when the film is
//   wear, friend: what the two have on, on top of what a rider has until they choose (src/lib/riderLook.ts) · rpm, effort: how they work. Whole turns in a film, or the legs jump
//   bare: no board at the summit in the wide cut, where the page's own words would lie over its letters
//   warm: seconds ridden before · back: the camera looks back, so the grass is behind them · acts: [second, 'rider' or 'friend', what]
const { open, withRider, withCamera, save } = require('../covers/lib.cjs')
const fs = require('fs')
const TAKES = 16
const [file, names, W, H, fps, mode, at = '0'] = process.argv.slice(2)
const jobs = JSON.parse(fs.readFileSync(file))
  .flatMap((j) => (j.tall ? [j, { ...j, n: `${j.n}-tall`, shot: j.tall, upright: true }] : [j]))
  .filter((j) => names === 'all' || names.split(',').includes(j.n))

;(async () => {
  const { b, p } = await open({ w: 640, h: 400 })
  p.setDefaultTimeout(900000)
  await p.goto('http://localhost:5199/index.html#/privacy')
  await p.waitForTimeout(800)
  await withRider(p)
  await withCamera(p)
  for (const c of jobs) {
    const wide = c.upright ? 2 * Math.round(H * 0.3) : +W
    const info = await p.evaluate(async ([c, W, H, TAKES]) => {
      const { makeRoad } = await import('/src/world/path.ts')
      const { buildCourse } = await import('/src/lib/course.ts')
      const { parseGpx } = await import('/src/lib/gpx.ts')
      const { cleanOutfit, dressOf } = await import('/src/lib/riderLook.ts')
      const gpx = await (await fetch(`/courses/${c.course ?? 'test-hills'}.gpx`)).text()
      const r = makeRoad(buildCourse(parseGpx(gpx).points, { id: 'test-hills', name: 't', source: 'builtin' }))
      const css = getComputedStyle(document.documentElement)
      const color = (k) => css.getPropertyValue(k).trim()
      window.old?.dispose()
      const cv = document.createElement('canvas')
      const w = (window.old = await riding(cv, r, 'day', c.friend ? { at: 0, color: color('--ww-friend'), mine: '' } : null))
      const wears = (o) => dressOf(cleanOutfit(o))
      w.dress(wears(c.wear ?? {}), c.friend ? wears(c.friend) : null)

      let s = c.end !== undefined ? r.finish + c.end : c.top !== undefined ? w.tops.reduce((a, t) => (r.ele(t) > r.ele(a) ? t : a), w.tops[0]) + c.top : r.fromRide(c.m)
      const P = r.at(s)
      if (c.sun !== undefined) w.sunAz = Math.atan2(P.dz, P.dx) + (c.sun * Math.PI) / 180
      if (c.back) w.reach = { road: [700, 400], grass: [150, 40] }
      const snap = await camera(w, W, H, TAKES)
      await document.fonts.load("700 46px 'Archivo Variable'")
      if (c.ghosts) {
        w.race([['Dec 24', '1:02:14'], ['Dec 19', '1:03:20'], ['Dec 12', '1:04:05']].map(([name, fact], i) => ({ name, fact, color: w.zone.clone().set(color(`--ww-ghost-${i + 1}`)) })))
        w.ghosts.ready = true
      }

      // The camera: the director's own view, drifting around the rider, who keeps their place in the picture.
      const { shot: o, sway: [turn, near, high] = [0, 0, 0] } = c
      const [dx, dz] = [o.ahead + o.back, o.aside - o.side]
      let yaw = Math.atan2(dz, dx)
      if (yaw < -2) yaw += 2 * Math.PI
      const A = { turn: Math.atan2(o.side, o.back), r: Math.hypot(o.back, o.side), up: o.up, yaw, pitch: (o.over - o.up) / Math.hypot(dx, dz), fov: o.fov }
      const down = (v) => Math.atan2(0.85 - v.up, v.r)
      const loop = (c.sec ?? 11) - 1
      let t = 0
      w.director.step = () => {
        const [a, b] = [Math.sin((2 * Math.PI * t) / loop), Math.cos((2 * Math.PI * t) / loop)]
        const by = (a * turn * Math.PI) / 180
        const v = Object.assign(w.director.view, A, { turn: A.turn + by, yaw: A.yaw - by, r: A.r * (1 + near * b), up: A.up + high * a })
        v.pitch += down(v) - down(A)
      }
      await w.fill(s, () => true)
      w.scene.traverse((o) => {
        const g = o.geometry?.parameters
        // The tall banners are read from behind here, so they are turned to face the camera.
        if (g && g.width === 1 && g.height === 3.8) o.rotation.y = Math.PI
        // The board at a summit and its legs.
        if (c.bare && !c.upright && g && g.width === 3 && g.height === 1.5 && o.children.length) for (const m of [o, o.parent.children[o.parent.children.indexOf(o) + 1]]) m.visible = false
      })

      const v = c.v ?? 9
      const rpm = c.rpm ?? 90
      const acts = [...(c.acts ?? [])]
      let crank = 0
      const step = (dt) => {
        s += v * dt
        t += dt
        crank += (dt * rpm * 2 * Math.PI) / 60
        // Nothing may still be growing in a picture. A ride has a little time for that in every frame, a film has all it needs.
        while (w.updateChunks(1e4));
        while (w.slide(w.grass, 10, ...w.reach.grass, w.buildGrass, 99));
        const wave = Math.sin((2 * Math.PI * t) / loop)
        if (c.ghosts) w.pack([s + 4.6 - wave * 0.7, s + 10 + wave, s - 9], [84, 90, 78], s, dt, 40 + t)
        if (c.friend) {
          w.together({ here: true, beside: true, place: s, rpm: 84, name: 'Ben', fact: '214 W' }, false, '', s, v, dt, 40 + t)
          w.me.mesh.visible = false
        }
        while (acts.length && t >= acts[0][0]) {
          const [, who, what] = acts.shift()
          ;(who === 'friend' ? w.friend.cyclist : w.rider).do(what)
        }
        // The first second and the last lie over each other: eyes on the road in both.
        for (const e of [-2, loop - 2]) if (t >= e && t - dt < e) for (const r of [w.rider, w.friend?.cyclist]) if (r) Object.assign(r.habits.life.glance, { at: 'road', left: 4 })
        w.work = { rpm, effort: c.effort ?? 0.7 }
        w.frame(s, v, dt, 40 + t, Math.sin(crank), crank)
      }
      const warm = c.warm ?? 8
      s -= v * warm
      t = -warm
      for (let i = 0; i < warm * 10; i++) step(0.1)
      t = 0
      window.go = (dt) => snap((part) => step(dt * part))
      window.skip = step
      return { s: Math.round(s), len: Math.round(r.len), finish: r.finish, ele: Math.round(r.ele(s)), grade: +(w.gradeAt(s) * 100).toFixed(1) }
    }, [c, wide, +H, TAKES])
    const n = mode === 'still' ? 1 : Math.round(c.sec * fps)
    fs.mkdirSync(mode === 'still' ? 's' : `out/${c.n}`, { recursive: true })
    const t0 = Date.now()
    if (mode === 'still') for (let i = 0; i < at * fps; i++) await p.evaluate((dt) => skip(dt), 1 / fps)
    for (let i = 0; i < n; i++) {
      save(mode === 'still' ? `s/${c.n}.jpg` : `out/${c.n}/${String(i).padStart(4, '0')}.jpg`, await p.evaluate((dt) => go(dt), 1 / fps))
      if (i === 9) console.log(c.n, (Date.now() - t0) / 10, 'ms a frame')
    }
    console.log(c.n, 'done', JSON.stringify(info), Date.now() - t0, 'ms')
  }
  await b.close()
})().catch((e) => {
  console.log('FAIL', e.message.slice(0, 600))
  process.exit(1)
})
