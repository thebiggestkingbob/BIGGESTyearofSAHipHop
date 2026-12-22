alter table fm_billing.orders add column withdrawn boolean not null default false, add column hidden boolean not null default false,add column archived jsonb, add column gateway_state text, add column revision int not null default 0;
alter table public.fm_submissions add column artist text,add column artwork text;
create or replace function public.fm_orders_v1(token text,op text,p jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 o fm_billing.orders; who uuid:=(p->>'owner')::uuid; oid uuid:=(p->>'id')::uuid;
 n int; cost int; item jsonb; i int:=0; y int;
begin
 if token is null or encode(sha256(convert_to(token,'UTF8')),'hex') <> '69905a2199733d5d96b758b76b546da9229f105177c4a80a91c9824bf8efdba0' then raise exception 'forbidden';end if;
 if op='pending' then
  return coalesce((select jsonb_agg(x) from (select id,amount,checkout,phase from fm_billing.orders where phase='pending' and checkout is not null order by checked_at nulls first limit 25)x),'[]');
 end if;
 if op='history' then
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
   select a.id,a.created_at,a.amount,a.phase,a.checked_at,a.gateway_state,a.withdrawn,a.revision,
    coalesce(a.archived,(select jsonb_agg(jsonb_build_object('title',b.title,'year',b.release_year,'status',b.status,'spotify_id',b.spotify_id,'artist',b.artist,'art',b.artwork) order by b.spotify_id)
    from public.fm_submissions b where b.batch=a.id)) projects
   from fm_billing.orders a where a.owner_id=who and not a.hidden)x),'[]');
 end if;
 if op in ('cancel','delete') then
  select * into strict o from fm_billing.orders where id=oid and owner_id=who for update;
  if o.revision is distinct from (p->>'revision')::int then raise exception 'stale';end if;
  if not o.withdrawn then
   if exists(select 1 from public.fm_submissions where batch=oid and status not in ('Payment pending','Received','Declined')) then raise exception 'locked';end if;
   update fm_billing.orders set archived=(select jsonb_agg(jsonb_build_object('title',title,'year',release_year,'artist',artist,'art',artwork,'spotify_id',spotify_id,'status','Cancelled')) from public.fm_submissions where batch=oid),withdrawn=true where id=oid;
   delete from public.fm_submissions where batch=oid;
  end if;
  update fm_billing.orders set hidden=(op='delete'),revision=revision+1 where id=oid returning * into o;
  return to_jsonb(o);
 end if;
 if op in ('create','edit') then
  if who is null or oid is null or jsonb_typeof(p->'items') is distinct from 'array' or jsonb_array_length(p->'items')<1 then raise exception 'bad input';end if;
  perform pg_advisory_xact_lock(hashtext(oid::text));
  select * into o from fm_billing.orders where id=oid for update;
  if found then
   if o.owner_id<>who then raise exception 'forbidden';end if;
   if op='create' then return to_jsonb(o);end if;
   if o.withdrawn or o.revision is distinct from (p->>'revision')::int then raise exception 'stale';end if;
   if exists(select 1 from public.fm_submissions where batch=oid and status not in ('Payment pending','Received')) then raise exception 'locked';end if;
  elsif op='edit' then raise exception 'stale';
  end if;
  select count(*) into n from jsonb_array_elements(p->'items') t where (t->>'release_year')::int<2026;
  cost:=case when now()>=timestamptz '2027-01-01 00:00:00+02' then 300*n when n>=3 then 300 else 120*n end;
  if cost is distinct from (p->>'total')::int then raise exception 'price changed';end if;
  if exists(select 1 from fm_billing.orders a cross join lateral jsonb_array_elements(a.archived) u where a.withdrawn and a.phase='pending' and a.checkout is not null and coalesce(a.gateway_state,'unknown') not in ('started','created') and u->>'spotify_id' in (select v->>'spotify_id' from jsonb_array_elements(p->'items') v)) then raise exception 'processing';end if;
  if op='edit' then
   if o.amount<>cost and (o.checkout is not null or o.phase='paid') then raise exception 'price locked';end if;
   delete from public.fm_submissions where batch=oid;
   update fm_billing.orders set revision=revision+1,amount=cost,phase=case when cost=0 then 'free' when phase='paid' then 'paid' else 'pending' end where id=oid returning * into o;
  else
  insert into fm_billing.orders(id,owner_id,amount,phase) values(oid,who,cost,case when cost=0 then 'free' else 'pending' end) returning * into o;
  end if;
  for item in select value from jsonb_array_elements(p->'items') order by value->>'spotify_id' loop
   y:=(item->>'release_year')::int;
   if y>2026 then raise exception 'future release';end if;
   if y<2026 then i:=i+1;end if;
   insert into public.fm_submissions(spotify_id,owner_id,role_name,title,release_year,fee_rand,status,batch,artist,artwork) values(item->>'spotify_id',who,p->>'role',item->>'title',y,
    case when y=2026 then 0 else cost/n + case when i<=cost%n then 1 else 0 end end,
    case when y=2026 or o.phase='paid' then 'Received' else 'Payment pending' end,oid,item->>'artist',item->>'art');
  end loop;
  return to_jsonb(o);
 end if;
 select * into strict o from fm_billing.orders where id=oid for update;
 if op='sync' then
  if o.checkout is null or o.checkout is distinct from p->>'checkout' or o.amount is distinct from (p->>'total')::int then raise exception 'mismatch';end if;
  update fm_billing.orders set checked_at=now(),gateway_state=p->>'result' where id=oid returning * into o;
  if o.phase='pending' and p->>'result'='completed' then
   update fm_billing.orders set phase='paid',paid_at=now() where id=oid returning * into o;
   update public.fm_submissions set status='Received' where batch=oid and status='Payment pending';
  elsif o.phase='pending' and p->>'result' in ('expired','cancelled','failed','canceled','declined','reversed') then
   update fm_billing.orders set phase='pending',checkout=null,attempt=attempt+1 where id=oid returning * into o;
  end if;
 elsif who is distinct from o.owner_id then raise exception 'forbidden';
 elsif op='attach' and o.phase='pending' and o.checkout is null and not o.withdrawn and o.revision=coalesce((p->>'revision')::int,0) then
  update fm_billing.orders set checkout=p->>'checkout' where id=oid returning * into o;
 elsif op not in ('get','attach') then raise exception 'bad operation';end if;
 return to_jsonb(o);
end $$;
revoke all on function public.fm_orders_v1(text,text,jsonb) from public,authenticated;
grant execute on function public.fm_orders_v1(text,text,jsonb) to anon;
