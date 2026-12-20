create index fm_listener_updated on public.fm_listeners(updated_at);
create index fm_response_updated on public.fm_responses(updated_at);
create function public.fm_version() returns text language sql stable security invoker set search_path='' as $$
select concat_ws('|',(select max(updated_at) from public.fm_listeners),(select max(created_at) from public.fm_events),(select max(updated_at) from public.fm_responses))
$$;
grant execute on function public.fm_version() to anon,authenticated;
create function public.fm_comment_check() returns trigger language plpgsql set search_path='' as $$
begin
 if new.verb='comment' and (coalesce(length(trim(new.data->>'message')),0) not between 1 and 2000 or not exists (
 select 1 from public.fm_events e where e.owner=new.owner and e.verb='played' and (e.item=new.item or (new.item like 'album:%' and e.data->>'project'=new.item))
 )) then raise exception 'Play the music before commenting'; end if;
 return new;
end $$;
create trigger fm_play_first before insert on public.fm_events for each row execute function public.fm_comment_check();
