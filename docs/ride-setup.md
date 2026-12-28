# Ride setup

Dec 28, 2026. Nate asked for onboarding that takes a rider through one decision at a time, with previews of the road and the workout. He was shown two clickable mockups and picked "The ride builds itself" over a simpler one with a picture per question.

## Who sees it

- A new account lands on `#/start` after signing up. Signing in still goes to Home.
- Home's Ride opens it when no road or workout is on the ride. With one picked, Ride goes to the bike as before. Home's Change opens the road step.
- The Workout tab is unchanged and still does everything it did.

## The steps

| Step | Address | For |
|---|---|---|
| Who's riding? | `#/start/name` | A new rider: name, jersey and picture. With a name from signing up it says "Ciao, Sam." and asks only for the other two |
| Weight | `#/start/weight` | A new rider |
| FTP | `#/start/ftp` | A new rider: a level, or their own number |
| Trainer | `#/start/trainer` | A new rider. Can be skipped |
| Same again? | `#/start/again` | A rider whose last road and workout still exist |
| Road, Workout, Riders, Settings | `#/start/road` and so on | Everyone |

`#/start` alone picks where to begin. A new rider is one with no saved profile. Weight and FTP are saved together at the FTP step, so a half-done setup starts over. A ride under way, or one waiting to be resumed, sends the page to the Ride tab.

## Choices made

- **Jersey and picture:** the profile page's own pickers (`RiderPickers.tsx`) and the rider on the road (`RiderOnRoad.tsx`), who changes with each pick. A pick is kept at once, so leaving the setup does not lose it. The bike stays on the profile page.
- **FTP guesses:** 1.6, 2.3 and 3.1 watts per kg for the three levels, to the nearest 5 W. FTP history calls it "Starting guess".
- **First picks:** Test Hills and the 15 minute Zone 2 Spin, marked "Good first ride".
- **Trainer:** Find my trainer opens the browser's own list at once, because this page already says how to wake the trainer. Next works as soon as it is connected, whatever the watts.
- **Riders:** alone, or a friend by link (the same room as `docs/ride-together.md`). The step is left out where accounts are not set up, and says why when the road or workout is only on this computer.
- **Past rides** shows only on a road ridden before, and not with a friend.

## The model and the numbers

- `src/lib/ridePreview.ts` steps the workout along the road at the app's own steady speed, every 5 seconds. Miles and climbing are an estimate: a real ride is faster or slower with the rider.
- Past the end of a road the ride goes on, on the flat, as the real ride does. The page says when that happens.
- `finding()` writes the one sentence on what the biggest climb lands on. A climb is over 3.5% for more than 500 m.
- `src/world/table.ts` draws the model. On a road much longer than the ride it shows the part the ride covers. A second lap stands a little outside the first.

## Not started

- A list of people you rode with before, to ask without a link. It needs accounts and a way to reach them.

## To undo

Revert the pull request. Nothing saved changes shape. An FTP marked "Starting guess" then reads as having no source.

## Not checked

The Kickr, a real graphics card, a real phone, Safari and Firefox.
