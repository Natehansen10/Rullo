# Famous climbs and roads (Jan 1, 2027)

Nate asked for new routes, among other things that make Rullo worth paying for. Ten well-known roads come with Rullo, after the Utah ones in the road list. In the ride setup all the roads are drawn as one mountain range to pick from (`docs/ride-setup.md`). Ten done well, not a long list: any other road can be planned at `#/plan`.

| Road | Miles | Feet up | Published | What it is |
| --- | --- | --- | --- | --- |
| Box Hill | 1.7 | 408 | 1.6 mi, 423 ft | Surrey, England. Zig Zag Road from Old London Road |
| Central Park | 6.3 | 284 | 6.1 mi | New York. One lap, counterclockwise, as riders do |
| Chapman's Peak | 12.0 | 1,135 | 528 ft to the lookout (here 525) | South Africa. Hout Bay to Noordhoek and back |
| Sa Calobra | 6.2 | 2,231 | 5.8 mi, 2,195 ft | Mallorca. The cove to Coll dels Reis |
| Alpe d'Huez | 8.5 | 3,702 | 8.6 mi, 2,362 to 6,070 ft | France. The tourist office in Le Bourg-d'Oisans to Avenue du Rif Nel |
| Mont Ventoux | 13.6 | 5,189 | 12.9 mi, 5,230 ft | France. From the middle of Bédoin |
| Stelvio Pass | 15.5 | 6,043 | 15.4 mi, 6,047 ft | Italy. From Prato |
| Dolomites Loop | 31.9 | 5,662 | 31.9 mi, 5,492 ft | Italy. Corvara, then Gardena, Sella, Pordoi, Campolongo |
| Mount Fuji | 15.6 | 4,249 | 15.5 mi, 4,167 ft | Japan. The toll road from the north to the Fifth Station |
| Haleakala | 35.2 | 10,048 | 35.4 mi, 10,070 ft | Hawaii. Paia to the summit lot |

Published figures are from climbfinder.com (Chapman's Peak, Ventoux, Stelvio), cols-cyclisme.com (Sa Calobra), cyclinguphill.com (Box Hill), pjammcycling.com (Haleakala), and the tourist offices of Alpe d'Huez, South Tyrol and Yamanashi. They measure from slightly different starts. They are a check only: no number or line was copied from them.

## Rules

- **No race or event names,** in names or descriptions. Places only.
- **Nothing from a recorded ride.** The roads are drawn from public map data.
- **Keep the credits** in each description and file. The licenses ask for them.
- Keep an `id` once it has shipped: past rides point to it.

## How they were made

`scripts/make-climbs.py`, in about half a minute, with no download by hand.

- Roads: OpenStreetMap, through Overture Maps (ODbL).
- Heights: USGS in the United States, the Environment Agency's laser survey in England, Copernicus DEM elsewhere. Copernicus is a 30 m grid that sees treetops and cliffs, so the script draws the smoothest line near it, skips bridges and tunnels, and holds each road to a steepest grade. Those limits are judgments, not surveys: a short ramp can be a percent or two off.
- Points are only as close together as the road needs, so all ten are under 500 KB, about 75 KB as sent.

## Add one

Add a line to `ROADS`, run the script with its id, compare it with published figures, add the entry (with its `place`) to `public/courses/index.json`.

## Checked

The built app with the fake trainer: the road list, the course page, and the 3D world with its real land on all ten, and the first half minute of Alpe d'Huez from the steep part. **Not checked:** a ride on the Kickr, and frame rate on Nate's laptop. Between tight hairpins the upper road stands on a tall stone wall, because the world draws heights 1.7 times as tall. Where two arms were closer than the road is wide (Sa Calobra, Ventoux, Stelvio), the world draws them a little further apart (`docs/riding-world.md`).
