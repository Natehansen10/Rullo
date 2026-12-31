# Landing page

Dec 28, 2026. Nate asked for a promotional page with images of the app, what it does, how it compares with Zwift, charts and a demo, that gets people to sign up. The first version was a ride that scrolling played.

Dec 29, 2026. He turned that down: "It's not smooth, it is hard to read". He loves animation but wants no scrolling effect, and daytime colors on this page. From two new mockups he picked **"Hold to ride"**, with new words: every title names something Rullo does. "The hill pushes back" said nothing to him.

## Who sees it

- `#/welcome` shows it to anyone. The login page's wordmark links there.
- The bare address (`/` or `#/`) shows it to a browser that has never used Rullo: no `ww.` key in its storage. The address becomes `#/welcome`, so Back from the sign-up page returns to it and `#/` always means the app.
- Every other address opens the app as before: a friend's invite, `#/ride`, a sign-in link, Strava's return, `?fake=1`. Only campaign words (`utm_...`, `ref`, `gclid`, `fbclid`) may be on a landing link.
- Since the login rule of Dec 28, 2026 (`docs/navigation.md`): a browser that is signed in opens the app, one that used Rullo but is signed out opens the login page, and nothing on the landing page leads into the app without an account. The demo is the ride and its summary only.
- `src/Root.tsx` decides. The page and the app are separate downloads. Once the app is on it stays on, so a ride under way is never lost to the landing page.

## The page

- **The film at the top** (`src/landing/Hero.tsx`) plays by itself in five parts, ten seconds each: your trainer, real hills, your course, a friend, Strava. The hills at the foot are the menu of the parts.
- **Hold to ride:** holding the round button (or Space or Enter on it) brings up the watts, the color of their zone and the speed of the film. Speed comes from the app's own physics; the rider is made up (250 W FTP).
- **What you can do:** a workout whose blocks can be dragged, a phone that can be tapped, a course, a friend, past rides, Strava, and the map. Design a route on a real map shipped on Dec 29, 2026 (`docs/plan-a-ride.md`), so its "Coming later" is gone.
- **Read any second of your ride:** a sample chart that is read by pointing, touching or the arrow keys.
- Then Rullo or Zwift, three steps on picture cards, questions, and one last film.
- The header scrolls away with the film. It used to follow, and lay over other words.
- Always light, whatever the rider's Appearance or the clock says: `setPageLight` in `src/lib/theme.ts`, and the script in `index.html` for the first frame.

## The films

Six loops of 30 frames a second in `src/landing/film/`, shot inside the riding world by day: 2560 x 1440, and a 864 x 1440 cut for a screen held upright (ghosts is only a tile: 1600 x 900, no cut). A film is fetched when it is near the screen or next in line, so the page opens with one, and shows its first frame until it can play. One button pauses them all. A browser that asks for less motion opens with them paused.

To shoot them again, when the world's look changes:

1. `npx vite --port 5199`, and a folder to work in. Playwright and ffmpeg must be installed.
2. `node <repo>/scripts/landing/shoot.cjs <repo>/scripts/landing/films.json meadow 2560 1440 30 clip`, and the same for `climb`, `summit`, `friend` and `finish`; `ghosts` at 1920 1080. About a second a frame without a graphics card. Do not edit `src` while it runs.
3. `<repo>/scripts/landing/pack.sh meadow 0.6` and so on. The number is where the rider is across the picture, for the tall cut: meadow 0.6, climb 0.64, summit 0.52, friend 0.7, finish 0.56, ghosts 0.5

The three pictures in "Start in three steps" (`film/step-*.webp`, 1600 x 1200) come from the same script: make a folder named `s`, run `shoot.cjs <repo>/scripts/landing/steps.json all 1600 1200 30 still`, then give each one the color filter in `pack.sh` (`G`, with `hqdn3d=3:3:3:3`) and save it as webp at quality 80.

The hills and the sample ride's watts are in `src/landing/sample.json`.

What a shared link shows is in `docs/link-card.md`.

## The demo ride

`/?demo=1#/ride` is the real app with a pretend rider: it sets up Test Hills, connects, starts, and gives the visitor two buttons (and the arrow keys) for the watts. `src/lib/demo.ts` keeps it apart from the visitor's own things: storage is swapped for one in memory before the app runs, rides go to a database named `rullo-demo` that is emptied each time, accounts are off, and leaving is a full page load. Demo rides are marked fake, so they can never go to Strava.

## The claims

- Zwift's side of the comparison was read on zwift.com/pricing on Dec 28, 2026, US prices. Read it again before changing a row, and change the date.
- The trainer never gets easier than flat road (`GRADE_MIN_PCT`), so the page says "when it levels out, it eases off" and claims nothing about descents. The hills are followed when no workout is running.
- "Automatic Strava uploads" is true for riders Strava lets in: Rullo's Strava app must allow more than its owner (strava.com/settings/api) before strangers can connect.
- "67" workouts is the built-in list since Dec 31, 2026 (`docs/workout-library.md`). It was 35 when the page was built.
- "Free. No trial, no card, no ads" and "One friend, by link" describe the app as it is. Riding with a friend had not been tried between two homes when this was written.
- No rider counts, reviews or quotes until there are real ones.

## Not checked

Safari, Firefox and a real phone.

## Undo

Revert the pull request. Nothing saved changes, and no table or setting depends on it.
