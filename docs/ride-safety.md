# A ride is never lost

Jan 2, 2027. Nate asked to fix what would make Rullo feel unreliable. This is how a ride survives trouble. No trainer code changed.

| What goes wrong | What happens |
|---|---|
| The browser refuses to save (full disk, lost storage) | The seconds stay in the page and are tried again every second. After 10 seconds the rider is told to keep the tab open. If saving comes back, the ride is whole and the notice goes. |
| Saving never comes back | End Ride downloads a FIT file with the whole ride, saved part and unsaved part together. There is no summary and no Strava upload, because both read the saved ride. |
| The browser saves nothing at all (site data blocked) | The same: told at Start, full FIT file at End Ride. |
| Rullo is opened in a second tab during a ride | The second tab leaves the ride alone. Before, it offered to end it, and one click ended the ride under the rider and sent half of it to their account. |
| The tab crashes, reloads or closes | As before: "Unfinished ride found", Resume or End. |

How: `save`, `flush` and `toSave` in `src/lib/ride.ts`. Each tab holds a browser lock named after the ride's start time (`holdRide` in `src/lib/recorder.ts`); `findUnfinished` skips a ride whose lock is held. The browser drops the lock when the tab goes.
