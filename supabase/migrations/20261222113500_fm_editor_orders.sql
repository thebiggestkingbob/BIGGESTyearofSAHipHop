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
    'spotify_id',s.spotify_id,'status',s.status) order by s.spotify_id) from public.fm_submissions s where s.batch=o.id),'[]'::jsonb) as projects
  from fm_billing.orders o order by o.created_at desc,o.id limit 100 offset greatest(0,page_start)
 )r),'[]'::jsonb);
end $$;
revoke all on function public.fm_editor_orders(integer) from public,anon,authenticated;
grant execute on function public.fm_editor_orders(integer) to authenticated;
