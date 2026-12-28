# Landing page

Dec 28, 2026. Nate asked for a promotional page with images of the app, what it does, how it compares with Zwift, charts and a demo, that gets people to sign up. He was shown two mockups and picked "The page is a ride" over a simple one.

## Who sees it

- `#/welcome` shows it to anyone. The login page's wordmark links there.
- The bare address (`/` or `#/`) shows it to a browser that has never used Rullo: no `ww.` key in its storage. The address becomes `#/welcome`, so Back from the sign-up page returns to it and `#/` always means the app.
- Every other address opens the app as before: a friend's invite, `#/ride`, a sign-in link, Strava's return, `?fake=1`. Only campaign words (`utm_...`, `ref`, `gclid`, `fbclid`) may be on a landing link.
- Since the login rule of Dec 28, 2026 (`docs/navigation.md`): a browser that is signed in opens the app, one that used Rullo but is signed out opens the login page, and nothing on the landing page leads into the app without an account. The demo is the ride and its summary only.
- `src/Root.tsx` decides. The page and the app are separate downloads. Once the app is on it stays on, so a ride under way is never lost to the landing page.

## The ride

212 frames, shot inside the riding world in 4K. A canvas draws the one for the place scrolled to (`src/landing/scrub.ts`). There are two sets:

- **To scroll through:** 1920 px, about 16 MB (spread-out ones first, so scrolling works after the first few). Phones get every second frame, cropped tall, 4 MB.
- **At rest:** the same frame in 4K (3840 x 2160, or 1344 x 2160 on a phone), 100 to 400 KB, fetched only where the scroll stops and faded in. Every second frame has one, so the ride always comes to rest on one of those. On Dec 28, 2026 Nate said the pictures looked blurry on his screen: the first version had 1440 px frames only.

A screen no wider than the scrolling set gets no 4K frames. A browser that asks to save data gets a few frames and no 4K. One that asks for less motion gets a few frames, and the 4K picture at each caption.

The watts are written by hand to fit the pictures. Speed comes from the app's own physics, grade and miles from the road.

To shoot it again, when the world's look changes:

1. `npx vite --port 5199`, and make a folder `f` where you run the shooter.
2. `node scripts/landing/shoot.cjs drop`, then `steep`, `climb`, `night`, `finish`. A few minutes each. Do not edit `src` while it runs: the dev server reloads the page and the run stops. Playwright must be installed.
3. `python3 scripts/landing/pack.py f`
4. `node scripts/landing/samples.cjs` makes the workout cards and the sample ride summary again.

`public/brand/share.jpg` is the picture a shared link shows.

## The demo ride

`/?demo=1#/ride` is the real app with a pretend rider: it sets up Test Hills, connects, starts, and gives the visitor two buttons (and the arrow keys) for the watts. `src/lib/demo.ts` keeps it apart from the visitor's own things: storage is swapped for one in memory before the app runs, rides go to a database named `rullo-demo` that is emptied each time, accounts are off, and leaving is a full page load. Demo rides are marked fake, so they can never go to Strava.

## The claims

- Zwift's side of the comparison was read on zwift.com/pricing on Dec 28, 2026, US prices. Read it again before changing a row, and change the date.
- "35 workouts" is the built-in list on that day.
- "Free. No trial, no card, no ads" and "One friend, by link" describe the app as it is. Riding with a friend had not been tried between two homes when this was written.
- No rider counts, reviews or quotes until there are real ones.

## Not checked

Safari, Firefox, a real phone, and how smooth the scroll is on a slow computer.

## Undo

Revert the pull request. Nothing saved changes, and no table or setting depends on it.
