# Ironman Montana course (Dec 24, 2026)

The race is in Great Falls on Aug 15, 2027. Rullo has its bike course as **Montana (unofficial)**: 112.0 miles, 3,052 ft of climbing, low 3,318 ft, high 4,342 ft. It is a best guess, built from what has been published. No official map or file was out on Dec 24, 2026; KRTV wrote on Dec 22 that detailed routes and maps "will be announced later". ironman.com could not be read from the build machine, so check the race page by hand: https://www.ironman.com/races/im-montana

## What is known and what is guessed

| Part | Source |
| --- | --- |
| 112 miles, one loop, heading west, about 3,000 ft | Published ([The Electric](https://theelectricgf.com/2026/10/21/ironman-triathlon-officially-scheduled-for-august-2027-in-great-falls/)) |
| US 89, past the edge of Fairfield, then Secondary 408 toward Augusta | Published ([Choteau Acantha](https://www.choteauacantha.com/regional_news/article_cae5aa79-83c6-456a-a267-0fa2f40404f6.html), Dec 16, 2026) |
| Home from Augusta on MT 21 to Simms and MT 200 to Sun River | **Guess.** It is the paved way back that makes one loop, and it comes out at 112 miles |
| The way in and out of Great Falls: Central Ave W, Vaughn Rd and the Vaughn frontage road | **Guess.** The frontage road runs beside I-15 |
| Start and finish on River Drive North, by Elks Riverside Park | The finish area is published. The bike start is a **guess** |

The distance and climbing were not tuned to match. They came out of the roads and the elevation data.

## How it was made

`scripts/make-montana.py` finds the shortest road route through a short list of places, reads the ground height along it, and writes the GPX. Roads and elevation are USGS data, public domain.

The elevation data is bare ground, so a bridge or a culvert reads as a gully. The script fills gaps under 100 m wide and holds the road to 7%. Short, steep dips on Secondary 408 and US 287 may still be off by a few feet, and the 7% limit is an assumption about these highways.

## Swap in the official file

1. Put the official GPX in `public/courses/`.
2. In `public/courses/index.json`, on the `ironman-montana` entry, change `file`, `name` and `description`. Keep the `id`: past rides and the saved mile stay with the course.
3. Delete the unofficial GPX and this script.

If the roads change but no file is out, edit `WAYPOINTS` in the script and run it again.

## The world on a long course

Every point of ground asked about every lake on the course. Test Hills has 4 lakes and Montana has 53, so ground took about twice as long to make. Each square of land now knows only its own lakes (`src/world/land.ts`). The land comes out exactly the same, and Montana costs the same as Test Hills.

## Checked

Fake trainer, software renderer: the start, the climb at mile 57 and the finish line all draw, and the road is at the same height both ways where the course passes itself. The "Start at mile" field was too narrow for miles over 100 and is wider now.

**Not checked:** a ride on the Kickr, and frames a second on Nate's laptop.

**Not built:** the race plan (power targets, predicted split). It waits for the workout ride test.
