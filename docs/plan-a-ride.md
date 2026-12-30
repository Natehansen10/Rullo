# Plan a ride anywhere, then ride it

Dec 29, 2026. Nate asked for it, with two pages he liked as inspiration (a route planner, a layered 3D mountain), and picked "The mountain": plan on a 3D mountain of stacked layers, then ride with the real mountains around you. "The ability to plan any ride around you" is the part he liked most.

## What it does

- `#/plan`, opened from Home, the ride setup, a workout's roads and Profile, Files.
- Start: search a town, climb or address, tap the land, or Start where I am. A few famous roads are ready to open.
- Then tap where to go, or take a loop of 10, 20, 30 or 50 miles from there. A loop is found by trying directions until one is near the length asked, so it can be some miles off. Another loop turns it another way.
- Pull the road to send it over another pass. Drag a stop to move it. Undo, Out and back, Another way home, Turn around.
- Miles, feet up, time at an easy pace, the big climb, and the profile colored by steepness. Point at the profile to move the dot on the land.
- Save keeps it with the other courses. Ride it saves it and drops to the start line. GPX file downloads it for a bike computer.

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
| The plan itself: stops, undo, loops | `src/lib/map/draft.ts`, `src/lib/map/plan.ts` |
| Heights, map, search, route | `src/lib/map/heights.ts`, `tiles.ts`, `search.ts`, `route.ts` |
| Land around a course | `src/lib/map/aroundCourse.ts` |

## Undo

Revert the pull request. Planned roads stay as ordinary courses.
