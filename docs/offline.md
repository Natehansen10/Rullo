# Rullo with no internet

Jan 2, 2027. Nate asked to go on with what was still open. Before this, a reload with no internet could not open Rullo, so a ride stopped there until the internet was back. Now the app opens, finds the ride and goes on with it.

## How it works

- Five seconds after the app opens, with no ride on, the browser fetches a copy of it (`src/lib/offline.ts`). A later visit checks for a newer one. Never on the landing page alone, in the demo or on the dev server.
- The copy is the app, the riding world, and the roads and workouts that come with it: 78 files, about 1.6 MB to fetch. Not the pictures and films. Pages without theirs are plain, and still work.
- **With internet the page always comes from the server.** A release is seen at once, as before. The copy is used only when the server cannot be reached, or has not answered in 8 seconds.
- A copy is complete or it is not kept. The one before it stays too, for a tab still open on that version.
- Anything that needs the internet still does: a first sign-in, sync, Strava, the planner's map, riding with a friend, the phone remote.

The code is `src/offline/sw.js`. The build fills in its version and its list of files and writes `/sw.js` (`offline` in `vite.config.ts`).

## Before adding something

- A new kind of file a ride needs must match a line in `offline` in `vite.config.ts`, or it is missing with no internet.
- Never answer a page from the copy first. That is how an app gets stuck on an old version.

## Checked

The built app, on a server that could be cut off, hang or change version:

- Cut off mid-ride: reload, Resume, connect, ride on, End Ride, summary.
- Cut off: Home, Workout, Plan, Fitness, ride setup, Profile, the planner and the riding world open.
- Signed in (with the stand-in for Supabase) and cut off: still signed in.
- A new version: seen on the first reload, and its copy replaces the old one.
- A server that never answers: open after 8.5 seconds.

Not checked: the live site with the Wi-Fi off, Safari, Firefox.

## Undo

Do not only revert: browsers that have `/sw.js` keep it. Revert, and put this in `public/sw.js`:

```js
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('rullo-offline-')).map((k) => caches.delete(k)))).then(() => self.registration.unregister())))
```

A plain revert does no harm either: the copy left behind is still only used with no internet.
