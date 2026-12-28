# The phone remote (Dec 28, 2026)

Asked for by Nate: the computer is out of reach on the bike, so let the phone change the resistance and the watts. He picked **"The whole phone is the control"** over a page of buttons.

**State:** built. Tested with two browser windows on the fake trainer. A test with a real phone, the real Supabase service and the Kickr is pending.

## Using it

1. On the computer's Ride tab, press the phone button (top right in the world, at the foot of the Numbers screen).
2. Point the phone's camera at the code. A web page opens: nothing to install, no sign-in.
3. Tap the top half for harder, the bottom half for easier (5 W or 5%), or slide up and down for a big or a fine change (1 W per 4 px, 1% per 8 px).
4. The buttons at the foot: the trainer mode (each press is the next mode), Skip in a workout, Start before the ride, End (two presses).

The code stays the same on that computer, so next time the phone only has to open the same page. New code cuts off every phone that had the old one.

## How it works

- `remote.html` is a page of its own (`src/remote.tsx`, `RemotePage.tsx`, `remote.css`), so a phone never loads the ride app, its database or the 3D world.
- The two meet in a Supabase Realtime broadcast channel, `remote:<code>` (`src/lib/remote.ts`). The code is 130 random bits, kept in `ww.remote` on the computer. It is per computer, not per rider, so it is not in `RIDER_KEYS`. In the link it is after the `#`, so it never reaches a web server or a log. Nothing sent is stored. It is its own channel, not the shared ride's.
- **The computer is in charge** (`src/lib/remoteRide.ts`). A press goes through the same functions as the buttons on its screen, with the same limits. No trainer code changed. Start and End are the page's own, so the finish screen, the Strava upload and waiting for a friend at the start line all work as before.
- The computer listens from Connect on if it has ever shown a code, or from when the panel is opened. It sends nothing until a phone says hello: then a reading a second, and at once when the load changes.
- The phone is told: ride phase, power, cadence, FTP (for the zone colors), mode, load, target and interval. Never heart rate, weight, name, email or place.

## What cannot go wrong

- **Lost internet:** the ride and the computer's controls carry on. After 3.5 seconds of silence the phone goes gray, says so and stops taking presses. Nothing is kept to send later.
- **A late press** is dropped: each one names the reading it was made on, and one older than 4 seconds is refused.
- **Twice the same press** counts once. Skip names its interval, so two quick presses skip one.
- **The mode changed under the thumb:** a step says what it is a step of. 5 W never becomes 5% of something else.
- **Bad messages** are ignored, and one message can move the load by 25 at most.

## Limits

- Needs internet on both, and a build with the `VITE_SUPABASE_*` variables. Without them there is no phone button.
- An iPhone cannot buzz from a web page. Android does.
- The screen is kept on where the browser allows it (Safari 16.4 and up).

## Apple Watch

Not built. A watch has no real browser: links from Messages open in a small viewer with no address bar, and complicated pages may not load. A full remote needs an Apple app of its own, and Rullo stays a web app for now. Untested idea: "Harder" and "Easier" shortcuts in Apple's Shortcuts app, which runs on the watch and can post to Supabase's broadcast address over plain HTTP. It would have to be told apart from a phone, because a shortcut has no reading to name.

## Trying it

`npm run dev:mock`, open `/?fake=1#/ride`, open the panel, and open `/remote.html#<code>` in a second window of the same browser (the code is `ww.remote` in localStorage). `window.__cut = true` in a window is lost internet.

## Pictures

![The phone, in four states](images/phone-remote.jpg)

![The computer, just after the phone changed the resistance](images/phone-remote-computer.jpg)
