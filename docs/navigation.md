# Navigation and the way in

Dec 28, 2026. Nate asked for a sitemap, a login before anything else, a Back that goes to the previous screen, and nothing that leads somewhere confusing.

## The rules

1. **No way into the app without signing in.** Every address outside the open list sends a signed-out rider to `#/login`, and opens after they sign in. The gate is one place: `App.tsx` (`OPEN_ROUTES`, `open`, `shut`).
2. **A known browser signs in by itself.** The saved session (`ww.account`) opens the app at once, also offline or with Supabase down (`storedUser` in `src/lib/session.ts`). Only an explicit sign-out, or Supabase saying the session is over, signs anyone out.
3. **A ride is never interrupted.** Signing out, or losing the session, during a ride leaves the ride on screen until it is ended and saved.
4. **Nothing saved is lost.** Rides made before accounts stay in the browser. The login page says they are there, and the first sign-in puts them in the account.
5. **Back is the screen before.** Page links that say where they go ("← Home") name the real previous screen. Opened from a link with nothing before it, Back goes to the page's parent.
6. **Side trips fold up.** The login pages and the ride setup are not left in the history once finished, so Back never lands in them.
7. **Back keeps your place** on a long page.
8. Accounts not set up (no `VITE_SUPABASE_*`): there is no login to ask for, so the app opens as before. This is how development and `?fake=1` run.

Change screens with `src/hooks/useRoute.ts` and `src/lib/nav.ts`, or a plain `#/...` link. Do not write to `location.hash` or `history` anywhere else.

## Every page

| Page | Address | Signed out? | Back goes to |
|---|---|---|---|
| Landing | `#/welcome`, and `/` for a new visitor | Open | the browser's own |
| Sign in, Create account, Reset password | `#/login`, `#/signup`, `#/reset` | Open | the page before |
| Privacy | `#/privacy` | Open | the page before, else Home or the landing page |
| Friend's invite | `/with/#<code>`, which goes on to `#/with/<code>` | Shows the invite; joining needs an account | Home or the landing page |
| A road a friend sent | `/road/#<code>`, which goes on to `#/road/<code>` | Open: shows the road; riding or changing it needs an account, and the road opens again after | the page before, else Home |
| Demo ride | `/?demo=1#/ride` | Open: the ride and its summary only | Leave: the landing page |
| Phone remote | `remote.html#<code>` | Open: controls one ride by its code | none |
| Home | `#/` | Login | the page before |
| Ride | `#/ride` | Login | the page before, never a setup step |
| Workouts | `#/workout` | Login | the page before |
| A workout | `#/workout/<id>` | Login | the page before, else Workouts |
| Workout builder | `#/workout/build` | Login | the page before, else Workouts |
| Plan a road | `#/plan` | Login | the page before (Leave, and Use this road, go back to the ride setup or the workout it was opened from), else Home |
| Training plan | `#/training` | Login | the page before |
| Setting up the plan | `#/training/setup`, and `#/training` with no plan yet | Login | the training plan, else the page before |
| Ride setup | `#/start/<step>` | Login | the step before, then the page it began on |
| Ride summary | `#/rides/<id>` | Login | the page before (Home or Profile), else Home |
| Posting a ride to Strava | `#/rides/<id>/post` | Login | the ride's summary |
| Profile | `#/profile` | Login | the page before |
| Fitness | `#/fitness` | Login | the page before, else Profile |
| Edit profile | `#/profile/edit` | Login | the page before, else Profile |
| Settings | `#/profile/numbers`, `account`, `riders`, `files`, `data` | Login | "← Profile" |

## Several riders on one computer

One account is one rider. Signing in to the account of another rider on this browser switches to that rider. Signing in with a new person's account when this rider already has one makes a new rider, so nobody receives someone else's rides. "Switch to Nate" on the login page goes back to a rider who is still signed in.

## Limits

- The gate is in the browser. It keeps people out of the app's pages; what protects an account's data is row level security in Supabase, which did not change.
- A browser that used Rullo without an account still holds those rides. They cannot be opened or downloaded until someone signs in.
- An old session that Supabase later refuses, while online, returns to the login page (not during a ride).

## Undo

Revert the pull request. Nothing saved changed shape.
