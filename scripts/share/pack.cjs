// Makes the files a shared link shows, of what shoot.cjs left in a folder. See docs/link-card.md.
//   node scripts/share/pack.cjs <the folder>  ->  public/brand/share-card-2.jpg, share-invite-2.jpg and share-card-2.mp4. Needs ffmpeg: FFMPEG=its path, if it is not a command.
// In the video a ring of light leaves the rider at 2.9 s and turns day to night.
const { execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const { open, save } = require('../covers/lib.cjs')
const dir = path.resolve(process.argv[2])
const BRAND = path.join(__dirname, '../../public/brand')
const ffmpeg = (...a) => execFileSync(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', ...a], { stdio: 'inherit' })
const read = (f) => 'data:image/jpeg;base64,' + fs.readFileSync(`${dir}/${f}.jpg`).toString('base64')

;(async () => {
  for (const n of ['share-card', 'share-invite']) if (fs.existsSync(`${dir}/${n}.jpg`)) ffmpeg('-i', `${dir}/${n}.jpg`, '-q:v', '4', '-huffman', 'optimal', `${BRAND}/${n}-2.jpg`)
  if (fs.existsSync(`${dir}/night209.jpg`)) {
    fs.mkdirSync(`${dir}/film`, { recursive: true })
    const { b, p } = await open()
    await p.evaluate(() => {
      const picture = async (src) => {
        const im = new Image()
        im.src = src
        await im.decode()
        return im
      }
      const sheet = () => Object.assign(document.createElement('canvas'), { width: 1200, height: 630 }).getContext('2d')
      /** k: 0 to 1, how far the ring has come. It is a little flat, as on the ground. */
      window.turn = async (day, night, k) => {
        const [a, n] = [sheet(), sheet()]
        const R = k ** 1.7 * 980 - 20
        /** Fills a sheet with rings around the rider: strength(r) at r pixels from them. */
        const rings = (x, how, color, strength) => {
          x.save()
          x.globalCompositeOperation = how
          x.translate(560, 400)
          x.scale(1, 0.8)
          const g = x.createRadialGradient(0, 0, 0, 0, 0, 1400)
          for (let i = 0; i <= 700; i++) g.addColorStop(i / 700, color(Math.min(1, Math.max(0, strength(i * 2)))))
          x.fillStyle = g
          x.fillRect(-1400, -1400, 2800, 2800)
          x.restore()
        }
        n.drawImage(await picture(night), 0, 0)
        rings(n, 'destination-in', (s) => `rgb(0 0 0 / ${s})`, (r) => (R - r) / 26 + 0.5)
        a.drawImage(await picture(day), 0, 0)
        a.drawImage(n.canvas, 0, 0)
        rings(a, 'screen', (s) => `rgb(${255 * s} ${140 * s} ${64 * s})`, (r) => (Math.exp(-(((r - R) / 9) ** 2)) + 0.45 * Math.exp(-(((r - R) / 34) ** 2))) * Math.min(1, k * 6))
        return a.canvas.toDataURL('image/jpeg', 0.97)
      }
    })
    for (let i = 0; i < 210; i++) {
      const id = String(i).padStart(3, '0')
      const k = (i / 30 - 2.9) / 1.35
      if (k < 0 || k >= 1) fs.copyFileSync(`${dir}/${k < 0 ? 'day' : 'night'}${id}.jpg`, `${dir}/film/${id}.jpg`)
      else save(`${dir}/film/${id}.jpg`, await p.evaluate((a) => turn(...a), [read(`day${id}`), read(`night${id}`), k]))
    }
    await b.close()
    ffmpeg('-framerate', '30', '-i', `${dir}/film/%03d.jpg`, '-vf', 'scale=in_color_matrix=bt601:in_range=full:out_color_matrix=bt709:out_range=tv,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '22', '-movflags', '+faststart', `${BRAND}/share-card-2.mp4`)
  }
  for (const f of fs.readdirSync(BRAND)) if (/-2\./.test(f)) console.log(f, fs.statSync(`${BRAND}/${f}`).size)
})()
