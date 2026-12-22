create table fm_billing.codes (
 code text primary key check(code ~ '^[A-Z0-9][A-Z0-9-]{3,31}$'),
 percent_off int not null check(percent_off between 1 and 100),
 max_uses int not null check(max_uses between 1 and 100000),
 active boolean not null default true,
 expires_at timestamptz,
 issued_by uuid not null,
 created_at timestamptz not null default now()
);
alter table fm_billing.orders add column promo_code text references fm_billing.codes,
 add column discount int not null default 0,
 add column expired_seen timestamptz;
create index fm_orders_code on fm_billing.orders(promo_code) where promo_code is not null;
create table fm_billing.hook (
 singleton boolean primary key default true check(singleton),
 signing_key text, requested timestamptz not null default now()
);
revoke all on fm_billing.codes,fm_billing.hook from public,anon,authenticated;
alter table fm_billing.codes enable row level security;
alter table fm_billing.hook enable row level security;

create function public.fm_promotions(op text, p jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
declare c text:=upper(trim(p->>'code')); deadline timestamptz;
begin
 if not exists (select from public.fm_editors where user_id=auth.uid()) then raise exception 'editor required';end if;
 if op='issue' then
  deadline:=nullif(p->>'expires','')::date+1;
  if deadline is not null then
   deadline:=((p->>'expires')::date+1)::timestamp at time zone 'Africa/Johannesburg';
   if deadline<=now() then raise exception 'expired';end if;
  end if;
  insert into fm_billing.codes(code,percent_off,max_uses,expires_at,issued_by) values(c,(p->>'percent')::int,(p->>'uses')::int,deadline,auth.uid());
 elsif op='toggle' then
  update fm_billing.codes set active=(p->>'active')::boolean where code=c;
 elsif op<>'list' then raise exception 'invalid';end if;
 return coalesce((select jsonb_agg(to_jsonb(t) order by created_at desc) from (
  select c1.code,c1.percent_off,c1.max_uses,c1.expires_at,c1.active,c1.created_at,
   count(o.id) as used,count(o.id) filter(where phase='pending') as reserved
   from fm_billing.codes c1 left join fm_billing.orders o on o.promo_code=c1.code and (not o.withdrawn or o.phase='paid' or o.checkout is not null)
   group by c1.code)t),'[]');
end $$;
revoke all on function public.fm_promotions(text,jsonb) from public,anon,authenticated;
grant execute on function public.fm_promotions(text,jsonb) to authenticated;

create function fm_billing.process(op text,p jsonb) returns jsonb language plpgsql set search_path='' as $$
declare
 o fm_billing.orders; who uuid:=(p->>'owner')::uuid; oid uuid:=(p->>'id')::uuid;
 n int; cost int; item jsonb; i int:=0; y int;
 c text:=nullif(upper(trim(p->>'code')),''); deal fm_billing.codes; saving int:=0;
begin
 if op='hookSetup' then
  insert into fm_billing.hook(singleton) values(true) on conflict(singleton) do update set requested=now()
   where fm_billing.hook.signing_key is null and fm_billing.hook.requested<now()-interval '5 minutes';
  return jsonb_build_object('setup',found);
 elsif op='hookSave' then
  update fm_billing.hook set signing_key=p->>'key' where signing_key is null;
  return '{}';
 elsif op='hookKey' then
  return jsonb_build_object('key',(select signing_key from fm_billing.hook));
 elsif op='hookOrder' then
  return (select jsonb_build_object('id',id,'checkout',checkout,'amount',amount) from fm_billing.orders where checkout=p->>'checkout' and phase='pending');
 end if;

 if op='pending' then
  return coalesce((select jsonb_agg(x) from (select id,amount,checkout,phase from fm_billing.orders where phase='pending' and checkout is not null order by checked_at nulls first limit 25)x),'[]');
 end if;
 if op='history' then
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
   select a.id,a.created_at,a.amount,a.promo_code,a.discount,a.expired_seen,a.phase,a.checked_at,a.gateway_state,a.withdrawn,a.revision,
    coalesce(a.archived,(select jsonb_agg(jsonb_build_object('title',b.title,'year',b.release_year,'status',b.status,'spotify_id',b.spotify_id,'artist',b.artist,'art',b.artwork) order by b.spotify_id)
    from public.fm_submissions b where b.batch=a.id)) projects
   from fm_billing.orders a where a.owner_id=who and (not a.hidden or (a.phase='pending' and a.checkout is not null)))x),'[]');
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
 if op in ('create','edit','quote') then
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
  if op='edit' and o.promo_code is not null then
   if c is distinct from o.promo_code or cost<>o.amount+o.discount then raise exception 'price locked'; end if;
   saving:=o.discount;
  elsif c is not null then
   if op='edit' and (o.checkout is not null or o.phase='paid') then raise exception 'price locked';end if;
   select * into deal from fm_billing.codes where code=c for update;
   if not found or not deal.active or deal.expires_at<=now() or cost=0 then raise exception 'invalid code';end if;
   if (select count(*) from fm_billing.orders a where a.promo_code=c and (not a.withdrawn or a.phase='paid' or a.checkout is not null))>=deal.max_uses then raise exception 'invalid code';end if;
   saving:=floor(cost::numeric*deal.percent_off/100)::int;
   if cost-saving=1 then saving:=cost-2;end if;
  end if;
  cost:=cost-saving;
  if op='quote' then return jsonb_build_object('total',cost,'discount',saving);end if;
  if cost is distinct from (p->>'total')::int then raise exception 'price changed';end if;
  if exists(select 1 from fm_billing.orders a cross join lateral jsonb_array_elements(a.archived) u where a.withdrawn and a.phase='pending' and a.checkout is not null and u->>'spotify_id' in (select v->>'spotify_id' from jsonb_array_elements(p->'items') v)) then raise exception 'processing';end if;
  if op='edit' then
   if o.amount<>cost and (o.checkout is not null or o.phase='paid') then raise exception 'price locked';end if;
   delete from public.fm_submissions where batch=oid;
   update fm_billing.orders set revision=revision+1,promo_code=c,discount=saving,amount=cost,phase=case when cost=0 then 'free' when phase='paid' then 'paid' else 'pending' end where id=oid returning * into o;
  else
  insert into fm_billing.orders(id,owner_id,amount,promo_code,discount,phase) values(oid,who,cost,c,saving,case when cost=0 then 'free' else 'pending' end) returning * into o;
  end if;
  for item in select value from jsonb_array_elements(p->'items') order by value->>'spotify_id' loop
   y:=(item->>'release_year')::int;
   if y>2026 then raise exception 'future release';end if;
   if y<2026 then i:=i+1;end if;
   insert into public.fm_submissions(spotify_id,owner_id,role_name,title,release_year,fee_rand,status,batch,artist,artwork) values(item->>'spotify_id',who,p->>'role',item->>'title',y,
    case when y=2026 then 0 else cost/n + case when i<=cost%n then 1 else 0 end end,
    case when y=2026 or cost=0 or o.phase='paid' then 'Received' else 'Payment pending' end,oid,item->>'artist',item->>'art');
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
  elsif o.phase='pending' and p->>'result'='expired' and (o.expired_seen is null or o.expired_seen>now()-interval '31 minutes') then
   update fm_billing.orders set expired_seen=coalesce(expired_seen,now()) where id=oid returning * into o;
  elsif o.phase='pending' and p->>'result' in ('expired','cancelled','failed','canceled','declined','reversed') then
   update fm_billing.orders set phase='pending',checkout=null,expired_seen=null,attempt=attempt+1 where id=oid returning * into o;
  end if;
 elsif who is distinct from o.owner_id then raise exception 'forbidden';
 elsif op='attach' and o.phase='pending' and o.checkout is null and not o.withdrawn and o.revision=coalesce((p->>'revision')::int,0) then
  update fm_billing.orders set checkout=p->>'checkout',gateway_state='created',expired_seen=null where id=oid returning * into o;
 elsif op not in ('get','attach') then raise exception 'bad operation';end if;
 return to_jsonb(o);

