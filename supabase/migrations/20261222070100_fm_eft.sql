create table fm_billing.bank (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false, instructions jsonb not null,
 changed_by uuid not null, changed_at timestamptz not null default now()
);
alter table fm_billing.bank enable row level security;
revoke all on fm_billing.bank from public,anon,authenticated;
alter table fm_billing.orders add column eft_ref text unique, add column eft_bank jsonb, add column confirmed_by uuid,
 add constraint single_method check (eft_ref is null or checkout is null);

create function public.fm_eft_admin(op text,p jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare details jsonb; o fm_billing.orders;
begin
 if not exists(select from public.fm_editors where user_id=auth.uid()) then raise exception 'editor required';end if;
 if op='save' then
  if not (coalesce(length(trim(p->>'bank')),0) between 2 and 80 and coalesce(length(trim(p->>'holder')),0) between 2 and 100
   and coalesce(p->>'account','') ~ '^[0-9]{5,20}$' and coalesce(p->>'branch','') ~ '^[0-9]{6}$'
   and coalesce(p->>'type','') in ('Current','Savings','Business','Cheque')) then raise exception 'invalid bank details';end if;
  details:=jsonb_build_object('bank',trim(p->>'bank'),'holder',trim(p->>'holder'),'branch',p->>'branch','account',p->>'account','type',p->>'type');
  insert into fm_billing.bank(instructions,enabled,changed_by) values(details,(p->>'enabled')::boolean,auth.uid())
   on conflict(singleton) do update set instructions=excluded.instructions,enabled=excluded.enabled,changed_by=auth.uid(),changed_at=now();
 elsif op='disable' then
  update fm_billing.bank set enabled=false,changed_by=auth.uid(),changed_at=now();
 elsif op='confirm' then
  select * into strict o from fm_billing.orders where eft_ref=p->>'ref' for update;
  if o.withdrawn or o.phase<>'pending' or o.amount is distinct from (p->>'amount')::int or o.amount<=0 or o.revision is distinct from (p->>'revision')::int then raise exception 'stale';end if;
  update fm_billing.orders set paid_at=now(),phase='paid',gateway_state='eft_confirmed',confirmed_by=auth.uid(),revision=revision+1 where id=o.id;
  update public.fm_submissions set status='Received' where batch=o.id and status='Payment pending';
 elsif op<>'list' then raise exception 'invalid';end if;
 return jsonb_build_object('bank',(select instructions||jsonb_build_object('enabled',enabled) from fm_billing.bank),
  'orders',coalesce((select jsonb_agg(t order by created_at desc) from (
  select a.eft_ref,a.created_at,a.paid_at,a.amount,a.revision,a.phase,a.withdrawn,right(a.eft_bank->>'account',4) as ending,
  (select string_agg(s.title,', ') from public.fm_submissions s where s.batch=a.id) as titles
  from fm_billing.orders a where a.eft_ref is not null)t),'[]'),
  'hook',exists(select from fm_billing.hook where signing_key is not null));
end $$;
revoke all on function public.fm_eft_admin(text,jsonb) from public,anon,authenticated;
grant execute on function public.fm_eft_admin(text,jsonb) to authenticated;

create or replace function fm_billing.process(op text,p jsonb) returns jsonb language plpgsql set search_path='' as $$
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

 if op='options' then
  return jsonb_build_object('eft',exists(select from fm_billing.bank where enabled));
 end if;
 if op='pending' then
  return coalesce((select jsonb_agg(x) from (select id,amount,checkout,phase from fm_billing.orders where phase='pending' and checkout is not null order by checked_at nulls first limit 25)x),'[]');
 end if;
 if op='history' then
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
   select a.id,a.created_at,a.amount,a.eft_ref,(a.checkout is not null) as linked,case when not a.withdrawn and a.phase='pending' then a.eft_bank end as eft_bank,a.promo_code,a.discount,a.expired_seen,a.phase,a.checked_at,a.gateway_state,a.withdrawn,a.revision,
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
   if o.eft_ref is not null or (o.amount<>cost and (o.checkout is not null or o.phase='paid')) then raise exception 'price locked';end if;
   delete from public.fm_submissions where batch=oid;
   update fm_billing.orders set revision=revision+1,promo_code=c,discount=saving,amount=cost,phase=case when cost=0 then 'free' when phase='paid' then 'paid' else 'pending' end where id=oid returning * into o;
  else
  insert into fm_billing.orders(id,owner_id,amount,promo_code,discount,phase) values(oid,who,cost,c,saving,case when cost=0 then 'free' else 'pending' end) returning * into o;
  end if;
  if op='create' and cost>0 and p->>'method'='eft' then
   update fm_billing.orders set eft_ref='FM'||upper(left(replace(gen_random_uuid()::text,'-',''),12)),
     eft_bank=(select instructions from fm_billing.bank where enabled),gateway_state='eft_pending'
     where id=oid returning * into o;
   if o.eft_bank is null then raise exception 'eft unavailable';end if;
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
 elsif op='eft' then
  if o.eft_ref is not null then return to_jsonb(o);end if;
  if o.phase<>'pending' or o.withdrawn or o.checkout is not null or o.revision is distinct from (p->>'revision')::int then raise exception 'processing';end if;
  update fm_billing.orders set eft_ref='FM'||upper(left(replace(gen_random_uuid()::text,'-',''),12)),
    eft_bank=(select instructions from fm_billing.bank where enabled),gateway_state='eft_pending',revision=revision+1
   where id=oid returning * into o;
  if o.eft_bank is null then raise exception 'eft unavailable';end if;
 elsif op='attach' and o.eft_ref is null and o.phase='pending' and o.checkout is null and not o.withdrawn and o.revision=coalesce((p->>'revision')::int,0) then
  update fm_billing.orders set checkout=p->>'checkout',gateway_state='created',expired_seen=null where id=oid returning * into o;
 elsif op not in ('get','attach') then raise exception 'bad operation';end if;
 return to_jsonb(o);

end $$;
revoke all on function fm_billing.process(text,jsonb) from public,anon,authenticated;
do $checks$
declare who uuid:=(select user_id from public.fm_editors limit 1);oid uuid:=gen_random_uuid();v jsonb;t jsonb;
begin
 begin
  perform set_config('request.jwt.claim.sub',who::text,true);
  perform public.fm_eft_admin('save','{"bank":"Demo","holder":"Testing","type":"Business","account":"00000000","branch":"000000","enabled":true}');
  t:=jsonb_build_object('owner',who,'id',oid,'method','eft','items',jsonb_build_array(jsonb_build_object('release_year',2023,'title','Test','spotify_id',left(replace(oid::text,'-',''),22),'artist','Demo')));
  t:=t||fm_billing.process('quote',t);
  v:=fm_billing.process('create',t);
  if v->>'eft_ref' is null or v->>'phase'<>'pending' then raise exception 'missing transfer';end if;
  perform set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
  begin
   perform public.fm_eft_admin('confirm',jsonb_build_object('ref',v->>'eft_ref','amount',v->'amount','revision',v->'revision'));
   raise exception 'unexpected access';
  exception when raise_exception then if sqlerrm<>'editor required' then raise;end if;end;
  perform set_config('request.jwt.claim.sub',who::text,true);
  perform public.fm_eft_admin('confirm',jsonb_build_object('ref',v->>'eft_ref','amount',v->'amount','revision',v->'revision'));
  if not exists(select from public.fm_submissions where batch=oid and status='Received') then raise exception 'confirmation failed';end if;
  raise exception 'rollback verified tests';
 exception when raise_exception then if sqlerrm<>'rollback verified tests' then raise;end if;end;
end $checks$;
