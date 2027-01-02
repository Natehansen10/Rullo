# Posting a ride to Strava

Jan 1, 2027. Nate asked for a clearer end to a ride: see that Strava is connected, look the post over, then press Post to Strava, or connect first. He picked "The ride stands up" from two mockups.

![The post, looked over](screenshots/strava-post.png)

![While it posts](screenshots/strava-post-posting.png)

## How it works

- **The ride's summary** has Post to Strava as its one primary, with "Strava connected, <name>" under it. Once posted, Save as a picture is the primary again and the line reads "On Strava" with View on Strava. Past rides have it too, if they were made on a real trainer.
- **The post** (`PostRide.tsx`) is a full-screen dialog over the summary at `#/rides/<id>/post`, so Back closes it: the ride as the 3D model of its picture, who it goes to, a name that can be changed, a note, four numbers and one button.
- **While it posts** the watts lie down on the road and stand up again in the order they were ridden. Strava gives no progress, so they wait at 90% until Strava has the ride.
- **Not connected:** the same preview with Strava's own Connect button. After the sign-in the rider is back on the post, with what they typed.
- **It failed for a reason that can pass** (offline, Strava down): the ride, its name and its note are kept as waiting (`StravaMark.asked`) and go on their own when Rullo can send them.
- **Post every ride by itself** is a switch here and on the Profile tab (`ww.stravaAuto`). **Off is now the default**, for everyone who never touched it. On works as it did since Dec 23, 2026: a ride of 2 minutes or more goes when it ends, under its own name.

## Decisions

- Posting waits for the press because a preview only helps before the ride has gone. Nate had not answered that question when this was built; the coordinator of the project made the call.
- The name is changed for Strava only. The ride keeps its own in Rullo.
- The note goes to our server in a header, percent-encoded, because addresses end up in Vercel's logs. It becomes the activity's description, up to 500 characters.
- Nothing can be posted while a ride is recorded.
- No picture goes along and no privacy can be set: Strava's upload takes neither. The last screen offers the ride's picture to add by hand.
- The model is drawn live by `liveKeepsake` in `src/world/keepsake.ts`. It draws only while it moves. With reduced motion it stands still. Where it cannot be drawn, the ride's power skyline stands in for it.

## Checked

Headless Chromium at 1440 x 900, 1280 x 720 and 390 x 844, with a stand-in for Strava: post, connect and come back, cancel, Strava down then back after a reload, posted by itself, a removed course, reduced motion, offline, Back and Escape. The server function with a stubbed Strava: name, note, no note, a broken note. `?fake=1` still updates every second and never offers Strava.

## Not checked

The real Strava, a real ride on the Kickr, a real phone, Safari, and how smoothly the model moves on a real graphics card.

## Undo

Revert the pull request. Saved rides are not touched. A ride still waiting goes only if automatic posting is on.
