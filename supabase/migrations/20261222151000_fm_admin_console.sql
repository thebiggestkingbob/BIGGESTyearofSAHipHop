-- The initial publisher is the only person authorised to delegate access.
create table fm_billing.console_owner (singleton boolean primary key default true check(singleton), user_id uuid unique not null references public.fm_editors);
do $$ begin
 if (select count(*) from public.fm_editors) <> 1 then raise exception 'Expected exactly one original publisher'; end if;
 insert into fm_billing.console_owner(user_id) select user_id from public.fm_editors;
end $$;
create table fm_billing.console_log (
 id bigint generated always as identity primary key, actor uuid not null, action text not null, target uuid not null, happened_at timestamptz not null default now()
);
create table fm_billing.cleared (order_id uuid primary key references fm_billing.orders, actor uuid not null, cleared_at timestamptz default now());
create table fm_billing.print_orders (
 id uuid primary key, customer uuid not null references auth.users, spotify_id text not null, sku text not null,
 amount int not null check(amount>0), created_at timestamptz not null default now(), status text not null default 'Requested',
 paid_at timestamptz, receipt text unique, changed_at timestamptz not null default now()
);
create unique index fm_print_open_request on fm_billing.print_orders(customer,spotify_id,sku) where status in ('Requested','Quoted');
create table fm_billing.private_credits (listener uuid primary key references public.fm_listeners on delete cascade);
revoke all on fm_billing.console_owner,fm_billing.console_log,fm_billing.cleared,fm_billing.print_orders,fm_billing.private_credits from public,anon,authenticated;
alter table fm_billing.console_owner enable row level security;
alter table fm_billing.console_log enable row level security;
alter table fm_billing.cleared enable row level security;
alter table fm_billing.print_orders enable row level security;
alter table fm_billing.private_credits enable row level security;

create function public.fm_project_credits() returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_object_agg(s.spotify_id,coalesce(l.username,l.name)), '{}'::jsonb)
 from public.fm_submissions s join public.fm_listeners l on s.owner_id=l.id
 where s.status='Published' and not exists(select from fm_billing.private_credits c where c.listener=l.id)
$$;
revoke all on function public.fm_project_credits() from public;
grant execute on function public.fm_project_credits() to anon,authenticated;

