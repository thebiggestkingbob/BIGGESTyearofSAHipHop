create table public.fm_catalogue_additions(
 spotify_id text primary key check(spotify_id ~ '^[a-zA-Z0-9]{22}$'),
 release jsonb not null, tracks jsonb not null, created_at timestamptz not null default now()
);
alter table public.fm_catalogue_additions enable row level security;
revoke all on public.fm_catalogue_additions from public,anon,authenticated;
grant select on public.fm_catalogue_additions to anon,authenticated;
create policy catalogue_read on public.fm_catalogue_additions for select to anon,authenticated using(true);
create table fm_billing.editor_reviews(
 spotify_id text primary key, editor uuid not null, reviewed_at timestamptz not null default now()
);
revoke all on fm_billing.editor_reviews from public,anon,authenticated;
create or replace function public.fm_add_project(album jsonb,songs jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare sid text:=album->>'spotify'; t jsonb;
begin
 if not exists(select from public.fm_editors where user_id=auth.uid()) then raise insufficient_privilege; end if;
 if sid=any(array['10upZ9wALA9z8ByE3nZTHk','409ZKM0y2N4oe6coQP7KkZ','4crxpqVe1hHk2wzIEnqtOU','3f1HZdfe4bPLqQOu5sfmvO','3FzUR7u3pQdAMiA9WLH98r','7z9nYRg5jjTA317Fu48VED','3k0Q5XemuzdiQLlUQiwUDr','0sNqXDLpCiWQDOk2N3ZACl','3Rr1W772JSpPHn6jLRbGbk','494q2AUVeRVE8l64n5oy6m','6mHv7gTV77A9PtpVd3l7UG','0Tzh38zIRMuPIg48SLSSzZ','18CYFWWWUzp1Ya3uSjw3D0','0bbrSeWOZh2mBXabJB9ptL','4QVO29NucYEyelvLCzO9n8','02yTs3sRkcDdLPLUm1wf1z','7uT6yWNCZEHJXQ8VeLKTXz','3Q20GRZ4HMwboQAMMjbd4H','3RvtILZr9p53CVm4DWo7lV','1FyVaKbWHOA1xXUbCNjX9S','4ITze2zGt7S2x9nHHfjeXy','4wbKnP4u4UCLFrDUSENDUp','4d2zcshoD27NGmfXUaiTlP','2XfoywP0OBjdmNSPUYnTkW','5qUVQvJtsK2asRCWXKnb5s','7eIOoaG5csVlABfPn0SVGq','4VCDfRRf7SUvFx396U3cn9','7hIQcAsNPCsesepkRIkxax','6R2kWZU5LwNJa13S4lfYLk','0Dsy92aAbpNucc2DGI3qL2','0QJgamaOLtpkCLq7D9rKyE','2gf5HA2uZqaeuukBbTPMSs','2my29FuYXetmDzmB7J6Crt','7ppQpOojKmgXFnZYJlelKT','6Z2lJa2iBsidci3E2hkkCH','67kAin9tmpZVYyVOK8RpeV','6tCTdx0YsgzKOpqSW1D99n','1SGe5nFMYxZRx7MtBbKKIy','1GoIPxNSA0row4dRtpisZM','2n4kzSSBDlS3vymtFn2Zbz','2mrR3MELxsCnvuqyXE9Zpe','381comodDFpQlXwdxvAix1','1ceNEIBecRZ4Bff2VG4DiF','0Bo93qhtN3O57PRfJ0kAEF','6XFYhNt5ma9mTyWNWin8lD','2metQ1CTjlCxHfcx7GkaoJ','4TGy3GDqAae56An4dAwQYW','0wOyxckq2egBiLKHgQVEfx','2UWKTYotiSUzr5CZR1D6YN','0oacRbajT7skFy1Wa6rmSs','02ZnCUb7ycTcNvaOVQ93pV','3p96Ti7h88y9ros0Z68nL3','6jYwnLOdgxqvXCmmy335PJ','17f4xXGEqDFV0I68GAgfqM','3PHvkCJeAE7VHc0YbBJnsn','04lQEmHfLjqbKKBrxM51BV','0n3qjPxaFUOSMDcT0Bkllg','3MPGQlxeVYWhV3R2tHQYkd','18SE7FCRGAcKmYL3Ez62bn','7Hyx839jRVeXordPhDlcYR','7gljRNZgeG8kklfzaJUu5G','3h5jpGG5ilWLEE36TdjCZc','2RsKDewkniTwCfO4LC6PLQ','7GpWEyVSyZCgOhsXjgeJYs','5QPcGN6v4FyDSKOkNUxmrU','4ZPmnvtANOUt6Ey0sLXT9B','65srPuYKCFNIjtgW9fp8Az']) then raise unique_violation;end if;
 if (sid ~ '^[a-zA-Z0-9]{22}$' and album->>'key'='fm-'||sid and
  jsonb_typeof(album->'title')='string' and length(trim(album->>'title')) between 1 and 180 and
  album->>'art' ~ '^https://i[.]scdn[.]co/image/[A-Za-z0-9]+$' and
  album->>'date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' and (album->>'date')::date between date '1900-01-01' and date '2026-12-31' and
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
end $$;
revoke all on function public.fm_add_project(jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.fm_add_project(jsonb,jsonb) to authenticated;
create or replace function fm_billing.prevent_listed() returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended(new.spotify_id,0));
 if exists(select from public.fm_catalogue_additions where spotify_id=new.spotify_id) then
  raise unique_violation using message='already listed';
 end if;
 return new;
end $$;
revoke all on function fm_billing.prevent_listed() from public,anon,authenticated;
create trigger prevent_listed before insert on public.fm_submissions for each row execute function fm_billing.prevent_listed();
-- Read-only projection. Never expose payment credentials, bank details or checkout links.
create or replace function public.fm_editor_orders(page_start integer default 0)
returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not exists(select from public.fm_editors e where e.user_id=auth.uid()) then
  raise insufficient_privilege using message='Editor access required';
 end if;
 return coalesce((select jsonb_agg(r order by created_at desc,id) from (
  select o.id,o.owner_id,o.created_at,o.amount,o.phase,o.withdrawn,o.gateway_state,o.checked_at,
   o.eft_ref,o.paid_at,o.confirmed_by,o.discount,o.promo_code,o.checkout as checkout_ref,
   coalesce(o.archived,(select jsonb_agg(jsonb_build_object('title',s.title,'artist',s.artist,'year',s.release_year,
    'spotify_id',s.spotify_id,'status',s.status,'reviewer',rv.editor,'reviewed_at',rv.reviewed_at) order by s.spotify_id) from public.fm_submissions s left join fm_billing.editor_reviews rv using(spotify_id) where s.batch=o.id),'[]'::jsonb) as projects
  from fm_billing.orders o order by o.created_at desc,o.id limit 100 offset greatest(0,page_start)
 )r),'[]'::jsonb);
end $$;
revoke all on function public.fm_editor_orders(integer) from public,anon,authenticated;
grant execute on function public.fm_editor_orders(integer) to authenticated;
