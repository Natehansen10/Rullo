# Riding world (Dec 22, 2026)

Asked for by Nate on Dec 22, 2026: a virtual world to ride through, with a clean, premium indoor-bike screen over it, where the world is the whole window and never a box in the middle. He saw a prototype and chose "Build it in". Built ahead of the ride tests, like the other exceptions. Its own ride test is pending.

![The riding world on Test Hills with a workout](images/riding-world.jpg)

The rules are "The riding world" in `DESIGN.md`.

## What was built

- **The Ride tab has two looks: World and Numbers.** World is the default. Numbers is the Ride screen as it was. Switch in the world's View settings, under the ride panel on Numbers, or on the Profile tab (Your numbers).
- **The world is made from the course.** Any GPX in Rullo gets a road with its real turns and hills. A ride with no course gets a flat 9 mile loop.
- **The ride moves it.** Position comes from the ride's own distance. Pause or lose the trainer and the world eases to a stop.
- **On top of it:** power large in its zone color, cadence, grade or resistance, speed, distance, heart rate, calories, a zone bar, the course profile, the workout strip, and what is coming up on the course.
- **Your past rides on the same course** are a small board at the right: who is ahead, by how much time. It compares at the same point on the road.
- **The controls step aside.** Four seconds after the last mouse move or key, while riding, the tabs, buttons and control row fade. Any move brings them back. Keys work the whole time.
- **N** hides the numbers, **F** goes full screen, and View settings has three kinds of light: golden hour, midday, dusk.

## Ways it could have been built

| Way | Looks | Works on any GPX | Cost | Verdict |
| --- | --- | --- | --- | --- |
| World generated in the browser (three.js) | Stylized | Yes | Free, no server | **Built** |
| Google Photorealistic 3D Tiles | Real places, but made from aerial images and weak at road level | Where Google has coverage | Billed by Google, needs a key and a connection | Later, maybe for flyovers |
| Filmed routes, played at riding speed | Real | No, one film per route | Filming or licensing, video hosting | No |
| Unity or Unreal | Best ceiling | Yes, with the same work | Big download or a paid streaming server | No |

## Where it is

| What | Where |
| --- | --- |
| The screen: numbers, timeline, board, buttons | `src/components/RideWorld.tsx`, `src/styles/world.css` |
| World or Numbers, the light, whether this computer can draw it | `src/lib/rideView.ts` (`ww.rideView`, `ww.worldLight`, both per rider and in a backup) |
| Past rides on this course | `src/lib/chase.ts` |
| The road from a course | `src/world/path.ts` |
| Land, plants, light, drawing | `src/world/land.ts`, `noise.ts`, `plants.ts`, `light.ts`, `world.ts` |
| From one reading a second to smooth movement | `src/world/follow.ts` |
| The canvas, its frame loop, drawing size | `src/world/stage.ts` |
| Averages, bests and calories so far | `soFar` in `src/lib/ride.ts` |
| Where the road runs (`x`, `z`), the next climb | `src/lib/course.ts` |

Nothing sent to the trainer changed: `ble.ts`, `ftms.ts`, `heartRate.ts`, `recorder.ts` and `fit.ts` are untouched, and `ride.ts` only gained the running totals.

## Decisions

- **A new dependency: three.js** (MIT). It is a separate file (about 150 kB compressed) that loads the first time the world is shown. Nothing is fetched from anywhere else.
- **The world plays about 1.6 readings behind the numbers.** The trainer reports about once a second. Playing slightly behind lets the road move smoothly and never past a reading that has arrived.
- **It never rolls backward.** An auto-pause takes back a few feet of distance. The world holds its place and lets the ride catch up.
- **It looks after slow computers.** Under 42 frames a second it draws fewer pixels. Under 18 it says Numbers may be better. If it cannot draw at all, the Ride tab shows Numbers and says why.
- **Reduced motion** starts on Numbers. The rider can still choose World.
- **Test Hills is a perfect circle,** so the world bends it. Distance and hills are unchanged. A real GPX is ridden as it is.
- **No Peloton name, logo or artwork.** The layout idea is borrowed; the look is Rullo's.

## Checked

On the fake trainer, in Chrome with a software renderer:

- Free ride, course, workout, both together; mode and intensity keys; Skip interval
- Auto-pause and resume, dropout and recovery, lost trainer and Reconnect
- A reload mid-ride and Resume; End Ride lands on the finish screen
- Home and back mid-ride; the board with two saved rides
- No 3D graphics, and graphics lost mid-ride: both fall back to Numbers
- 1280x720, 1920x1080 and a phone-size window
- Text contrast over the picture in all three lights. Numbers and labels are 4.5:1 or better at the median, and an empty "--" is 3.8:1 or better
- Course shapes: 113 miles, an out and back, a gap in the GPX, the date line, a very short file

## Not checked

- **Smoothness on a real graphics card.** It has only been drawn in software.
- A real ride. The Kickr's readings may be less even than the fake trainer's.

## Ride test

1. Ride 10 minutes on Test Hills in the world. Is it smooth, and does speed on the road feel right for the mph shown?
2. Stop pedaling, then start again. The road should ease to a stop and pick up without a jump.
3. Do a workout. Can you read the target and time left from the saddle?
4. Let the controls fade, then press an arrow key. They should come back and the load should change.
