-- Keep legacy names as immutable keys so follows survive handle changes.
alter table public.fm_listeners add column username text
 check (username ~ '^[A-Za-z0-9_][A-Za-z0-9_.-]{0,31}$');
create unique index fm_public_handles on public.fm_listeners(lower(coalesce(username,name)));
grant update(username) on public.fm_listeners to authenticated;

alter table public.fm_events add column updated_at timestamptz;
create trigger fm_comment_touch before update on public.fm_events for each row execute function public.fm_touch();
create index fm_comment_updates on public.fm_events(updated_at desc) where updated_at is not null;
grant update(data),delete on public.fm_events to authenticated;
create policy edit_own_comment on public.fm_events for update to authenticated
 using (verb='comment' and owner=(select auth.uid()))
 with check (verb='comment' and owner=(select auth.uid()) and jsonb_typeof(data->'message')='string' and length(trim(data->>'message')) between 1 and 2000);
create policy delete_own_comment on public.fm_events for delete to authenticated
 using (verb='comment' and owner=(select auth.uid()));
create or replace function public.fm_version() returns text language sql stable security invoker set search_path='' as $$
 select concat_ws('|',(select max(updated_at) from public.fm_listeners),
 (select max(created_at) from public.fm_events),(select max(updated_at) from public.fm_responses),
 (select max(updated_at) from public.fm_events where updated_at is not null),
 (select count(*) from public.fm_events where verb='comment'))
$$;
