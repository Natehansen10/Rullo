# Riding world prototype

A full-screen 3D world built from a course file, with a spin-bike style overlay. Not part of the app: nothing in `src/` uses it. It was made to answer "what is the best way to give Rullo a virtual world" (Dec 22, 2026).

Run it: `npx vite prototypes/world`. It needs the network for three.js (MIT, pinned to 0.187.0) and the Archivo font.

## Ways to build it

| Way | Looks | Works on any GPX | Cost | Verdict |
| --- | --- | --- | --- | --- |
| World generated in the browser (three.js) | Stylized | Yes | Free, no server | **Recommended** |
| Google Photorealistic 3D Tiles | Real places, but built from aerial images and weak at road level | Where Google has coverage | Billed by Google, needs a key and a connection | Later, maybe for flyovers |
| Filmed routes, played at riding speed | Real | No, one film per route | Filming or licensing, video hosting | No |
| Unity or Unreal | Best ceiling | Yes, with the same work | Big download or a paid streaming server | No |

## How it works

- `course.js` turns GPX into a path. Same smoothing as `src/lib/course.ts`, plus x and z.
- `land.js` gives height and color at any point. The road sets the height beside it, noise takes over with distance. Lakes sit next to flat stretches.
- `world.js` draws a moving window: land in 3 levels of detail to 1 km, a coarse mesh to 6 km, a mountain ring beyond.
- `plants.js` is trees, grass, flowers and rocks, all made in code.
- `ride.js` stands in for `src/lib/ride.ts`: the same speed model, a made-up rider and made-up past rides.

Test Hills is a perfect circle, so the prototype bends it (`winding`). A real GPX is ridden as it is.

## Rules it breaks in DESIGN.md

Text over a picture needs a dark fade behind it, and DESIGN.md has no gradients. The veil (`--veil`) is that one exception, and it needs Nate's yes before this goes in the app.

## Not measured

Frame rate on a real graphics card. It was only drawn with a software renderer. The page lowers its drawing size by itself when it falls under 42 frames a second.
