# Utah Valley roads (Dec 31, 2026)

Nate asked for roads he rides outside, ready to pick, for every rider. Four come with Rullo, at the top of the road list:

| Road | Miles | Feet up | What it is |
| --- | --- | --- | --- |
| Provo Canyon | 10.6 | 411 | River trail from the mouth of the canyon to Vivian Park, and back |
| South Fork | 19.2 | 1,185 | The same, then up South Fork to Big Springs Park, and back |
| Murdock Canal Trail | 17.6 | 198 | The whole trail, Orem to Lehi, one way |
| West Mountain | 25.3 | 659 | A loop around the mountain from Lincoln Beach |

## Two rules

- **Nothing from Strava is in these files.** Strava's API agreement lets an app show a person's Strava data only to that person. The roads were drawn again from public map data.
- **Every start and end is a public place:** a park, a trailhead, a beach. Never add a road that starts, ends or passes by where a rider lives, and never name a rider on one.

## How they were made

`scripts/make-utah.py` finds the way through a short list of public places, reads the ground height along it and writes the GPX. It takes about ten seconds and needs no download by hand.

- Roads and trails: OpenStreetMap, through Overture Maps' public files. The license (ODbL) asks for credit, so it is in each road's description and file. Keep it there.
- Heights: USGS, public domain. They are bare ground, so bridges and underpasses are smoothed over the way `make-montana.py` does it. Each road has a steepest grade it is held to, which is an assumption.

## Add one

Add a line to `ROADS`, run the script, add the entry (with its `place`) to `public/courses/index.json`. Keep an `id` once it has shipped: past rides point to it.

## Checked

Built app with the fake trainer: the road lists, a workout page, the start line of South Fork and West Mountain with the real mountains, and the turnaround on South Fork. **Not checked:** a ride on the Kickr.
