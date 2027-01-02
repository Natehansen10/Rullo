# Riding world (Dec 22, 2026)

Asked for by Nate on Dec 22, 2026: a virtual world to ride through, with a clean, premium indoor-bike screen over it, where the world is the whole window and never a box in the middle. He saw a prototype and chose "Build it in". Built ahead of the ride tests, like the other exceptions. Its own ride test is pending.

![The riding world on Test Hills with a workout](images/riding-world.jpg)

The rules are "The riding world" in `DESIGN.md`.

## One camera, one road (Jan 1, 2027)

Nate asked for a road that is always right, with no land poking through it, one camera angle that does not change, and a world that comes up clear and quick. This section is right where it differs from the ones below.

**The camera** (`src/world/camera.ts`) stays close behind the rider: 5.5 m off, at one height and one angle, with one lens. It had nine places and moved between them by the road, the light and the workout. Two reasons to leave are left, and the rider asks for both: **B** looks back for a few seconds, and a shared ride waits at its start line seen from the front. A ride still opens with one move, as before: in about 3 seconds the camera comes down from the sky onto its place. In a hairpin, and up or down a steep hill, it moves along the road until it is as far off as on a flat one. In a bend it turns a few degrees to see where the road goes. On a hill it tips, but less than the road does, so a climb still stands up.

| All 16 roads, end to end | Before | Now |
| --- | --- | --- |
| Times the camera moved to another place (counted on six of them) | 38 to 130 a road | 0 |
| How far it was from the rider | 1.4 to 10.9 m | 5.5 m |
| Lens, degrees | 50 to 63 | 50 |

**The road** (`src/world/weave.ts`, `path.ts`, `land.ts`, `world.ts`, `marks.ts`)

