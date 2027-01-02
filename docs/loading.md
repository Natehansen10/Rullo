# Loading

Dec 31, 2026. Nate asked for everything to load faster.

## What it takes

Seconds, before and now:

| | Connection | First visit | Later visits |
| --- | --- | --- | --- |
| Landing page, until its film plays | Wi-Fi | 0.52 to 0.38 | 0.39 to 0.29 |
| | 4G | 1.00 to 0.65 | 0.51 to 0.30 |
| | 4G, a phone | 1.70 to 1.23 | 1.41 to 1.01 |
| Sign-in page, all of it | 4G | 0.98 to 0.88 | 0.50 to 0.20 |
| Start page, all of it | Wi-Fi | 1.77 to 0.47 | 1.77 to 0.36 |
| | 4G | 3.51 to 1.27 | 3.42 to 0.43 |
| Ride pressed, until the road is there | Fast | 3.64 to 2.88 | 1.06 to 0.78 |
| | 4G | 4.50 to 3.00 | 1.33 to 0.80 |
| The demo ride's own link | Fast | 4.92 to 3.75 | 2.55 to 1.72 |
| | 4G | 8.34 to 5.26 | 6.50 to 2.15 |
| Edit profile, until the rider stands there | Fast | 4.52 to 3.67 | 1.79 to 1.19 |

The landing page's first visit fetches 2.8 MB. It was 14.6. A later visit fetches nothing that has not changed.

Nate's laptop, the production build, Edge without a window, the middle of three runs each. "First" is a browser that has never seen Rullo, "later" the same one again. 4G is 10 Mb/s with 70 ms to the server and back, Wi-Fi 40 Mb/s with 25 ms. The road and its first seconds run as smoothly as before, 58 to 60 frames a second there, at the same level of detail.

## What does it

**One trip, not five.** Left alone, a browser finds a page's files step by step: the page, its code, what that code asks for, then the letters and the first picture. The build writes a list for each page into `index.html` (`early` there and in `vite.config.ts`), and the browser asks for the whole list at once. The dev server has no lists.

**Files are kept.** `vercel.json` lets a browser use the copy it has at once and look for a newer one meanwhile (`stale-while-revalidate`). Before, it asked about every file on every visit, and waited.

| What | How |
| --- | --- |
| Code, letters, films (`/assets`) | Kept. A changed file has a new name, so a release is seen at once |
| Pictures (`/brand`, `/covers`, `/fitness`, `/riders`), roads and workouts | Kept. A changed one with the same name is seen one visit late |
| The pages, and the lists of roads and workouts (`index.json`) | Asked for every time |

- Vercel takes `stale-while-revalidate` out of the header unless `Vercel-CDN-Cache-Control` is there too ([their docs](https://vercel.com/docs/caching/cache-control-headers)).
- It lasts a year because Vercel counts a file's age from the release. A week would be over after a week without one.
- Not `immutable`: a browser that is told "no such file" in the seconds of a release would believe that for a year.

**Workouts come all at once.** The 32 files were fetched one after another, and the start page waited for the last one.

**The films are well under half the size** (all six: 51 MB to 20 MB), and the next one is fetched when the first is half way (`docs/landing-page.md`).

**The ride** (`src/world`), in this order:

1. The 3D code, the rider's shapes and the road are asked for together. On any other page they were fetched after 2.5 seconds.
2. Shaders take the graphics card longest. All of them are asked for the moment the world is made, before there is any land (`World.rehearse`).
3. The land the camera sees is built, near to far. The rest follows in the first seconds of the ride (`fill` with `hurry`).
4. One picture is drawn as soon as the shaders are ready, while land is still being built. The card does part of its work only then (`World.wake`).
5. The level of detail comes from how slow one level was, not from trying them all (`fitting` in `detail.ts`). It starts from the last ride's level and goes either way.
6. The loading screen waits at most 0.4 seconds more for the riders' faces. After that they come when they come: from behind nobody can tell.

The land itself is the same, tree for tree and blade for blade: the old code and the new were run side by side on six places.

**The rider's editor** fetches its shapes while the Profile page is read, and builds the land while the largest file is on its way.

## Before adding something

- **A letter, picture or code file a first screen needs** goes on that page's list in `vite.config.ts`.
- **Never fetch in a loop** that waits for each answer. `Promise.all`.
- **Something new on the road with paint of its own** needs a stand-in in `kit` in `world.ts`, or its shader is asked for too late.
- **Do not ask the graphics card anything between two drawings.** It answers when it is done with the first. Shader errors are checked on the dev server only.
- **Long work on the page** stops for breath with `breathe()` (`src/lib/breathe.ts`), not `setTimeout`, which a browser holds back 4 ms each time.

## Still slow

- **The first ride and the first look at the editor on a computer:** about 3 and 4 seconds. Nearly all of it is the graphics card getting its shaders ready, the skin's most of all. It remembers them afterwards, until the browser or its driver is updated.

## Not done

- A service worker for speed. It can hold on to an old version of the app, and the browser's own store does the job. Since Jan 2, 2027 there is one for no internet only (`docs/offline.md`).
- Starting the riding world out of sight while another page is open. That page would stutter.

## Measure it again

1. `npx vite build`, then serve `dist` with the headers of `vercel.json`, over HTTP/2.
2. Open it in a new browser profile, with the connection slowed down in DevTools. A profile that has seen the riding world has its shaders too, so measure both.
3. The loading screen of a ride is done when `.ww-world-loading` has `data-done`, the editor when `.pg-me-live` has `data-on`.

## Undo

Revert the pull request. Nothing saved changes. A browser may use a kept file once more after that.
