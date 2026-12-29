# The ride's picture

Dec 28, 2026. Nate asked for a picture of a finished ride to add to Strava or text to a friend. He picked "The ride as a model" over a poster with the route in the sky.

## How it works

- **Save as a picture** on the finish screen and on any past ride opens `RidePictureCard`. It draws both shapes at once: Tall (2160 x 3840) for texts and stories, Post (2160 x 2700) for a feed.
- On a phone the button opens the share sheet. On a computer it saves a JPEG, and Copy puts a PNG on the clipboard.
- `src/world/keepsake.ts` draws the model once from the ride's saved samples: a round of land along the road, the watts on it. `src/lib/ridePicture.ts` puts the name and numbers around it.
- Nothing is sent anywhere. Strava's upload has no way to add a picture (developers.strava.com/docs/uploads), so the rider adds it by hand.

## Decisions

- **Always by day,** whatever the hour of the ride.
- **A ride with no course** stands on the flat loop the riding world uses, and says Flat road.
- **More than one lap:** each stands a little outside the one before.
- **A long road** shows only the stretch that was ridden, with some around it if that is under 1.5 miles.
- **Colors** follow the effort: a workout interval is one block, and a zone passed through in under 18 seconds gets no color of its own.
- **The side it is seen from** is chosen for each ride: the hard parts face the camera.
- **The fourth number** is feet up, or kJ on a flat ride.
- **The older poster** is kept for when the model cannot be drawn: no 3D in the browser, or the ride's course was removed.

## Checked

Headless Chromium with made-up rides: a loop, part of Montana from the start and from mile 40, flat, no workout, 4 minutes, four laps, a removed course.

## Not checked

A real phone's share sheet, Safari, Firefox, and a ride from the Kickr.

## Undo

Revert the pull request. Saved rides are not touched.
