# Profile tab

## You are the rider, Dec 28, 2026

Nate asked for a profile page where riders see and change their profile, with a picture or a set of icons, a description, and what Peloton's has. He picked "Bold: you are the rider" from two mockups. The rules are "The pages" in DESIGN.md.

### What was built

- **`#/profile` is the rider's own page** (`src/components/RiderProfile.tsx`). The settings sections below keep their addresses; Your numbers moved to `#/profile/numbers`.
- **The look** (`src/lib/riderLook.ts`): the 3D rider and bike, the picture, a line about you, where you ride. `ww.riderLook` and `ww.riderPhoto` are per rider, in backups, and synced.
- **Pickers** (`src/components/RiderPickers.tsx`) are controlled parts, used by any page that dresses a rider.
- **The same rider in the riding world**, and for the friend you ride with (`docs/rider-figure.md`).
- **The road so far** (`src/lib/milestones.ts`): worked out from the saved rides each time, never stored. Deleting a ride can take a stone back.
- **Totals and bests moved here from Home.** Each number is still in one place.

- **Getting fitter** (Jan 2, 2027): a picture card that says where the rider stands and opens the Fitness page (`docs/fitness.md`).

### Calls

- **Edit profile has an address** (`#/profile/edit`), is the first card under Settings, and is a button on every settings section, which also links back to Profile (Dec 28, 2026).
- **Nobody sees a profile but its rider**, and a friend in a shared ride, who gets the name, the picture and how the rider and the bike look. There are no public pages. The line and the place are never sent to a friend.
- **A photo is cut to a 192 px square in the browser** and kept under 24 KB. Its location and other hidden details are dropped. A photo that is no longer the picture is deleted.
- **The hero is pictures, not live 3D,** until the editor opens: one road, and the rider cut out as a patch laid over it, so another jersey loads 30 to 70 KB and the page needs no graphics card.
- **Weeks in a row** run Sunday to Saturday, like the calendar. This week counts once you ride and does not break the run before that.
- **Oliva is the jersey everyone had before**, so nobody's rider changed.

### The rider, live in the editor, Dec 31, 2026

The new rider (`docs/rider-figure.md`) can be changed in 17 more ways. That is far too many looks to have a picture of each.

- **Edit profile has four tabs** (`RiderEditor.tsx`): Rider (hair, facial hair, face, nose, skin, eyes, build), Kit (jersey, design, helmet or cap, glasses, gloves, socks, shoes), Bike (color, wheels, tires) and About you (picture, name, line, place). It opens on Kit. The camera walks to what is being changed, and the helmet and glasses come off on the Rider tab.
- **The rider is alive while it is open** (`LiveRider.tsx`, `src/world/studio.ts`). They ride, breathe and look at you; drag them, or press Turn. They come in exactly where the page's picture has them and go back there when it closes, so one fades into the other. The 3D code is only fetched for this.
- **The page is still a picture.** Any jersey on any bike has one in `public/riders`. A rider who chose more than that is shot once in their own browser and kept there (`src/lib/riderPictures.ts`, the last 12). That picture is never sent anywhere.
- **Their portrait is.** With "your rider" as the picture and a look of their own, a 192 px portrait is taken and kept where a photo would be, so it syncs, and a friend in a shared ride sees it.
- **During a ride** the graphics card belongs to the ride. The editor works, the picture follows only the jersey and the color of the bike, and the rider on the road changes at once. The editor says so. The same where 3D cannot be drawn.

### Shooting the pictures again

When the world or the rider changes: `npx vite --port 5199`, then `node scripts/riders/shoot.cjs /tmp/riders` (add `0/3`, `1/3`, `2/3` to split it, or `0/1 day-verde,night-verde,face-verde` for some of them), then `python3 scripts/riders/pack.py /tmp/riders`. Edit no file while it runs. Then raise the number in `STORE` (`src/lib/riderPictures.ts`), so the pictures riders have of their own are taken again too.

`SHOTS` in `src/world/studio.ts` says where the camera stands and which box is kept. `profile.css` lays that box back over the road: change both.

## Pass 1: layout, Nov 22, 2026

