# Weem Watts App Scope

A free, browser-based indoor cycling app for the Wahoo Kickr Core 2. Built to replace a Zwift subscription and to train on the Ironman Montana bike course at home.

## Why it exists

- Ride the real bike indoors with clip-in shoes instead of the Peloton
- No Zwift ($19.99/mo) and no ROUVY ($19.99/mo), which holds the official IRONMAN course deal
- Fill the open gap: no free tool lets you rehearse a specific race course, run ERG on that course, or float course-aware numbers over a movie
- Long-term: "I want to ride my Ironman course on my Wahoo, for free"

## Build decisions

- **Platform:** Web app hosted on Vercel, opened in Chrome or Edge on desktop
- **Stack:** Vite + React + TypeScript + Tailwind, with shadcn/ui restyled to the design system. Plain HTML ruled out (rebuild later); Next.js ruled out until server features are needed.
- **Connection:** Web Bluetooth over FTMS, with Cycling Power as a fallback. No Wahoo proprietary protocol.
- **Repo:** GitHub repo "weem-watts" connected to Vercel
- **Design system:** [Weem Watts Design System](https://claude.ai/artifact/MwUnE5KEPgbmD8FAaiLfcs). Claude Code reads its README and tokens before writing any UI. The design prompt also writes DESIGN.md into the repo, and CLAUDE.md points to it.
- **Design rules in short:** warm light theme (off-white page, white panels), Archivo for everything, live power as the one big number in Cobalt (#1F4FD1), color only for actions, channels and states, no gradients, blur, purple or emoji. Switched from dark graphite and Ember orange on Nov 19, 2026.
- **Code reuse:** borrow only from MIT or Apache-2.0 repos (GPX Rider, Croissant Ride, serpentine). Read AGPL code (Auuki, OpenRadlr) and unlicensed code (ride-hud) for ideas only.
- **Units:** Miles
- **Not building:** 3D worlds, multiplayer
- **Server:** four stateless Vercel functions for Strava upload (Nov 21, 2026; see Strava upload below), and since Dec 6, 2026 optional accounts on Supabase (see Accounts below). Since Dec 28, 2026 riding needs a login (`docs/navigation.md`). The app must work with neither set up
- **Approach:** Built for personal use first. On Dec 6, 2026 Nate decided to open it to other people with their own accounts, ahead of the winter of use the scope first asked for.

## Phases

### v1: Live numbers (shipped Nov 19, 2026)

- Connect to the Kickr over FTMS: Request Control, then Reset
- Live power with a 1s / 3s / 10s toggle (3s default), cadence, speed, distance in miles, elapsed time
- Speed calculated from power on a flat road, so it stays consistent in any gear
- Auto-reconnect every 2 seconds, up to 30 tries. Gray out the numbers and show "Reconnecting" instead of freezing them
- Screen wake lock, a sample saved every second to IndexedDB, and FIT file download
- Time from timestamps, not timers, so a background tab doesn't drift
- A fake trainer for building without the bike
- **Cut:** accounts, heart rate, settings pages, themes, Strava
- **Done when:** open the link, connect the Kickr, ride 10 minutes with every number updating, and download the ride as a FIT file

### v1.5: Manual resistance (shipped Nov 19, 2026)

Ride in one gear and change resistance by hand, the way Nate rides indoors.

- FTMS Set Target Resistance Level (0x04): Request Control again after Reset, read the trainer's supported range (0x2AD6), and map it to 0 to 100%
- Direct step buttons on the ride screen: -10 / -5 / -1 and +1 / +5 / +10. Keys: arrows 1%, + / - 5%, Shift + arrows 10%
- Show the current level. Re-send it after every reconnect, and only send the latest level when the rider taps quickly
- Remember the last level between rides
- A clear message if the trainer doesn't support resistance control (Cycling Power fallback can't)
- The fake trainer responds to resistance so it can be built without the bike
- **Cut:** ERG, workouts, SIM, resistance in the FIT file
- **Done when:** in one gear, tapping plus makes the pedals noticeably harder within a second, and power rises at the same cadence

### v2: Race course

- Course picker before connecting: Free ride (flat road, as in v1) or a course. Each course shows distance and climbing
- Built-in courses ship with the app (`public/courses/`). Start with a generated "Test Hills" course; add an unofficial Montana file when one is found (112-mile single loop from Great Falls, about 3,000 ft of climbing, race Aug 15, 2027). Built Dec 24, 2026 as "Montana (unofficial)", a best guess until Ironman publishes the route; see `docs/ironman-montana.md`
- Import any GPX from the computer; imported courses are saved in the browser and listed next time
- Elevation profile with a moving position dot as the main course view, plus current grade, miles to go and climbing done
- Speed from power and grade, and distance that accounts for elevation
- Smooth elevation over about 75 m so grades don't spike
- Resume anywhere: pick a start mile, defaulting to where the last ride on that course ended ("continue from mile 47 tomorrow")
- FIT file gets altitude and the virtual sub-sport (Strava: Virtual Ride). No GPS positions yet
- Manual resistance stays as in v1.5. Climbs slow the on-screen speed but the trainer does not change resistance
- **Cut:** 2D map, GPS in the FIT file, trainer control from grade (v4)
- **Done when:** pick Test Hills, ride it with the fake trainer and the Kickr, watch the dot move and speed drop on climbs, stop mid-course, resume from that mile the next ride, and download a FIT that Strava shows as a Virtual Ride with elevation

### v3: Race Rehearsal (the main feature)

Split into three releases, each rideable on its own.

#### v3.1: ERG mode and rider profile

- Rider profile, saved in the browser (no account): rider weight (lb), bike weight (lb), riding position (hoods, drops or aero, which sets drag) and FTP (W). Replaces the constants in `src/config.ts`; speed and distance read from it. Editable only between rides. Changing it never rewrites past rides
- ERG mode: FTMS Set Target Power. One-tap switch between Resistance and ERG; in ERG the step buttons change target watts and show % of FTP
- Low-cadence release: below 50 rpm for 3 seconds ERG lets go; it re-engages at 60 rpm. A ride in ERG starts released until the rider reaches 60 rpm. Changed Nov 20, 2026 after the first ride: a full stop releases after 1 second, re-engage needs 60 rpm held for 1 second, and the target ramps in over 6 seconds
- Target re-sent after every reconnect; mode and target remembered between rides
- Fake trainer follows ERG and can simulate low cadence
- **Done when:** in ERG at a fixed target, changing cadence or gear keeps power within about 10 W of target; dropping below 50 rpm releases the load and spinning back up re-engages it

#### v3.2: Workouts (built Nov 19, 2026; ride test pending)

- Workout = list of steps (duration plus target in % FTP or watts, steady or ramp, repeats)
- Built-in workouts: Endurance 60, Sweet Spot 3x12, VO2 5x3, Ramp FTP test, plus Nate's ZWO files in `public/workouts/`, plus 32 interval workouts since Dec 31, 2026 (`docs/workout-library.md`); ZWO import saved in the browser
- Workout screen: current interval, time left, next target, strip of all intervals labeled with their watts. ERG follows the workout
- Course and workout picking live on their own Workout tab; the Ride tab is live data only. Since Nov 20, 2026 the tab is two steps (1. Choose your course, 2. Choose your workout, with difficulty and length filters) and GPX / ZWO import moved to the Profile tab
- A picked workout loads on the Ride tab and waits for Start workout. Since Nov 20, 2026 nothing is recorded until Start (Start ride on a free ride): pedaling before it shows live numbers only, and the FIT begins at Start with the workout's first step as lap 1
- Each interval is a lap in the FIT file
- Decision reversed (Nov 20, 2026): a workout can now run on a course. A course is where you ride (elevation, speed, distance); a workout is what the trainer does (power targets). Pick one of each, or neither. With both, the workout drives ERG and the course drives speed, distance and the profile; the FIT is a virtual ride with altitude and one lap per interval
- Decisions (Nov 19, 2026): ~~free rides only (targets on a course are v3.3)~~; step buttons change overall intensity (50 to 150%); ramp test instead of a 20-minute test, with a one-tap "Set FTP"; when the workout ends ERG holds the cool-down watts until End Ride
- **Cut:** drag-and-drop builder (stretch feature); step-list editor (moved to Later, then built Nov 20, 2026: see Workout builder below); TSS, IF and automatic zones
- **Done when:** ride Sweet Spot 3x12 on the Kickr with ERG changing at each interval, finish a ramp test and set FTP from it, and see one lap per interval in the FIT on Strava

#### v3.3: Race plan on a course

Since Nov 20, 2026 a workout can run on a course, so the race plan becomes a workout generated from the course (one interval per section) instead of a separate player.

- Course auto-split into climbs, flats and descents, each with an editable target (% FTP or watts)
- ERG on the course follows the plan for the current section
- Ahead or behind plan, plus a predicted bike split for the whole course at planned power
- Ghost of your last attempt on the same course

### v4: Real climbs

**Started early, Nov 20, 2026 (Nate's call, before the v3.2 ride test):** Grade mode. On a course with no workout the trainer follows the hills through FTMS simulation: grade smoothed over 2 seconds, held to 0 to 16%, with a hill feel of 0 to 100% (default 50%) set by the step buttons. With a workout, the workout sets the load in ERG. Still to do from the list below: a ride test on the Kickr, and deciding whether feel needs its own slider.

- SIM mode: grade averaged over 2 seconds and clamped to 0 to 16% (the Core 2 limit), with a "gradient feel" slider
- Descents use calculated speed, since the Core 2 can't simulate downhill
- No app-side gearing needed: the Kickr has a regular cassette, so shifting works normally in SIM mode

### Workout builder (built Nov 20, 2026; ride test pending)

Moved out of "Later" on Nov 20, 2026 at Nate's request, ahead of the v3.2 ride test. Laid out after Zwift's workout editor (block palette, a graph to click and drag on, fields above the selected block), with the step list as a second view and cadence cues; decisions and cuts are in `docs/workout-builder.md`.

- Build a workout from nothing, or from a copy of any workout: steady, ramp and repeat steps, time, target in % FTP or watts, cadence cue, label, name, difficulty
- Saved in the browser as the app's own step list; listed in step 2 of the Workout tab and under "Your files" on the Profile tab
- Cadence is a cue for the rider (workout row and Cadence tile); ZWO import now reads it. The trainer never gets it
- **Cut:** ZWO export, free-ride blocks, text events, TSS / IF, text syntax
- **Done when:** build a workout by keyboard, ride it on the Kickr with ERG changing at each step, and see one lap per interval in the FIT

### Home tab and power zones (built Nov 20, 2026; no ride test needed)

Asked for by Nate on Nov 20, 2026, ahead of the v3.2 ride test. No trainer code changed. Laid out after Zwift's home screen (a left rail with the rider, a main column of cards), drawn with this system's tokens; decisions are in `docs/home-tab.md`.

- Home is the first tab and where the app opens (`#/`). The Ride tab moved to `#/ride`
- Rider summary (FTP, weight in lb), power zones chart (Z1 to Z7 with % FTP and watts), totals from saved rides (all rides and the last 7 days: rides, time, miles, feet climbed, best 20-minute power), and ride history with Download FIT and Delete on each ride
- One primary button: Set up a ride, or Go to Ride once a setup is on the Ride tab
- The zones chart is also on the Profile tab under the FTP field. Zone boundaries live in one list that the chart, the workout strip and the builder all use
- Read from the rides already saved in the browser. No new table, no server; a small summary per ride is kept in localStorage so Home opens at once
- Added Nov 21, 2026, from `docs/zwift-accounts-profile-flow-research.md` (items 1, 3 in part and 6 of its build list): a ride summary opened from a history row (numbers, power / cadence / heart rate / elevation lines, time in zone), power bests at 5 s, 1, 5 and 20 min with PR tags, and back up and restore of everything in one file
- **Cut:** W/lb (it needs kg to mean anything), TSS / IF and normalized power, weekly goal and streak, the summary taking over the Ride tab after End Ride, rename, undo for delete, a rider picker, placeholders for anything not built
- **Groundwork for other riders:** a rider id on every saved record was built Nov 21, 2026 (`docs/riders.md`): one rider per browser, nothing visible, every read and write goes through it. The rider picker followed the same day ("Who's riding" on the Profile tab: add, switch, rename, remove a rider with nothing saved; profile and settings per rider). The optional sign-in that syncs was built Dec 6, 2026 (see Accounts below); a ride in the account is the backup file's own ride shape

### Heart rate (built Nov 20, 2026; ride test pending)

Moved out of "Stretch features" on Nov 20, 2026 at Nate's request (v1 had cut it). Decisions are in `docs/heart-rate-and-strava.md`.

- Any standard Bluetooth heart rate sensor (Heart Rate service 0x180D): a strap, an armband, or an Apple Watch through a relay app (HeartBLE, HeartCast, HR Broadcast)
- A second device with its own connection. It never pauses the ride, stops recording or changes trainer control
- Its own tile on the Ride tab, saved with each one-second sample, and written to the FIT file (records, laps, session)
- A sensor paired to the Kickr Core 2 itself (KICKR Bridge) comes through the trainer's connection, with nothing more to pair (Dec 22, 2026; `docs/heart-rate-sources.md`)
- **Cut:** heart rate zones, targets, HR-driven ERG, a native watch or phone app
- **Done when:** ride with the Kickr and the watch, see bpm on the tile for the whole ride, and see heart rate on the activity after uploading the FIT

### Strava upload (built Nov 21, 2026; first real upload pending)

Moved out of "Later" on Nov 21, 2026 at Nate's request. It had been parked on Nov 19 because it needs a server function to keep the Strava client secret, and the guardrails hold server features until going public is a real decision. **Nate made an exception for Strava upload only.** Decisions are in `docs/heart-rate-and-strava.md`.

- One click after End Ride: Upload to Strava sends the same FIT as Download FIT (power, laps, heart rate, calories) as a Virtual Ride with the trainer flag, named from the setup. Never on its own
- Connect and Disconnect on the Profile tab. OAuth with the smallest scope that can upload (`activity:write`). Nothing is read from Strava
- The server part is as small as it can be: four stateless Vercel functions in `/api/strava` (is it set up, trade the sign-in code or refresh a token, revoke, pass the FIT on and report its status). No database, no accounts, no logs of tokens or rides. The secret lives only in Vercel's environment variables
- The athlete's tokens are kept in the rider's own browser, like the profile and rides
- Rides from the fake trainer cannot be uploaded: the file carries a mark and the function refuses it
- Single Player Mode covers personal use: a new Strava app can connect its owner only
- **Cut:** upload without a click, Garmin and TrainingPeaks, reading any activity data back from Strava, accounts, a database, uploading old rides from the Home tab
- **Done when:** ride with the Kickr and a heart rate sensor, press End Ride, press Upload to Strava, and see the complete activity on Strava

### Interval sounds (built Nov 22, 2026; ride test pending)

Asked for by Nate on Nov 22, 2026, from the complaints research (audio cues are Zwift's most-voted new request of the past year). Decisions are in `docs/interval-sounds.md`.

- In a workout: three soft beeps in the last three seconds of an interval, and a tone when the next one starts or the workout ends
- Off by default; one Off / On row on the Profile tab, per rider, open mid-ride
- Web Audio, no files. Nothing sounds while paused
- **Cut:** sounds on a free ride or a course (climbs, laps), a volume control, a mute key on the Ride tab, voice
- **Done when:** ride a workout on the Kickr with sounds on and hear the beeps land on the countdown and the tone on the change, over the trainer and a fan

### Design pass (started Nov 24, 2026)

Nate asked for six design features on Nov 23, 2026, built overnight and ahead of the ride tests, each merged once its checks passed. The list came from a review of what held the app's look and feel back: every screen was white boxes of equal weight, the best charts were the smallest, the Ride tab was half empty, no chart responded to the pointer, and a ride had no ending.

- **Scrubbable charts (built Nov 24, 2026; no ride test needed):** pointing at the ride summary's charts puts one line through power, cadence, heart rate and elevation and shows the values at that second; arrow keys do the same. The course overview's profile shows mile, feet and grade under the pointer. See `docs/scrubbable-charts.md`.
- **Live power trace (built Nov 24, 2026; ride test pending):** the last 3 minutes of power as a line in the Power tile, above the big number, with the workout or ERG target as a band behind it. A dropout is a gap, a pause takes no width. It uses only room that was already empty, so at 1280x720 with a course and a workout together it is not drawn. On the Kickr, check how often gaps appear in a steady ride. See `docs/power-trace.md`.
- **Home that shows training (built Nov 24, 2026; no ride test needed):** the next ride is the first thing on Home, named and drawn (the course profile and the workout strip) beside the page's one primary button. Under it a Training panel has a bar per day for the last 6 weeks (moving time), with the last 7 days in one sentence and a day's numbers on hover or with the arrow keys. "Last 7 days" moved out of Totals into that panel. See `docs/home-training.md`.
- **Finish screen (built Nov 24, 2026; ride test pending):** Confirm end lands on the ride's summary. It says "Ride saved", the stats and charts arrive once, and a new best is called out in words ("New best: 5 min, 212 W, up 9 W from 203 W"). Download FIT, Upload to Strava and New ride stay in the top bar. If nothing was recorded the rider stays on the Ride tab. On the Kickr, check the landing after a real ride, and the first real Strava upload and sign-in round trip from it. See `docs/finish-screen.md`.
- **Zone color on live power (built Nov 24, 2026; ride test pending):** the big power number and the trace line take the color of the zone the rider is in, with the same 2-second hold as the zone chip. The chip and its code stay. This changed a DESIGN.md rule (live power was always Olive). All seven zones meet 3:1 on white. Z1 (gray) and Z2 (gray-blue) are pale as a big number, and Z1 is close to the stale gray; after a ride, decide whether to keep it, darken those two tokens, or color only from Z3 up. `POWER_ZONE_COLOR` in `src/config.ts` turns it off. See `docs/zone-color.md`.
- **Dark theme (built Nov 24, 2026; no ride test needed):** Appearance on the Profile tab, Your numbers: Light, Dark or Match my computer. Light is the default, so nothing changes until it is switched. Per rider, kept in a backup, and open mid-ride. Every color rule that holds in Light holds in Dark (`npm run contrast`). Still to look at in a dim room: Z1 is the lightest zone in Dark, so recovery blocks are the brightest on a strip; Strava's white connect button is loud on a dark panel; the pop-up card's shadow hardly shows. See `docs/dark-theme.md`.

### Riding world (built Dec 22, 2026; ride test pending)

Nate asked for a virtual world to ride through, filling the whole screen, with a clean, premium indoor-bike layout over it. He chose to build it in after seeing a prototype.

- The Ride tab opens as a 3D road made in the browser from the course's GPX, with its real turns and hills. A free ride gets a flat loop.
- The ride's numbers, course profile, workout strip and controls sit on top. Past rides on the same course show as a small board.
- Dec 24, 2026: Nate asked for a world people record and send to a friend. Golden hour by day, a night map lit by the rider's own power after dark, by the clock where the rider is. Built in four steps; step 1 is built, ride test pending. See "Worth sharing" in `docs/riding-world.md`.
- Numbers, the Ride screen as it was, is one click away and is used where 3D cannot be drawn.
- No server, no account, no change to trainer control. One new dependency (three.js, MIT).
- On the Kickr, check smoothness, how it stops and starts, and whether the numbers read from the saddle. See `docs/riding-world.md`.

### Accounts (built Dec 6, 2026; first real sign-in pending)

Nate asked on Dec 6, 2026 to get Rullo to where many people can use it and make an account. Built from the accounts audit (Claude Doc "Rullo: accounts and saved data for many users"). Decisions are in `docs/accounts.md`.

- Optional sign-in by email, on the Profile tab's Account section: a link, or the 6-digit code in the same email. No password. Google sign-in is easy to add later
- Signed in, the rider's finished rides, courses, workouts, profile and settings sync to their account after each ride, at sign-in and when the app opens, and come down on any browser they sign in on. The first sign-in puts what is already in the browser into the account
- Local-first: the browser stays the source of truth while riding; nothing on the Ride tab waits on the network, and no sync runs while a ride is recorded
- Supabase (auth, Postgres, Storage), hosting on Vercel unchanged. One gzipped file per ride in Storage, never one row per second. Row level security on every table and on the ride files
- Privacy page (`#/privacy`) and Delete account, which removes everything in the account at once
- The rider picker stays for signed-out use and shared trainers; each rider signs in on their own, and one account is one rider
- **Needs Nate before anyone else can use it:** a Supabase project with the migration run, the two keys in Vercel, the email template and a mail sender, a contact on the privacy page, and Strava's production review so other people can connect Strava (see `docs/accounts.md`)
- **Strava on the account (built Dec 23, 2026; first real upload pending):** connect once per account, and each ride uploads when it ends unless that is turned off. Other apps read Rullo's own rides through the same sign-in, never Rullo's Strava connection. See `docs/strava-account.md`
- **Cut for now:** Google and Apple sign-in, sharing rides, public profiles, syncing a ride's Strava upload mark, syncing while a ride is on

### Later: Movie Mode overlay

Moved down the road on Nov 19, 2026. Not scheduled; pick it up after v4 or when it earns its place.

- Floating always-on-top window using Chrome's Document Picture-in-Picture: watts, cadence, miles
- "Hide numbers" toggle that keeps recording
- **Test first:** does the window float over fullscreen Netflix on Windows

## Research takeaways

The angle is open: no free tool rehearses a specific race course. ROUVY holds the IRONMAN course deal behind $19.99/mo and no Montana course was found there.

- **Closest products:** MINI WATT ($1.99/mo desktop overlay) and Croissant Ride (free browser app with a mini window). Neither knows the course. Cycloscape's race pacing is paid only.
- **Top complaints to avoid:** frozen numbers after a dropout, ERG spirals at low cadence, competing connections (close the Wahoo app first), noisy GPX grades.
- **Chrome limit:** after a page reload the rider has to pick the trainer again. Reconnecting without a reload works. Since Nov 22, 2026 a Rullo pairing step comes before the browser's device list, and the list is skipped where the browser can hand the trainer back (two Chrome flags today): see `docs/pairing.md`.
- **Strava rules:** the client secret stays in a Vercel function, and Strava data can't be used with AI. (The app reads no Strava data at all, so there is none to use.)
- **Open questions:** Does the overlay float over fullscreen Netflix? Does ROUVY have Montana somewhere?

### Code to borrow

| Pattern | Source | License |
| --- | --- | --- |
| FTMS data parsing | serpentine ftms.ts, GPX Rider trainer.mjs | MIT |
| Request Control, Reset, one write at a time | GPX Rider, Croissant Ride ftms.ts | MIT / Apache-2.0 |
| Reconnect loop and re-send target | Croissant Ride ble.ts, trainer.ts | Apache-2.0 |
| Movie Mode window | Croissant Ride mini.ts | Apache-2.0 |
| Low-cadence ERG release | Croissant Ride main.ts | Apache-2.0 |
| Per-second autosave | Croissant Ride recorder.ts, Dexie for IndexedDB | Apache-2.0 |
| Speed from power and grade | serpentine physics.ts | MIT |
| GPX parsing and grade smoothing | GPX Rider route.mjs, @tmcw/togeojson | MIT / BSD-2 |
| FIT file writer | GPX Rider fit.mjs, Croissant Ride fit.ts | MIT / Apache-2.0 |
| Fake trainer | wklenk demo service | Apache-2.0 |

Keep Apache-2.0 notices in copied files.

## Stretch features (if it goes public)

Not in scope now. This is the ceiling for how big it could get.

### Courses

- Library of Ironman and 70.3 bike courses ready to ride
- Upload any GPX or pick a course from Strava or Ride with GPS
- Street View or photo images along the route at your current position
- Elevation profile with upcoming climbs called out

### Training

- Drag-and-drop workout builder
- Import workouts from common file formats used by other training apps
- FTP test built in, with power zones set automatically
- Training plans that build toward a race date (built Jan 2, 2027, ahead of its turn: `docs/training-plan.md`)
- Race-day pacing plan for a specific course based on FTP

### Smart coaching

- AI coach that adjusts the day's workout based on HRV, resting heart rate, and sleep
- Post-ride summary with what went well and what to change
- Heart rate zones (the sensor itself was built Nov 20, 2026: see Heart rate above)

### Social

- Ride a course live with a friend and see each other on the map
- Course leaderboards and personal bests per segment
- Share a ride summary card

### Platform

- User accounts and cloud ride history (built Dec 6, 2026: see Accounts above)
- Auto-upload to Garmin and TrainingPeaks (Strava: built Dec 23, 2026)
- Support for other smart trainers beyond Wahoo
- Installable app on desktop and tablet. iPhone and iPad support so other people can connect their Kickr (Web Bluetooth does not work there, so this needs a native app or a workaround browser like Bluefy). Mac already works in Chrome or Edge; Safari users would need a prompt to switch browsers

## Scope guardrails

- Ship each phase before starting the next
- Every stretch feature has to earn its place after real use
- Going public became a real decision on Dec 6, 2026: accounts are allowed. Since Dec 28, 2026 riding needs a login, and nothing on the Ride tab may wait on a server. The Strava functions keep only a signed-in rider's Strava connection (Dec 23, 2026)
- Never copy AGPL or unlicensed code into the repo
- No AI features built on Strava data
