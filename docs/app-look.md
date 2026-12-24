# The app's look outside the Ride tab

Nate asked on Dec 24, 2026 for Home, Workout, Profile and the finish screen to feel like they belong to the riding world. He was shown two versions and picked "Wow: the picture is the screen". The rules are "The pages" in DESIGN.md.

## Rollout

1. Home: built.
2. The finish screen and ride summary, with a picture to save and send: built.
3. Workout: a picture library and a full-screen page per workout: built.
4. Profile: built. The Strava connection works exactly as it did.
5. The camera drop: press Ride on Home and the camera falls onto your road.

## Next: day and night

On Dec 24, 2026 Nate picked Golden hour by day and Night lines by night for the riding world, by the rider's real time of day. The pictures get both, from the world's own switch (`src/lib/daylight.ts`), once that is merged.

## Decisions

- **Save as a picture is the finish screen's primary.** Strava uploads on its own when it is connected, so its button is secondary.
- **The picture names the ride, not the rider.** Nothing is sent anywhere: the rider shares the file.

- **Always dark outside the Ride tab.** The Appearance setting stays and is the Numbers ride screen's. `index.html` and `src/lib/theme.ts` share the rule.
- **Home's power zones table is gone.** The same table is on the Profile tab.
- **Every ride keeps its Download FIT and Delete** in the list at the foot of Home. The cards above it open the summary.
- **The hero is a still picture for now.** It becomes the live world with the camera drop.
- **The two steps are gone from the Workout tab.** The road is picked on the workout's page, so one press of Ride this takes both. Free ride is a card like the rest. Staged and confirmed setups are still kept apart (`docs/ride-fixes.md`).
- **A ramp test is under no length filter.** It lasts as long as the rider does.
- **Planned kJ** is FTP times the plan's percent, before intensity. It is a plan, not a calorie count.
- **Font:** DM Serif Display, from `@fontsource/dm-serif-display`, under the SIL Open Font License, as Archivo is.
- **Pictures** are shot by `scripts/covers/cam.cjs` from `covers.json`, with the dev server on port 5199.