Asked for by Nate on Nov 22, 2026, after a read of the research (`docs/zwift-accounts-profile-flow-research.md`, `docs/zwift-complaints-research.md`). The old page was one 768 px column about 2,000 px tall with six unrelated jobs stacked in it. No trainer code changed, so there is nothing to ride-test.

### What was built

- **A rail and a main column**, the same grid as Home (`.ww-home`; no new CSS).
- **The rail:** the rider at a glance (name, FTP and weight, rides, last ride, riding since, last backup) and a menu of four sections.
- **One section at a time:** Your numbers, Riders, Your files, Data and connections. Nothing inside a section changed except what is listed here.
- **The section is in the address:** `#/profile`, `#/profile/riders`, `#/profile/files`, `#/profile/data`. An unknown section opens the first.
- **"On the road at 200 W":** the old gray footer line, now three numbers under the weight and position rows: flat road, a 5% climb, and rider plus bike in lb. They change as the rows change.
- **"These are starting numbers, not yours."** One line until the rider first sets any number.
- **Last backup:** the day of the last Back up on this browser, in the rail and in the Back up row.

### Calls

- **Weight and position are one panel, FTP and zones another.** The first set is about speed, the second about power. The zones chart is still right under the FTP field.
- **Power bests, totals and history stay on Home** (totals and bests moved to the profile page Dec 28, 2026). Zwift riders complain that stats are scattered; each number here lives in one place.
- **Links land on the right section.** Coming back from Strava sign-in and "Connect Strava to upload" open Data and connections. The rider's name in the top bar opens Riders.
- **"Riding since"** is the earlier of the rider's creation date and their first ride: a rider made by the rider-id pass has rides older than their own date.
- **The last backup is per rider** (`ww.lastBackupAt`, in `RIDER_KEYS`). It is not written into a backup and a restore does not set it. It records that Back up was pressed here; it cannot know the file was kept.
- **"Starting numbers" means nothing was ever saved** under `ww.profile`. Setting any number, or a restore that brings a profile, clears it.
- **`steadySpeedMps` takes an optional grade** for the climb number. With no grade its answers are the same as before (checked: 203 lb at 200 W is still 20.7 mph).
- **The notice from an import shows in every section**, above the section.

### Checked (headless Chromium, production build, `?fake=1`)

- Ride tab: power, cadence, speed, distance and time update each second.
- Each section at 1280: the right one is current in the menu and the Profile tab stays lit. An unknown section opens Your numbers.
- Rider weight 185 to 150 lb: flat 20.7 to 20.9 mph, climb 8.5 to 9.9 mph, total 203 to 168 lb, the rail's line follows, and the starting-numbers line goes.
- After one fake ride the rail reads 1 ride with today's date. Back up downloads the file; the rail and the row then show today.
- No sideways scroll at 880, 1024, 1280 and 1920. No console errors.

## Pass 2: FTP history, Nov 22, 2026

The FTP had no memory: no date, no source, and a ramp test left no trace. Old rides showed time in zone at today's FTP.

### What was built

- **FTP history**, a third panel in Your numbers: each change with its day, how it was set (Typed, Ramp test, Best 20 minutes) and what it changed from.
- **The FTP row says when it was set and how.**
- **Each new ride saves the FTP it started at.** Its summary works out time in zone at that FTP and says so. A ride from before this has none and still uses today's FTP, as its help line says.
- **A suggested FTP.** When 95% of the best 20 minutes in the last 60 days is above the FTP, a row says so with the numbers and offers "Set FTP to 247 W" and "Not now".

### Calls

