-- A rider's Strava connection, kept with their Rullo account. See docs/strava-account.md.
--
-- Only Rullo's own server functions (/api/strava, with the project's secret
-- key) read or write this table. Row level security is on with no policy, and
-- the browser roles have no grant, so a signed-in person cannot read even
-- their own row: the tokens in it never reach a browser.
--
-- Deleting the account deletes the row. The app asks Strava to remove Rullo's
-- access first.
create table public.strava_connections (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- The athlete's name as Strava gave it at sign-in, to show who is connected.
  athlete text not null default '' check (char_length(athlete) <= 80),
  access_token text not null,
  refresh_token text not null,
  -- When the access token stops working, in seconds since the epoch.
  expires_at bigint not null,
  updated_at timestamptz not null default now()
);

alter table public.strava_connections enable row level security;
revoke all on public.strava_connections from public, anon, authenticated;
grant select, insert, update, delete on public.strava_connections to service_role;
