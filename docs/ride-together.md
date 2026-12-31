# Ride with a friend (Dec 27, 2026)

Asked for by Nate: link up with another rider and ride together, live. He chose **Stay together**: side by side, each at their own effort. Two riders for now. Real gaps, voice and drafting are out.

**State:** built, ride test pending. Nate picked "Meet at the start line" from two mockups (Dec 28, 2026).

## What the riders see

1. **Ride with a friend**, on a workout's page (or Free ride), opens a panel with the link to send. A rider still called "Rider 1" is asked for a name first, and keeps it.
2. The friend's link (`/with/#<code>`, which goes on to `#/with/<code>`; it has its own preview card, `docs/link-card.md`) opens **Ride with Nate**: the workout, the road, their name, Join. On a browser that cannot reach a trainer it says to open the link on the computer by the trainer.
3. **The start line.** Both riders stand under an arch, seen from the front. Each connects a trainer there. The host presses Start, and 3, 2, 1 starts both rides. A guest cannot start; they can always leave.
4. **The ride.** The friend is the second solid rider, on the right and looking the way they made their rider, half a bike ahead (more on a climb, where the camera is at the side). Their power, zone and cadence take the place of the past rides, which are off in a shared ride.
5. **Ride on alone**, in View settings, leaves the room. Ending the ride does too.

The Numbers screen has one row for all of this, and the top bar's Start starts both.

## How it works

- **The link is the key.** The host opens a room with a random 130-bit code (`src/lib/together.ts`) and sends the link. Since Dec 28, 2026 both riders need a free account; the invite says so, and opens again after signing up (`docs/navigation.md`). The room itself knows nothing of accounts. The room is a Supabase Realtime broadcast channel, which is open to the publishable key by default. Nothing in it is stored.
- **Once a second each browser says** its rider's name, place, speed, power, cadence and FTP, and how their rider and bike look (words from the lists in `riderLook.ts`, only those that are not the plain choice). A photo, or a portrait of their rider, is its own message (under 24 KB), sent only when the friend's browser asks. The host also says the plan: a built-in course and workout. Never heart rate, weight or email.
- **Both move at the average of their two speeds** (`src/lib/sideBySide.ts`), with a nudge of at most 30% that closes a small gap. So speed and distance, on screen and in the saved ride, are the pair's. Power, heart rate, calories and workout targets stay each rider's own.
- **If one stops,** the other rides on at their own speed. More than 60 m behind, the rider who comes back is put beside the friend. The skipped road is not counted as distance or climbing.
- **Lost internet** is the same: after 5 seconds without a reading each rides alone, and they are put together again after.
- **Two riders only.** A third is told the ride is full. Everything received is checked, because anyone with the link can write to the room.
- **A reload comes back** to the same room: the code is in this tab's `sessionStorage`, and the unfinished ride is resumed as any other.
- **Trainer code did not change.** In Grade mode the hill is still read from the rider's own place on the course, and that place is now the pair's.

## Limits

- Supabase's free plan allows 200 connections and 100 messages a second across all riders.
- Only built-in courses and workouts. A friend does not have an imported GPX or a built workout.

## Trying it

`npm run dev:mock`: two tabs of one browser are two riders. `window.__cut = true` in a tab is lost internet.

Checked that way on the fake trainer, with one rider at 250 W and one at 150 W: a third rider turned away, start on the host's go, side by side to within 2 m, one rider stopping for 14 seconds, 14 seconds offline, one leaving, and a reload mid ride.

**Not checked:** the real Supabase service, two homes, or a Kickr.

## Code

`src/lib/together.ts` is the room, `togetherRide.ts` joins it to the ride, `sideBySide.ts` is the shared pace, `src/components/Together.tsx` is every screen, and `src/world/friend.ts` is the friend on the road.
