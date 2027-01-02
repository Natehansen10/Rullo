import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

/**
 * Left alone, a browser finds what a page opens with one step at a time: the page, its code, the code and styles
 * that asks for, then the letters and the first picture. This writes the lists into the script at the top of
 * index.html (`early` there), which asks for all of a page's files at once.
 */
function early(): Plugin {
  return {
    name: 'early',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html, { bundle = {}, filename }) {
        if (!html.includes('/*early*/')) return
        const all = Object.values(bundle)
        /** A page's own code and the code and styles that needs, less what `had` holds. */
        const code = (page: string, had = new Set<string>()) => {
          const found = new Set<string>()
          const add = (name: string) => {
            const chunk = bundle[name]
            if (chunk?.type !== 'chunk' || found.has(name) || had.has(name) || html.includes(name)) return
            found.add(name)
            chunk.imports.forEach(add)
            chunk.viteMetadata?.importedCss.forEach((css) => html.includes(css) || had.has(css) || found.add(css))
          }
          const own = all.find((f) => f.type === 'chunk' && f.moduleIds.some((id) => id.endsWith(page)))
          if (!own) throw new Error(`early: no ${page} in the build`)
          add(own.fileName)
          return found
        }
        /** Where the build put a file, whose name ends in `name`. */
        const file = (name: string) => {
          const own = all.find((f) => f.type === 'asset' && f.originalFileNames.some((n) => n.endsWith(name)))
          if (!own) throw new Error(`early: no ${name} in the build`)
          return own.fileName
        }
        const ask = (names: Iterable<string>) => [...names].map((n) => (n.endsWith('.css') ? { rel: 'preload', as: 'style', crossorigin: '', href: '/' + n } : { rel: 'modulepreload', crossorigin: '', href: '/' + n }))
        const letters = ['/archivo-latin-wdth-normal.woff2', '/dm-serif-display-latin-400-italic.woff2'].map((n) => ({ rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: '', href: '/' + file(n) }))
        const still = (name: string, media: string) => ({ rel: 'preload', as: 'image', fetchpriority: 'high', media, href: '/' + file(`/film/${name}.webp`) })
        const app = code('/src/AppEntry.tsx')
        const lists = {
          // The same line between the two as isTall in src/landing/film.ts.
          landing: [still('meadow', '(min-aspect-ratio: 3/4)'), still('meadow-tall', 'not all and (min-aspect-ratio: 3/4)'), ...ask(code('/src/landing/LandingPage.tsx')), ...letters],
          app: [...ask(app), ...letters],
          // What there is to ride. The app reads both as it starts, whichever page it opens on.
          catalog: ['/courses/index.json', '/workouts/index.json'].map((href) => ({ rel: 'preload', as: 'fetch', crossorigin: '', href })),
          ride: [...ask(code('/src/world/stage.ts', app)), { rel: 'preload', as: 'fetch', crossorigin: '', href: '/' + file('/figure/road.bin') }],
        }
        if (filename.endsWith('index.html')) return html.replace('/*early*/ {}', () => JSON.stringify(lists))
      },
    },
  }
}

/**
 * Writes /sw.js, which keeps a copy of Rullo for when there is no internet (docs/offline.md): the app, the
 * riding world, and the roads and workouts that come with it. Not the films or the pictures, which a ride
 * does not need.
 */
function offline(): Plugin {
  return {
    name: 'offline',
    apply: 'build',
    writeBundle({ dir = 'dist' }, bundle) {
      const built = Object.keys(bundle).filter((n) => /\.(js|css)$|-latin-(wdth|wght|400)-.*\.woff2$|\/road-.*\.bin$/.test(n) && !/LandingPage/.test(n))
      const shipped = ['courses', 'workouts'].flatMap((d) => readdirSync(join(dir, d)).map((n) => `${d}/${n}`))
      const files = [...built, ...shipped, 'brand/rullo-wordmark-solid.svg'].sort()
      const hash = createHash('sha256').update(readFileSync(join(dir, 'index.html')))
      files.forEach((n) => hash.update(n).update(readFileSync(join(dir, n))))
      const put = (text: string, mark: string, by: string) => {
        if (!text.includes(mark)) throw new Error(`offline: no ${mark} in sw.js`)
        return text.replace(mark, () => by)
      }
      const sw = put(readFileSync('src/offline/sw.js', 'utf8'), '/*version*/', hash.digest('hex').slice(0, 12))
      writeFileSync(join(dir, 'sw.js'), put(sw, '/*files*/ []', JSON.stringify(files.map((n) => '/' + n))))
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), early(), offline()],
  build: {
    // The app, the phone remote as a small page of its own, and the pages a ride invite and a sent road link to.
    rollupOptions: { input: { main: 'index.html', remote: 'remote.html', with: 'with/index.html', road: 'road/index.html' } },
  },
})