- **A recording goes over the same road twice** on an out and back, and never on quite the same line. The world drew both, one through the other. Now each stretch is there once, and the way back rides on the way there. So does every lap and every hill repeat.
- **A turn on the spot** becomes a small loop that a bike can ride round. A wrong turn and straight back out is left out, and so is the scribble a GPS makes while its rider stands still. The road around it makes up for the distance, a little at a time, so the rider never jumps.
- **A recording that no road can be made of** is drawn as its own line, the way it was before.
- **Hairpins get room.** On three of the famous climbs the two arms of a hairpin were closer together than the road is wide, so the upper one hung over the lower one. They are moved apart: by up to 5 m on Sa Calobra, 7 m on the Stelvio and 11 m on Mont Ventoux. No other road that comes with Rullo moves.
- **Crossings are at one height.** Where a ride crosses a road it was on before, the heights a bike computer saved for the two are often meters apart, so one road stood in the way of the other. Now the later one comes to the height of the earlier one, slowly, before and after. So does a stretch that runs onto another one from the side. Where they are more than 15 m apart as drawn it goes over, with walls and an underside.
- **The land lies under every road,** also where one passes close above another, and in a steep bend. The ground is made of flat triangles, and one that lay across a steep bend rose over the road in it, so its corners stay lower there. The coarse land far off runs on under the detailed land, lower than its lowest place, so it cannot show through.
- **A wall holds the road up** where the land beside it is lower: cut stone, and bare rock far down. Without it you looked in under the road. It goes well into the ground at every level of detail.
- **Steep land has its grain on its face.** It was laid on from above, so it ran down the steep faces in stripes.
- **Water keeps off.** Made-up land had lakes that could lie over a lower stretch of road, and the sea could lie over a coast road whose ride was saved some meters too low: the rider rode on open water. A lake is now only where all the road near it is higher, and the sea lies where the map has it.
- **Tight bends are round.** A piece of road had a corner every 4 m. It has more of them where it turns.
- **Both wheels stand on the road** (`tipAt` in `path.ts`), for the rider, a friend and the past rides. The bike was tipped as steep as the ride is, but a hairpin is drawn shorter than it is ridden, so steeper: the front wheel was up to 16 cm deep in it. Now it is under 1 cm.
- **Nothing stands on a road** that comes by again: no fence, pole, grass, mile sign, barrier or spectator. No wire ends in the air. Where another road leaves no room for the towers of the finish arch, it stands a few meters before the line or after it. Anything new beside the road asks `land.toRoad` first.
- **Only the world is changed.** Distance, grade, speed and what the trainer gets come from the course as it was. Models of a course (the ride setup, the planner, the ride's picture) show its own line.

| Road with land over it, all 16 roads | Before | Now |
| --- | --- | --- |
| Near the rider | 13 roads, up to 15 m deep | None |
| Far off | All 16, up to 61 m deep | None |

Every road was ridden from end to end at 150 m a look, and the shapes on the graphics card were compared: 34 million spots. A second check looked from the camera to the rider and to their lane ahead, 185,603 times: nothing was in the way.

Riders load their own roads too, so 70 random ones with the errors a GPS makes were ridden the same way: laps, hill repeats, hairpins, crossings, out and backs, spirals. None had land on the road (69 million spots). In four of them another stretch of the ride's own road is in the way for a moment: a spiral, and roads folded over themselves with heights off by up to 6 m. Of 1,500 random rides put through `makeRoad` alone, none made the rider jump; about 7 in 100 still have a steep bump or a tight corner somewhere, most of them spirals, rides round the same few blocks and very poor heights.

**A clear picture** (`src/world/detail.ts`, `post.ts`, `stage.ts`)

- **The blurry level is gone.** When something else kept the graphics card busy, the world was drawn at 1067 x 600 and stretched over a 1920 x 1080 screen, and that was remembered for 3 days. Now there are four levels. The lower two take one sample a pixel and spend the time on more pixels: 1920 x 1080 and 1520 x 855 on that screen. The last pass smooths the edges. They take about as long as the old lowest one and look far clearer. The way it smooths is that of FXAA, by Timothy Lottes, written anew.
- **It finds its way back up.** A ride starts timing at the last ride's level and goes either way. In a ride it goes up a level when the graphics card has far more time than the picture takes for 10 seconds, and never to a level that was too slow.
- **The crowd at the line,** 350 to 420 people, was drawn in full twice a picture, in sight or not. Now only the ones in sight are, and as plain shapes far off.
- **Trees stand where the camera looks,** not where the road goes. Hills were bare when the rider looked back.
- **Cloud needs a climb.** A road that only runs down a valley (Murdock Canal) had one too.
- **No 3D in this browser?** Every page asked that first and stood still for the answer: 10 to 20 ms in a browser that is open already, 2.5 s in one that has just started. Now the world finds out when it opens. The rider gets Numbers, as before, and now is told why.

It opens as fast as before, not faster.

**Not checked:** a real ride on the Kickr. Timings are from a laptop whose graphics card was busy with another program the whole time, so they were only compared with the old world in the same minutes.

**Undo:** revert the pull request. Nothing saved changes.

## Worth sharing (Dec 24, 2026)

Nate asked for a world people record and send to a friend. He saw three directions as real frames and picked two: **Golden hour by day and Night lines after dark, by the time where the rider is.** A third, a screen-printed poster, is out. Night lines gave way to a full moon on Jan 2, 2027 (see below). It is built in steps he can ride one at a time.

| Step | What | State |
| --- | --- | --- |
| 1 | Day and night by the clock. The rider and bike, a camera that reacts to the road (until Jan 1, 2027), a trail of light at night, a sign and flags at each summit, the new layout, the fps readout | Built, ride test pending |
| 2 | The big moments: rain and cloud on a big climb, a sea of clouds at the top, a finish line with a crowd, confetti and, at night, fireworks | Built, ride test pending |
| 3 | Your past rides as ghost riders on the road, and a shorter loading screen | Built, ride test pending |
| 4 | Landmarks, and light that changes over the ride | Not started |

![Night: a full moon over the road (the finish and past rides below were shot in the older night look)](images/riding-world-night.jpg)

![Day: the top of the climb](images/riding-world-day.jpg)

![Night: over the finish line](images/riding-world-finish.jpg)

![Day: above the clouds at the summit](images/riding-world-clouds.jpg)

![Night: two past rides on the road](images/riding-world-ghosts.jpg)

**Decisions in step 3** (`src/world/ghosts.ts`, `src/lib/chase.ts`)

- **A ghost is a real ride, never a made-up one.** It is one of the rider's own saved rides on this course, exactly where it was at this moment of the ride. Up to three: the fastest and the two latest. A free ride, and the first ride of a course, have none. Rides on the fake trainer only meet each other.
- **They cannot touch the ride.** They are drawn from saved samples. Nothing sent to the trainer, and nothing saved, knows about them.
- **Same clock as the rider.** The world plays a little behind the numbers. The ghosts' clock is played back exactly as late, so the gap on the road matches the gap on the board.
- **Never mistaken for the rider.** One color, see-through, with a tag that gives the day. The board's row has the same color. Tags stack instead of covering each other.
- **A lane each,** so nobody rides through anybody. They fade out before the camera would go through them, and thin out low on the screen, where the numbers are.
- **Rides that started from the same place count.** That is the board's rule too: a ride that starts halfway round meets only rides that passed there.
- **They can be turned off** in View settings (`ww.ghosts`, per rider and in a backup). The board stays.
- **They cost little.** No shadows, and nothing further off than about 750 yards. Their shaders are made ready in the background, and they appear when that is done.

**Loading** (measured in software, where everything is slow; only the change means something): the world is ready in about a quarter less time by day and a sixth less at night. The rider's shape takes half as long to build, the plants share one shader by day, and what cannot be seen yet (rain, clouds, the finish, spare plants) is made ready one piece at a time after the ride screen opens. That last part needs a browser that prepares shaders side by side, which Chrome does; elsewhere everything is still done up front. The 3D code is also fetched while the rider is on another page. P shows the loading time.

**Decisions in step 2** (`src/world/weather.ts`, `party.ts`, `marks.ts`)

- **The weather belongs to the hill, not to chance.** A course that climbs enough (110 m as drawn, about 210 real feet, from a low place to a high one after it) gets a layer of cloud at a set height. Rain comes in under it while climbing, the rider goes through it, and the top stands above it. A flatter course stays clear, so the clouds mean something.
- **Every course has a finish.** A loop has it where the ride began. A course that ends somewhere else gets about a mile of flat road after the line, so the world rolls on.
- **Finishing a workout sets off the confetti too,** wherever the rider is.
- **Reduced motion:** no rain, confetti or fireworks. The tape still breaks and the camera stays behind the rider.
- **It costs little.** At the lower detail levels there is less rain, and the clouds are shaped at the corners of the mesh instead of at every pixel.

**Decisions in step 1**

- **No location is asked for.** The time zone and the date give the sun's height to within about half an hour. Night starts a little after sunset (4 degrees under). Past the arctic circle or far from the middle of a time zone it will be off; the rider can pick Day or Night.
- **The light never changes mid ride on its own.** Changing it rebuilds the land, which would put a loading screen in front of a rider.
- **Night is a full moon** (Jan 2, 2027). Nate did not like the rings of light that left the rider with each turn of the pedals, so they were taken out, and then he asked for a night ride that is amazing. He saw three as films (northern lights, full moon, dusk to dawn) and picked the moon. Night now uses the same land, grass and water as day, with a light of its own: `NIGHT`, `NIGHT_STORM` and `NIGHT_ABOVE`, `moonlit` and the lamp in `src/world/looks.ts`, the moon in `NIGHT_SKY`. The moon stands 11 degrees up and ahead where the ride begins, and stays there as the road turns. Cloud veils it on a climb; on top it lights the sea of clouds.
- **Lit windows** far off are `src/world/villages.ts`: one draw call, up to 64 points for each 1,300 m of road, always in the same places, never closer to the road than 170 m.
- **The trail follows the wheel.** It gets a point once a second. Its end used to jump to the rider each time; now it is led along in every frame (`lead` in `world.ts`).
- **What it costs:** in software, at the plainest level, no difference from the night before it, or from day, that stands out from the noise (about 390 ms a frame either way). Not measured on a graphics card.
- **Pictures:** `public/covers/night`, `public/riders/night` and `public/fitness/night` were shot again in this light. So were the shared link's card and film (`public/brand`, `docs/link-card.md`).
- **The trail holds about 15 miles.** Past that the oldest half goes.
- **The first world's three lights are gone** (golden, midday, dusk). A saved one reads as By the clock.

**For other pages:** `dayOrNight()` and `onDaylight()` in `src/lib/daylight.ts`; `new World(canvas, road, 'day' | 'night')`; `stage.drop()` brings the camera down from the sky at the start of a ride.

**Not checked:** smoothness after the Dec 24, 2026 speed work on Nate's laptop (press P and read all three lines), and a real ride on the Kickr.

**Ride test**

1. Press P. What do the lines say on the flat, in the rain, and at the summit?
2. Ride Test Hills with a VO2 workout after dark. When the first hard interval ends, press B to see your light on the road.
3. Can you read power and target from the saddle the whole time?
4. Ride over the finish line, and finish a workout. Is the party too much, too little or right?
5. Press B whenever you like. Is 9 seconds of looking back right?
6. Ride a course you have ridden before, from the same start. Can you tell which ghost is which from the saddle? Do they help, or get in the way?
7. Press P. What does "loaded in" say, and do the first 10 seconds stay smooth?

The rest of this file is the first world, as built on Dec 22. Where the two differ, this section is right.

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
| World or Numbers | `src/lib/rideView.ts` (`ww.rideView`, per rider and in a backup) |
| Day or night | `src/lib/daylight.ts` (`ww.worldLight`, per rider and in a backup) |
| The rider and bike (`docs/rider-figure.md`) | `src/world/body.ts`, `figure/`; `rider.ts` is the plain one that stands in |
| The camera, the summit | `src/world/camera.ts`, `marks.ts` |
| The two looks, bloom and tone | `src/world/looks.ts`, `post.ts` |
| Past rides on this course, and their ghosts | `src/lib/chase.ts`, `src/world/ghosts.ts` |
| The road from a course, every stretch of it once | `src/world/path.ts`, `weave.ts` |
| Land, plants, light, drawing | `src/world/land.ts`, `noise.ts`, `plants.ts`, `world.ts` |
| From one reading a second to smooth movement | `src/world/follow.ts` |
| The canvas, its frame loop, drawing size | `src/world/stage.ts` |
| Averages, bests and calories so far | `soFar` in `src/lib/ride.ts` |
| Where the road runs (`x`, `z`), the next climb | `src/lib/course.ts` |

Nothing sent to the trainer changed: `ble.ts`, `ftms.ts`, `heartRate.ts`, `recorder.ts` and `fit.ts` are untouched, and `ride.ts` only gained the running totals.

## Decisions

- **A new dependency: three.js** (MIT). It is a separate file (about 150 kB compressed) that loads the first time the world is shown. Nothing is fetched from anywhere else.
- **The world plays about 1.6 readings behind the numbers.** The trainer reports about once a second. Playing slightly behind lets the road move smoothly and never past a reading that has arrived.
- **It never rolls backward.** An auto-pause takes back a few feet of distance. The world holds its place and lets the ride catch up.
- **It looks after slow computers.** There are four levels of detail (`src/world/detail.ts`). Behind the loading screen it draws real frames, times them, and keeps the most detail that fits. If the ride still runs under 50 frames a second for 6 seconds it goes one level down, and that level is not tried again at the start of a ride for 3 days (`ww.world-detail`, about the computer, so not a rider's key). It goes up in a ride only when the graphics card has far more time than it needs, because a picture that keeps changing looks worse than a plainer one. When the browser times the graphics card (`src/world/timer.ts`) and the card has time to spare, the level is left alone: the browser is holding the frames back, usually to save battery. Under 18 frames a second at the last level it says Numbers may be better. If it cannot draw at all, the Ride tab shows Numbers and says why.
- **No frame does a big job.** Grass ahead is planted a little every frame, and every shader is made ready before it is seen: what is in sight behind the loading screen (`World.warm`), the rest in the background just after (`World.warmNext`). Anything new in the world must be in the scene by then, and in `rare()` if it starts out of sight, or its first sight stops the picture.
- **The loading screen waits for what is seen first, and for nothing else** (Dec 31, 2026). Shaders take longest, so all of them are asked for the moment the world is made (`World.rehearse`) and the graphics card works on them while the land is built. Land that is far off and out of the camera's sight is built in the first seconds of the ride. The level of detail is found in one step from how slow the first one was (`fitting` in `detail.ts`), not by trying them all. What it takes and how to measure it: `docs/loading.md`.
- **Something new on the road needs a stand-in in `kit`** (`world.ts`) if it has paint of its own. Its shader is then asked for with the others. Without one it still works, but the ride starts later.
- **Nate's laptop is the one to make smooth:** Windows, Intel Core Ultra 7, Intel graphics, no Nvidia card. Before this work it read 34 and 25 fps, slowest 4 and 6 (Dec 24, 2026).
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
