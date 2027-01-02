# The workout library (Dec 31, 2026)

Nate asked for more workouts to pull from: different intervals, different difficulties, a better mix. Built, ride test pending.

## What was missing

There were 35. Most of the ZWO files are a warm-up, one or two steady blocks and a cool-down. One (FRNKLN) had efforts under a minute. There were no over-unders, sprints, ladders, cadence work or race rehearsals.

## What was added

32 workouts in `src/lib/intervalWorkouts.ts`, 67 in all (the two test workouts are not counted). Six more on Jan 2, 2027, 73 in all: see "Over 2 hours". The 20 minute FTP test made it 74 (`docs/fitness.md`).

| Length | Easy | Medium | Hard |
| --- | --- | --- | --- |
| 15 min | Spin-Ups | Race Openers | Quick 30/30s, Three Twos |
| 30 min | Cadence Ladder | Tempo Surges, Threshold 3x6 | VO2 Pyramid, 30/30s |
| 45 min | Easy Waves | Big Gear Climbs, Mixed Bag | Over-Unders 3x9, 40/20s, Minute Repeats |
| 1 h | Two Speeds | Rolling Hills, Endurance and Sprints, Sweet Spot Ladder | Threshold 2x20, Threshold 4x8, VO2 4x4, Crit Race |
| 1.5 h | Negative Split | Ironman Pace 3x20 | Three Passes, Sweet Spot 4x15, Over-Unders 4x12 |
| 2 h+ | Long Ride with Pickups | Half Distance Rehearsal, Fast Finish | Queen Stage |

## Over 2 hours (Jan 2, 2027)

For a full distance race, 2 hours is short. Six were added: Endurance 2.5, 3 and 4 Hours (easy), and Race Pace 3x35, 4x35 and 3x60 (medium: 2.5, 3 and 4 hours at 71 to 72% FTP). Anyone can ride them. The training plan gives them out only on the long day, only for a long race (up to 4 hours) or a half distance race (up to 3), and only when that day has the time. Ride test pending.

## Rules for a new one

- **The name says what it asks.** "Over-Unders 3x9", not "Copper Wire IV".
- **No step under 15 seconds.** The trainer needs a few seconds to reach a new target, so classic 20/10 Tabatas are out.
- **No cadence cue under 65 rpm.** ERG lets go under 50 rpm (`ERG_RELEASE_RPM`).
- **Every step has a label.** The Ride tab shows it.
- **Change the count** on the landing page and in `docs/landing-page.md`.

## How difficulty was checked

By arithmetic, not by riding. Each workout was stepped second by second at 220 W FTP for its intensity factor, its training stress and how much of an 18 kJ sprint reserve (W') is left at the lowest point. The hardest, Crit Race, leaves 39%; FRNKLN leaves 56% and VO2 5x3 leaves 51%. A rider with a smaller reserve will find the short, hard ones harder. The intensity step buttons on the Ride tab scale any of them from 50 to 150%.

## Where they show

The new ones come before the ZWO files in the list, so they lead the shelves on Home and the Workout tab. Covers are given out in list order, so the ZWO workouts have different pictures than before.

## Undo

Revert the pull request. A saved ride keeps its workout's name.
