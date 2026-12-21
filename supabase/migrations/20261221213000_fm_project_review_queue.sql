create table public.fm_submissions (
spotify_id text primary key check (spotify_id ~ '^[a-zA-Z0-9]{22}$'),
owner_id uuid not null default auth.uid() references auth.users on delete cascade,
role_name text not null check(role_name in ('Fan','Artist')),
title text not null check(length(trim(title)) between 1 and 180),
release_year integer not null check(release_year between 1900 and 2100),
created_at timestamptz not null default now(),
fee_rand integer generated always as (
(case when release_year=2026 then 0 when release_year<2026 then 300 else 500 end)
* (case when created_at < timestamptz '2027-01-01 00:00:00+02' then 4 else 10 end)/10) stored,
status text not null default 'Received' check(status in ('Received','In review','Payment pending','Approved','Declined','Published'))
);
alter table public.fm_submissions enable row level security;
revoke all on public.fm_submissions from anon,authenticated,public;
grant select,insert(spotify_id,role_name,title,release_year) on public.fm_submissions to authenticated;
create policy own_submissions on public.fm_submissions for select to authenticated using (owner_id=(select auth.uid()));
create policy send_submission on public.fm_submissions for insert to authenticated with check (owner_id=(select auth.uid()) and release_year<=extract(year from now() at time zone 'Africa/Johannesburg'));