# A ride is never lost

Jan 2, 2027. Nate asked to fix what would make Rullo feel unreliable. This is how a ride survives trouble. No trainer code changed.

| What goes wrong | What happens |
|---|---|
| The browser refuses to save (full disk, lost storage) | The seconds stay in the page and are tried again every second. After 10 seconds the rider is told to keep the tab open. If saving comes back, the ride is whole and the notice goes. |
| Saving never comes back | End Ride downloads a FIT file with the whole ride, saved part and unsaved part together. There is no summary and no Strava upload, because both read the saved ride. |
| The browser saves nothing at all (site data blocked) | The same: told at Start, full FIT file at End Ride. |
| Rullo is opened in a second tab during a ride | The second tab leaves the ride alone. Before, it offered to end it, and one click ended the ride under the rider and sent half of it to their account. |
| The tab crashes, reloads or closes | As before: "Unfinished ride found", Resume or End. |
| The page is reloaded with no internet | Rullo opens from the copy the browser keeps, and the ride goes on (`docs/offline.md`). |
| The tab is closed or reloaded by mistake | The browser asks first, during a ride only (never in the demo). |
| A page does not load mid-ride (no internet, or a new version went live) | Only that page is lost, with a button back to the ride. Before, the whole app was replaced by "Rullo did not load", with Reload as the only way on. |
| A screen breaks mid-ride | "Show my ride" opens the Numbers screen. The ride kept recording. |

How: `save`, `flush` and `toSave` in `src/lib/ride.ts`. Each tab holds a browser lock named after the ride's start time (`holdRide` in `src/lib/recorder.ts`); `findUnfinished` skips a ride whose lock is held. The browser drops the lock when the tab goes. The last three rows are `src/components/Guards.tsx` and the `beforeunload` listener in `App.tsx`. A page that is its own download must sit inside a `PageGuard`.

## Getting the trainer back (Jan 2, 2027)

Nate picked "Fix both before my ride" for two changes to the trainer connection. The commands that set ERG, hills and resistance did not change.

- **A fresh try after every connect.** A trainer that has just come back can refuse to open its control point. Once was enough to show "No ERG on this trainer" until the page was reloaded. Now it is tried twice (`openControlPoint` in `src/lib/ble.ts`), and "no ERG" or "no hills" is forgotten at each connect (`onStatus` in `ride.ts`).
- **It keeps looking while a ride is on.** After 30 tries 2 seconds apart, it goes on every 5 seconds until the trainer is back or the ride ends, and the Ride tab says so. Before Start it still gives up after 30.
- **Ending the ride cancels a try under way,** so a Kickr that wakes later is not taken by a page with no ride on.

Checked against a stand-in Kickr, old code and new: one refusal after a dropout (old: no ERG; new: back at the same watts), power off past 30 tries and back on (old: Trainer lost; new: the ride goes on by itself), End Ride while it is gone.

**On the Kickr:** in ERG, unplug it for 20 seconds, then for 3 minutes. Both times the ride should go on by itself, with ERG, once the pedals turn. Then unplug it, end the ride, plug it in and check that another app can connect.
