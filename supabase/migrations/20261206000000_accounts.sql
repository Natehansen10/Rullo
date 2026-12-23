-- Rullo accounts: sign-in, saved rides and files per person. See docs/accounts.md.
--
-- Every table is the signed-in person's own: row level security lets a person
-- read and write only rows with their own user id. A ride's samples are not
-- rows here: each ride is one gzipped JSON file in the private `rides` bucket,
-- at `<user id>/<ride start ms>.json.gz`, never one row per second.
--
-- Deleting the account (auth.users row) deletes every row below with it.
-- Storage files are removed by the app first, through the Storage API, since
-- Supabase does not let SQL delete them and will not delete a user who still
-- owns files.

-- One row per finished ride. `started_at` is the ride's start in ms since the
-- epoch, the key the app already uses to tell rides apart. `deleted` keeps a
-- deleted ride's start, so another device deletes its copy instead of sending
-- it back.
create table public.rides (
  user_id uuid not null references auth.users (id) on delete cascade,
  started_at bigint not null,
  ended_at bigint not null,
  samples integer not null default 0,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, started_at)
);

-- The person's own courses (GPX), imported workouts (ZWO) and built workouts.
-- `body` is the record as the app saves it, checked again by the app on read.
create table public.items (
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('course', 'workout', 'custom')),
  id text not null check (char_length(id) between 1 and 200),
  body jsonb,
  -- The record's own edit time in ms (built workouts change; files do not).
  edited_at bigint not null default 0,
  deleted boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);

-- The rider's name, profile and settings: one row per person.
create table public.settings (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text check (char_length(name) <= 30),
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.rides enable row level security;
alter table public.items enable row level security;
alter table public.settings enable row level security;

create policy "Own rides" on public.rides for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own items" on public.items for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "Own settings" on public.settings for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- A body is a GPX, a ZWO or a step list: cap it so one row can't be huge (about 4 MB).
alter table public.items add constraint items_body_size check (body is null or pg_column_size(body) < 4 * 1024 * 1024);
alter table public.settings add constraint settings_size check (pg_column_size(settings) < 64 * 1024);

-- Ride files. Private: every read needs the person's own sign-in.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('rides', 'rides', false, 50 * 1024 * 1024, array['application/gzip'])
on conflict (id) do nothing;

create policy "Own ride files: read" on storage.objects for select to authenticated
  using (bucket_id = 'rides' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "Own ride files: add" on storage.objects for insert to authenticated
  with check (bucket_id = 'rides' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "Own ride files: replace" on storage.objects for update to authenticated
  using (bucket_id = 'rides' and (storage.foldername(name))[1] = (select auth.uid()::text));
create policy "Own ride files: delete" on storage.objects for delete to authenticated
  using (bucket_id = 'rides' and (storage.foldername(name))[1] = (select auth.uid()::text));

-- Delete my account. The app removes the person's ride files first. Removing
-- the auth user removes every row above (on delete cascade). Runs as its owner
-- so it can reach auth.users, and only ever for the caller's own id.
create or replace function public.delete_account()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null then
    raise exception 'Not signed in';
  end if;
  delete from auth.users where id = auth.uid();
end;
$$;

revoke all on function public.delete_account() from public, anon;
grant execute on function public.delete_account() to authenticated;

-- Data API access. New Supabase projects no longer give signed-in people read
-- or write on new tables, so without this every sync fails with "permission
-- denied". Row level security above still limits each person to their own rows.
revoke all on public.rides, public.items, public.settings from public, anon, authenticated;
grant select, insert, update, delete on public.rides, public.items, public.settings to authenticated;
