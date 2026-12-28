// The landing page's workout cards and its sample ride summary, taken from the app itself.
// Needs `npx vite --port 5199`. Run from the repo root: node scripts/landing/samples.cjs
const fs = require('fs'), { execFileSync } = require('child_process')
const { open, seed } = require('../covers/lib.cjs')
const PICKS = { 'VO2 5x3': 'a3', 'Quick 15 - Zone 2 Spin': 'c6', 'Quick 15 - Tempo Bursts': 'b1', 'The Crucible Ring': 'd7', 'Sweet Spot 3x12': 'd2', 'FRNKLN - January 6': 'b3', 'The Smelting Pot IV': 'd1' }
;(async () => {
  const { b, p } = await open({ w: 1440, h: 900, dpr: 1.5 })
  await seed(p, { 'ww.worldLight': 'night' })
  const cards = await p.evaluate(async (picks) => {
    const { loadWorkouts } = await import('/src/lib/workouts.ts'), { flatten, totalS } = await import('/src/lib/workout.ts')
    const all = await loadWorkouts(false)
    console.log(all.length)
    return Object.entries(picks).map(([name, cover]) => {
      const w = all.find((x) => x.name === name)
      if (!w) throw new Error(name + ': ' + all.map((x) => x.name).join('|'))
      const intervals = flatten(w)
      return { id: w.id, name, tag: w.tag, source: w.source, durationS: totalS(intervals), cover, description: '', rampTest: false, intervals: intervals.map(({ index, from, to, startS, durS }) => ({ index, from, to, startS, durS, label: '' })) }
    })
  }, PICKS)
  fs.writeFileSync('src/landing/cards.json', JSON.stringify(cards))
  // The last ride on a course, with no workout named: its numbers are made up, so it borrows no real workout's name.
  const id = await p.evaluate(async () => {
    const db = await new Promise((ok) => { const q = indexedDB.open('weem-watts'); q.onsuccess = () => ok(q.result) })
    const st = db.transaction('rides', 'readwrite').objectStore('rides')
    return new Promise((ok) => { const q = st.getAll(); q.onsuccess = () => { const r = q.result.filter((x) => x.courseId).pop(); delete r.workoutId; st.put(r).onsuccess = () => ok(r.id) } })
  })
  await p.goto(`http://localhost:5199/?fake=1&x=1#/rides/${id}`)
  await p.waitForTimeout(3500)
  await p.screenshot({ path: '/tmp/rullo-summary.png', fullPage: true })
  execFileSync('python3', ['-c', "from PIL import Image; im=Image.open('/tmp/rullo-summary.png').convert('RGB'); print(im.size); im.save('src/landing/summary.webp', quality=72, method=6)"], { stdio: 'inherit' })
  await b.close()
})()
