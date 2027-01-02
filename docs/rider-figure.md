# The rider and the bike (Dec 31, 2026)

Nate asked for riders and bikes that hold up next to the big cycling apps, went through mockups of them, and picked the last one. Built into the app; ride test pending. No trainer code changed.

![Edit profile: the Kit tab, with the rider beside it](images/rider-editor.jpg)

![Two riders in a shared ride, each with their own look](images/rider-road.jpg)

The rules are "Profile" and "The rider and the camera" in `DESIGN.md`. The editor and its pictures are in `docs/profile.md`.

## What was built

- **A sculpted rider and road bike** in place of the plain one made of round shapes. One skin over a skeleton, so knees, hips, elbows and fingers bend.
- **Everything about them can be chosen**, besides the jersey and the bike's color: hair and its color, facial hair, face, nose, skin, eyes and build; the jersey's design, helmet or cap, glasses, gloves, socks and shoes; wheels and tires. The list is `CHOICES` in `src/lib/riderLook.ts`. A rider who chose nothing looks as they did: oliva jersey, cream bike.
- **They ride the ride.** They pedal at the real cadence and coast when you do. Out of the saddle now and then on a steep hill, low on the bars down the other side and in a sprint, a drink when the legs rest, a wave when a friend comes level, both arms up at the finish line and after a workout. The computer on the bars shows your watts and time.
- **A friend's rider** is theirs, in full. **Past rides** are the same rider in see-through color.

## Calls

- **Made from formulas, not from a model.** The scripts in `scripts/sculpt` hold no scan, picture or downloaded shape, so nothing needs a license. No other app's rider was copied.
- **Drawn, not photographed.** Seams, bands, words, weave and faces are worked out in the shader from where a point sits on the body. So any jersey color works, edges stay sharp, and there are no texture files.
- **Two sets of shapes.** `road.bin` (0.6 MB) is all a ride needs. `close.bin` (2.2 MB) is the same rider for close by and is only fetched for the editor or a new picture. Both load late: Home, the landing page and a phone remote never ask for them.
- **Two sets of paint.** What is smaller than about 5 mm cannot be seen in a ride, so the ride's shaders leave it out. The full ones are used close by.
- **A ride never waits for looks.** If the shapes are not here in 8 seconds, or the graphics card will not draw them, the plain rider of before (`src/world/rider.ts`) rides instead. Their face may come up to a second and a half after the rest, the first time.
- **They know nothing the page does not.** `habits.ts` reads power, cadence, speed and grade, and sends nothing.

## What it costs

Measured on Nate's laptop (Intel graphics, Windows), old rider and new one in turns in the same world:

| | |
| --- | --- |
| Each frame | About 1 to 2 ms more on the graphics card (3 to 9%), and under 1 ms more in script |
| Three past rides | About 0.4 ms more on the graphics card and 0.7 ms in script |
| First ride after an update | About 1.5 seconds longer to load, once, while Windows prepares the shaders. Every ride after that, about half a second |
| First time in the editor after an update | The rider comes alive in about 5 to 8 seconds; the page says so and shows their picture until then. The last fine detail can take half a minute more, while they ride. After that, all of it in 3 to 6 seconds |

The ride already picks its level of detail by timing real frames, so a slower computer gets a plainer world, not a slower one.

## Where it is

| What | Where |
| --- | --- |
| Which body rides, the sculpted one or the plain one | `src/world/body.ts` |
| The rider and bike, piece by piece | `src/world/figure/figure.ts` |
| Bones, and which part of the body is which | `rig.ts` |
| Where every bone is at one moment | `pose.ts`, `reach.ts` (hands off the bars) |
| How they sit, and what they can do | `moves.ts`, `life.ts` |
| When they do it | `habits.ts` |
| Colors and choices, as the shaders read them | `look.ts` |
| Skin, cloth, hair, helmet and bike | `paint.ts`, `shaders/` |
| Their own shadow; see-through riders; the chain | `shade.ts`, `glass.ts`, `chain.ts` |
| The shapes | `road.bin`, `close.bin`, opened by `load.ts`. `measures.ts` belongs to them |
| How the shapes are made | `scripts/sculpt/` |

All but the first and last are in `src/world/figure/`.

## Adding to it

**A jersey color:** four tokens, `--ww-kit-<name>` and the same with `-trim`, `-stripe` and `-helmet`, in `tokens.css`; the name in `KITS` and `KIT_LABEL`; then the pictures (`docs/profile.md`, "Shooting the pictures again").

**A jersey design:** a word in `CHOICES.cut` and `CHOICE_LABEL.cut`, a number for it in `CUTS` (`look.ts`), and its lines in `paintJersey` (`shaders/kit.glsl`).

**Another color of skin, hair, eyes or glasses:** a token and a word in `CHOICES`. The words of a friend who runs an older Rullo are checked, and what is unknown becomes the plain choice.

**Hair, or any other shape:** `scripts/sculpt`, then bake:

```
npm i --no-save meshoptimizer@0.22.0
node scripts/sculpt/bake.mjs
```

About two minutes. It writes `road.bin`, `close.bin` and `measures.ts`; commit all three. It stops if the version of meshoptimizer is another one, because that would change every piece a little. Then look at the face, and at the back in a ride with the sun ahead: a small step in the cloth that is thinned away for the road leaves a bright or dark smudge. That is why the far jersey has no step at its pockets.

**A shape needs a small picture for the editor** when it is picked by picture (hair, facial hair, helmets): the same script as the pictures, with `part-` names.

**When the rider or a bike looks different,** these pictures still show the one before. All were shot with the new rider by Dec 31, 2026:

- The riders on the Profile page: `scripts/riders` (`docs/profile.md`)
- The landing page's films and its three step pictures: `scripts/landing` (`docs/landing-page.md`)
- What a shared link shows: `scripts/share` (`docs/link-card.md`). These need new file names
- The covers `start` and `finish`: `scripts/covers` (`docs/app-look.md`). On the other covers the rider is not in sight
- The Fitness page: `scripts/fitness` (`docs/fitness.md`). Also when a jersey or a bike is added

## Checked

On the fake trainer, in Edge on Nate's laptop, on the graphics card:

- Free ride, course, workout and finish, day and night, with past rides and without
- A shared ride between two browsers on the stand-in server: each sees the other's rider and portrait
- Changing the look in the middle of a ride, and the numbers still move every second
- The editor at the sizes of a computer, a tablet, a phone upright and on its side, and in short windows; with the keyboard only; with reduced motion
- Shapes that will not load, a card that will not draw them, no 3D at all: the ride goes on
- The production build, in Aside with a real mouse: a demo ride, the editor, turning the rider

## Not checked

- The Kickr, a real phone, Safari and Firefox
- Two homes over the real server
- An Nvidia or AMD card, or a Mac

## To undo

Revert the pull request. The old rider is still in the code and comes back. What riders chose stays saved and is ignored; the jersey and the bike's color keep working.
