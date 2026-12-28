-- Whose Strava account a connection is for, so that when a rider removes Rullo
-- on Strava's site, Strava's notice (api/strava/webhook.js) finds the row to
-- delete. Null on rows saved before this, and filled at the next connect.
-- Same access as the rest of the table: the server only.
alter table public.strava_connections add column if not exists athlete_id bigint;
create index if not exists strava_connections_athlete_id_idx on public.strava_connections (athlete_id);
