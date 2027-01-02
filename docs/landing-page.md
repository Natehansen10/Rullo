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

Six loops of ten seconds in `src/landing/film/`, 30 frames a second, shot inside the riding world by day. Every frame is 16 pictures taken while the shutter is open, laid over each other, so what moves blurs as it does on film. Shot again on Dec 31, 2026 with the new rider and bike. The first one, which the page waits for, went from 9.6 MB to 2.6 MB.

| File | For |
| --- | --- |
| `<name>.mp4` | Most screens: 1920 x 1080, AV1 |
| `<name>-large.mp4` | A film that fills a window with more pixels across than that, on a quick connection: 2560 x 1440, AV1 |
| `<name>-tall.mp4` | A place that is higher than wide, a phone mostly: 864 x 1440, AV1. Shot for it, not cut out of the wide one |
| `...-h264.mp4` | A browser that cannot play AV1, at the size it was shot. That is Safari on devices older than the iPhone 15 Pro and the M3 |
| `<name>.webp` | The film's own first frame, shown until it can play, so nothing jumps |

`ghosts` is only a tile: 1600 x 900, no large or tall one. `src/landing/film.ts` picks the file.

- **The page opens with one film.** The next one at the top is fetched when this one is half way, and those further down when they are near the screen.
- **One button pauses them all.** A browser that asks for less motion opens with them paused.
- **Nobody rides behind the words.** At the top of a phone the words end 43% of the way down, so in the tall films every face, raised hand and name tag is lower than that. The titles are two lines on every phone: a third line would push the buttons over a face. Look at 393 x 660 (a phone with the browser's bars showing) after changing a word or a camera. Further down the page the words are at the foot, and the same films are moved up in `landing.css`.
- **The summit's wide film has no summit board** (`bare` in `films.json`): its letters stood behind the page's own. In the riding world the board is still there.

To shoot them again, when the world's look changes:

1. `npx vite --port 5199`, and a folder to work in. Playwright and ffmpeg (with libsvtav1) must be installed.
2. `node <repo>/scripts/landing/shoot.cjs <repo>/scripts/landing/films.json meadow,climb,summit,friend,finish 2560 1440 30 clip`, the same names with `-tall` after them, and `ghosts` at `1600 900`. One to two seconds a frame on a laptop, about an hour in all. Do not edit `src` while it runs.
3. The three pictures in "Start in three steps" come from the same script: `shoot.cjs <repo>/scripts/landing/steps.json all 1600 1200 30 still`.
4. `node <repo>/scripts/landing/pack.cjs all` colors them, joins the last second to the first and writes every file above.

`films.json` says where the camera stands and what the riders do. A change to a wide shot does not change the tall one: each has its own.

The hills and the sample ride's watts are in `src/landing/sample.json`.

What a shared link shows is in `docs/link-card.md`.

## The demo ride

`/?demo=1#/ride` is the real app with a pretend rider: it sets up Test Hills, connects, starts, and gives the visitor two buttons (and the arrow keys) for the watts. `src/lib/demo.ts` keeps it apart from the visitor's own things: storage is swapped for one in memory before the app runs, rides go to a database named `rullo-demo` that is emptied each time, accounts are off, and leaving is a full page load. Demo rides are marked fake, so they can never go to Strava.

## The claims

- Zwift's side of the comparison was read on zwift.com/pricing on Dec 28, 2026, US prices. Read it again before changing a row, and change the date.
- The trainer never gets easier than flat road (`GRADE_MIN_PCT`), so the page says "when it levels out, it eases off" and claims nothing about descents. The hills are followed when no workout is running.
- "Automatic Strava uploads" is true for riders Strava lets in: Rullo's Strava app must allow more than its owner (strava.com/settings/api) before strangers can connect.
- "68" workouts is the built-in list since Jan 2, 2027 (`docs/workout-library.md`). It was 67 from Dec 31, 2026, and 35 when the page was built.
- "Free. No trial, no card, no ads" and "One friend, by link" describe the app as it is. Riding with a friend had not been tried between two homes when this was written.
- No rider counts, reviews or quotes until there are real ones.

## Not checked

Safari, Firefox and a real phone.

## Undo

Revert the pull request. Nothing saved changes, and no table or setting depends on it.
