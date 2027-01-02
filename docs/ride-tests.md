# Ride tests

Every pull request is ridden on the fake trainer before it is merged. Nate asked for this on Jan 2, 2027: "Run them on every PR. Done: every PR gets pass/fail in under 10 min."

The result is the check named **Ride tests** at the bottom of a pull request. It is free: the repository is public, so GitHub runs it at no cost.

## What is ridden

| File | The ride | What a rider would notice |
|---|---|---|
| `workout.spec.ts` | VO2 5x3, all 52 minutes | the watts asked for and the watts ridden in every interval, when it changes, speed, the saved ride, the FIT file |
| | stop, skip and turn a workout down | the pause, the ease back in, the new targets, no standing still in the ride |
| `hills.spec.ts` | Test Hills, all 12 miles | the grade on screen and at the trainer, speed up and down, feet climbed, the end of the road |
| | stop pedaling | a climb pauses, a descent rolls on |
| `ftp.spec.ts` | the ramp test | the ramp, the FTP at 75%, the next workout uses it |
| `trouble.spec.ts` | the trainer drops out | the ride goes on when it is back |
| | the page closes mid-ride | the ride picks up where it was |
| `backup.spec.ts` | back up, restore in an empty browser | every ride, road and setting is there, once; a damaged file changes nothing |
| `friend.spec.ts` | two browsers, two accounts | invite, start, side by side, stop, lost internet, and nothing private sent |
| `world.spec.ts` | the riding world | it draws, and the ride counts on |

They press the same buttons a rider does and read the same numbers. The expected numbers are written out by hand in the tests, so a mistake in the app's own sums cannot hide itself.

## What they do not cover

- The Kickr, Bluetooth and a real heart rate sensor. The fake trainer stands in above Bluetooth, so `ble.ts` and `ftms.ts` are not run. A change there still needs a ride.
- Supabase and Strava as they really are. The friend ride uses the stand-in from `npm run dev:mock`, and the test carries the messages between the two browsers itself.
- How smooth the riding world is. The test machine has no graphics card, so it says "it draws", and a skipped second is allowed in that one test.
- How a page looks.

## Run them

```bash
npm run build:test   # the app twice: plain, and with accounts on a stand-in database
npm run test:rides   # about 2 minutes
```

One file: `npm run test:rides -- hills`. Build again after changing the app. Once per computer: `npx playwright install chromium`.

When one fails on GitHub, open the run and download **failed-rides** at the bottom: it has a picture of the screen at the moment it went wrong.

## How an hour takes a minute

Playwright's clock stands in for the browser's, so `ride(page, 60)` is 60 seconds of riding at once. The app's own timers, the fake trainer and the saves all follow it. The riding world is the exception: pictures are drawn in real time.

The fake rider's wobble uses fixed "random" numbers, so a ride is the same every time. There are no retries: a test that fails now and then is a bug to find, in the test or in the app.

## Changing them

- A change a rider should notice changes the test in the same pull request.
- Never skip a test or loosen a limit to get a pass. Find out which of the two is wrong.
- A new kind of ride, or a bug a ride found, gets a test.
- To know a test works, break the app on purpose and see it fail. Each of these was tried on Jan 2, 2027: an ERG target 5% low, hills sent upside down, no rolling down hills, one second in a hundred not saved, distance wrong in the FIT file, an FTP at 80% of the ramp, a backup without heart rate, friends who drift apart, and a pause that keeps the distance rolled.
- Keep the whole check under 10 minutes. It is cut off there.

## Undo

Delete `.github/workflows/rides.yml` and the check is gone. The tests touch nothing in the app itself.
