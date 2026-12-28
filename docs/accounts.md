# Accounts

Built Dec 6, 2026, at Nate's request: "let's get Rullo to a place where many people can use it and create an account". Planned in the accounts audit (Claude Doc "Rullo: accounts and saved data for many users"). The first real sign-in is pending the Supabase setup below.

## What a rider sees

- **Rullo needs an account** (Nate, Dec 28, 2026: "there shouldn't be a way into the app unless the user logs in"). A browser already signed in opens by itself. The rules are in `docs/navigation.md`. Where the notes below speak of riding signed out, that is how it was before.
- **The login page** (Dec 28, 2026; Nate asked for "a login page that shows username and password, or a create new account option, or reset password option", and picked the bold look): `#/login` (email and password), `#/signup` (name, email, password of 8 characters or more), `#/reset` (email). A new account and a reset both email a link and a code: the link works in the browser it is opened in, the code in any browser. After a reset the page asks for a new password before anything else. Signed in, it goes to Home. The email is the username. "Ride without an account" is always at the top: riding never needs an account. A name typed at sign-up replaces "Rider 1". The code is as long as Supabase's Email OTP length (Authentication, Sign In / Providers, Email; 6 is the setting, though the app takes 6 to 10 digits and adds boxes for a longer one). Pasting keeps only the digits, so spaces or dashes in a copied code do no harm. Styles: `src/styles/login.css`; rules: "The login page" in DESIGN.md.
- **Profile, Account** (`#/profile/account`). Signed out: **Sign in** and **Create account**, which open the login page. Signed in, it also has **Password**, to set or change it: the two accounts made before Dec 28, 2026 signed in by email link and have none (or use Forgot password).
- The emailed sign-in link and code (`sendLink`) still work in code; the page no longer offers them.
- Signed in: "Signed in as" the email, **Sync now**, **Sign out**, when it last synced and how many rides are in the account, and **Delete account** (asks twice).
- **Privacy** (`#/privacy`): what an account keeps, where, who can see it, and how to delete it.
- The rail on the Profile tab shows Account: Signed in / Not signed in. Signed in, the "rides are not in a backup" nudges on Home and Profile go away: every ride is in the account.
- Accounts not set up (no env vars): the section says so and points to backups. Nothing else changes.

## How it works