create function public.fm_console(op text, p jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare
 me uuid:=auth.uid(); boss uuid; target_id uuid; handle text; prod text:=p->>'sku'; sid text:=p->>'spotify';
 price int; item fm_billing.print_orders; dest text:=p->>'status'; proof text:=nullif(upper(trim(p->>'receipt')),'');
begin
 if me is null then raise insufficient_privilege; end if;
 if op='credits' then
  if p->'visible'='true'::jsonb then delete from fm_billing.private_credits where listener=me;
  elsif p->'visible'='false'::jsonb then insert into fm_billing.private_credits values(me) on conflict do nothing; end if;
  return jsonb_build_object('visible',not exists(select from fm_billing.private_credits where listener=me));
 elsif op='request' then
  if not exists(select from auth.users where id=me and email_confirmed_at is not null and email is not null) then raise exception 'Verified email required';end if;
  price:=case prod when 'Poster 30' then 249 when 'Poster 50' then 499 when 'Canvas 30' then 549 when 'Canvas 50' then 999 end;
  if price is null or sid is null or not ('["10upZ9wALA9z8ByE3nZTHk","409ZKM0y2N4oe6coQP7KkZ","4crxpqVe1hHk2wzIEnqtOU","3f1HZdfe4bPLqQOu5sfmvO","3FzUR7u3pQdAMiA9WLH98r","7z9nYRg5jjTA317Fu48VED","3k0Q5XemuzdiQLlUQiwUDr","0sNqXDLpCiWQDOk2N3ZACl","3Rr1W772JSpPHn6jLRbGbk","494q2AUVeRVE8l64n5oy6m","6mHv7gTV77A9PtpVd3l7UG","0Tzh38zIRMuPIg48SLSSzZ","18CYFWWWUzp1Ya3uSjw3D0","0bbrSeWOZh2mBXabJB9ptL","4QVO29NucYEyelvLCzO9n8","02yTs3sRkcDdLPLUm1wf1z","7uT6yWNCZEHJXQ8VeLKTXz","3Q20GRZ4HMwboQAMMjbd4H","3RvtILZr9p53CVm4DWo7lV","1FyVaKbWHOA1xXUbCNjX9S","4ITze2zGt7S2x9nHHfjeXy","4wbKnP4u4UCLFrDUSENDUp","4d2zcshoD27NGmfXUaiTlP","2XfoywP0OBjdmNSPUYnTkW","5qUVQvJtsK2asRCWXKnb5s","7eIOoaG5csVlABfPn0SVGq","4VCDfRRf7SUvFx396U3cn9","7hIQcAsNPCsesepkRIkxax","6R2kWZU5LwNJa13S4lfYLk","0Dsy92aAbpNucc2DGI3qL2","0QJgamaOLtpkCLq7D9rKyE","2gf5HA2uZqaeuukBbTPMSs","2my29FuYXetmDzmB7J6Crt","7ppQpOojKmgXFnZYJlelKT","6Z2lJa2iBsidci3E2hkkCH","67kAin9tmpZVYyVOK8RpeV","6tCTdx0YsgzKOpqSW1D99n","1SGe5nFMYxZRx7MtBbKKIy","1GoIPxNSA0row4dRtpisZM","2n4kzSSBDlS3vymtFn2Zbz","2mrR3MELxsCnvuqyXE9Zpe","381comodDFpQlXwdxvAix1","1ceNEIBecRZ4Bff2VG4DiF","0Bo93qhtN3O57PRfJ0kAEF","6XFYhNt5ma9mTyWNWin8lD","2metQ1CTjlCxHfcx7GkaoJ","4TGy3GDqAae56An4dAwQYW","0wOyxckq2egBiLKHgQVEfx","2UWKTYotiSUzr5CZR1D6YN","0oacRbajT7skFy1Wa6rmSs","02ZnCUb7ycTcNvaOVQ93pV","3p96Ti7h88y9ros0Z68nL3","6jYwnLOdgxqvXCmmy335PJ","17f4xXGEqDFV0I68GAgfqM","3PHvkCJeAE7VHc0YbBJnsn","04lQEmHfLjqbKKBrxM51BV","0n3qjPxaFUOSMDcT0Bkllg","3MPGQlxeVYWhV3R2tHQYkd","18SE7FCRGAcKmYL3Ez62bn","7Hyx839jRVeXordPhDlcYR","7gljRNZgeG8kklfzaJUu5G","3h5jpGG5ilWLEE36TdjCZc","2RsKDewkniTwCfO4LC6PLQ","7GpWEyVSyZCgOhsXjgeJYs","5QPcGN6v4FyDSKOkNUxmrU","4ZPmnvtANOUt6Ey0sLXT9B","65srPuYKCFNIjtgW9fp8Az"]'::jsonb ? sid or exists(select from public.fm_catalogue_additions where spotify_id=sid)) then raise exception 'Unknown print';end if;
  perform pg_advisory_xact_lock(hashtext(me::text));
  select * into item from fm_billing.print_orders where customer=me and (id=(p->>'id')::uuid or (spotify_id=sid and sku=prod and status in ('Requested','Quoted'))) limit 1;
  if not found then
   if (select count(*) from fm_billing.print_orders where customer=me and created_at>now()-interval '1 day')>=20 then raise exception 'Daily limit'; end if;
   insert into fm_billing.print_orders(id,customer,spotify_id,sku,amount) values((p->>'id')::uuid,me,sid,prod,price) returning * into item;
  end if;
  return jsonb_build_object('id',item.id,'status',item.status);
 elsif op='my_prints' then
  return coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (select id,spotify_id,sku,amount,created_at,status from fm_billing.print_orders where customer=me)x),'[]'::jsonb);
 elsif op='cancel_print' then
  update fm_billing.print_orders set status='Cancelled',changed_at=now() where id=(p->>'id')::uuid and customer=me and status in ('Requested','Quoted');
  if not found then raise exception 'Status changed'; end if;
  return '{}';
 end if;
 if not exists(select from public.fm_editors where user_id=me) then raise insufficient_privilege; end if;
 select user_id into boss from fm_billing.console_owner;
 if op='summary' then
  return jsonb_build_object('owner',me=boss,
   'team',(select jsonb_agg(user_id) from public.fm_editors),
   'cleared',(select coalesce(jsonb_agg(c.order_id),'[]') from fm_billing.cleared c join fm_billing.orders o on o.id=c.order_id where o.phase='pending' and (o.withdrawn or o.gateway_state in ('expired','cancelled','failed','canceled','declined','reversed'))),
   'prints',(select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]') from (select id,customer,spotify_id,sku,amount,created_at,paid_at,status from fm_billing.print_orders)x),
   'joins',(select coalesce(jsonb_agg(jsonb_build_object('id',l.id,'at',u.created_at)),'[]') from public.fm_listeners l join auth.users u on u.id=l.id),
   'reactions',(select jsonb_build_object('likes',count(*) filter(where liked),'replies',coalesce(sum(jsonb_array_length(replies)),0),'votes',count(vote)) from public.fm_responses));
 elsif op in ('clear','restore') then
  target_id:=(p->>'id')::uuid;
  if op='clear' then
   perform 1 from fm_billing.orders where id=target_id and phase='pending' and amount>0 and (withdrawn or gateway_state in ('expired','cancelled','failed','canceled','declined','reversed')) for update;
   if not found then raise exception 'Ineligible order';end if;
   insert into fm_billing.cleared(order_id,actor) values(target_id,me) on conflict do nothing;
  else delete from fm_billing.cleared where order_id=target_id;end if;
 elsif op='contact' then
  return (select jsonb_build_object('email',u.email) from fm_billing.print_orders a join auth.users u on u.id=a.customer where a.id=(p->>'id')::uuid and a.status not in ('Cancelled','Delivered') and u.email_confirmed_at is not null);
 elsif op='fulfil' then
  target_id:=(p->>'id')::uuid;
  select * into strict item from fm_billing.print_orders where id=target_id for update;
  if item.status is distinct from p->>'from' or dest is null or not (
   (item.status='Requested' and dest in ('Quoted','Cancelled')) or
   (item.status='Quoted' and dest in ('Paid','Cancelled')) or
   (item.status='Paid' and dest='Printing') or (item.status='Printing' and dest='Dispatched') or
   (item.status='Dispatched' and dest='Delivered')) then raise exception 'Status changed';end if;
  if dest='Paid' and (proof is null or length(proof) not between 4 and 80) then raise exception 'Reference required';end if;
  update fm_billing.print_orders set status=dest,changed_at=now(),paid_at=case when dest='Paid' then now() else paid_at end,
   receipt=case when dest='Paid' then proof else receipt end where id=item.id;
 elsif op in ('find','grant','revoke','team') then
  if me is distinct from boss then raise insufficient_privilege;end if;
  if op='team' then
   return jsonb_build_object('members',(select jsonb_agg(e.user_id) from public.fm_editors e),'log',(select coalesce(jsonb_agg(x),'[]') from (select action,target,happened_at from fm_billing.console_log where action in ('grant','revoke') order by id desc limit 20)x));
  elsif op='revoke' then
   target_id:=(p->>'id')::uuid;
   if target_id=me then raise exception 'Owner protected';end if;
   delete from public.fm_editors where user_id=target_id;
   if not found then raise exception 'Not an admin';end if;
  else
   select l.id,coalesce(l.username,l.name) into strict target_id,handle from public.fm_listeners l join auth.users u on u.id=l.id
    where lower(u.email)=lower(trim(p->>'email')) and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<now());
   if op='find' then return jsonb_build_object('id',target_id,'handle',handle);end if;
   if target_id is distinct from (p->>'id')::uuid then raise exception 'Account changed';end if;
   insert into public.fm_editors(user_id) values(target_id);
  end if;
 else raise exception 'Unknown operation';end if;
 insert into fm_billing.console_log(actor,action,target) values(me,case when op='fulfil' then dest else op end,target_id);
 return '{}';
end $$;
revoke all on function public.fm_console(text,jsonb) from public,anon;
grant execute on function public.fm_console(text,jsonb) to authenticated;
