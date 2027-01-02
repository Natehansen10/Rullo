# The Fitness page

Jan 2, 2027. Nate asked for reasons a rider would pay for Rullo. One is proof: am I getting fitter? He was shown two looks and picked the bold one, "Ahead of who you were".

- **Fitness** (`#/fitness`, from "Getting fitter" on Profile): the rider on a climb with see-through riders of their own past on the road, as far back as their power puts them. Under it: every effort then and now, FTP, heart rate at the same watts, work each week, and two tests.
- **Race October:** a real climb (Sa Calobra) from its foot, beside who they were that month, for 20 minutes. The finish says who won.
- **20 minute FTP test** (`test-20`), beside the ramp test. A test now ends on its number, and who it beats: "You just passed November."

## What the numbers are

All from rides saved in Rullo. Never Strava data, no AI, no fitness score. `src/lib/fitness.ts` works them out; a ride's own part (`fit` on a summary) is kept in `src/lib/history.ts`.

| On the page | What it is |
| --- | --- |
| Now | The last 28 days |
| Then | An earlier calendar month with a 20 minute effort, the one nearest to 90 days ago |
| Best efforts | Measured. The best average over each length, with no stop in it |
| Miles back or ahead | Worked out: 20 minutes at each best 20 minute power, up the same 6% climb, at today's weight |
| Your heart at 180 W | Average heart rate over steady riding near that power, week by week. The watts are the ones ridden most. Needs a sensor. Under 3 beats of change it says "about the same" |
| Work | kJ each week |
| FTP | An estimate: 75% of the best minute of a ramp test, 95% of the average of the 20 minute test. The page says so |

With too few rides the page says what is missing, and makes nothing up: "Your starting line", "Mark set", "October is waiting".

## Calls

- **4 weeks, not the 6 in the mockup.** A rider who began in November would have had nothing to look back on until mid January.
- **Losing is shown too.** When an earlier month was stronger it rides ahead: "October is ahead".
- **The 20 minute test starts at what the FTP says** (105%), held by the trainer. The rider turns it up or down, and the screen says so. Left alone it can only prove the FTP they had. A test within 2 W of the old FTP is called the same.
- **Nothing changes the FTP but the rider's own press** on Use. After a lower test, Keep is the white button.
- **The one raced is worked out, not recorded:** a steady ride at that month's best 20 minutes, with the ride's own speed model. It stops after 20 minutes. `src/lib/race.ts`; the race is in `ww.race`, a per-rider key that stays in this browser.
- A new setup or a new ride ends the race.
- No command to the trainer changed.

## The pictures

`public/fitness/day` and `/night`: the road with nobody, one, two or a rider ahead (`none`, `one`, `two`, `ahead`), wide and tall, and one cut of the rider in each jersey on each bike, laid over the same place. Shot from the riding world. Shoot them again when the rider, a bike or a jersey changes:

```
npx vite --port 5199
node scripts/fitness/shoot.cjs <outdir>
python3 scripts/fitness/pack.py <outdir>
```

Each page load fetches two: the road and the rider. The face, hair, helmet and build in them are the plain ones.

## Checked

With `?fake=1`, at computer and phone width: every state of the page; both tests up, level and down, and ended early; Use and Keep; a 23 minute race to its finish. Not checked: the Kickr, a real phone, Safari, Firefox.

## Undo

Revert the pull request. `ww.race` is read by nothing else. An FTP set by a test stays.
