# Strava on the account, and sharing rides with other apps

Built Dec 23, 2026. Nate asked for the Strava connection and its data to be used by several apps, then chose to share Rullo's own rides rather than the Strava connection. Research: Claude Doc "Rullo: Strava across several apps".

> Changed Jan 1, 2027: a ride goes when the rider presses Post to Strava, and posting by itself is off until they turn it on. See `docs/strava-post.md`; where the two differ, that one is current.

## Why the Strava connection is not shared

Strava's [API Agreement](https://www.strava.com/legal/api) and [API Policy](https://www.strava.com/legal/api_policy) (both effective June 1, 2026) allow one token per application, bar a proxy or aggregator in front of their API, and cap cached Strava data at 7 days. So:

- Rullo's Strava tokens are used by Rullo only. Never hand them to another app, and never put `STRAVA_CLIENT_ID` in one.
- Rides recorded in Rullo came from the trainer, not from Strava. By our reading they are Rullo's own data, and other apps may use them.
- An app that needs activities Rullo did not record needs its own Strava application and the rider's own approval.

## What was built

- **The connection belongs to the account.** Signed in, a rider connects once and any browser they sign in on can upload. It is one row in `strava_connections`.
- **Rides upload when they end.** On by default for a connected rider, with a switch on the Profile tab (`ww.stravaAuto`, per rider, synced and in backups). A ride under 2 minutes (`AUTO_UPLOAD_MIN_S`) waits for a click.
- **Signed out, Strava works as before:** the tokens stay in that browser. Automatic upload applies there too.
- **A connection made before signing in moves into the account** the first time Strava is needed. If the account already has one, that one wins and the browser's copy is dropped.
- **Delete account** removes Rullo's access at Strava first. If Strava can't be reached the delete goes ahead and the rider is told to remove Rullo at Strava.

## When an upload does not get through (Dec 24, 2026)

Nate asked for the upload to work without manual steps. A ride that ends is marked as waiting in the browser before anything is sent, and the mark goes only when Strava has the ride or has refused the file itself.

- **Closed the tab, offline, Strava or Supabase down, a rate limit:** the ride goes on its own the next time Rullo is open and online. While the page stays open it tries again every 5 minutes, when the browser is back online, and after the next ride. Never while a ride is recorded (`sendWaiting` in `App.tsx`).
- **Closed while Strava was processing:** the upload's id is saved as soon as Strava gives it, so Rullo asks how that upload went and does not send the ride twice.
- **Not connected:** a ride does not wait, so connecting later never sends old rides unasked. The one ride that has just ended goes as soon as the rider connects from it.
- **A ride ended after a crash or reload** (End and download) uploads too.
- **Upload box unticked on Strava's page:** the next Connect shows Strava's page in full (`approval_prompt=force`).
- **Wrong or replaced Strava keys in Vercel:** the app says so (`bad_keys`), and saved connections are kept. Before, a refresh with a wrong secret deleted them.
- The waiting mark is per browser. It is not synced or backed up.

Strava's docs do not list its error replies for bad keys or a full rider limit; those two readings are not confirmed against the real API. Its base URL also moves to `api-v3.strava.com`, available from Jan 4, 2027, with no end date given for the old one (changelog, read Dec 24, 2026).

## When a rider removes Rullo on Strava's site (Dec 28, 2026)

Nate asked to get ready for Strava's review (more than 10 riders). Strava's policy says to delete a rider's data when they remove the app, within 30 days.

- Strava calls `/api/strava/webhook`. A notice can come from anyone, so it is only a hint: Rullo asks Strava to renew that athlete's connection and deletes the row when Strava refuses. One that still works is kept. If Strava or the database can't answer, the reply is a 503 and Strava tries again (three tries in all).
- The row is found by `athlete_id` (`supabase/migrations/20261228000000_strava_athlete.sql`). **Run that migration before deploying this code:** saving a connection writes the column. A row made before it has no number until the rider connects again; such a row is still deleted at the next upload.
- **Nothing to set up.** The subscription is checked, and made if missing, each time a rider connects (`server/webhook.js`), on the live site only. Strava allows one per application, so one left by an earlier use of the same application is replaced. It needs Vercel's system variables `VERCEL_ENV` and `VERCEL_PROJECT_PRODUCTION_URL` (on by default).
- A connection kept in a browser (signed out) is not on a server; the browser finds out at the next upload.
- Strava's docs do not say if an app with only `activity:write` gets these notices, or what a refused renewal looks like. The first real removal is the test.
- The migration was run by hand on Dec 28, 2026, with Nate's approval: mark it as applied before any `supabase db push`.
- The privacy page says what goes to Strava, Strava's own use of usage data, how to stop, how to ask for a copy or deletion, and where to get help. It was written from the policy, not checked by a lawyer.

