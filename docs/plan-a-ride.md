# Plan a ride anywhere, then ride it

Dec 29, 2026. Nate asked for it, with two pages he liked as inspiration (a route planner, a layered 3D mountain), and picked "The mountain": plan on a 3D mountain of stacked layers, then ride with the real mountains around you. "The ability to plan any ride around you" is the part he liked most.

## What it does

- `#/plan`, opened from Home, the ride setup, a workout's roads and Profile, Files.
- Start: say a ride (below), name a town, climb or address, tap the land, or Start where I am. A few famous roads are ready to open.
- Then tap where to go, or take a loop of 10, 20, 30 or 50 miles from there. A loop is found by trying directions until one is near the length asked, so it can be some miles off. Another loop turns it another way.
- Pull the road to send it over another pass, or drag a stop to move it. The road, the sentence, the numbers and the profile follow the hand (see "Pulling the road"). Undo, Out and back, Another way home, Turn around.
- Miles, feet up, time at an easy pace, the big climb, and the profile colored by steepness. Point at the profile to move the dot on the land.
- Save keeps it with the other courses. Ride it saves it and drops to the start line. GPX file downloads it for a bike computer.

## A ride in words (Dec 30, 2026)

Nate asked what Rullo could learn from the Fogline route planner and picked all four ideas, typed rides first, then the mockup "The sentence": the headline is what you type, then its words are the controls. No Fogline code was used: no license was found on it.

- Type "Hilly 30 miles from Provo with coffee". Words light up as they are understood, in the colors of the hills. A town that is on the land gets its pin, and a dotted line shows about how far a loop that long gets (`REACH`).
- `src/lib/map/ask.ts` reads the words with plain rules on the device. It takes out the length (miles, km, hours, "metric century"), hills, feet of climbing, coffee and shape first; what is left is the places. No AI, no cost, nothing sent to understand it.
- Only a place's name goes to the search, and only on Enter. A word at a time is dropped from its end until something is found, three searches at most.
- "Alpine to Sundance and back", "2 hours of rolling hills from Boulder" and "from here" work too. Only a name is a search, as before.
- Flat is under 40 feet of climbing a mile, hilly over 95 (`hillsOf`). For a loop, the land itself says which directions are flat or steep, so the route finder is asked 7 times at most (`loopLike`). Loops keep to paved roads, and tracks straight up a mountain are passed over. Where no paved loop is hilly, a hilly ride goes up to the highest paved road within reach and back down (`topsFor`). If the best loop is not what was asked, the page says so.
- Coffee: a cafe on the map beside the road, the nearest to halfway, or up to about a mile off it (`cafesAlong`). It is a pin and a word, for the GPX file on an outside ride.
- With a road on the page, the underlined words open their choices, and the box at the top takes a place to add or a few words such as "flatter" or "a bit longer".

## Pulling the road (Dec 31, 2026)

- While the hand moves, `planStore.pull` asks the route finder about where the hand is now, one question at a time and never more than one a second (`waitMs`). Places passed on the way are never asked about, and holding still asks nothing.
- `PlanState.pull.live` is what the road would be. The page shows it in place of the plan: the ribbon, the sentence, the numbers and the profile, with the old profile dotted. A label at the hand has the miles, the feet up and the difference.
- Letting go keeps the last answer when it is for that place, so nothing is asked twice. One pull is one step for Undo. Let go off the land, or with a second finger down, and the road springs back.
- The land and the eye never move during a pull or after it, unless the new road leaves the table.
- No road to the hand: the old road shows and the label says so. No answer from the server: it is left alone until the hand lets go.

## Sending a road (Dec 31, 2026)

- Send it copies a link, or opens the phone's share sheet. The whole road is in the link after the `#`, which a browser never sends to a server. Nothing is stored.
- `src/lib/map/link.ts` writes it: the line thinned to within 13 feet, its stops, the coffee stop, the road's name and the rider's name (only one the rider has given, never "Rider 1"). Heights are read again from the same ground, so the numbers agree: 19.8 miles and 3,181 against 3,180 feet on the Alpine Loop.
- A 20 mile mountain road is about 1,100 letters. Four letters at the front are a check on the rest, so a link that was cut short says so.
- The format has a version number. Links live in people's messages: a new format must still read the old one.
- The friend sees `#/road/<code>` with no account. Ride it and Change it need one, and the road opens again after signing in (`rememberNext`). The road there is only to look at (`setFixed`) until Change it.

## Real mountains in the ride

- A GPX course, a planned road and Montana get the land that is really there (`src/lib/map/aroundCourse.ts`, used by `src/world/land.ts` and the far ranges in `world.ts`).
- The heights are fetched when the road is picked. The loading screen waits up to 3 seconds more (`LAND_WAIT_MS`), then the land is made up as before. The ride itself never waits.
- The road keeps its own heights, because the trainer rides them. The land beside it is eased to meet it. Heights are drawn 1.7 times as tall, like the road always was.
- Flat road and Test Hills are not real places, so their land is made up. The setup's model and the ride's picture still use made-up land.

## Where the data comes from

| What | Service | Rules |
|---|---|---|
| Heights | Terrain Tiles, a public AWS data set | No key. Credit the sources (they are in the page's credits). |
| Map | OpenFreeMap, from OpenStreetMap | No key, commercial use allowed. Credit both. |
| Search | Nominatim, OpenStreetMap's own | One request a second, never while typing. Only on Enter. Towns and summits already on the land are suggested without asking. |
| Route | Valhalla at `valhalla1.openstreetmap.de`, run by FOSSGIS | One request a second, `X-Client-Id: rullo`, credit and a "Fix the map" link. For light use. |

- Search and routes are free public servers with no promise. If Rullo gets many riders, move to a paid or own server: `search.ts` and `route.ts` are the only two files to change. FOSSGIS asks apps to say hello in the Valhalla project's GitHub Discussions; that has not been done.
- The privacy page says what each one is sent. Keep it true.
- If one is down the page says so in plain words. A saved road needs none of them.

## Good to know

- A road's hills come from the ground, so a bridge or tunnel can show a bump. Grades are held to 15%.
- The heights are evened just enough to hide the ground beside the road (`groundRoad`, Dec 30, 2026). On three Utah roads the steepest 200 yards went from 5.2, 8.9 and 9.8% to 7.2, 10.5 and 11.1%, and the feet up by 0 to 6%. Evening less brings in the canyon walls. Roads saved before then keep the old, softer ramps; plan one again to get the new ones.
- The height set has needles where its sources meet; `mend` in `heights.ts` takes them out.
- The route finder leaves out roads that are closed today, such as a pass in winter, and goes far around. When a road is more than 1.6 times the straight line, Rullo asks again with closed roads open (`roadThrough` in `plan.ts`), and the page says so if it uses one.
- 200 miles is the longest road.
- Everything is new code; no new dependency.

## Files

| Part | File |
|---|---|
| Page, styles | `src/components/PlanPage.tsx`, `src/styles/plan.css` |
| The mountain | `src/world/planner.ts` (3D, lazy) |
| The sentence, and reading it | `src/components/PlanWords.tsx`, `src/lib/map/ask.ts` |
| The plan itself: stops, undo, loops | `src/lib/map/draft.ts`, `src/lib/map/plan.ts` |
| Heights, map, search, route | `src/lib/map/heights.ts`, `tiles.ts`, `search.ts`, `route.ts` |
| Land around a course | `src/lib/map/aroundCourse.ts` |

## Undo

Revert the pull request. Planned roads stay as ordinary courses.
