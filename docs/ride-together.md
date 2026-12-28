# Ride with a friend (Dec 27, 2026)

Asked for by Nate: link up with another rider and ride together, live. He chose **Stay together**: side by side, each at their own effort. Two riders for now. Real gaps, voice and drafting are out.

**State:** the link between two browsers and the shared pace are built. The screens are not: they wait on Nate's pick of a mockup.

## How it works

- **The link is the key.** The host opens a room with a random 130-bit code (`src/lib/together.ts`) and sends the link. No account and no email setup is needed on either side. The room is a Supabase Realtime broadcast channel, which is open to the publishable key by default. Nothing in it is stored.
- **Once a second each browser says** its rider's name, place, speed, power, cadence and FTP. The host also says the plan: a built-in course and workout. Never heart rate, weight or email.
- **Both move at the average of their two speeds** (`src/lib/sideBySide.ts`), with a nudge of at most 30% that closes a small gap. So speed and distance, on screen and in the saved ride, are the pair's. Power, heart rate, calories and workout targets stay each rider's own.
- **If one stops,** the other rides on at their own speed. More than 60 m behind, the rider who comes back is put beside the friend. The skipped road is not counted as distance or climbing.
- **Lost internet** is the same: after 5 seconds without a reading each rides alone, and they are put together again after.
- **Two riders only.** A third is told the ride is full. Everything received is checked, because anyone with the link can write to the room.
- **Trainer code did not change.** In Grade mode the hill is still read from the rider's own place on the course, and that place is now the pair's.

## Limits

- Supabase's free plan allows 200 connections and 100 messages a second across all riders.
- Only built-in courses and workouts. A friend does not have an imported GPX or a built workout.

## Trying it

`npm run dev:mock`: two tabs of one browser are two riders. `window.__cut = true` in a tab is lost internet.

Checked that way on the fake trainer, with one rider at 250 W and one at 150 W: a third rider turned away, start on the host's go, side by side to within 2 m, one rider stopping for 14 seconds, 14 seconds offline, and one leaving.

**Not checked:** the real Supabase service, two homes, or a Kickr.

## Still to do before it ships

- The screens, and the friend on the road.
- `#/privacy` must say what a shared ride sends.
- Coming back to the room after a reload.