## How it works

- `server/connections.js` is the only server code that uses the database. It asks Supabase who the caller is on every request and never takes a user id from the request.
- The table has row level security, no policy and no grant for browser roles. A signed-in person cannot read even their own row.
- `/api/strava/account`: GET (connected, and as whom), POST (finish a sign-in, or move a browser's connection in), DELETE (disconnect). `/api/strava/upload` accepts either the account (`x-rullo-account`) or the browser's own Strava token.
- Tokens are refreshed on the server. Strava may end the old refresh token at each refresh, so a save only replaces the row it started from, and two browsers uploading at once both work.
- Nothing is asked of the server at page load unless a ride is waiting for Strava. Otherwise only when Strava is next needed: the Profile tab's Strava section, or an ended ride.

## Setup

On top of `docs/accounts.md`:

1. Run `supabase/migrations/20261223000000_strava.sql`. Done by hand on Dec 23, 2026: mark it as applied before any `supabase db push`.
2. In Vercel, add `SUPABASE_SECRET_KEY` (Supabase, Project settings, API keys, the `sb_secret_...` key), marked Sensitive. **Never with a `VITE_` prefix:** that would put it in the page.
3. Redeploy.

Without that key the functions report no account storage, and Strava stays in the browser even for a signed-in rider.

## Reading Rullo rides from another app

The other app uses the same Supabase project and the same sign-in. Row level security gives it only the signed-in rider's rides.

1. Use Rullo's `VITE_SUPABASE_URL` and publishable key (both public).
2. Add the app's address to Supabase, Auth, URL configuration, Redirect URLs.
3. Sign the rider in with the email they use for Rullo, then read:

```js
import { createClient } from '@supabase/supabase-js'
const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)

/** The signed-in rider's rides, newest first. Times are ms since the epoch. */
export async function listRides() {
  const { data, error } = await supabase
    .from('rides').select('started_at, ended_at, samples')
    .eq('deleted', false).order('started_at', { ascending: false }).limit(100)
  if (error) throw error
  return data
}

/** One ride with its samples. */
export async function readRide(startedAt) {
  const { data: { session } } = await supabase.auth.getSession()
  const { data, error } = await supabase.storage.from('rides').download(`${session.user.id}/${startedAt}.json.gz`)
  if (error) throw error
  const text = await new Response(data.stream().pipeThrough(new DecompressionStream('gzip'))).text()
  return JSON.parse(text)
}
```

A ride file is `BackupRide` in `src/lib/backup.ts`: `name`, `startedAt`, `endedAt`, `ftpW`, and `samples` as columns (`t0` plus `t` in ms, `powerW`, `cadenceRpm`, `speedMps`, `distanceM`, and `heartRateBpm` where a sensor was on). Units are SI.

- **Only read.** The rider's sign-in can also write and delete, so a mistake in the other app can delete rides from their account.
- **Say so on the privacy page** before a second app goes live: it promises what Rullo does with a rider's data.
- Deleting the account in one app deletes it for all of them.

## Checks (Dec 23, 2026)

- **Server functions, 21 checks** against stand-ins for Strava and Supabase: another person's connection is unreachable, a missing or wrong sign-in is refused, no token or secret in any reply except a connection handed back unsaved, two uploads refreshing at once, a token refused early, Strava down, the database down, access removed at Strava.
- **Both migrations on a real Postgres** with Supabase's roles stubbed: the browser roles are refused read, update and delete on the table, and `delete_account()` removes the row.
- **In a browser** with a stand-in trainer: connect, automatic upload, a short ride waiting, the switch off, a second browser already connected, disconnect seen by the first, a connection moving in, delete account, sign out. `?fake=1` still updates every second.
- **Dec 24, 2026, sending on its own:** 10 browser steps with the same stand-ins (declined box, Strava down, tab closed while processing, network gone and back, duplicate, nothing waiting) and the token refusals on the server.
- **Not tested:** a real Supabase project, the real Strava API, a real ride, or the ride-reading code above.

## Cut for now

- Uploading an older ride from Home. Only the ride that just ended has the button; waiting rides go on their own.
- Showing on a second browser that a ride is already on Strava. Strava catches the duplicate.
