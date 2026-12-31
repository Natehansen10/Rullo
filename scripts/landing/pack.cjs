// Makes the landing page's films and pictures of what shoot.cjs left in out/ and s/. See docs/landing-page.md.
//   node <repo>/scripts/landing/pack.cjs <name,name|all>, run where shoot.cjs was run. Needs ffmpeg with libsvtav1: FFMPEG=its path, if it is not a command.
// Into src/landing/film: <name>.mp4, AV1 at 1080 lines · <name>-large.mp4, AV1 at all 1440, for large screens · <name>-h264.mp4 for a browser without AV1 · <name>.webp, the first frame, or the picture
const { execFileSync } = require('child_process')
const fs = require('fs')
const path = require('path')
const FILM = path.join(__dirname, '../../src/landing/film')
const FPS = 30
const ffmpeg = (...a) => execFileSync(process.env.FFMPEG || 'ffmpeg', ['-v', 'error', '-y', ...a], { stdio: 'inherit', env: { ...process.env, SVT_LOG: '1' } })

// The shadows and the middle up, less red, a fifth more color. All in 16 bits: in 8 a clear sky shows steps.
const DEEP = 'scale=in_color_matrix=bt601:in_range=full,format=gbrp16le'
const LOOK = "curves=all='0/0 0.22/0.31 0.5/0.62 0.8/0.89 1/1',colorbalance=rm=-0.05:gm=0.012:bm=0.01:rh=-0.03:gh=0.012,colorchannelmixer=rr=1.1402:rg=-0.1174:rb=-0.0228:gr=-0.0598:gg=1.0826:gb=-0.0228:br=-0.0598:bg=-0.1174:bb=1.1772"
// A little noise off, and the last second dissolves into the first, so it loops.
const loop = (frames) => `[0]format=yuv420p16le,hqdn3d=1:1:3:3,${DEEP},split[a][b];[a]trim=start_frame=${FPS}:end_frame=${frames},setpts=PTS-STARTPTS,fps=${FPS}[on];[b]trim=start_frame=0:end_frame=${FPS},setpts=PTS-STARTPTS,fps=${FPS}[first];[on][first]xfade=transition=fade:duration=1:offset=${(frames - 2 * FPS) / FPS}`
const VIDEO = 'out_color_matrix=bt709:out_range=tv'
const TAGS = 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv'
const AV1 = (crf) => ['-pix_fmt', 'yuv420p10le', '-c:v', 'libsvtav1', '-preset', '4', '-crf', String(crf), '-g', '9999', '-svtav1-params', 'tune=0:scd=0:enable-variance-boost=1']
const H264 = (crf) => ['-pix_fmt', 'yuv420p', '-c:v', 'libx264', '-preset', 'veryslow', '-crf', String(crf), '-g', '9999', '-maxrate', '9M', '-bufsize', '14M']
/** Squeezed harder than the others: confetti in every corner hides it, and the ghosts are only ever a small tile. */
const MORE = { finish: 4, ghosts: 7 }
const webp = (from, filters, to) => ffmpeg('-i', from, '-frames:v', '1', '-vf', `${filters},format=bgra`, '-c:v', 'libwebp', '-q:v', '80', '-compression_level', '6', `${FILM}/${to}.webp`)

const all = () => [...(fs.existsSync('out') ? fs.readdirSync('out') : []), ...(fs.existsSync('s') ? fs.readdirSync('s').map((f) => f.slice(0, -4)) : [])]
for (const n of process.argv[2] === 'all' ? all() : process.argv[2].split(',')) {
  if (n.startsWith('step-')) webp(`s/${n}.jpg`, `format=yuv420p16le,hqdn3d=3:3:3:3,${DEEP},${LOOK},scale=1120:840:flags=lanczos`, n)
  else {
    const make = (to, size, how) =>
      ffmpeg('-framerate', String(FPS), '-i', `out/${n}/%04d.jpg`, '-filter_complex', `${loop(fs.readdirSync(`out/${n}`).length)},${LOOK},scale=${size}:flags=lanczos:${VIDEO},${TAGS}`, ...how, '-movflags', '+faststart', '-an', `${FILM}/${to}.mp4`)
    const wide = n !== 'ghosts' && !n.endsWith('-tall')
    const more = MORE[n.replace('-tall', '')] ?? 0
    make(n, wide ? '1920:1080' : 'iw:ih', AV1(39 + more))
    if (wide) make(`${n}-large`, 'iw:ih', AV1(43 + more))
    make(`${n}-h264`, 'iw:ih', H264(26 + more / 2))
    // The still is the film's own first frame, so nothing jumps when the film starts.
    webp(`${FILM}/${n}.mp4`, `scale=${wide ? '1600:900' : 'iw:ih'}:flags=lanczos:in_color_matrix=bt709:in_range=tv`, n)
  }
  for (const f of fs.readdirSync(FILM)) if (new RegExp(`^${n}(-large|-h264)?\\.`).test(f)) console.log(f, fs.statSync(`${FILM}/${f}`).size)
}