- **Nothing sets the FTP but the rider.** The suggestion is a row with a button, on the Profile tab only. intervals.icu works the same way.
- **Only upward.** A hard 20 minutes shows the FTP is at least that. An easy month shows nothing.
- **95% and 60 days.** The usual 20-minute rule, and the window the research's power curve uses. Both are constants in `src/lib/ftpHistory.ts`.
- **Not now puts that value away.** It is not offered again. A higher value, from a better ride, still is.
- **Typing twice within 10 minutes is one change**, from the value before both. Typing back to where it started leaves no change at all.
- **The history starts empty.** The FTP a rider already had has no known date, so none is made up. The first change records what it changed from.
- **The ride's FTP is the one at Start.** A ramp test that sets a new FTP mid-ride does not move that ride's zones.
- **Storage:** `ww.ftpHistory` and `ww.ftpSuggestionDismissedW` in localStorage, both in `RIDER_KEYS`. The last 50 changes are kept, so the list fits a backup's settings. `ftpW` on a ride is a plain field: no database version change.
- **Backups:** the history travels as a setting (restored only where this browser has none). A ride's FTP travels with the ride. The file version did not change: an older build ignores both fields.
- **`ride.ts` changed in three small places:** `setProfile` and the ramp test's Set FTP note the change, and Start passes the FTP to the recorder. Nothing the trainer is sent changed.
- **Found while testing:** the rail's ride count did not follow a restore until the page was left. It now reads the rides again after a back up or a restore.

### Checked (headless Chromium, production build, `?fake=1`)

- 220 to 230 W makes one row. 240 a moment later: still one row, 220 to 240. Back to 220: no row. A change a day later is its own row.
- A fake ride's backup carries `ftpW: 220` and the history setting.
- A restored 22-minute ride at 260 W, saved with an FTP of 200 W: the suggestion reads 260 W, 247 W and the right day. Not now removes it and the FTP stays; it stays gone after a reload. Set FTP to 247 W sets it, adds a "Best 20 minutes" row and the note under FTP.
- That ride's summary says "the FTP you rode it at, 200 W"; the fake ride's says 220 W.
- Ride tab numbers still update each second. No sideways scroll at 880 and 1024. No console errors.

### Not checked

- The ramp test's own Set FTP on a real or fake ride. It calls the same `logFtpChange` as typing; the path through a finished test was not run.

## Pass 3: backup reminder and storage, Nov 22, 2026

Rides live in one browser. The backup file is the only copy, and nothing said when it was getting old.

### What was built

- **A reminder from 5 rides that are in no backup:** one line on Home (under Next) and one in the Profile rail, each with a Back up link to Data and connections. The Back up row counts them too, from the first.
- **Storage in this browser**, a panel in Data and connections: how much the site uses, and whether the browser has agreed not to clear it on its own. "Ask to keep it" shows only while the browser says it may clear it.

### Calls

- **A ride is "in a backup" when it started before the last Back up press.** With no backup, every ride counts.
- **5 rides**, a constant in `src/lib/backup.ts`. Fewer would nag a new rider; more risks a week of riding.
- **A sentence and a link, not a button and not a state color.** Home keeps its one primary. The reminder is calm and stays until a backup is made; there is no dismiss.
- **A clean browser that restores a file counts that file as its backup** (the file's own date), so a restore of 50 rides does not open with a reminder. A browser that already had rides does not: some of its rides may be in no file. This replaces pass 1's "a restore does not set it".
- **The browser is asked only from the button.** Chrome and Edge answer without a prompt, but another browser may show one, and a prompt at page load would come from nowhere.
- **The app reports the answer and does not explain it.** How Chrome decides is not documented. A no reads "Browsers decide this on their own, so it may say yes later."
- **Even a yes is not a backup.** The row says clearing site data still wipes it.
- **Home changed by one panel** that shows only for the reminder. No ride or trainer code changed.

### Checked (headless Chromium, production build, `?fake=1`)

- One ride: no reminder. Six more restored into that browser: "7 rides are not in a backup" on Home and in the rail, and the link opens Data and connections. Back up clears both.
- A clean browser restoring the same six rides: no reminder, and Last backup is the file's day.
- Storage row: size shown; "may clear it" with the button; a no gives the line under it. With the browser reporting a yes: "has agreed not to clear it" and no button.
- Ride tab numbers update each second. No sideways scroll on Home and Data and connections at 880 and 1024. No console errors.

### Not checked

- A real yes from Chrome. Headless Chromium says no; the yes was tested by standing in for the browser's answer.

### Not built

- **Left out on purpose:** units, W/lb, a photo, birthday, gender, country, heart rate zones, weekly goal and streak, a first-visit wizard, sign-in.
