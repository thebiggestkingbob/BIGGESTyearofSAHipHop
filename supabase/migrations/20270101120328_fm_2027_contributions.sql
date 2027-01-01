-- Versioned rates let the existing deployment continue safely until the new API is published.
CREATE OR REPLACE FUNCTION fm_billing.process(op text, p jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
 o fm_billing.orders; who uuid:=(p->>'owner')::uuid; oid uuid:=(p->>'id')::uuid;
 n int; cost int; item jsonb; i int:=0; y int;
 base_cost int; weight int; running_weight int:=0; item_fee int; new_rates boolean:=coalesce(p->>'pricing'='2027',false);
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
  return coalesce((select jsonb_agg(x) from (select id,amount,checkout,phase,withdrawn,attempt,expired_seen from fm_billing.orders where phase='pending' and checkout is not null order by checked_at nulls first limit 25)x),'[]');
 end if;
 if op='history' then
  return coalesce((select jsonb_agg(x order by x.created_at desc) from (
   select a.id,a.created_at,a.amount,a.eft_ref,a.hidden,a.settled_after_cancel,(a.checkout is not null) as linked,case when not a.withdrawn and a.phase='pending' then a.eft_bank end as eft_bank,a.promo_code,a.discount,a.expired_seen,a.phase,a.checked_at,a.gateway_state,a.withdrawn,a.revision,
    coalesce(a.archived,(select jsonb_agg(jsonb_build_object('title',b.title,'year',b.release_year,'status',b.status,'spotify_id',b.spotify_id,'artist',b.artist,'art',b.artwork) order by b.spotify_id)
    from public.fm_submissions b where b.batch=a.id)) projects
   from fm_billing.orders a where a.owner_id=who and (not a.hidden or (a.phase='pending' and a.checkout is not null)))x),'[]');
 end if;
 if op='prior' then
  -- Only the server can ask for pending attempts belonging to the signed-in listener.
  return coalesce((select jsonb_agg(x) from (
   select a.id,a.amount,a.checkout,a.phase,a.withdrawn,a.attempt,a.expired_seen
   from fm_billing.orders a
   where a.owner_id=who and a.withdrawn and a.phase='pending' and a.checkout is not null
    and exists (select from jsonb_array_elements(a.archived) u where u->>'spotify_id' in
     (select v->>'spotify_id' from jsonb_array_elements(p->'items') v))
   order by a.checked_at nulls first limit 6)x),'[]');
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
  if exists(select from jsonb_array_elements(p->'items') t where (t->>'release_year') is null or (t->>'release_year')::int not between 1900 and (case when new_rates then 2027 else 2026 end)) then raise exception 'future release';end if;
  if new_rates then
   select sum(case when (t->>'release_year')::int<2026 then 60 when (t->>'release_year')::int=2026 then 0 else 120 end) into cost from jsonb_array_elements(p->'items') t;
  else
   select count(*) into n from jsonb_array_elements(p->'items') t where (t->>'release_year')::int<2026;
   cost:=case when now()>=timestamptz '2027-01-01 00:00:00+02' then 300*n when n>=3 then 300 else 120*n end;
  end if;
  base_cost:=cost;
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
  if exists(select from fm_billing.orders a cross join lateral jsonb_array_elements(a.archived) u
   where a.owner_id=who and a.settled_after_cancel and u->>'spotify_id' in
   (select v->>'spotify_id' from jsonb_array_elements(p->'items') v)) then raise exception 'already paid';end if;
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
   if new_rates then
    weight:=case when y<2026 then 60 when y=2026 then 0 else 120 end;
    item_fee:=case when base_cost=0 then 0 else (cost*(running_weight+weight))/base_cost-(cost*running_weight)/base_cost end;
    running_weight:=running_weight+weight;
   else
    if y<2026 then i:=i+1;end if;
    item_fee:=case when y=2026 then 0 else cost/n+case when i<=cost%n then 1 else 0 end end;
   end if;
   insert into public.fm_submissions(spotify_id,owner_id,role_name,title,release_year,fee_rand,status,batch,artist,artwork) values(item->>'spotify_id',who,p->>'role',item->>'title',y,item_fee,
    case when y=2026 or cost=0 or o.phase='paid' then 'Received' else 'Payment pending' end,oid,item->>'artist',item->>'art');
  end loop;
  return to_jsonb(o);
 end if;
 select * into strict o from fm_billing.orders where id=oid for update;
 if op='sync' then
  if o.checkout is null or o.checkout is distinct from p->>'checkout' or o.amount is distinct from (p->>'total')::int then raise exception 'mismatch';end if;
  if o.phase<>'pending' then return to_jsonb(o);end if;
  update fm_billing.orders set checked_at=now(),gateway_state=p->>'result' where id=oid returning * into o;
  if o.phase='pending' and p->>'result'='completed' then
   update fm_billing.orders set phase='paid',paid_at=now(),settled_after_cancel=withdrawn,hidden=case when withdrawn then false else hidden end where id=oid returning * into o;
   update public.fm_submissions set status='Received' where batch=oid and status='Payment pending';
  elsif o.phase='pending' and p->>'result'='expired' and (o.expired_seen is null or o.expired_seen>now()-interval '31 minutes') then
   update fm_billing.orders set expired_seen=coalesce(expired_seen,least(now(),(p->>'expiredAt')::timestamptz)) where id=oid returning * into o;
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

end $function$;
revoke all on function fm_billing.process(text,jsonb) from public,anon,authenticated;

CREATE OR REPLACE FUNCTION public.fm_add_project(album jsonb, songs jsonb)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare sid text:=album->>'spotify'; t jsonb;
begin
 if not exists(select from public.fm_editors where user_id=auth.uid()) then raise insufficient_privilege; end if;
 if sid=any(array['10upZ9wALA9z8ByE3nZTHk','409ZKM0y2N4oe6coQP7KkZ','4crxpqVe1hHk2wzIEnqtOU','3f1HZdfe4bPLqQOu5sfmvO','3FzUR7u3pQdAMiA9WLH98r','7z9nYRg5jjTA317Fu48VED','3k0Q5XemuzdiQLlUQiwUDr','0sNqXDLpCiWQDOk2N3ZACl','3Rr1W772JSpPHn6jLRbGbk','494q2AUVeRVE8l64n5oy6m','6mHv7gTV77A9PtpVd3l7UG','0Tzh38zIRMuPIg48SLSSzZ','18CYFWWWUzp1Ya3uSjw3D0','0bbrSeWOZh2mBXabJB9ptL','4QVO29NucYEyelvLCzO9n8','02yTs3sRkcDdLPLUm1wf1z','7uT6yWNCZEHJXQ8VeLKTXz','3Q20GRZ4HMwboQAMMjbd4H','3RvtILZr9p53CVm4DWo7lV','1FyVaKbWHOA1xXUbCNjX9S','4ITze2zGt7S2x9nHHfjeXy','4wbKnP4u4UCLFrDUSENDUp','4d2zcshoD27NGmfXUaiTlP','2XfoywP0OBjdmNSPUYnTkW','5qUVQvJtsK2asRCWXKnb5s','7eIOoaG5csVlABfPn0SVGq','4VCDfRRf7SUvFx396U3cn9','7hIQcAsNPCsesepkRIkxax','6R2kWZU5LwNJa13S4lfYLk','0Dsy92aAbpNucc2DGI3qL2','0QJgamaOLtpkCLq7D9rKyE','2gf5HA2uZqaeuukBbTPMSs','2my29FuYXetmDzmB7J6Crt','7ppQpOojKmgXFnZYJlelKT','6Z2lJa2iBsidci3E2hkkCH','67kAin9tmpZVYyVOK8RpeV','6tCTdx0YsgzKOpqSW1D99n','1SGe5nFMYxZRx7MtBbKKIy','1GoIPxNSA0row4dRtpisZM','2n4kzSSBDlS3vymtFn2Zbz','2mrR3MELxsCnvuqyXE9Zpe','381comodDFpQlXwdxvAix1','1ceNEIBecRZ4Bff2VG4DiF','0Bo93qhtN3O57PRfJ0kAEF','6XFYhNt5ma9mTyWNWin8lD','2metQ1CTjlCxHfcx7GkaoJ','4TGy3GDqAae56An4dAwQYW','0wOyxckq2egBiLKHgQVEfx','2UWKTYotiSUzr5CZR1D6YN','0oacRbajT7skFy1Wa6rmSs','02ZnCUb7ycTcNvaOVQ93pV','3p96Ti7h88y9ros0Z68nL3','6jYwnLOdgxqvXCmmy335PJ','17f4xXGEqDFV0I68GAgfqM','3PHvkCJeAE7VHc0YbBJnsn','04lQEmHfLjqbKKBrxM51BV','0n3qjPxaFUOSMDcT0Bkllg','3MPGQlxeVYWhV3R2tHQYkd','18SE7FCRGAcKmYL3Ez62bn','7Hyx839jRVeXordPhDlcYR','7gljRNZgeG8kklfzaJUu5G','3h5jpGG5ilWLEE36TdjCZc','2RsKDewkniTwCfO4LC6PLQ','7GpWEyVSyZCgOhsXjgeJYs','5QPcGN6v4FyDSKOkNUxmrU','4ZPmnvtANOUt6Ey0sLXT9B','65srPuYKCFNIjtgW9fp8Az']) then raise unique_violation;end if;
 if (sid ~ '^[a-zA-Z0-9]{22}$' and album->>'key'='fm-'||sid and
  jsonb_typeof(album->'title')='string' and length(trim(album->>'title')) between 1 and 180 and
  album->>'art' ~ '^https://i[.]scdn[.]co/image/[A-Za-z0-9]+$' and
  album->>'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and (album->>'date')::date between date '1900-01-01' and date '2027-12-31' and
  jsonb_array_length(album->'artists') between 1 and 50 and
  jsonb_array_length(songs) between 1 and 300) is not true then raise exception 'invalid project';end if;
 if exists(select from jsonb_array_elements(album->'artists') a where jsonb_typeof(a)<>'string' or length(trim(a#>>'{}')) not between 1 and 180 or a#>>'{}' in ('__proto__','constructor','prototype')) then raise exception 'invalid credit';end if;
 for t in select value from jsonb_array_elements(songs) loop
  if (jsonb_array_length(t)=4 and jsonb_typeof(t->0)='string' and length(t->>0) between 1 and 500 and
    t->>1 ~ '^[0-9]+:[0-5][0-9]$' and t->>2 ~ '^[a-zA-Z0-9]{22}$' and jsonb_typeof(t->3)='string' and length(t->>3) between 1 and 1000) is not true then raise exception 'invalid track';end if;
 end loop;
 perform pg_advisory_xact_lock(hashtextextended(sid,0));
 perform from public.fm_submissions where spotify_id=sid for update;
 if exists(select from public.fm_submissions where spotify_id=sid and status in ('Payment pending','Declined')) then raise exception 'unresolved submission';end if;
 insert into public.fm_catalogue_additions(spotify_id,release,tracks) values(sid,album,songs);
 update public.fm_submissions set status='Published' where spotify_id=sid and status in ('Received','In review','Approved');
 insert into fm_billing.editor_reviews values(sid,auth.uid(),now());
 return sid;
end $function$;
revoke all on function public.fm_add_project(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.fm_add_project(jsonb,jsonb) to authenticated;

-- Public fields only; honour existing credit visibility preference, even on listener profiles.
create or replace function public.fm_profile_submissions(listener_id uuid)
returns jsonb language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('spotify_id',s.spotify_id,'title',s.title,'artist',s.artist,'release_year',s.release_year,'art',s.artwork,'submitted_at',s.created_at) order by s.created_at desc,s.spotify_id),'[]'::jsonb)
 from public.fm_submissions s join public.fm_listeners l on l.id=s.owner_id
 where l.id=listener_id and s.status in ('Approved','Published')
 and (l.id=auth.uid() or not exists(select from fm_billing.private_credits c where c.listener=l.id))
$$;
revoke all on function public.fm_profile_submissions(uuid) from public,anon,authenticated;
grant execute on function public.fm_profile_submissions(uuid) to anon,authenticated;

-- Atomic, non-mutating quote assertions: old, 2026, 2027, mixed and repeated-year totals.
do $check$
declare item jsonb; expected integer; got integer; payload jsonb;
begin
 for item,expected in select * from (values
 ('[{"release_year":2025}]'::jsonb,60),
 ('[{"release_year":2026}]'::jsonb,0),
 ('[{"release_year":2027}]'::jsonb,120),
 ('[{"release_year":2025},{"release_year":2026},{"release_year":2027}]'::jsonb,180),
 ('[{"release_year":1999},{"release_year":2025},{"release_year":2025}]'::jsonb,180),
 ('[{"release_year":2027},{"release_year":2027}]'::jsonb,240)) checks(items,fee)
 loop
  payload:=jsonb_build_object('owner',gen_random_uuid(),'id',gen_random_uuid(),'pricing','2027','items',item);
  got:=(fm_billing.process('quote',payload)->>'total')::int;
  if got is distinct from expected then raise exception '2027 rate mismatch: % vs %',got,expected;end if;
 end loop;
end $check$;