end $$;
revoke all on function fm_billing.process(text,jsonb) from public,anon,authenticated;
-- Keep the deployed server-only authentication check without copying its value to source control.
do $migration$
declare previous text:=pg_get_functiondef('public.fm_orders_v1(text,text,jsonb)'::regprocedure);
begin
 if position('if token is null' in previous)=0 or position('if op=''pending''' in previous)=0 then raise exception 'Unexpected billing version';end if;
 execute split_part(previous,'if op=''pending''',1)||'return fm_billing.process(op,p); end $function$';
end $migration$;
do $checks$
declare who uuid:=(select user_id from public.fm_editors limit 1); oid uuid:=gen_random_uuid(); test jsonb; v jsonb; testcode text:='TEST-'||upper(left(oid::text,8));
begin
 begin
  perform set_config('request.jwt.claim.sub',who::text,true);
  perform public.fm_promotions('issue',jsonb_build_object('code',testcode,'percent',100,'uses',1,'expires',''));
  test:=jsonb_build_object('owner',who,'id',oid,'code',testcode,'total',0,'items',jsonb_build_array(jsonb_build_object('release_year',2023,'title','Rollback test','spotify_id',left(replace(oid::text,'-',''),22),'artist','Sample')));
  v:=fm_billing.process('quote',test);
  if (v->>'total')::int is distinct from 0 then raise exception 'quote failed';end if;
  v:=fm_billing.process('create',test);
  if v->>'phase' is distinct from 'free' or not exists(select from public.fm_submissions where batch=oid and status='Received') then raise exception 'free failed';end if;
  begin
   perform fm_billing.process('quote',test||jsonb_build_object('id',gen_random_uuid()));
   raise exception 'limit failed';
  exception when raise_exception then if sqlerrm<>'invalid code' then raise;end if;end;
  perform fm_billing.process('cancel',test||'{"revision":0}'::jsonb);
  update fm_billing.codes set percent_off=50 where fm_billing.codes.code=test->>'code';
  test:=test||jsonb_build_object('id',gen_random_uuid());
  v:=fm_billing.process('quote',test);
  test:=test||jsonb_build_object('total',(v->>'total')::int);
  v:=fm_billing.process('create',test);
  if v->>'phase' is distinct from 'pending' or (v->>'amount')::int<>(v->>'discount')::int then raise exception 'discount failed';end if;
  test:=test||jsonb_build_object('checkout','mock-'||oid);
  perform fm_billing.process('attach',test);
  v:=fm_billing.process('sync',test||'{"result":"expired"}'::jsonb);
  if v->>'checkout' is null then raise exception 'too early';end if;
  v:=fm_billing.process('sync',test||'{"result":"completed"}'::jsonb);
  if v->>'phase' is distinct from 'paid' then raise exception 'late settlement failed';end if;
  raise exception 'rollback verified tests';
 exception when raise_exception then if sqlerrm<>'rollback verified tests' then raise;end if;end;
end $checks$;
