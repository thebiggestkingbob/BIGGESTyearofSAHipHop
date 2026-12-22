create table public.fm_editors (
 user_id uuid primary key references auth.users on delete cascade
);
create table public.fm_content (
 kind text not null check(kind in ('artist','project','platform','listener','post')),
 target text not null check(length(target) between 1 and 180),
 content jsonb not null check(jsonb_typeof(content)='object' and octet_length(content::text)<=18000),
 revision uuid not null default gen_random_uuid(),
 primary key(kind,target)
);
create table public.fm_content_log (
 revision uuid primary key,
 kind text not null,
 target text not null,
 previous jsonb not null,
 published jsonb not null,
 editor uuid not null,
 published_at timestamptz not null default now()
);
alter table public.fm_editors enable row level security;
alter table public.fm_content enable row level security;
alter table public.fm_content_log enable row level security;
revoke all on public.fm_content,public.fm_editors,public.fm_content_log from public,anon,authenticated;
grant select on public.fm_editors,public.fm_content_log to authenticated;
grant select on public.fm_content to anon,authenticated;
grant insert(kind,target,content),update(content) on public.fm_content to authenticated;
create policy own_access on public.fm_editors for select to authenticated using(user_id=(select auth.uid()));
create policy live_content on public.fm_content for select to anon,authenticated using(true);
create policy editor_add on public.fm_content for insert to authenticated with check((select exists(select from public.fm_editors)));
create policy editor_change on public.fm_content for update to authenticated using((select exists(select from public.fm_editors))) with check((select exists(select from public.fm_editors)));
create policy editor_log on public.fm_content_log for select to authenticated using((select exists(select from public.fm_editors)));
create function public.fm_log_publish() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists (select from public.fm_editors where user_id=auth.uid()) then raise exception 'Editor required'; end if;
 new.revision=gen_random_uuid();
 insert into public.fm_content_log(revision,kind,target,previous,published,editor)
 values(new.revision,new.kind,new.target,coalesce(old.content,'{}'::jsonb),new.content,auth.uid());
 return new;
end $$;
revoke all on function public.fm_log_publish() from public,anon,authenticated;
create trigger fm_publish before insert or update on public.fm_content for each row execute function public.fm_log_publish();
