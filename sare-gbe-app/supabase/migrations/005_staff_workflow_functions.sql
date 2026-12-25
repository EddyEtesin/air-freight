-- 005_staff_workflow_functions.sql
begin;

create or replace function public.flag_bank_transfer(p_transfer_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  update public.bank_transfers set status='flagged',review_note=p_note,updated_at=now()
  where id=p_transfer_id and status in ('pending_review','flagged');
  if not found then raise exception 'Transfer not found or already resolved'; end if;
end $$;
revoke all on function public.flag_bank_transfer(uuid,text) from public,anon;
grant execute on function public.flag_bank_transfer(uuid,text) to authenticated,service_role;

create or replace function public.approve_bank_transfer(p_transfer_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.bank_transfers; p public.payments;
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  select * into t from public.bank_transfers where id=p_transfer_id for update;
  if not found or t.status not in ('pending_review','flagged') then raise exception 'Transfer not found or no longer awaiting review'; end if;

  if t.rfq_id is not null then
    select * into p from public.payments where rfq_id=t.rfq_id and status='pending' order by created_at desc limit 1 for update;
    if p.id is not null then
      perform public.confirm_payment(p.gateway_reference,p.amount_kobo,auth.uid());
    end if;
  end if;

  if t.shipment_id is not null then
    update public.shipments set payment_status='paid',updated_at=now() where id=t.shipment_id;
  elsif t.rfq_id is not null then
    update public.shipments set payment_status='paid',updated_at=now() where rfq_id=t.rfq_id;
  end if;

  update public.bank_transfers set status='matched',reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now() where id=t.id;
end $$;

create or replace function public.reject_bank_transfer(p_transfer_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.has_role('finance','admin') then raise exception 'Not authorised'; end if;
  update public.bank_transfers set status='rejected',reviewed_by=auth.uid(),reviewed_at=now(),review_note=p_note,updated_at=now()
  where id=p_transfer_id and status in ('pending_review','flagged');
  if not found then raise exception 'Transfer not found or already reviewed'; end if;
end $$;

create or replace view public.dashboard_route_activity_7d as
select
  s.origin_iata,
  s.destination_iata,
  count(*)::integer as shipment_count,
  coalesce(sum(
    case when s.rfq_id is not null then (
      select coalesce(sum(p.amount_kobo),0)/100.0
      from public.payments p
      where p.rfq_id=s.rfq_id and p.status='confirmed' and p.created_at>=now()-interval '7 days'
    ) else (
      select coalesce(sum(t.amount_ngn),0)
      from public.bank_transfers t
      where t.shipment_id=s.id and t.status='matched' and t.created_at>=now()-interval '7 days'
    ) end
  ),0) as revenue_ngn
from public.shipments s
where s.created_at>=now()-interval '7 days'
  and s.origin_iata is not null and s.destination_iata is not null
group by s.origin_iata,s.destination_iata;

grant select on public.dashboard_route_activity_7d to authenticated;

commit;

