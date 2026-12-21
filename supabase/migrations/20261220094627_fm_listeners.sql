-- Public listener identity and preferences. Email and credentials stay in Auth.
create table public.fm_listeners (
 id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
 name text not null check (name = trim(name) and length(name) between 1 and 32 and name !~ '[[:cntrl:]]'),
 profile jsonb not null default '{}' check(jsonb_typeof(profile)='object' and octet_length(profile::text)<600000),
 updated_at timestamptz default now() not null
);
create unique index fm_names on public.fm_listeners(lower(name));
create table public.fm_events (
 id uuid primary key default gen_random_uuid(),
 owner uuid not null default auth.uid() references public.fm_listeners(id) on delete cascade,
 verb text not null check(verb in ('played','liked','unliked','favourite','removed','shared','comment')),
 item text not null check(length(item) between 1 and 256),
 data jsonb not null default '{}' check(jsonb_typeof(data)='object' and octet_length(data::text)<24000),
 created_at timestamptz default now() not null
);
create index fm_event_time on public.fm_events(created_at desc,id);
create index fm_event_owner on public.fm_events(owner,item,verb);
create table public.fm_responses (
 event uuid references public.fm_events(id) on delete cascade,
 owner uuid default auth.uid() references public.fm_listeners(id) on delete cascade,
 liked boolean not null default false,
 vote smallint check(vote in (0,1)),
 replies jsonb not null default '[]' check(jsonb_typeof(replies)='array' and octet_length(replies::text)<30000),
 updated_at timestamptz default now() not null,
 primary key(event,owner)
);
create index fm_responder on public.fm_responses(owner);
create function public.fm_touch() returns trigger language plpgsql set search_path='' as $$
begin
 new.updated_at=clock_timestamp();
 return new;
end $$;
create trigger fm_profile_touch before update on public.fm_listeners for each row execute function public.fm_touch();
create trigger fm_response_touch before update on public.fm_responses for each row execute function public.fm_touch();
alter table public.fm_listeners enable row level security;
alter table public.fm_events enable row level security;
alter table public.fm_responses enable row level security;
revoke all on public.fm_listeners,public.fm_events,public.fm_responses from public,anon,authenticated;
grant select on public.fm_listeners,public.fm_events,public.fm_responses to anon,authenticated;
grant insert(name,profile),update(profile) on public.fm_listeners to authenticated;
grant insert(id,verb,item,data) on public.fm_events to authenticated;
grant insert(event,liked,vote,replies),update(event,liked,vote,replies) on public.fm_responses to authenticated;
create policy read_listeners on public.fm_listeners for select using(true);
create policy create_listener on public.fm_listeners for insert to authenticated with check(id=(select auth.uid()));
create policy edit_listener on public.fm_listeners for update to authenticated using(id=(select auth.uid())) with check(id=(select auth.uid()));
create policy read_events on public.fm_events for select using(true);
create policy add_event on public.fm_events for insert to authenticated with check(owner=(select auth.uid()));
create policy read_responses on public.fm_responses for select using(true);
create policy respond on public.fm_responses for insert to authenticated with check(owner=(select auth.uid()));
create policy edit_response on public.fm_responses for update to authenticated using(owner=(select auth.uid())) with check(owner=(select auth.uid()));
