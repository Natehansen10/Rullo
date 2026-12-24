# The app's look outside the Ride tab

Nate asked on Dec 24, 2026 for Home, Workout, Profile and the finish screen to feel like they belong to the riding world. He was shown two versions and picked "Wow: the picture is the screen". The rules are "The pages" in DESIGN.md.

## Rollout

1. Home: built.
2. The finish screen and ride summary, with a picture to save and send.
3. Workout.
4. Profile. The Strava connection must work exactly as it does.
5. The camera drop: press Ride on Home and the camera falls onto your road.

## Decisions

- **Always dark outside the Ride tab.** The Appearance setting stays and is the Numbers ride screen's. `index.html` and `src/lib/theme.ts` share the rule.
- **Home's power zones table is gone.** The same table is on the Profile tab.
- **Every ride keeps its Download FIT and Delete** in the list at the foot of Home. The cards above it open the summary.
- **The hero is a still picture for now.** It becomes the live world with the camera drop.
- **Font:** DM Serif Display, from `@fontsource/dm-serif-display`, under the SIL Open Font License, as Archivo is.
- **Pictures** are shot by `scripts/covers/cam.cjs` from `covers.json`, with the dev server on port 5199.