- **Supabase** for sign-in (email and password, with email OTP to confirm an address or reset a password), Postgres and Storage. Hosting stays on Vercel. The library loads only when accounts are set up, in its own chunk, after the page has drawn.
- **Local-first.** IndexedDB stays the source of truth. The sync (`src/lib/sync.ts`) runs at sign-in, when the app opens signed in, a few seconds after a ride ends or a ride or file is saved or deleted, and on Sync now. Never while a ride is being recorded.
- **Rides:** one gzipped JSON file per ride in the private `rides` bucket at `<user id>/<start ms>.json.gz` (the backup file's own ride shape, `packRide` / `readRide` in `backup.ts`), plus one small row in `rides`. A one-hour ride is roughly 60 KB. A ride's key across browsers is its start time, as for a restore. Rides never change once ended, so each side takes what it lacks.
- **Files:** courses, imported workouts and built workouts are rows in `items` with the record as `body`. A built workout edited on two browsers: the later edit wins.
- **Settings:** the profile and the settings a backup carries, plus the rider's name, in `settings`. If only one side changed since the last sync, that side wins; if both did, this browser wins. On a browser's first sync, the account fills in only what the browser has not set, like a restore.
- **Deletes travel.** Deleting a ride or file notes its key (`ww.sync.deleted`, per rider, kept signed out too). The next sync removes the account's copy and leaves a row marked deleted, so other browsers delete theirs instead of sending it back.
- **First sign-in claims local data:** every ride and file of the rider on this browser goes into the account ("23 rides from this browser are now in your account").
- **Not synced:** rides from the fake trainer (`?fake=1`), a ride's Strava upload mark, Strava tokens (kept with the account on the server since Dec 23, 2026, never synced to a browser: `docs/strava-account.md`), anything of another rider on the browser.
- Everything read from the account is checked like a backup file before it is written.

## How Zwift and ROUVY do it (checked Dec 23, 2026)

- **ROUVY:** email sign-in, including a sign-in link from the email; Facebook and Apple sign-in were dropped. Strava is linked once to the ROUVY account from the web (Riders Portal, Connected Apps), one Strava account per ROUVY account, and Auto Export sends each ride after the session. [Password reset and email change](https://support.rouvy.com/hc/en-us/articles/13802001682449), [ROUVY and Strava](https://support.rouvy.com/hc/en-us/articles/10604157830161)
- **Zwift:** one Zwift account; Strava is linked once at zwift.com/settings/connections (or the Companion app) and every saved activity uploads on its own. [Zwift and third-party platforms](https://support.zwift.com/en_us/linking-zwift-to-another-platform-SypU0LdVr)
- **For Rullo:** the email link and code match ROUVY's direction. Both keep the Strava link on the account, not the device, so it works on every computer. Rullo keeps Strava in the browser today; moving it to the account is the Strava thread's call and needs a server-only table (tokens never readable by the browser) and a Supabase secret key in Vercel.

## Decisions (made Dec 6, 2026; change any of them)

- **Email and password since Dec 28, 2026** (was: email link and code only). **Google later.** Google is a Supabase provider plus one button (`signInWithOAuth`); add it when sign-ups show people want it.
- **The rider picker stays.** It is the signed-out way to share a trainer. Each rider signs in on their own (the session, `ww.account`, is one of the rider's keys in `RIDER_KEYS`). One account is one rider: signing in to an account another rider on the browser uses switches to that rider, and a second person's new account gets a rider of its own (Dec 28, 2026).
- **Sign out keeps local data.** The browser keeps its rides; sign back in and nothing is lost.
- **Delete account** removes the ride files through the Storage API, then calls `delete_account()`, which deletes the auth user; every table row goes with it (on delete cascade). The browser's own data stays. No secret key is involved.
- **Backups stay.** Back up and restore still work, signed in or not.

## Security

- Only the publishable key is in the bundle. Row level security on `rides`, `items` and `settings`, and policies on the `rides` bucket, limit each person to rows and files under their own user id. `delete_account()` is `security definer` and only ever deletes the caller.
- The sign-in link's token is read from the address once and cleared from it and the history.
- Never add a secret or service-role key to the app, the repo or a `VITE_` variable. The Strava functions read one from `SUPABASE_SECRET_KEY` in Vercel (`docs/strava-account.md`).

## Setup (needs Nate's accounts)

1. **Supabase project.** Create one named Rullo (US West is closest to Vercel's default). The free plan allows two active projects per organization; as of Dec 23, 2026 ACC556 Class is paused, so there is room.
2. **Schema.** Run `supabase/migrations/20261206000000_accounts.sql` in the SQL editor (or `supabase db push`). It makes the tables, the policies, the grants, the `rides` bucket and `delete_account()`. Done for Rullo's project on Dec 23, 2026, by hand in the SQL editor together with the Strava migration, so neither file is in the project's migration history. Before any `supabase db push`, mark both as applied with `supabase migration repair --status applied 20261206000000 20261223000000`, or the push will try to run them again.
3. **Auth, URL configuration.** Site URL `https://rullo.vercel.app`. Redirect URLs: `https://rullo.vercel.app/**` and `http://localhost:5173/**`.
4. **Auth, email template, Magic link.** Subject "Your Rullo sign-in". Body:
   ```html
   <h2>Sign in to Rullo</h2>
   <p><a href="{{ .RedirectTo }}&token_hash={{ .TokenHash }}">Sign in</a></p>
   <p>Or type this code in Rullo: <strong>{{ .Token }}</strong></p>
   <p>The link and code work once and expire in an hour. If you did not ask to sign in, ignore this email.</p>
   ```
   **Confirm signup** takes the same body. **Reset password** (Dec 28, 2026) takes the same link and code, with its own words; all three are in `supabase/email-templates.md`. Reset links come back to `/?account=reset`, so the redirect allow-list must cover the whole site (`https://rullo.vercel.app/**`). The app asks for `RedirectTo` to be `https://<site>/?account=signin`, so the link lands with `token_hash`, which works in any browser. Supabase's default template also works (the app reads the `#access_token` it returns), but has no code.
5. **Mail sender.** (Rullo's project, Dec 23, 2026: free projects made after June 3, 2026 cannot edit the email templates until custom SMTP is set, so the first sign-ins use Supabase's default email: a link and no code. The app reads that link too, and the "confirm your signup" email a new address may get, since both return as `?account=signin#access_token=...`. Open the link in the browser you ride in. Until SMTP is set, only the address of the Supabase login that owns the project receives sign-in emails.)

   **Sender.** Supabase's built-in mailer sends only to the email addresses of the organization's team members (anyone else gets `email_address_not_authorized`) and only a few an hour. So until this step is done, only Nate can sign in. Before anyone else tries, add custom SMTP (Resend, Postmark or similar) under Auth, SMTP settings.
6. **Vercel.** Add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (Project settings, API keys, the `sb_publishable_...` key) to Production and Preview, then redeploy. Both are public by design.
7. **Privacy contact.** `PRIVACY_CONTACT` in `src/config.ts`: rullo.trainer@gmail.com since Dec 28, 2026 (Nate). Change it when Rullo has its own domain.
8. **Strava riders.** A new Strava app allows only its owner. Since Strava's June 2026 developer program update, the owner can raise it to 10 riders at strava.com/settings/api with no review; past 10 needs Strava's review. Other riders can sign in and sync without Strava either way. [Strava's update](https://communityhub.strava.com/insider-journal-9/an-update-to-our-developer-program-13428)
9. **Strava on the account.** Run the second migration and add `SUPABASE_SECRET_KEY` in Vercel: `docs/strava-account.md`, Setup.

## Trying it without a project

`npm run dev:mock` runs the app against `scripts/supabase-mock.js`, an in-memory stand-in kept in `localStorage['__mock_server']`. Any email works and the code is 123456. Since Dec 28, 2026 it also keeps passwords: a new account is unconfirmed until its code is typed, and Forgot password's code (also 123456) opens the new password screen. On Dec 6, 2026 a two-browser test passed against it: restore 2 rides and set FTP on browser A, sign in (both rides and the FTP went up), delete a ride (the account's copy went), sign in on browser B (1 ride and the FTP came down), change FTP on B and Sync now on A (A took it), import a workout on A and remove it on B (A's copy went), delete the account on B (account empty, B's rides still in the browser).

## Not built yet

- Google or Apple sign-in.
- Changing the account's email.
- A sync conflict view. The rules above decide; nothing asks.
- Pulling while a ride is recorded. A ride on another browser shows after this one ends.
- Usage limits per account. At about 60 KB a ride, Supabase's free 1 GB of Storage holds roughly 16,000 ride-hours.
